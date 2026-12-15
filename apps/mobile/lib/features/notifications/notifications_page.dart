import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/api/api_client.dart';
import '../../core/api/api_error.dart';
import '../../core/theme/app_theme.dart';
import '../../shared/error_view.dart';
import '../../shared/warming_view.dart';
import 'notification_text.dart';

/// What the bell opens: every notification that belongs to the person signed
/// in, newest first. A row is a line of text and the screen it is about.
class NotificationsPage extends ConsumerStatefulWidget {
  const NotificationsPage({super.key});

  @override
  ConsumerState<NotificationsPage> createState() => _NotificationsPageState();
}

class _NotificationsPageState extends ConsumerState<NotificationsPage> {
  List<Map<String, dynamic>> _rows = const [];
  String? _error;
  bool _loading = true;
  bool _owner = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final api = ref.read(apiClientProvider);
      // The same event reads differently to the two sides of it, so the screen
      // has to know which side it is on before it can word a row.
      var owner = _owner;
      try {
        final me = await api.session();
        final roles = (me['roles'] as List<dynamic>?) ?? const [];
        owner = roles.any((role) {
          if (role is! Map) return false;
          final code = '${role['roleCode'] ?? ''}';
          return '${role['scope']}' == 'business' ||
              code.contains('owner') ||
              code.contains('business') ||
              code.contains('manager');
        });
      } catch (_) {
        // No session answer: the customer wording is the safe default.
      }
      final page = await api.notifications(limit: 30);
      final rows = ((page['data'] as List<dynamic>?) ?? const [])
          .whereType<Map>()
          .map((row) => Map<String, dynamic>.from(row))
          .toList();
      if (mounted) {
        setState(() {
          _owner = owner;
          _rows = rows;
          _error = null;
          _loading = false;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _error = arabicError(e);
          _loading = false;
        });
      }
    }
  }

  Future<void> _open(Map<String, dynamic> row) async {
    final id = '${row['id'] ?? ''}';
    if (id.isNotEmpty && row['readAt'] == null) {
      // Marked the moment it is opened, not on a second visit: an unread dot
      // that survives being read is a lie.
      setState(() => row['readAt'] = DateTime.now().toIso8601String());
      try {
        await ref.read(apiClientProvider).markNotificationRead(id);
      } catch (_) {
        // The row stays marked on the screen either way.
      }
    }
    final type = '${row['type'] ?? ''}';
    final data = (row['data'] as Map?)?.cast<String, dynamic>() ?? const <String, dynamic>{};
    if (!mounted) return;
    // The row knows which booking it is about, so the screen it opens has to
    // know too: otherwise the tap lands on a list that may not even hold the
    // booking, and the person has to go looking for the thing he just tapped.
    // The booking is highlighted only on the row that is about a booking for
    // this side: the owner's new request, the customer's confirmation. Any
    // other type opens its list plainly rather than pointing at a booking the
    // notification was not about.
    // A lapsed request lands on the same booking as a confirmation: it is the
    // customer's own row and it is about the same booking.
    final marksBooking = _owner
        ? type == 'booking_new'
        : (type == 'booking_confirmed' || type == 'booking_expired');
    context.push(
      NotificationText.route(type, owner: _owner),
      extra: <String, dynamic>{
        'branchId': '${data['branchId'] ?? ''}',
        'branchName': '${data['branchName'] ?? ''}',
        'focusBookingId': marksBooking ? '${data['bookingId'] ?? ''}' : '',
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('الإشعارات')),
      body: _loading
          ? const WarmingView()
          : _error != null
              ? ErrorView(message: _error!, onRetry: _load)
              : _rows.isEmpty
                  ? Center(
                      child: Text(
                        'مفيش إشعارات لسه',
                        style: Theme.of(context).textTheme.bodyMedium,
                      ),
                    )
                  : RefreshIndicator(
                      onRefresh: _load,
                      child: ListView.separated(
                        padding: const EdgeInsets.fromLTRB(16, 12, 16, 24),
                        itemCount: _rows.length,
                        separatorBuilder: (_, __) => const SizedBox(height: 8),
                        itemBuilder: (_, index) => _row(_rows[index]),
                      ),
                    ),
    );
  }

  Widget _row(Map<String, dynamic> row) {
    final type = '${row['type'] ?? ''}';
    final data = (row['data'] as Map?)?.cast<String, dynamic>() ?? const <String, dynamic>{};
    // The row may arrive with its own words. When it does they win, because
    // the server is the side that knows what happened; the app's own sentence
    // is the fallback for a row that carries only its type and data.
    final own = NotificationText.of(type, data);
    final rowTitle = '${row['title'] ?? ''}'.trim();
    final rowBody = '${row['body'] ?? ''}'.trim();
    final text = own == null && rowTitle.isEmpty
        ? null
        : NotificationText(
            rowTitle.isNotEmpty ? rowTitle : (own?.title ?? ''),
            rowBody.isNotEmpty ? rowBody : (own?.body ?? ''),
          );
    if (text == null) return const SizedBox.shrink();
    final unread = row['readAt'] == null;
    return Card(
      margin: EdgeInsets.zero,
      child: InkWell(
        borderRadius: BorderRadius.circular(rCard),
        onTap: () => _open(row),
        child: Padding(
          padding: const EdgeInsets.fromLTRB(14, 12, 14, 12),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Padding(
                padding: const EdgeInsets.only(top: 6, left: 8),
                child: Container(
                  width: 8,
                  height: 8,
                  decoration: BoxDecoration(
                    shape: BoxShape.circle,
                    color: unread ? kGold : Colors.transparent,
                  ),
                ),
              ),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      text.title,
                      style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600),
                    ),
                    if (text.body.isNotEmpty) ...[
                      const SizedBox(height: 4),
                      Text(text.body, style: TextStyle(fontSize: 13, color: kMuted)),
                    ],
                  ],
                ),
              ),
              const Icon(Icons.chevron_left, size: 18),
            ],
          ),
        ),
      ),
    );
  }
}
