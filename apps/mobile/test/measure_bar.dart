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
  for (final inset in [24.0, 34.0, 48.0]) {
    testWidgets('bar height with a ${inset}dp bottom inset, 411x891', (tester) async {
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
      tester.view.padding = FakeViewPadding(bottom: inset * dpr);
      tester.view.viewPadding = FakeViewPadding(bottom: inset * dpr);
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

      final navFinder = find.byType(NavigationBar);
      // The labels inside the bar, whatever the icons are drawn with.
      final labelRects = <Rect>[];
      for (final e in find.descendant(of: find.byType(NavigationBar), matching: find.byType(Text)).evaluate()) {
        final box = e.renderObject;
        if (box is RenderBox && box.hasSize) labelRects.add(box.localToGlobal(Offset.zero) & box.size);
      }
      final iconRect = labelRects.isEmpty ? Rect.zero : labelRects.first;
      final navSize = tester.getSize(navFinder);
      final navRect = tester.getRect(navFinder);
      final safeFinder = find.ancestor(of: navFinder, matching: find.byType(SafeArea)).first;
      final safeSize = tester.getSize(safeFinder);
      final scaffoldFinder = find.byType(Scaffold).first;
      final scaffoldSize = tester.getSize(scaffoldFinder);
      final ctx = tester.element(navFinder);
      final mq = MediaQuery.of(ctx);
      await expectLater(find.byType(MaterialApp), matchesGoldenFile('goldens/bar-inset-${inset.toInt()}.png'));
      debugPrint('INSET=$inset iconTop=${iconRect.top} iconBottom=${iconRect.bottom} '
          'safeTop=${tester.getRect(safeFinder).top} safeBottom=${tester.getRect(safeFinder).bottom} '
          'navTop=${navRect.top} navBottom=${navRect.bottom}');
      debugPrint('INSET=$inset screen=${scaffoldSize.height} '
          'safeAreaH=${safeSize.height} navH=${navSize.height} navTop=${navRect.top} '
          'mqPaddingBottom=${mq.padding.bottom} mqViewPaddingBottom=${mq.viewPadding.bottom} '
          'barShareOfScreen=${(safeSize.height / scaffoldSize.height * 100).toStringAsFixed(1)}%');
    });
  }
}
