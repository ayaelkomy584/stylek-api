import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../../common/prisma/prisma.service';
import { FcmService } from './fcm.service';
import { NotificationsService, type NotificationType } from '../inbox/notifications.service';
import { notificationText } from './notification-text';

/**
 * Who gets told what, and with which payload. One place, so the in-app inbox and
 * the phone push always carry the same data: a row in the table is written first,
 * then the same object is pushed (flattened to strings, which is what FCM takes).
 */
@Injectable()
export class PushService {
  private readonly logger = new Logger(PushService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly fcm: FcmService,
    private readonly inbox: NotificationsService,
  ) {}

  isConfigured(): boolean {
    return this.fcm.isConfigured();
  }

  /** Local day and clock in the branch's own timezone, so the app never converts. */
  private local(scheduledAt: Date | null, timeZone: string) {
    if (!scheduledAt) return { localDate: null as string | null, localTime: null as string | null };
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(scheduledAt);
    const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
    return { localDate: `${get('year')}-${get('month')}-${get('day')}`, localTime: `${get('hour')}:${get('minute')}` };
  }

  /** The payload every booking notification carries, whatever the type. */
  private bookingData(booking: any) {
    const zone = booking.branch?.timezone ?? 'Africa/Cairo';
    const { localDate, localTime } = this.local(booking.scheduledAt ?? null, zone);
    return {
      bookingId: booking.id,
      businessId: booking.businessId,
      businessName: booking.branch?.business?.nameAr ?? null,
      branchId: booking.branchId,
      branchName: booking.branch?.nameAr ?? null,
      customerName: booking.customer?.fullName ?? null,
      serviceName: booking.service?.nameAr ?? null,
      employeeName: booking.employee?.user?.fullName ?? null,
      startsAt: booking.scheduledAt ? new Date(booking.scheduledAt).toISOString() : null,
      localDate,
      localTime,
      status: booking.status,
    };
  }

  /** One notification: the row, then the push, both carrying the same data. */
  async emit(userId: string, type: NotificationType, data: Record<string, unknown>) {
    await this.inbox.emit(userId, type, data).catch((error) => {
      this.logger.warn(`notification row failed for ${type}: ${(error as Error).message}`);
    });
    await this.push(userId, type, data);
  }

  /** Every phone this account has registered. */
  async push(userId: string, type: NotificationType, data: Record<string, unknown>): Promise<{ sent: number; pruned: number }> {
    if (!this.fcm.isConfigured()) return { sent: 0, pruned: 0 };
    const devices = await this.prisma.deviceToken.findMany({ where: { userId }, select: { id: true, token: true } });
    // FCM only carries strings, so the same object is flattened for the wire.
    const wire: Record<string, string> = { type };
    for (const [key, value] of Object.entries(data)) {
      if (value != null) wire[key] = String(value);
    }
    let sent = 0;
    let pruned = 0;
    // The same sentences the app would draw, so the banner and the list agree.
    const words = notificationText(type, data);
    for (const device of devices) {
      const result = await this.fcm.send(device.token, wire, words);
      if (result === 'sent') {
        sent += 1;
        await this.prisma.deviceToken.update({ where: { id: device.id }, data: { lastSeenAt: new Date() } }).catch(() => undefined);
      } else if (result === 'unregistered') {
        await this.prisma.deviceToken.delete({ where: { id: device.id } }).catch(() => undefined);
        pruned += 1;
      }
    }
    return { sent, pruned };
  }

  async ownerOf(businessId: string): Promise<string | null> {
    const business = await this.prisma.business.findUnique({ where: { id: businessId }, select: { ownerUserId: true } });
    return business?.ownerUserId ?? null;
  }

  /** A new booking, told to the business owner. Never to the customer who just made it. */
  async bookingCreated(booking: any) {
    const owner = await this.ownerOf(booking.businessId);
    if (!owner) return;
    await this.emit(owner, 'booking_new', this.bookingData(booking));
  }

  /**
   * A booking changed state. The side that did not do it hears about it: a
   * customer learns the shop confirmed or rejected, and a cancellation goes to
   * whichever side did not cancel.
   */
  async bookingChanged(booking: any, actorUserId: string | null) {
    const data = this.bookingData(booking);
    const owner = await this.ownerOf(booking.businessId);
    const actorIsCustomer = actorUserId != null && actorUserId === booking.customerUserId;

    // A request the branch never answered lapses on its own; the customer is the
    // one who needs to hear it, and the row carries the same data as the rest.
    if (booking.status === 'expired') {
      await this.emit(booking.customerUserId, 'booking_expired', data);
      return;
    }
    if (booking.status === 'confirmed' || booking.status === 'rejected') {
      await this.emit(booking.customerUserId, booking.status === 'confirmed' ? 'booking_confirmed' : 'booking_rejected', data);
      return;
    }
    if (booking.status === 'cancelled') {
      const cancelledBy = actorIsCustomer ? 'customer' : 'business';
      if (actorIsCustomer && owner) {
        await this.emit(owner, 'booking_cancelled', { ...data, cancelledBy });
      } else {
        await this.emit(booking.customerUserId, 'booking_cancelled', { ...data, cancelledBy });
      }
    }
  }

  /** The customer, before the appointment. */
  async appointmentReminder(booking: any, moment: string) {
    await this.emit(booking.customerUserId, 'appointment_reminder', { ...this.bookingData(booking), moment });
  }

  /** The owner, at each of the four subscription moments. */
  async subscriptionReminder(ownerUserId: string, params: { businessId: string; businessName: string; kind: string; endsAt: Date | null; daysLeft: number | null }) {
    await this.emit(ownerUserId, 'subscription_reminder', {
      businessId: params.businessId,
      businessName: params.businessName,
      kind: params.kind,
      endsAt: params.endsAt ? params.endsAt.toISOString() : null,
      daysLeft: params.daysLeft,
    });
  }
}
