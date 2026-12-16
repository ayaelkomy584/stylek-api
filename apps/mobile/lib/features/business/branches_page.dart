import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/api/api_client.dart';
import '../../core/api/api_error.dart';
import '../../core/theme/app_theme.dart';
import '../../shared/error_view.dart';
import '../../shared/warming_view.dart';

/// Seed rows carry this prefix on the branch name; the owner's own screen shows
/// the name he typed, without it.
const _demoMark = '[بيانات تجريبية]';

/// Every branch the owner has, each row with its address and its own phone.
///
/// Without this screen a centre with three branches had no screen that showed
/// three: الفروع went straight to the add form.
class BranchesPage extends ConsumerStatefulWidget {
  const BranchesPage({super.key, required this.businessId});

  final String businessId;

  @override
  ConsumerState<BranchesPage> createState() => _BranchesPageState();
}

class _BranchesPageState extends ConsumerState<BranchesPage> {
  List<Map<String, dynamic>> _rows = const [];
  String? _error;
  bool _loading = true;
  String? _resolvedId;

  @override
  void initState() {
    super.initState();
    _load();
  }

  String get _businessId => _resolvedId ?? widget.businessId;

  Future<void> _load() async {
    if (_businessId.isEmpty) {
      // Opened without the argument (a link, or a rebuild that lost it): ask
      // the server which business this account belongs to.
      _resolvedId = await ref.read(apiClientProvider).myBusinessId() ?? '';
      if (!mounted) return;
      if (_businessId.isEmpty) {
        setState(() {
          _rows = const [];
          _loading = false;
        });
        return;
      }
    }
    try {
      final rows = await ref.read(apiClientProvider).ownerBranches(_businessId);
      if (mounted) {
        setState(() {
          _rows = rows;
          _error = null;
          _loading = false;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _error = arabicError(e);
          _loading = false;
        });
      }
    }
  }

  Future<void> _open(Map<String, dynamic>? branch) async {
    final changed = await context.push<bool>('/business/branch', extra: {
      'businessId': _businessId,
      if (branch != null) 'branch': branch,
      'popOnSave': true,
    });
    if (changed == true) _load();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('الفروع')),
      body: _loading
          ? const WarmingView()
          : _error != null
              ? ErrorView(message: _error!, onRetry: _load)
              : ListView(
                  padding: const EdgeInsets.fromLTRB(20, 12, 20, 28),
                  children: [
                    if (_rows.isEmpty)
                      Padding(
                        padding: const EdgeInsets.only(top: 24, bottom: 8),
                        child: Text(
                          'لا توجد فروع مضافة',
                          textAlign: TextAlign.center,
                          style: TextStyle(fontSize: 14, color: kMuted),
                        ),
                      )
                    else
                      for (final branch in _rows) _row(branch),
                    const SizedBox(height: 18),
                    FilledButton(
                      onPressed: () => _open(null),
                      style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(52)),
                      child: const Text('إضافة فرع'),
                    ),
                  ],
                ),
    );
  }

  Widget _row(Map<String, dynamic> branch) {
    final name = '${branch['nameAr'] ?? ''}'.replaceAll(_demoMark, '').trim();
    final address = '${branch['addressLine'] ?? ''}'.trim();
    final phone = '${branch['phone'] ?? ''}'.trim();
    // A branch still waiting for review says so where the arrow sits, so the
    // owner is not left wondering why the public page shows nothing.
    final underReview = '${branch['status'] ?? ''}' == 'draft';
    return Card(
      margin: const EdgeInsets.only(bottom: 10),
      child: ListTile(
        onTap: () => _open(branch),
        title: Text(name, style: const TextStyle(fontWeight: FontWeight.w600)),
        subtitle: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisSize: MainAxisSize.min,
          children: [
            if (address.isNotEmpty)
              Padding(
                padding: const EdgeInsets.only(top: 2),
                child: Text(address, style: TextStyle(fontSize: 13, color: kMuted)),
              ),
            if (phone.isNotEmpty)
              Padding(
                padding: const EdgeInsets.only(top: 2),
                child: Directionality(
                  textDirection: TextDirection.ltr,
                  child: Text(phone, style: TextStyle(fontSize: 13, color: kMuted)),
                ),
              ),
          ],
        ),
        // The QR is the one thing an owner wants off this row without opening
        // the branch: it is what he prints and puts on the counter.
        trailing: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            IconButton(
              tooltip: '',
              onPressed: () => context.push('/business/qr', extra: {
                'branchId': '${branch['id']}',
                'branchName': name,
              }),
              icon: const Icon(Icons.qr_code_2, size: 20),
            ),
            if (underReview)
              const Text(
                'قيد المراجعة',
                style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600),
              )
            else
              const Icon(Icons.chevron_left, size: 18),
          ],
        ),
      ),
    );
  }
}
