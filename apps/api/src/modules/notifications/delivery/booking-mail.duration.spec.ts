import { holdDurationArabic } from './booking-mail.service';

describe('the time the owner is given', () => {
  it('uses his forms for minutes', () => {
    expect(holdDurationArabic(1)).toBe('دقيقة واحدة');
    expect(holdDurationArabic(2)).toBe('دقيقتين');
    expect(holdDurationArabic(5)).toBe('5 دقايق');
    expect(holdDurationArabic(15)).toBe('15 دقيقة');
    expect(holdDurationArabic(45)).toBe('45 دقيقة');
  });

  it('uses his forms for hours', () => {
    expect(holdDurationArabic(60)).toBe('ساعة واحدة');
    expect(holdDurationArabic(120)).toBe('ساعتين');
    expect(holdDurationArabic(180)).toBe('3 ساعات');
    expect(holdDurationArabic(600)).toBe('10 ساعات');
    expect(holdDurationArabic(720)).toBe('12 ساعة');
  });

  it('never prints less than a minute', () => {
    // A hold with seconds left still reads as time, not as nothing.
    expect(holdDurationArabic(0.4)).toBe('دقيقة واحدة');
  });
});
