import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

import 'push_config.dart';

/// What the phone currently allows. `refusedForGood` is the one that matters:
/// the system dialog will not come back, so the only way forward is the system
/// settings, and a button that asks again would do nothing at all.
enum PushPermission { granted, notAsked, refused, refusedForGood }

/// The one place the app asks the phone about notifications.
///
/// Asking happens from a screen with a reason on it, never on first launch, and
/// the fact that we asked is remembered, because Android will not tell us the
/// difference between "never asked" and "refused for good" on its own.
class PushPermissionGate {
  const PushPermissionGate();

  static const _storage = FlutterSecureStorage();
  static const _askedKey = 'stylek.push.asked';
  static const _settings = MethodChannel('stylek/settings');

  Future<PushPermission> query() async {
    if (kIsWeb || !kPushConfigured) return PushPermission.refused;
    try {
      final settings = await FirebaseMessaging.instance.getNotificationSettings();
      if (settings.authorizationStatus == AuthorizationStatus.authorized ||
          settings.authorizationStatus == AuthorizationStatus.provisional) {
        return PushPermission.granted;
      }
      final asked = await _storage.read(key: _askedKey) == '1';
      if (settings.authorizationStatus == AuthorizationStatus.notDetermined) {
        return asked ? PushPermission.refusedForGood : PushPermission.notAsked;
      }
      // Denied. If we have asked before, Android has stopped offering the
      // dialog; if we have not, this is the first no and the dialog can return.
      return asked ? PushPermission.refusedForGood : PushPermission.refused;
    } catch (_) {
      return PushPermission.refused;
    }
  }

  Future<PushPermission> ask() async {
    if (kIsWeb || !kPushConfigured) return PushPermission.refused;
    try {
      await _storage.write(key: _askedKey, value: '1');
      final settings = await FirebaseMessaging.instance.requestPermission(
        alert: true,
        badge: true,
        sound: true,
      );
      if (settings.authorizationStatus == AuthorizationStatus.authorized ||
          settings.authorizationStatus == AuthorizationStatus.provisional) {
        return PushPermission.granted;
      }
      // A refusal from here on is the permanent kind on Android 13 and up: the
      // system will not draw the dialog a second time.
      return PushPermission.refusedForGood;
    } catch (_) {
      return PushPermission.refused;
    }
  }

  /// The system settings page for this app's notifications, because a person
  /// who refused for good has to turn it back on there.
  Future<void> openSettings() async {
    if (kIsWeb) return;
    try {
      await _settings.invokeMethod<bool>('openNotificationSettings');
    } catch (_) {
      // Nothing to do on a platform without the channel; the screen stays.
    }
  }
}
