import 'dart:io';
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter/painting.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:stylek/core/api/api_client.dart';
import 'package:stylek/core/storage/token_store.dart';
import 'package:stylek/core/theme/app_theme.dart';
import 'package:stylek/features/account/account_page.dart';

/// Renders the account screen twice, at a phone's size, dark: once with a
/// profile photo and once without, so the circle can be looked at in both.
class _Sink implements TokenSink {
  @override
  Future<String?> readAccessToken() async => 'test';
  @override
  Future<String?> readRefreshToken() async => 'test';
  @override
  Future<void> save({required String accessToken, required String refreshToken}) async {}
  @override
  Future<void> clear() async {}
}

class _FakeApi extends ApiClient {
  _FakeApi(this.avatarUrl) : super(_Sink());

  final String? avatarUrl;

  /// The deletion rule rides on the session response, so the fake answers it
  /// here rather than through a method of its own.
  @override
  Future<Map<String, dynamic>> me() async => {
        'user': {'fullName': 'محمد علي', 'phone': '+201024232045', 'avatarUrl': avatarUrl},
        'roles': <dynamic>[],
        'accountDeletion': {'allowed': true, 'reason': null},
      };
}

Future<void> _loadFonts() async {
  final files = {
    'Cairo': ['assets/fonts/Cairo-Medium.ttf', 'assets/fonts/Cairo-SemiBold.ttf', 'assets/fonts/Cairo-Bold.ttf'],
    'MaterialIcons': [
      if (Platform.environment['FLUTTER_ROOT'] != null)
        '${Platform.environment['FLUTTER_ROOT']}/bin/cache/artifacts/material_fonts/MaterialIcons-Regular.otf',
    ],
  };
  for (final entry in files.entries) {
    final loader = FontLoader(entry.key);
    for (final path in entry.value) {
      final file = File(path);
      if (!file.existsSync()) continue;
      loader.addFont(Future<ByteData>.value(ByteData.view(Uint8List.fromList(file.readAsBytesSync()).buffer)));
    }
    await loader.load();
  }
}

void main() {
  late HttpServer server;
  late String photoUrl;

  setUpAll(() async {
    TestWidgetsFlutterBinding.ensureInitialized();
    HttpOverrides.global = null;
    // The keychain has no implementation in a test; the screen only asks it
    // whether a session exists, so it answers as if one does.
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(
      const MethodChannel('plugins.it_nomads.com/flutter_secure_storage'),
      (call) async => call.method == 'read' ? 'token' : null,
    );
    // A real image over a real socket, because NetworkImage does not take a
    // pretend one.
    final png = File('test/goldens/signup-centre-1.png').readAsBytesSync();
    server = await HttpServer.bind(InternetAddress.loopbackIPv4, 0);
    server.listen((request) async {
      request.response.headers.contentType = ContentType('image', 'png');
      request.response.add(png);
      await request.response.close();
    });
    photoUrl = 'http://127.0.0.1:${server.port}/photo.png';
  });

  tearDownAll(() async {
    await server.close(force: true);
  });

  Future<void> shoot(WidgetTester tester, String? avatarUrl, String file) async {
    await tester.pumpWidget(
      ProviderScope(
        overrides: [apiClientProvider.overrideWithValue(_FakeApi(avatarUrl))],
        child: MaterialApp(
          theme: buildTheme(palNight),
          debugShowCheckedModeBanner: false,
          builder: (context, child) => Directionality(textDirection: TextDirection.rtl, child: child!),
          // A new key per shot: without it the second pump reuses the first
          // page's State and never reloads the session, which is how two
          // different states photograph identically.
          home: AccountPage(key: ValueKey(avatarUrl ?? 'none')),
        ),
      ),
    );
    await tester.pumpAndSettle();
    // The photo is a real image over a real socket, so the test has to let real
    // async work happen and then let the frame settle before the picture is
    // taken; otherwise the circle is photographed before the bytes arrive.
    await tester.runAsync(() async {
      await Future<void>.delayed(const Duration(milliseconds: 400));
    });
    await tester.pumpAndSettle();
    await expectLater(find.byType(MaterialApp), matchesGoldenFile(file));
  }

  testWidgets('account screen with a photo and without, dark, 390x844', (tester) async {
    await _loadFonts();
    // The binding hands NetworkImage a client that refuses every request. This
    // is the one hook that puts a real one back, which is what lets the circle
    // be photographed with a real photo in it. Reset before the test ends, or
    // the framework rightly complains that a debug variable was left changed.
    debugNetworkImageHttpClientProvider = () => HttpClient();
    addTearDown(() => debugNetworkImageHttpClientProvider = null);
    activePalette = palNight;
    tester.view.physicalSize = const Size(390 * 3, 844 * 3);
    tester.view.devicePixelRatio = 3.0;
    addTearDown(tester.view.reset);

    await shoot(tester, null, 'goldens/account-no-photo.png');
    await shoot(tester, photoUrl, 'goldens/account-photo.png');
  });
}
