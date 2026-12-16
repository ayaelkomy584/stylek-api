import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/api/api_client.dart';
import '../../core/l10n/ar.dart';
import '../../shared/branch_tile.dart';
import '../../shared/unique_rows.dart';
import '../subscriptions/plans_gate.dart';
import '../../core/api/api_error.dart';
import '../../shared/error_view.dart';
import '../../shared/warming_view.dart';
import '../../core/theme/app_theme.dart';

class DiscoverPage extends ConsumerStatefulWidget {
  const DiscoverPage({super.key});

  @override
  ConsumerState<DiscoverPage> createState() => _DiscoverPageState();
}

class _DiscoverPageState extends ConsumerState<DiscoverPage> {
  final _query = TextEditingController();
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
    _runSearch();
  }

  bool _appliedEntryCategory = false;

  /// A category chip on home opens this screen with ?category=code, so the list
  /// arrives already filtered and the search field still works on top of it.
  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_appliedEntryCategory) return;
    _appliedEntryCategory = true;
    final entry = GoRouterState.of(context).uri.queryParameters['category'];
    if (entry != null && entry.isNotEmpty) {
      _category = entry;
      _runSearch();
    }
  }

  @override
  void dispose() {
    _query.dispose();
    super.dispose();
  }

  Future<void> _loadCategories() async {
    try {
      final categories = await ref.read(apiClientProvider).categories();
      if (mounted) setState(() => _categories = categories);
    } catch (_) {}
  }

  Future<void> _runSearch() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final res = await ref.read(apiClientProvider).publicBranches(
            q: _query.text.trim(),
            category: _category,
            sort: _sort,
            acceptingNow: _availableNow ? true : null,
            limit: 30,
          );
      // Listed by category, the same centre can arrive once per category it
      // holds; in one result list it is drawn once.
      final rows = uniqueBranches((res['data'] as List<dynamic>?) ?? const []);
      if (mounted) setState(() => _results = rows);
    } catch (e) {
      if (mounted) setState(() => _error = arabicError(e));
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
              controller: _query,
              textInputAction: TextInputAction.search,
              onSubmitted: (_) => _runSearch(),
              decoration: InputDecoration(
                hintText: Ar.searchHint,
                prefixIcon: const Icon(Icons.search),
                // A back arrow here read as "go forward" in an RTL field; a clear
                // button says what it does.
                suffixIcon: IconButton(
                  tooltip: 'مسح البحث',
                  icon: const Icon(Icons.close),
                  onPressed: () {
                    _query.clear();
                    _runSearch();
                  },
                ),
              ),
            ),
          ),
          // Four equal chips on one row at 390 wide. The old horizontal list
          // clipped «ميكب أرتيست» at the edge and the selected chip grew wider
          // than the others; selection is colour only now, and the label scales
          // down inside its box instead of being cut.
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
            child: Row(
              children: [
                for (var i = 0; i < _categories.take(4).length; i++) ...[
                  if (i > 0) const SizedBox(width: 6),
                  Expanded(
                    child: _CategoryChip(
                      label: '${(_categories[i] as Map<String, dynamic>)['nameAr']}',
                      selected: _category == (_categories[i] as Map<String, dynamic>)['code'],
                      onTap: () {
                        final code = (_categories[i] as Map<String, dynamic>)['code'] as String?;
                        setState(() => _category = _category == code ? null : code);
                        _runSearch();
                      },
                    ),
                  ),
                ],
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
                    DropdownMenuItem(value: 'rating', child: Text('الأعلى تقييمًا')),
                    DropdownMenuItem(value: 'price', child: Text('الأقل سعرًا')),
                    DropdownMenuItem(value: 'newest', child: Text('الأحدث')),
                  ],
                  onChanged: (value) {
                    setState(() => _sort = value ?? 'nearest');
                    _runSearch();
                  },
                ),
                const Spacer(),
                // متاح الآن keeps its job, moved next to the sort so the four
                // category chips can share one row evenly.
                FilterChip(
                  label: const Text(Ar.availableNow, style: TextStyle(fontSize: 11)),
                  selected: _availableNow,
                  showCheckmark: false,
                  visualDensity: VisualDensity.compact,
                  onSelected: (value) {
                    setState(() => _availableNow = value);
                    _runSearch();
                  },
                ),
                const SizedBox(width: 8),
                Text('${_results.length} نتيجة', style: Theme.of(context).textTheme.bodySmall),
              ],
            ),
          ),
          if (_loading && _results.isNotEmpty) const LinearProgressIndicator(),
          if (_error != null)
            Padding(
              padding: const EdgeInsets.all(16),
              child: ErrorView(message: _error!, onRetry: _runSearch),
            ),
          Expanded(
            child: _loading && _results.isEmpty
                ? const WarmingView()
                : ListView.separated(
                    itemCount: _results.length,
                    separatorBuilder: (_, __) => const Divider(height: 1),
                    itemBuilder: (context, index) {
                      final branch = _results[index] as Map<String, dynamic>;
                      return BranchTile(
                        branch: branch,
                        onTap: () => openBranch(context, '${branch['id']}'),
                      );
                    },
                  ),
          ),
        ],
      ),
    );
  }
}

/// One filter chip: fixed height, fixed width from its Expanded parent, and the
/// selected state shown by colour only so the row never reflows.
class _CategoryChip extends StatelessWidget {
  const _CategoryChip({required this.label, required this.selected, required this.onTap});

  final String label;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return InkWell(
      borderRadius: BorderRadius.circular(10),
      onTap: onTap,
      child: Container(
        height: 34,
        alignment: Alignment.center,
        decoration: BoxDecoration(
          color: selected ? kGold : kCard,
          borderRadius: BorderRadius.circular(10),
          border: Border.all(color: selected ? kGold : kTile),
        ),
        child: FittedBox(
          fit: BoxFit.scaleDown,
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 8),
            child: Text(
              label,
              maxLines: 1,
              style: TextStyle(
                fontSize: 12,
                fontWeight: selected ? FontWeight.w700 : FontWeight.w500,
                color: selected ? kPage : kText,
              ),
            ),
          ),
        ),
      ),
    );
  }
}
