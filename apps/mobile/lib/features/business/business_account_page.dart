import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_svg/flutter_svg.dart';
import 'package:image_picker/image_picker.dart';

import '../../core/api/api_client.dart';
import '../../shared/unsaved_guard.dart';
import '../../core/api/api_error.dart';
import '../../core/l10n/categories.dart';
import '../../core/theme/app_theme.dart';
import '../../shared/category_art.dart';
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

  /// What the fields held when the screen loaded. The unsaved-work guard asks
  /// whether they still match, not whether they are non-empty: everything here
  /// starts filled.
  Map<String, String> _initial = const {};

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
  /// The centre's own logo, and the one bit of state that only lives here.
  String? _avatarUrl;
  bool _avatarBusy = false;
  String? _avatarError;
  /// The shop photos, as the server returns them: the grid draws them in that
  /// order and the last one is the newest.
  List<Map<String, dynamic>> _photos = const [];
  bool _photosLoading = true;
  bool _photoBusy = false;
  String? _photoError;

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
      var photos = <Map<String, dynamic>>[];
      try {
        photos = await api.businessPhotos(id);
      } catch (_) {
        // A centre with no photos and a read that failed look the same on this
        // screen: either way there is nothing to draw, and the add button stays.
        photos = [];
      }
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
        _avatarUrl = (row['avatarUrl'] as String?) ?? _avatarUrl;
        _photos = photos;
        _photosLoading = false;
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
        _initial = {
          'name': _name.text,
          'phone': _phone.text,
          'facebook': _facebook.text,
          'instagram': _instagram.text,
          'tiktok': _tiktok.text,
          'whatsapp': _whatsapp.text,
        };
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
      setState(() => _whatsappError = 'اكتب رقم الواتساب أرقام بس، وبالكود الدولي.');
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
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('اتحفظ.')));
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

  /// The logo as it stands: the picture when there is one, the same drawing the
  /// cards use when there is not, so the row never looks empty.
  Widget _avatarPreview() {
    final url = _avatarUrl;
    return Container(
      width: 76,
      height: 76,
      decoration: BoxDecoration(
        color: kTile,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: kGoldLine),
      ),
      clipBehavior: Clip.antiAlias,
      child: url == null
          ? SvgPicture.asset(
              CategoryArt.category(_selectedCategories.isEmpty
                  ? null
                  : _selectedCategories.first),
              fit: BoxFit.cover,
            )
          : Image.network(absoluteMediaUrl(url), fit: BoxFit.cover),
    );
  }

  Future<void> _pickLogo() async {
    final picked = await ImagePicker().pickImage(
      source: ImageSource.gallery,
      maxWidth: 1600,
      maxHeight: 1600,
      imageQuality: 85,
    );
    if (picked == null) return;
    final id = _businessId;
    if (id == null) return;
    setState(() {
      _avatarBusy = true;
      _avatarError = null;
    });
    try {
      final bytes = await picked.readAsBytes();
      final row = await ref
          .read(apiClientProvider)
          .uploadBusinessAvatar(id, bytes, picked.mimeType ?? 'image/jpeg');
      if (mounted) setState(() => _avatarUrl = (row['avatarUrl'] as String?) ?? _avatarUrl);
    } catch (e) {
      if (mounted) setState(() => _avatarError = arabicError(e));
    } finally {
      if (mounted) setState(() => _avatarBusy = false);
    }
  }

  Future<void> _removeLogo() async {
    final id = _businessId;
    if (id == null) return;
    setState(() {
      _avatarBusy = true;
      _avatarError = null;
    });
    try {
      await ref.read(apiClientProvider).deleteBusinessAvatar(id);
      if (mounted) setState(() => _avatarUrl = null);
    } catch (e) {
      if (mounted) setState(() => _avatarError = arabicError(e));
    } finally {
      if (mounted) setState(() => _avatarBusy = false);
    }
  }

  /// A shop photo can come from the camera as well as the gallery, so the
  /// source is asked for rather than assumed.
  Future<ImageSource?> _askSource() {
    return showModalBottomSheet<ImageSource>(
      context: context,
      builder: (sheet) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            ListTile(
              leading: const Icon(Icons.photo_camera_outlined),
              title: const Text('الكاميرا'),
              onTap: () => Navigator.of(sheet).pop(ImageSource.camera),
            ),
            ListTile(
              leading: const Icon(Icons.photo_library_outlined),
              title: const Text('من المعرض'),
              onTap: () => Navigator.of(sheet).pop(ImageSource.gallery),
            ),
          ],
        ),
      ),
    );
  }

  Future<void> _addPhoto() async {
    final id = _businessId;
    if (id == null) return;
    final source = await _askSource();
    if (source == null) return;
    final picked = await ImagePicker().pickImage(
      source: source,
      maxWidth: 2000,
      maxHeight: 2000,
      imageQuality: 88,
    );
    if (picked == null) return;
    setState(() {
      _photoBusy = true;
      _photoError = null;
    });
    try {
      final bytes = await picked.readAsBytes();
      final row = await ref
          .read(apiClientProvider)
          .uploadBusinessPhoto(id, bytes, picked.mimeType ?? 'image/jpeg');
      if (!mounted) return;
      setState(() {
        _photos = [..._photos, row];
        _photoError = null;
      });
    } catch (e) {
      if (mounted) setState(() => _photoError = photoError(e));
    } finally {
      if (mounted) setState(() => _photoBusy = false);
    }
  }

  Future<void> _removePhoto(Map<String, dynamic> photo) async {
    final id = _businessId;
    final photoId = '${photo['id'] ?? ''}';
    if (id == null || photoId.isEmpty) return;
    setState(() {
      _photoBusy = true;
      _photoError = null;
    });
    try {
      final remaining = await ref.read(apiClientProvider).deleteBusinessPhoto(id, photoId);
      if (mounted) setState(() => _photos = remaining);
    } catch (e) {
      if (mounted) setState(() => _photoError = photoError(e));
    } finally {
      if (mounted) setState(() => _photoBusy = false);
    }
  }

  /// One cell of the grid. The frame arrives after the bytes, so the cell holds
  /// its colour until then instead of flashing the page background.
  Widget _photoTile(Map<String, dynamic> photo) {
    final url = '${photo['url'] ?? ''}';
    return Stack(
      fit: StackFit.expand,
      children: [
        ClipRRect(
          borderRadius: BorderRadius.circular(12),
          child: url.isEmpty
              ? Container(color: kTile)
              : Image.network(
                  absoluteMediaUrl(url),
                  fit: BoxFit.cover,
                  frameBuilder: (context, child, frame, wasSync) =>
                      frame == null && !wasSync ? Container(color: kTile) : child,
                  errorBuilder: (context, _, __) => Container(color: kTile),
                ),
        ),
        Positioned(
          top: 4,
          left: 4,
          child: Material(
            color: Colors.black54,
            shape: const CircleBorder(),
            child: InkWell(
              customBorder: const CircleBorder(),
              onTap: _photoBusy ? null : () => _removePhoto(photo),
              child: const Padding(
                padding: EdgeInsets.all(4),
                child: Icon(
                  Icons.close,
                  size: 16,
                  color: Colors.white,
                  semanticLabel: 'امسح الصورة',
                ),
              ),
            ),
          ),
        ),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    return UnsavedGuard(
      // The fields start filled with what is saved, so the question is only
      // asked when the text has moved away from what was loaded.
      hasChanges: () =>
          _name.text != _initial['name'] ||
          _phone.text != _initial['phone'] ||
          _facebook.text != _initial['facebook'] ||
          _instagram.text != _initial['instagram'] ||
          _tiktok.text != _initial['tiktok'] ||
          _whatsapp.text != _initial['whatsapp'],
      child: Scaffold(
      appBar: AppBar(title: const Text('بيانات المركز')),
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
                Text('لوجو المركز', style: Theme.of(context).textTheme.titleMedium),
                const SizedBox(height: s4),
                Text(
                  'اللوجو بيظهر مكان الرسمة على كارت المركز في الرئيسية.',
                  style: Theme.of(context).textTheme.bodySmall,
                ),
                const SizedBox(height: s12),
                Row(
                  children: [
                    _avatarPreview(),
                    const SizedBox(width: s14),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          OutlinedButton(
                            onPressed: _avatarBusy ? null : _pickLogo,
                            child: const Text('اختار اللوجو'),
                          ),
                          if (_avatarUrl != null) ...[
                            const SizedBox(height: s8),
                            TextButton(
                              onPressed: _avatarBusy ? null : _removeLogo,
                              child: const Text('امسح اللوجو'),
                            ),
                          ],
                        ],
                      ),
                    ),
                  ],
                ),
                if (_avatarBusy) ...[
                  const SizedBox(height: s9),
                  const LinearProgressIndicator(minHeight: 3),
                  const SizedBox(height: s8),
                  Text('بنرفع الصورة…', style: Theme.of(context).textTheme.bodySmall),
                ],
                if (_avatarError != null) ...[
                  const SizedBox(height: s8),
                  Text(_avatarError!, style: TextStyle(color: kError, fontSize: 12.5)),
                ],
                const SizedBox(height: s18),
                Text('صور المركز', style: Theme.of(context).textTheme.titleMedium),
                const SizedBox(height: s4),
                Text(
                  'تقدر تضيف 8 صور بالكتير.',
                  style: Theme.of(context).textTheme.bodySmall,
                ),
                const SizedBox(height: s12),
                if (_photosLoading)
                  const LinearProgressIndicator(minHeight: 3)
                else if (_photos.isEmpty)
                  Text('لسه مفيش صور للمركز.', style: Theme.of(context).textTheme.bodySmall)
                else
                  GridView.count(
                    crossAxisCount: 3,
                    shrinkWrap: true,
                    physics: const NeverScrollableScrollPhysics(),
                    mainAxisSpacing: s8,
                    crossAxisSpacing: s8,
                    children: [for (final p in _photos) _photoTile(p)],
                  ),
                const SizedBox(height: s12),
                OutlinedButton(
                  onPressed: _photoBusy || _photos.length >= 8 ? null : _addPhoto,
                  child: const Text('ضيف صور'),
                ),
                if (_photoBusy) ...[
                  const SizedBox(height: s9),
                  const LinearProgressIndicator(minHeight: 3),
                  const SizedBox(height: s8),
                  Text('بنرفع الصورة…', style: Theme.of(context).textTheme.bodySmall),
                ],
                if (_photoError != null) ...[
                  const SizedBox(height: s8),
                  Text(_photoError!, style: TextStyle(color: kError, fontSize: 12.5)),
                ],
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
      ),
    );
  }
}
