import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api/api_client.dart';
import '../../core/l10n/ar.dart';

const _labels = {
  'pending': 'بانتظار الموافقة',
  'confirmed': 'مؤكد',
  'approaching': 'دورك قريب',
  'in_service': 'جاري الخدمة',
  'completed': 'انتهى',
  'cancelled': 'ملغي',
  'rejected': 'مرفوض',
  'no_show': 'لم تحضر',
  'expired': 'انتهت المهلة',
};

class BookingsPage extends ConsumerStatefulWidget {
  const BookingsPage({super.key});

  @override
  ConsumerState<BookingsPage> createState() => _BookingsPageState();
}

class _BookingsPageState extends ConsumerState<BookingsPage> {
  List<dynamic> _rows = const [];
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final rows = await ref.read(apiClientProvider).myBookings();
      if (mounted) setState(() => _rows = rows);
    } catch (e) {
      if (mounted) setState(() => _error = '$e');
    }
  }

  Future<void> _cancel(String id) async {
    try {
      await ref.read(apiClientProvider).cancelBooking(id, reason: 'إلغاء من التطبيق');
      await _load();
    } catch (e) {
      setState(() => _error = '$e');
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text(Ar.bookings)),
      body: RefreshIndicator(
        onRefresh: _load,
        child: _error != null
            ? ListView(children: [Padding(padding: const EdgeInsets.all(16), child: Text(_error!))])
            : _rows.isEmpty
                ? ListView(children: const [Padding(padding: EdgeInsets.all(24), child: Text(Ar.noBookings))])
                : ListView.separated(
                    itemCount: _rows.length,
                    separatorBuilder: (_, __) => const Divider(height: 1),
                    itemBuilder: (context, index) {
                      final row = _rows[index] as Map<String, dynamic>;
                      final service = row['service'] as Map<String, dynamic>?;
                      final branch = row['branch'] as Map<String, dynamic>?;
                      final queue = row['queueEntry'] as Map<String, dynamic>?;
                      final status = '${row['status']}';
                      final canCancel = status == 'pending' || status == 'confirmed';
                      return ListTile(
                        title: Text('${service?['nameAr'] ?? ''}'),
                        subtitle: Text([
                          '${branch?['nameAr'] ?? ''}',
                          _labels[status] ?? status,
                          if (queue != null) 'رقم الدور: ${queue['ticketNumber']}',
                          if (row['scheduledAt'] != null) (row['scheduledAt'] as String).substring(0, 16).replaceAll('T', ' '),
                        ].join(' • ')),
                        trailing: canCancel
                            ? TextButton(onPressed: () => _cancel('${row['id']}'), child: const Text('إلغاء'))
                            : null,
                      );
                    },
                  ),
      ),
    );
  }
}
