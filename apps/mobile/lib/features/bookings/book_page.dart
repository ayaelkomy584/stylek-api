import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api/api_client.dart';

/// Pick a day, then a time, then send the request. The shop still has to accept
/// it, and the pending request holds the slot only for a short while.
class BookPage extends ConsumerStatefulWidget {
  const BookPage({
    super.key,
    required this.branchId,
    required this.serviceId,
    required this.serviceName,
    this.asQueue = false,
  });

  final String branchId;
  final String serviceId;
  final String serviceName;
  final bool asQueue;

  @override
  ConsumerState<BookPage> createState() => _BookPageState();
}

class _BookPageState extends ConsumerState<BookPage> {
  DateTime _date = DateTime.now().add(const Duration(days: 1));
  List<dynamic> _slots = const [];
  String? _error;
  String? _done;
  bool _busy = false;

  String get _dateText => _date.toIso8601String().substring(0, 10);

  @override
  void initState() {
    super.initState();
    if (!widget.asQueue) _loadSlots();
  }

  Future<void> _loadSlots() async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final res = await ref.read(apiClientProvider).availability(widget.branchId, widget.serviceId, _dateText);
      if (mounted) setState(() => _slots = (res['slots'] as List<dynamic>?) ?? const []);
    } catch (e) {
      if (mounted) setState(() => _error = '$e');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _book(String startsAt, String employeeId) async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await ref.read(apiClientProvider).bookAppointment(
            branchId: widget.branchId,
            serviceId: widget.serviceId,
            startsAt: startsAt,
            employeeId: employeeId,
            idempotencyKey: 'app-${DateTime.now().microsecondsSinceEpoch}',
          );
      setState(() => _done = 'تم إرسال الطلب، وفي انتظار موافقة المحل');
      await _loadSlots();
    } catch (e) {
      setState(() => _error = '$e');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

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
      setState(() => _done = 'تم إرسال طلب الدور، ورقمك بيصدر بعد موافقة المحل');
    } catch (e) {
      setState(() => _error = '$e');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: Text(widget.serviceName)),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          ListTile(
            leading: const Icon(Icons.event),
            title: Text('اليوم: $_dateText'),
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
            if (_busy) const LinearProgressIndicator(),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: _slots.map((slot) {
                final row = slot as Map<String, dynamic>;
                final available = row['available'] == true;
                final time = (row['startsAt'] as String).substring(11, 16);
                return ActionChip(
                  label: Text(time),
                  backgroundColor: available ? null : Theme.of(context).disabledColor.withValues(alpha: 0.2),
                  onPressed: available
                      ? () => _book(row['startsAt'] as String, row['employeeId'] as String)
                      : null,
                );
              }).toList(),
            ),
            if (_slots.isEmpty && !_busy) const Padding(
              padding: EdgeInsets.only(top: 12),
              child: Text('لا توجد مواعيد متاحة في هذا اليوم'),
            ),
          ],
          if (_done != null) Padding(
            padding: const EdgeInsets.only(top: 16),
            child: Text(_done!, style: const TextStyle(color: Color(0xFF12305C))),
          ),
          if (_error != null) Padding(
            padding: const EdgeInsets.only(top: 16),
            child: Text(_error!, style: const TextStyle(color: Colors.red)),
          ),
        ],
      ),
    );
  }
}
