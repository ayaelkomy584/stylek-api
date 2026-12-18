import { dueForCompletion } from './booking-status';

/**
 * The clock finishing a booking. Before this, a booking only completed when the
 * owner tapped, which meant a real centre's bookings stayed confirmed for ever:
 * no review could be left, the customer's list showed last week as still booked,
 * and anything counting finished bookings read zero.
 */
describe('a booking the clock has finished', () => {
  const at = (iso: string) => new Date(iso);
  const booking = (scheduledAt: string, minutes = 30) => ({ id: scheduledAt, scheduledAt: at(scheduledAt), service: { durationMinutes: minutes } });

  it('completes once the slot, the service length and the grace are behind us', () => {
    const now = at('2026-12-18T14:00:00Z');
    // 12:00 slot, 30 minutes, two hours grace: done at 14:30, so not yet.
    expect(dueForCompletion([booking('2026-12-18T12:00:00Z')], now, 2)).toHaveLength(0);
    // One minute later it is.
    expect(dueForCompletion([booking('2026-12-18T12:00:00Z')], at('2026-12-18T14:30:01Z'), 2)).toHaveLength(1);
  });

  it('waits for the service to run its own length', () => {
    // 15:00 is past the half-hour service's grace (14:30) but not the two-hour
    // one's (16:00), so the length decides which booking the clock has finished.
    const now = at('2026-12-18T15:00:00Z');
    expect(dueForCompletion([booking('2026-12-18T12:00:00Z', 120)], now, 2)).toHaveLength(0);
    expect(dueForCompletion([booking('2026-12-18T12:00:00Z', 30)], now, 2)).toHaveLength(1);
  });

  it('leaves a booking with no slot time alone', () => {
    const rows = [{ id: 'x', scheduledAt: null, service: { durationMinutes: 30 } }];
    expect(dueForCompletion(rows, at('2026-12-18T14:00:00Z'), 2)).toHaveLength(0);
  });

  it('treats a zero grace as a setting, not a special case', () => {
    const now = at('2026-12-18T12:31:00Z');
    expect(dueForCompletion([booking('2026-12-18T12:00:00Z')], now, 0)).toHaveLength(1);
  });
});

describe('correcting a booking the clock completed', () => {
  it('allows no-show on a completed booking, because that is a correction', async () => {
    const { canTransition } = await import('./booking-status');
    expect(canTransition('completed' as never, 'no_show' as never)).toBe(true);
  });

  it('still refuses to move a completed booking back into the future states', async () => {
    const { canTransition } = await import('./booking-status');
    expect(canTransition('completed' as never, 'confirmed' as never)).toBe(false);
    expect(canTransition('completed' as never, 'in_service' as never)).toBe(false);
  });
});
