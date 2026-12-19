import 'dart:io';
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:stylek/core/api/api_client.dart';
import 'package:stylek/core/storage/token_store.dart';
import 'package:stylek/core/theme/app_theme.dart';
import 'package:stylek/features/business/invite_page.dart';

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
  _FakeApi(this.counted) : super(_Sink());
  final int counted;

  @override
  Future<Map<String, dynamic>> centreInvite() async => {
        'code': 'D2A32B',
        'counted': counted,
        'threshold': 30,
        'monthsPerAward': 1,
        'awardsGranted': counted ~/ 30,
        'monthsGranted': counted ~/ 30,
        'toNextAward': 30 - (counted % 30),
        'programmeEnabled': true,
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
  Future<void> shoot(WidgetTester tester, int counted, String file) async {
    await tester.pumpWidget(
      ProviderScope(
        overrides: [apiClientProvider.overrideWithValue(_FakeApi(counted))],
        child: MaterialApp(
          theme: buildTheme(palNight),
          debugShowCheckedModeBanner: false,
          builder: (context, child) => Directionality(textDirection: TextDirection.rtl, child: child!),
          home: InvitePage(key: ValueKey(counted)),
        ),
      ),
    );
    await tester.pumpAndSettle();
    await expectLater(find.byType(MaterialApp), matchesGoldenFile(file));
  }

  testWidgets('invite screen: fresh and partway, dark, 390x844', (tester) async {
    await _loadFonts();
    activePalette = palNight;
    tester.view.physicalSize = const Size(390 * 3, 844 * 3);
    tester.view.devicePixelRatio = 3.0;
    addTearDown(tester.view.reset);

    await shoot(tester, 0, 'goldens/invite-fresh.png');
    await shoot(tester, 12, 'goldens/invite-partway.png');
  });
}
