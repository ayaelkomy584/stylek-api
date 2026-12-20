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
    String? q, String? category, String? city, double? lat, double? lng,
    double? radiusKm, bool? acceptingNow, String? sort, int limit = 20,
  }) async => {'data': <dynamic>[]};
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
        'roles': <dynamic>[], 'permissions': <dynamic>[],
        'accountDeletion': {'allowed': true, 'reason': null},
      };
  @override
  Future<int> unreadCount() async => 0;
}

Future<void> _loadFonts() async {
  final loader = FontLoader('Cairo');
  for (final path in ['assets/fonts/Cairo-Medium.ttf', 'assets/fonts/Cairo-SemiBold.ttf', 'assets/fonts/Cairo-Bold.ttf']) {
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
  for (final scale in [1.0, 1.3, 1.5, 2.0]) {
    testWidgets('bar at text scale $scale, 411dp wide, inset 48', (tester) async {
      TestWidgetsFlutterBinding.ensureInitialized();
      TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(
        const MethodChannel('plugins.it_nomads.com/flutter_secure_storage'),
        (call) async => call.method == 'read' ? 'token' : null,
      );
      await _loadFonts();
      activePalette = palDay;
      const dpr = 3.0;
      tester.view.devicePixelRatio = dpr;
      tester.view.physicalSize = const Size(411 * 3, 891 * 3);
      tester.view.padding = const FakeViewPadding(bottom: 48 * 3);
      tester.view.viewPadding = const FakeViewPadding(bottom: 48 * 3);
      addTearDown(tester.view.reset);

      await tester.pumpWidget(
        ProviderScope(
          overrides: [apiClientProvider.overrideWithValue(_FakeApi())],
          child: MediaQuery(
            data: MediaQueryData(
              size: const Size(411, 891),
              devicePixelRatio: dpr,
              padding: const EdgeInsets.only(bottom: 48),
              viewPadding: const EdgeInsets.only(bottom: 48),
              textScaler: TextScaler.linear(scale),
            ),
            child: MaterialApp(
              theme: buildTheme(palDay),
              debugShowCheckedModeBanner: false,
              builder: (context, child) => Directionality(textDirection: TextDirection.rtl, child: child!),
              home: const HomeShell(),
            ),
          ),
        ),
      );
      await tester.pump(const Duration(milliseconds: 300));
      await tester.pumpAndSettle(const Duration(milliseconds: 200));

      final navFinder = find.byType(NavigationBar);
      final navRect = tester.getRect(navFinder);
      // Every text inside the bar, whatever the destination is called.
      final labels = find.descendant(of: navFinder, matching: find.byType(Text));
      final rects = <Rect>[];
      for (final e in labels.evaluate()) {
        final box = e.renderObject;
        if (box is RenderBox && box.hasSize) rects.add(box.localToGlobal(Offset.zero) & box.size);
      }
      final lowest = rects.isEmpty ? null : rects.map((r) => r.bottom).reduce((a, b) => a > b ? a : b);
      final highest = rects.isEmpty ? null : rects.map((r) => r.top).reduce((a, b) => a < b ? a : b);
      if (scale == 1.0 || scale == 2.0) {
        await expectLater(
            find.byType(MaterialApp),
            matchesGoldenFile('goldens/bar-scale-${scale.toStringAsFixed(1)}.png'));
      }
      var overflow = tester.takeException();
      debugPrint('EXC=$scale ${overflow?.toString().split("\n").first}');
      final overflowType = overflow?.runtimeType ?? 'none';
      while ((overflow = tester.takeException()) != null) {}
      debugPrint('SCALE=$scale navH=${navRect.height} navBottom=${navRect.bottom} '
          'labels=${rects.length} labelTop=${highest?.toStringAsFixed(1)} '
          'labelBottom=${lowest?.toStringAsFixed(1)} '
          'gapBelowLabel=${lowest == null ? "n/a" : (navRect.bottom - lowest).toStringAsFixed(1)} '
          'firstException=$overflowType');
    });
  }
}
