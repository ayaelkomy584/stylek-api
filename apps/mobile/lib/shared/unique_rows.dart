/// One row per branch inside a list.
///
/// A business that works in more than one category comes back under every
/// category it holds, which is what makes it findable. Inside a single list
/// that is a duplicate: the same centre twice in one section reads as a fault,
/// not as a range. The first copy keeps its place and the repeats are dropped.
///
/// A row without an id is left alone: there is nothing to compare it by, and
/// silently swallowing it would lose a real branch.
List<Map<String, dynamic>> uniqueBranches(Iterable<dynamic> rows) {
  final seen = <String>{};
  final out = <Map<String, dynamic>>[];
  for (final row in rows) {
    if (row is! Map) continue;
    final map = row.cast<String, dynamic>();
    final key = '${map['id'] ?? map['branchId'] ?? map['businessId'] ?? ''}';
    if (key.isEmpty) {
      out.add(map);
      continue;
    }
    if (seen.add(key)) out.add(map);
  }
  return out;
}
