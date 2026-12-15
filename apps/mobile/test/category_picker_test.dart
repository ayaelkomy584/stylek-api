import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:stylek/core/theme/app_theme.dart';
import 'package:stylek/shared/category_picker.dart';

/// The picker's own behaviour: more than one can be chosen, tapping a chosen
/// one takes it off, and the words are the owner's.
void main() {
  const categories = [
    {'code': 'barber', 'nameAr': 'حلاق رجالي'},
    {'code': 'women_salon', 'nameAr': 'كوافير حريمي'},
    {'code': 'makeup', 'nameAr': 'ميكب أرتيست'},
  ];

  Widget host(Set<String> selected, ValueChanged<Set<String>> onChanged, {String? error}) {
    return MaterialApp(
      theme: buildTheme(palDay),
      home: Scaffold(
        body: CategoryPicker(
          categories: categories,
          selected: selected,
          onChanged: onChanged,
          error: error,
        ),
      ),
    );
  }

  testWidgets('the heading and the helper line are the handed-over words', (tester) async {
    await tester.pumpWidget(host({'barber'}, (_) {}));
    expect(find.text('أنواع النشاط'), findsOneWidget);
    expect(find.text('اختار كل اللي بتشتغل فيه. المركز بيظهر للعميلة تحت كل نوع تختاره.'), findsOneWidget);
  });

  testWidgets('a second category can be added without losing the first', (tester) async {
    Set<String>? got;
    await tester.pumpWidget(host({'barber'}, (next) => got = next));
    await tester.tap(find.text('ميكب أرتيست'));
    expect(got, {'barber', 'makeup'});
  });

  testWidgets('tapping a chosen category takes it off', (tester) async {
    Set<String>? got;
    await tester.pumpWidget(host({'barber', 'makeup'}, (next) => got = next));
    await tester.tap(find.text('ميكب أرتيست'));
    expect(got, {'barber'});
  });

  testWidgets('the empty-selection line is the handed-over one', (tester) async {
    await tester.pumpWidget(host({}, (_) {}, error: kCategoriesEmpty));
    expect(find.text('اختار نوع واحد على الأقل عشان المركز يظهر في البحث.'), findsOneWidget);
  });
}
