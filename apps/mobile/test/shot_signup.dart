import 'dart:io';
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:stylek/core/theme/app_theme.dart';
import 'package:stylek/features/auth/signup_page.dart';

/// Renders the create-centre screen at a phone's size so the layout can be
/// looked at without a device. Not a test of behaviour: it exists to produce
/// the picture, and it is skipped unless goldens are being written.
Future<void> _loadFonts() async {
  final files = {
    'Cairo': ['assets/fonts/Cairo-Medium.ttf', 'assets/fonts/Cairo-SemiBold.ttf', 'assets/fonts/Cairo-Bold.ttf'],
    'PlayfairDisplay': ['assets/fonts/PlayfairDisplay.ttf'],
    // Icons come from the SDK's own font. It is not part of the app bundle, so
    // the path is the one this box's SDK has; without it the icons draw as
    // empty squares and the picture is still readable, only uglier.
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
      final bytes = file.readAsBytesSync();
      loader.addFont(Future<ByteData>.value(ByteData.view(Uint8List.fromList(bytes).buffer)));
    }
    await loader.load();
  }
}

void main() {
  testWidgets('create-centre screen, dark, 390x844', (tester) async {
    await _loadFonts();
    // The screens read their colours from the active palette, so it has to be
    // the night one before anything is built, not only the ThemeData.
    activePalette = palNight;
    tester.view.physicalSize = const Size(390 * 3, 844 * 3);
    tester.view.devicePixelRatio = 3.0;
    addTearDown(tester.view.reset);

    await tester.pumpWidget(
      ProviderScope(
        child: MaterialApp(
          theme: buildTheme(palNight),
          debugShowCheckedModeBanner: false,
          home: const SignupPage(),
        ),
      ),
    );
    await tester.pumpAndSettle();

    // The centre branch of the form.
    await tester.tap(find.text('مركز'));
    await tester.pumpAndSettle();

    // Down to the branch address, the map and the hours, where his screenshot
    // starts.
    await tester.drag(find.byType(ListView), const Offset(0, -1450));
    await tester.pumpAndSettle();
    await expectLater(find.byType(MaterialApp), matchesGoldenFile('goldens/signup-centre-1.png'));

    // The bottom of the form: the two card sides and the button.
    await tester.drag(find.byType(ListView), const Offset(0, -600));
    await tester.pumpAndSettle();
    await expectLater(find.byType(MaterialApp), matchesGoldenFile('goldens/signup-centre-2.png'));

    // Both card sides and the button that creates the centre.
    await tester.drag(find.byType(ListView), const Offset(0, -400));
    await tester.pumpAndSettle();
    await expectLater(find.byType(MaterialApp), matchesGoldenFile('goldens/signup-centre-3.png'));
  });
}
