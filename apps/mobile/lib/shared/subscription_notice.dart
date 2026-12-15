import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../core/subscription/owner_subscription.dart';
import '../core/theme/app_theme.dart';

/// What the owner sees about his subscription on the screens where he works.
///
/// Two things live here and they never share a line: the reminder the server
/// sends before the end (its own sentence, its own button label, nothing of
/// mine), and the standing bar once the subscription has lapsed, which keeps
/// his bookings readable underneath instead of replacing them.
class SubscriptionNotice extends ConsumerWidget {
  const SubscriptionNotice({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final sub = ref.watch(ownerSubscriptionProvider).valueOrNull;
    if (sub == null) return const SizedBox.shrink();

    final state = '${sub['state'] ?? sub['status'] ?? ''}';
    if (state == 'expired') return const _LapsedBar();

    final reminder = (sub['nextReminder'] as Map?)?.cast<String, dynamic>();
    final text = '${reminder?['text'] ?? ''}'.trim();
    // An empty text is the server saying no reminder is due yet, not a
    // countdown the app should draw for him.
    if (text.isEmpty) return const SizedBox.shrink();
    final action = '${reminder?['actionLabel'] ?? ''}'.trim();
    return _ReminderBanner(text: text, action: action);
  }
}

/// True when the server has a reminder sentence for him right now. The trial
/// strip steps aside while one shows, so the count and the call to action are
/// not printed twice on the same screen.
bool reminderIsShowing(Map<String, dynamic>? sub) {
  if (sub == null) return false;
  final state = '${sub['state'] ?? sub['status'] ?? ''}';
  if (state == 'expired') return false;
  final reminder = (sub['nextReminder'] as Map?)?.cast<String, dynamic>();
  return '${reminder?['text'] ?? ''}'.trim().isNotEmpty;
}

class _ReminderBanner extends StatelessWidget {
  const _ReminderBanner({required this.text, required this.action});

  final String text;
  final String action;

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: const EdgeInsets.only(bottom: s12),
      padding: const EdgeInsets.fromLTRB(s14, s12, s14, s12),
      decoration: BoxDecoration(
        color: kGoldTint,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: kGoldLine),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(text, style: TextStyle(fontSize: 13, height: 1.5, color: kText)),
          if (action.isNotEmpty) ...[
            const SizedBox(height: s9),
            FilledButton(
              onPressed: () => context.push('/subscription'),
              style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(44)),
              child: Text(action),
            ),
          ],
        ],
      ),
    );
  }
}

class _LapsedBar extends StatelessWidget {
  const _LapsedBar();

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: const EdgeInsets.only(bottom: s12),
      padding: const EdgeInsets.all(s14),
      decoration: BoxDecoration(
        color: kTile,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: kGold),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            'اشتراكك خلص. المركز مش هيظهر للعملاء ومش هيستقبل حجوزات جديدة لحد ما تجدد.',
            style: TextStyle(fontSize: 13, height: 1.5, color: kText),
          ),
          const SizedBox(height: s9),
          FilledButton(
            onPressed: () => context.push('/subscription'),
            style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(44)),
            child: const Text('جدد الاشتراك'),
          ),
        ],
      ),
    );
  }
}
