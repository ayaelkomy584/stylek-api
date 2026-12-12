import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/api/api_client.dart';
import '../../core/l10n/ar.dart';
import '../../shared/branch_tile.dart';
import '../../shared/category_art.dart';
import '../business/branch_page.dart';

class HomePage extends ConsumerStatefulWidget {
  const HomePage({super.key});

  @override
  ConsumerState<HomePage> createState() => _HomePageState();
}

class _HomePageState extends ConsumerState<HomePage> {
  Map<String, dynamic>? _home;
  List<dynamic> _categories = const [];
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final api = ref.read(apiClientProvider);
      final home = await api.publicHome();
      final categories = await api.categories();
      if (mounted) {
        setState(() {
          _home = home;
          _categories = categories;
        });
      }
    } catch (e) {
      if (mounted) setState(() => _error = '$e');
    }
  }

  List<dynamic> _section(String key) => (_home?[key] as List<dynamic>? ?? const []);

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text(Ar.appName)),
      body: RefreshIndicator(
        onRefresh: _load,
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            TextField(
              readOnly: true,
              onTap: () => GoRouter.of(context).go('/discover'),
              decoration: const InputDecoration(
                hintText: Ar.searchHint,
                prefixIcon: Icon(Icons.search),
              ),
            ),
            const SizedBox(height: 18),
            Text(Ar.nearby, style: Theme.of(context).textTheme.titleMedium),
            const SizedBox(height: 8),
            SizedBox(
              height: 104,
              child: ListView.separated(
                scrollDirection: Axis.horizontal,
                itemCount: _categories.length,
                separatorBuilder: (_, __) => const SizedBox(width: 10),
                itemBuilder: (context, index) {
                  final category = _categories[index] as Map<String, dynamic>;
                  return Container(
                    width: 92,
                    decoration: BoxDecoration(
                      color: Colors.white,
                      borderRadius: BorderRadius.circular(14),
                      border: Border.all(color: const Color(0xFFD5DBE4)),
                    ),
                    child: Column(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        CategoryArt.categoryWidget(category['code'] as String?, size: 48),
                        const SizedBox(height: 6),
                        Text('${category['nameAr']}', style: const TextStyle(fontSize: 12)),
                      ],
                    ),
                  );
                },
              ),
            ),
            if (_error != null) Padding(
              padding: const EdgeInsets.only(top: 12),
              child: Text(_error!, style: const TextStyle(color: Colors.red)),
            ),
            for (final section in [
              ('availableNow', Ar.availableNow),
              ('topRated', 'الأعلى تقييماً'),
              ('newest', 'أضيف حديثاً'),
            ])
              if (_section(section.$1).isNotEmpty) ...[
                const SizedBox(height: 18),
                Text(section.$2, style: Theme.of(context).textTheme.titleMedium),
                const SizedBox(height: 6),
                ..._section(section.$1).take(4).map(
                      (branch) => BranchTile(
                        branch: branch as Map<String, dynamic>,
                        onTap: () => Navigator.of(context).push(
                          MaterialPageRoute(builder: (_) => BranchPage(branchId: '${(branch)['id']}')),
                        ),
                      ),
                    ),
              ],
            if (_section('offers').isNotEmpty) ...[
              const SizedBox(height: 18),
              Text(Ar.offers, style: Theme.of(context).textTheme.titleMedium),
              ..._section('offers').map((offer) {
                final row = offer as Map<String, dynamic>;
                final branch = row['branch'] as Map<String, dynamic>?;
                return Card(
                  child: ListTile(
                    leading: const Icon(Icons.local_offer_outlined, color: Color(0xFFB68B2E)),
                    title: Text('${row['titleAr']}'),
                    subtitle: Text('${branch?['nameAr'] ?? ''}'),
                  ),
                );
              }),
            ],
          ],
        ),
      ),
    );
  }
}
