import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../../common/prisma/prisma.service';
import { FcmService, type PushPayload } from './fcm.service';

/**
 * Who gets told what. One place, so a booking that changes state notifies the
 * same people however it changed.
 */
@Injectable()
export class PushService {
  private readonly logger = new Logger(PushService.name);

  constructor(private readonly prisma: PrismaService, private readonly fcm: FcmService) {}

  isConfigured(): boolean {
    return this.fcm.isConfigured();
  }

  /** Every phone this account has registered. */
  async sendToUser(userId: string, payload: PushPayload): Promise<{ sent: number; pruned: number }> {
    if (!this.fcm.isConfigured()) return { sent: 0, pruned: 0 };
    const devices = await this.prisma.deviceToken.findMany({ where: { userId }, select: { id: true, token: true } });
    let sent = 0;
    let pruned = 0;
    for (const device of devices) {
      const result = await this.fcm.send(device.token, payload);
      if (result === 'sent') {
        sent += 1;
        await this.prisma.deviceToken.update({ where: { id: device.id }, data: { lastSeenAt: new Date() } }).catch(() => undefined);
      } else if (result === 'unregistered') {
        // FCM says this token is gone: drop it rather than retry it forever.
        await this.prisma.deviceToken.delete({ where: { id: device.id } }).catch(() => undefined);
        pruned += 1;
      }
    }
    return { sent, pruned };
  }

  /** The owner of the business a booking belongs to. */
  async ownerOf(businessId: string): Promise<string | null> {
    const business = await this.prisma.business.findUnique({ where: { id: businessId }, select: { ownerUserId: true } });
    return business?.ownerUserId ?? null;
  }

  /**
   * A new booking, told to the business owner. Never to the customer who just
   * made it: he was on the screen when it happened.
   */
  async bookingCreated(businessId: string, bookingId: string) {
    const owner = await this.ownerOf(businessId);
    if (!owner) return;
    await this.sendToUser(owner, { type: 'booking_new', bookingId });
  }

  /**
   * A booking changed state. The side that did not do it hears about it:
   * a customer learns the shop confirmed or rejected, and a cancellation goes to
   * whichever side did not cancel.
   */
  async bookingChanged(params: {
    businessId: string;
    bookingId: string;
    to: string;
    actorUserId: string | null;
    customerUserId: string;
  }) {
    const { businessId, bookingId, to, actorUserId, customerUserId } = params;
    const owner = await this.ownerOf(businessId);
    const actorIsCustomer = actorUserId != null && actorUserId === customerUserId;

    if (to === 'confirmed' || to === 'rejected') {
      await this.sendToUser(customerUserId, { type: to === 'confirmed' ? 'booking_confirmed' : 'booking_rejected', bookingId });
      return;
    }
    if (to === 'cancelled') {
      if (actorIsCustomer && owner) {
        await this.sendToUser(owner, { type: 'booking_cancelled', bookingId });
      } else {
        await this.sendToUser(customerUserId, { type: 'booking_cancelled', bookingId });
      }
    }
  }

  /** The customer, before the appointment. */
  async appointmentReminder(customerUserId: string, bookingId: string) {
    await this.sendToUser(customerUserId, { type: 'appointment_reminder', bookingId });
  }
}
