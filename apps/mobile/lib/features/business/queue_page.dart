import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api/api_client.dart';
import '../../core/l10n/bidi.dart';
import '../../core/api/api_error.dart';
import '../../core/theme/app_theme.dart';
import '../../shared/subscription_notice.dart';
import 'queue_ticket_text.dart';

/// The branch's queue as the shop works it from a phone: the requests waiting
/// for the owner to answer them, then the tickets of the day, called one by one.
///
/// The queue lived on the API and in the web admin only, so a shop that has
/// nothing but a phone could never accept a walk-in.
class QueuePage extends ConsumerStatefulWidget {
  const QueuePage({super.key, required this.branchId, this.branchName = ''});

  final String branchId;
  final String branchName;

  @override
  ConsumerState<QueuePage> createState() => _QueuePageState();
}

class _QueuePageState extends ConsumerState<QueuePage> {
  List<Map<String, dynamic>> _requests = const [];
  List<Map<String, dynamic>> _entries = const [];
  String? _error;
  bool _loading = true;
  bool _busy = false;
  int _waiting = 0;
  int _estimate = 0;
  late String _branchId = widget.branchId;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final api = ref.read(apiClientProvider);
      // Opened without a branch (a tile, or an owner with one branch): fall
      // back to the first branch the account owns.
      if (_branchId.isEmpty) {
        final all = await api.branches();
        if (all.isNotEmpty) _branchId = '${(all.first as Map)['id']}';
      }
      if (_branchId.isEmpty) {
        if (mounted) setState(() => _error = 'الحاجة دي مش موجودة دلوقتي.');
        return;
      }
      final bookings = await api.branchBookings(_branchId);
      final rows = bookings.map((e) => (e as Map).cast<String, dynamic>()).toList();
      final queue = await api.branchQueue(_branchId);
      final entries = ((queue['entries'] as List<dynamic>?) ?? const <dynamic>[])
          .map((e) => (e as Map).cast<String, dynamic>())
          .toList();
      if (mounted) {
        setState(() {
          _error = null;
          // A queue request has no day or hour of its own: it waits until the
          // shop answers, and only then does it get a ticket.
          _requests = rows
              .where((r) => '${r['type']}' == 'queue' && '${r['status']}' == 'pending')
              .toList();
          _entries = entries;
          _waiting = (queue['waiting'] as num?)?.toInt() ?? 0;
          _estimate = (queue['estimatedWaitMinutes'] as num?)?.toInt() ?? 0;
        });
      }
    } catch (e) {
      if (mounted) setState(() => _error = arabicError(e));
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _run(Future<void> Function() work) async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await work();
      await _load();
    } catch (e) {
      if (mounted) setState(() => _error = arabicError(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  /// Accepting is also what issues the ticket number, so the request leaves the
  /// top list and shows up below with its number.
  Future<void> _accept(String bookingId) =>
      _run(() => ref.read(apiClientProvider).bookingAction(bookingId, 'confirm'));

  Future<void> _refuse(String bookingId) async {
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
    await _run(() => ref.read(apiClientProvider).bookingAction(bookingId, 'reject'));
  }

  Future<void> _next() async {
    final api = ref.read(apiClientProvider);
    var empty = false;
    await _run(() async {
      try {
        await api.callNext(_branchId);
      } catch (e) {
        // Nobody waiting is an answer, not a failure: it gets the same line the
        // empty list shows, not a red error.
        if (_queueEmpty(e)) {
          empty = true;
          return;
        }
        rethrow;
      }
    });
    if (empty && mounted) _say('مفيش حد مستني دلوقتي.');
  }

  static bool _queueEmpty(Object error) {
    if (error is! DioException) return false;
    final inner = error.error;
    return inner is ApiError && inner.code == 'QUEUE_EMPTY';
  }

  /// Someone standing at the shop. The shop picks the service and the ticket is
  /// issued at once, so the next tap on «التالي» can be theirs.
  Future<void> _walkIn() async {
    final api = ref.read(apiClientProvider);
    List<dynamic> services;
    try {
      services = await api.branchServices(_branchId);
    } catch (e) {
      if (mounted) setState(() => _error = arabicError(e));
      return;
    }
    if (!mounted) return;
    final nameController = TextEditingController();
    final picked = await showModalBottomSheet<Map<String, String>>(
      context: context,
      isScrollControlled: true,
      builder: (sheetContext) => Padding(
        padding: EdgeInsets.only(bottom: MediaQuery.of(sheetContext).viewInsets.bottom),
        child: SafeArea(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 14, 8, 4),
                child: Row(
                  children: [
                    const Expanded(
                      child: Text('ضيف زبون',
                          style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700)),
                    ),
                    IconButton(
                      onPressed: () => Navigator.of(sheetContext).pop(),
                      icon: const Icon(Icons.close),
                    ),
                  ],
                ),
              ),
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 0, 16, 8),
                child: TextField(
                  controller: nameController,
                  textInputAction: TextInputAction.done,
                  decoration: const InputDecoration(
                    labelText: 'اسم الزبون',
                    helperText: 'اختياري.',
                  ),
                ),
              ),
              Flexible(
                child: ListView(
                  shrinkWrap: true,
                  children: [
                    for (final raw in services)
                      ListTile(
                        title: Text('${(raw as Map)['nameAr'] ?? ''}'),
                        onTap: () => Navigator.of(sheetContext).pop({
                          'serviceId': '${raw['id']}',
                          'name': nameController.text,
                        }),
                      ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
    final chosen = picked;
    nameController.dispose();
    if (chosen == null) return;
    final serviceId = chosen['serviceId'] ?? '';
    if (serviceId.isEmpty) return;
    await _run(() => api.addWalkIn(_branchId, serviceId: serviceId, name: chosen['name'] ?? ''));
  }

  void _say(String text) {
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(text)));
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('الدور')),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : ListView(
              padding: const EdgeInsets.fromLTRB(12, 8, 12, 24),
              children: [
                const Padding(
                  padding: EdgeInsets.fromLTRB(4, 2, 4, 6),
                  child: SubscriptionNotice(),
                ),
                if (_error != null)
                  Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 6),
                    child: Text(_error!, style: TextStyle(color: kError)),
                  ),
                _heading('طلبات مستنية موافقتك'),
                if (_requests.isEmpty)
                  _empty('مفيش طلبات جديدة.')
                else
                  for (final row in _requests) _requestCard(row),
                const SizedBox(height: 16),
                _heading('الدور'),
                if (_waiting > 0 && _estimate > 0)
                  _empty('الانتظار حوالي $_estimate دقيقة.'),
                if (_entries.isEmpty)
                  _empty('مفيش حد مستني دلوقتي.')
                else
                  for (final entry in _sortedEntries) _ticketCard(entry),
                const SizedBox(height: 14),
                Row(
                  children: [
                    Expanded(
                      child: OutlinedButton(
                        onPressed: _busy ? null : _walkIn,
                        style: OutlinedButton.styleFrom(minimumSize: const Size.fromHeight(44)),
                        child: const Text('ضيف زبون'),
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: FilledButton(
                        // Nobody waiting means there is no next one to call, so
                        // the button is dead until a ticket appears.
                        onPressed: (_busy || _waiting == 0) ? null : _next,
                        style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(44)),
                        child: const Text('التالي'),
                      ),
                    ),
                  ],
                ),
              ],
            ),
    );
  }

  /// The ticket the shop called sits at the top of the list: it is the one the
  /// person at the counter is waiting for.
  List<Map<String, dynamic>> get _sortedEntries {
    final rows = [..._entries];
    rows.sort((a, b) {
      final aCalled = '${a['status']}' == 'called' ? 0 : 1;
      final bCalled = '${b['status']}' == 'called' ? 0 : 1;
      if (aCalled != bCalled) return aCalled.compareTo(bCalled);
      return '${a['ticketNumber']}'.compareTo('${b['ticketNumber']}');
    });
    return rows;
  }

  Widget _heading(String text) => Padding(
        padding: const EdgeInsets.fromLTRB(4, 10, 4, 6),
        child: Text(text,
            style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700, color: kText)),
      );

  Widget _empty(String text) => Padding(
        padding: const EdgeInsets.fromLTRB(4, 2, 4, 4),
        child: Text(text, style: TextStyle(fontSize: 13, color: kMuted)),
      );

  Widget _requestCard(Map<String, dynamic> row) {
    final customer = row['customer'] as Map<String, dynamic>?;
    final service = row['service'] as Map<String, dynamic>?;
    final id = '${row['id']}';
    return Card(
      child: Padding(
        padding: const EdgeInsets.fromLTRB(12, 10, 12, 8),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text('${customer?['fullName'] ?? ''}',
                style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w600)),
            const SizedBox(height: 4),
            Text('${service?['nameAr'] ?? ''}', style: TextStyle(fontSize: 13, color: kMuted)),
            const SizedBox(height: 6),
            Wrap(
              spacing: 8,
              runSpacing: 4,
              alignment: WrapAlignment.end,
              children: [
                OutlinedButton(
                  onPressed: _busy ? null : () => _refuse(id),
                  style: OutlinedButton.styleFrom(
                    minimumSize: const Size(0, 34),
                    padding: const EdgeInsets.symmetric(horizontal: 12),
                  ),
                  child: const Text('ارفض'),
                ),
                FilledButton(
                  onPressed: _busy ? null : () => _accept(id),
                  style: FilledButton.styleFrom(
                    minimumSize: const Size(0, 34),
                    padding: const EdgeInsets.symmetric(horizontal: 12),
                  ),
                  child: const Text('اقبل'),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  Widget _ticketCard(Map<String, dynamic> entry) {
    final booking = entry['booking'] as Map<String, dynamic>?;
    final employee = entry['employee'] as Map<String, dynamic>?;
    final employeeName = '${(employee?['user'] as Map<String, dynamic>?)?['fullName'] ?? ''}';
    // The name is what the barber calls out. Until the API sends it the ticket
    // shows the service alone rather than an empty line.
    // The server sends the name to call out: the one typed for a walk-in, the
    // account's name when it has one, and null when there is none. A null name
    // leaves the ticket with its number and service, never an invented name.
    final shownName =
        '${entry['customerName'] ?? ''}'.replaceAll('[بيانات تجريبية]', '').trim();
    final called = '${entry['status']}' == 'called';
    // More than one service per ticket now; the line lists them all.
    final serviceLine = queueServiceLine(booking);
    final details = [
      if (shownName.isNotEmpty) shownName,
      if (serviceLine.isNotEmpty) serviceLine,
      if (employeeName.isNotEmpty) employeeName,
    ].join(' • ');

    return Card(
      color: called ? kGoldTint : null,
      shape: called
          ? RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(rCard),
              side: BorderSide(color: kGoldLine),
            )
          : null,
      child: ListTile(
        leading: Icon(
          called ? Icons.campaign_outlined : Icons.access_time,
          color: called ? kGold : kMuted,
        ),
        title: Row(
          children: [
            Text('رقم الدور: ${ltr('${entry['ticketNumber']}')}'),
            const SizedBox(width: 8),
            Text(
              called ? 'بيتنادى' : 'مستني',
              style: TextStyle(fontSize: 12, color: called ? kGold : kMuted),
            ),
          ],
        ),
        subtitle: details.isEmpty ? null : Text(details, style: TextStyle(color: kMuted)),
      ),
    );
  }
}
