import 'dart:io';
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:stylek/core/api/api_client.dart';
import 'package:stylek/core/storage/token_store.dart';
import 'package:stylek/core/theme/app_theme.dart';
import 'package:stylek/features/business/business_home_page.dart';

/// The centre's home with the invite programme on and off, so the row's
/// presence is a picture rather than a claim.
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
  _FakeApi(this.on) : super(_Sink());
  final bool on;

  @override
  Future<Map<String, dynamic>> session() async => {
        'user': {'fullName': 'محمد علي', 'phone': '+201024232045'},
        'roles': [
          {'roleCode': 'owner', 'scope': 'business', 'businessId': 'b1'},
        ],
        'permissions': <dynamic>[],
        'accountDeletion': {'allowed': false, 'reason': 'owner'},
      };

  @override
  Future<Map<String, dynamic>> centreInvite() async => {
        'code': 'D2A32B',
        'counted': 12,
        'threshold': 30,
        'programmeEnabled': on,
      };

  @override
  Future<Map<String, dynamic>> business(String id) async => {
        'id': id,
        'nameAr': 'مركز ستايلك',
        'status': 'approved',
        'branches': [
          {'id': 'br1', 'nameAr': 'فرع الميدان', 'isActive': true},
        ],
      };

  @override
  Future<List<Map<String, dynamic>>> ownerBranches(String businessId) async => [
        {'id': 'br1', 'nameAr': 'فرع الميدان', 'isActive': true},
      ];

  @override
  Future<Map<String, dynamic>?> businessSubscription(String businessId) async =>
      {'status': 'active', 'endsAt': null};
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
  Future<void> shoot(WidgetTester tester, bool on, String file) async {
    await tester.pumpWidget(
      ProviderScope(
        overrides: [apiClientProvider.overrideWithValue(_FakeApi(on))],
        child: MaterialApp(
          theme: buildTheme(palNight),
          debugShowCheckedModeBanner: false,
          builder: (context, child) => Directionality(textDirection: TextDirection.rtl, child: child!),
          home: BusinessHomePage(key: ValueKey(on)),
        ),
      ),
    );
    await tester.pumpAndSettle();
    await expectLater(find.byType(MaterialApp), matchesGoldenFile(file));
  }

  testWidgets('centre home: invite row on and off, dark, 390x844', (tester) async {
    await _loadFonts();
    activePalette = palNight;
    tester.view.physicalSize = const Size(390 * 3, 844 * 3);
    tester.view.devicePixelRatio = 3.0;
    addTearDown(tester.view.reset);
    await shoot(tester, true, 'goldens/invite-row-on.png');
    await shoot(tester, false, 'goldens/invite-row-off.png');
  });
}
