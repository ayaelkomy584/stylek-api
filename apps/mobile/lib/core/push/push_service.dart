import 'dart:async';

import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';

import 'push_config.dart';

/// A push, reduced to the two things the app acts on. Everything a person
/// reads in the notification is written by the server; the app only decides
/// what to refresh and where a tap goes.
class PushMessage {
  const PushMessage({required this.type, this.bookingId, this.title, this.body});

  final String type;
  final String? bookingId;

  /// What the notification itself would have said. A message that arrives while
  /// the app is open never becomes a notification, so the app has to draw the
  /// same words itself or the person sees nothing at all.
  final String? title;
  final String? body;

  static PushMessage? fromData(Map<String, dynamic> data, {String? title, String? body}) {
    final type = '${data['type'] ?? ''}'.trim();
    if (type.isEmpty) return null;
    final booking = data['bookingId'];
    return PushMessage(
      type: type,
      bookingId: booking == null ? null : '$booking',
      title: title,
      body: body,
    );
  }

  /// Where a tap lands. A new booking belongs to the owner's list; every other
  /// type in the contract is about a booking the customer is waiting on.
  String get route => type == 'booking_new' ? '/business/bookings' : '/my-bookings';
}

/// Runs in its own isolate when a push arrives with the app closed. The system
/// draws the notification itself, so there is nothing to do here: no work is
/// started behind the person's back, and the handler exists only because the
/// plugin wants one registered.
@pragma('vm:entry-point')
Future<void> _onBackgroundMessage(RemoteMessage message) async {}

/// The app's half of push notifications.
///
/// Everything here is best effort. If Firebase is absent, if the person says no
/// to the prompt, if the phone has no Play services, or if the API call about
/// the device fails, the app carries on exactly as it did before and no screen
/// shows an error about it.
class PushService {
  PushService._();

  static final PushService instance = PushService._();

  final StreamController<PushMessage> _messages = StreamController<PushMessage>.broadcast();

  /// Pushes that arrived while the app was open, for the screens that can show
  /// fresher data the moment one lands.
  Stream<PushMessage> get messages => _messages.stream;

  /// Feeds a message to the same stream the phone feeds, so the banner can be
  /// rendered and looked at without a device and without a real push.
  @visibleForTesting
  void debugEmit(PushMessage message) => _messages.add(message);

  /// Set once at start. Kept as callbacks so this file knows nothing about the
  /// API client or the router.
  Future<void> Function(String token, String platform)? onRegister;
  Future<void> Function(String token)? onUnregister;

  /// Where a tap wanted to go while nobody was signed in. It is kept until the
  /// sign-in finishes, so the person lands on the screen the notification was
  /// about instead of on the home screen, having lost the reason they tapped.
  String? _pendingRoute;

  /// Takes the pending route, if any, and clears it: it is used once.
  String? takePendingRoute() {
    final route = _pendingRoute;
    _pendingRoute = null;
    return route;
  }

  void holdRoute(String route) => _pendingRoute = route;

  /// True only when this phone's token reached the API. A granted permission
  /// with no registration is still a phone that will never be notified.
  bool get isRegistered => _registered != null;
  void Function(String route)? onOpen;

  bool _started = false;
  String? _token;
  String? _registered;

  Future<void> start() async {
    if (_started || kIsWeb || !kPushConfigured) return;
    _started = true;
    try {
      await Firebase.initializeApp();
      FirebaseMessaging.onBackgroundMessage(_onBackgroundMessage);
      final messaging = FirebaseMessaging.instance;

      // A push that lands while the app is open is handled by the app, not
      // drawn on top of it, so the person never reads the same thing twice.
      await messaging.setForegroundNotificationPresentationOptions(
        alert: false,
        badge: false,
        sound: false,
      );

      messaging.onTokenRefresh.listen((fresh) {
        _token = fresh;
        _sendToApi();
      });

      FirebaseMessaging.onMessage.listen((message) {
        final parsed = PushMessage.fromData(
          message.data,
          title: message.notification?.title,
          body: message.notification?.body,
        );
        if (parsed != null) _messages.add(parsed);
      });

      FirebaseMessaging.onMessageOpenedApp.listen(_open);
      final initial = await messaging.getInitialMessage();
      if (initial != null) _open(initial);

      // The phone is never asked from here. The screen that explains why is
      // PushPrompt, and it calls permissionGranted() when the answer is yes.
      // Without a yes there is no token and nothing is registered, so a refusal
      // can never leave the app believing this phone receives pushes.
      if (!await allowed()) return;
      _token = await messaging.getToken();
      await _sendToApi();
    } catch (_) {
      // No project behind the config, or the platform refused: push is off and
      // the rest of the app does not notice.
      _started = false;
    }
  }

  /// Whether the phone allows notifications right now.
  Future<bool> allowed() async {
    if (kIsWeb || !kPushConfigured) return false;
    try {
      final settings = await FirebaseMessaging.instance.getNotificationSettings();
      return settings.authorizationStatus == AuthorizationStatus.authorized ||
          settings.authorizationStatus == AuthorizationStatus.provisional;
    } catch (_) {
      return false;
    }
  }

  /// Called by the prompt after the phone says yes: the token can only be
  /// fetched once permission exists, so this is the moment it goes to the API.
  Future<void> permissionGranted() async {
    if (kIsWeb || !kPushConfigured) return;
    try {
      if (!_started) await start();
      if (!await allowed()) return;
      _token = await FirebaseMessaging.instance.getToken();
      await _sendToApi();
    } catch (_) {
      // Left for the next launch; nothing on a screen changes.
    }
  }

  /// Called when a session appears: after a sign-in has stored its tokens, and
  /// at start when one was already stored. The device belongs to whoever is
  /// signed in, so this is the moment the token goes to the API.
  Future<void> sessionChanged() async {
    if (kIsWeb || !kPushConfigured) return;
    await _sendToApi();
  }

  /// Called when a session ends, before the tokens are thrown away.
  Future<void> unregister() async {
    final token = _registered;
    final remove = onUnregister;
    _registered = null;
    if (token == null || remove == null) return;
    try {
      await remove(token);
    } catch (_) {
      // The token is gone from this phone either way.
    }
  }

  Future<void> _sendToApi() async {
    final token = _token;
    final register = onRegister;
    if (token == null || token.isEmpty || register == null) return;
    if (token == _registered) return;
    final platform = defaultTargetPlatform == TargetPlatform.iOS ? 'ios' : 'android';
    try {
      await register(token, platform);
      _registered = token;
    } catch (_) {
      // The endpoint may not be there yet, or the session may be gone. Either
      // way nothing on a screen changes and the next token event tries again.
    }
  }

  void _open(RemoteMessage message) {
    final parsed = PushMessage.fromData(message.data);
    if (parsed == null) return;
    onOpen?.call(parsed.route);
  }
}
