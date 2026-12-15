import 'package:flutter_test/flutter_test.dart';
import 'package:stylek/features/notifications/notification_text.dart';

/// The wording is the owner's, handed over word for word. These tests pin the
/// two lines that carry a real booking, using the shape the server actually
/// sends, so a later edit cannot quietly reword them.
void main() {
  const row = <String, dynamic>{
    'status': 'pending',
    'branchId': '8781b578-61f5-45af-bea2-2e1b03a225f2',
    'startsAt': '2026-12-15T10:00:00.000Z',
    'bookingId': '46d2233b-2591-4c79-839c-9edee4281ab0',
    'localDate': '2026-12-15',
    'localTime': '12:00',
    'branchName': '[بيانات تجريبية] فرع الميدان',
    'businessId': '2a88886b-aef1-4578-b1d8-24f01def07d4',
    'serviceName': 'حلاقة بالموس',
    'businessName': '[بيانات تجريبية] صالون النخيل',
    'customerName': 'عميل تجريبي',
    'employeeName': 'موظف فرع أ١',
  };

  // The date and the time sit inside bidi isolates, so an Arabic sentence never
  // reorders the Latin digits.
  const when = '\u206615-12-2026\u2069 الساعة \u206612:00\u2069 مساءً';

  test('the owner reads which branch the new booking is at', () {
    final text = NotificationText.of('booking_new', row)!;
    expect(text.title, 'حجز جديد');
    expect(text.body, 'عميل تجريبي حجز حلاقة بالموس في فرع الميدان، $when');
  });

  test('the customer line is unchanged and carries no branch', () {
    final text = NotificationText.of('booking_confirmed', row)!;
    expect(text.title, 'تم تأكيد حجزك');
    expect(text.body, 'صالون النخيل أكد حجزك، $when');
  });

  test('a booking with no branch on it still reads as a sentence', () {
    final text = NotificationText.of('booking_new', {...row}..remove('branchName'))!;
    expect(text.body, 'عميل تجريبي حجز حلاقة بالموس، $when');
  });
}
