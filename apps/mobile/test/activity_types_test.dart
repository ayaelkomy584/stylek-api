import 'package:flutter_test/flutter_test.dart';
import 'package:stylek/core/l10n/categories.dart';

void main() {
  test('the activity fallback is spelled exactly as the owner wrote it', () {
    expect(kActivityFallback['barber'], 'حلاق رجالي');
    expect(kActivityFallback['women_salon'], 'كوافير حريمي');
    expect(kActivityFallback['makeup'], 'ميكب أرتيست');
    expect(kActivityFallback['care'], 'العناية والتجميل');
  });

  test('the codes match the codes the API serves', () {
    expect(kActivityFallback.keys.toList(), ['barber', 'women_salon', 'makeup', 'care']);
  });
}
