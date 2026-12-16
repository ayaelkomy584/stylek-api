import 'dart:async';

import 'package:url_launcher/url_launcher.dart';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api/api_client.dart';
import '../../core/api/api_error.dart';
import '../../shared/dates.dart';
import '../../core/theme/app_theme.dart';
import '../../shared/subscription_notice.dart';
import '../../core/notifications/bell_tick.dart';
import '../../core/push/push_service.dart';

/// The branch's bookings, so an owner can answer one from his phone instead of
/// opening a laptop.
class BranchBookingsPage extends ConsumerStatefulWidget {
  const BranchBookingsPage({
    super.key,
    required this.branchId,
    this.branchName = '',
    this.focusBookingId = '',
  });

  final String branchId;
  final String branchName;

  /// The booking a notification was about. The screen opens on the day that
  /// booking belongs to and marks it, so the tap lands on the thing itself.
  final String focusBookingId;

  @override
  ConsumerState<BranchBookingsPage> createState() => _BranchBookingsPageState();
}

const _statusLabels = <String, String>{
  'deposit_pending': 'مستني عربون',
  'pending': 'مستنية موافقة',
  'confirmed': 'مؤكد',
  'approaching': 'جاي',
  'in_progress': 'جاري',
  'completed': 'انتهى',
  'cancelled': 'ملغي',
  'no_show': 'لم يحضر',
  // A request that ran out of time is not a cancellation: the centre never
  // answered it, and telling the owner it was cancelled hides that.
  'expired': 'مدة الطلب انتهت',
};

class _BranchBookingsPageState extends ConsumerState<BranchBookingsPage> {
  List<Map<String, dynamic>> _rows = const [];
  String? _error;
  bool _loading = true;
  bool _busy = false;
  int _tab = 0; // 0 = النهاردة, 1 = الجاي
  late String _branchId = widget.branchId;
  final _focusKey = GlobalKey();
  bool _revealed = false;

  StreamSubscription<PushMessage>? _push;

  @override
  void initState() {
    super.initState();
    _load();
    // A new booking reaches this list the moment it is made, without the owner
    // having to pull it down himself.
    _push = PushService.instance.messages.listen((_) {
      if (mounted) _load();
    });
  }

  @override
  void dispose() {
    _push?.cancel();
    super.dispose();
  }

  String get _today {
    final now = DateTime.now();
    return '${now.year.toString().padLeft(4, '0')}-'
        '${now.month.toString().padLeft(2, '0')}-'
        '${now.day.toString().padLeft(2, '0')}';
  }

  Future<void> _load() async {
    try {
      final api = ref.read(apiClientProvider);
      // Opened without a branch (deep link, or an owner with one branch):
      // fall back to the first branch the account owns.
      if (_branchId.isEmpty) {
        final all = await api.branches();
        if (all.isNotEmpty) _branchId = '${(all.first as Map)['id']}';
      }
      if (_branchId.isEmpty) {
        if (mounted) setState(() => _error = 'الحاجة دي مش موجودة دلوقتي.');
        return;
      }
      final raw = await api.branchBookings(_branchId);
      final rows = raw.map((e) => (e as Map).cast<String, dynamic>()).toList();
      // Newest first by the booking's own time, as the owner reads it.
      rows.sort((a, b) => '${b['scheduledAt']}'.compareTo('${a['scheduledAt']}'));
      if (mounted) {
        setState(() {
          _rows = rows;
          // The booking a notification was about decides which day is open: a
          // row that says tomorrow must not open a tab that only holds today.
          final focus = widget.focusBookingId;
          if (focus.isNotEmpty) {
            for (final row in rows) {
              if ('${row['id']}' != focus) continue;
              _tab = '${row['localDate']}' == _today ? 0 : 1;
              break;
            }
          }
        });
        _revealFocus();
      }
    } catch (e) {
      if (mounted) setState(() => _error = arabicError(e));
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  List<Map<String, dynamic>> get _visible {
    final today = _today;
    if (_tab == 0) {
      // A queue request carries no day of its own, so a plain day filter dropped
      // it and the bell had nowhere to land. It waits for the shop today.
      return _rows
          .where((r) =>
              '${r['localDate']}' == today ||
              ('${r['type']}' == 'queue' && '${r['status']}' == 'pending'))
          .toList();
    }
    final ahead = _rows.where((r) => '${r['localDate']}'.compareTo(today) > 0).toList();
    // The next appointment first: this tab is what the owner works through.
    ahead.sort((a, b) => '${a['scheduledAt']}'.compareTo('${b['scheduledAt']}'));
    return ahead;
  }

  /// Brings the booking a notification was about into view once the list is on
  /// the screen. Runs once, so a person who scrolls away stays where he is.
  void _revealFocus() {
    if (widget.focusBookingId.isEmpty || _revealed) return;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      final ctx = _focusKey.currentContext;
      if (ctx == null) return;
      _revealed = true;
      Scrollable.ensureVisible(
        ctx,
        duration: const Duration(milliseconds: 250),
        alignment: 0.15,
      );
    });
  }

  static const _done = <String, String>{
    'confirm': 'تم تأكيد الحجز.',
    'start': 'بدأت الخدمة.',
    'complete': 'تم إنهاء الحجز.',
    'no-show': 'تم تسجيل إن العميل مجاش.',
    'deposit-received': 'تم تسجيل العربون.',
  };

  Future<void> _act(String bookingId, String action) async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await ref.read(apiClientProvider).bookingAction(bookingId, action);
      ringBell();
      await _load();
      if (mounted && _done[action] != null) _say(_done[action]!);
    } catch (e) {
      if (mounted) setState(() => _error = arabicError(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _reject(String bookingId) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (_) => AlertDialog(
        content: const Text('ترفض الحجز ده؟ العميل هيتشعر برسالة إن الحجز مرفوض.'),
        actions: [
          TextButton(onPressed: () => Navigator.of(context).pop(false), child: const Text('إلغاء')),
          FilledButton(onPressed: () => Navigator.of(context).pop(true), child: const Text('رفض')),
        ],
      ),
    );
    if (ok != true) return;
    await _act(bookingId, 'reject');
    if (mounted) _say('تم رفض الحجز.');
  }

  Future<void> _noShow(String bookingId) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (_) => AlertDialog(
        content: const Text('العميل مجاش؟'),
        actions: [
          TextButton(onPressed: () => Navigator.of(context).pop(false), child: const Text('إلغاء')),
          FilledButton(onPressed: () => Navigator.of(context).pop(true), child: const Text('تأكيد')),
        ],
      ),
    );
    if (ok != true) return;
    await _act(bookingId, 'no-show');
  }

  void _say(String text) {
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(text)));
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('الحجوزات')),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : Column(
              children: [
                const Padding(
                  padding: EdgeInsets.fromLTRB(16, 10, 16, 0),
                  child: SubscriptionNotice(),
                ),
                Padding(
                  padding: const EdgeInsets.fromLTRB(16, 10, 16, 4),
                  child: Row(
                    children: [
                      Expanded(
                        child: _tabButton(0, 'النهاردة'),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: _tabButton(1, 'الجاي'),
                      ),
                    ],
                  ),
                ),
                if (_error != null)
                  Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
                    child: Text(_error!, style: TextStyle(color: kError)),
                  ),
                Expanded(
                  child: _visible.isEmpty
                      ? Center(
                          child: Text('مفيش حجوزات هنا.',
                              style: TextStyle(fontSize: 14, color: kMuted)),
                        )
                      : ListView.builder(
                          padding: const EdgeInsets.fromLTRB(12, 4, 12, 20),
                          itemCount: _visible.length,
                          itemBuilder: (context, index) => _card(_visible[index]),
                        ),
                ),
              ],
            ),
    );
  }

  Widget _tabButton(int index, String label) {
    final selected = _tab == index;
    return OutlinedButton(
      onPressed: () => setState(() => _tab = index),
      style: OutlinedButton.styleFrom(
        minimumSize: const Size.fromHeight(40),
        backgroundColor: selected ? kGoldFill : null,
        foregroundColor: selected ? kPage : kMuted,
        side: BorderSide(color: selected ? kGoldFill : kTileEdge),
      ),
      child: Text(label),
    );
  }

  Widget _card(Map<String, dynamic> row) {
    final customer = row['customer'] as Map<String, dynamic>?;
    // Only the number: no email, no history, nothing else from the record.
    final phone = '${customer?['phone'] ?? ''}'.trim();
    final service = row['service'] as Map<String, dynamic>?;
    final status = '${row['status']}';
    final label = _statusLabels[status] ?? status;
    final date = '${row['localDate'] ?? ''}';
    final time = '${row['localTime'] ?? ''}';
    final focused = widget.focusBookingId.isNotEmpty && '${row['id']}' == widget.focusBookingId;

    return Card(
      key: focused ? _focusKey : null,
      color: focused ? kGoldTint : null,
      shape: focused
          ? RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(rCard),
              side: BorderSide(color: kGoldLine),
            )
          : null,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(12, 10, 12, 8),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(
                    '${customer?['fullName'] ?? ''}'.trim().isEmpty
                        ? 'عميل'
                        : '${customer?['fullName']}'.replaceAll('[بيانات تجريبية]', '').trim(),
                    style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w600),
                  ),
                ),
                Text(label,
                    style: TextStyle(
                      fontSize: 12,
                      color: status == 'cancelled' || status == 'expired' || status == 'no_show'
                          ? kMutedFaint
                          : kGold,
                    )),
              ],
            ),
            // The number he calls to confirm the appointment. It is the whole
            // reason a name alone was not enough on this card.
            if (phone.isNotEmpty)
              Padding(
                padding: const EdgeInsets.only(top: 2),
                child: GestureDetector(
                  onTap: () => launchUrl(Uri.parse('tel:$phone'), mode: LaunchMode.externalApplication),
                  child: Directionality(
                    textDirection: TextDirection.ltr,
                    child: Text(phone, style: TextStyle(fontSize: 13, color: kMuted)),
                  ),
                ),
              ),
            const SizedBox(height: 4),
            Text('${service?['nameAr'] ?? ''}',
                style: TextStyle(fontSize: 13, color: kMuted)),
            const SizedBox(height: 2),
            // One left-to-right unit: an Arabic string would mirror the digits.
            // The same line the rest of the app prints, so the branch list and
            // the customer's own row never disagree about a booking's hour.
            if (date.isNotEmpty)
              Directionality(
                textDirection: TextDirection.ltr,
                child: Text(bookingLine(date, time),
                    textDirection: TextDirection.ltr,
                    style: TextStyle(fontSize: 13, color: kMuted)),
              ),
            if (_actions(row, status).isNotEmpty)
              Padding(
                padding: const EdgeInsets.only(top: 6),
                child: Wrap(
                  spacing: 8,
                  runSpacing: 4,
                  alignment: WrapAlignment.end,
                  children: _actions(row, status),
                ),
              ),
          ],
        ),
      ),
    );
  }

  List<Widget> _actions(Map<String, dynamic> row, String status) {
    final id = '${row['id']}';
    Widget button(String text, VoidCallback onTap, {bool filled = false}) {
      final child = Text(text);
      return filled
          ? FilledButton(
              onPressed: _busy ? null : onTap,
              style: FilledButton.styleFrom(minimumSize: const Size(0, 34), padding: const EdgeInsets.symmetric(horizontal: 12)),
              child: child,
            )
          : OutlinedButton(
              onPressed: _busy ? null : onTap,
              style: OutlinedButton.styleFrom(minimumSize: const Size(0, 34), padding: const EdgeInsets.symmetric(horizontal: 12)),
              child: child,
            );
    }

    switch (status) {
      case 'deposit_pending':
        return [button('استلمت العربون', () => _act(id, 'deposit-received'), filled: true)];
      case 'pending':
        return [
          button('رفض', () => _reject(id)),
          button('تأكيد', () => _act(id, 'confirm'), filled: true),
        ];
      case 'confirmed':
      case 'approaching':
        return [
          button('لم يحضر', () => _noShow(id)),
          button('بدأ الخدمة', () => _act(id, 'start'), filled: true),
        ];
      case 'in_progress':
        return [button('إنهاء', () => _act(id, 'complete'), filled: true)];
      default:
        return const [];
    }
  }
}
