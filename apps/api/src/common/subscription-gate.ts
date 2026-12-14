import { ForbiddenException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

/**
 * A subscription is running while its period has not ended: an active or grace
 * subscription before endsAt, or a trial before trialEndsAt. Everything else -
 * expired, cancelled, a trial that ran out, or no subscription row at all - is
 * not running.
 */
export const runningSubscriptionWhere = (now: Date = new Date()): Prisma.BusinessSubscriptionWhereInput => ({
  OR: [
    { status: 'active', endsAt: { gt: now } },
    { status: 'grace', endsAt: { gt: now } },
    { status: 'trialing', trialEndsAt: { gt: now } },
  ],
});

/**
 * The one filter every public surface shares: an approved business whose
 * subscription is running. A business that never activated or whose period
 * lapsed disappears from home, search, top rated, offers, nearby and its own
 * branch page, because they all read through this.
 */
export const publiclyVisibleBusinessWhere = (now: Date = new Date()): Prisma.BusinessWhereInput => ({
  status: 'approved',
  subscriptions: { some: runningSubscriptionWhere(now) },
});

export type SubscriptionSnapshot = {
  status: string;
  trialEndsAt?: Date | null;
  endsAt?: Date | null;
};

export const isSubscriptionRunning = (row: SubscriptionSnapshot | null | undefined, now: Date = new Date()): boolean => {
  if (!row) return false;
  if (row.status === 'expired' || row.status === 'cancelled') return false;
  const ends = row.status === 'trialing' ? row.trialEndsAt : row.endsAt;
  return ends != null && ends.getTime() > now.getTime();
};

/** What a customer sees when they try to book a place that is not running. */
export const NOT_ACCEPTING_BOOKINGS = {
  code: 'BUSINESS_NOT_ACCEPTING_BOOKINGS',
  message: 'This place is not accepting bookings right now',
  messageAr: 'المكان مش بيستقبل حجوزات دلوقتي. جرّب مكان تاني أو ابعت لنا بعد شوية',
};

/** Booking writes refuse with this, so the app can show a clear sentence instead of a generic error. */
export function assertSubscriptionRunning(row: SubscriptionSnapshot | null | undefined, now: Date = new Date()): void {
  if (!isSubscriptionRunning(row, now)) throw new ForbiddenException(NOT_ACCEPTING_BOOKINGS);
}

/**
 * The one state the whole server agrees on. A business is in exactly one of
 * these four, computed here and nowhere else, from the trial end and the paid
 * until date. The app reads this value; it never works it out itself.
 */
export type SubscriptionState = 'trialing' | 'active' | 'expired' | 'cancelled';

export const subscriptionState = (row: SubscriptionSnapshot | null | undefined, now: Date = new Date()): SubscriptionState => {
  if (!row) return 'expired';
  if (row.status === 'cancelled') return 'cancelled';
  if (row.status === 'trialing') {
    return row.trialEndsAt != null && row.trialEndsAt.getTime() > now.getTime() ? 'trialing' : 'expired';
  }
  if (row.status === 'active' || row.status === 'grace') {
    return row.endsAt != null && row.endsAt.getTime() > now.getTime() ? 'active' : 'expired';
  }
  return 'expired';
};
