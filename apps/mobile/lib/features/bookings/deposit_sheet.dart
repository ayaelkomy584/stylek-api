import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../core/api/api_client.dart';
import '../../core/l10n/bidi.dart';
import '../../core/api/api_error.dart';
import '../../core/theme/app_theme.dart';

/// Deposit instructions. The app only shows the branch's own receiving details
/// and the notice: it never takes, holds or verifies money.
class DepositSheet extends ConsumerStatefulWidget {
  const DepositSheet({super.key, required this.bookingId});

  final String bookingId;

  static Future<void> show(BuildContext context, String bookingId) => showModalBottomSheet<void>(
        context: context,
        isScrollControlled: true,
        isDismissible: true,
        enableDrag: true,
        // The sheet holds the channels, two buttons, the claim button and the
        // notice. On a short screen that is taller than the display, so it keeps a
        // visible edge instead of running into the bottom of the screen.
        constraints: BoxConstraints(maxHeight: MediaQuery.sizeOf(context).height * 0.9),
        builder: (_) => DepositSheet(bookingId: bookingId),
      );

  @override
  ConsumerState<DepositSheet> createState() => _DepositSheetState();
}

class _DepositSheetState extends ConsumerState<DepositSheet> {
  Map<String, dynamic>? _info;
  String? _error;
  bool _busy = false;
  bool _claimed = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final info = await ref.read(apiClientProvider).depositInfo(widget.bookingId);
      if (mounted) {
        setState(() {
          _info = info;
          // The server already knows the claim survived: a reopening sheet must
          // not ask the customer to claim again.
          _claimed = _claimed || '${info['depositStatus']}' == 'transfer_claimed' || '${info['depositStatus']}' == 'received';
        });
      }
    } catch (e) {
      if (mounted) setState(() => _error = arabicError(e));
    }
  }

  Future<void> _claim() async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await ref.read(apiClientProvider).claimDeposit(widget.bookingId);
      if (mounted) setState(() => _claimed = true);
      await _load();
    } catch (e) {
      if (mounted) setState(() => _error = arabicError(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _open(String? url) async {
    if (url == null) return;
    final uri = Uri.tryParse(url);
    if (uri == null) return;
    try {
      await launchUrl(uri, mode: LaunchMode.externalApplication);
    } catch (_) {
      if (mounted) setState(() => _error = 'مش قادرين نفتح الرابط ده على الموبايل.');
    }
  }

  @override
  Widget build(BuildContext context) {
    final info = _info;
    final channels = (info?['channels'] as List<dynamic>?) ?? const [];
    return SafeArea(
      child: Padding(
        padding: EdgeInsets.only(bottom: MediaQuery.of(context).viewInsets.bottom),
        child: SingleChildScrollView(
          child: Padding(
            padding: const EdgeInsets.all(18),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              mainAxisSize: MainAxisSize.min,
              children: [
                Row(
                  children: [
                    Expanded(child: Text('العربون', style: Theme.of(context).textTheme.titleLarge)),
                    // An explicit way out: the sheet must never be a trap whose
                    // only exit is "I sent the deposit".
                    IconButton(
                      tooltip: 'إغلاق',
                      icon: const Icon(Icons.close),
                      onPressed: () => Navigator.of(context).maybePop(),
                    ),
                  ],
                ),
                if (info?['branchName'] != null)
                  Padding(
                    padding: const EdgeInsets.only(top: 2),
                    child: Text('${info!['branchName']}', style: TextStyle(color: kMuted)),
                  ),
                const SizedBox(height: 8),
                if (info == null && _error == null) const LinearProgressIndicator(),
                if (info != null) ...[
                  Text('المطلوب: ${info['amount']} جنيه', style: TextStyle(fontSize: 18, color: kText)),
                  Text('رقم الحجز: ${ltr('${info['reference']}')}'),
                  const SizedBox(height: 12),
                  ...channels.map((c) {
                    final ch = c as Map<String, dynamic>;
                    return ListTile(
                      contentPadding: EdgeInsets.zero,
                      title: Text('${ch['label']}'),
                      subtitle: Text('${ch['accountValue']}${ch['holderName'] != null ? ' • ${ch['holderName']}' : ''}'),
                    );
                  }),
                  const SizedBox(height: 8),
                  OutlinedButton.icon(
                    onPressed: () => _open(info['whatsappUrl'] as String?),
                    icon: const Icon(Icons.chat_bubble_outline),
                    label: const Text('كلم المركز على واتساب'),
                  ),
                  const SizedBox(height: 6),
                  OutlinedButton.icon(
                    onPressed: () => _open(info['callUrl'] as String?),
                    icon: const Icon(Icons.call_outlined),
                    label: const Text('اتصل بالمركز'),
                  ),
                  const SizedBox(height: 12),
                  if (_claimed)
                    Container(
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(
                        color: const Color(0xFF1F2A1D),
                        borderRadius: BorderRadius.circular(12),
                        border: Border.all(color: kSuccess),
                      ),
                      child: Row(
                        children: [
                          Icon(Icons.check_circle_outline, size: 20, color: kSuccessLight),
                          const SizedBox(width: 8),
                          const Expanded(
                            child: Text(
                              'العربون اتسجل، والمركز هيراجع ويأكد الحجز.',
                              style: TextStyle(fontSize: 13),
                            ),
                          ),
                        ],
                      ),
                    )
                  else
                    FilledButton(
                      onPressed: _busy ? null : _claim,
                      child: const Text('أرسلت العربون'),
                    ),
                  const SizedBox(height: 10),
                  Text(
                    '${info['notice']}',
                    style: Theme.of(context).textTheme.bodySmall,
                  ),
                  const SizedBox(height: 16),
                ],
                if (_error != null) Padding(
                  padding: const EdgeInsets.only(top: 12),
                  child: Text(_error!, style: TextStyle(color: kError)),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
