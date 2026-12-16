/// The services on a queue ticket, as one line.
///
/// A customer can pick more than one service. The API keeps `service` as the
/// primary and sends `serviceNames`, an array of plain names in the order the
/// customer picked them; the list wins when it is there, so a ticket with three
/// services reads as three names instead of one name and a count. When the list
/// is absent the single service still prints, so the ticket never goes blank
/// while the API change lands.
String queueServiceLine(Map<String, dynamic>? booking) {
  if (booking == null) return '';
  final raw = booking['serviceNames'];
  if (raw is List) {
    final names = <String>[];
    for (final item in raw) {
      final clean = '$item'.replaceAll('[بيانات تجريبية]', '').trim();
      if (clean.isNotEmpty && !names.contains(clean)) names.add(clean);
    }
    if (names.isNotEmpty) return names.join('، ');
  }
  final single = booking['service'];
  if (single is Map) {
    return '${single['nameAr'] ?? ''}'.replaceAll('[بيانات تجريبية]', '').trim();
  }
  return '';
}
