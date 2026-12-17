import { Injectable, Logger } from '@nestjs/common';
import { localDate, localTime } from '../../../common/tz';
import { PrismaService } from '../../../common/prisma/prisma.service';
import { DeliveryService } from './delivery.service';

/**
 * The words a centre receives. Like the subscription reminders, they are the
 * product owner's sentences, taken from the app's own notification copy so the
 * e-mail says what the bell says. A kind with no text sends nothing at all,
 * because a message in wording nobody chose is worse than no message.
 *
 * The hold line is the product owner's sentence, in his words, and it is
 * deliberately separate so it can be replaced without touching the rest. It
 * names the clock as a duration rather than a timestamp: what the owner needs to
 * know is that twelve hours are running, not the minute they end.
 */
export const HOLD_LINE = 'الطلب مستني موافقتك. عندك {duration} ترد فيها، وبعدها بيتلغي لوحده. افتح التطبيق وردّ عليه.';

/**
 * How long the owner has, in his Egyptian forms. The number is the real time
 * left at the moment of sending, taken from expiresAt, never a rounded ceiling:
 * the app prints a live countdown from the same field and the two must agree.
 */
export function holdDurationArabic(minutesLeft: number): string {
  const minutes = Math.max(1, Math.floor(minutesLeft));
  if (minutes < 60) {
    if (minutes === 1) return 'دقيقة واحدة';
    if (minutes === 2) return 'دقيقتين';
    if (minutes <= 10) return `${minutes} دقايق`;
    return `${minutes} دقيقة`;
  }
  const hours = Math.floor(minutes / 60);
  if (hours === 1) return 'ساعة واحدة';
  if (hours === 2) return 'ساعتين';
  if (hours <= 10) return `${hours} ساعات`;
  return `${hours} ساعة`;
}

const TEXT = {
  /** A request landed on the centre and nobody has answered it. */
  requested: { subject: 'حجز جديد', body: '{customer} حجز {service} في {branch}{whenClause}.' },
  /** A queue spot, which has a day but no slot. Its own sentence, in his words. */
  queueRequested: { subject: 'طلب دور', body: '{customer} طلب دور ل{service} في {branch}{dayClause}.' },
  /** The customer cancelled, so the centre must know a slot came free. */
  cancelledByCustomer: { subject: 'العميل لغى حجزه', body: '{customer} لغى حجز {service}{whenClause}.' },
  /** The centre cancelled, so the customer must know before they turn up. */
  cancelledByOwner: { subject: 'الحجز اتلغى', body: '{business} لغى حجزك{whenClause}.' },
  /** The centre turned the request down. In practice this is the same news. */
  rejectedByOwner: { subject: 'الحجز مرفوض', body: '{business} رفض حجز {service}{whenClause}.' },
} as const;

type Kind = keyof typeof TEXT;

/**
 * The booking-mail ceiling, read from the environment. Anything that is not a
 * positive number falls back to the default, because an empty or malformed value
 * must never mean "send nothing": that would silence the one channel a centre
 * has until push exists.
 */
export const DEFAULT_BOOKING_MAIL_CAP = 200;
export function bookingMailCap(raw: string | undefined): number {
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : DEFAULT_BOOKING_MAIL_CAP;
}

/**
 * The e-mail a centre and its customer get when something happens to a booking.
 * It exists because push is not configured in any build yet: without this the
 * owner only finds out when he next opens the app, and a customer who has had a
 * booking cancelled finds out at the door.
 *
 * Every send happens after the booking is committed and never inside its
 * transaction, and a mail failure is logged rather than thrown: a booking must
 * not fail because a mailbox did.
 */
@Injectable()
export class BookingMailService {
  private readonly logger = new Logger(BookingMailService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly delivery: DeliveryService,
  ) {}

  /** A new request, told to the business owner. A queue spot has its own sentence. */
  async requested(bookingId: string): Promise<void> {
    const booking = await this.load(bookingId);
    await this.sendFor(bookingId, booking?.type === 'queue' ? 'queueRequested' : 'requested');
  }

  /**
   * A booking changed state. The side that did not do it hears about it, the
   * same rule the in-app bell follows: a customer learns the centre cancelled,
   * and the centre learns the customer did.
   */
  async changed(bookingId: string, actorUserId: string | null): Promise<void> {
    const booking = await this.load(bookingId);
    if (!booking) return;
    // A centre's "no" arrives as a rejection, not a cancellation, and to the
    // customer it is the same news: the time is not theirs any more.
    if (booking.status === 'rejected') {
      await this.sendFor(bookingId, 'rejectedByOwner');
      return;
    }
    if (booking.status !== 'cancelled') return;
    const byCustomer = actorUserId != null && actorUserId === booking.customerUserId;
    await this.sendFor(bookingId, byCustomer ? 'cancelledByCustomer' : 'cancelledByOwner');
  }

  private async load(bookingId: string) {
    return this.prisma.booking.findUnique({
      where: { id: bookingId },
      select: {
        id: true,
        status: true,
        type: true,
        requestedDate: true,
        customerUserId: true,
        scheduledAt: true,
        expiresAt: true,
        businessId: true,
        service: { select: { nameAr: true } },
        branch: { select: { nameAr: true, timezone: true, business: { select: { nameAr: true } } } },
        customer: { select: { fullName: true, email: true } },
      },
    });
  }

  private async sendFor(bookingId: string, kind: Kind): Promise<void> {
    try {
      const booking = await this.load(bookingId);
      if (!booking) return;
      const text = TEXT[kind];
      if (!text) return;

      const timezone = booking.branch?.timezone ?? 'Africa/Cairo';
      const when = booking.scheduledAt
        ? `${localDate(booking.scheduledAt, timezone)} الساعة ${localTime(booking.scheduledAt, timezone)}`
        : '';
      const deadline = booking.expiresAt
        ? `${localDate(booking.expiresAt, timezone)} الساعة ${localTime(booking.expiresAt, timezone)}`
        : '';

      // A queue request has a day, not a time, so the clause is left out rather
      // than rendered empty: "… في الفرع، ." is a sentence nobody wrote.
      const whenClause = when ? `، ${when}` : '';
      // A queue request names its day, but only when it is not today: printing
      // today's date back at the shop is noise.
      const day = booking.requestedDate
        ? `${String(booking.requestedDate.getUTCDate()).padStart(2, '0')}/${String(booking.requestedDate.getUTCMonth() + 1).padStart(2, '0')}`
        : '';
      const today = localDate(new Date(), timezone).slice(5).split('-').reverse().join('/');
      const dayClause = day && day !== today ? `، ${day}` : '';
      const fill = (template: string): string =>
        template
          .replace('{customer}', booking.customer?.fullName?.trim() || 'عميل')
          .replace('{service}', booking.service?.nameAr ?? '')
          .replace('{branch}', booking.branch?.nameAr ?? '')
          .replace('{business}', booking.branch?.business?.nameAr ?? '')
          .replace('{whenClause}', whenClause)
          .replace('{dayClause}', dayClause)
          .replace('{deadline}', deadline);

      let body = fill(text.body);
      // The line carries the real time left, read from the same expiresAt the
      // app counts down from, so the mail can never name a deadline the screen
      // disagrees with a minute later.
      const isRequest = kind === 'requested' || kind === 'queueRequested';
      const minutesLeft = booking.expiresAt ? (booking.expiresAt.getTime() - Date.now()) / 60000 : 0;
      if (isRequest && HOLD_LINE && minutesLeft > 0) {
        body = `${body}\n\n${fill(HOLD_LINE).replace('{duration}', holdDurationArabic(minutesLeft))}`;
      }

      const to =
        kind === 'cancelledByOwner' || kind === 'rejectedByOwner'
          ? await this.customerEmail(booking.customerUserId)
          : await this.ownerEmail(booking.businessId);
      if (!to) {
        this.logger.warn(`no address for ${kind} on booking ${bookingId}`);
        return;
      }

      // Booking mail has its own ceiling. It shares one Brevo account with the
      // login codes, and a quiet failure at the shared ceiling would mean a
      // cancellation notice nobody ever saw.
      const cap = bookingMailCap(process.env.BOOKING_MAIL_DAILY_CAP);
      const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
      const sentRecently = await this.prisma.outboundMail.count({ where: { kind: 'booking', sentAt: { gte: since } } });
      if (sentRecently >= cap) {
        this.logger.warn(`booking mail ceiling reached (${sentRecently}/${cap} in 24h); ${kind} for ${bookingId} not sent`);
        return;
      }

      const result = await this.delivery.send({ to, subject: text.subject, body });
      if (!result.delivered) {
        this.logger.warn(`${kind} e-mail for booking ${bookingId} was not delivered`);
        return;
      }
      await this.prisma.outboundMail.create({ data: { kind: 'booking' } });
    } catch (error) {
      this.logger.warn(`booking mail failed: ${(error as Error).message}`);
    }
  }

  /** The owner of the business the booking landed on. */
  private async ownerEmail(businessId: string): Promise<string | null> {
    const business = await this.prisma.business.findUnique({
      where: { id: businessId },
      select: { ownerUserId: true },
    });
    if (!business?.ownerUserId) return null;
    const owner = await this.prisma.user.findUnique({
      where: { id: business.ownerUserId },
      select: { email: true },
    });
    return owner?.email?.trim() || null;
  }

  /** A guest has no address, and that is fine: the centre is the one who needs this. */
  private async customerEmail(userId: string | null): Promise<string | null> {
    if (!userId) return null;
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { email: true } });
    return user?.email?.trim() || null;
  }
}
