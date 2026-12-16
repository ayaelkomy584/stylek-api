import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api/api_client.dart';
import '../../core/api/api_error.dart';
import '../../core/theme/app_theme.dart';

/// Rate a booking that has already finished.
///
/// One review per booking, five stars and an optional sentence. The stars are
/// the only thing required, so the comment never blocks sending.
class ReviewSheet extends ConsumerStatefulWidget {
  const ReviewSheet({super.key, required this.bookingId});

  final String bookingId;

  static Future<bool?> show(BuildContext context, String bookingId) {
    return showDialog<bool>(
      context: context,
      builder: (_) => ReviewSheet(bookingId: bookingId),
    );
  }

  @override
  ConsumerState<ReviewSheet> createState() => _ReviewSheetState();
}

class _ReviewSheetState extends ConsumerState<ReviewSheet> {
  final _comment = TextEditingController();
  int _stars = 0;
  String? _error;
  bool _busy = false;

  @override
  void dispose() {
    // Cleared before the field goes, so the review text is not left sitting in
    // the page's accessibility tree after the sheet is closed.
    _comment.clear();
    _comment.dispose();
    super.dispose();
  }

  Future<void> _send() async {
    if (_stars < 1) {
      setState(() => _error = 'اختر عدد النجوم الأول.');
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await ref.read(apiClientProvider).reviewBooking(
            widget.bookingId,
            rating: _stars,
            comment: _comment.text,
          );
      if (mounted) Navigator.of(context).pop(true);
    } catch (e) {
      if (!mounted) return;
      final code = e is ApiError ? e.code : '';
      setState(() {
        _busy = false;
        // The codes are measured against the running API, not guessed.
        switch (code) {
          case 'BOOKING_NOT_COMPLETED':
            _error = 'الحجز لسه ما خلصش. تقدر تقيّمه بعد ما يخلص.';
          case 'REVIEW_EXISTS':
            _error = 'إنت قيّمت الحجز ده قبل كده.';
          case 'VALIDATION_FAILED':
            _error = 'اختر عدد النجوم الأول.';
          case 'BOOKING_NOT_YOURS':
            _error = 'الحجز ده مش تابع لحسابك.';
          default:
            _error = arabicError(e);
        }
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: const Text('تقييم الحجز'),
      content: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text('إيه رأيك في الخدمة؟', style: TextStyle(fontSize: 14)),
          const SizedBox(height: 8),
          // Named for a screen reader, which otherwise announced five unlabelled
          // buttons: the group is «التقييم» and each star says which one it is.
          Semantics(
            label: 'التقييم',
            container: true,
            child: Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                for (var i = 1; i <= 5; i++)
                  Semantics(
                    button: true,
                    selected: i <= _stars,
                    label: 'نجمة $i',
                    child: IconButton(
                      padding: const EdgeInsets.symmetric(horizontal: 2),
                      constraints: const BoxConstraints(),
                      onPressed: _busy ? null : () => setState(() => _stars = i),
                      icon: Icon(
                        i <= _stars ? Icons.star : Icons.star_border,
                        color: kGold,
                        size: 28,
                      ),
                    ),
                  ),
              ],
            ),
          ),
          TextField(
            controller: _comment,
            maxLines: 3,
            maxLength: 1000,
            // Latin digits, like every other number in the app; the default
            // counter speaks in Arabic-Indic ones.
            buildCounter: (context, {required currentLength, required isFocused, maxLength}) =>
                Text('$currentLength / ${maxLength ?? 0}',
                    style: TextStyle(fontSize: 11, color: kMuted)),
            decoration: const InputDecoration(labelText: 'اكتب رأيك (اختياري)'),
          ),
          if (_error != null)
            Text(_error!, style: TextStyle(fontSize: 12, color: kError)),
        ],
      ),
      actions: [
        TextButton(
          onPressed: _busy ? null : () => Navigator.of(context).pop(false),
          child: const Text('إلغاء'),
        ),
        FilledButton(onPressed: _busy ? null : _send, child: const Text('إرسال التقييم')),
      ],
    );
  }
}
