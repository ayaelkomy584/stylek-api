import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api/api_client.dart';
import '../../core/l10n/bidi.dart';
import '../../core/api/api_error.dart';
import '../../shared/warming_view.dart';
import '../../core/theme/app_theme.dart';

/// Weekly working hours for one branch. The server refuses a day whose close
/// time is not after its open time.
class WorkingHoursPage extends ConsumerStatefulWidget {
  const WorkingHoursPage({super.key, required this.branchId});

  final String branchId;

  @override
  ConsumerState<WorkingHoursPage> createState() => _WorkingHoursPageState();
}

class _WorkingHoursPageState extends ConsumerState<WorkingHoursPage> {
  static const _days = ['السبت', 'الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة'];

  final Map<int, TimeOfDay> _opens = {};
  final Map<int, TimeOfDay> _closes = {};
  final Set<int> _closed = {};
  String? _error;
  bool _busy = true;
  bool _saved = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final branch = await ref.read(apiClientProvider).branch(widget.branchId);
      final hours = (branch['workingHours'] as List<dynamic>? ?? const []);
      for (var day = 0; day < 7; day++) {
        final row = hours.firstWhere(
          (h) => (h as Map<String, dynamic>)['weekday'] == day,
          orElse: () => <String, dynamic>{'opensAt': '10:00', 'closesAt': '23:00', 'isClosed': false},
        ) as Map<String, dynamic>;
        _opens[day] = _parse(row['opensAt'] as String? ?? '10:00');
        _closes[day] = _parse(row['closesAt'] as String? ?? '23:00');
        if (row['isClosed'] == true) _closed.add(day);
      }
    } catch (e) {
      _error = arabicError(e);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  TimeOfDay _parse(String value) {
    final parts = value.split(':');
    return TimeOfDay(hour: int.tryParse(parts.first) ?? 10, minute: int.tryParse(parts.last) ?? 0);
  }

  String _format(TimeOfDay time) =>
      '${time.hour.toString().padLeft(2, '0')}:${time.minute.toString().padLeft(2, '0')}';

  Future<void> _save() async {
    setState(() {
      _busy = true;
      _error = null;
      _saved = false;
    });
    try {
      final payload = List.generate(7, (day) => {
            'weekday': day,
            'opensAt': _format(_opens[day] ?? const TimeOfDay(hour: 10, minute: 0)),
            'closesAt': _format(_closes[day] ?? const TimeOfDay(hour: 23, minute: 0)),
            'isClosed': _closed.contains(day),
          });
      await ref.read(apiClientProvider).saveWorkingHours(widget.branchId, payload);
      setState(() => _saved = true);
    } catch (e) {
      setState(() => _error = arabicError(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('مواعيد العمل')),
      body: _busy && _opens.isEmpty
          ? const WarmingView()
          : ListView(
              padding: const EdgeInsets.all(16),
              children: [
                for (var day = 0; day < 7; day++)
                  Card(
                    child: ListTile(
                      title: Text(_days[day]),
                      subtitle: _closed.contains(day)
                          ? const Text('مقفول')
                          : Text(ltr('${_format(_opens[day] ?? const TimeOfDay(hour: 10, minute: 0))} - ${_format(_closes[day] ?? const TimeOfDay(hour: 23, minute: 0))}')),
                      trailing: Switch(
                        value: !_closed.contains(day),
                        onChanged: (open) => setState(() {
                          if (open) {
                            _closed.remove(day);
                          } else {
                            _closed.add(day);
                          }
                        }),
                      ),
                      onTap: _closed.contains(day)
                          ? null
                          : () async {
                              // Two pickers in a row, so the page can be gone
                              // by the time either of them answers: the guard is
                              // on this BuildContext, the one the dialogs are
                              // opened with, and it is checked again after the
                              // second await so setState never lands on a
                              // disposed State.
                              final open = await showTimePicker(context: context, initialTime: _opens[day] ?? const TimeOfDay(hour: 10, minute: 0));
                              if (open == null || !context.mounted) return;
                              final close = await showTimePicker(context: context, initialTime: _closes[day] ?? const TimeOfDay(hour: 23, minute: 0));
                              if (close == null || !context.mounted) return;
                              setState(() {
                                _opens[day] = open;
                                _closes[day] = close;
                              });
                            },
                    ),
                  ),
                if (_error != null) Padding(
                  padding: const EdgeInsets.only(top: 8),
                  child: Text(_error!, style: TextStyle(color: kError)),
                ),
                if (_saved) const Padding(
                  padding: EdgeInsets.only(top: 8),
                  child: Text('اتحفظ'),
                ),
                const SizedBox(height: 12),
                FilledButton(onPressed: _busy ? null : _save, child: const Text('حفظ المواعيد')),
              ],
            ),
    );
  }
}
