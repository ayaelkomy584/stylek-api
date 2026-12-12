import { BookingStatus } from '@prisma/client';

/** Allowed transitions. Anything else is refused with 409 INVALID_TRANSITION. */
export const TRANSITIONS: Record<BookingStatus, BookingStatus[]> = {
  pending: ['deposit_pending', 'confirmed', 'rejected', 'cancelled', 'expired'],
  deposit_pending: ['confirmed', 'rejected', 'cancelled', 'expired'],
  confirmed: ['approaching', 'in_service', 'completed', 'cancelled', 'no_show'],
  approaching: ['in_service', 'completed', 'no_show', 'cancelled'],
  in_service: ['completed'],
  completed: [],
  cancelled: [],
  rejected: [],
  no_show: [],
  expired: [],
};

export const ACTIVE_STATUSES: BookingStatus[] = ['pending', 'deposit_pending', 'confirmed', 'approaching', 'in_service'];

export const isActive = (status: BookingStatus): boolean => ACTIVE_STATUSES.includes(status);

export const canTransition = (from: BookingStatus, to: BookingStatus): boolean =>
  TRANSITIONS[from].includes(to);
