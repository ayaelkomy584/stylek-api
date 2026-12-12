import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/api/api_client.dart';

import '../../core/l10n/ar.dart';

class BusinessHomePage extends ConsumerStatefulWidget {
  const BusinessHomePage({super.key});

  @override
  ConsumerState<BusinessHomePage> createState() => _BusinessHomePageState();
}

class _BusinessHomePageState extends ConsumerState<BusinessHomePage> {
  String? _businessId;
  List<Map<String, dynamic>> _branches = const [];

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final api = ref.read(apiClientProvider);
      final me = await api.me();
      final roles = (me['roles'] as List<dynamic>? ?? const []);
      final withBusiness = roles.firstWhere(
        (r) => (r as Map<String, dynamic>)['businessId'] != null,
        orElse: () => null,
      ) as Map<String, dynamic>?;
      if (withBusiness == null) return;
      final businessId = withBusiness['businessId'] as String;
      final res = await api.publicBranches(limit: 20);
      final branches = ((res['data'] as List<dynamic>?) ?? const [])
          .map((b) => (b as Map).cast<String, dynamic>())
          .where((b) => b['businessId'] == businessId)
          .toList();
      if (mounted) {
        setState(() {
          _businessId = businessId;
          _branches = branches;
        });
      }
    } catch (_) {
      // The dashboard still renders its structure when the API is unreachable.
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text(Ar.businessDashboard)),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          const Card(child: ListTile(leading: Icon(Icons.store), title: Text('الفروع'), subtitle: Text('إدارة فروع النشاط'))),
          const Card(child: ListTile(leading: Icon(Icons.design_services), title: Text('الخدمات والأسعار'), subtitle: Text('الأسعار التي تحددها انت فقط'))),
          Card(
            child: ListTile(
              leading: const Icon(Icons.people),
              title: const Text('الموظفون'),
              subtitle: const Text('إضافة مديري الفروع والموظفين'),
              trailing: const Icon(Icons.chevron_left),
              onTap: () => context.go('/business/staff', extra: {'businessId': _businessId ?? '', 'branches': _branches}),
            ),
          ),
          Card(
            child: ListTile(
              leading: const Icon(Icons.schedule),
              title: const Text('مواعيد العمل'),
              subtitle: const Text('تعديل مواعيد كل يوم وإغلاق الأيام'),
              trailing: const Icon(Icons.chevron_left),
              onTap: () => context.go('/business/hours', extra: {'branchId': _branches.isNotEmpty ? _branches.first['id'] : ''}),
            ),
          ),
          const Card(child: ListTile(leading: Icon(Icons.event_available), title: Text('الحجوزات'), subtitle: Text('الموافقة على الطلبات وقائمة الانتظار'))),
        ],
      ),
    );
  }
}
