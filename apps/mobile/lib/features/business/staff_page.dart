import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api/api_client.dart';
import '../../core/api/api_error.dart';
import '../../core/theme/app_theme.dart';

/// Staff and delegated permissions for one business.
class StaffPage extends ConsumerStatefulWidget {
  const StaffPage({super.key, required this.businessId, this.branches = const []});

  final String businessId;
  final List<Map<String, dynamic>> branches;

  @override
  ConsumerState<StaffPage> createState() => _StaffPageState();
}

class _StaffPageState extends ConsumerState<StaffPage> {
  List<dynamic> _rows = const [];
  final _phone = TextEditingController();
  String _role = 'branch_manager';
  String? _branchId;
  String? _error;
  bool _busy = false;
  String? _resolvedId;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _phone.dispose();
    super.dispose();
  }

  String get _businessId => _resolvedId ?? widget.businessId;

  Future<void> _load() async {
    if (_businessId.isEmpty) {
      _resolvedId = await ref.read(apiClientProvider).myBusinessId() ?? '';
      if (!mounted) return;
      if (_businessId.isEmpty) {
        setState(() => _rows = const []);
        return;
      }
    }
    try {
      final rows = await ref.read(apiClientProvider).staff(_businessId);
      if (mounted) setState(() => _rows = rows);
    } catch (e) {
      if (mounted) setState(() => _error = arabicError(e));
    }
  }

  Future<void> _add() async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await ref.read(apiClientProvider).grantStaff(
            _businessId,
            phone: _phone.text.trim(),
            roleCode: _role,
            branchId: _branchId,
          );
      _phone.clear();
      await _load();
    } catch (e) {
      setState(() => _error = arabicError(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _remove(String grantId) async {
    try {
      await ref.read(apiClientProvider).revokeStaff(_businessId, grantId);
      await _load();
    } catch (e) {
      setState(() => _error = arabicError(e));
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('الموظفون والصلاحيات')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          TextField(
            controller: _phone,
            keyboardType: TextInputType.phone,
            textDirection: TextDirection.ltr,
            decoration: const InputDecoration(labelText: 'رقم هاتف الشخص'),
          ),
          const SizedBox(height: 10),
          DropdownButtonFormField<String>(
            value: _role,
            decoration: const InputDecoration(labelText: 'الدور'),
            items: const [
              DropdownMenuItem(value: 'delegated_manager', child: Text('مدير مفوض')),
              DropdownMenuItem(value: 'branch_manager', child: Text('مدير فرع')),
              DropdownMenuItem(value: 'employee', child: Text('موظف')),
            ],
            onChanged: (value) => setState(() => _role = value ?? 'branch_manager'),
          ),
          const SizedBox(height: 10),
          DropdownButtonFormField<String?>(
            value: _branchId,
            decoration: const InputDecoration(labelText: 'الفرع'),
            items: [
              const DropdownMenuItem<String?>(value: null, child: Text('كل فروع النشاط')),
              ...widget.branches.map(
                (b) => DropdownMenuItem<String?>(value: '${b['id']}', child: Text('${b['nameAr']}')),
              ),
            ],
            onChanged: (value) => setState(() => _branchId = value),
          ),
          const SizedBox(height: 12),
          FilledButton(
            onPressed: _busy || _phone.text.trim().length < 7 ? null : _add,
            child: const Text('إضافة'),
          ),
          if (_error != null) Padding(
            padding: const EdgeInsets.only(top: 12),
            child: Text(_error!, style: TextStyle(color: kError)),
          ),
          const SizedBox(height: 16),
          ..._rows.map((row) {
            final item = row as Map<String, dynamic>;
            final user = item['user'] as Map<String, dynamic>?;
            final role = item['role'] as Map<String, dynamic>?;
            final branch = item['branch'] as Map<String, dynamic>?;
            return Card(
              child: ListTile(
                title: Text('${user?['fullName'] ?? '—'}'),
                subtitle: Text('${role?['nameAr'] ?? ''} • ${branch?['nameAr'] ?? 'كل الفروع'}'),
                trailing: IconButton(
                  icon: const Icon(Icons.person_remove_outlined),
                  tooltip: 'إزالة',
                  onPressed: () => _remove('${item['id']}'),
                ),
              ),
            );
          }),
          if (_rows.isEmpty) const Padding(
            padding: EdgeInsets.only(top: 12),
            child: Text('لا يوجد موظفون بعد'),
          ),
        ],
      ),
    );
  }
}
