import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:stylek/core/api/api_client.dart';
import 'package:stylek/core/l10n/ar.dart';
import 'package:stylek/core/storage/token_store.dart';
import 'package:stylek/features/auth/login_page.dart';

/// The session never leaves memory here: the keychain has no place in a test.
class _Sink implements TokenSink {
  String? access;
  String? refresh;

  @override
  Future<String?> readAccessToken() async => access;
  @override
  Future<String?> readRefreshToken() async => refresh;
  @override
  Future<void> save({required String accessToken, required String refreshToken}) async {
    access = accessToken;
    refresh = refreshToken;
  }

  @override
  Future<void> clear() async {
    access = null;
    refresh = null;
  }
}

/// The one call the login screen makes, answered three ways: the server sent
/// nothing, the server sent a code, and the server says the number has no
/// account at all.
class _AnsweringApi extends ApiClient {
  _AnsweringApi(this.answer) : super(_Sink());

  final Object answer;

  @override
  Future<bool> appDemoLoginAvailable() async => false;

  @override
  Future<Map<String, dynamic>> requestLoginCode(String phone) async {
    if (answer is DioException) throw answer as DioException;
    return answer as Map<String, dynamic>;
  }
}

const _noCode = 'مقدرناش نبعت كود للرقم ده. جرب تاني، أو اعمل حساب جديد بنفس الرقم.';

void main() {
  Future<void> pumpLogin(WidgetTester tester, Object answer) async {
    await tester.pumpWidget(
      ProviderScope(
        overrides: [apiClientProvider.overrideWithValue(_AnsweringApi(answer))],
        child: const MaterialApp(home: LoginPage()),
      ),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.text(Ar.sendCode));
    await tester.pumpAndSettle();
  }

  testWidgets('nothing was sent: one line, and the way out, and no enter-a-code', (tester) async {
    await pumpLogin(tester, <String, dynamic>{'delivered': false, 'channel': 'none'});

    expect(find.text(_noCode), findsOneWidget);
    expect(find.text('اعمل حساب جديد'), findsOneWidget);
    expect(find.text(Ar.verify), findsNothing, reason: 'the screen does not advance');
    expect(find.text(Ar.code), findsNothing);
  });

  testWidgets('no account on that number: the same line, not a generic error', (tester) async {
    await pumpLogin(
      tester,
      DioException(
        requestOptions: RequestOptions(path: '/auth/otp/request'),
        error: const ApiError(code: 'USER_NOT_FOUND', message: 'No account uses this phone number'),
      ),
    );

    expect(find.text(_noCode), findsOneWidget);
    expect(find.text('اعمل حساب جديد'), findsOneWidget);
    expect(find.text(Ar.verify), findsNothing);
  });

  testWidgets('a code really went: the screen advances as before', (tester) async {
    await pumpLogin(tester, <String, dynamic>{'delivered': true, 'channel': 'email'});

    expect(find.text(Ar.verify), findsOneWidget, reason: 'enter-your-code is the right next step');
    expect(find.text('اعمل حساب جديد'), findsNothing);
    expect(find.text(_noCode), findsNothing);
  });
}
