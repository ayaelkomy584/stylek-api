import 'dart:io';
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:stylek/core/push/push_service.dart';
import 'package:stylek/core/theme/app_theme.dart';
import 'package:stylek/shared/push_banner.dart';

/// Renders the banner a push draws while the app is open, at a phone's size, so
/// it can be looked at. Not a behaviour test: it exists to produce the picture.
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
  testWidgets('a push arriving in the open app, dark, 390x844', (tester) async {
    await _loadFonts();
    activePalette = palNight;
    tester.view.physicalSize = const Size(390 * 3, 844 * 3);
    tester.view.devicePixelRatio = 3.0;
    addTearDown(tester.view.reset);

    await tester.pumpWidget(
      MaterialApp(
        theme: buildTheme(palNight),
        debugShowCheckedModeBanner: false,
        // The app wraps every screen in a right-to-left Directionality, so the
        // picture has to be taken inside one: the banner mirrors itself from the
        // ambient direction rather than from hand-swapped children.
        builder: (context, child) => Directionality(textDirection: TextDirection.rtl, child: child!),
        home: const PushBannerHost(
          child: Scaffold(body: Center(child: Text('شاشة مفتوحة', style: TextStyle(fontSize: 16)))),
        ),
      ),
    );
    await tester.pumpAndSettle();

    PushService.instance.debugEmit(
      const PushMessage(
        type: 'booking_new',
        bookingId: 'demo',
        title: 'حجز جديد',
        body: 'محمد علي حجز قص شعر بكرة الساعة 6 مساءً.',
      ),
    );
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 250));
    await expectLater(find.byType(MaterialApp), matchesGoldenFile('goldens/push-banner.png'));
  });
}
