import 'package:flutter_test/flutter_test.dart';
import 'package:stylek/shared/dates.dart';

void main() {
  test('the clock is twelve-hour, and the line carries the meridiem', () {
    expect(bookingLine('2026-12-16', '15:00'), '16-12-2026، 3:00 مساءً');
    expect(bookingLine('2026-12-16', '10:00'), '16-12-2026، 10:00 صباحاً');
  });

  test('midnight and noon do not print 0:00', () {
    expect(clockTime('00:20'), '12:20');
    expect(clockTime('12:05'), '12:05');
    expect(clockTime('23:59'), '11:59');
  });

  test('a time that is not a time comes back untouched', () {
    expect(clockTime(''), '');
    expect(clockTime('xx:yy'), 'xx:yy');
  });
}
