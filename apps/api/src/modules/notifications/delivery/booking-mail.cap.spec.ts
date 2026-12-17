import { DEFAULT_BOOKING_MAIL_CAP, bookingMailCap } from './booking-mail.service';

describe('the booking-mail ceiling', () => {
  it('uses the configured number when it is a positive integer', () => {
    expect(bookingMailCap('2')).toBe(2);
    expect(bookingMailCap('150')).toBe(150);
  });

  it('falls back to the default when the value is missing or unusable', () => {
    // An empty dashboard field must not mean "send nothing": that would silence
    // the only channel a centre has until push exists.
    expect(bookingMailCap(undefined)).toBe(DEFAULT_BOOKING_MAIL_CAP);
    expect(bookingMailCap('')).toBe(DEFAULT_BOOKING_MAIL_CAP);
    expect(bookingMailCap('0')).toBe(DEFAULT_BOOKING_MAIL_CAP);
    expect(bookingMailCap('abc')).toBe(DEFAULT_BOOKING_MAIL_CAP);
    expect(bookingMailCap('-5')).toBe(DEFAULT_BOOKING_MAIL_CAP);
  });

  it('rounds a fractional value down rather than up', () => {
    expect(bookingMailCap('12.9')).toBe(12);
  });
});
