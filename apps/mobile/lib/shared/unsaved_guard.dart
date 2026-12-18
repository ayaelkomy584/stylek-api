import 'package:flutter/material.dart';

/// Asks before a back press throws away work that was actually started.
///
/// It only speaks when something has been typed: a person who opens a form,
/// reads it and backs out has lost nothing and must not be interrogated. A
/// search field or a filter is not a form and should never use this.
///
/// The safe answer is the one that looks like the answer: «كمّل الكتابة» is
/// filled, «اخرج» is plain text, because leaving is the destructive choice.
class UnsavedGuard extends StatelessWidget {
  const UnsavedGuard({super.key, required this.hasChanges, required this.child});

  /// Asked at the moment back is pressed, not when the form is built, so it
  /// always reflects what is on screen.
  final bool Function() hasChanges;

  final Widget child;

  static const String line = 'لو خرجت، اللي كتبته هيضيع. تخرج؟';
  static const String leave = 'اخرج';
  static const String stay = 'كمّل الكتابة';

  Future<bool> _confirm(BuildContext context) async {
    final answer = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        content: const Text(line),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(true),
            child: const Text(leave),
          ),
          FilledButton(
            onPressed: () => Navigator.of(dialogContext).pop(false),
            child: const Text(stay),
          ),
        ],
      ),
    );
    return answer == true;
  }

  @override
  Widget build(BuildContext context) {
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, result) async {
        if (didPop) return;
        if (!hasChanges()) {
          // Nothing typed: back does exactly what it always did.
          if (context.mounted) Navigator.of(context).pop();
          return;
        }
        final leave = await _confirm(context);
        if (leave && context.mounted) Navigator.of(context).pop();
      },
      child: child,
    );
  }
}
