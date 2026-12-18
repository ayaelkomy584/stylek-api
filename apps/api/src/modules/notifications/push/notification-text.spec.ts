import { notificationText } from './notification-text';

/**
 * The banner text the phone draws. These sentences are copied verbatim from the
 * app's notification_text.dart, so the assertions below are the app's wording,
 * not new wording: if one of them changes, the banner and the list have parted
 * company and this test is where that shows.
 */
describe('push notification words', () => {
  it('writes the confirmation the app writes', () => {
    const words = notificationText('booking_confirmed', {
      businessName: '[بيانات تجريبية] صالون النخيل',
      localDate: '2026-12-19',
      localTime: '15:00',
    });
    expect(words).not.toBeNull();
    expect(words!.title).toBe('حجزك اتأكد');
    // The fixture tag is dropped, the day is dd-mm-yyyy, and the hour is on a
    // twelve-hour clock because the sentence already says مساءً.
    expect(words!.body).toContain('صالون النخيل');
    expect(words!.body).not.toContain('بيانات تجريبية');
    expect(words!.body).toContain('19-12-2026');
    expect(words!.body).toContain('3:00');
    expect(words!.body).toContain('مساءً');
  });

  it('tells the two sides of a cancellation apart', () => {
    const data = { customerName: 'أحمد', businessName: 'صالون', serviceName: 'حلاقة', localDate: '2026-12-19', localTime: '09:30' };
    const byCustomer = notificationText('booking_cancelled', { ...data, cancelledBy: 'customer' });
    const byShop = notificationText('booking_cancelled', { ...data, cancelledBy: 'business' });
    expect(byCustomer!.title).toBe('العميل لغى حجزه');
    expect(byShop!.title).toBe('الحجز اتلغى');
    expect(byShop!.body).toContain('9:30');
    expect(byShop!.body).toContain('صباحاً');
  });

  it('names the moment of an appointment reminder', () => {
    const two = notificationText('appointment_reminder', { businessName: 'صالون', moment: 'h2', localTime: '15:00' });
    const day = notificationText('appointment_reminder', { businessName: 'صالون', moment: 'd1', localDate: '2026-12-19', localTime: '15:00' });
    expect(two!.title).toBe('فاضل ساعتين على ميعادك');
    expect(day!.title).toBe('فاضل يوم على ميعادك');
    expect(day!.body).toContain('بكرة');
  });

  it('counts the days left on a subscription', () => {
    expect(notificationText('subscription_reminder', { daysLeft: 0 })!.body).toBe('اشتراكك انتهى');
    expect(notificationText('subscription_reminder', { daysLeft: 1 })!.body).toBe('فاضل يوم على انتهاء اشتراكك');
    expect(notificationText('subscription_reminder', { daysLeft: 2 })!.body).toBe('فاضل يومين على انتهاء اشتراكك');
    expect(notificationText('subscription_reminder', { daysLeft: 3 })!.body).toBe('فاضل 3 أيام على انتهاء اشتراكك');
    expect(notificationText('subscription_reminder', { daysLeft: 20 })!.body).toBe('فاضل 20 يوم على انتهاء اشتراكك');
  });

  it('draws nothing it has no words for, rather than an empty banner', () => {
    expect(notificationText('something_else', {})).toBeNull();
  });
});
