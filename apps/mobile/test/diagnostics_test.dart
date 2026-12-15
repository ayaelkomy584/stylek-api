import 'dart:io';

import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:stylek/core/api/api_diagnostics.dart';
import 'package:stylek/core/app_version.dart';

DioException _fail(DioExceptionType type,
        {Object? inner, int? status, Map<String, dynamic>? extra}) =>
    DioException(
      requestOptions: RequestOptions(
        path: '/public/home',
        queryParameters: const {'limit': '50'},
        extra: extra ?? const {},
      ),
      type: type,
      error: inner,
      response: status == null
          ? null
          : Response<dynamic>(
              requestOptions: RequestOptions(path: '/public/home'),
              statusCode: status,
            ),
    );

void main() {
  test('the version on the diagnostic line is the version in pubspec', () {
    final pubspec = File('pubspec.yaml').readAsStringSync();
    final line = RegExp(r'^version:\s*([0-9.]+)\+\d+', multiLine: true)
        .firstMatch(pubspec)!
        .group(1)!;
    expect(kAppVersion, line);
  });

  test('every category the request can fail in is named', () {
    expect(errorCategory(_fail(DioExceptionType.receiveTimeout)), 'timeout');
    expect(errorCategory(_fail(DioExceptionType.connectionTimeout)), 'timeout');
    expect(errorCategory(_fail(DioExceptionType.badResponse, status: 503)), 'http-503');
    expect(errorCategory(_fail(DioExceptionType.badCertificate)), 'tls');
    expect(
      errorCategory(_fail(DioExceptionType.connectionError,
          inner: 'SocketException: Failed host lookup: stylek-api.onrender.com')),
      'dns',
    );
    expect(
      errorCategory(_fail(DioExceptionType.connectionError,
          inner: 'HandshakeException: CERTIFICATE_VERIFY_FAILED')),
      'tls',
    );
    expect(
      errorCategory(_fail(DioExceptionType.connectionError, inner: 'XMLHttpRequest error.')),
      'connect',
    );
    expect(errorCategory(_fail(DioExceptionType.cancel)), 'other');
  });

  test('the line is version, path without query, seconds, category', () {
    final started = DateTime.now().millisecondsSinceEpoch - 4500;
    recordFailure(_fail(DioExceptionType.receiveTimeout, extra: {'t0': started}));
    expect(lastFailureLine, startsWith('v$kAppVersion | /public/home | '));
    expect(lastFailureLine, endsWith('s | timeout'));
    expect(lastFailureLine, isNot(contains('limit')));
    expect(lastFailureLine, isNot(contains('?')));
  });
}
