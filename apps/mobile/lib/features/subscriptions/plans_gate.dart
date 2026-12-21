import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/api/api_client.dart';
import '../../core/app_version.dart';
import '../../core/l10n/ar.dart';
import '../../core/api/api_error.dart';
import '../../core/storage/token_store.dart';
import '../../shared/error_view.dart';
import '../../shared/warming_view.dart';
import '../business/branch_page.dart';
import 'plan_card.dart';
import '../../core/theme/app_theme.dart';

// Every string on this screen comes from the brief, verbatim.
const _title = 'اشترك في ستايلك';
const _pricesLine = 'الأسعار دي اشتراك المراكز على ستايلك، مش رسوم على العملاء.';
const _signup = 'اعمل حساب';
const _browse = 'اتفرج الأول';
const _lockLine = 'اعمل حساب عشان تحجز وتحفظ مراكزك المفضلة';
const _renew = 'جدد الاشتراك';

/// The announcement sheet: shown to a guest on the first open, and to a centre
/// whose subscription lapsed. The prices come from GET /subscription-plans,
/// which answers without a token.
Future<void> showPlansGate(BuildContext context, {required bool renew}) {
  // FractionallySizedBox measures against the sheet's own incoming height, so
  // the sheet fills most of the screen whatever the caller's MediaQuery says.
  return showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    isDismissible: true,
    enableDrag: true,
    backgroundColor: kPage,
    builder: (_) => FractionallySizedBox(
      heightFactor: 0.92,
      child: _PlansSheet(renew: renew),
    ),
  );
}

/// The small overlay a guest gets instead of a branch page. This is UX only:
/// the public endpoints answer without a token, so nothing here protects data.
Future<void> showGuestLock(BuildContext context) {
  return showModalBottomSheet<void>(
    context: context,
    backgroundColor: kPage,
    shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(20))),
    builder: (sheetContext) => SafeArea(
      child: Padding(
        padding: const EdgeInsets.fromLTRB(20, 18, 20, 18),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(Icons.lock_outline, size: 28, color: kGold),
            const SizedBox(height: 10),
            const Text(_lockLine, textAlign: TextAlign.center, style: TextStyle(fontSize: 15)),
            const SizedBox(height: 16),
            FilledButton(
              onPressed: () {
                Navigator.of(sheetContext).pop();
                context.push('/signup');
              },
              style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(48)),
              child: const Text(_signup),
            ),
            // A person who already has an account must not be pushed into
            // making a second one: the gate carries the way back in.
            TextButton(
              onPressed: () {
                Navigator.of(sheetContext).pop();
                context.push('/login');
              },
              child: const Text(Ar.login),
            ),
            Text('الإصدار $kAppVersion',
                style: TextStyle(fontSize: 11, color: kMutedFaint)),
          ],
        ),
      ),
    ),
  );
}

/// Opens a branch for a signed-in customer. A guest still gets the branch page
/// they tapped, with the lock overlay on top of it; closing the lock takes them
/// back where they came from instead of leaving the details open.
Future<void> openBranch(BuildContext context, String branchId) async {
  // Only a definite "no session" shows the guest lock; an unreadable store
  // opens the branch as if signed in, because the API will say so anyway.
  final signedIn = await TokenStore().hasStoredSession();
  if (!context.mounted) return;
  await Navigator.of(context).push<void>(
    MaterialPageRoute(
      builder: (_) => signedIn == false
          ? _GuestBranchPage(branchId: branchId)
          : BranchPage(branchId: branchId),
    ),
  );
}

class _GuestBranchPage extends StatefulWidget {
  const _GuestBranchPage({required this.branchId});

  final String branchId;

  @override
  State<_GuestBranchPage> createState() => _GuestBranchPageState();
}

class _GuestBranchPageState extends State<_GuestBranchPage> {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) async {
      if (!mounted) return;
      await showGuestLock(context);
      if (mounted) Navigator.of(context).maybePop();
    });
  }

  @override
  Widget build(BuildContext context) => BranchPage(branchId: widget.branchId, teaser: true);
}

class _PlansSheet extends ConsumerStatefulWidget {
  const _PlansSheet({required this.renew});

  final bool renew;

  @override
  ConsumerState<_PlansSheet> createState() => _PlansSheetState();
}

class _PlansSheetState extends ConsumerState<_PlansSheet> {
  List<dynamic> _plans = const [];
  String? _error;
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final plans = await ref.read(apiClientProvider).subscriptionPlans();
      if (mounted) setState(() => _plans = plans);
    } catch (e) {
      if (mounted) setState(() => _error = arabicError(e));
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return SafeArea(
      child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            // Title, the prices line and the two buttons stay put: on a 390x844
            // screen the three cards are taller than the sheet, and the buttons
            // must never be the thing that needs a scroll to find.
            Padding(
              padding: const EdgeInsets.fromLTRB(18, 10, 10, 0),
              child: Row(
                children: [
                  const Expanded(
                    child: Text(_title, style: TextStyle(fontSize: 20, fontWeight: FontWeight.w700)),
                  ),
                  IconButton(
                    onPressed: () => Navigator.of(context).pop(),
                    icon: const Icon(Icons.close),
                    tooltip: 'إغلاق',
                  ),
                ],
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(18, 0, 18, 10),
              child: Text(_pricesLine, style: TextStyle(fontSize: 12, color: kMuted)),
            ),
            Expanded(
              child: Center(
                child: _error != null
                    ? ErrorView(message: _error!, onRetry: _load)
                    : _loading
                        ? const WarmingView(beforeSession: true)
                        : SingleChildScrollView(
                            padding: const EdgeInsets.fromLTRB(18, 0, 18, 8),
                            child: Column(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                for (final plan in _plans)
                                  PlanCard(plan: plan as Map<String, dynamic>),
                              ],
                            ),
                          ),
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(18, 8, 18, 14),
              child: widget.renew
                  ? FilledButton(
                      onPressed: () => Navigator.of(context).pop(),
                      style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(50)),
                      child: const Text(_renew),
                    )
                  : Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        FilledButton(
                          onPressed: () {
                            Navigator.of(context).pop();
                            context.push('/signup');
                          },
                          style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(50)),
                          child: const Text(_signup),
                        ),
                        // Someone who already has an account lands here on a
                        // fresh install. Without this line the only way in was
                        // to make a second account, which the server refuses.
                        TextButton(
                          onPressed: () {
                            Navigator.of(context).pop();
                            context.push('/login');
                          },
                          style: TextButton.styleFrom(minimumSize: const Size.fromHeight(44)),
                          child: const Text(Ar.login),
                        ),
                        const SizedBox(height: 8),
                        OutlinedButton(
                          onPressed: () => Navigator.of(context).pop(),
                          style: OutlinedButton.styleFrom(minimumSize: const Size.fromHeight(50)),
                          child: const Text(_browse),
                        ),
                      ],
                    ),
            ),
        ],
      ),
    );
  }
}
