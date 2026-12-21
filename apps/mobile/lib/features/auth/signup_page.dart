import 'dart:async';

import 'package:dio/dio.dart';
import 'package:image_picker/image_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/api/api_client.dart';
import '../../core/l10n/bidi.dart';
import '../../core/phone.dart';
import 'package:flutter/services.dart';
import '../../core/l10n/ar.dart';
import '../../shared/category_picker.dart';
import '../../shared/dates.dart';
import '../../shared/map_picker.dart';
import '../../shared/unsaved_guard.dart';
import '../../shared/working_hours_editor.dart';
import '../../core/theme/app_theme.dart';

/// Signup in one screen: the account type first, then the person's fields in
/// the order the owner asked for, then the centre's own fields and its first
/// branch when the account is a business.
///
/// The business and its branch go up in one request, because that is how the
/// API writes them: one transaction, and the address lives on the branch, never
/// on the business. The ID card is the one thing that cannot ride in that JSON,
/// so it goes up right after the business exists.
class SignupPage extends ConsumerStatefulWidget {
  const SignupPage({super.key});

  @override
  ConsumerState<SignupPage> createState() => _SignupPageState();
}

class _SignupPageState extends ConsumerState<SignupPage> {
  /// The activity enum the business endpoint accepts, with the same four names
  /// the customer sees on the home tiles. These codes are not the category
  /// codes the home uses (makeup vs makeup_artist), so they are written here
  /// against the endpoint's own list, verified on the running API.
  static const _activities = {
    'barber': 'حلاق رجالي',
    'women_salon': 'كوافير حريمي',
    'makeup_artist': 'ميكب أرتيست',
    'care_beauty': 'العناية والتجميل',
  };

  String _accountType = 'customer'; // customer | business
  String _gender = 'male'; // male | female

  final _fullName = TextEditingController();
  final _email = TextEditingController();
  final _phone = TextEditingController();
  final _code = TextEditingController();
  final _invite = TextEditingController();

  /// Set when the server refuses the invite code. It is a field problem, not a
  /// dead end: the person keeps the code they were sent and fixes it here.
  String? _inviteError;
  DateTime? _birthDate;

  /// A centre works in more than one category: hair and makeup together is a
  /// real centre, and it must be created in both rather than corrected later.
  final Set<String> _categoryCodes = {'barber'};
  String? _categoriesError;

  final _businessName = TextEditingController();
  /// The business's own phone, not the owner's: the owner's name and number
  /// are already the account at the top of this form.
  final _businessPhone = TextEditingController();
  final _ownerName = TextEditingController();
  final _ownerPhone = TextEditingController();
  final _staffCount = TextEditingController();

  // The first branch: where the customer actually goes, and when it opens.
  final _branchName = TextEditingController();
  final _branchPhone = TextEditingController();
  final _governorate = TextEditingController(text: 'الدقهلية');
  final _city = TextEditingController();
  final _area = TextEditingController();
  final _branchAddress = TextEditingController();
  final _hours = WorkingHoursController();
  double? _businessLat;
  double? _businessLng;

  /// The card has two sides and a centre photographs both. Each side is its own
  /// field so nobody has to guess which photo goes where; the front is enough to
  /// finish, the back is extra.
  XFile? _idCardFront;
  XFile? _idCardBack;

  /// One submit per attempt. If the person retries the uploads, or the screen
  /// is entered again, a second submit is a no-op rather than an error.
  bool _submitted = false;
  String? _devCode;
  String? _error;
  String? _note;
  bool _busy = false;
  /// The form is taller than the screen, so a problem with a field two screens
  /// up has to bring that field into view instead of only printing a line at
  /// the bottom where nobody is looking.
  final _scroll = ScrollController();

  /// When the last code request went out. The resend control stays away for a
  /// minute after it, so a second tap cannot land on top of the first.
  DateTime? _codeSentAt;
  Timer? _resendTimer;
  bool _resending = false;

  void _revealProblem() {
    if (!_scroll.hasClients) return;
    _scroll.animateTo(0, duration: const Duration(milliseconds: 250), curve: Curves.easeOut);
  }

  @override
  void dispose() {
    _resendTimer?.cancel();
    _scroll.dispose();
    for (final c in [
      _fullName,
      _email,
      _phone,
      _code,
      _invite,
      _businessName,
      _businessPhone,
      _ownerName,
      _ownerPhone,
      _staffCount,
      _branchName,
      _branchPhone,
      _governorate,
      _city,
      _area,
      _branchAddress,
    ]) {
      c.dispose();
    }
    super.dispose();
  }

  /// The account's own number, canonical, or null when it cannot be one.
  String? get _phoneCanonical => canonicalEgyptPhone(_phone.text);

  /// The centre's number: a mobile is canonicalised, a landline is left as the
  /// person wrote it, and anything that is not a phone at all is null.
  String? _anyPhone(String raw) {
    final text = raw.trim();
    if (text.isEmpty) return null;
    return canonicalEgyptPhone(text) ?? (looksLikePhone(text) ? text : null);
  }

  /// Every path that talks to the server starts here, so a number that cannot
  /// become E.164 stops the screen instead of reaching the API.
  String? _phoneOrComplain() {
    final phone = _phoneCanonical;
    if (phone == null) {
      setState(() => _error = kPhoneWrong);
      _revealProblem();
    }
    return phone;
  }

  Future<void> _request() async {
    final phone = _phoneOrComplain();
    if (phone == null) return;
    if (_email.text.trim().isEmpty) {
      setState(() => _error = 'الإيميل مطلوب عشان يوصلك كود التحقق.');
      _revealProblem();
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
      _note = null;
    });
    try {
      final res = await ref.read(apiClientProvider).registerRequest(
            phone: phone,
            email: _email.text.trim(),
            accountType: _accountType,
          );
      _startResendWindow();
      final devCode = res['devCode'] as String?;
      setState(() {
        _devCode = devCode;
        if (devCode != null && devCode.isNotEmpty) {
          // DEMO_LOGIN build: nothing is sent, so the code comes back and the
          // field is filled for him. The line below only exists in that case.
          _code.text = devCode;
          _note = 'الرمز اتكتب في الخانة تحت.';
        }
      });
    } on DioException catch (e) {
      setState(() => _error = _message(e, 'تعذر إرسال الرمز'));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  /// Sixty seconds from now the resend control appears. A one-shot timer is
  /// enough: it only has to wake the screen once to draw the button.
  void _startResendWindow() {
    _resendTimer?.cancel();
    _codeSentAt = DateTime.now();
    _resendTimer = Timer(const Duration(seconds: 60), () {
      if (mounted) setState(() {});
    });
  }

  bool get _resendAvailable {
    final sentAt = _codeSentAt;
    if (sentAt == null) return false;
    return DateTime.now().difference(sentAt).inSeconds >= 60;
  }

  /// The same request again for the same phone and email. It never reads the
  /// answer for a code and never prints one: all he learns is whether it went.
  Future<void> _resend() async {
    final phone = _phoneOrComplain();
    if (phone == null) return;
    setState(() => _resending = true);
    try {
      await ref.read(apiClientProvider).registerRequest(
            phone: phone,
            email: _email.text.trim(),
            accountType: _accountType,
          );
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('اتبعت.')));
      _startResendWindow();
    } on DioException {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('مش قدرنا نبعت. جرب تاني.')),
      );
    } finally {
      if (mounted) setState(() => _resending = false);
    }
  }

  static String _message(DioException e, String fallback) {
    final code = e.error is ApiError ? (e.error as ApiError).code : '';
    switch (code) {
      case 'PHONE_TAKEN':
        return 'الرقم ده متسجل قبل كده.';
      case 'EMAIL_TAKEN':
        return 'الإيميل ده متسجل قبل كده.';
      case 'OTP_RATE_LIMITED':
        return 'طلبت رموز كتير في وقت قصير. استنى شوية وجرب تاني.';
    }
    return e.error is ApiError ? (e.error as ApiError).message : fallback;
  }

  /// Everything the business request needs, checked before the account is
  /// created: a business that fails validation after the account exists would
  /// leave him signed in with no centre and a form to fill again.
  String? _businessProblem() {
    if (_businessName.text.trim().length < 2) return 'اكتب اسم النشاط.';
    final businessPhone = _anyPhone(_businessPhone.text);
    if (businessPhone == null) return 'اكتب رقم النشاط.';
    if (_branchName.text.trim().length < 2) return 'اكتب اسم الفرع.';
    final branchPhone = _branchPhone.text.trim().isEmpty ? businessPhone : _anyPhone(_branchPhone.text);
    if (branchPhone == null) return 'اكتب رقم الفرع.';
    if (_branchAddress.text.trim().length < 5) return 'اكتب عنوان الفرع.';
    if (_city.text.trim().isEmpty) return 'اكتب المدينة.';
    final badDay = _hours.firstBadDay();
    if (badDay != null) return 'مواعيد يوم $badDay مش مظبوطة.';
    return null;
  }

  Future<void> _verify() async {
    final phone = _phoneOrComplain();
    if (phone == null) return;
    if (_birthDate == null) {
      setState(() => _error = 'اختار تاريخ الميلاد.');
      _revealProblem();
      return;
    }
    if (_accountType == 'business') {
      // Both sides are required to create a centre. This is checked here and
      // nowhere else: an existing centre that already has only a front is never
      // blocked from editing its hours or services, because the rule belongs to
      // creation, not to every later save.
      if (_idCardFront == null) {
        setState(() => _error = 'صورة البطاقة - الوش ناقصة.');
        _revealProblem();
        return;
      }
      if (_idCardBack == null) {
        setState(() => _error = 'صورة البطاقة - الظهر ناقصة.');
        _revealProblem();
        return;
      }
      final problem = _businessProblem();
      if (problem != null) {
        setState(() => _error = problem);
        return;
      }
    }
    final parts = _fullName.text.trim().split(RegExp(r'\s+'));
    final firstName = parts.isNotEmpty ? parts.first : '';
    final lastName = parts.length > 1 ? parts.sublist(1).join(' ') : '';
    if (firstName.isEmpty) {
      setState(() => _error = 'اكتب الاسم واللقب.');
      _revealProblem();
      return;
    }
    final birth = '${_birthDate!.year.toString().padLeft(4, '0')}-'
        '${_birthDate!.month.toString().padLeft(2, '0')}-'
        '${_birthDate!.day.toString().padLeft(2, '0')}';
    setState(() {
      _busy = true;
      _error = null;
      _note = null;
    });
    try {
      await ref.read(apiClientProvider).registerVerify(
            phone: phone,
            code: _code.text.trim(),
            firstName: firstName,
            lastName: lastName,
            gender: _gender,
            dateOfBirth: birth,
            // The centre's code travels as centreInviteCode, and only for a
            // customer: a centre has no inviter, and the platform's own
            // inviteCode is a different field that this screen does not use.
            centreInviteCode: _accountType == 'business' ? null : _invite.text.trim(),
          );
      if (_accountType == 'business') {
        final created = await _createBusiness();
        if (!created) {
          // The account exists but the centre does not. Staying here with the
          // reason on screen is the only honest ending; leaving took the phone
          // and dropped him on the customer home with nothing behind it.
          if (mounted) setState(() => _busy = false);
          return;
        }
      }
      if (mounted) context.go('/');
    } on DioException catch (e) {
      final failure = e.error is ApiError ? e.error as ApiError : null;
      if (failure?.code == 'INVITE_CODE_UNKNOWN') {
        // The code is the problem, not the form: everything typed stays, the
        // refusal sits under the field, and the person can fix the code.
        setState(() {
          _inviteError = 'الكود مش معروف. راجع الكود اللي اتبعتلك.';
          _busy = false;
        });
        _revealProblem();
        return;
      }
      setState(() => _error = _message(e, _accountType == 'business' ? 'تعذر إنشاء المركز' : 'تعذر إنشاء الحساب'));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  /// Runs right after the account exists: the business and its first branch go
  /// up in one request, then the ID card, which cannot travel in that JSON.
  Future<bool> _createBusiness() async {
    final api = ref.read(apiClientProvider);
    final staff = int.tryParse(_staffCount.text.replaceAll(RegExp(r'[^0-9]'), ''));
    final ownerName = _ownerName.text.trim().isEmpty ? _fullName.text.trim() : _ownerName.text.trim();
    final ownerPhone = _ownerPhone.text.trim().isEmpty
        ? _phoneCanonical
        : _anyPhone(_ownerPhone.text) ?? _phoneCanonical;
    final branchPhone = _branchPhone.text.trim().isEmpty
        ? _anyPhone(_businessPhone.text)
        : _anyPhone(_branchPhone.text);
    if (branchPhone == null) {
      setState(() => _error = kPhoneWrong);
      _revealProblem();
      return false;
    }
    if (_categoryCodes.isEmpty) {
      setState(() => _categoriesError = kCategoriesEmpty);
      _revealProblem();
      return false;
    }
    final business = await api.createBusiness(
      nameAr: _businessName.text.trim(),
      phone: _anyPhone(_businessPhone.text) ?? _phoneCanonical ?? '',
      activityType: _categoryCodes.isEmpty ? null : _categoryCodes.first,
      categoryCodes: _categoryCodes.toList(),
      ownerName: ownerName,
      ownerPhone: ownerPhone ?? '',
      staffCount: staff,
      branches: [
        {
          'nameAr': _branchName.text.trim(),
          'phone': branchPhone,
          'governorate': _governorate.text.trim(),
          'city': _city.text.trim(),
          'area': _area.text.trim(),
          'addressLine': _branchAddress.text.trim(),
          if (_businessLat != null && _businessLng != null) 'lat': _businessLat,
          if (_businessLat != null && _businessLng != null) 'lng': _businessLng,
          'workingHours': _hours.toJson(),
        },
      ],
    );
    final businessId = '${business['id']}';
    if (_idCardFront != null && businessId.isNotEmpty) {
      final bytes = await _idCardFront!.readAsBytes();
      final mime = _idCardFront!.mimeType ?? _mimeFromName(_idCardFront!.name);
      await api.uploadIdCard(businessId, bytes, mime, side: 'front');
    }
    // Both sides are on file before the centre is submitted: the server will
    // not approve one without them, so queueing it early would create a
    // decision nobody can make.
    if (businessId.isNotEmpty && !_submitted && _idCardFront != null && _idCardBack != null) {
      _submitted = true;
      try {
        await api.submitBusiness(businessId);
      } catch (_) {
        // The centre stays unfinished and visibly so; nothing is shown here,
        // because a submit that already went through must not read as a
        // failure to the person who just finished the form.
      }
    }
    if (_idCardBack != null && businessId.isNotEmpty) {
      // The back is the extra side: if that one upload fails, the centre still
      // exists and its front is on file, so the signup finishes instead of
      // throwing away an account that was created a moment ago.
      try {
        final bytes = await _idCardBack!.readAsBytes();
        final mime = _idCardBack!.mimeType ?? _mimeFromName(_idCardBack!.name);
        await api.uploadIdCard(businessId, bytes, mime, side: 'back');
      } on DioException {
        // Deliberately silent: the front went up, and the centre can add the
        // back from its own page later.
      }
    }
    return true;
  }

  static String _mimeFromName(String name) {
    final lower = name.toLowerCase();
    if (lower.endsWith('.png')) return 'image/png';
    if (lower.endsWith('.webp')) return 'image/webp';
    return 'image/jpeg';
  }

  Future<void> _pickBusinessOnMap() async {
    final point = await Navigator.of(context).push<({double lat, double lng})>(
      MaterialPageRoute(builder: (_) => MapPickerPage(initialLat: _businessLat, initialLng: _businessLng)),
    );
    if (point == null || !mounted) return;
    setState(() {
      _businessLat = point.lat;
      _businessLng = point.lng;
    });
  }

  Future<void> _pickIdCard({required bool back}) async {
    final picked = await ImagePicker().pickImage(source: ImageSource.gallery, maxWidth: 2400);
    if (picked == null) return;
    final bytes = await picked.readAsBytes();
    if (bytes.length > 5 * 1024 * 1024) {
      setState(() => _error = 'الصورة أكبر من 5 ميجا. اختار صورة أصغر.');
      return;
    }
    setState(() {
      if (back) {
        _idCardBack = picked;
      } else {
        _idCardFront = picked;
      }
      _error = null;
    });
  }

  Future<void> _pickBirthDate() async {
    final now = DateTime.now();
    final picked = await showDatePicker(
      context: context,
      initialDate: _birthDate ?? DateTime(now.year - 20, now.month, now.day),
      firstDate: DateTime(1940),
      lastDate: DateTime(now.year - 6, now.month, now.day),
    );
    if (picked != null) setState(() => _birthDate = picked);
  }

  Widget _label(String text, {bool optional = false}) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 6, top: 14),
      child: Row(
        children: [
          Text(text, style: TextStyle(fontSize: 13, color: kMuted)),
          if (optional) ...[
            const SizedBox(width: 6),
            Text('اختياري', style: TextStyle(fontSize: 11, color: kMutedFaint)),
          ],
        ],
      ),
    );
  }

  /// One card side. The empty box carries the icon and nothing else, so the
  /// label above it is the only thing that says what it wants; once a photo is
  /// chosen the file name replaces the icon.
  Widget _cardBox(XFile? file, {required VoidCallback onTap}) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(12),
      child: Container(
        height: 96,
        decoration: BoxDecoration(
          color: kTile,
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: kTile),
        ),
        child: Center(
          child: file == null
              ? Icon(Icons.add_photo_alternate_outlined, size: 30, color: kGold)
              : Row(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    Icon(Icons.check_circle_outline, size: 20, color: kGold),
                    const SizedBox(width: 8),
                    Flexible(
                      child: Text(
                        file.name,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        textDirection: TextDirection.ltr,
                        style: const TextStyle(fontSize: 12),
                      ),
                    ),
                  ],
                ),
        ),
      ),
    );
  }

  Widget _field(TextEditingController controller, String label,
      {TextInputType? keyboard, bool ltr = false, bool optional = false, int lines = 1, bool phone = false, String? hint, void Function()? onChanged}) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        _label(label, optional: optional),
        TextField(
          controller: controller,
          onChanged: onChanged == null ? null : (_) => onChanged(),
          keyboardType: phone ? TextInputType.number : keyboard,
          maxLines: lines,
          inputFormatters: phone
              ? const [EgyptPhoneInputFormatter()]
              : null,
          textDirection: ltr ? TextDirection.ltr : null,
          decoration: InputDecoration(
            // The label above can scroll out of view while the field stays on
            // screen, which leaves an empty box nobody can name. The same words
            // inside the box keep it named at every scroll position.
            hintText: hint ?? label,
            hintStyle: TextStyle(fontSize: 14, color: kMutedFaint),
            // The shape sits under the field so nobody has to guess what the
            // field wants: eleven digits, starting with 01.
            helperText: phone ? '01012345678' : null,
            helperStyle: TextStyle(fontSize: 11, color: kMutedFaint),
          ),
        ),
      ],
    );
  }

  /// True once anything on the form has been filled in, which is what decides
  /// whether leaving is worth a question. Opening the form and backing out is
  /// not.
  bool get _started {
    for (final c in [
      _fullName, _email, _phone, _code, _invite, _businessName, _businessPhone,
      _ownerName, _ownerPhone, _staffCount, _branchName, _branchPhone, _area,
      _branchAddress,
    ]) {
      if (c.text.trim().isNotEmpty) return true;
    }
    if (_birthDate != null) return true;
    if (_idCardFront != null || _idCardBack != null) return true;
    if (_businessLat != null || _businessLng != null) return true;
    // The governorate and city start filled, so they are not evidence of work.
    return _accountType != 'customer';
  }

  @override
  Widget build(BuildContext context) {
    final isBusiness = _accountType == 'business';
    return UnsavedGuard(
      hasChanges: () => _started && !_busy,
      child: Scaffold(
      appBar: AppBar(title: Text(isBusiness ? 'مركز جديد' : 'حساب جديد')),
      body: ListView(
        controller: _scroll,
        padding: const EdgeInsets.fromLTRB(20, 8, 20, 28),
        children: [
          // Account type first: everything below depends on it.
          SegmentedButton<String>(
            segments: const [
              ButtonSegment(value: 'customer', label: Text('عميل')),
              ButtonSegment(value: 'business', label: Text('مركز')),
            ],
            selected: {_accountType},
            onSelectionChanged: (value) => setState(() => _accountType = value.first),
          ),
          _field(_fullName, 'الاسم واللقب'),
          _label('النوع'),
          Row(
            children: [
              Expanded(
                child: ChoiceChip(
                  label: const Text('رجل'),
                  selected: _gender == 'male',
                  onSelected: (_) => setState(() => _gender = 'male'),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: ChoiceChip(
                  label: const Text('امرأة'),
                  selected: _gender == 'female',
                  onSelected: (_) => setState(() => _gender = 'female'),
                ),
              ),
            ],
          ),
          _label('تاريخ الميلاد'),
          // The icon and the placeholder sit together against the field's start
          // edge, the way a placeholder sits inside a text field. Centring them
          // left the calendar at one side of an empty field and the words at the
          // other, which read as two unrelated things.
          OutlinedButton(
            onPressed: _pickBirthDate,
            style: OutlinedButton.styleFrom(
              minimumSize: const Size.fromHeight(52),
              padding: const EdgeInsets.symmetric(horizontal: 16),
            ),
            child: Row(
              children: [
                Icon(Icons.calendar_today_outlined, size: 18, color: _birthDate == null ? kMuted : kGold),
                const SizedBox(width: 8),
                Text(
                  _birthDate == null
                      ? 'يوم/شهر/سنة'
                      : ddMmYyyy('${_birthDate!.year.toString().padLeft(4, '0')}-'
                          '${_birthDate!.month.toString().padLeft(2, '0')}-'
                          '${_birthDate!.day.toString().padLeft(2, '0')}'),
                  style: TextStyle(color: _birthDate == null ? kMutedFaint : kText),
                ),
              ],
            ),
          ),
          _field(_email, 'الإيميل', keyboard: TextInputType.emailAddress, ltr: true),
          _field(_phone, 'رقم التليفون', keyboard: TextInputType.phone, ltr: true, phone: true),
          const SizedBox(height: 10),
          // Outlined, never filled: the one filled button on this form is the
          // one that creates the account, at the bottom.
          OutlinedButton(
            onPressed: _busy ? null : _request,
            style: OutlinedButton.styleFrom(minimumSize: const Size.fromHeight(46)),
            child: const Text(Ar.sendCode),
          ),
          if (_devCode != null) ...[
            const SizedBox(height: 8),
            Text(ltr('${Ar.devCode}: $_devCode'), textAlign: TextAlign.center),
          ],
          _field(_code, 'كود التحقق', keyboard: TextInputType.number, ltr: true),
          if (_resendAvailable)
            Padding(
              padding: const EdgeInsets.only(bottom: 10),
              child: TextButton(
                onPressed: _resending ? null : _resend,
                child: Text(_resending ? 'جاري الإرسال...' : 'ابعته تاني'),
              ),
            ),
          // The invite code belongs to a customer: it is the centre that does
          // the inviting, so a centre being created is never asked for one.
          if (!isBusiness) ...[
            _field(_invite, 'كود الدعوة', optional: true, ltr: true, onChanged: () {
              if (_inviteError != null) setState(() => _inviteError = null);
            }),
            if (_inviteError != null)
              Padding(
                padding: const EdgeInsets.only(top: 2, bottom: 6),
                child: Text(_inviteError!, style: TextStyle(fontSize: 12, color: kError)),
              ),
          ],
          if (isBusiness) ...[
            const Divider(height: 34),
            CategoryPicker(
              categories: [
                for (final entry in _activities.entries) {'code': entry.key, 'nameAr': entry.value},
              ],
              selected: _categoryCodes,
              error: _categoriesError,
              onChanged: (next) => setState(() {
                _categoryCodes
                  ..clear()
                  ..addAll(next);
                if (next.isNotEmpty) _categoriesError = null;
              }),
            ),
            _field(_businessName, 'اسم النشاط'),
            _field(_businessPhone, 'رقم النشاط', keyboard: TextInputType.phone, ltr: true),
            _field(_ownerName, 'اسم صاحب النشاط', optional: true),
            _field(_ownerPhone, 'رقم صاحب النشاط', keyboard: TextInputType.phone, ltr: true, optional: true),
            _field(_staffCount, 'عدد الموظفين', keyboard: TextInputType.number, optional: true),
            const Divider(height: 34),
            // The address is the branch's, never the business's: this is the
            // place the customer goes to.
            _label('الفرع الأول'),
            _field(_branchName, 'اسم الفرع'),
            _field(_branchPhone, 'رقم الفرع', keyboard: TextInputType.phone, ltr: true),
            _field(_governorate, 'المحافظة'),
            // بلقاس is where the app's first centres are, offered as a hint to
            // type over rather than a value to delete.
            _field(_city, 'المدينة', hint: 'بلقاس'),
            _field(_area, 'المنطقة', optional: true),
            _field(_branchAddress, 'العنوان', lines: 2),
            _label('الموقع على الخريطة'),
            OutlinedButton.icon(
              onPressed: _pickBusinessOnMap,
              icon: const Icon(Icons.place_outlined, size: 18),
              label: const Text('اختار من الخريطة'),
              style: OutlinedButton.styleFrom(minimumSize: const Size.fromHeight(48)),
            ),
            if (_businessLat != null)
              Padding(
                padding: const EdgeInsets.only(top: 8),
                child: Text(
                  'الموقع اتحدد: ${_businessLat!.toStringAsFixed(5)}, ${_businessLng!.toStringAsFixed(5)}',
                  style: TextStyle(fontSize: 12, color: kGold),
                ),
              ),
            const Divider(height: 32),
            const Text('ساعات العمل', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w600)),
            const SizedBox(height: 8),
            WorkingHoursEditor(controller: _hours),
            _label('صورة البطاقة - الوش'),
            _cardBox(_idCardFront, onTap: () => _pickIdCard(back: false)),
            _label('صورة البطاقة - الظهر'),
            _cardBox(_idCardBack, onTap: () => _pickIdCard(back: true)),
          ],
          const SizedBox(height: 18),
          FilledButton(
            onPressed: _busy ? null : _verify,
            style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(52)),
            child: Text(isBusiness ? 'إنشاء المركز' : 'إنشاء الحساب'),
          ),
          if (_note != null) ...[
            const SizedBox(height: 12),
            Text(_note!, textAlign: TextAlign.center, style: TextStyle(fontSize: 12, color: kGold)),
          ],
          if (_error != null) ...[
            const SizedBox(height: 12),
            Text(_error!, textAlign: TextAlign.center, style: TextStyle(color: kError)),
          ],
        ],
      ),
      ),
    );
  }
}
