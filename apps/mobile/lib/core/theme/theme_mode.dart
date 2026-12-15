import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

/// Day, night, or whatever the phone says. Default is the phone's own setting.
final themeModeProvider =
    StateNotifierProvider<ThemeModeController, ThemeMode>((ref) => ThemeModeController());

class ThemeModeController extends StateNotifier<ThemeMode> {
  ThemeModeController() : super(ThemeMode.system) {
    _load();
  }

  static const _key = 'stylek_theme_mode';
  static const _store = FlutterSecureStorage();

  Future<void> _load() async {
    try {
      final value = await _store.read(key: _key);
      if (value == 'light') {
        state = ThemeMode.light;
      } else if (value == 'dark') {
        state = ThemeMode.dark;
      } else {
        state = ThemeMode.system;
      }
    } catch (_) {
      // A phone with no readable storage still gets the default, not an error.
    }
  }

  Future<void> set(ThemeMode mode) async {
    state = mode;
    try {
      await _store.write(
        key: _key,
        value: mode == ThemeMode.light ? 'light' : mode == ThemeMode.dark ? 'dark' : 'system',
      );
    } catch (_) {
      // The choice still applies for this session.
    }
  }
}
