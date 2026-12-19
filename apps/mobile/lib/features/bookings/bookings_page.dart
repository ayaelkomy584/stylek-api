import 'dart:async';

import 'package:flutter/material.dart';
import '../../shared/empty_view.dart';
import '../../core/l10n/bidi.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'package:dio/dio.dart';

import '../../core/api/api_client.dart';
import 'review_sheet.dart';
import '../../core/l10n/ar.dart';
import 'deposit_sheet.dart';
import '../../shared/dates.dart';
import '../../shared/error_view.dart';
import '../../shared/warming_view.dart';
import '../../core/api/api_error.dart';
import '../../core/theme/app_theme.dart';
import '../../core/notifications/bell_tick.dart';
import '../../core/push/push_service.dart';

const _labels = {
  'pending': 'بانتظار الموافقة',
  'deposit_pending': 'بانتظار العربون',
  'confirmed': 'مؤكد',
  'approaching': 'دورك قريب',
  'in_service': 'جاري الخدمة',
  'completed': 'انتهى',
  'cancelled': 'ملغي',
  'rejected': 'مرفوض',
  'no_show': 'محضرش',
  'expired': 'مدة الطلب انتهت',
};

class BookingsPage extends ConsumerStatefulWidget {
  const BookingsPage({super.key, this.focusBookingId = ''});

  /// The booking a notification was about, so opening the bell's row puts that
  /// booking under the person's eye instead of leaving him to find it.
  final String focusBookingId;

  @override
  ConsumerState<BookingsPage> createState() => _BookingsPageState();
}

class _BookingsPageState extends ConsumerState<BookingsPage> {
  List<dynamic> _rows = const [];
  final _focusKey = GlobalKey();
  bool _revealed = false;
  /// The booking a notification was about, marked hard for a few seconds and
  /// then let go, so the row stands out at a glance in a list of two.
  String? _markedId;
  Timer? _markTimer;
  String? _error;
  bool _loading = true;
  Timer? _ticker;
  StreamSubscription<PushMessage>? _push;

  @override
  void initState() {
    super.initState();
    _load();
    // The deposit hold is 15 minutes: the row has to keep counting down, and
    // turn into the expiry line without waiting for a manual refresh.
    _ticker = Timer.periodic(const Duration(seconds: 20), (_) {
      if (mounted) setState(() {});
    });
    // A push about this list, while the person is looking at it, means the list
    // on the screen is already out of date.
    _push = PushService.instance.messages.listen((_) {
      if (mounted) _load();
    });
  }

  @override
  void dispose() {
    _ticker?.cancel();
    _push?.cancel();
    _markTimer?.cancel();
    super.dispose();
  }

  /// How long the deposit hold has left, or the plain expiry line once it is
  /// gone. Null for bookings that never had a hold.
  static String? _holdNote(Map<String, dynamic> row) {
    final status = '${row['status']}';
    if (status != 'deposit_pending' && status != 'expired') return null;
    final expiresAt = DateTime.tryParse('${row['expiresAt'] ?? ''}');
    if (expiresAt == null) return null;
    final left = expiresAt.difference(DateTime.now());
    if (status == 'expired' || left.isNegative) return 'انتهت مهلة العربون، احجز تاني.';
    if (left.inMinutes >= 1) return 'باقي ${left.inMinutes} دقيقة';
    return 'باقي ${left.inSeconds} ثانية';
  }

  Future<void> _load() async {
    try {
      final rows = await ref.read(apiClientProvider).myBookings();
      // A cancelled booking stays in the list with «ملغي» and no action: a row
      // that disappears leaves the customer unable to tell whether the cancel
      // worked, and takes away the record that he cancelled. An expired row is
      // shown only when it carried a deposit, where the reason matters.
      final live = rows
          .where((row) {
            final booking = row as Map<String, dynamic>;
            final status = '${booking['status']}';
            final hadDeposit = booking['depositAmount'] != null;
            return status != 'expired' || hadDeposit;
          })
          .toList();
      if (mounted) setState(() => _rows = live);
    } catch (e) {
      if (mounted) setState(() => _error = arabicError(e));
    } finally {
      if (mounted) setState(() => _loading = false);
      _revealFocus();
    }
  }

  /// The pair sits in its own widget with an explicit direction: an inline
  /// bidi control inside the RTL subtitle let one row come out mirrored.
  static Widget? _whenWidget(Map<String, dynamic> row) {
    final pair = bookingPair(
      row['localDate'] as String?,
      row['localTime'] as String?,
      row['scheduledAt'] as String?,
    );
    if (pair == null) return null;
    return Directionality(textDirection: TextDirection.ltr, child: Text(pair));
  }

  /// Brings the booking a notification was about into view once the list is on
  /// the screen. Runs once: a person who scrolls away stays where he scrolled.
  void _revealFocus() {
    if (widget.focusBookingId.isEmpty || _revealed) return;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      final ctx = _focusKey.currentContext;
      if (ctx == null) return;
      _revealed = true;
      // To the top of the list, not a third of the way down it.
      Scrollable.ensureVisible(
        ctx,
        duration: const Duration(milliseconds: 250),
        alignment: 0,
      );
      setState(() => _markedId = widget.focusBookingId);
      _markTimer?.cancel();
      _markTimer = Timer(const Duration(seconds: 4), () {
        if (mounted) setState(() => _markedId = null);
      });
    });
  }

  Future<void> _review(String bookingId) async {
    final sent = await ReviewSheet.show(context, bookingId);
    if (sent != true || !mounted) return;
    // The list is reloaded before anything else: the row has to stop offering
    // «تقييم الحجز» the moment the review is in, and the server is the one that
    // knows, through the booking's reviewed flag.
    await _load();
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      const SnackBar(content: Text('شكراً، تم إرسال تقييمك.')),
    );
  }

  Future<void> _cancel(String id) async {
    try {
      await ref.read(apiClientProvider).cancelBooking(id, reason: 'إلغاء من التطبيق');
      ringBell();
      await _load();
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('الحجز اتلغى.')),
        );
      }
    } on DioException catch (e) {
      final code = e.error is ApiError ? (e.error as ApiError).code : '';
      setState(() => _error = code == 'CANCELLATION_WINDOW_CLOSED'
          ? 'فات معاد الإلغاء. كلم المركز على طول.'
          : arabicError(e));
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text(Ar.bookings), automaticallyImplyLeading: false),
      body: RefreshIndicator(
        onRefresh: _load,
        child: _error != null
            ? ErrorView(message: _error!, onRetry: _load)
            : _loading
                ? const WarmingView()
                : _rows.isEmpty
                ? const EmptyView(icon: Icons.event_available_outlined, message: Ar.noBookings)
                : ListView.separated(
                    itemCount: _rows.length,
                    separatorBuilder: (_, __) => const Divider(height: 1),
                    itemBuilder: (context, index) {
                      final row = _rows[index] as Map<String, dynamic>;
                      final service = row['service'] as Map<String, dynamic>?;
                      final branch = row['branch'] as Map<String, dynamic>?;
                      final queue = row['queueEntry'] as Map<String, dynamic>?;
                      final status = '${row['status']}';
                      // The cancellation window, from the branch's own rule and
                      // this booking's time. No rule means the button as before.
                      final windowHours = (row['branch'] as Map<String, dynamic>?)?['freeCancelHours'];
                      final scheduledAt = DateTime.tryParse('${row['scheduledAt'] ?? ''}');
                      DateTime? closesAt;
                      if (windowHours is num && scheduledAt != null) {
                        closesAt = scheduledAt.subtract(Duration(hours: windowHours.toInt()));
                      }
                      final windowOpen = closesAt == null || DateTime.now().toUtc().isBefore(closesAt.toUtc());
                      final canCancel = (status == 'pending' || status == 'confirmed') && windowOpen;
                      final needsDeposit = status == 'deposit_pending';
                      final whenWidget = _whenWidget(row);
                      final hold = _holdNote(row);
                      final isFocus = widget.focusBookingId.isNotEmpty && '${row['id']}' == widget.focusBookingId;
                      // Two seconds of a gold border at full weight, then the row
                      // goes back to being one of the list.
                      final marked = _markedId != null && '${row['id']}' == _markedId;
                      return ListTile(
                        key: isFocus ? _focusKey : null,
                        tileColor: marked ? kGoldTint : null,
                        shape: marked
                            ? RoundedRectangleBorder(
                                borderRadius: BorderRadius.circular(rTile),
                                side: BorderSide(color: kGold, width: 2),
                              )
                            : null,
                        // The whole row is the way into the deposit sheet, so the
                        // card reads as one thing instead of a table row with a link.
                        onTap: needsDeposit ? () => DepositSheet.show(context, '${row['id']}') : null,
                        title: Text('${service?['nameAr'] ?? ''}'),
                        subtitle: Column(
                          crossAxisAlignment: CrossAxisAlignment.end,
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            // The pair on its own line, left to right, so no row
                            // can mirror against another.
                            if (whenWidget != null) whenWidget,
                            if (windowHours is num && scheduledAt != null && (status == 'pending' || status == 'confirmed'))
                              Padding(
                                padding: const EdgeInsets.only(top: 2),
                                child: Text(
                                  windowOpen
                                      ? 'الإلغاء متاح لحد ${windowHours.toInt()} ساعة قبل الميعاد.'
                                      : 'فات معاد الإلغاء.',
                                  style: TextStyle(
                                    fontSize: 11,
                                    color: windowOpen ? kMuted : kError,
                                  ),
                                ),
                              ),
                            if (hold != null)
                              Padding(
                                padding: const EdgeInsets.only(top: 2),
                                child: Text(
                                  hold,
                                  style: TextStyle(
                                    fontSize: 12,
                                    color: hold.startsWith('انتهت') ? kError : kGold,
                                  ),
                                ),
                              ),
                            if ('${branch?['nameAr'] ?? ''}'.contains('[بيانات تجريبية]'))
                              Container(
                                margin: const EdgeInsets.only(top: 3),
                                padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 1),
                                decoration: BoxDecoration(
                                  color: kTile,
                                  borderRadius: BorderRadius.circular(6),
                                  border: Border.all(color: kTileEdge),
                                ),
                                child: Text('[بيانات تجريبية]',
                                    style: TextStyle(fontSize: 9, color: kMuted)),
                              ),
                            Text(
                              [
                                // The state comes before the branch name: the name is
                                // long and would push the one line that matters off the row.
                                _labels[status] ?? status,
                                // The demo badge is not part of the name: it is the
                                // tag above this line.
                                '${branch?['nameAr'] ?? ''}'.replaceAll('[بيانات تجريبية]', '').trim(),
                                if (queue != null) 'رقم الدور: ${ltr('${queue['ticketNumber']}')}',
                              ].join(' • '),
                              // Two lines: at 390 wide a state and a branch name do
                              // not fit on one, and an ellipsis cut the branch off.
                              maxLines: 2,
                              overflow: TextOverflow.ellipsis,
                            ),
                          ],
                        ),
                        trailing: needsDeposit
                            ? Row(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  if (row['depositAmount'] != null)
                                    Text(
                                      '${row['depositAmount']} جنيه',
                                      style: TextStyle(fontSize: 13, color: kGoldLight),
                                    ),
                                  const Icon(Icons.chevron_left, size: 20),
                                ],
                              )
                            : canCancel
                                ? TextButton(onPressed: () => _cancel('${row['id']}'), child: const Text('إلغاء'))
                                : status == 'completed' && row['reviewed'] != true
                                    ? TextButton(
                                        onPressed: () => _review('${row['id']}'),
                                        child: const Text('تقييم الحجز'),
                                      )
                                    : null,
                      );
                    },
                  ),
      ),
    );
  }
}
