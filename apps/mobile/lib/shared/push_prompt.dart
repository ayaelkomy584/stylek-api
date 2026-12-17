import 'package:flutter/material.dart';

import '../core/push/push_permission.dart';
import '../core/push/push_service.dart';
import '../core/theme/app_theme.dart';

/// The line the owner reads when notifications are off, with the one button
/// that can turn them on. It appears where he already looks for bookings, and
/// it disappears the moment the phone says yes.
///
/// Three states, three behaviours:
///  - not asked: the button asks the phone, and on a yes the token registers.
///  - refused once: same line, the button asks again.
///  - refused for good: the system dialog will not return, so the button opens
///    the app's notification settings instead of doing nothing.
class PushPrompt extends StatefulWidget {
  const PushPrompt({
    super.key,
    this.gate = const PushPermissionGate(),
    this.onGranted,
  });

  final PushPermissionGate gate;

  /// Called after a yes so the device token goes to the API. Defaults to the
  /// push service's own registration path.
  final Future<void> Function()? onGranted;

  @override
  State<PushPrompt> createState() => _PushPromptState();
}

class _PushPromptState extends State<PushPrompt> with WidgetsBindingObserver {
  PushPermission? _state;
  bool _busy = false;
  /// Permission is there but the token did not reach the API. The card stays,
  /// because a phone that cannot be notified must not look like one that can.
  bool _registrationFailed = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _read();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  /// Coming back from the settings page is the only way a "refused for good"
  /// turns into a yes, so the state is read again on every resume.
  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) _read();
  }

  Future<void> _read() async {
    final next = await widget.gate.query();
    if (!mounted) return;
    setState(() => _state = next);
    if (next == PushPermission.granted) {
      await _registered();
    } else if (PushService.instance.isRegistered) {
      // Permission was taken away in the system settings while signed in, so
      // the server is told to stop pushing to this phone instead of holding a
      // token that can never be delivered.
      await PushService.instance.unregister();
    }
  }

  Future<void> _registered() async {
    final register = widget.onGranted ?? PushService.instance.permissionGranted;
    var failed = false;
    try {
      await register();
    } catch (_) {
      failed = true;
    }
    if (!mounted) return;
    setState(() => _registrationFailed = failed);
  }

  Future<void> _press() async {
    final current = _state;
    if (current == null || _busy) return;
    setState(() => _busy = true);
    try {
      if (current == PushPermission.refusedForGood) {
        await widget.gate.openSettings();
        return;
      }
      if (current == PushPermission.granted && _registrationFailed) {
        // The phone already allows notifications; what failed was the API call,
        // so this press retries exactly that and asks nothing of the person.
        await _registered();
        return;
      }
      final result = await widget.gate.ask();
      if (!mounted) return;
      setState(() => _state = result);
      if (result == PushPermission.granted) await _registered();
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final current = _state;
    if (current == null) return const SizedBox.shrink();
    if (current == PushPermission.granted && !_registrationFailed) return const SizedBox.shrink();
    return Container(
      margin: const EdgeInsets.only(bottom: 12),
      padding: const EdgeInsets.fromLTRB(14, 12, 14, 12),
      decoration: BoxDecoration(
        color: kTile,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: kTileEdge),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Icon(Icons.notifications_active_outlined, size: 18, color: kGold),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  'تفعيل الإشعارات عشان تعرف بالحجوزات الجديدة أول ما تيجي.',
                  style: TextStyle(fontSize: 13, height: 1.5, color: kText),
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          OutlinedButton(
            onPressed: _busy ? null : _press,
            style: OutlinedButton.styleFrom(minimumSize: const Size.fromHeight(44)),
            child: const Text('تفعيل الإشعارات'),
          ),
        ],
      ),
    );
  }
}
