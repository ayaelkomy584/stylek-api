import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api/api_client.dart';
import '../../core/api/api_error.dart';
import '../../core/l10n/categories.dart';
import '../../core/theme/app_theme.dart';
import '../../shared/category_picker.dart';

/// بيانات الحساب: the centre's own record, reached from the row that already
/// sits in حسابي. The social links are the last section of this screen because
/// they belong to the account being edited here, not to a page of their own.
class BusinessAccountPage extends ConsumerStatefulWidget {
  const BusinessAccountPage({super.key});

  @override
  ConsumerState<BusinessAccountPage> createState() => _BusinessAccountPageState();
}

class _BusinessAccountPageState extends ConsumerState<BusinessAccountPage> {
  final _name = TextEditingController();
  final _phone = TextEditingController();
  final _facebook = TextEditingController();
  final _instagram = TextEditingController();
  final _tiktok = TextEditingController();
  final _whatsapp = TextEditingController();

  String? _businessId;
  String? _categoriesError;
  /// The four categories from GET /public/categories, with the offline spelling
  /// as a fallback so the picker is never empty.
  List<Map<String, dynamic>> _categoryRows = const [];
  /// What this centre works in. More than one is normal: hair and makeup are
  /// often the same centre.
  final Set<String> _selectedCategories = {};
  bool _loading = true;
  bool _busy = false;
  String? _whatsappError;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final api = ref.read(apiClientProvider);
      final me = await api.session();
      final roles = (me['roles'] as List<dynamic>? ?? const []);
      final withBusiness = roles.firstWhere(
        (r) => (r as Map<String, dynamic>)['businessId'] != null,
        orElse: () => null,
      ) as Map<String, dynamic>?;
      final id = withBusiness?['businessId'] as String?;
      if (id == null) {
        if (mounted) setState(() => _loading = false);
        return;
      }
      final row = await api.business(id);
      final socials = (row['socials'] as Map<String, dynamic>?) ?? const <String, dynamic>{};
      var categories = <Map<String, dynamic>>[];
      try {
        final raw = await api.categories();
        categories = raw.map((e) => (e as Map).cast<String, dynamic>()).toList();
      } catch (_) {
        categories = [
          for (final entry in kActivityFallback.entries) {'code': entry.key, 'nameAr': entry.value},
        ];
      }
      // The business answers with the categories it holds; an older row that
      // carries only activityType still selects the one it maps to.
      final held = <String>{
        for (final c in (row['categories'] as List<dynamic>?) ?? const [])
          if (c is Map && '${c['code'] ?? ''}'.isNotEmpty) '${c['code']}',
      };
      if (held.isEmpty) {
        final legacy = '${row['activityType'] ?? ''}';
        const legacyToCode = {
          'barber': 'barber',
          'women_salon': 'women_salon',
          'makeup_artist': 'makeup',
          'care_beauty': 'care',
        };
        if (legacyToCode[legacy] != null) held.add(legacyToCode[legacy]!);
      }
      if (!mounted) return;
      setState(() {
        _businessId = id;
        _categoryRows = categories;
        _selectedCategories
          ..clear()
          ..addAll(held);
        _name.text = '${row['nameAr'] ?? ''}';
        _phone.text = '${row['phone'] ?? ''}';
        _facebook.text = '${socials['facebook'] ?? ''}';
        _instagram.text = '${socials['instagram'] ?? ''}';
        _tiktok.text = '${socials['tiktok'] ?? ''}';
        _whatsapp.text = '${socials['whatsapp'] ?? ''}';
        _loading = false;
      });
    } catch (_) {
      if (mounted) setState(() => _loading = false);
    }
  }

  /// واتساب carries a phone number, never a link: anything that is not digits
  /// behind an optional plus is refused before it can be saved.
  bool _whatsappLooksLikeNumber(String value) =>
      value.isEmpty || RegExp(r'^\+?[0-9]+$').hasMatch(value);

  Future<void> _save() async {
    // A centre with no category cannot be found by anyone, and the server would
    // drop the whole set: the request must not leave the phone at all.
    if (_selectedCategories.isEmpty) {
      setState(() => _categoriesError = kCategoriesEmpty);
      return;
    }
    final whatsapp = _whatsapp.text.trim();
    if (!_whatsappLooksLikeNumber(whatsapp)) {
      setState(() => _whatsappError = 'رقم الواتساب أرقام بس، وبالكود الدولي.');
      return;
    }
    final id = _businessId;
    if (id == null) return;
    setState(() {
      _whatsappError = null;
      _categoriesError = null;
      _busy = true;
    });
    try {
      await ref.read(apiClientProvider).updateBusiness(
            id,
            nameAr: _name.text.trim(),
            phone: _phone.text.trim(),
            socials: {
              'facebook': _facebook.text.trim(),
              'instagram': _instagram.text.trim(),
              'tiktok': _tiktok.text.trim(),
              'whatsapp': whatsapp,
            },
            categoryCodes: _selectedCategories.toList(),
          );
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('تم الحفظ.')));
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(arabicError(e))));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Widget _field(
    String label,
    String hint,
    TextEditingController controller, {
    TextInputType? keyboard,
    String? error,
    bool latin = false,
  }) {
    // A link, a handle and a phone number are Latin text, so those fields read
    // left to right from the left edge: what he types is what he sees. Only the
    // centre's name is Arabic, and it keeps the screen's own direction.
    final labelStyle = TextStyle(fontFamily: kFontFamily, fontSize: 12.5, color: kText);
    return Padding(
      padding: const EdgeInsets.only(bottom: s14),
      child: TextField(
        controller: controller,
        keyboardType: keyboard,
        textDirection: latin ? TextDirection.ltr : null,
        textAlign: latin ? TextAlign.left : TextAlign.right,
        decoration: InputDecoration(
          labelText: label,
          hintText: hint,
          errorText: error,
          // The label sits above the box and the hint sits inside it, so an
          // empty field still says what goes in it instead of only naming the
          // platform.
          floatingLabelBehavior: FloatingLabelBehavior.always,
          labelStyle: labelStyle,
          floatingLabelStyle: labelStyle,
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('بيانات الحساب')),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : ListView(
              padding: const EdgeInsets.all(s20),
              children: [
                _field('اسم النشاط', '', _name),
                _field('رقم النشاط', '', _phone, keyboard: TextInputType.phone, latin: true),
                const SizedBox(height: s11),
                CategoryPicker(
                  categories: _categoryRows,
                  selected: _selectedCategories,
                  error: _categoriesError,
                  onChanged: (next) => setState(() {
                    _selectedCategories
                      ..clear()
                      ..addAll(next);
                    if (next.isNotEmpty) _categoriesError = null;
                  }),
                ),
                const SizedBox(height: s18),
                Text('لينكات التواصل', style: Theme.of(context).textTheme.titleMedium),
                const SizedBox(height: s4),
                Text(
                  'اللي تضيفه بيظهر على صفحة المركز، واللي تسيبه فاضي مش بيظهر.',
                  style: Theme.of(context).textTheme.bodySmall,
                ),
                const SizedBox(height: s16),
                _field('فيسبوك', 'اللينك أو اسم الصفحة', _facebook, latin: true),
                _field('إنستجرام', 'اللينك أو اسم الحساب', _instagram, latin: true),
                _field('تيك توك', 'اللينك أو اسم الحساب', _tiktok, latin: true),
                _field(
                  'واتساب',
                  'رقم الواتساب بالكود الدولي',
                  _whatsapp,
                  keyboard: TextInputType.phone,
                  error: _whatsappError,
                  latin: true,
                ),
                const SizedBox(height: s11),
                FilledButton(
                  onPressed: _busy ? null : _save,
                  child: _busy
                      ? const SizedBox(
                          width: 18,
                          height: 18,
                          child: CircularProgressIndicator(strokeWidth: 2),
                        )
                      : const Text('حفظ'),
                ),
              ],
            ),
    );
  }
}
