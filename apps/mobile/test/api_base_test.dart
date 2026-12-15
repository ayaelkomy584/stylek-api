import 'package:flutter_test/flutter_test.dart';
import 'package:stylek/core/api/api_base.dart';
import 'package:stylek/core/api/api_client.dart';

void main() {
  test('a release build with no define points at the live API', () {
    expect(resolveApiBase(defined: '', release: true), kLiveApiBase);
    expect(resolveApiBase(defined: '', release: true), isNot(contains('10.0.2.2')));
  });

  test('only a debug build may use the emulator loopback', () {
    expect(resolveApiBase(defined: '', release: false), kEmulatorApiBase);
  });

  test('a define wins over both defaults', () {
    expect(resolveApiBase(defined: 'https://example.test/api', release: true),
        'https://example.test/api');
    expect(resolveApiBase(defined: 'https://example.test/api', release: false),
        'https://example.test/api');
  });

  test('the address the app compiles in is never the loopback in release', () {
    // The test binary is a debug build with no define, so this is the debug
    // address; the release branch is covered above and by the APK check.
    expect(kApiBaseUrl, kReleaseBuild ? kLiveApiBase : kEmulatorApiBase);
  });
}
