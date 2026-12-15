/**
 * How long a request may wait for the branch to answer, in the owner's words:
 * "the soonest of twelve hours from now and two hours before the appointment,
 * with a floor of fifteen minutes from now".
 *
 * So a request made at midnight for a 10:00 slot lives until 08:00, and a
 * request made for a slot that is already inside the two-hour cut-off still
 * gets fifteen minutes rather than expiring on arrival.
 */
export const REQUEST_WINDOW_HOURS = 12;
export const REQUEST_CUTOFF_HOURS = 2;
export const REQUEST_FLOOR_MINUTES = 15;

export function requestExpiresAt(scheduledAt: Date, now = new Date()): Date {
  const windowEnd = now.getTime() + REQUEST_WINDOW_HOURS * 60 * 60 * 1000;
  const cutoff = scheduledAt.getTime() - REQUEST_CUTOFF_HOURS * 60 * 60 * 1000;
  const floor = now.getTime() + REQUEST_FLOOR_MINUTES * 60 * 1000;
  return new Date(Math.max(floor, Math.min(windowEnd, cutoff)));
}
