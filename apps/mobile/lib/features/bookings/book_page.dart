import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'package:go_router/go_router.dart';

import '../../core/api/api_client.dart';
import '../../core/l10n/bidi.dart';
import 'deposit_sheet.dart';
import '../../shared/dates.dart';
import '../../shared/money.dart';
import '../../core/api/api_error.dart';
import '../../core/theme/app_theme.dart';

/// Pick a day, then a time, then send the request. The shop still has to accept
/// it, and the pending request holds the slot only for a short while.
class BookPage extends ConsumerStatefulWidget {
  const BookPage({
    super.key,
    required this.branchId,
    required this.serviceId,
    required this.serviceName,
    this.depositNote,
    this.asQueue = false,
  });

  final String branchId;
  final String serviceId;
  final String serviceName;
  /// The branch's own words for the deposit ("عربون 200 جنيه"), when the service asks for one.
  final String? depositNote;
  final bool asQueue;

  @override
  ConsumerState<BookPage> createState() => _BookPageState();
}

class _BookPageState extends ConsumerState<BookPage> {
  DateTime _date = DateTime.now().add(const Duration(days: 1));
  List<dynamic> _slots = const [];
  /// Why the day has nothing to offer, in the server's own Arabic: fully booked
  /// and a closed day read very differently to a customer.
  String? _reason;
  String? _error;
  String? _done;
  bool _busy = false;
  bool _closed = false;
  bool _eveningAll = false;
  String? _employeeId; // null = أي كوافير
  List<Map<String, dynamic>> _employees = const [];

  /// ISO for the API; the screens print [_dateLabel].
  String get _dateText => _date.toIso8601String().substring(0, 10);
  String get _dateLabel => ddMmYyyy(_dateText);

  @override
  void initState() {
    super.initState();
    _checkOpen();
    if (!widget.asQueue) _loadSlots();
  }

  /// The branch may have stopped taking bookings after the page was opened.
  /// Nothing is offered here when it has.
  Future<void> _checkOpen() async {
    try {
      final branch = await ref.read(apiClientProvider).branch(widget.branchId);
      if (mounted && branch['acceptingBookings'] != true) {
        setState(() => _closed = true);
      }
    } catch (_) {
      // A failed check must not block booking on its own; the server still
      // refuses a booking for a closed branch.
    }
  }

  Future<void> _loadSlots() async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final res = await ref.read(apiClientProvider).availability(
            widget.branchId,
            widget.serviceId,
            _dateText,
            employeeId: _employeeId,
          );
      if (mounted) {
        setState(() {
          _slots = (res['slots'] as List<dynamic>?) ?? const [];
          final reason = res['reasonAr'] as String?;
          _reason = (reason != null && reason.trim().isNotEmpty) ? reason.trim() : null;
          _eveningAll = false;
          // The availability response already carries the person's name, so the
          // picker is built from the same call: no extra endpoint.
          if (_employeeId == null) {
            final seen = <String>{};
            _employees = [
              for (final slot in _slots)
                if (slot is Map<String, dynamic> &&
                    '${slot['employeeId']}' != 'null' &&
                    seen.add('${slot['employeeId']}'))
                  {'employeeId': '${slot['employeeId']}', 'employeeName': '${slot['employeeName'] ?? ''}'},
            ];
          }
        });
      }
    } catch (e) {
      if (mounted) setState(() => _error = arabicError(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  /// The idempotency key for a slot. Minted once and kept until that booking
  /// succeeds: if the answer is lost after the server committed, the retry
  /// carries the same key and the server refuses it as a duplicate instead of
  /// creating a second booking on a different employee.
  String? _idemKey;
  String? _idemSlot;

  String _keyFor(String slot) {
    if (_idemSlot == slot && _idemKey != null) return _idemKey!;
    _idemSlot = slot;
    _idemKey = 'app-${DateTime.now().microsecondsSinceEpoch}';
    return _idemKey!;
  }

  Future<void> _book(String startsAt, String employeeId) async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final created = await ref.read(apiClientProvider).bookAppointment(
            branchId: widget.branchId,
            serviceId: widget.serviceId,
            startsAt: startsAt,
            employeeId: employeeId,
            idempotencyKey: _keyFor(startsAt),
          );
      final needsDeposit = created['depositAmount'] != null && double.tryParse('${created['depositAmount']}') != null;
      if (needsDeposit && mounted) {
        await DepositSheet.show(context, '${created['id']}');
      }
      // The booking is in: the next tap is a different booking, so the key
      // starts again.
      _idemKey = null;
      _idemSlot = null;
      // The slot turning grey is not an answer a person can read: the sheet
      // states what was sent and where to go next.
      if (mounted) await _showSent(created);
      await _loadSlots();
    } on DioException catch (e) {
      if (e.response?.statusCode == 409) {
        // Someone took the slot between loading the day and tapping it: say so
        // and reload the day in the same action instead of a generic error.
        setState(() => _error = 'الميعاد ده اتحجز قبل ما تأكده، اختار ميعاد تاني.');
        await _loadSlots();
      } else {
        setState(() => _error = arabicError(e));
      }
    } catch (e) {
      setState(() => _error = arabicError(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  /// A tap on a time used to send the booking straight away, which is a surprise
  /// when the service also wants a deposit. The customer sees what they picked and
  /// what it costs before anything is sent.
  Future<void> _confirmAndBook(Map<String, dynamic> row) async {
    final time = '${row['localTime'] ?? _clock('${row['startsAt']}')}';
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('تأكيد الحجز'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text('${widget.serviceName} - ${ltr(_dateLabel)}'),
            Text('الساعة $time'),
            if (widget.depositNote != null) ...[
              const SizedBox(height: 8),
              Text('مطلوب ${widget.depositNote}'),
            ],
            const SizedBox(height: 8),
            const Text('الطلب بيتبعت للمركز، والحجز مش نهائي لحد ما يوافق.', style: TextStyle(fontSize: 12)),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.of(ctx).pop(false), child: const Text('رجوع')),
          FilledButton(onPressed: () => Navigator.of(ctx).pop(true), child: const Text('تأكيد')),
        ],
      ),
    );
    if (ok == true) {
      await _book('${row['startsAt']}', '${row['employeeId']}');
    }
  }

  /// What was actually sent, the moment the server accepts it.
  Future<void> _showSent(Map<String, dynamic> created) async {
    final service = '${created['service']?['nameAr'] ?? widget.serviceName}'.trim();
    final branch = '${created['branch']?['nameAr'] ?? ''}'.trim();
    final when = bookingLine('${created['localDate'] ?? _dateText}',
        '${created['localTime'] ?? ''}');
    final price = moneyLabel(created['priceSnapshot'] ?? created['priceEgp']);
    await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      backgroundColor: kPage,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (ctx) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(18, 16, 18, 16),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text('طلبك اتبعت',
                  textAlign: TextAlign.center,
                  style: TextStyle(fontSize: 18, fontWeight: FontWeight.w600, color: kText)),
              const SizedBox(height: 14),
              if (service.isNotEmpty) _sentRow('الخدمة', service),
              if (branch.isNotEmpty) _sentRow('الفرع', branch),
              if (when.isNotEmpty) _sentRow('الميعاد', when),
              if (price.isNotEmpty) _sentRow('السعر', '$price جنيه'),
              const SizedBox(height: 10),
              Text(
                'المركز بيراجع الطلب، وهنبعتلك إشعار أول ما يوافق أو لو الطلب اتلغى.',
                style: TextStyle(fontSize: 12.5, height: 1.6, color: kMuted),
              ),
              const SizedBox(height: 16),
              FilledButton(
                onPressed: () => Navigator.of(ctx).pop(true),
                style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(46)),
                child: const Text('حجوزاتي'),
              ),
              const SizedBox(height: 8),
              TextButton(
                onPressed: () => Navigator.of(ctx).pop(false),
                child: const Text('تمام'),
              ),
            ],
          ),
        ),
      ),
    );
    // The request is already sent, so however this sheet closes (the button, a
    // drag, a tap outside) the next place the customer needs is حجوزاتي, not the
    // picker still offering the slot he just asked for.
    if (mounted) context.push('/my-bookings');
  }

  Widget _sentRow(String label, String value) => Padding(
        padding: const EdgeInsets.only(bottom: 8),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(label, style: TextStyle(fontSize: 13, color: kMuted)),
            const SizedBox(width: 10),
            Expanded(
              child: Text(value,
                  textAlign: TextAlign.left,
                  style: TextStyle(fontSize: 13.5, color: kText)),
            ),
          ],
        ),
      );

  Future<void> _joinQueue() async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await ref.read(apiClientProvider).joinQueue(
            branchId: widget.branchId,
            serviceId: widget.serviceId,
            date: _dateText,
          );
      setState(() => _done = 'طلب الدور اتبعت، ورقمك بيصدر بعد موافقة المركز');
    } catch (e) {
      setState(() => _error = arabicError(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_closed) {
      return Scaffold(
        appBar: AppBar(title: Text(widget.serviceName)),
        body: Center(
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: Text(
              'الحجوزات مقفولة دلوقتي في الفرع ده.',
              textAlign: TextAlign.center,
              style: TextStyle(fontSize: 15, color: kMuted),
            ),
          ),
        ),
      );
    }
    return Scaffold(
      appBar: AppBar(title: Text(widget.serviceName)),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          ListTile(
            leading: const Icon(Icons.event),
            title: Text('الميعاد: $_dateLabel'),
            trailing: const Icon(Icons.edit_calendar),
            onTap: () async {
              final picked = await showDatePicker(
                context: context,
                initialDate: _date,
                firstDate: DateTime.now(),
                lastDate: DateTime.now().add(const Duration(days: 60)),
              );
              if (picked != null) {
                setState(() => _date = picked);
                if (!widget.asQueue) _loadSlots();
              }
            },
          ),
          if (widget.asQueue)
            FilledButton(
              onPressed: _busy ? null : _joinQueue,
              child: const Text('اطلب دور'),
            )
          else ...[
            if (widget.depositNote != null)
              Container(
                margin: const EdgeInsets.only(top: 12),
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: kCard,
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: kGold, width: 1),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Text('مطلوب ${widget.depositNote}', style: TextStyle(color: kGoldLight)),
                    const SizedBox(height: 4),
                    // The customer has to know before they tap a time that money
                    // moves outside the app and the app cannot confirm it.
                    Text(
                      'العربون بيتدفع للمركز مباشرة، وستايلك مش طرف في العملية.',
                      style: TextStyle(color: kMuted, fontSize: 12),
                    ),
                  ],
                ),
              ),
            if (_employees.length > 1) ...[
              Padding(
                padding: const EdgeInsets.only(top: 16, bottom: 6),
                child: Text('الكوافير', style: TextStyle(fontSize: 13, color: kMuted)),
              ),
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: [
                  ChoiceChip(
                    label: const Text('أي كوافير'),
                    selected: _employeeId == null,
                    onSelected: (_) {
                      setState(() => _employeeId = null);
                      _loadSlots();
                    },
                  ),
                  for (final employee in _employees)
                    ChoiceChip(
                      label: Text('${employee['employeeName']}'),
                      selected: _employeeId == employee['employeeId'],
                      onSelected: (_) {
                        setState(() => _employeeId = employee['employeeId'] as String?);
                        _loadSlots();
                      },
                    ),
                ],
              ),
            ],
            if (_busy) const LinearProgressIndicator(),
            // 38 chips in one wall is where people give up, so the day is split
            // into three parts and the evening shows its first few with المزيد.
            ..._slotSections(),
            if (_slots.isEmpty && !_busy)
              Padding(
                padding: const EdgeInsets.only(top: 12),
                child: Text(_reason ?? 'مفيش مواعيد متاحة في اليوم ده'),
              ),
          ],
          if (!widget.asQueue) ...[
            const SizedBox(height: 20),
            const Divider(),
            // The queue is the other way to be served, and until now nothing in
            // the app led to it: the customer had to take an appointment or leave.
            Padding(
              padding: const EdgeInsets.only(top: 8),
              child: OutlinedButton.icon(
                onPressed: _busy ? null : _joinQueue,
                icon: const Icon(Icons.people_outline),
                label: const Text('مش لاقي ميعاد مناسب؟ اطلب دور'),
              ),
            ),
            Padding(
              padding: const EdgeInsets.only(top: 6),
              child: Text(
                'الدور بيبقى في نفس اليوم، ورقمك بيصدر بعد ما المركز يوافق.',
                style: TextStyle(color: kMuted, fontSize: 12),
              ),
            ),
          ],
          if (_done != null) Padding(
            padding: const EdgeInsets.only(top: 16),
            child: Text(_done!, style: TextStyle(color: kText)),
          ),
          if (_error != null) Padding(
            padding: const EdgeInsets.only(top: 16),
            child: Text(_error!, style: TextStyle(color: kError)),
          ),
        ],
      ),
    );
  }

  List<Widget> _slotSections() {
    const morning = 'صباحاً';
    const afternoon = 'بعد الظهر';
    const evening = 'مساءً';
    final groups = <String, List<Map<String, dynamic>>>{morning: [], afternoon: [], evening: []};
    for (final slot in _slots) {
      final row = slot as Map<String, dynamic>;
      final startsAt = '${row['startsAt']}';
      final localClock = row['localTime'] as String?;
      final hour = int.tryParse(localClock != null && localClock.length >= 2 ? localClock.substring(0, 2) : '') ??
          DateTime.tryParse(startsAt)?.toLocal().hour ??
          0;
      final key = hour < 12 ? morning : (hour < 17 ? afternoon : evening);
      groups[key]!.add(row);
    }
    final widgets = <Widget>[];
    for (final entry in groups.entries) {
      if (entry.value.isEmpty) continue;
      final shown = entry.key == evening && !_eveningAll && entry.value.length > 8
          ? entry.value.take(8).toList()
          : entry.value;
      widgets.add(Padding(
        padding: const EdgeInsets.only(top: 14, bottom: 6),
        child: Text(entry.key, style: Theme.of(context).textTheme.titleSmall),
      ));
      widgets.add(Wrap(
        spacing: 8,
        runSpacing: 8,
        children: shown.map(_slotChip).toList(),
      ));
      if (entry.key == evening && !_eveningAll && entry.value.length > 8) {
        // The button has to be added to the list, not just built.
        widgets.add(Align(
          alignment: AlignmentDirectional.centerStart,
          child: TextButton(
            onPressed: () => setState(() => _eveningAll = true),
            child: Text('المزيد (${entry.value.length - 8})'),
          ),
        ));
      }
    }
    return widgets;
  }

  /// The API sends UTC; the customer must see the branch's own clock.
  static String _clock(String iso) {
    final parsed = DateTime.tryParse(iso);
    if (parsed == null) return iso.length >= 16 ? iso.substring(11, 16) : iso;
    final local = parsed.toLocal();
    return '${local.hour.toString().padLeft(2, '0')}:${local.minute.toString().padLeft(2, '0')}';
  }

  Widget _slotChip(Map<String, dynamic> row) {
    final available = row['available'] == true;
    final startsAt = '${row['startsAt']}';
    // The server sends the branch's own clock; only fall back to parsing when
    // it is missing.
    final time = '${row['localTime'] ?? _clock(startsAt)}';
    final person = '${row['employeeName'] ?? ''}';
    return ActionChip(
      label: _employeeId == null && person.isNotEmpty
          ? Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Text(time),
                Text(person, style: TextStyle(fontSize: 10, color: kMuted)),
              ],
            )
          : Text(time),
      backgroundColor: available ? null : Theme.of(context).disabledColor.withValues(alpha: 0.2),
      onPressed: available ? () => _confirmAndBook(row) : null,
    );
  }
}
