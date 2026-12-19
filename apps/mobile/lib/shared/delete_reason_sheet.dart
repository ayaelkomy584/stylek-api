import 'package:flutter/material.dart';

import '../core/theme/app_theme.dart';

/// Why the account is going. Optional by design: forcing an answer turns a
/// person who wants out into a person filling a form.
class DeleteReasonSheet extends StatefulWidget {
  const DeleteReasonSheet({super.key});

  @override
  State<DeleteReasonSheet> createState() => _DeleteReasonSheetState();
}

class _DeleteReasonSheetState extends State<DeleteReasonSheet> {
  /// The server's own codes, in his order. nothing_nearby is a real code now,
  /// so only «سبب تاني» carries a typed note.
  static const _reasons = [
    ('not_using', 'مش محتاج الخدمة'),
    ('nothing_nearby', 'مفيش مركز قريب مني'),
    ('missing_feature', 'مش عارف أحجز'),
    ('other', 'سبب تاني'),
  ];

  String? _code;
  final _note = TextEditingController();

  @override
  void dispose() {
    _note.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.fromLTRB(20, 18, 20, MediaQuery.of(context).viewInsets.bottom + 20),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            'ليه بتلغي حسابك؟ (اختياري)',
            style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700, color: kText),
          ),
          const SizedBox(height: 10),
          for (final reason in _reasons)
            RadioListTile<String>(
              value: reason.$1,
              groupValue: _code,
              onChanged: (value) => setState(() => _code = value),
              title: Text(reason.$2),
              contentPadding: EdgeInsets.zero,
              dense: true,
            ),
          if (_code == 'other')
            TextField(
              controller: _note,
              maxLines: 2,
              decoration: const InputDecoration(hintText: 'اكتب السبب'),
            ),
          const SizedBox(height: 10),
          FilledButton(
            onPressed: () {
              final chosen = _code;
              final typed = _note.text.trim();
              Navigator.of(context).pop((
                code: chosen ?? '',
                note: typed,
              ));
            },
            style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(48)),
            child: const Text('تخطي'),
          ),
        ],
      ),
    );
  }
}
