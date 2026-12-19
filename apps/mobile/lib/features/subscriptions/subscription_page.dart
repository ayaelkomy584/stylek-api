import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/subscription/owner_subscription.dart';
import '../../core/l10n/bidi.dart';
import '../../core/api/api_client.dart';
import '../../core/api/api_error.dart';
import '../../shared/dates.dart';
import '../../shared/error_view.dart';
import '../../shared/warming_view.dart';
import '../../core/theme/app_theme.dart';
import 'plan_card.dart';

/// Where a centre stands with its subscription, and the three plans.
///
/// The state comes from GET /businesses/:id/subscription and nothing here is
/// assumed: a trial is a trial until the server says otherwise, and a business
/// that has run out is not bookable however this screen looks. There is no
/// payment inside the app: a transfer is confirmed by the platform, so this
/// screen shows the countdown, the plans and the way back, and takes no money.
class SubscriptionPage extends ConsumerStatefulWidget {
  const SubscriptionPage({super.key});

  @override
  ConsumerState<SubscriptionPage> createState() => _SubscriptionPageState();
}

class _SubscriptionPageState extends ConsumerState<SubscriptionPage> {
  Map<String, dynamic>? _subscription;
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
      final api = ref.read(apiClientProvider);
      final me = await api.session();
      final roles = (me['roles'] as List<dynamic>?) ?? const [];
      String? businessId;
      for (final role in roles) {
        final id = (role as Map<String, dynamic>)['businessId'];
        if (id != null) {
          businessId = '$id';
          break;
        }
      }
      final plans = await api.subscriptionPlans();
      Map<String, dynamic>? subscription;
      if (businessId != null) {
        subscription = await api.businessSubscription(businessId);
      }
      if (mounted) {
        setState(() {
          _subscription = subscription;
          _plans = plans;
        });
      }
    } catch (e) {
      if (mounted) setState(() => _error = arabicError(e));
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('الاشتراك')),
      body: _error != null
          ? ErrorView(message: _error!, onRetry: _load)
          : _loading
              ? const WarmingView()
              : ListView(
                  padding: const EdgeInsets.fromLTRB(16, 12, 16, 28),
                  children: [
                    _statusCard(),
                    const SizedBox(height: 14),
                    Row(
                      children: [
                        Text('الباقات', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w600, color: kText)),
                      ],
                    ),
                    const SizedBox(height: 10),
                    for (final plan in _plans) PlanCard(plan: plan as Map<String, dynamic>),
                    const SizedBox(height: 6),
                    Text(
                      'الدفع بتحويل، وفريق ستايلك هو اللي بيأكده. مفيش دفع ولا كارت من التطبيق.',
                      textAlign: TextAlign.center,
                      style: TextStyle(fontSize: 12, color: kMuted),
                    ),
                  ],
                ),
    );
  }

  Widget _statusCard() {
    final sub = _subscription;
    final status = '${sub?['status'] ?? ''}';
    final daysLeft = (sub?['daysLeft'] as num?)?.toInt();
    final planName = '${(sub?['plan'] as Map?)?['nameAr'] ?? ''}';
    final trialEndsAt = sub?['trialEndsAt'] as String?;
    final endsAt = sub?['endsAt'] as String?;
    final canReactivate = sub?['canReactivate'] == true;
    // The number he actually pays, not the list price: payableEgp while the
    // launch price runs, and the locked price once the subscription is active.
    final plan = sub?['plan'] as Map?;
    final listPrice = plan?['priceEgp'] as num?;
    final payable = (plan?['payableEgp'] as num?) ?? listPrice;
    final locked = status == 'active' ? (plan?['priceLockedEgp'] as num?) : null;
    final shownPrice = locked ?? payable;
    final expired = sub != null && status != 'trialing' && status != 'active';

    final title = switch (status) {
      'trialing' => 'التجربة المجانية شغالة',
      'active' => 'اشتراكك شغال',
      _ => 'اشتراكك خلص',
    };
    final lines = <String>[
      if (planName.isNotEmpty) 'الباقة: $planName',
      if (status == 'trialing' && daysLeft != null) 'فاضل ${arabicDays(daysLeft)} في التجربة',
      if (status == 'trialing' && trialEndsAt != null) 'التجربة بتخلص يوم ${ddMmYyyy(trialEndsAt)}',
      if (status == 'active' && endsAt != null) 'الاشتراك لآخر ${ddMmYyyy(endsAt)}',
      if (expired) 'لازم تجدد عشان تستقبل حجوزات وتظهر للعملاء.',
    ];

    return Container(
      padding: const EdgeInsets.fromLTRB(16, 14, 16, 16),
      decoration: BoxDecoration(
        color: kTile,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: expired ? kError : kGold),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(title, style: TextStyle(fontSize: 17, fontWeight: FontWeight.w600, color: kText)),
          for (final line in lines)
            Padding(
              padding: const EdgeInsets.only(top: 6),
              child: Text(line, style: TextStyle(fontSize: 13, color: kMuted)),
            ),
          if (shownPrice != null)
            Padding(
              padding: const EdgeInsets.only(top: 10),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.baseline,
                textBaseline: TextBaseline.alphabetic,
                children: [
                  Text(ltr('${shownPrice.toInt()} جنيه'),
                      style: TextStyle(fontSize: 22, fontWeight: FontWeight.w700, color: kText)),
                  if (listPrice != null && listPrice > shownPrice) ...[
                    const SizedBox(width: 8),
                    Text(ltr('${listPrice.toInt()} جنيه'),
                        style: TextStyle(
                            fontSize: 13,
                            color: kMutedFaint,
                            decoration: TextDecoration.lineThrough)),
                  ],
                ],
              ),
            ),
          if (expired && canReactivate) ...[
            const SizedBox(height: 12),
            FilledButton(
              onPressed: _renew,
              style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(46)),
              child: const Text('جدد الاشتراك'),
            ),
          ],
        ],
      ),
    );
  }

  /// There is nothing to pay inside the app, so renewing means choosing a plan
  /// and letting the platform confirm the transfer. Until that happens the
  /// server keeps the business where it is; this screen never flips a state.
  Future<void> _renew() async {
    await showDialog<void>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: const Text('تجديد الاشتراك'),
        content: Text(
          'اختار الباقة اللي تناسبك، وفريق ستايلك بيأكد التحويل وبعدها الاشتراك بيرجع شغال.',
          style: TextStyle(fontSize: 14, color: kText),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(),
            child: const Text('تمام'),
          ),
        ],
      ),
    );
  }
}
