import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/api/api_client.dart';
import '../../core/subscription/owner_subscription.dart';
import '../../shared/push_prompt.dart';
import '../../shared/subscription_notice.dart';

import '../../core/l10n/ar.dart';
import '../../core/theme/app_theme.dart';

class BusinessHomePage extends ConsumerStatefulWidget {
  const BusinessHomePage({super.key});

  @override
  ConsumerState<BusinessHomePage> createState() => _BusinessHomePageState();
}

class _BusinessHomePageState extends ConsumerState<BusinessHomePage> {
  String? _businessId;
  List<Map<String, dynamic>> _branches = const [];
  /// The centre's own status, from the server. A centre waiting for review gets
  /// that sentence at the top instead of a dashboard that looks ready to work.
  String _status = '';
  /// The invite programme's switch, from the server. Off means the row is not
  /// built at all: no disabled screen, no coming-soon line.
  bool _inviteOn = false;
  Map<String, dynamic>? _subscription;
  bool _lapsed = false;
  /// What this account may actually do, straight from the server. A card that
  /// 403s when tapped reads as a broken product, so cards he cannot use are
  /// not drawn at all.
  Set<String> _perms = const {};
  bool _branchRole = false;
  /// Every centre this account may open, with its name, so an owner of two
  /// shops can reach the second one. One entry means no switcher is drawn.
  List<Map<String, String>> _centres = const [];
  /// The centre he picked, when he has more than one. Null means the first.
  String? _chosenBusinessId;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final api = ref.read(apiClientProvider);
      final me = await api.session();
      final roles = (me['roles'] as List<dynamic>? ?? const []);
      final perms = ((me['permissions'] as List<dynamic>?) ?? const []).map((p) => '$p').toSet();
      final branchScoped = roles.any((r) {
        final m = r as Map<String, dynamic>;
        return '${m['scope']}' == 'branch' && '${m['roleCode']}' != 'customer';
      });
      final businessIds = <String>[];
      for (final role in roles) {
        final id = '${(role as Map<String, dynamic>)['businessId'] ?? ''}';
        if (id.isNotEmpty && id != 'null' && !businessIds.contains(id)) businessIds.add(id);
      }
      if (businessIds.isEmpty) return;
      final businessId = _chosenBusinessId ?? businessIds.first;
      try {
        final invite = await api.centreInvite();
        if (mounted) setState(() => _inviteOn = invite['programmeEnabled'] == true);
      } catch (_) {
        // Left off: the row simply does not appear.
      }
      // The names come from each record; the roles carry ids only.
      final centres = <Map<String, String>>[];
      for (final id in businessIds) {
        var label = '';
        try {
          final row = await api.business(id);
          label = '${row['nameAr'] ?? ''}'.replaceAll('[بيانات تجريبية]', '').trim();
        } catch (_) {
          // A name we cannot read leaves the sheet with the id's centre
          // unlabelled rather than inventing one.
        }
        centres.add({'id': id, 'name': label});
      }
      // His own branches, drafts included. The public list answers with nothing
      // at all while the centre is still waiting for review, which left an
      // owner with an empty dashboard and no reason why.
      var status = '';
      var branches = <Map<String, dynamic>>[];
      try {
        final business = await api.business(businessId);
        status = '${business['status'] ?? ''}';
        branches = [
          for (final row in (business['branches'] as List<dynamic>?) ?? const [])
            if (row is Map) Map<String, dynamic>.from(row),
        ];
      } catch (_) {
        // The dashboard still works without the record; the banner stays away
        // rather than guessing a status.
      }
      if (branches.isEmpty) {
        try {
          branches = await api.ownerBranches(businessId);
        } catch (_) {
          // Same again: an empty list reads as "no branches yet", never as a
          // screen that failed.
        }
      }
      Map<String, dynamic>? subscription;
      try {
        // The business's own subscription, not the first branch's: the trial
        // and the plan belong to the centre, and that is the row the plans
        // screen and the reactivate path read.
        subscription = await api.businessSubscription(businessId);
      } catch (_) {
        // Without the subscription read the dashboard still works; the banner
        // simply stays away instead of guessing a state.
      }
      if (mounted) {
        setState(() {
          _businessId = businessId;
          _centres = centres;
          _status = status;
          _branches = branches;
          _subscription = subscription;
          _lapsed = _isLapsed(subscription);
          _perms = perms;
          _branchRole = branchScoped;
        });
      }
    } catch (_) {
      // The dashboard still renders its structure when the API is unreachable.
    }
  }

  String _centreName() {
    for (final centre in _centres) {
      if (centre['id'] == _businessId) return centre['name'] ?? '';
    }
    return '';
  }

  /// One sheet, headed «المراكز», listing the centres with the open one marked.
  Future<void> _pickCentre() async {
    final picked = await showModalBottomSheet<String>(
      context: context,
      backgroundColor: kPage,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(20))),
      builder: (sheetContext) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 16, 20, 8),
              child: Text('المراكز',
                  style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700, color: kText)),
            ),
            for (final centre in _centres)
              ListTile(
                title: Text(centre['name']!.isEmpty ? '—' : centre['name']!),
                trailing: centre['id'] == _businessId ? Icon(Icons.check, color: kGold) : null,
                onTap: () => Navigator.of(sheetContext).pop(centre['id']),
              ),
            const SizedBox(height: 8),
          ],
        ),
      ),
    );
    if (picked == null || picked == _businessId) return;
    setState(() => _chosenBusinessId = picked);
    await _load();
  }

  String _daysLeftLabel(Object? raw) {
    final word = arabicDays(raw);
    return word.isEmpty ? '' : ' · فاضل $word';
  }

  /// Lapsed means the branch has a subscription row that is no longer running:
  /// a status other than trialing/active, or an end date already gone. A branch
  /// with no subscription row at all is not lapsed, it was never subscribed.
  static bool _isLapsed(Map<String, dynamic>? subscription) {
    if (subscription == null) return false;
    final status = (subscription['status'] as String?) ?? '';
    if (status != 'trialing' && status != 'active') return true;
    final endsAt = DateTime.tryParse((subscription['endsAt'] as String?) ?? '');
    return endsAt != null && endsAt.isBefore(DateTime.now());
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: _centres.length > 1
            ? InkWell(
                onTap: _pickCentre,
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Flexible(
                      child: Text(
                        _centreName(),
                        overflow: TextOverflow.ellipsis,
                      ),
                    ),
                    const Icon(Icons.expand_more, size: 20),
                  ],
                ),
              )
            : Text(_centres.length == 1 && _centreName().isNotEmpty
                ? _centreName()
                : (_branchRole ? 'لوحة الفرع' : Ar.businessDashboard)),
      ),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          // Notifications are how a new booking reaches him before he opens the
          // app. The line only appears while the phone has not said yes.
          const PushPrompt(),
          // A centre under review hears it before anything else, so he does not
          // read an empty dashboard as a broken app.
          if (_status == 'draft')
            Container(
              margin: const EdgeInsets.only(bottom: 12),
              padding: const EdgeInsets.fromLTRB(14, 12, 14, 12),
              decoration: BoxDecoration(
                color: kTile,
                borderRadius: BorderRadius.circular(14),
                border: Border.all(color: kGold),
              ),
              child: Row(
                children: [
                  Icon(Icons.edit_note, size: 18, color: kGold),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      'مركزك لسه مش مكتمل. كمّل بياناته عشان يروح للمراجعة.',
                      style: TextStyle(fontSize: 13, color: kText),
                    ),
                  ),
                ],
              ),
            ),
          if (_status == 'pending_review')
            Container(
              margin: const EdgeInsets.only(bottom: 12),
              padding: const EdgeInsets.fromLTRB(14, 12, 14, 12),
              decoration: BoxDecoration(
                color: kTile,
                borderRadius: BorderRadius.circular(14),
                border: Border.all(color: kGold),
              ),
              child: Row(
                children: [
                  Icon(Icons.hourglass_top, size: 18, color: kGold),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      'مركزك تحت المراجعة. هنبلغك أول ما يتفعّل، عادة خلال يوم.',
                      style: TextStyle(fontSize: 13, color: kText),
                    ),
                  ),
                ],
              ),
            ),
          // The reminder, or the standing bar once the subscription lapses.
          // His bookings stay readable underneath either way.
          if (_inviteOn)
            ListTile(
              contentPadding: EdgeInsets.zero,
              leading: Icon(Icons.card_giftcard, color: kGold),
              title: const Text('كود الدعوة'),
              trailing: const Icon(Icons.chevron_left),
              onTap: () => context.push('/business/invite'),
            ),
          const SubscriptionNotice(),
          if (_subscription != null && !_lapsed && !reminderIsShowing(_subscription)) ...[
            Container(
              margin: const EdgeInsets.only(bottom: 12),
              padding: const EdgeInsets.fromLTRB(14, 12, 14, 12),
              decoration: BoxDecoration(
                color: kTile,
                borderRadius: BorderRadius.circular(14),
                border: Border.all(color: kGold),
              ),
              child: Row(
                children: [
                  Expanded(
                    child: Text(
                      '${_subscription!['status'] == 'trialing' ? 'تجربة مجانية' : 'اشتراك شغال'}'
                      '${_daysLeftLabel(_subscription!['daysLeft'])}',
                      style: TextStyle(fontSize: 13, color: kText),
                    ),
                  ),
                  TextButton(
                    onPressed: () => context.push('/subscription'),
                    child: const Text('التفاصيل'),
                  ),
                ],
              ),
            ),
          ],
          // Only a business owner adds branches; a branch manager has one.
          if (_perms.contains('branch.create'))
            Raised(
              padding: EdgeInsets.zero,
              onTap: () => context.push('/business/branches', extra: {'businessId': _businessId ?? ''}),
              child: ListTile(
                leading: const Icon(Icons.store),
                title: const Text('الفروع'),
                // The names of his own branches, so the row answers "how many do
                // I have" before he taps it.
                subtitle: Text(
                  _branches.isEmpty
                      ? 'إضافة فرع'
                      : _branches
                          .map((b) => '${b['nameAr'] ?? ''}'.replaceAll('[بيانات تجريبية]', '').trim())
                          .where((name) => name.isNotEmpty)
                          .join('، '),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
                trailing: const Icon(Icons.chevron_left),
              ),
            ),
          if (_perms.contains('service.write'))
          Raised(
            padding: EdgeInsets.zero,
            child: ListTile(
              leading: const Icon(Icons.design_services),
              title: const Text('الخدمات والأسعار'),
              subtitle: const Text('الأسعار اللي إنت بتحددها بس'),
              trailing: const Icon(Icons.chevron_left),
              onTap: () => context.push('/business/services', extra: {
                'branchId': _branches.isNotEmpty ? '${_branches.first['id']}' : '',
                'branchName': _branches.isNotEmpty ? '${_branches.first['nameAr']}' : '',
              }),
            ),
          ),
          if (_perms.contains('employee.read'))
          Raised(
            padding: EdgeInsets.zero,
            child: ListTile(
              leading: const Icon(Icons.people),
              title: Text(_branchRole ? 'موظفو الفرع' : 'الموظفون'),
              subtitle: const Text('إضافة مديري الفروع والموظفين'),
              trailing: const Icon(Icons.chevron_left),
              onTap: () => context.push('/business/staff', extra: {'businessId': _businessId ?? '', 'branches': _branches}),
            ),
          ),
          if (_perms.contains('branch.update'))
          Raised(
            padding: EdgeInsets.zero,
            child: ListTile(
              leading: const Icon(Icons.schedule),
              title: const Text('مواعيد العمل'),
              subtitle: const Text('تعديل مواعيد كل يوم وإغلاق الأيام'),
              trailing: const Icon(Icons.chevron_left),
              onTap: () => context.push('/business/hours', extra: {'branchId': _branches.isNotEmpty ? _branches.first['id'] : ''}),
            ),
          ),
          if (_perms.contains('queue.manage'))
          Raised(
            padding: EdgeInsets.zero,
            child: ListTile(
              // The ticket mark, not the two people the staff tile already uses:
              // two tiles that look alike are two tiles a person taps wrong.
              leading: const Icon(Icons.confirmation_number_outlined),
              title: const Text('الدور'),
              subtitle: const Text('الطلبات المستنية والدور الحالي.'),
              trailing: const Icon(Icons.chevron_left),
              onTap: () => context.push('/business/queue', extra: {
                'branchId': _branches.isNotEmpty ? '${_branches.first['id']}' : '',
                'branchName': _branches.isNotEmpty ? '${_branches.first['nameAr']}' : '',
              }),
            ),
          ),
          if (_perms.contains('booking.read'))
          Raised(
            padding: EdgeInsets.zero,
            child: ListTile(
              leading: const Icon(Icons.event_available),
              title: const Text('الحجوزات'),
              subtitle: const Text('حجوزات اليوم والطلبات الجديدة.'),
              trailing: const Icon(Icons.chevron_left),
              onTap: () => context.push('/business/bookings', extra: {
                'branchId': _branches.isNotEmpty ? '${_branches.first['id']}' : '',
                'branchName': _branches.isNotEmpty ? '${_branches.first['nameAr']}' : '',
              }),
            ),
          ),
        ],
      ),
    );
  }
}
