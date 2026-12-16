import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';

import '../core/api/api_diagnostics.dart';
import '../core/theme/app_theme.dart';

/// One Arabic error state with a retry button, used on every screen.
class ErrorView extends StatelessWidget {
  const ErrorView({super.key, required this.message, this.onRetry, this.detail});

  final String message;
  final Future<void> Function()? onRetry;

  /// Overrides the recorded line. Left empty, the last failed request's own
  /// line is printed, which is what every screen wants.
  final String? detail;

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(Icons.error_outline, size: 40, color: kGold),
            const SizedBox(height: 12),
            Text(message, textAlign: TextAlign.center),
            if (onRetry != null) ...[
              const SizedBox(height: 14),
              FilledButton(onPressed: () => onRetry!(), child: const Text('جرب تاني')),
            ],
            // Only in a debug build. A customer must never read a Latin
            // diagnostic line on a product screen; it is for us in logcat.
            if (kDebugMode)
              if ((detail ?? lastFailureLine) case final line? when line.isNotEmpty) ...[
              const SizedBox(height: 10),
              // Latin, left to right, small and grey: a diagnostic for us, not
              // a sentence for the customer.
              Text(
                line,
                textDirection: TextDirection.ltr,
                textAlign: TextAlign.center,
                style: TextStyle(fontSize: 11, color: kMutedFaint),
              ),
            ],
          ],
        ),
      ),
    );
  }
}
