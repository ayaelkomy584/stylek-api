import 'package:flutter_test/flutter_test.dart';
import 'package:stylek/shared/unique_rows.dart';

/// A centre that works in two categories is listed under both, so a list built
/// per category can hold it twice. These pin the rule that a section draws it
/// once, in the place it first arrived.
void main() {
  test('the same branch twice in one list is drawn once', () {
    final rows = uniqueBranches([
      {'id': 'a', 'nameAr': 'فرع الميدان'},
      {'id': 'b', 'nameAr': 'فرع السوق'},
      {'id': 'a', 'nameAr': 'فرع الميدان'},
    ]);
    expect(rows.length, 2);
    expect(rows.map((r) => r['id']), ['a', 'b']);
  });

  test('two branches of the same business are both kept', () {
    final rows = uniqueBranches([
      {'id': 'a', 'businessId': 'x'},
      {'id': 'b', 'businessId': 'x'},
    ]);
    expect(rows.length, 2);
  });

  test('a row with no id is kept rather than swallowed', () {
    final rows = uniqueBranches([
      {'nameAr': 'بدون رقم'},
      {'id': 'a'},
      {'id': 'a'},
    ]);
    expect(rows.length, 2);
  });
}
