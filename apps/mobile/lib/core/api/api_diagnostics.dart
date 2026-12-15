import 'package:dio/dio.dart';

import '../app_version.dart';
import 'transport_error.dart';

/// One small Latin line under the button of an error screen, written so a
/// screenshot of a stuck app says which request failed, how long it waited and
/// in what way. It carries nothing about the person: no headers, no phone, no
/// location, no body. Only the path, the seconds and a category.
String? lastFailureLine;

/// Called once per failed request, before the error reaches a screen.
void recordFailure(DioException failure) {
  final options = failure.requestOptions;
  final started = options.extra['t0'];
  final seconds = started is int
      ? (DateTime.now().millisecondsSinceEpoch - started) / 1000
      : 0.0;
  final path = options.uri.path.isEmpty ? options.path : options.uri.path;
  lastFailureLine =
      'v$kAppVersion | $path | ${seconds.toStringAsFixed(1)}s | ${errorCategory(failure)}';
}

/// timeout, dns, connect, tls, http-NNN or other. The transport causes are read
/// from the exception's own text, which is the only signal both the phone and
/// the browser build give without a platform plugin.
String errorCategory(DioException failure) {
  switch (failure.type) {
    case DioExceptionType.connectionTimeout:
    case DioExceptionType.sendTimeout:
    case DioExceptionType.receiveTimeout:
      return 'timeout';
    case DioExceptionType.badCertificate:
      return 'tls';
    case DioExceptionType.badResponse:
      return 'http-${failure.response?.statusCode ?? 0}';
    case DioExceptionType.cancel:
    case DioExceptionType.transformTimeout:
      return 'other';
    case DioExceptionType.connectionError:
    case DioExceptionType.unknown:
      return _transport(failure);
  }
}

String _transport(DioException failure) {
  // The platform's own exception, when there is one: class and errno, which is
  // what tells a refused connection from an unroutable address.
  final described = describeTransport(failure.error);
  if (described != null) return described;
  final text = '${failure.error ?? ''} ${failure.message ?? ''}'.toLowerCase();
  if (text.contains('handshake') ||
      text.contains('certificate') ||
      text.contains('tls') ||
      text.contains('ssl')) {
    return 'tls';
  }
  if (text.contains('host lookup') ||
      text.contains('nodename') ||
      text.contains('name or service not known') ||
      text.contains('no address associated') ||
      text.contains('dns')) {
    return 'dns';
  }
  return 'connect';
}
