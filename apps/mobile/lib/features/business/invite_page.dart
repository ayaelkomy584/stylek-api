import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:share_plus/share_plus.dart';

import '../../core/api/api_client.dart';
import '../../core/l10n/bidi.dart';
import '../../core/theme/app_theme.dart';

/// The centre's own invite code, and how many of the customers it brought have
/// actually booked.
///
/// Nothing here exists when the programme is switched off at the server: the
/// row that opens this screen is not built either, so there is no disabled
/// screen and no coming-soon line.
class InvitePage extends ConsumerStatefulWidget {
  const InvitePage({super.key});

  @override
  ConsumerState<InvitePage> createState() => _InvitePageState();
}

class _InvitePageState extends ConsumerState<InvitePage> {
  Map<String, dynamic>? _data;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final data = await ref.read(apiClientProvider).centreInvite();
      if (mounted) setState(() => _data = data);
    } catch (_) {
      if (mounted) setState(() => _error = 'مقدرناش نجيب الكود دلوقتي. جرب تاني.');
    }
  }

  Future<void> _share(String code) async {
    await Share.share('نزّل تطبيق ستايلك واكتب الكود $code لما تسجل.');
  }

  @override
  Widget build(BuildContext context) {
    final data = _data;
    final code = '${data?['code'] ?? ''}';
    final counted = data?['counted'];
    final threshold = data?['threshold'];
    return Scaffold(
      // The arrow is explicit so this screen can never be a place with no way
      // out, which is the complaint he made this morning about another screen.
      // It sits where every other pushed screen in the app puts it.
      appBar: AppBar(title: const Text('كود الدعوة'), leading: const BackButton()),
      body: data == null
          ? Center(
              child: _error == null
                  ? const CircularProgressIndicator()
                  : Text(_error!, style: TextStyle(color: kMuted)),
            )
          : ListView(
              padding: const EdgeInsets.fromLTRB(20, 24, 20, 28),
              children: [
                // Big enough to read across a counter and to say out loud.
                Container(
                  padding: const EdgeInsets.symmetric(vertical: 26, horizontal: 16),
                  decoration: BoxDecoration(
                    color: kTile,
                    borderRadius: BorderRadius.circular(18),
                    border: Border.all(color: kGold),
                  ),
                  child: Column(
                    children: [
                      Text(
                        ltr(code),
                        textAlign: TextAlign.center,
                        style: TextStyle(
                          fontSize: 40,
                          fontWeight: FontWeight.w800,
                          letterSpacing: 6,
                          color: kGold,
                        ),
                      ),
                      const SizedBox(height: 10),
                      Text(
                        'جيب 30 عميل يحجزوا من التطبيق وخد شهر مجاني.',
                        textAlign: TextAlign.center,
                        style: TextStyle(fontSize: 13, height: 1.5, color: kText),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 18),
                Container(
                  padding: const EdgeInsets.fromLTRB(16, 14, 16, 14),
                  decoration: BoxDecoration(
                    color: kCard,
                    borderRadius: BorderRadius.circular(14),
                    border: Border.all(color: kLine),
                  ),
                  child: Row(
                    children: [
                      Icon(Icons.people_alt_outlined, size: 18, color: kGold),
                      const SizedBox(width: 10),
                      // Three runs laid out by the ambient direction, so the
                      // count sits on the right where an Arabic reader starts
                      // and the threshold on the left: «١٢ من ٣٠». One string
                      // let the bidi algorithm put the numbers the other way
                      // round, which reads as «٣٠ من ١٢».
                      Expanded(
                        child: Row(
                          children: [
                            Text('${counted ?? 0}',
                                style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700, color: kText)),
                            Text(' من ',
                                style: TextStyle(fontSize: 15, color: kMuted)),
                            Text('${threshold ?? 30}',
                                style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700, color: kText)),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 18),
                FilledButton.icon(
                  onPressed: code.isEmpty ? null : () => _share(code),
                  icon: const Icon(Icons.share_outlined, size: 18),
                  label: const Text('ابعت الكود'),
                  style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(50)),
                ),
                const SizedBox(height: 14),
                // The question an owner asks before he trusts the number, and
                // the answer to it, in one quiet line.
                Text(
                  'الكود بيتحسب لما العميل يحجز فعلاً، مش لما يسجل بس.',
                  textAlign: TextAlign.center,
                  style: TextStyle(fontSize: 12, height: 1.5, color: kMuted),
                ),
              ],
            ),
    );
  }
}
