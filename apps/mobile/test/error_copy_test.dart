import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:stylek/core/api/api_client.dart';
import 'package:stylek/core/api/api_error.dart';

DioException _fail(DioExceptionType type, {Object? inner}) => DioException(
      requestOptions: RequestOptions(path: '/x'),
      type: type,
      error: inner,
    );

void main() {
  test('a slow or absent server is never blamed on the internet', () {
    const slow = 'السيرفر واخد وقت أطول من المعتاد. جرب تاني بعد لحظة.';
    expect(arabicError(_fail(DioExceptionType.receiveTimeout)), slow);
    expect(arabicError(_fail(DioExceptionType.connectionTimeout)), slow);
    expect(arabicError(_fail(DioExceptionType.connectionError)), slow);
  });

  test('the internet line is used only when the phone was checked', () {
    expect(
      arabicError(_fail(DioExceptionType.connectionError, inner: const OfflineFailure())),
      'مش قادرين نوصل بالسيرفر دلوقتي. اتأكد من الإنترنت وجرب تاني.',
    );
  });

  test('a refused category code gets its own line', () {
    final error = DioException(
      requestOptions: RequestOptions(path: '/businesses'),
      type: DioExceptionType.badResponse,
      response: Response<dynamic>(requestOptions: RequestOptions(path: '/businesses'), statusCode: 400),
      error: const ApiError(code: 'UNKNOWN_CATEGORY', message: 'ignored'),
    );
    expect(arabicError(error), kUnknownCategoryLine);
  });
}
