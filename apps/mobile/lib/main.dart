import 'dart:async';

import 'package:flutter/material.dart';

import 'core/router/app_router.dart';
import 'package:flutter/services.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'core/api/api_client.dart';
import 'core/push/push_service.dart';
import 'shared/push_banner.dart';
import 'core/subscription/owner_subscription.dart';
import 'core/theme/app_theme.dart';
import 'core/storage/token_store.dart';
import 'core/theme/theme_mode.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  // Edge to edge on every Android version this app supports. The bars are then
  // drawn over the content, and every screen takes its inset from MediaQuery,
  // so the header sits under the status bar and the tab bar above the gesture
  // bar, on whatever device it runs.
  SystemChrome.setEnabledSystemUIMode(SystemUiMode.edgeToEdge);
  // The server is woken here, at the first frame, not by whichever screen
  // happens to load first.
  warmUpServer();
  runApp(const ProviderScope(child: PushBootstrap(child: StylekApp())));
}

/// Gives push its two hooks before the first screen is built: how a device
/// token reaches the API, and where a tap goes. With push switched off every
/// one of these is a no-op and the app is untouched.
class PushBootstrap extends ConsumerStatefulWidget {
  const PushBootstrap({super.key, required this.child});

  final Widget child;

  @override
  ConsumerState<PushBootstrap> createState() => _PushBootstrapState();
}

class _PushBootstrapState extends ConsumerState<PushBootstrap> {
  @override
  void initState() {
    super.initState();
    final api = ref.read(apiClientProvider);
    PushService.instance
      ..onRegister = api.registerDevice
      ..onUnregister = api.unregisterDevice
      ..onOpen = (route) async {
        // A tap from a notification, with the app closed or in the background.
        // Signed in, it goes straight there; signed out, the destination waits
        // through the sign-in instead of being lost.
        // Unknown is not signed out: if the store cannot be read, the person
        // keeps the journey they tapped rather than being sent to sign in.
        final signedIn = await TokenStore().hasStoredSession();
        if (signedIn != false) {
          ref.read(routerProvider).go(route);
        } else {
          PushService.instance.holdRoute(route);
          ref.read(routerProvider).go('/login');
        }
      };
    // A session may already be stored from the last time the app ran.
    unawaited(PushService.instance.start().then((_) async {
      if (await TokenStore().hasStoredSession() ?? false) {
        await PushService.instance.sessionChanged();
      }
    }));
  }

  @override
  Widget build(BuildContext context) => widget.child;
}

class StylekApp extends ConsumerWidget {
  const StylekApp({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final router = ref.watch(routerProvider);
    final mode = ref.watch(themeModeProvider);
    return MaterialApp.router(
      title: 'ستايلك',
      debugShowCheckedModeBanner: false,
      theme: buildTheme(palDay),
      darkTheme: buildTheme(palNight),
      themeMode: mode,
      locale: const Locale('ar', 'EG'),
      supportedLocales: const [Locale('ar', 'EG'), Locale('en')],
      localizationsDelegates: const [
        GlobalMaterialLocalizations.delegate,
        GlobalWidgetsLocalizations.delegate,
        GlobalCupertinoLocalizations.delegate,
      ],
      // Right to left from the very first frame, not a later patch.
      //
      // The palette every screen reads is set here, before the tree below is
      // built, and the key changes with it so a theme switch repaints all of it
      // instead of only the widgets that happen to rebuild.
      builder: (context, child) {
        final palette =
            Theme.of(context).brightness == Brightness.dark ? palNight : palDay;
        if (!identical(pal, palette)) activePalette = palette;
        final dark = palette.brightness == Brightness.dark;
        // The bars are transparent over the page, so their icons have to follow
        // the page: dark on ivory, light on charcoal, readable in both.
        return AnnotatedRegion<SystemUiOverlayStyle>(
          value: SystemUiOverlayStyle(
            statusBarColor: Colors.transparent,
            statusBarIconBrightness: dark ? Brightness.light : Brightness.dark,
            statusBarBrightness: dark ? Brightness.dark : Brightness.light,
            systemNavigationBarColor: Colors.transparent,
            systemNavigationBarIconBrightness:
                dark ? Brightness.light : Brightness.dark,
            systemNavigationBarDividerColor: Colors.transparent,
            systemNavigationBarContrastEnforced: false,
          ),
          child: Directionality(
            textDirection: TextDirection.rtl,
            child: KeyedSubtree(
              key: ValueKey(palette.brightness),
              child: PushBannerHost(
                child: OwnerSubscriptionRefresh(
                  child: child ?? const SizedBox.shrink(),
                ),
              ),
            ),
          ),
        );
      },
      routerConfig: router,
    );
  }
}

/// The subscription is read when the app opens and again every time it comes
/// back to the foreground: a centre whose subscription lapsed while the app sat
/// in the background learns it on the first look, not on the next restart.
class OwnerSubscriptionRefresh extends ConsumerStatefulWidget {
  const OwnerSubscriptionRefresh({super.key, required this.child});

  final Widget child;

  @override
  ConsumerState<OwnerSubscriptionRefresh> createState() => _OwnerSubscriptionRefreshState();
}

class _OwnerSubscriptionRefreshState extends ConsumerState<OwnerSubscriptionRefresh>
    with WidgetsBindingObserver {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      ref.invalidate(ownerSubscriptionProvider);
    }
  }

  @override
  Widget build(BuildContext context) => widget.child;
}
