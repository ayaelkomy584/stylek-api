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

    // Bring the offers rail into view first: a ListView builds its children
    // lazily, so measuring at the top measures nothing.
    final pageScroll = tester
        .stateList<ScrollableState>(find.byType(Scrollable))
        .firstWhere((s) => s.position.axis == Axis.vertical);
    pageScroll.position.jumpTo(300);
    await tester.pumpAndSettle();
    // Every scrollable on the page: axis, direction, offset and extent.
    final states = tester.stateList<ScrollableState>(find.byType(Scrollable)).toList();
    for (var i = 0; i < states.length; i++) {
      final pos = states[i].position;
      debugPrint('SCROLL $i axis=${pos.axis} dir=${pos.axisDirection} '
          'pixels=${pos.pixels} max=${pos.maxScrollExtent} viewport=${pos.viewportDimension}');
    }
    // Where the two offers cards actually sit.
    for (final finder in [find.textContaining('ميكب'), find.textContaining('قص الشعر'), find.text('20%'), find.textContaining('50%')]) {
      for (final e in finder.evaluate()) {
        final box = e.renderObject;
        if (box is RenderBox && box.hasSize) {
          debugPrint('CARD "${(e.widget as Text).data}" rect=${box.localToGlobal(Offset.zero)} size=${box.size}');
        }
      }
    }
    // Can the offers rail actually move?
    final rail = states.firstWhere((s) => s.position.axis == Axis.horizontal && s.position.maxScrollExtent > 0,
        orElse: () => states.first);
    if (rail.position.maxScrollExtent > 0) {
      rail.position.jumpTo(rail.position.maxScrollExtent);
      await tester.pumpAndSettle();
      debugPrint('RAIL after jump: pixels=${rail.position.pixels} max=${rail.position.maxScrollExtent}');
      rail.position.jumpTo(0);
      await tester.pumpAndSettle();
    }

    // Scroll the page to its real end, not a guessed distance.
    final vertical = tester
        .stateList<ScrollableState>(find.byType(Scrollable))
        .firstWhere((s) => s.position.axis == Axis.vertical);
    var guard = 0;
    while (vertical.position.pixels < vertical.position.maxScrollExtent && guard++ < 40) {
      await tester.drag(find.byType(Scrollable).first, const Offset(0, -600));
      await tester.pumpAndSettle();
    }
    debugPrint('PAGE at end: pixels=${vertical.position.pixels} '
        'max=${vertical.position.maxScrollExtent}');
    await expectLater(find.byType(MaterialApp), matchesGoldenFile('goldens/home-live-bottom.png'));
  });
}
