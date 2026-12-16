import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:share_plus/share_plus.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../core/api/api_client.dart';
import '../../core/api/api_error.dart';
import '../../core/public_links.dart';
import '../../core/theme/app_theme.dart';

/// The branch's own QR, for the counter.
///
/// A customer standing in the shop scans it, and the page it opens lets them
/// book or take a queue ticket. The code is printed once and stuck on a
/// counter, so the link behind it is the API's to define: this screen only
/// shows what the branch payload carries and never builds a host itself.
/// The three lines on this screen, from the product owner, verbatim.
const _shareLabel = 'شارك';
const _saveLabel = 'احفظ أو اطبع';
const _caption = 'حط الكود ده على الكاشير. الزبون يصوّره، ياخد رقم دور أو يحجز ميعاد.';

class BranchQrPage extends ConsumerStatefulWidget {
  const BranchQrPage({super.key, required this.branchId, this.branchName = ''});

  final String branchId;
  final String branchName;

  @override
  ConsumerState<BranchQrPage> createState() => _BranchQrPageState();
}

class _BranchQrPageState extends ConsumerState<BranchQrPage> {
  String _name = '';
  String? _qrImage;
  String? _pageUrl;
  String? _error;
  bool _loading = true;
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    _name = widget.branchName;
    _load();
  }

  Future<void> _load() async {
    try {
      final api = ref.read(apiClientProvider);
      final branch = await api.branch(widget.branchId);
      final name = '${branch['nameAr'] ?? ''}'.replaceAll('[بيانات تجريبية]', '').trim();
      if (mounted) {
        setState(() {
          if (name.isNotEmpty) _name = name;
          _qrImage = BranchPublicLink.image(branch);
          _pageUrl = BranchPublicLink.page(branch);
          _error = null;
        });
      }
    } catch (e) {
      if (mounted) setState(() => _error = arabicError(e));
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  /// The image itself goes to the share sheet, so it can be sent to whoever
  /// prints the counter sheet without saving it by hand first.
  Future<void> _share() async {
    final url = _qrImage;
    if (url == null) return;
    setState(() => _busy = true);
    try {
      final bytes = await ref.read(apiClientProvider).rawBytes(BranchPublicLink.forPrint(url));
      await SharePlus.instance.share(ShareParams(
        files: [XFile.fromData(bytes, mimeType: 'image/png', name: 'stylek-qr.png')],
        text: _pageUrl,
      ));
    } catch (e) {
      if (mounted) setState(() => _error = arabicError(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  /// Save or print: the image opens in the browser, which is where a phone
  /// already knows how to put a picture in the gallery or on paper.
  Future<void> _openImage() async {
    final url = _qrImage;
    if (url == null) return;
    final ok = await launchUrl(
      Uri.parse(BranchPublicLink.forPrint(url)),
      mode: LaunchMode.externalApplication,
    );
    if (!ok && mounted) {
      setState(() => _error = 'الحاجة دي مش موجودة دلوقتي.');
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: Text(_name.isEmpty ? 'ستايلك' : _name)),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : ListView(
              padding: const EdgeInsets.all(16),
              children: [
                if (_error != null)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 8),
                    child: Text(_error!, style: TextStyle(color: kError)),
                  ),
                Card(
                  child: Padding(
                    padding: const EdgeInsets.fromLTRB(16, 16, 16, 12),
                    child: Column(
                      children: [
                        Text(
                          _caption,
                          textAlign: TextAlign.center,
                          style: TextStyle(fontSize: 13, height: 1.6, color: kMuted),
                        ),
                        const SizedBox(height: 12),
                        if (_qrImage == null)
                          SizedBox(
                              height: 180,
                              child: Center(child: Icon(Icons.qr_code_2, size: 72, color: kMuted)))
                        else
                          Image.network(
                            _qrImage!,
                            width: 220,
                            height: 220,
                            fit: BoxFit.contain,
                            errorBuilder: (_, __, ___) => SizedBox(
                              height: 180,
                              child: Center(child: Icon(Icons.qr_code_2, size: 72, color: kMuted)),
                            ),
                          ),
                        const SizedBox(height: 10),
                        // The name under the code, so a printed sheet is never
                        // ambiguous in a centre that has more than one branch.
                        Text(
                          _name,
                          textAlign: TextAlign.center,
                          style: TextStyle(fontSize: 15, fontWeight: FontWeight.w600, color: kText),
                        ),
                      ],
                    ),
                  ),
                ),
                if (_qrImage != null)
                  Row(
                    children: [
                      Expanded(
                        child: OutlinedButton.icon(
                          onPressed: _busy ? null : _openImage,
                          style: OutlinedButton.styleFrom(minimumSize: const Size.fromHeight(46)),
                          icon: const Icon(Icons.download_outlined, size: 18),
                          label: const Text(_saveLabel),
                        ),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: FilledButton.icon(
                          onPressed: _busy ? null : _share,
                          style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(46)),
                          icon: const Icon(Icons.ios_share, size: 18),
                          label: const Text(_shareLabel),
                        ),
                      ),
                    ],
                  ),
              ],
            ),
    );
  }
}
