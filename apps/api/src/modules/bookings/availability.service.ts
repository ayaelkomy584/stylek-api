import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { BookingStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { ACTIVE_STATUSES } from './booking-status';
import { clockFromMinutes, localDayRange, localDate, minutesFromClock, weekdayOf, zonedToUtc } from '../../common/tz';
import { publiclyVisibleBusinessWhere } from '../../common/subscription-gate';
import { PushService } from '../notifications/push/push.service';

/** Everything a lapse notice needs, in the same shape the other booking notices use. */
const EXPIRY_INCLUDE = {
  branch: { select: { nameAr: true, timezone: true, business: { select: { nameAr: true } } } },
  service: { select: { nameAr: true } },
  employee: { select: { user: { select: { fullName: true } } } },
  customer: { select: { fullName: true } },
} as const;

export type AvailabilityReason = 'HOLIDAY' | 'NO_WORKING_HOURS' | 'NO_EMPLOYEE_FOR_SERVICE' | 'FULLY_BOOKED' | null;

/** One sentence per reason, exactly as the product owner wrote them. */
export const AVAILABILITY_REASON_AR: Record<Exclude<AvailabilityReason, null>, string> = {
  HOLIDAY: 'المكان مش فاتح في اليوم ده. جرّب يوم تاني.',
  NO_WORKING_HOURS: 'المكان لسه محددش مواعيده في اليوم ده. جرّب يوم تاني.',
  NO_EMPLOYEE_FOR_SERVICE: 'لسه مفيش حد في المكان ده بيعمل الخدمة دي. جرّب خدمة تانية أو مكان تاني.',
  FULLY_BOOKED: 'المواعيد كلها في اليوم ده محجوزة. جرّب يوم تاني.',
};

export type SlotOffer = {
  startsAt: string;
  endsAt: string;
  /** The branch's own wall clock, so the app never has to convert again. */
  localDate: string;
  localTime: string;
  employeeId: string;
  employeeName: string | null;
  available: boolean;
};


@Injectable()
export class AvailabilityService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly push: PushService,
  ) {}

  /** Frees slots held by pending requests that ran out of time. Called before every read or write that depends on capacity. */
  /**
   * Lapse holds whose time ran out. Scoped to the branch (or the customer) the
   * caller is asking about, and capped per run: this runs on the availability
   * endpoint and on every booking write, so it must never walk the whole
   * platform's pending rows to answer one request. The unscoped call is the
   * scheduled job's, and it takes the oldest 200 each time it runs.
   */
  async expireStale(now = new Date(), scope?: { branchId?: string; customerUserId?: string }): Promise<number> {
    const stale = await this.prisma.booking.findMany({
      where: {
        status: BookingStatus.pending,
        expiresAt: { not: null, lt: now },
        ...(scope?.branchId ? { branchId: scope.branchId } : {}),
        ...(scope?.customerUserId ? { customerUserId: scope.customerUserId } : {}),
      },
      orderBy: { expiresAt: 'asc' },
      take: 200,
      select: { id: true, slotId: true, branchId: true },
    });
    let expired = 0;
    for (const booking of stale) {
      // Conditional on the row still being pending: the scheduled sweep and the
      // lazy sweep inside a read can both pick up the same hold, and only the
      // one whose update matches may decrement the slot and tell the customer.
      const claimed = await this.prisma.$transaction(async (tx) => {
        const moved = await tx.booking.updateMany({
          where: { id: booking.id, status: BookingStatus.pending },
          data: { status: BookingStatus.expired },
        });
        if (moved.count === 0) return false;
        await tx.bookingEvent.create({
          data: { bookingId: booking.id, fromStatus: BookingStatus.pending, toStatus: BookingStatus.expired, reason: 'hold expired' },
        });
        if (booking.slotId) {
          await tx.appointmentSlot.updateMany({
            where: { id: booking.slotId, bookedCount: { gt: 0 } },
            data: { bookedCount: { decrement: 1 } },
          });
        }
        return true;
      });
      if (!claimed) continue;
      expired += 1;
      // After the row is committed, so a notice never describes a lapse that
      // rolled back. The customer is the one who needs to hear it.
      const lapsed = await this.prisma.booking.findUnique({ where: { id: booking.id }, include: EXPIRY_INCLUDE });
      if (lapsed) await this.push.bookingChanged(lapsed, null);
    }
    return expired;
  }

  async availability(params: {
    branchId: string;
    serviceId: string;
    date: string;
    employeeId?: string;
    /**
     * How far ahead a time must be to be offered at all. The public page asks
     * for 120, so a slot the guest booking would refuse is never shown.
     */
    leadMinutes?: number;
  }): Promise<{
    date: string;
    timezone: string;
    serviceId: string;
    durationMinutes: number;
    slots: SlotOffer[];
    /** Why the list is empty, so the app can explain it instead of showing a blank day. */
    reason: AvailabilityReason;
    /** The same reason in the customer's words, supplied by the product owner. */
    reasonAr: string | null;
  }> {
    await this.expireStale(new Date(), { branchId: params.branchId });

    const day = new Date(`${params.date}T00:00:00.000Z`);
    if (Number.isNaN(day.getTime())) {
      throw new BadRequestException({ code: 'INVALID_DATE', message: 'Use YYYY-MM-DD' });
    }

    const branch = await this.prisma.branch.findFirst({
      where: { id: params.branchId, status: 'active', deletedAt: null, business: publiclyVisibleBusinessWhere() },
      select: { id: true, businessId: true, timezone: true },
    });
    if (!branch) throw new NotFoundException({ code: 'BRANCH_NOT_FOUND', message: 'This branch is not available' });

    const service = await this.prisma.service.findFirst({
      where: { id: params.serviceId, branchId: params.branchId, isActive: true, deletedAt: null },
      select: { id: true, durationMinutes: true },
    });
    if (!service) throw new NotFoundException({ code: 'SERVICE_NOT_FOUND', message: 'This service is not offered here' });

    const timeZone = branch.timezone;
    const weekday = weekdayOf(params.date);
    const hours = await this.prisma.branchWorkingHours.findMany({
      where: { branchId: params.branchId, weekday, isClosed: false },
      orderBy: { opensAt: 'asc' },
    });
    const holiday = await this.prisma.branchHoliday.findFirst({
      where: { branchId: params.branchId, date: day },
    });
    if (holiday || hours.length === 0) {
      return {
        date: params.date,
        timezone: timeZone,
        serviceId: params.serviceId,
        durationMinutes: service.durationMinutes,
        slots: [],
        reason: holiday ? 'HOLIDAY' : 'NO_WORKING_HOURS',
        reasonAr: holiday ? AVAILABILITY_REASON_AR.HOLIDAY : AVAILABILITY_REASON_AR.NO_WORKING_HOURS,
      };
    }

    const employees = await this.prisma.employee.findMany({
      where: {
        branchId: params.branchId,
        isActive: true,
        acceptsBookings: true,
        ...(params.employeeId ? { id: params.employeeId } : {}),
        services: { some: { serviceId: params.serviceId } },
      },
      select: { id: true, user: { select: { fullName: true } } },
    });
    if (employees.length === 0) {
      return {
        date: params.date,
        timezone: timeZone,
        serviceId: params.serviceId,
        durationMinutes: service.durationMinutes,
        slots: [],
        reason: 'NO_EMPLOYEE_FOR_SERVICE',
        reasonAr: AVAILABILITY_REASON_AR.NO_EMPLOYEE_FOR_SERVICE,
      };
    }

    // The day is the branch's day, not a UTC day: that is what stops a late
    // slot from slipping into the next local date.
    const { start: dayStart, end: dayEnd } = localDayRange(params.date, timeZone);
    const taken = await this.prisma.booking.findMany({
      where: {
        branchId: params.branchId,
        employeeId: { in: employees.map((e) => e.id) },
        status: { in: ACTIVE_STATUSES },
        scheduledAt: { gte: dayStart, lt: dayEnd },
      },
      select: { employeeId: true, scheduledAt: true, service: { select: { durationMinutes: true } } },
    });

    // A slot row that is already at capacity blocks the time even if its booking
    // later reached a terminal state, so the two views can never disagree.
    const fullSlots = await this.prisma.appointmentSlot.findMany({
      where: {
        branchId: params.branchId,
        startsAt: { gte: dayStart, lt: dayEnd },
        bookedCount: { gte: 1 },
      },
      select: { employeeId: true, startsAt: true, bookedCount: true, capacity: true },
    });
    const fullKeys = new Set(
      fullSlots.filter((s) => s.bookedCount >= s.capacity).map((s) => `${s.employeeId}|${s.startsAt.toISOString()}`),
    );

    const offers: SlotOffer[] = [];
    for (const employee of employees) {
      const busy = taken
        .filter((b) => b.employeeId === employee.id && b.scheduledAt)
        .map((b) => ({
          start: (b.scheduledAt as Date).getTime(),
          end: (b.scheduledAt as Date).getTime() + b.service.durationMinutes * 60000,
        }));

      for (const window of hours) {
        const open = minutesFromClock(window.opensAt);
        const close = minutesFromClock(window.closesAt);
        for (let minute = open; minute + service.durationMinutes <= close; minute += service.durationMinutes) {
          const startsAt = zonedToUtc(params.date, minute, timeZone);
          const endsAt = new Date(startsAt.getTime() + service.durationMinutes * 60000);
          const overlaps =
            busy.some((b) => startsAt.getTime() < b.end && endsAt.getTime() > b.start) ||
            fullKeys.has(`${employee.id}|${startsAt.toISOString()}`);
          offers.push({
            startsAt: startsAt.toISOString(),
            endsAt: endsAt.toISOString(),
            localDate: params.date,
            localTime: clockFromMinutes(minute),
            employeeId: employee.id,
            employeeName: employee.user?.fullName ?? null,
            available: !overlaps,
          });
        }
      }
    }

    const lead = Math.max(0, Math.min(1440, Math.round(params.leadMinutes ?? 0)));
    const cutoff = Date.now() + lead * 60000;
    const offered = lead > 0 ? offers.filter((slot) => new Date(slot.startsAt).getTime() >= cutoff) : offers;
    offered.sort((a, b) => a.startsAt.localeCompare(b.startsAt));
    return {
      date: params.date,
      timezone: timeZone,
      serviceId: params.serviceId,
      durationMinutes: service.durationMinutes,
      slots: offered,
      reason: offers.some((o) => o.available) ? null : 'FULLY_BOOKED',
      reasonAr: offers.some((o) => o.available) ? null : AVAILABILITY_REASON_AR.FULLY_BOOKED,
    };
  }

  /** Fewest bookings today wins; ties go to the employee with the earliest finish. */
  async pickEmployee(branchId: string, serviceId: string, startsAt: Date, durationMinutes: number): Promise<string | null> {
    const employees = await this.prisma.employee.findMany({
      where: { branchId, isActive: true, acceptsBookings: true, services: { some: { serviceId } } },
      select: { id: true },
    });
    if (employees.length === 0) return null;

    const zone = await this.prisma.branch.findUnique({ where: { id: branchId }, select: { timezone: true } });
    const { start: dayStart, end: dayEnd } = localDayRange(localDate(startsAt, zone?.timezone ?? 'Africa/Cairo'), zone?.timezone ?? 'Africa/Cairo');
    const counts = await this.prisma.booking.groupBy({
      by: ['employeeId'],
      where: { employeeId: { in: employees.map((e) => e.id) }, status: { in: ACTIVE_STATUSES }, scheduledAt: { gte: dayStart, lt: dayEnd } },
      _count: { _all: true },
    });

    const overlapping = await this.prisma.booking.findMany({
      where: {
        employeeId: { in: employees.map((e) => e.id) },
        status: { in: ACTIVE_STATUSES },
        scheduledAt: { gte: new Date(startsAt.getTime() - 4 * 60 * 60 * 1000), lt: new Date(startsAt.getTime() + durationMinutes * 60000) },
      },
      select: { employeeId: true, scheduledAt: true, service: { select: { durationMinutes: true } } },
    });

    const free = employees.filter((employee) => {
      const conflict = overlapping.some((b) => {
        if (b.employeeId !== employee.id || !b.scheduledAt) return false;
        const start = b.scheduledAt.getTime();
        const end = start + b.service.durationMinutes * 60000;
        return startsAt.getTime() < end && startsAt.getTime() + durationMinutes * 60000 > start;
      });
      return !conflict;
    });
    if (free.length === 0) return null;

    free.sort((a, b) => {
      const countA = counts.find((c) => c.employeeId === a.id)?._count._all ?? 0;
      const countB = counts.find((c) => c.employeeId === b.id)?._count._all ?? 0;
      return countA - countB;
    });
    return free[0].id;
  }
}
