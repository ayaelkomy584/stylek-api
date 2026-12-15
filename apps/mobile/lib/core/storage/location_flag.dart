import 'package:flutter/foundation.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

/// The location permission is offered once, ever: after the guest sheet has
/// been dismissed or answered, and never again on a later open whether it was
/// granted or denied. The flag is kept in the same keychain as the session.
class LocationFlag {
  static const _key = 'stylek.locationAsked';
  final FlutterSecureStorage _storage = const FlutterSecureStorage();

  Future<bool> asked() async => (await _storage.read(key: _key)) == '1';

  Future<void> markAsked() => _storage.write(key: _key, value: '1');
}

/// Flips to true when the first-open gate is out of the way, so the home screen
/// can raise the permission request then and not before.
final locationPromptRequest = ValueNotifier<bool>(false);
