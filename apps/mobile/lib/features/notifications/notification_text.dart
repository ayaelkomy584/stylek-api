import '../../shared/dates.dart';

/// The words of a notification, written here and never sent by the API.
///
/// A row carries a type and the facts behind it, so the same row can be drawn
/// as a line in the app and as a push on the phone without the server holding
/// any Arabic. Every string below is the wording that was handed over, used
/// exactly as given.
class NotificationText {
  const NotificationText(this.title, this.body);

  final String title;
  final String body;

  /// Bidi isolates around a Latin run inside an Arabic sentence: without them
  /// the same digits come out in a different order on the next line.
  static const String _lri = '\u2066';
  static const String _pdi = '\u2069';

  static String _pick(Map<String, dynamic> data, List<String> keys) {
    for (final key in keys) {
      final value = data[key];
      if (value != null && '$value'.trim().isNotEmpty) {
        // A fixture row carries its own tag on every name; a sentence is not the
        // place to print it, so it is dropped the way the cards drop it.
        return '$value'.replaceAll('[بيانات تجريبية]', '').trim();
      }
    }
    return '';
  }

  static String _date(Map<String, dynamic> data) {
    final raw = _pick(data, const ['localDate', 'date']);
    return raw.isEmpty ? '' : ddMmYyyy(raw);
  }

  static String _time(Map<String, dynamic> data) {
    final raw = _pick(data, const ['localTime', 'time']);
    if (raw.isEmpty) return '';
    final short = raw.length >= 5 ? raw.substring(0, 5) : raw;
    // The sentence carries صباحاً or مساءً, so the hour goes on a twelve-hour
    // clock like every other line in the app.
    return '$_lri${clockTime(short)}$_pdi';
  }

  static NotificationText? of(String type, Map<String, dynamic> data) {
    final customer = _pick(data, const ['customerName', 'customer', 'customerFullName']);
    final business = _pick(data, const ['businessName', 'business', 'centerName']);
    final service = _pick(data, const ['serviceName', 'service']);
    final branch = _pick(data, const ['branchName', 'branch']);
    final date = _date(data);
    final time = _time(data);
    // A booking's time reads the same in a sentence as on a card: the day, the
    // hour and whether it is صباحاً or مساءً.
    // The hour decides صباحاً or مساءً, and it must be read before the bidi
    // isolates go on, or the digits arrive wrapped and parse as nothing.
    final rawTime = _pick(data, const ['localTime', 'time']);
    final clock = rawTime.length >= 5 ? rawTime.substring(0, 5) : rawTime;
    final part = clock.isEmpty ? '' : ' ${partOfDay(clock)}';
    final when = date.isEmpty ? '' : '$date الساعة $time$part';
    final at = date.isEmpty ? '$time$part' : 'الساعة $time$part';

    switch (type) {
      case 'booking_new':
        // The owner has more than one branch, and which one the booking is at is
        // the one fact the rest of the line cannot tell him.
        final where = branch.isEmpty ? '' : ' في $branch';
        return NotificationText('حجز جديد', '$customer حجز $service$where، $when');
      case 'booking_confirmed':
        return NotificationText('تم تأكيد حجزك', '$business أكد حجزك، $when');
      case 'booking_rejected':
        return NotificationText('الحجز مرفوض', '$business رفض حجز $service، $when');
      case 'booking_cancelled':
        // The same row reaches both sides, so the side that cancelled decides
        // which sentence it is: the customer reading that the centre cancelled,
        // or the owner reading that the customer did.
        final byCustomer = '${data['cancelledBy'] ?? ''}'.trim() == 'customer';
        return byCustomer
            ? NotificationText('العميل لغى حجزه', '$customer لغى حجز $service، $when')
            : NotificationText('الحجز اتلغى', '$business لغى حجزك، $when');
      case 'booking_expired':
        // The request ran out of time because the centre never answered it. The
        // sentence names the branch, the day and the hour it was for, so he can
        // pick another one without hunting for the old row.
        final where = branch.isEmpty ? '' : ' في $branch';
        final day = date.isEmpty ? '' : ' يوم $date';
        final clock = time.isEmpty ? '' : ' الساعة $time';
        return NotificationText(
          'طلب الحجز اتلغى',
          'المحل مردش على طلبك$where$day$clock، فالطلب اتلغى. جرّب تحجز ميعاد تاني.',
        );
      case 'appointment_reminder':
        final two = '${data['moment'] ?? ''}'.trim() == 'h2';
        return two
            ? NotificationText('فاضل ساعتين على ميعادك', 'حجزك في $business $at')
            : NotificationText('فاضل يوم على ميعادك', 'حجزك في $business بكرة $at');
      case 'subscription_reminder':
        final raw = data['daysLeft'] ?? data['days'];
        final days = raw is num ? raw.toInt() : int.tryParse('${raw ?? ''}');
        if (days == null) return const NotificationText('الاشتراك قرب يخلص', '');
        if (days <= 0) return const NotificationText('الاشتراك قرب يخلص', 'اشتراكك انتهى');
        if (days == 1) return const NotificationText('الاشتراك قرب يخلص', 'فاضل يوم على انتهاء اشتراكك');
        if (days == 2) return const NotificationText('الاشتراك قرب يخلص', 'فاضل يومين على انتهاء اشتراكك');
        if (days <= 10) {
          return NotificationText('الاشتراك قرب يخلص', 'فاضل $days أيام على انتهاء اشتراكك');
        }
        return NotificationText('الاشتراك قرب يخلص', 'فاضل $days يوم على انتهاء اشتراكك');
      default:
        return null;
    }
  }

  /// Where a row takes the person who taps it.
  static String route(String type, {required bool owner}) {
    if (type == 'subscription_reminder') return '/subscription';
    return owner ? '/business/bookings' : '/my-bookings';
  }
}
