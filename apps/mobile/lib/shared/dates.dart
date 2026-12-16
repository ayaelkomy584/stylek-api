/// One date format for the whole customer app: dd-mm-yyyy.
///
/// The API speaks ISO (yyyy-mm-dd) and localDate/localTime are already the
/// branch's own clock, so nothing here converts a time zone. It only changes
/// how the day is written, because the book page used to print 13-12-2026 and
/// the bookings list 2026-12-13 for the same booking.
/// Arabic UI is right-to-left, and a run like 13-12-2026 sits after Arabic text
/// in the same line: without an isolate the segments come out as 2026-12-13,
/// which is the same digits in a different order. LRI/PDI keeps the run as one
/// left-to-right unit wherever it is placed.
const String _lri = '\u2066';
const String _pdi = '\u2069';

/// dd-mm-yyyy with no isolate, for callers that wrap a bigger run themselves.
String _dateOnly(String value) {
  final datePart = value.length >= 10 ? value.substring(0, 10) : value;
  final parts = datePart.split('-');
  if (parts.length != 3) return datePart;
  if (parts[0].length == 4) return '${parts[2]}-${parts[1]}-${parts[0]}';
  return datePart;
}

String ddMmYyyy(String value) => '$_lri${_dateOnly(value)}$_pdi';

/// dd-mm-yyyy HH:mm with no bidi controls at all.
///
/// An inline isolate inside an Arabic paragraph still let one row mirror: the
/// same list printed 13-12-2026 16:00 on one row and 10:00 15-12-2026 on the
/// next. The pair is handed back plain, and the caller shows it in a widget
/// with an explicit left-to-right direction, so nothing around it can reorder
/// it. Never join this into an Arabic string.
/// The part of day in the owner's words, from the branch's own clock.
String partOfDay(String time) => _partOfDay(time);

String _partOfDay(String time) {
  final hour = int.tryParse(time.split(':').first) ?? 0;
  return hour < 12 ? 'صباحاً' : 'مساءً';
}

/// One booking's day and time as a single line: `16-12-2026، 10:00 صباحاً`.
/// Every place that shows a booking's time on one line uses this, so the app
/// never writes the same moment two different ways.
String bookingLine(String localDate, String localTime) {
  final time = localTime.length >= 5 ? localTime.substring(0, 5) : localTime;
  if (time.isEmpty) return _dateOnly(localDate);
  // Twelve-hour clock, because the line already says صباحاً or مساءً and a
  // twenty-four hour number beside it said the same thing twice: 15:00 مساءً.
  return '${_dateOnly(localDate)}، ${clockTime(time)} ${_partOfDay(time)}';
}

/// `15:00` -> `3:00`, `00:20` -> `12:20`, `12:05` -> `12:05`. Latin digits, and
/// the meridiem is the caller's business.
String clockTime(String time) {
  final parts = time.split(':');
  final hour = int.tryParse(parts.first);
  if (hour == null) return time;
  final minute = parts.length > 1 ? parts[1] : '00';
  final shown = hour % 12 == 0 ? 12 : hour % 12;
  return '$shown:$minute';
}

String? bookingPair(String? localDate, String? localTime, String? scheduledAt) {
  if (localDate != null && localTime != null) {
    return bookingLine(localDate, localTime);
  }
  if (scheduledAt != null) {
    final parsed = DateTime.tryParse(scheduledAt)?.toLocal();
    if (parsed != null) {
      String two(int v) => v.toString().padLeft(2, '0');
      final date = '${two(parsed.day)}-${two(parsed.month)}-${parsed.year}';
      final time = '${two(parsed.hour)}:${two(parsed.minute)}';
      return bookingLine(date, time);
    }
  }
  return null;
}
