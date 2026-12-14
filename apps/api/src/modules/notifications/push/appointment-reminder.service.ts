import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../../common/prisma/prisma.service';
import { PushService } from './push.service';

/**
 * Appointment reminders. The scan runs from the same scheduled job as the
 * subscription reminders; it is idempotent, so running it hourly is cheap and
 * running it twice sends nothing twice.
 *
 * Two moments: the day before, and two hours before. Both are recorded in
 * appointment_reminders, one row per booking and moment.
 */
@Injectable()
export class AppointmentReminderService {
  private readonly logger = new Logger(AppointmentReminderService.name);

  private static readonly MOMENTS = [
    { kind: 'd1', hoursBefore: 24 },
    { kind: 'h2', hoursBefore: 2 },
  ] as const;

  constructor(private readonly prisma: PrismaService, private readonly push: PushService) {}

  async run(now: Date = new Date()) {
    const result = { due: 0, sent: 0, skipped: 0, failed: 0, pushConfigured: this.push.isConfigured() };
    // With no FCM credentials nothing is claimed and nothing is marked: the scan
    // reports what it would do and leaves the bookings untouched, so the first
    // real run after the credentials arrive still reminds everyone.
    if (!result.pushConfigured) return result;

    for (const moment of AppointmentReminderService.MOMENTS) {
      const until = new Date(now.getTime() + moment.hoursBefore * 3_600_000);
      // Appointments still ahead, inside this moment's window, and not yet reminded.
      const bookings = await this.prisma.booking.findMany({
        where: {
          scheduledAt: { gt: now, lte: until },
          status: { in: ['pending', 'confirmed', 'approaching'] },
          appointmentReminders: { none: { kind: moment.kind } },
        },
        select: {
          id: true,
          customerUserId: true,
          scheduledAt: true,
          status: true,
          businessId: true,
          branchId: true,
          service: { select: { nameAr: true } },
          branch: { select: { nameAr: true, timezone: true, business: { select: { nameAr: true } } } },
          employee: { select: { user: { select: { fullName: true } } } },
        },
        take: 200,
        orderBy: { scheduledAt: 'asc' },
      });

      for (const booking of bookings) {
        result.due += 1;
        // Claim the moment first: two scans running at once cannot both send it.
        try {
          await this.prisma.appointmentReminder.create({ data: { bookingId: booking.id, kind: moment.kind } });
        } catch {
          result.skipped += 1;
          continue;
        }
        try {
          await this.push.appointmentReminder(booking, moment.kind);
          await this.prisma.appointmentReminder.update({
            where: { bookingId_kind: { bookingId: booking.id, kind: moment.kind } },
            data: { sentAt: new Date() },
          });
          result.sent += 1;
        } catch (error) {
          this.logger.warn(`appointment reminder failed for ${booking.id}: ${(error as Error).message}`);
          result.failed += 1;
        }
      }
    }
    return result;
  }
}
