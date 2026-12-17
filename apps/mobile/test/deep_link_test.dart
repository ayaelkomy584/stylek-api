import 'package:flutter_test/flutter_test.dart';
import 'package:stylek/core/router/app_router.dart';

void main() {
  test('a branch link opens that branch', () {
    expect(resolveInitialLocation('stylek://branch/8781b578-61f5-45af-bea2-2e1b03a225f2'),
        '/branch/8781b578-61f5-45af-bea2-2e1b03a225f2');
  });

  test('an in-app path is left alone', () {
    expect(resolveInitialLocation('/branch/abc'), '/branch/abc');
    expect(resolveInitialLocation('/my-bookings'), '/my-bookings');
  });

  test('nothing usable starts at home instead of a broken route', () {
    expect(resolveInitialLocation('/'), '/');
    expect(resolveInitialLocation(''), '/');
    expect(resolveInitialLocation('stylek://branch'), '/');
    expect(resolveInitialLocation('https://example.invalid/branch/abc'), '/');
  });
}
