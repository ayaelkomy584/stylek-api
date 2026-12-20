import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:stylek/core/api/api_client.dart';
import 'package:stylek/core/storage/token_store.dart';
import 'package:stylek/core/theme/app_theme.dart';
import 'package:stylek/features/home/home_shell.dart';

/// The real HomeShell, not a reproduction of it: the same widget the app runs,
/// with the app's own theme, so the bar's colour is whatever the app paints.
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

dynamic _json(String path) => jsonDecode(File(path).readAsStringSync());

class _FakeApi extends ApiClient {
  _FakeApi() : super(_Sink());

  @override
  Future<Map<String, dynamic>> publicBranches({
    String? q,
    String? category,
    String? city,
    double? lat,
    double? lng,
    double? radiusKm,
    bool? acceptingNow,
    String? sort,
    int limit = 20,
  }) async =>
      {'data': <dynamic>[]};

  @override
  Future<Map<String, dynamic>> publicHome({double? lat, double? lng}) async =>
      (_json('/tmp/home2.json') as Map).cast<String, dynamic>();

  @override
  Future<List<dynamic>> categories() async => _json('/tmp/cats.json') as List<dynamic>;

  @override
  Future<List<dynamic>> publicAds() async =>
      ((_json('/tmp/ads2.json') as Map)['data'] as List<dynamic>);

  @override
  Future<Map<String, dynamic>> me() async => {
        'user': {'fullName': 'محمد علي', 'phone': '+201024232045'},
        'roles': <dynamic>[],
        'permissions': <dynamic>[],
        'accountDeletion': {'allowed': true, 'reason': null},
      };

  @override
  Future<int> unreadCount() async => 0;
}

Future<void> _loadFonts() async {
  final loader = FontLoader('Cairo');
  for (final path in [
    'assets/fonts/Cairo-Medium.ttf',
    'assets/fonts/Cairo-SemiBold.ttf',
    'assets/fonts/Cairo-Bold.ttf',
  ]) {
    final file = File(path);
    if (!file.existsSync()) continue;
    loader.addFont(Future<ByteData>.value(ByteData.view(Uint8List.fromList(file.readAsBytesSync()).buffer)));
  }
  await loader.load();
  final icons = File('${Platform.environment['FLUTTER_ROOT']}/bin/cache/artifacts/material_fonts/MaterialIcons-Regular.otf');
  if (icons.existsSync()) {
    final l = FontLoader('MaterialIcons');
    l.addFont(Future<ByteData>.value(ByteData.view(Uint8List.fromList(icons.readAsBytesSync()).buffer)));
    await l.load();
  }
}

void main() {
  testWidgets('the real shell, day theme, 390x844', (tester) async {
    TestWidgetsFlutterBinding.ensureInitialized();
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(
      const MethodChannel('plugins.it_nomads.com/flutter_secure_storage'),
      (call) async => call.method == 'read' ? 'token' : null,
    );
    await _loadFonts();
    activePalette = palDay;
    tester.view.physicalSize = const Size(390 * 3, 844 * 3);
    tester.view.devicePixelRatio = 3.0;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(
      ProviderScope(
        overrides: [apiClientProvider.overrideWithValue(_FakeApi())],
        child: MaterialApp(
          theme: buildTheme(palDay),
          debugShowCheckedModeBanner: false,
          builder: (context, child) => Directionality(textDirection: TextDirection.rtl, child: child!),
          home: const HomeShell(),
        ),
      ),
    );
    await tester.pump(const Duration(milliseconds: 300));
    await tester.pumpAndSettle(const Duration(milliseconds: 200));

    // What the bar actually paints, read off the widget, not off a copy of it.
    final nav = tester.widget<NavigationBar>(find.byType(NavigationBar));
    final themed = NavigationBarTheme.of(tester.element(find.byType(NavigationBar)));
    debugPrint('BAR widget.backgroundColor=${nav.backgroundColor} '
        'theme.backgroundColor=${themed.backgroundColor} '
        'daySurface=${palDay.surface} dayBg=${palDay.bg}');
    await expectLater(find.byType(MaterialApp), matchesGoldenFile('goldens/shell-real.png'));
  });
}
