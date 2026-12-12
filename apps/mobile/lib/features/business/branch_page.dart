import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api/api_client.dart';
import '../../shared/category_art.dart';

/// Branch page: text and structure only. No image slots anywhere, by decision:
/// name, description, address, hours, services and prices, ratings.
class BranchPage extends ConsumerStatefulWidget {
  const BranchPage({super.key, required this.branchId});

  final String branchId;

  @override
  ConsumerState<BranchPage> createState() => _BranchPageState();
}

class _BranchPageState extends ConsumerState<BranchPage> {
  Map<String, dynamic>? _branch;
  List<dynamic> _services = const [];
  String? _error;
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final api = ref.read(apiClientProvider);
      final branch = await api.branch(widget.branchId);
      final services = await api.branchServices(widget.branchId);
      if (mounted) {
        setState(() {
          _branch = branch;
          _services = services;
          _loading = false;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _error = '$e';
          _loading = false;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) {
      return const Scaffold(body: Center(child: CircularProgressIndicator()));
    }
    if (_error != null || _branch == null) {
      return Scaffold(appBar: AppBar(title: const Text('الفرع')), body: Center(child: Text(_error ?? 'تعذر التحميل')));
    }

    final branch = _branch!;
    final categories = (branch['categories'] as List<dynamic>? ?? const []);
    final categoryCode = categories.isNotEmpty
        ? (categories.first as Map<String, dynamic>)['category']?['code'] as String?
        : null;
    final hours = (branch['workingHours'] as List<dynamic>? ?? const []);
    final rating = branch['rating'];

    return Scaffold(
      appBar: AppBar(title: Text('${branch['nameAr']}')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Center(
            child: (branch['business'] as Map<String, dynamic>?)?['avatarUrl'] != null
                ? ClipRRect(
                    borderRadius: BorderRadius.circular(18),
                    child: Image.network(
                      absoluteMediaUrl((branch['business'] as Map<String, dynamic>)['avatarUrl'] as String),
                      width: 120,
                      height: 120,
                      fit: BoxFit.cover,
                    ),
                  )
                : CategoryArt.categoryWidget(categoryCode, size: 120),
          ),
          const SizedBox(height: 12),
          Center(
            child: Text(
              '${branch['city']}${branch['area'] != null ? ' - ${branch['area']}' : ''}',
              style: Theme.of(context).textTheme.bodyMedium,
            ),
          ),
          const SizedBox(height: 4),
          Center(child: Text('${branch['addressLine']}', textAlign: TextAlign.center)),
          const SizedBox(height: 16),
          Card(
            child: ListTile(
              leading: const Icon(Icons.star_border),
              title: const Text('التقييم'),
              subtitle: Text(rating == null ? 'لا توجد تقييمات بعد' : '$rating'),
            ),
          ),
          const SizedBox(height: 8),
          Text('مواعيد العمل', style: Theme.of(context).textTheme.titleMedium),
          const SizedBox(height: 6),
          if (hours.isEmpty)
            const Text('لم تُحدد مواعيد بعد')
          else
            ...hours.map((h) {
              final day = (h as Map<String, dynamic>)['weekday'];
              return ListTile(
                dense: true,
                leading: const Icon(Icons.schedule),
                title: Text('يوم $day'),
                trailing: Text(h['isClosed'] == true ? 'مغلق' : '${h['opensAt']} - ${h['closesAt']}'),
              );
            }),
          const SizedBox(height: 8),
          Text('الخدمات والأسعار', style: Theme.of(context).textTheme.titleMedium),
          const SizedBox(height: 6),
          if (_services.isEmpty)
            const Text('لا توجد خدمات مضافة')
          else
            ..._services.map((s) {
              final service = s as Map<String, dynamic>;
              final price = service['priceEgp'];
              return ListTile(
                dense: true,
                leading: CategoryArt.serviceWidget('haircut'),
                title: Text('${service['nameAr']}'),
                subtitle: Text('${service['durationMinutes']} دقيقة'),
                trailing: Text(price == null ? 'السعر عند الفرع' : '$price جنيه'),
              );
            }),
        ],
      ),
    );
  }
}
