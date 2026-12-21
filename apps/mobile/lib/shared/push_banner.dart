import 'dart:async';

import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../core/push/push_service.dart';
import '../core/storage/token_store.dart';
import '../core/theme/app_theme.dart';

/// A push that arrives while the app is open never becomes a notification: the
/// system does not draw one over an app in the foreground, and Android shows
/// nothing at all. So the app draws the same words itself, at the top, for a
/// few seconds, and a tap goes where the notification would have gone.
///
/// It never blocks the screen under it: it sits in an overlay, it is not a
/// dialog, and it removes itself.
class PushBannerHost extends StatefulWidget {
  const PushBannerHost({super.key, required this.child});

  final Widget child;

  @override
  State<PushBannerHost> createState() => _PushBannerHostState();
}

class _PushBannerHostState extends State<PushBannerHost> {
  StreamSubscription<PushMessage>? _sub;
  PushMessage? _showing;
  Timer? _hide;

  @override
  void initState() {
    super.initState();
    _sub = PushService.instance.messages.listen(_show);
  }

  @override
  void dispose() {
    _sub?.cancel();
    _hide?.cancel();
    super.dispose();
  }

  void _show(PushMessage message) {
    if (!mounted) return;
    setState(() => _showing = message);
    _hide?.cancel();
    // Long enough to read a booking line, short enough not to sit there.
    _hide = Timer(const Duration(seconds: 5), () {
      if (mounted) setState(() => _showing = null);
    });
  }

  Future<void> _tap(PushMessage message) async {
    if (mounted) setState(() => _showing = null);
    final signedIn = await TokenStore().hasStoredSession() != false;
    if (!mounted) return;
    final router = GoRouter.of(context);
    if (signedIn) {
      router.go(message.route);
    } else {
      // The tap is remembered, so signing in finishes the journey instead of
      // dropping the person on the home screen.
      PushService.instance.holdRoute(message.route);
      router.go('/login');
    }
  }

  @override
  Widget build(BuildContext context) {
    final message = _showing;
    return Stack(
      children: [
        widget.child,
        if (message != null)
          Positioned(
            top: MediaQuery.of(context).padding.top + 8,
            left: 12,
            right: 12,
            child: Material(
              color: Colors.transparent,
              child: InkWell(
                onTap: () => _tap(message),
                borderRadius: BorderRadius.circular(14),
                child: Container(
                  padding: const EdgeInsets.fromLTRB(14, 12, 14, 12),
                  decoration: BoxDecoration(
                    color: kCard,
                    borderRadius: BorderRadius.circular(14),
                    border: Border.all(color: kGold.withValues(alpha: 0.6)),
                    boxShadow: const [BoxShadow(color: Color(0x55000000), blurRadius: 18, offset: Offset(0, 6))],
                  ),
                  // Laid out by the ambient direction, not by a mirrored copy:
                  // the app is right-to-left, so the bell lands on the right and
                  // the text starts under it.
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    textDirection: Directionality.of(context),
                    children: [
                      Icon(Icons.notifications_active_outlined, size: 18, color: kGold),
                      const SizedBox(width: 10),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            if ((message.title ?? '').isNotEmpty)
                              Text(
                                message.title!,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.w700, color: kText),
                              ),
                            if ((message.body ?? '').isNotEmpty)
                              Padding(
                                padding: const EdgeInsets.only(top: 2),
                                child: Text(
                                  message.body!,
                                  maxLines: 2,
                                  overflow: TextOverflow.ellipsis,
                                  style: TextStyle(fontSize: 12.5, height: 1.35, color: kMuted),
                                ),
                              ),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
      ],
    );
  }
}
