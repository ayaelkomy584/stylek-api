import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api/api_client.dart';
import '../../core/l10n/ar.dart';
import '../../core/theme/app_theme.dart';

class PhoneChangePage extends ConsumerStatefulWidget {
  const PhoneChangePage({super.key});

  @override
  ConsumerState<PhoneChangePage> createState() => _PhoneChangePageState();
}

class _PhoneChangePageState extends ConsumerState<PhoneChangePage> {
  final _phone = TextEditingController();
  final _code = TextEditingController();
  String? _devCode;
  String? _error;
  String? _done;
  bool _busy = false;

  Future<void> _request() async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final res = await ref.read(apiClientProvider).requestPhoneChange(_phone.text.trim());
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
      final res = await ref.read(apiClientProvider).verifyPhoneChange(_phone.text.trim(), _code.text.trim());
      setState(() => _done = 'تم تغيير الرقم إلى ${res['phone']}');
    } on DioException catch (e) {
      setState(() => _error = e.error is ApiError ? (e.error as ApiError).message : 'تعذر تغيير الرقم');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('تغيير رقم الهاتف')),
      body: ListView(
        padding: const EdgeInsets.all(20),
        children: [
          TextField(
            controller: _phone,
            keyboardType: TextInputType.phone,
            textDirection: TextDirection.ltr,
            decoration: const InputDecoration(labelText: 'الرقم الجديد'),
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
          const SizedBox(height: 12),
          OutlinedButton(
            onPressed: _busy ? null : _verify,
            style: OutlinedButton.styleFrom(minimumSize: const Size.fromHeight(52)),
            child: const Text('تأكيد الرقم الجديد'),
          ),
          if (_done != null) ...[
            const SizedBox(height: 12),
            Text(_done!, textAlign: TextAlign.center),
          ],
          if (_error != null) ...[
            const SizedBox(height: 12),
            Text(_error!, textAlign: TextAlign.center, style: TextStyle(color: kError)),
          ],
        ],
      ),
    );
  }
}
