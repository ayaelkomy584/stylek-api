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
import 'package:stylek/features/home/home_page.dart';

/// The home drawn from the live public payloads saved in /tmp, inside the shell
/// that carries the bottom bar, so the bar's own colour is in the picture.
class _Sink implements TokenSink {
  @override
  Future<String?> readAccessToken() async => null;
  @override
  Future<String?> readRefreshToken() async => null;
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
  Future<List<dynamic>> publicAds() async => ((_json('/tmp/ads2.json') as Map)['data'] as List<dynamic>);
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
  testWidgets('home from the live payload, day theme, 390x844', (tester) async {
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
          home: Scaffold(
            body: const HomePage(),
            // The bar exactly as the shell builds it, so its colour is judged.
            bottomNavigationBar: DecoratedBox(
              decoration: BoxDecoration(
                color: kPage,
                border: Border(top: BorderSide(color: kLine)),
              ),
              child: NavigationBar(
                selectedIndex: 0,
                onDestinationSelected: (_) {},
                destinations: const [
                  NavigationDestination(icon: Icon(Icons.home_outlined), label: 'الرئيسية'),
                  NavigationDestination(icon: Icon(Icons.receipt_long_outlined), label: 'حجوزاتي'),
                  NavigationDestination(icon: Icon(Icons.favorite_border), label: 'المفضلة'),
                  NavigationDestination(icon: Icon(Icons.person_outline), label: 'حسابي'),
                ],
              ),
            ),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    await tester.drag(find.byType(Scrollable).first, const Offset(0, -3000));
    await tester.pumpAndSettle();
    await expectLater(find.byType(MaterialApp), matchesGoldenFile('goldens/home-live-bottom.png'));
  });
}
