import 'package:flutter_test/flutter_test.dart';
import 'package:stylek/core/subscription/owner_subscription.dart';

void main() {
  test('the day count is written the way Arabic counts it', () {
    expect(arabicDays(1), 'يوم');
    expect(arabicDays(2), 'يومين');
    expect(arabicDays(3), '3 أيام');
    expect(arabicDays(7), '7 أيام');
    expect(arabicDays(10), '10 أيام');
    expect(arabicDays(11), '11 يوم');
    expect(arabicDays(13), '13 يوم');
    expect(arabicDays(null), '');
  });
}
