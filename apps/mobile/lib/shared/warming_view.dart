import 'dart:async';

import 'package:flutter/material.dart';
import '../core/theme/app_theme.dart';

/// The free host sleeps when nobody uses it, so the first request after a
/// quiet spell can take half a minute. The spinner stays quiet for the first
/// 2.5 seconds, then says what it is doing, and after 4 seconds it stops
/// promising a second and explains the wait instead: a line that says "one
/// second" for half a minute is a promise the app breaks.
class WarmingView extends StatefulWidget {
  const WarmingView({super.key, this.beforeSession = false});

  /// True where this sits before the app knows whether there is a session, such
  /// as the gate at the first open. There the screen says only that it is
  /// getting ready: naming the server before anything has been asked of it
  /// blames a machine for a wait it has not caused.
  final bool beforeSession;

  @override
  State<WarmingView> createState() => _WarmingViewState();
}

class _WarmingViewState extends State<WarmingView> {
  static const _preparing = 'بنجهز، لحظة.';
  static const _waking = 'السيرفر بياخد وقت يصحى، استنى شوية.';
  Timer? _showLine;
  Timer? _wakingTimer;
  bool _slow = false;
  bool _wakingUp = false;

  @override
  void initState() {
    super.initState();
    _showLine = Timer(const Duration(milliseconds: 2500), () {
      if (mounted) setState(() => _slow = true);
    });
    _wakingTimer = Timer(const Duration(seconds: 4), () {
      if (widget.beforeSession) return;
      if (mounted) {
        setState(() {
          _slow = true;
          _wakingUp = true;
        });
      }
    });
  }

  @override
  void dispose() {
    _showLine?.cancel();
    _wakingTimer?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            SizedBox(
              width: 26,
              height: 26,
              child: CircularProgressIndicator(strokeWidth: 2.5, color: kGold),
            ),
            if (_slow) ...[
              const SizedBox(height: 14),
              Text(
                _wakingUp ? _waking : _preparing,
                textAlign: TextAlign.center,
              ),
            ],
          ],
        ),
      ),
    );
  }
}
