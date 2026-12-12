import 'package:flutter_secure_storage/flutter_secure_storage.dart';

/// Tokens live in the platform keychain, never in shared preferences and never
/// in the source tree.
class TokenStore {
  static const _accessKey = 'stylek.access';
  static const _refreshKey = 'stylek.refresh';
  final FlutterSecureStorage _storage = const FlutterSecureStorage();

  Future<void> save({required String accessToken, required String refreshToken}) async {
    await _storage.write(key: _accessKey, value: accessToken);
    await _storage.write(key: _refreshKey, value: refreshToken);
  }

  Future<String?> readAccessToken() => _storage.read(key: _accessKey);

  Future<String?> readRefreshToken() => _storage.read(key: _refreshKey);

  Future<void> clear() async {
    await _storage.delete(key: _accessKey);
    await _storage.delete(key: _refreshKey);
  }
}
