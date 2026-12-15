import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:stylek/core/api/api_error.dart';
import 'package:stylek/shared/error_view.dart';

void main() {
  test('every network failure becomes plain Arabic, never raw exception text', () {
    final offline = DioException(
      requestOptions: RequestOptions(path: '/public/home'),
      type: DioExceptionType.connectionError,
      error: 'SocketException: Connection refused (OS Error: Connection refused, errno = 111)',
    );
    final text = arabicError(offline);
    expect(text.contains('Exception'), isFalse);
    expect(text.contains('Socket'), isFalse);
    expect(text, contains('السيرفر'));
    expect(
      arabicError(DioException(requestOptions: RequestOptions(path: '/x'), type: DioExceptionType.connectionTimeout)),
      contains('السيرفر'),
    );
    expect(
      arabicError(DioException(
        requestOptions: RequestOptions(path: '/x'),
        type: DioExceptionType.badResponse,
        response: Response(requestOptions: RequestOptions(path: '/x'), statusCode: 401),
      )),
      contains('تسجل الدخول'),
    );
    expect(arabicError(StateError('boom')), isNot(contains('StateError')));
  });

  testWidgets('the error state shows the Arabic line and a retry button', (tester) async {
    var retried = 0;
    await tester.pumpWidget(MaterialApp(
      home: Scaffold(
        body: ErrorView(message: 'مش قادرين نوصل بالسيرفر دلوقتي.', onRetry: () async => retried++),
      ),
    ));
    expect(find.text('مش قادرين نوصل بالسيرفر دلوقتي.'), findsOneWidget);
    await tester.tap(find.text('جرب تاني'));
    await tester.pump();
    expect(retried, 1);
  });
}
