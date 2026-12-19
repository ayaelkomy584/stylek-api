import 'dart:io';
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:stylek/core/theme/app_theme.dart';
import 'package:stylek/shared/delete_reason_sheet.dart';

/// Renders the delete-account sheet at a phone's size so it can be looked at.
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
  testWidgets('delete-account sheet, dark, 390x844', (tester) async {
    await _loadFonts();
    activePalette = palNight;
    tester.view.physicalSize = const Size(390 * 3, 844 * 3);
    tester.view.devicePixelRatio = 3.0;
    addTearDown(tester.view.reset);

    await tester.pumpWidget(
      MaterialApp(
        theme: buildTheme(palNight),
        debugShowCheckedModeBanner: false,
        builder: (context, child) => Directionality(textDirection: TextDirection.rtl, child: child!),
        home: Scaffold(
          backgroundColor: kPage,
          body: Align(
            alignment: Alignment.bottomCenter,
            child: Material(color: kPage, child: const DeleteReasonSheet()),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    await expectLater(find.byType(MaterialApp), matchesGoldenFile('goldens/delete-sheet.png'));
  });
}
