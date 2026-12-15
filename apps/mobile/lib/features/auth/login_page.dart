import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_svg/flutter_svg.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/api/api_client.dart';
import '../../core/api/api_error.dart';
import '../../core/l10n/ar.dart';
import '../../core/theme/app_theme.dart';

class LoginPage extends ConsumerStatefulWidget {
  const LoginPage({super.key});

  @override
  ConsumerState<LoginPage> createState() => _LoginPageState();
}

class _LoginPageState extends ConsumerState<LoginPage> {
  final _phone = TextEditingController(text: '+201000000002');
  final _code = TextEditingController();
  String? _devCode;
  String? _error;
  bool _busy = false;
  /// Drawn only while the server says its app demo path exists. Until the answer
  /// arrives, and if it never does, the block stays off: a button that cannot
  /// work is worse than a button that is not there.
  bool _demoAvailable = false;

  @override
  void initState() {
    super.initState();
    _loadDemoAvailability();
  }

  Future<void> _loadDemoAvailability() async {
    try {
      final available = await ref.read(apiClientProvider).appDemoLoginAvailable();
      if (mounted) setState(() => _demoAvailable = available);
    } catch (_) {
      // Left off.
    }
  }

  @override
  void dispose() {
    _phone.dispose();
    _code.dispose();
    super.dispose();
  }

  Future<void> _requestCode() async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final res = await ref.read(apiClientProvider).requestLoginCode(_phone.text.trim());
      setState(() => _devCode = res['devCode'] as String?);
    } on DioException catch (e) {
      setState(() => _error = e.error is ApiError ? (e.error as ApiError).message : 'تعذر إرسال الرمز');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  /// Demo entry: no code, no phone, seeded accounts only. The server answers 403
  /// for any phone outside its demo list and 404 when the path is switched off.
  Future<void> _demoLogin(String role) async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await ref.read(apiClientProvider).demoLogin(role);
      if (mounted) context.go('/');
    } on DioException catch (e) {
      setState(() => _error = e.response?.statusCode == 403 ? Ar.demoUnavailable : arabicError(e));
    } catch (e) {
      setState(() => _error = arabicError(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _verify() async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await ref.read(apiClientProvider).verifyLoginCode(_phone.text.trim(), _code.text.trim());
      if (mounted) context.go('/');
    } on DioException catch (e) {
      setState(() => _error = e.error is ApiError ? (e.error as ApiError).message : 'رمز غير صحيح');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text(Ar.login)),
      body: ListView(
        padding: const EdgeInsets.all(20),
        children: [
          const SizedBox(height: 8),
          Center(
            child: Container(
              width: 104,
              height: 104,
              decoration: BoxDecoration(
                borderRadius: BorderRadius.circular(28),
                gradient: LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: [kTile, kTile]),
                border: Border.all(color: kTile),
                boxShadow: const [BoxShadow(color: Color(0x66000000), blurRadius: 24, offset: Offset(0, 10))],
              ),
              padding: const EdgeInsets.all(14),
              child: SvgPicture.asset('assets/vectors/brand/s_mark.svg'),
            ),
          ),
          const SizedBox(height: 14),
          const Center(child: Text('STYLEK', style: TextStyle(fontSize: 22, fontWeight: FontWeight.w700, letterSpacing: 6))),
          Center(child: Text('ستايلك', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w600, color: kGold))),
          const SizedBox(height: 20),
          Text(Ar.tagline, textAlign: TextAlign.center, style: TextStyle(fontSize: 18, color: kText)),
          const SizedBox(height: 24),
          TextField(
            controller: _phone,
            keyboardType: TextInputType.phone,
            textDirection: TextDirection.ltr,
            decoration: const InputDecoration(labelText: Ar.phone),
          ),
          const SizedBox(height: 12),
          FilledButton(
            onPressed: _busy ? null : _requestCode,
            child: const Text(Ar.sendCode),
          ),
          if (_devCode != null) ...[
            const SizedBox(height: 8),
            Text('${Ar.devCode}: $_devCode', textAlign: TextAlign.center),
          ],
          const SizedBox(height: 20),
          TextField(
            controller: _code,
            keyboardType: TextInputType.number,
            textDirection: TextDirection.ltr,
            decoration: const InputDecoration(labelText: Ar.code),
          ),
          const SizedBox(height: 12),
          OutlinedButton(
            onPressed: _busy ? null : _verify,
            style: OutlinedButton.styleFrom(minimumSize: const Size.fromHeight(52)),
            child: const Text(Ar.verify),
          ),
          if (_error != null) ...[
            const SizedBox(height: 12),
            Text(_error!, textAlign: TextAlign.center, style: TextStyle(color: kError)),
          ],
          const SizedBox(height: 28),
          if (_demoAvailable) ...[
            const Divider(),
            const SizedBox(height: 8),
            Text(
              'دخول تجريبي (بيانات تجريبية)',
              textAlign: TextAlign.center,
              style: TextStyle(color: kText, fontWeight: FontWeight.w600),
            ),
            const SizedBox(height: 4),
            Text(
              'للمراجعة بس: بيدخل على حساب تجريبي جاهز من غير رمز. مش هيشتغل على نسخة حقيقية.',
              textAlign: TextAlign.center,
              style: TextStyle(fontSize: 12, color: kMuted),
            ),
            const SizedBox(height: 10),
            OutlinedButton(
              onPressed: _busy ? null : () => _demoLogin('customer'),
              child: const Text('دخول كعميل تجريبي'),
            ),
            const SizedBox(height: 8),
            OutlinedButton(
              onPressed: _busy ? null : () => _demoLogin('owner'),
              child: const Text('دخول كصاحب محل تجريبي'),
            ),
            const SizedBox(height: 10),
            OutlinedButton(
              onPressed: _busy ? null : () => _demoLogin('employee'),
              child: const Text('دخول كموظف تجريبي'),
            ),
          ],
        ],
      ),
    );
  }
}
