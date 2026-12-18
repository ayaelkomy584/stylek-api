import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { BookingStatus, BookingType, DepositStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AccessService } from '../rbac/access.service';
import { AuditService } from '../audit/audit.service';
import type { Access } from '../../common/types/access.types';
import { AvailabilityService } from './availability.service';
import { zonedToUtc } from '../../common/tz';
import { requestExpiresAt } from './request-window';
import { ACTIVE_STATUSES, canTransition, dueForCompletion } from './booking-status';
import { InviteService } from '../businesses/invite.service';
import { localDate, localDayRange, localTime } from '../../common/tz';
import { canMoveDeposit, depositFor, statusForDeposit, DEPOSIT_NOTICE_AR } from './deposit';
import { PaymentDetailsService } from './payment-details.service';
import { BookingMailService } from '../notifications/delivery/booking-mail.service';
import { PushService } from '../notifications/push/push.service';
import { assertSubscriptionRunning } from '../../common/subscription-gate';

const bookingInclude = {
  service: { select: { id: true, nameAr: true, durationMinutes: true, priceEgp: true, depositType: true, depositValue: true } },
  branch: {
    select: {
      id: true,
      nameAr: true,
      city: true,
      area: true,
      addressLine: true,
      phone: true,
      timezone: true,
      pendingHoldMinutes: true,
      freeCancelHours: true,
      // The business name rides along so a notification can name the place
      // without a second query per row.
      business: { select: { nameAr: true } },
    },
  },
  employee: { select: { id: true, titleAr: true, user: { select: { fullName: true } } } },
  // Who the appointment is for, so the shop knows who is coming and can call
  // them to confirm. A guest booked from the counter code shows no verified
  // phone and isGuest true.
  customer: { select: { fullName: true, phone: true, phoneVerifiedAt: true, isGuest: true } },
  // One review per booking, enforced by a unique index. Carrying it here is
  // what lets a screen retire the rating button instead of offering it again
  // and collecting a REVIEW_EXISTS refusal.
  review: { select: { id: true, rating: true, status: true, createdAt: true } },
  queueEntry: true,
} satisfies Prisma.BookingInclude;

@Injectable()
export class BookingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly audit: AuditService,
    private readonly availability: AvailabilityService,
    private readonly paymentDetails: PaymentDetailsService,
    private readonly push: PushService,
    private readonly mail: BookingMailService,
    private readonly invite: InviteService,
  ) {}

  private async branchOrThrow(branchId: string) {
    const branch = await this.prisma.branch.findFirst({
      where: { id: branchId, status: 'active', deletedAt: null, business: { status: 'approved' } },
      select: {
        id: true,
        businessId: true,
        nameAr: true,
        phone: true,
        pendingHoldMinutes: true,
        freeCancelHours: true,
        noShowGraceMinutes: true,
        maxConcurrentBookings: true,
        acceptingBookings: true,
        timezone: true,
        business: {
          select: {
            subscriptions: { orderBy: { createdAt: 'desc' }, take: 1, select: { status: true, trialEndsAt: true, endsAt: true } },
          },
        },
      },
    });
    if (!branch) throw new NotFoundException({ code: 'BRANCH_NOT_FOUND', message: 'This branch is not available' });
    // A lapsed trial or an account that never activated takes no new bookings.
    // Existing bookings are untouched: only writes pass through here.
    assertSubscriptionRunning(branch.business.subscriptions[0]);
    return branch;
  }

  /**
   * A branch can switch itself off for customer bookings while it stays visible.
   * Staff walk-ins do not pass through here: the counter can always serve someone
   * who is standing in front of it.
   */
  private assertAccepting(branch: { acceptingBookings: boolean }) {
    if (!branch.acceptingBookings) {
      throw new ConflictException({
        code: 'BRANCH_NOT_ACCEPTING',
        message: 'This branch is not accepting bookings right now',
        messageAr: 'المكان مش بيستقبل حجوزات دلوقتي. جرّب مكان تاني أو ابعت لنا بعد شوية',
      });
    }
  }

  /** An employee can only take a booking at their own branch, for a service they actually do. */
  private async assertEmployeeForService(branchId: string, serviceId: string, employeeId: string) {
    const employee = await this.prisma.employee.findFirst({
      where: {
        id: employeeId,
        branchId,
        isActive: true,
        acceptsBookings: true,
        services: { some: { serviceId } },
      },
      select: { id: true },
    });
    if (!employee) {
      throw new BadRequestException({
        code: 'EMPLOYEE_NOT_AVAILABLE',
        message: 'That employee cannot take this service at this branch',
      });
    }
  }

  async createAppointment(
    userId: string,
    dto: {
      branchId: string;
      serviceId: string;
      startsAt: string;
      employeeId?: string;
      idempotencyKey?: string;
      notes?: string;
      /** app by default; qr when a guest booked from the printed branch code. */
      source?: string;
      /** Every service the customer picked; serviceId stays the primary. */
      serviceIds?: string[];
    },
  ) {
    await this.availability.expireStale(new Date(), { branchId: dto.branchId });
    const branch = await this.branchOrThrow(dto.branchId);
    this.assertAccepting(branch);
    const wantedIds = [...new Set([dto.serviceId, ...(dto.serviceIds ?? [])].filter(Boolean))];
    const picked = await this.prisma.service.findMany({
      where: { id: { in: wantedIds }, branchId: dto.branchId, isActive: true, deletedAt: null },
      select: { id: true, durationMinutes: true, priceEgp: true, depositType: true, depositValue: true },
    });
    const service = picked.find((row) => row.id === dto.serviceId);
    if (!service || picked.length !== wantedIds.length) {
      throw new NotFoundException({ code: 'SERVICE_NOT_FOUND', message: 'This service is not offered here' });
    }
    // Several services in one visit take as long as all of them together, and the
    // slot maths below uses that total.
    const durationMinutes = picked.reduce((sum, row) => sum + row.durationMinutes, 0);
    const priceSnapshot =
      picked.every((row) => row.priceEgp != null)
        ? picked.reduce((sum, row) => sum + Number(row.priceEgp), 0)
        : null;
    if (dto.employeeId) await this.assertEmployeeForService(dto.branchId, dto.serviceId, dto.employeeId);

    const depositAmount = depositFor(service);

    const startsAt = new Date(dto.startsAt);
    if (Number.isNaN(startsAt.getTime()) || startsAt.getTime() < Date.now()) {
      throw new BadRequestException({ code: 'INVALID_START', message: 'Pick a future time' });
    }

    if (dto.idempotencyKey) {
      const existing = await this.prisma.booking.findFirst({
        where: { branchId: dto.branchId, idempotencyKey: dto.idempotencyKey },
        include: bookingInclude,
      });
      if (existing) return existing;
    }

    const employeeId =
      dto.employeeId ?? (await this.availability.pickEmployee(dto.branchId, dto.serviceId, startsAt, durationMinutes));
    if (!employeeId) {
      throw new ConflictException({ code: 'NO_EMPLOYEE', message: 'No employee can take this service at that time' });
    }

    try {
      const created = await this.prisma.$transaction(async (tx) => {
        // One booking at a time per branch: the branch row is the lock that makes
        // capacity checks and ticket numbers safe under concurrent requests.
        await tx.$queryRaw`SELECT id FROM branches WHERE id = ${dto.branchId}::uuid FOR UPDATE`;

        if (branch.maxConcurrentBookings) {
          const overlapping = await tx.booking.count({
            where: {
              branchId: dto.branchId,
              status: { in: ACTIVE_STATUSES },
              scheduledAt: {
                lt: new Date(startsAt.getTime() + durationMinutes * 60000),
                gt: new Date(startsAt.getTime() - 24 * 60 * 60 * 1000),
              },
            },
          });
          if (overlapping >= branch.maxConcurrentBookings) {
            throw new ConflictException({ code: 'BRANCH_CAPACITY', message: 'This branch is fully booked at that time' });
          }
        }

        const slot = await tx.appointmentSlot.upsert({
          where: { branchId_employeeId_startsAt: { branchId: dto.branchId, employeeId, startsAt } },
          update: {},
          create: {
            businessId: branch.businessId,
            branchId: dto.branchId,
            employeeId,
            serviceId: dto.serviceId,
            startsAt,
            endsAt: new Date(startsAt.getTime() + durationMinutes * 60000),
            capacity: 1,
          },
        });

        const taken = await tx.appointmentSlot.updateMany({
          where: { id: slot.id, bookedCount: { lt: slot.capacity } },
          data: { bookedCount: { increment: 1 }, version: { increment: 1 } },
        });
        if (taken.count === 0) {
          throw new ConflictException({ code: 'SLOT_TAKEN', message: 'This time was just taken' });
        }

        const booking = await tx.booking.create({
          data: {
            businessId: branch.businessId,
            branchId: dto.branchId,
            customerUserId: userId,
            serviceId: dto.serviceId,
            serviceIds: wantedIds,
            employeeId,
            type: BookingType.appointment,
            source: dto.source ?? 'app',
            status: statusForDeposit(depositAmount) as BookingStatus,
            depositAmount: depositAmount == null ? null : new Prisma.Decimal(depositAmount),
            depositStatus: depositAmount == null ? DepositStatus.not_required : DepositStatus.awaiting_transfer,
            scheduledAt: startsAt,
            slotId: slot.id,
            priceSnapshot: service.priceEgp,
            expiresAt: requestExpiresAt(startsAt),
            idempotencyKey: dto.idempotencyKey ?? null,
            notes: dto.notes ?? null,
            policySnapshot: {
              pendingHoldMinutes: branch.pendingHoldMinutes,
              freeCancelHours: branch.freeCancelHours,
              noShowGraceMinutes: branch.noShowGraceMinutes,
            },
          },
          include: bookingInclude,
        });
        await tx.bookingEvent.create({
          data: { bookingId: booking.id, toStatus: booking.status, actorUserId: userId },
        });
        await this.audit.log(tx, {
          actorUserId: userId,
          action: 'booking.create',
          entityType: 'booking',
          entityId: booking.id,
          businessId: branch.businessId,
          branchId: dto.branchId,
          after: { type: 'appointment', startsAt: startsAt.toISOString(), employeeId },
        });
        return booking;
      });
      // After the booking is committed, never inside it: a push is not allowed to
      // fail a booking, and a rolled-back booking must not have been announced.
      void this.push.bookingCreated(created).catch(() => undefined);
      // Push is not configured in any build yet, so the owner's e-mail is the
      // thing that actually reaches him when a request lands.
      void this.mail.requested(created.id).catch(() => undefined);
      return (await this.withLocalTimes([created]))[0];
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002' && dto.idempotencyKey) {
        const existing = await this.prisma.booking.findFirst({
          where: { branchId: dto.branchId, idempotencyKey: dto.idempotencyKey },
          include: bookingInclude,
        });
        if (existing) return (await this.withLocalTimes([existing]))[0];
      }
      throw error;
    }
  }

  async createQueueBooking(
    userId: string,
    dto: { branchId: string; serviceId: string; date: string; employeeId?: string; notes?: string },
  ) {
    await this.availability.expireStale(new Date(), { branchId: dto.branchId });
    const branch = await this.branchOrThrow(dto.branchId);
    this.assertAccepting(branch);
    const service = await this.prisma.service.findFirst({
      where: { id: dto.serviceId, branchId: dto.branchId, isActive: true, deletedAt: null },
      select: { id: true, priceEgp: true },
    });
    if (!service) throw new NotFoundException({ code: 'SERVICE_NOT_FOUND', message: 'This service is not offered here' });
    if (dto.employeeId) await this.assertEmployeeForService(dto.branchId, dto.serviceId, dto.employeeId);

    const created = await this.prisma.$transaction(async (tx) => {
      const booking = await tx.booking.create({
        data: {
          businessId: branch.businessId,
          branchId: dto.branchId,
          customerUserId: userId,
          serviceId: dto.serviceId,
          employeeId: dto.employeeId ?? null,
          type: BookingType.queue,
          status: BookingStatus.pending,
          priceSnapshot: service.priceEgp,
          // A queue request that names a day holds like an appointment on that
          // day: twelve hours, or two hours before the day starts if that comes
          // sooner, with the fifteen-minute floor as a floor and never as the
          // rule. The branch's own short hold made a request for Sunday dead
          // before the shop had looked at its phone.
          expiresAt: requestExpiresAt(zonedToUtc(dto.date, 0, branch.timezone), new Date()),
          // The day the customer asked for. Without it the shop cannot tell
          // which day a walk-in wants, which is the first thing the mail is for.
          requestedDate: new Date(`${dto.date}T00:00:00.000Z`),
          notes: dto.notes ?? null,
          policySnapshot: {
            pendingHoldMinutes: branch.pendingHoldMinutes,
            freeCancelHours: branch.freeCancelHours,
            noShowGraceMinutes: branch.noShowGraceMinutes,
          },
        },
        include: bookingInclude,
      });
      await tx.bookingEvent.create({ data: { bookingId: booking.id, toStatus: BookingStatus.pending, actorUserId: userId } });
      await this.audit.log(tx, {
        actorUserId: userId,
        action: 'booking.create',
        entityType: 'booking',
        entityId: booking.id,
        businessId: branch.businessId,
        branchId: dto.branchId,
        after: { type: 'queue', date: dto.date },
      });
      return booking;
    });
    // A queue request is a booking request: with push off, the e-mail is the
    // only thing that tells a walk-in shop somebody is waiting. After the
    // commit, never inside it, exactly like the appointment path.
    void this.mail.requested(created.id).catch(() => undefined);
    return created;
  }

  private async loadForActor(actorId: string, access: Access | null, bookingId: string) {
    const booking = await this.prisma.booking.findUnique({ where: { id: bookingId }, include: bookingInclude });
    if (!booking) throw new NotFoundException({ code: 'BOOKING_NOT_FOUND', message: 'Unknown booking' });
    if (access) {
      this.access.assertBranch(access, { id: booking.branchId, businessId: booking.businessId });
    } else if (booking.customerUserId !== actorId) {
      throw new ForbiddenException({ code: 'BOOKING_NOT_YOURS', message: 'This booking belongs to another account' });
    }
    return booking;
  }

  private async transition(
    actorId: string,
    access: Access | null,
    bookingId: string,
    to: BookingStatus,
    reason?: string,
  ) {
    const booking = await this.loadForActor(actorId, access, bookingId);
    if (booking.status === to) return booking;
    if (!canTransition(booking.status, to)) {
      throw new ConflictException({
        code: 'INVALID_TRANSITION',
        message: `A booking in ${booking.status} cannot become ${to}`,
        details: { from: booking.status, to },
      });
    }
    return this.applyTransition(booking, to, actorId, reason);
  }

  /**
   * The clock moving a booking on. A booking whose slot ended, whose service has
   * run its length and whose grace has passed is finished whether or not anyone
   * tapped: leaving it confirmed means a review nobody can leave, a customer's
   * list showing last week as still booked, and a centre that looks broken.
   *
   * Silent on purpose: nothing is pushed or mailed, because nothing happened to
   * the person that they need telling about.
   */
  async completePastDue(now: Date = new Date()) {
    const configured = Number(process.env.BOOKING_AUTOCOMPLETE_GRACE_HOURS ?? 2);
    const graceHours = Number.isFinite(configured) && configured >= 0 ? configured : 2;
    // Anything scheduled after now-minus-grace cannot be past its slot, so the
    // query is a superset and the service length decides the rest.
    const candidates = await this.prisma.booking.findMany({
      where: {
        status: { in: [BookingStatus.confirmed, BookingStatus.approaching, BookingStatus.in_service] },
        scheduledAt: { lt: new Date(now.getTime() - graceHours * 3_600_000) },
      },
      select: { id: true, scheduledAt: true, service: { select: { durationMinutes: true } } },
      orderBy: { scheduledAt: 'asc' },
      take: 500,
    });
    let completed = 0;
    for (const row of dueForCompletion(candidates, now, graceHours)) {
      const booking = await this.prisma.booking.findUnique({ where: { id: row.id }, include: bookingInclude });
      if (!booking || !canTransition(booking.status, BookingStatus.completed)) continue;
      await this.applyTransition(booking, BookingStatus.completed, null, 'auto_complete');
      completed += 1;
    }
    return { completed, graceHours };
  }

  private async applyTransition(
    booking: Awaited<ReturnType<BookingsService['loadForActor']>>,
    to: BookingStatus,
    actorId: string | null,
    reason?: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM branches WHERE id = ${booking.branchId}::uuid FOR UPDATE`;

      let queueEntry = booking.queueEntry;
      if (to === BookingStatus.confirmed && booking.type === BookingType.queue && !queueEntry) {
        const day = new Date();
        const serviceDate = new Date(`${day.toISOString().slice(0, 10)}T00:00:00.000Z`);
        const last = await tx.queueEntry.findFirst({
          where: { branchId: booking.branchId, serviceDate },
          orderBy: { ticketNumber: 'desc' },
          select: { ticketNumber: true },
        });
        queueEntry = await tx.queueEntry.create({
          data: {
            businessId: booking.businessId,
            branchId: booking.branchId,
            employeeId: booking.employeeId,
            bookingId: booking.id,
            customerUserId: booking.customerUserId,
            ticketNumber: (last?.ticketNumber ?? 0) + 1,
            serviceDate,
            status: 'waiting',
          },
        });
      }

      if (booking.slotId && (to === BookingStatus.cancelled || to === BookingStatus.rejected || to === BookingStatus.expired)) {
        await tx.appointmentSlot.updateMany({
          where: { id: booking.slotId, bookedCount: { gt: 0 } },
          data: { bookedCount: { decrement: 1 } },
        });
      }

      if (to === BookingStatus.completed && booking.type === BookingType.queue) {
        // Use the queue's existing terminal state. Write it with the booking,
        // so neither can look completed while the other is still being called.
        await tx.queueEntry.updateMany({ where: { bookingId: booking.id }, data: { status: 'done' } });
      }

      const updated = await tx.booking.update({
        where: { id: booking.id },
        data: {
          status: to,
          confirmedAt: to === BookingStatus.confirmed ? new Date() : booking.confirmedAt,
          cancelledAt: to === BookingStatus.cancelled ? new Date() : booking.cancelledAt,
          cancellationReason: to === BookingStatus.cancelled ? reason ?? null : booking.cancellationReason,
        },
        include: bookingInclude,
      });
      await tx.bookingEvent.create({
        data: { bookingId: booking.id, fromStatus: booking.status, toStatus: to, actorUserId: actorId, reason: reason ?? null },
      });
      await this.audit.log(tx, {
        actorUserId: actorId,
        action: `booking.${to}`,
        entityType: 'booking',
        entityId: booking.id,
        businessId: booking.businessId,
        branchId: booking.branchId,
        before: { status: booking.status },
        after: { status: to, reason: reason ?? null },
      });
      return { ...updated, __previousStatus: booking.status };
    }).then(async (row) => {
      void this.push.bookingChanged(row, actorId).catch(() => undefined);
      void this.mail.changed(row.id, actorId).catch(() => undefined);
      // The invite programme counts finished bookings, and stops counting one that
      // was later corrected to a no-show. Both are best effort: a reward must never
      // be the reason a booking change fails.
      if (to === BookingStatus.completed) {
        await this.invite
          .credit({ id: row.id, businessId: row.businessId, customerUserId: row.customerUserId })
          .catch(() => undefined);
      } else if (to === BookingStatus.no_show) {
        const revoked = await this.invite.revokeForBooking(row.id, 'no_show').catch(() => 0);
        if (revoked > 0) await this.invite.flagQuestionableAwards(row.businessId).catch(() => undefined);
      }
      return row;
    });
  }

  confirm(actorId: string, access: Access, bookingId: string) {
    return this.transition(actorId, access, bookingId, BookingStatus.confirmed);
  }

  reject(actorId: string, access: Access, bookingId: string, reason?: string) {
    return this.transition(actorId, access, bookingId, BookingStatus.rejected, reason);
  }

  markApproaching(actorId: string, access: Access, bookingId: string) {
    return this.transition(actorId, access, bookingId, BookingStatus.approaching);
  }

  startService(actorId: string, access: Access, bookingId: string) {
    return this.transition(actorId, access, bookingId, BookingStatus.in_service);
  }

  complete(actorId: string, access: Access, bookingId: string) {
    return this.transition(actorId, access, bookingId, BookingStatus.completed);
  }

  noShow(actorId: string, access: Access, bookingId: string, reason?: string) {
    return this.transition(actorId, access, bookingId, BookingStatus.no_show, reason);
  }

  async cancelByCustomer(userId: string, bookingId: string, reason?: string) {
    const booking = await this.prisma.booking.findUnique({ where: { id: bookingId } });
    if (!booking) throw new NotFoundException({ code: 'BOOKING_NOT_FOUND', message: 'Unknown booking' });
    if (booking.customerUserId !== userId) {
      throw new ForbiddenException({ code: 'BOOKING_NOT_YOURS', message: 'This booking belongs to another account' });
    }
    // The window the shop had set when this booking was made. Null means the
    // shop allows cancelling at any moment, which is the default.
    const policy = (booking.policySnapshot ?? {}) as { freeCancelHours?: number | null };
    const hours = policy.freeCancelHours ?? null;
    if (hours != null && booking.scheduledAt) {
      const closesAt = new Date(booking.scheduledAt.getTime() - hours * 3600000);
      if (Date.now() > closesAt.getTime()) {
        throw new ConflictException({
          code: 'CANCELLATION_WINDOW_CLOSED',
          message: 'فات معاد الإلغاء. كلم المركز على طول.',
          messageAr: 'فات معاد الإلغاء. كلم المركز على طول.',
          freeCancelHours: hours,
          closesAt: closesAt.toISOString(),
        });
      }
    }
    const result = await this.transition(userId, null, bookingId, BookingStatus.cancelled, reason ?? 'cancelled by customer');
    return { ...result, lateCancellation: false };
  }

  async assignEmployee(actorId: string, access: Access, bookingId: string, employeeId: string) {
    const booking = await this.loadForActor(actorId, access, bookingId);
    const employee = await this.prisma.employee.findFirst({
      where: { id: employeeId, branchId: booking.branchId, isActive: true },
      select: { id: true },
    });
    if (!employee) throw new NotFoundException({ code: 'EMPLOYEE_NOT_FOUND', message: 'Unknown employee in this branch' });

    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM branches WHERE id = ${booking.branchId}::uuid FOR UPDATE`;
      if (booking.slotId && booking.employeeId) {
        await tx.appointmentSlot.updateMany({ where: { id: booking.slotId, bookedCount: { gt: 0 } }, data: { bookedCount: { decrement: 1 } } });
      }
      let slotId = booking.slotId;
      if (booking.scheduledAt) {
        const slot = await tx.appointmentSlot.upsert({
          where: { branchId_employeeId_startsAt: { branchId: booking.branchId, employeeId, startsAt: booking.scheduledAt } },
          update: {},
          create: {
            businessId: booking.businessId,
            branchId: booking.branchId,
            employeeId,
            serviceId: booking.serviceId,
            startsAt: booking.scheduledAt,
            endsAt: new Date(booking.scheduledAt.getTime() + booking.service.durationMinutes * 60000),
            capacity: 1,
          },
        });
        const taken = await tx.appointmentSlot.updateMany({
          where: { id: slot.id, bookedCount: { lt: slot.capacity } },
          data: { bookedCount: { increment: 1 }, version: { increment: 1 } },
        });
        if (taken.count === 0) {
          throw new ConflictException({ code: 'SLOT_TAKEN', message: 'That employee is busy at this time' });
        }
        slotId = slot.id;
      }
      const updated = await tx.booking.update({
        where: { id: booking.id },
        data: { employeeId, slotId, assignedBy: actorId },
        include: bookingInclude,
      });
      await tx.bookingEvent.create({
        data: { bookingId: booking.id, fromStatus: booking.status, toStatus: booking.status, actorUserId: actorId, reason: 'employee reassigned' },
      });
      await this.audit.log(tx, {
        actorUserId: actorId,
        action: 'booking.assign',
        entityType: 'booking',
        entityId: booking.id,
        businessId: booking.businessId,
        branchId: booking.branchId,
        before: { employeeId: booking.employeeId },
        after: { employeeId },
      });
      return updated;
    });
  }

  async addWalkIn(actorId: string, access: Access, branchId: string, dto: { serviceId: string; employeeId?: string; name?: string }) {
    const branch = await this.branchOrThrow(branchId);
    this.access.assertBranch(access, branch);
    const service = await this.prisma.service.findFirst({
      where: { id: dto.serviceId, branchId, isActive: true, deletedAt: null },
      select: { id: true, priceEgp: true },
    });
    if (!service) throw new NotFoundException({ code: 'SERVICE_NOT_FOUND', message: 'This service is not offered here' });

    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM branches WHERE id = ${branchId}::uuid FOR UPDATE`;
      const serviceDate = new Date(`${new Date().toISOString().slice(0, 10)}T00:00:00.000Z`);
      const last = await tx.queueEntry.findFirst({
        where: { branchId, serviceDate },
        orderBy: { ticketNumber: 'desc' },
        select: { ticketNumber: true },
      });
      const booking = await tx.booking.create({
        data: {
          businessId: branch.businessId,
          branchId,
          customerUserId: actorId,
          serviceId: dto.serviceId,
          employeeId: dto.employeeId ?? null,
          type: BookingType.queue,
          status: BookingStatus.confirmed,
          priceSnapshot: service.priceEgp,
          notes: dto.name ? `walk-in: ${dto.name}` : 'walk-in',
          confirmedAt: new Date(),
        },
      });
      const entry = await tx.queueEntry.create({
        data: {
          businessId: branch.businessId,
          branchId,
          employeeId: dto.employeeId ?? null,
          bookingId: booking.id,
          ticketNumber: (last?.ticketNumber ?? 0) + 1,
          serviceDate,
          status: 'waiting',
          visitorName: dto.name?.trim() || null,
          serviceId: dto.serviceId,
        },
      });
      await this.audit.log(tx, {
        actorUserId: actorId,
        action: 'queue.walk_in',
        entityType: 'queue_entry',
        entityId: entry.id,
        businessId: branch.businessId,
        branchId,
        after: { ticketNumber: entry.ticketNumber, serviceId: dto.serviceId },
      });
      return {
        booking,
        queueEntry: { ...entry, customerName: dto.name?.trim() || null },
      };
    });
  }

  /**
   * Who a queue row belongs to. A walk-in carries the name typed at the counter
   * in its notes; everything else carries the account's name. Null when the
   * account has none, so the caller can fall back to the ticket number.
   */
  private queueName(
    booking: { notes?: string | null; customer?: { fullName: string | null } | null } | null | undefined,
    visitorName?: string | null,
  ): string | null {
    // A ticket taken from the QR page carries the typed name and nothing else.
    if (visitorName && visitorName.trim()) return visitorName.trim();
    if (!booking) return null;
    // A walk-in is booked against the staff account that keyed it, so that
    // account's name is not the visitor's and must never be shown: it would read
    // as the owner queuing himself. The typed name, or nothing at all.
    const walkIn = 'walk-in';
    if (booking.notes === walkIn || booking.notes?.startsWith(`${walkIn}: `)) {
      const typed = booking.notes.slice(walkIn.length + 2).trim();
      return typed || null;
    }
    return booking.customer?.fullName ?? null;
  }

  async queue(access: Access, branchId: string) {
    const branch = await this.prisma.branch.findUnique({ where: { id: branchId }, select: { id: true, businessId: true } });
    if (!branch) throw new NotFoundException({ code: 'BRANCH_NOT_FOUND', message: 'Unknown branch' });
    this.access.assertBranch(access, branch);
    const serviceDate = new Date(`${new Date().toISOString().slice(0, 10)}T00:00:00.000Z`);
    const rows = await this.prisma.queueEntry.findMany({
      where: { branchId, serviceDate },
      orderBy: { ticketNumber: 'asc' },
      include: {
        booking: {
          include: {
            service: { select: { nameAr: true, durationMinutes: true } },
            customer: { select: { fullName: true } },
          },
        },
        employee: { select: { id: true, user: { select: { fullName: true } } } },
        // A ticket taken from the QR page has no booking; the service it asked
        // for lives on the entry itself.
        service: { select: { id: true, nameAr: true, durationMinutes: true } },
      },
    });
    // Project old completed bookings correctly without rewriting historical rows.
    const nameIds = [...new Set(rows.flatMap((row) => row.serviceIds ?? []))];
    const named = nameIds.length
      ? await this.prisma.service.findMany({ where: { id: { in: nameIds } }, select: { id: true, nameAr: true } })
      : [];
    const nameById = new Map(named.map((row) => [row.id, row.nameAr]));
    const entries = rows.map((row) => ({
      ...row,
      // Every service on the ticket, in the order it was picked; `service` stays
      // the first one.
      serviceNames: (row.serviceIds ?? []).map((id) => nameById.get(id)).filter(Boolean),
      // A barber calls a name, not a number. A walk-in's name is the one typed at
      // the counter; otherwise it is the account's own name. Null when neither
      // exists, and the app falls back to the ticket alone.
      customerName: this.queueName(row.booking, row.visitorName),
      ...(row.booking?.status === BookingStatus.completed ? { status: 'done' as const } : {}),
    }));
    const waiting = entries.filter((e) => e.status === 'waiting');
    const estimatedWaitMinutes = waiting.reduce(
      (sum, e) => sum + (e.booking?.service.durationMinutes ?? e.service?.durationMinutes ?? 0),
      0,
    );
    return { entries, waiting: waiting.length, estimatedWaitMinutes, estimate: true };
  }

  async callNext(actorId: string, access: Access, branchId: string) {
    const branch = await this.prisma.branch.findUnique({ where: { id: branchId }, select: { id: true, businessId: true } });
    if (!branch) throw new NotFoundException({ code: 'BRANCH_NOT_FOUND', message: 'Unknown branch' });
    this.access.assertBranch(access, branch);
    const serviceDate = new Date(`${new Date().toISOString().slice(0, 10)}T00:00:00.000Z`);
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM branches WHERE id = ${branchId}::uuid FOR UPDATE`;
      const next = await tx.queueEntry.findFirst({
        where: {
          branchId, serviceDate, status: 'waiting',
          OR: [{ bookingId: null }, { booking: { is: { status: { not: BookingStatus.completed } } } }],
        },
        orderBy: { ticketNumber: 'asc' },
      });
      if (!next) throw new NotFoundException({ code: 'QUEUE_EMPTY', message: 'No one is waiting' });
      const updated = await tx.queueEntry.update({
        where: { id: next.id },
        data: { status: 'called', calledAt: new Date() },
      });
      // The called row keeps the name the list already showed it with.
      const named = await tx.queueEntry.findUnique({
        where: { id: updated.id },
        select: { booking: { select: { notes: true, customer: { select: { fullName: true } } } } },
      });
      const customerName = this.queueName(named?.booking);
      await this.audit.log(tx, {
        actorUserId: actorId,
        action: 'queue.call',
        entityType: 'queue_entry',
        entityId: next.id,
        businessId: branch.businessId,
        branchId,
        after: { ticketNumber: next.ticketNumber },
      });
      return { ...updated, customerName };
    });
  }

  async mine(userId: string) {
    // Only this customer's own holds can affect what they are about to see.
    await this.availability.expireStale(new Date(), { customerUserId: userId });
    const rows = await this.prisma.booking.findMany({
      where: { customerUserId: userId },
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: bookingInclude,
    });
    return this.withLocalTimes(rows);
  }

  /**
   * Every booking leaves with the branch's own date and clock beside the UTC
   * instant, so no client has to convert and no client can convert wrongly.
   */
  private async withLocalTimes<T extends { scheduledAt: Date | null; branch?: { timezone?: string } | null; serviceIds?: string[]; review?: { id: string } | null }>(rows: T[]) {
    const ids = [...new Set(rows.flatMap((row) => row.serviceIds ?? []))];
    const found = ids.length
      ? await this.prisma.service.findMany({ where: { id: { in: ids } }, select: { id: true, nameAr: true } })
      : [];
    const byId = new Map(found.map((row) => [row.id, row]));
    return rows.map((row) => {
      const zone = row.branch?.timezone ?? 'Africa/Cairo';
      // Plain names in the order the customer picked them. `service` stays the
      // primary single object; this is only the list beside it.
      const serviceNames = (row.serviceIds ?? []).map((id) => byId.get(id)?.nameAr).filter(Boolean);
      // The plain answer to "can this booking still be reviewed", beside the
      // review itself for a screen that wants to show the stars it already has.
      const reviewed = row.review != null;
      if (!row.scheduledAt) return { ...row, serviceNames, reviewed, localDate: null, localTime: null, timezone: zone };
      return {
        ...row,
        serviceNames,
        reviewed,
        localDate: localDate(row.scheduledAt, zone),
        localTime: localTime(row.scheduledAt, zone),
        timezone: zone,
      };
    });
  }

  async forBranch(access: Access, branchId: string, query: { date?: string; from?: string; to?: string; status?: BookingStatus; scope?: 'appointment' | 'any' }) {
    const branch = await this.prisma.branch.findUnique({ where: { id: branchId }, select: { id: true, businessId: true, timezone: true } });
    if (!branch) throw new NotFoundException({ code: 'BRANCH_NOT_FOUND', message: 'Unknown branch' });
    this.access.assertBranch(access, branch);
    await this.availability.expireStale(new Date(), { branchId });
    const where: Prisma.BookingWhereInput = { branchId };
    if (query.status) where.status = query.status;
    if (query.date) {
      // The owner asks for a day in the shop's calendar, not in UTC.
      const { start, end } = localDayRange(query.date, branch.timezone);
      where.OR =
        query.scope === 'appointment'
          ? [{ scheduledAt: { gte: start, lt: end } }]
          : [
              { scheduledAt: { gte: start, lt: end } },
              { createdAt: { gte: start, lt: end } },
            ];
    } else if (query.from || query.to) {
      // A range for reporting: from the first moment of the first day to the last
      // moment of the last day, both in the shop's own calendar.
      const from = localDayRange(query.from ?? query.to!, branch.timezone).start;
      const to = localDayRange(query.to ?? query.from!, branch.timezone).end;
      if (from.getTime() > to.getTime()) {
        throw new BadRequestException({ code: 'INVALID_RANGE', message: 'from is after to' });
      }
      where.OR =
        query.scope === 'appointment'
          ? [{ scheduledAt: { gte: from, lt: to } }]
          : [
              { scheduledAt: { gte: from, lt: to } },
              { createdAt: { gte: from, lt: to } },
            ];
    }
    const rows = await this.prisma.booking.findMany({
      where,
      orderBy: [{ status: 'asc' }, { scheduledAt: 'asc' }, { createdAt: 'asc' }],
      take: 100,
      include: bookingInclude,
    });
    return this.withLocalTimes(rows);
  }

  /** What the booking screen shows when a deposit is required. */
  async depositInfo(userId: string, access: Access, bookingId: string) {
    const booking = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      select: {
        id: true,
        branchId: true,
        businessId: true,
        customerUserId: true,
        depositAmount: true,
        depositStatus: true,
        branch: { select: { nameAr: true, phone: true } },
      },
    });
    if (!booking) throw new NotFoundException({ code: 'BOOKING_NOT_FOUND', message: 'Unknown booking' });
    // Only the customer who booked it, the branch that owns it, or platform staff.
    // The id alone must never be enough: it names the branch's receiving details.
    if (booking.customerUserId !== userId && !access.isPlatform) {
      this.access.assertBranch(access, { id: booking.branchId, businessId: booking.businessId });
    }
    const channels = await this.paymentDetails.listPublic(booking.branchId);
    const amount = booking.depositAmount == null ? null : Number(booking.depositAmount);
    return {
      bookingId: booking.id,
      branchName: booking.branch.nameAr,
      amount,
      depositStatus: booking.depositStatus,
      notice: DEPOSIT_NOTICE_AR,
      reference: booking.id.slice(0, 8).toUpperCase(),
      channels: channels.channels,
      ...this.paymentDetails.buildContact(booking.branch, booking.id.slice(0, 8).toUpperCase(), amount),
    };
  }

  /** The customer says they sent the deposit. Nothing is verified here; the branch confirms. */
  async claimDeposit(userId: string, bookingId: string) {
    const booking = await this.loadOwnBooking(userId, bookingId);
    if (booking.status !== BookingStatus.deposit_pending) {
      throw new ConflictException({ code: 'NOT_AWAITING_DEPOSIT', message: 'This booking is not waiting for a deposit' });
    }
    if (!canMoveDeposit(booking.depositStatus, DepositStatus.transfer_claimed)) {
      throw new ConflictException({ code: 'INVALID_DEPOSIT_STEP', message: 'The deposit is already recorded' });
    }
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.booking.update({
        where: { id: bookingId },
        data: { depositStatus: DepositStatus.transfer_claimed, depositClaimedAt: new Date() },
        include: bookingInclude,
      });
      await this.audit.log(tx, {
        actorUserId: userId,
        action: 'booking.deposit_claimed',
        entityType: 'booking',
        entityId: bookingId,
        businessId: booking.businessId,
        branchId: booking.branchId,
        after: { depositStatus: 'transfer_claimed' },
      });
      return updated;
    });
  }

  /** The branch confirms the money arrived, and only then does the booking confirm. */
  async confirmDeposit(access: Access, actorUserId: string, bookingId: string) {
    const booking = await this.loadBranchBooking(access, bookingId);
    if (booking.status !== BookingStatus.deposit_pending) {
      throw new ConflictException({ code: 'NOT_AWAITING_DEPOSIT', message: 'This booking is not waiting for a deposit' });
    }
    if (!canMoveDeposit(booking.depositStatus, DepositStatus.received)) {
      throw new ConflictException({ code: 'INVALID_DEPOSIT_STEP', message: 'The deposit is already recorded' });
    }
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.booking.update({
        where: { id: bookingId },
        data: {
          depositStatus: DepositStatus.received,
          depositReceivedAt: new Date(),
          depositReceivedBy: actorUserId,
          status: BookingStatus.confirmed,
          confirmedAt: new Date(),
          expiresAt: null,
        },
        include: bookingInclude,
      });
      await tx.bookingEvent.create({
        data: { bookingId, fromStatus: booking.status, toStatus: BookingStatus.confirmed, actorUserId, reason: 'deposit received' },
      });
      await this.audit.log(tx, {
        actorUserId,
        action: 'booking.deposit_received',
        entityType: 'booking',
        entityId: bookingId,
        businessId: booking.businessId,
        branchId: booking.branchId,
        after: { depositStatus: 'received' },
      });
      return updated;
    });
  }

  /** The branch says the deposit never arrived, so the booking lapses and the slot is freed. */
  async rejectDeposit(access: Access, actorUserId: string, bookingId: string, reason?: string) {
    const booking = await this.loadBranchBooking(access, bookingId);
    if (booking.status !== BookingStatus.deposit_pending) {
      throw new ConflictException({ code: 'NOT_AWAITING_DEPOSIT', message: 'This booking is not waiting for a deposit' });
    }
    if (!canMoveDeposit(booking.depositStatus, DepositStatus.not_received)) {
      throw new ConflictException({ code: 'INVALID_DEPOSIT_STEP', message: 'The deposit is already recorded' });
    }
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.booking.update({
        where: { id: bookingId },
        data: { depositStatus: DepositStatus.not_received, status: BookingStatus.expired, cancellationReason: reason ?? null },
        include: bookingInclude,
      });
      await tx.bookingEvent.create({
        data: { bookingId, fromStatus: booking.status, toStatus: BookingStatus.expired, actorUserId, reason: reason ?? 'deposit not received' },
      });
      if (booking.slotId) {
        await tx.appointmentSlot.updateMany({
          where: { id: booking.slotId, bookedCount: { gt: 0 } },
          data: { bookedCount: { decrement: 1 }, version: { increment: 1 } },
        });
      }
      await this.audit.log(tx, {
        actorUserId,
        action: 'booking.deposit_not_received',
        entityType: 'booking',
        entityId: bookingId,
        businessId: booking.businessId,
        branchId: booking.branchId,
        after: { depositStatus: 'not_received' },
      });
      return updated;
    });
  }

  private async loadOwnBooking(userId: string, bookingId: string) {
    const booking = await this.prisma.booking.findUnique({ where: { id: bookingId } });
    if (!booking) throw new NotFoundException({ code: 'BOOKING_NOT_FOUND', message: 'Unknown booking' });
    if (booking.customerUserId !== userId) {
      throw new ForbiddenException({ code: 'NOT_YOUR_BOOKING', message: 'This booking belongs to another customer' });
    }
    return booking;
  }

  private async loadBranchBooking(access: Access, bookingId: string) {
    const booking = await this.prisma.booking.findUnique({ where: { id: bookingId } });
    if (!booking) throw new NotFoundException({ code: 'BOOKING_NOT_FOUND', message: 'Unknown booking' });
    this.access.assertBranch(access, { id: booking.branchId, businessId: booking.businessId });
    return booking;
  }
}
