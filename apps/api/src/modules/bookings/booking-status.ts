import { BookingStatus } from '@prisma/client';

/** Allowed transitions. Anything else is refused with 409 INVALID_TRANSITION. */
export const TRANSITIONS: Record<BookingStatus, BookingStatus[]> = {
  pending: ['deposit_pending', 'confirmed', 'rejected', 'cancelled', 'expired'],
  deposit_pending: ['confirmed', 'rejected', 'cancelled', 'expired'],
  confirmed: ['approaching', 'in_service', 'completed', 'cancelled', 'no_show'],
  approaching: ['in_service', 'completed', 'no_show', 'cancelled'],
  in_service: ['completed'],
  // A booking the clock completed can still be corrected: a centre that realises
  // nobody turned up marks no-show, and that is a correction, not a new booking.
  completed: ['no_show'],
  cancelled: [],
  rejected: [],
  no_show: [],
  expired: [],
};

export const ACTIVE_STATUSES: BookingStatus[] = ['pending', 'deposit_pending', 'confirmed', 'approaching', 'in_service'];

export const isActive = (status: BookingStatus): boolean => ACTIVE_STATUSES.includes(status);

export const canTransition = (from: BookingStatus, to: BookingStatus): boolean =>
  TRANSITIONS[from].includes(to);

/**
 * Which bookings the clock has finished: the slot is over, the service has run
 * its length, and the grace has passed. Pure, so the rule can be tested without a
 * database and read by anyone wondering why a booking completed itself.
 */
export const dueForCompletion = <T extends { scheduledAt: Date | null; service?: { durationMinutes: number } | null }>(
  rows: T[],
  now: Date,
  graceHours: number,
): T[] =>
  rows.filter(
    (row) =>
      row.scheduledAt != null &&
      row.scheduledAt.getTime() + (row.service?.durationMinutes ?? 0) * 60_000 + graceHours * 3_600_000 <= now.getTime(),
  );
