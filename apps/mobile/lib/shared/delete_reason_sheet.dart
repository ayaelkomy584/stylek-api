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
  /// The server's own codes. «مفيش مركز قريب مني» has no code of its own, so it
  /// travels as other with the sentence in the note rather than as an invented
  /// code the server would reject.
  static const _reasons = [
    ('not_using', 'مش محتاج الخدمة'),
    ('other:nearby', 'مفيش مركز قريب مني'),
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
          if (_code == 'other' || _code == 'other:nearby')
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
              // The two «other» choices keep their sentence, because the note is
              // the only place the server will ever see which one it was.
              final note = switch (chosen) {
                'other:nearby' => typed.isEmpty ? 'مفيش مركز قريب مني' : 'مفيش مركز قريب مني — $typed',
                _ => typed,
              };
              Navigator.of(context).pop((
                code: switch (chosen) {
                  null || '' => '',
                  'other:nearby' => 'other',
                  final code => code,
                },
                note: note,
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
