import 'package:flutter/foundation.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

import '../push/push_service.dart';

/// Tokens live in the platform keychain, never in shared preferences and never
/// in the source tree.
class TokenStore {
  /// Bumped on every save and every clear. A screen built before the session
  /// changed listens here instead of trusting the answer it read at boot, which
  /// is what left a person signed in but still looking like a guest.
  static final ValueNotifier<int> revision = ValueNotifier<int>(0);

  static const _accessKey = 'stylek.access';
  static const _refreshKey = 'stylek.refresh';
  final FlutterSecureStorage _storage = const FlutterSecureStorage();

  Future<void> save({required String accessToken, required String refreshToken}) async {
    await _storage.write(key: _accessKey, value: accessToken);
    await _storage.write(key: _refreshKey, value: refreshToken);
    revision.value++;
  }

  Future<String?> readAccessToken() => _storage.read(key: _accessKey);

  Future<String?> readRefreshToken() => _storage.read(key: _refreshKey);

  Future<void> clear() async {
    // The device token belongs to the session that is ending, so it goes with
    // it. Push is off unless Firebase is configured, and this is a no-op then.
    await PushService.instance.unregister();
    await _storage.delete(key: _accessKey);
    await _storage.delete(key: _refreshKey);
    revision.value++;
  }
}
