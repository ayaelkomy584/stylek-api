import 'dart:developer' as developer;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../core/l10n/ar.dart';
import '../../core/storage/location_flag.dart';
import '../../core/storage/token_store.dart';
import '../../shared/warming_view.dart';
import '../account/account_page.dart';
import '../bookings/bookings_page.dart';
import '../favorites/favorites_page.dart';
import '../subscriptions/plans_gate.dart';
import 'home_page.dart';
import '../../core/theme/app_theme.dart';
import '../../core/ui/stylek_icons.dart';
import 'package:flutter_svg/flutter_svg.dart';

/// The bar's height, behind a switch rather than changed outright.
///
/// Material's default is 80dp. A 64dp bar with the same labels is the variant
/// the owner asked to have ready: it is not the default, and nothing here turns
/// it on until he says the height is what bothers him. The system inset is
/// added outside this either way, by the SafeArea in the shell.
const bool kShortNavBar = true;
const double kNavBarHeight = 64;

class HomeShell extends StatefulWidget {
  const HomeShell({super.key});

  @override
  State<HomeShell> createState() => _HomeShellState();
}

class _HomeShellState extends State<HomeShell> {
  /// When the last back press happened on the first tab. Two presses within two
  /// seconds leave the app; one press only says what the second will do.
  DateTime? _lastBackAt;
  int _index = 0;

  /// حجوزاتي has to reload every time he comes back to it: a booking made a
  /// minute ago must be there without a pull. The tab lives in an IndexedStack,
  /// so its state survives; a new key rebuilds it from scratch.
  int _bookingsVisit = 0;

  /// null until the keychain answers, so a signed-in customer never flashes the
  /// guest tabs.
  bool? _signedIn;

  /// The announcement sheet belongs to the first open of the app, not to every
  /// session change: signing out must not put it back on the screen.
  bool _gateShown = false;

  @override
  void initState() {
    super.initState();
    TokenStore.revision.addListener(_boot);
    _boot();
  }

  @override
  void dispose() {
    TokenStore.revision.removeListener(_boot);
    super.dispose();
  }

  Future<void> _boot() async {
    final token = await TokenStore().readAccessToken();
    // Logcat only, never on a screen: when a person reports "the app forgot me",
    // this line says whether a token was there at boot and where it was read.
    developer.log('boot token=${token != null} store=flutter_secure_storage',
        name: 'stylek.session');
    if (!mounted) return;
    setState(() => _signedIn = token != null);
    if (_gateShown) return;
    _gateShown = true;
    // First open, one thing at a time: the announcement sheet is the only thing
    // on screen. The location permission is asked only after it is gone, and
    // only once in the app's life, whether it was granted or denied.
    if (token == null) {
      WidgetsBinding.instance.addPostFrameCallback((_) async {
        if (!mounted) return;
        await showPlansGate(context, renew: false);
        await _askLocationOnce();
      });
    } else {
      WidgetsBinding.instance.addPostFrameCallback((_) => _askLocationOnce());
    }
  }

  Future<void> _askLocationOnce() async {
    final flag = LocationFlag();
    if (await flag.asked()) return;
    await flag.markAsked();
    if (!mounted) return;
    locationPromptRequest.value = true;
  }

  @override
  Widget build(BuildContext context) {
    if (_signedIn == null) return const Scaffold(body: WarmingView());
    final guest = _signedIn == false;
    // All four tabs stay on the bar for a guest: hiding two of them made the
    // app look like it had no bookings and no favourites at all. The two he
    // cannot open yet answer with the sign-up gate instead of switching.
    final children = guest
        ? const <Widget>[
            HomePage(),
            SizedBox.shrink(),
            SizedBox.shrink(),
            AccountPage()
          ]
        : <Widget>[
            const HomePage(),
            BookingsPage(key: ValueKey('bookings-$_bookingsVisit')),
            const FavoritesPage(),
            const AccountPage(),
          ];
    final dark = Theme.of(context).brightness == Brightness.dark;
    // The gold baseline dash is stripped from these copies only, so the tab bar
    // stays espresso and ivory. Active is the full file, inactive is the same
    // file at 45%: no colour is applied to the drawing.
    Widget tabIcon(String name, int index) => Opacity(
          opacity: _index == index ? 1 : 0.45,
          child: SvgPicture.asset(Ik.tab(name, dark: dark),
              width: Ik.inlineSize, height: Ik.inlineSize),
        );
    final destinations = [
      NavigationDestination(icon: tabIcon('home', 0), label: Ar.home),
      NavigationDestination(icon: tabIcon('ticket', 1), label: Ar.bookings),
      NavigationDestination(icon: tabIcon('favorite', 2), label: Ar.favorites),
      NavigationDestination(icon: tabIcon('profile', 3), label: Ar.account),
    ];

    // Back never closes the app on the first press. On any tab but the first
    // it goes to the first tab; on the first tab it says what a second press
    // will do and waits two seconds for it. A press that kills the app is also
    // how a half-filled form is lost.
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, result) {
        if (didPop) return;
        if (_index != 0) {
          setState(() => _index = 0);
          return;
        }
        final now = DateTime.now();
        final last = _lastBackAt;
        if (last != null && now.difference(last) < const Duration(seconds: 2)) {
          SystemNavigator.pop();
          return;
        }
        _lastBackAt = now;
        ScaffoldMessenger.of(context)
          ..hideCurrentSnackBar()
          ..showSnackBar(const SnackBar(
            content: Text('اضغط رجوع تاني للخروج'),
            duration: Duration(seconds: 2),
          ));
      },
      child: Scaffold(
        body: IndexedStack(index: _index, children: children),
        // No tabs before there is a session: a signed-out person sees the
        // screen he opened and nothing that pretends he is inside the app.
        // The system strip is paid for once, by this SafeArea, and the bar sits
        // entirely above it. The padding and the view padding are both zeroed
        // for the bar's subtree so its own SafeArea cannot charge the same
        // inset a second time, which is what put the tabs inside the gesture
        // strip on an edge-to-edge Android window.
        bottomNavigationBar: SafeArea(
          top: false,
          child: MediaQuery.removePadding(
            context: context,
            removeBottom: true,
            child: MediaQuery.removeViewPadding(
              context: context,
              removeBottom: true,
              // Two layers, because one cannot do both jobs: the shadow sits
              // behind the bar, and the hairline sits in front of it. The
              // NavigationBar paints its own opaque background over everything
              // drawn behind it, so a border on the box underneath was covered
              // and the bar lost its edge the moment it stopped being white.
              child: DecoratedBox(
                decoration: BoxDecoration(
                  color: kPage,
                  boxShadow: kNavShadow,
                ),
                child: DecoratedBox(
                  position: DecorationPosition.foreground,
                  decoration: BoxDecoration(
                    border: Border(top: BorderSide(color: kLine)),
                  ),
                  child: NavigationBar(
                    // 64 at a normal text size, and taller as the system text
                    // grows: at 64 with the labels at 1.3 or more, the label
                    // bottoms sat 4.5dp from the bar's edge and the glyphs were
                    // cut, so the bar follows the text instead of clipping it.
                    height: kShortNavBar
                        ? kNavBarHeight *
                            MediaQuery.textScalerOf(context)
                                .scale(1.0)
                                .clamp(1.0, 1.6)
                        : null,
                    maintainBottomViewPadding: true,
                    selectedIndex: _index,
                    // A tab is a tab: switching only changes the IndexedStack index, so
                    // the bottom bar never disappears and one back leaves the tab. It
                    // used to also go() to a nested route, which stacked a second full
                    // page over the shell and needed two backs to get out.
                    onDestinationSelected: (value) {
                      // A guest keeps all four tabs. Hiding the bar made the app look
                      // like it had no bookings and no favourites at all, so the three
                      // he cannot open yet answer with the gate instead of switching.
                      if (guest && value != 0) {
                        showGuestLock(context);
                        return;
                      }
                      setState(() {
                        if (value == 1) _bookingsVisit++;
                        _index = value;
                      });
                    },
                    destinations: destinations,
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
