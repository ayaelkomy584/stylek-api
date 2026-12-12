import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/api/api_client.dart';
import '../../core/l10n/ar.dart';

class AccountPage extends ConsumerStatefulWidget {
  const AccountPage({super.key});

  @override
  ConsumerState<AccountPage> createState() => _AccountPageState();
}

class _AccountPageState extends ConsumerState<AccountPage> {
  Map<String, dynamic>? _me;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final me = await ref.read(apiClientProvider).me();
      if (mounted) setState(() => _me = me);
    } catch (_) {
      // Not signed in yet: the screen still renders, with a neutral placeholder.
    }
  }

  @override
  Widget build(BuildContext context) {
    final user = _me?['user'] as Map<String, dynamic>?;
    final avatarUrl = user?['avatarUrl'] as String?;
    final name = (user?['fullName'] as String?) ?? 'زائر';
    final initials = name.replaceAll('[بيانات تجريبية]', '').trim();
    return Scaffold(
      appBar: AppBar(title: const Text(Ar.account)),
      body: ListView(
        children: [
          const SizedBox(height: 16),
          Center(
            child: avatarUrl == null
                ? CircleAvatar(
                    radius: 44,
                    backgroundColor: const Color(0xFFE8EEF7),
                    child: Text(
                      initials.isEmpty ? '؟' : initials.substring(0, 1),
                      style: const TextStyle(fontSize: 30, color: Color(0xFF092747)),
                    ),
                  )
                : CircleAvatar(
                    radius: 44,
                    backgroundImage: NetworkImage(absoluteMediaUrl(avatarUrl)),
                  ),
          ),
          const SizedBox(height: 8),
          Center(child: Text(name, style: Theme.of(context).textTheme.titleMedium)),
          const SizedBox(height: 16),
          const ListTile(leading: Icon(Icons.person), title: Text('بيانات الحساب'), subtitle: Text('تظهر بعد تسجيل الدخول')),
          ListTile(
            leading: const Icon(Icons.storefront),
            title: const Text(Ar.businessDashboard),
            trailing: const Icon(Icons.chevron_left),
            onTap: () => context.go('/business'),
          ),
          ListTile(
            leading: const Icon(Icons.phone_iphone),
            title: const Text('تغيير رقم الهاتف'),
            trailing: const Icon(Icons.chevron_left),
            onTap: () => context.go('/account/phone'),
          ),
          ListTile(
            leading: const Icon(Icons.login),
            title: const Text(Ar.login),
            onTap: () => context.go('/login'),
          ),
          ListTile(
            leading: const Icon(Icons.person_add_alt),
            title: const Text('حساب جديد'),
            onTap: () => context.go('/signup'),
          ),
        ],
      ),
    );
  }
}
