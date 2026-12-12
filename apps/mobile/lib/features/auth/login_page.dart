import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/api/api_client.dart';
import '../../core/l10n/ar.dart';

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
          const SizedBox(height: 24),
          const Text(Ar.tagline, textAlign: TextAlign.center, style: TextStyle(fontSize: 18, color: Color(0xFF12305C))),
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
            Text(_error!, textAlign: TextAlign.center, style: const TextStyle(color: Colors.red)),
          ],
        ],
      ),
    );
  }
}
