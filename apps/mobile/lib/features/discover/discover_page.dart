import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api/api_client.dart';
import '../../core/l10n/ar.dart';
import '../../shared/branch_tile.dart';
import '../business/branch_page.dart';

class DiscoverPage extends ConsumerStatefulWidget {
  const DiscoverPage({super.key});

  @override
  ConsumerState<DiscoverPage> createState() => _DiscoverPageState();
}

class _DiscoverPageState extends ConsumerState<DiscoverPage> {
  final _search = TextEditingController();
  List<dynamic> _results = const [];
  List<dynamic> _categories = const [];
  String? _category;
  String _sort = 'nearest';
  bool _availableNow = false;
  String? _error;
  bool _loading = false;

  @override
  void initState() {
    super.initState();
    _loadCategories();
    _search();
  }

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  Future<void> _loadCategories() async {
    try {
      final categories = await ref.read(apiClientProvider).categories();
      if (mounted) setState(() => _categories = categories);
    } catch (_) {}
  }

  Future<void> _search() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final res = await ref.read(apiClientProvider).publicBranches(
            q: _search.text.trim(),
            category: _category,
            sort: _sort,
            acceptingNow: _availableNow ? true : null,
            limit: 30,
          );
      if (mounted) setState(() => _results = (res['data'] as List<dynamic>?) ?? const []);
    } catch (e) {
      if (mounted) setState(() => _error = '$e');
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text(Ar.discover)),
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 6),
            child: TextField(
              controller: _search,
              textInputAction: TextInputAction.search,
              onSubmitted: (_) => _search(),
              decoration: InputDecoration(
                hintText: Ar.searchHint,
                prefixIcon: const Icon(Icons.search),
                suffixIcon: IconButton(icon: const Icon(Icons.arrow_back), onPressed: _search),
              ),
            ),
          ),
          SizedBox(
            height: 44,
            child: ListView(
              scrollDirection: Axis.horizontal,
              padding: const EdgeInsets.symmetric(horizontal: 12),
              children: [
                for (final category in _categories)
                  Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 4),
                    child: ChoiceChip(
                      label: Text('${(category as Map<String, dynamic>)['nameAr']}'),
                      selected: _category == category['code'],
                      onSelected: (selected) {
                        setState(() => _category = selected ? category['code'] as String : null);
                        _search();
                      },
                    ),
                  ),
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 4),
                  child: FilterChip(
                    label: const Text(Ar.availableNow),
                    selected: _availableNow,
                    onSelected: (value) {
                      setState(() => _availableNow = value);
                      _search();
                    },
                  ),
                ),
              ],
            ),
          ),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
            child: Row(
              children: [
                const Text('ترتيب:'),
                const SizedBox(width: 8),
                DropdownButton<String>(
                  value: _sort,
                  items: const [
                    DropdownMenuItem(value: 'nearest', child: Text('الأقرب')),
                    DropdownMenuItem(value: 'rating', child: Text('الأعلى تقييماً')),
                    DropdownMenuItem(value: 'price', child: Text('الأقل سعراً')),
                    DropdownMenuItem(value: 'newest', child: Text('الأحدث')),
                  ],
                  onChanged: (value) {
                    setState(() => _sort = value ?? 'nearest');
                    _search();
                  },
                ),
                const Spacer(),
                Text('${_results.length} نتيجة', style: Theme.of(context).textTheme.bodySmall),
              ],
            ),
          ),
          if (_loading) const LinearProgressIndicator(),
          if (_error != null) Padding(
            padding: const EdgeInsets.all(16),
            child: Text(_error!, style: const TextStyle(color: Colors.red)),
          ),
          Expanded(
            child: ListView.separated(
              itemCount: _results.length,
              separatorBuilder: (_, __) => const Divider(height: 1),
              itemBuilder: (context, index) {
                final branch = _results[index] as Map<String, dynamic>;
                return BranchTile(
                  branch: branch,
                  onTap: () => Navigator.of(context).push(
                    MaterialPageRoute(builder: (_) => BranchPage(branchId: '${branch['id']}')),
                  ),
                );
              },
            ),
          ),
        ],
      ),
    );
  }
}
