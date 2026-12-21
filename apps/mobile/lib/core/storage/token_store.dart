import 'dart:developer';

import 'package:flutter/foundation.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

import '../push/push_service.dart';

/// What the API client needs from the session: read the two tokens, save a
/// renewed pair, and clear it when the session is over. The keychain is one
/// implementation; a test supplies its own, so the renewal can be exercised
/// without a phone.
abstract class TokenSink {
  Future<String?> readAccessToken();
  Future<String?> readRefreshToken();
  Future<void> save(
      {required String accessToken, required String refreshToken});
  Future<void> clear();
}

/// Tokens live in the platform keychain, never in shared preferences and never
/// in the source tree.
class TokenStore implements TokenSink {
  /// Bumped on every save and every clear. A screen built before the session
  /// changed listens here instead of trusting the answer it read at boot, which
  /// is what left a person signed in but still looking like a guest.
  static final ValueNotifier<int> revision = ValueNotifier<int>(0);

  static const _accessKey = 'stylek.access';
  static const _refreshKey = 'stylek.refresh';
  final FlutterSecureStorage _storage = const FlutterSecureStorage();

  @override
  Future<void> save(
      {required String accessToken, required String refreshToken}) async {
    await _storage.write(key: _accessKey, value: accessToken);
    await _storage.write(key: _refreshKey, value: refreshToken);
    revision.value++;
  }

  @override
  Future<String?> readAccessToken() => _storage.read(key: _accessKey);

  /// Whether a session is stored, where null means the platform store could not
  /// be read at all.
  ///
  /// A keychain fault is not a signed-out answer, and treating it as one signs a
  /// real person out of a session that still exists. The fault is logged loudly
  /// and the caller decides; it never clears anything by itself.
  Future<bool?> hasStoredSession() async {
    try {
      return (await _storage.read(key: _accessKey)) != null;
    } catch (error, stack) {
      log('keychain read failed: $error\n$stack',
          name: 'stylek.session', level: 1000);
      return null;
    }
  }

  @override
  Future<String?> readRefreshToken() => _storage.read(key: _refreshKey);

  @override
  Future<void> clear() async {
    // The device token belongs to the session that is ending, so it goes with
    // it. Push is off unless Firebase is configured, and this is a no-op then.
    await PushService.instance.unregister();
    await _storage.delete(key: _accessKey);
    await _storage.delete(key: _refreshKey);
    revision.value++;
  }
}
