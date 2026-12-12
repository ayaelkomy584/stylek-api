import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/api/api_client.dart';
import '../../core/l10n/ar.dart';

/// Signup: a phone number, a code on the free channel, and a name.
class SignupPage extends ConsumerStatefulWidget {
  const SignupPage({super.key});

  @override
  ConsumerState<SignupPage> createState() => _SignupPageState();
}

class _SignupPageState extends ConsumerState<SignupPage> {
  final _phone = TextEditingController();
  final _code = TextEditingController();
  final _name = TextEditingController();
  final _email = TextEditingController();
  String? _devCode;
  String? _error;
  bool _busy = false;

  Future<void> _request() async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final res = await ref.read(apiClientProvider).registerRequest(_phone.text.trim());
      setState(() => _devCode = res['devCode'] as String?);
    } on DioException catch (e) {
      setState(() => _error = e.error is ApiError ? (e.error as ApiError).message : 'تعذر إرسال الرمز');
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
      await ref.read(apiClientProvider).registerVerify(
            phone: _phone.text.trim(),
            code: _code.text.trim(),
            fullName: _name.text.trim(),
            email: _email.text.trim(),
          );
      if (mounted) context.go('/');
    } on DioException catch (e) {
      setState(() => _error = e.error is ApiError ? (e.error as ApiError).message : 'تعذر إنشاء الحساب');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('حساب جديد')),
      body: ListView(
        padding: const EdgeInsets.all(20),
        children: [
          TextField(
            controller: _phone,
            keyboardType: TextInputType.phone,
            textDirection: TextDirection.ltr,
            decoration: const InputDecoration(labelText: Ar.phone),
          ),
          const SizedBox(height: 10),
          FilledButton(onPressed: _busy ? null : _request, child: const Text(Ar.sendCode)),
          if (_devCode != null) ...[
            const SizedBox(height: 8),
            Text('${Ar.devCode}: $_devCode', textAlign: TextAlign.center),
          ],
          const SizedBox(height: 16),
          TextField(
            controller: _code,
            keyboardType: TextInputType.number,
            textDirection: TextDirection.ltr,
            decoration: const InputDecoration(labelText: Ar.code),
          ),
          const SizedBox(height: 10),
          TextField(controller: _name, decoration: const InputDecoration(labelText: 'الاسم')),
          const SizedBox(height: 10),
          TextField(
            controller: _email,
            keyboardType: TextInputType.emailAddress,
            textDirection: TextDirection.ltr,
            decoration: const InputDecoration(labelText: 'البريد الإلكتروني (اختياري)'),
          ),
          const SizedBox(height: 14),
          OutlinedButton(
            onPressed: _busy ? null : _verify,
            style: OutlinedButton.styleFrom(minimumSize: const Size.fromHeight(52)),
            child: const Text('إنشاء الحساب'),
          ),
          if (_error != null) ...[
            const SizedBox(height: 12),
            Text(_error!, textAlign: TextAlign.center, style: const TextStyle(color: Colors.red)),
          ],
        ],
      ),
    );
  }
}
