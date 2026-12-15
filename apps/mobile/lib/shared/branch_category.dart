/// The category a card shows, and the one the branch page shows.
///
/// A branch carries two things: `categories`, its own single label as it always
/// did, and `businessCategories`, the full set the centre works in. The cards
/// show the first of the centre's set so a centre that does hair and makeup is
/// labelled with what it does most visibly, and the branch page keeps the
/// branch's own label. An older response without `businessCategories` falls
/// back to the branch's own.
String? businessCategoryCode(Map<String, dynamic> branch) {
  final set = (branch['businessCategories'] as List<dynamic>?) ?? const [];
  final own = (branch['categories'] as List<dynamic>?) ?? const [];
  final row = set.isNotEmpty ? set.first : (own.isNotEmpty ? own.first : null);
  if (row is Map) {
    final code = '${row['code'] ?? ''}';
    return code.isEmpty ? null : code;
  }
  return null;
}
