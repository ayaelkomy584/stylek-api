import 'package:flutter/material.dart';

/// The week's opening hours in the shape the API takes them: weekday 0 is
/// Sunday, and each day is one object with opensAt, closesAt and isClosed.
///
/// The editor and the branch screen share this so the two can never disagree
/// about the order of the days or the format of a time.
class WorkingHoursController {
  WorkingHoursController() {
    for (final day in days) {
      rows[day.$1] = (
        opens: const TimeOfDay(hour: 10, minute: 0),
        closes: const TimeOfDay(hour: 22, minute: 0),
        closed: false,
      );
    }
  }

  /// Arabic week starts on Saturday; the API's weekday numbers start on Sunday.
  static const days = [
    (6, 'السبت'),
    (0, 'الأحد'),
    (1, 'الاثنين'),
    (2, 'الثلاثاء'),
    (3, 'الأربعاء'),
    (4, 'الخميس'),
    (5, 'الجمعة'),
  ];

  final Map<int, ({TimeOfDay opens, TimeOfDay closes, bool closed})> rows = {};

  static String hhmm(TimeOfDay time) =>
      '${time.hour.toString().padLeft(2, '0')}:${time.minute.toString().padLeft(2, '0')}';

  List<Map<String, dynamic>> toJson() => [
        for (final entry in rows.entries)
          {
            'weekday': entry.key,
            'opensAt': hhmm(entry.value.opens),
            'closesAt': hhmm(entry.value.closes),
            'isClosed': entry.value.closed,
          },
      ];

  /// A day that opens at or after it closes would be rejected by the server, so
  /// the form catches it first and says which day.
  String? firstBadDay() {
    for (final entry in rows.entries) {
      if (entry.value.closed) continue;
      final opens = entry.value.opens.hour * 60 + entry.value.opens.minute;
      final closes = entry.value.closes.hour * 60 + entry.value.closes.minute;
      if (opens >= closes) {
        final name = days.firstWhere((d) => d.$1 == entry.key).$2;
        return name;
      }
    }
    return null;
  }
}

class WorkingHoursEditor extends StatefulWidget {
  const WorkingHoursEditor({super.key, required this.controller});

  final WorkingHoursController controller;

  @override
  State<WorkingHoursEditor> createState() => _WorkingHoursEditorState();
}

class _WorkingHoursEditorState extends State<WorkingHoursEditor> {
  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        for (final day in WorkingHoursController.days) _dayRow(day.$1, day.$2),
      ],
    );
  }

  Widget _dayRow(int weekday, String name) {
    final entry = widget.controller.rows[weekday]!;
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 4),
      child: Row(
        children: [
          SizedBox(width: 62, child: Text(name, style: const TextStyle(fontSize: 13))),
          Switch(
            value: !entry.closed,
            onChanged: (open) => setState(() {
              widget.controller.rows[weekday] =
                  (opens: entry.opens, closes: entry.closes, closed: !open);
            }),
          ),
          if (!entry.closed)
            // Native reading order in an Arabic screen is right to left, so the
            // opening time sits on the right of the dash and the closing time on
            // the left: the reader meets the opening first.
            Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                TextButton(
                  onPressed: () async {
                    final picked = await showTimePicker(context: context, initialTime: entry.opens);
                    if (picked != null) {
                      setState(() => widget.controller.rows[weekday] =
                          (opens: picked, closes: entry.closes, closed: false));
                    }
                  },
                  child: Text(WorkingHoursController.hhmm(entry.opens)),
                ),
                const Text('—'),
                TextButton(
                  onPressed: () async {
                    final picked = await showTimePicker(context: context, initialTime: entry.closes);
                    if (picked != null) {
                      setState(() => widget.controller.rows[weekday] =
                          (opens: entry.opens, closes: picked, closed: false));
                    }
                  },
                  child: Text(WorkingHoursController.hhmm(entry.closes)),
                ),
              ],
            ),
        ],
      ),
    );
  }
}
