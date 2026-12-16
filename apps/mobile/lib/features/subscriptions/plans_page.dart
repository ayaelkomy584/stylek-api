import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api/api_client.dart';
import '../../core/api/api_error.dart';
import '../../shared/error_view.dart';
import 'plan_card.dart';
import '../../shared/warming_view.dart';
import '../../core/theme/app_theme.dart';

/// The three plans, straight from GET /subscription-plans: name, duration and
/// price all come from the API, and nothing here invents a number.
class PlansPage extends ConsumerStatefulWidget {
  const PlansPage({super.key});

  @override
  ConsumerState<PlansPage> createState() => _PlansPageState();
}

class _PlansPageState extends ConsumerState<PlansPage> {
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
    return Scaffold(
      appBar: AppBar(title: const Text('الباقات')),
      body: _error != null
          ? ErrorView(message: _error!, onRetry: _load)
          : _loading
              ? const WarmingView()
              : ListView(
                  padding: const EdgeInsets.fromLTRB(16, 12, 16, 28),
                  children: [
                    for (final plan in _plans)
                      PlanCard(plan: plan as Map<String, dynamic>, compact: false),
                    const SizedBox(height: 6),
                    Text(
                      'تجربة 14 يوم مجانًا لأول مركز.',
                      textAlign: TextAlign.center,
                      style: TextStyle(fontSize: 12, color: kMuted),
                    ),
                  ],
                ),
    );
  }
}
