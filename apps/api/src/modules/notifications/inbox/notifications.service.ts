import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../common/prisma/prisma.service';

/**
 * The in-app inbox. One row per thing worth telling a person, written after the
 * transaction that caused it has committed, so a rollback never leaves a notice
 * about something that did not happen.
 *
 * A row is type plus data. No sentence: the Arabic lives in the app.
 */
export type NotificationType =
  | 'booking_new'
  | 'booking_confirmed'
  | 'booking_rejected'
  | 'booking_cancelled'
  | 'booking_expired'
  | 'appointment_reminder'
  | 'subscription_reminder';

@Injectable()
export class NotificationsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Writes the row. The payload is stored exactly as the caller built it. */
  async emit(userId: string, type: NotificationType, data: Record<string, unknown>) {
    return this.prisma.notification.create({
      data: { userId, type, data: data as object },
      select: { id: true, type: true, createdAt: true },
    });
  }

  /**
   * Newest first. Paging is by the created-at of the last row the caller has,
   * so a notification that arrives while someone scrolls does not shift the page.
   */
  async list(userId: string, params: { limit: number; before?: string }) {
    const rows = await this.prisma.notification.findMany({
      where: {
        userId,
        ...(params.before ? { createdAt: { lt: new Date(params.before) } } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: params.limit,
      select: { id: true, type: true, data: true, readAt: true, createdAt: true },
    });
    const unread = await this.unreadCount(userId);
    return {
      data: rows,
      unread,
      // The cursor for the next page; null when this page is the last.
      nextBefore: rows.length === params.limit ? rows[rows.length - 1]?.createdAt ?? null : null,
    };
  }

  unreadCount(userId: string) {
    return this.prisma.notification.count({ where: { userId, readAt: null } });
  }

  /** Only the owner of a row may change it; someone else's id answers the same as a missing one. */
  async markRead(userId: string, id: string) {
    const result = await this.prisma.notification.updateMany({
      where: { id, userId, readAt: null },
      data: { readAt: new Date() },
    });
    return { updated: result.count };
  }

  async markAllRead(userId: string) {
    const result = await this.prisma.notification.updateMany({
      where: { userId, readAt: null },
      data: { readAt: new Date() },
    });
    return { updated: result.count };
  }
}
