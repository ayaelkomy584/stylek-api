import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/api/api_client.dart';
import '../../core/l10n/ar.dart';
import '../../core/storage/token_store.dart';
import '../../core/theme/app_theme.dart';
import 'package:image_picker/image_picker.dart';
import '../../core/theme/theme_mode.dart';

class AccountPage extends ConsumerStatefulWidget {
  const AccountPage({super.key});

  @override
  ConsumerState<AccountPage> createState() => _AccountPageState();
}

class _AccountPageState extends ConsumerState<AccountPage> {
  Map<String, dynamic>? _me;

  /// Set only for someone who owns a centre: the row that opens his record is
  /// not drawn for a customer, who has nothing behind it.
  String? _businessId;

  /// Whether there is a session on this device. A signed-in person was being
  /// offered «دخول» on his own account screen, which reads as the app having
  /// forgotten him.
  bool _signedIn = false;

  @override
  void initState() {
    super.initState();
    // This tab is built once and kept, so a session that arrives after it was
    // built has to wake it: signing in from the first-open sheet used to leave
    // «زائر» and «دخول» on the screen of a person who had just signed in.
    TokenStore.revision.addListener(_load);
    _load();
  }

  @override
  void dispose() {
    TokenStore.revision.removeListener(_load);
    super.dispose();
  }

  Future<void> _signOut() async {
    final sure = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: const Text('تسجيل الخروج'),
        content: const Text('هتخرج من حسابك. تقدر تدخل تاني في أي وقت بنفس الرقم.'),
        actions: [
          TextButton(onPressed: () => Navigator.of(dialogContext).pop(false), child: const Text('إلغاء')),
          FilledButton(onPressed: () => Navigator.of(dialogContext).pop(true), child: const Text('تمام')),
        ],
      ),
    );
    if (sure != true) return;
    await TokenStore().clear();
    if (!mounted) return;
    setState(() {
      _me = null;
      _businessId = null;
      _signedIn = false;
    });
    if (mounted) context.go('/');
  }

  Future<void> _load() async {
    final token = await TokenStore().readAccessToken();
    if (mounted) setState(() => _signedIn = token != null);
    try {
      final me = await ref.read(apiClientProvider).me();
      final roles = (me['roles'] as List<dynamic>? ?? const []);
      final owned = roles.firstWhere(
        (r) => (r as Map<String, dynamic>)['businessId'] != null,
        orElse: () => null,
      ) as Map<String, dynamic>?;
      if (mounted) {
        setState(() {
          _me = me;
          _businessId = owned?['businessId'] as String?;
        });
      }
    } catch (_) {
      // Not signed in yet: the screen still renders, with a neutral placeholder.
    }
  }

  Future<void> _pickTheme(BuildContext context, WidgetRef ref) async {
    final current = ref.read(themeModeProvider);
    final picked = await showDialog<ThemeMode>(
      context: context,
      builder: (_) => AlertDialog(
        title: const Text('العرض'),
        contentPadding: const EdgeInsets.symmetric(vertical: 12),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            for (final entry in const [
              (ThemeMode.light, 'فاتح'),
              (ThemeMode.dark, 'غامق'),
              (ThemeMode.system, 'زي إعدادات الموبايل'),
            ])
              ListTile(
                title: Text(entry.$2),
                trailing: current == entry.$1 ? const Icon(Icons.check) : null,
                onTap: () => Navigator.of(context).pop(entry.$1),
              ),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.of(context).pop(), child: const Text('إلغاء')),
        ],
      ),
    );
    if (picked != null) await ref.read(themeModeProvider.notifier).set(picked);
  }

  /// Leaving for good. Two steps before anything is called: what is lost, then
  /// why, and the why can be skipped. An owner is never offered this at all.
  Future<void> _deleteAccount() async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        content: const Text('ده هيمسح حسابك وكل حجوزاتك، ومش هينفع ترجعهم تاني.'),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(true),
            child: const Text('امسح حسابي'),
          ),
          FilledButton(
            onPressed: () => Navigator.of(dialogContext).pop(false),
            child: const Text('رجوع'),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;

    final reason = await showModalBottomSheet<({String code, String note})?>(
      context: context,
      isScrollControlled: true,
      backgroundColor: kPage,
      builder: (_) => const _DeleteReasonSheet(),
    );
    // A sheet dismissed by the back gesture is not a decision to stop: the
    // person already confirmed the deletion, so the reason is simply skipped.
    if (!mounted) return;

    final phone = '${(_me?['user'] as Map<String, dynamic>?)?['phone'] ?? ''}';
    try {
      await ref.read(apiClientProvider).deleteAccount(phone);
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('مقدرناش نمسح الحساب دلوقتي. جرب تاني.')),
        );
      }
      return;
    }
    // The account is gone; the session on this phone goes with it.
    if (mounted) {
      await _signOut();
      if (mounted) context.go('/');
    }
    // The reason is collected here and not sent: the API does not take one yet,
    // and inventing the field on this side is how the two halves drift apart.
    reason;
  }

  /// Add or replace the profile photo. The server takes a raw image body of at
  /// most 2 MB and keeps a 512x512 WebP, so the picker is asked for a small one
  /// and an oversized file is refused here rather than on the wire.
  Future<void> _pickAvatar() async {
    final picked = await ImagePicker().pickImage(source: ImageSource.gallery, maxWidth: 1024, maxHeight: 1024);
    if (picked == null) return;
    final bytes = await picked.readAsBytes();
    if (bytes.length > 2 * 1024 * 1024) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('الصورة أكبر من 2 ميجا. اختار صورة أصغر.')),
        );
      }
      return;
    }
    final mime = picked.mimeType ?? (picked.name.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg');
    try {
      await ref.read(apiClientProvider).uploadAvatar(bytes, mime);
      await _load();
    } catch (_) {
      // A photo that does not upload leaves the old circle exactly as it was.
    }
  }

  /// Taking a photo back has to be possible, and it is only a photo: adding one
  /// again restores it, so this asks nothing.
  Future<void> _removeAvatar() async {
    try {
      await ref.read(apiClientProvider).removeAvatar();
      await _load();
    } catch (_) {
      // Nothing changes on screen if the call fails.
    }
  }

  @override
  Widget build(BuildContext context) {
    final mode = ref.watch(themeModeProvider);
    final user = _me?['user'] as Map<String, dynamic>?;
    final avatarUrl = user?['avatarUrl'] as String?;
    final name = (user?['fullName'] as String?) ?? 'زائر';
    final initials = name.replaceAll('[بيانات تجريبية]', '').trim();
    return Scaffold(
      // A tab, not a pushed page: no back arrow.
      appBar: AppBar(title: const Text(Ar.account), automaticallyImplyLeading: false),
      body: ListView(
        children: [
          const SizedBox(height: 16),
          // The circle is the photo when there is one and the first letter when
          // there is not, so nothing breaks for anyone who never adds one. Tap
          // adds or replaces; the small close badge takes it back.
          Center(
            child: SizedBox(
              width: 96,
              height: 96,
              child: Stack(
                clipBehavior: Clip.none,
                children: [
                  GestureDetector(
                    onTap: _pickAvatar,
                    child: avatarUrl == null
                        ? CircleAvatar(
                            radius: 44,
                            backgroundColor: kTile,
                            child: Text(
                              initials.isEmpty ? '؟' : initials.substring(0, 1),
                              style: TextStyle(fontSize: 30, color: kText),
                            ),
                          )
                        : CircleAvatar(
                            radius: 44,
                            backgroundImage: NetworkImage(absoluteMediaUrl(avatarUrl)),
                          ),
                  ),
                  if (avatarUrl != null)
                    Positioned(
                      top: -2,
                      left: -2,
                      child: Material(
                        color: kCard,
                        shape: const CircleBorder(),
                        child: InkWell(
                          customBorder: const CircleBorder(),
                          onTap: _removeAvatar,
                          child: Padding(
                            padding: const EdgeInsets.all(4),
                            child: Icon(Icons.close, size: 16, color: kMuted),
                          ),
                        ),
                      ),
                    ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 8),
          Center(child: Text(name, style: Theme.of(context).textTheme.titleMedium)),
          const SizedBox(height: 16),
          // بيانات الحساب opens the centre's record for its owner, and for a
          // customer it shows the account he signed in with instead of claiming
          // his data is not there yet.
          if (_businessId != null)
            ListTile(
              leading: const Icon(Icons.person),
              title: const Text('بيانات الحساب'),
              trailing: const Icon(Icons.chevron_left),
              onTap: () => context.push('/account/business'),
            )
          else if (_me != null)
            ListTile(
              leading: const Icon(Icons.person),
              title: const Text('بيانات الحساب'),
              subtitle: Text(
                (user?['email'] as String?) ?? (user?['phone'] as String?) ?? '',
              ),
            )
          else
            const ListTile(
              leading: Icon(Icons.person),
              title: Text('بيانات الحساب'),
              subtitle: Text('تظهر بعد تسجيل الدخول'),
            ),
          // The dashboard belongs to a centre's owner: a customer pressing it
          // would land on an empty screen with nothing of his on it.
          if (_businessId != null)
            ListTile(
              leading: const Icon(Icons.storefront),
              title: const Text(Ar.businessDashboard),
              trailing: const Icon(Icons.chevron_left),
              onTap: () => context.push('/business'),
            ),
          // A customer has no subscription: a packages row on his screen is a
          // feature that looks broken rather than one he cannot use.
          if (_businessId != null)
            ListTile(
              leading: const Icon(Icons.workspace_premium_outlined),
              title: const Text('الباقات'),
              trailing: const Icon(Icons.chevron_left),
              onTap: () => context.push('/plans'),
            ),
          ListTile(
            leading: const Icon(Icons.phone_iphone),
            title: const Text('تغيير رقم الهاتف'),
            trailing: const Icon(Icons.chevron_left),
            onTap: () => context.push('/account/phone'),
          ),
          ListTile(
            leading: const Icon(Icons.brightness_6_outlined),
            title: const Text('العرض'),
            subtitle: Text(switch (mode) {
              ThemeMode.light => 'فاتح',
              ThemeMode.dark => 'غامق',
              ThemeMode.system => 'حسب إعدادات الموبايل',
            }),
            trailing: const Icon(Icons.chevron_left),
            onTap: () => _pickTheme(context, ref),
          ),
          if (!_signedIn)
            ListTile(
              leading: const Icon(Icons.login),
              title: const Text(Ar.login),
              onTap: () => context.push('/login'),
            ),
          ListTile(
            leading: const Icon(Icons.person_add_alt),
            title: const Text('حساب جديد'),
            onTap: () => context.push('/signup'),
          ),
          // The way out belongs at the end, behind a rule of its own. Signing
          // out is the one thing on this screen nobody means to tap, and it
          // used to sit directly under the profile row.
          if (_signedIn) ...[
            const Divider(height: 32),
            // An owner cannot delete while the centre is his. The rule is shown
            // before the button, never as an error after he has decided to go.
            if (_businessId != null)
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 0, 16, 12),
                child: Text(
                  'مش هينفع تلغي حسابك وانت لسه صاحب مركز. لازم تقفل المركز الأول أو تنقله لحساب تاني.',
                  style: TextStyle(fontSize: 12.5, height: 1.5, color: kMuted),
                ),
              )
            else
              ListTile(
                leading: const Icon(Icons.person_remove_outlined),
                title: const Text('إلغاء الحساب'),
                onTap: _deleteAccount,
              ),
            ListTile(
              leading: const Icon(Icons.logout),
              title: const Text('تسجيل الخروج'),
              onTap: _signOut,
            ),
          ],
        ],
      ),
    );
  }
}

/// Why the account is going. Optional by design: forcing an answer turns a
/// person who wants out into a person filling a form.
class _DeleteReasonSheet extends StatefulWidget {
  const _DeleteReasonSheet();

  @override
  State<_DeleteReasonSheet> createState() => _DeleteReasonSheetState();
}

class _DeleteReasonSheetState extends State<_DeleteReasonSheet> {
  static const _reasons = [
    ('not_needed', 'مش محتاج الخدمة'),
    ('no_centre_nearby', 'مفيش مركز قريب مني'),
    ('cannot_book', 'مش عارف أحجز'),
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
          if (_code == 'other')
            TextField(
              controller: _note,
              maxLines: 2,
              decoration: const InputDecoration(hintText: 'اكتب السبب'),
            ),
          const SizedBox(height: 10),
          FilledButton(
            onPressed: () => Navigator.of(context).pop((code: _code ?? '', note: _note.text.trim())),
            style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(48)),
            child: const Text('تخطي'),
          ),
        ],
      ),
    );
  }
}
