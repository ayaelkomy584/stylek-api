import 'package:flutter/material.dart';
import '../../shared/empty_view.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api/api_client.dart';
import '../../core/l10n/ar.dart';
import '../../shared/branch_tile.dart';
import '../../shared/error_view.dart';
import '../../shared/warming_view.dart';
import '../subscriptions/plans_gate.dart';
import '../../core/api/api_error.dart';
import '../../core/theme/app_theme.dart';

class FavoritesPage extends ConsumerStatefulWidget {
  const FavoritesPage({super.key});

  @override
  ConsumerState<FavoritesPage> createState() => _FavoritesPageState();
}

class _FavoritesPageState extends ConsumerState<FavoritesPage> {
  List<dynamic> _rows = const [];
  String? _error;
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final rows = await ref.read(apiClientProvider).favorites();
      if (mounted) setState(() => _rows = rows);
    } catch (e) {
      if (mounted) setState(() => _error = arabicError(e));
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _remove(String branchId) async {
    await ref.read(apiClientProvider).removeFavorite(branchId);
    await _load();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text(Ar.favorites), automaticallyImplyLeading: false),
      body: _error != null
          ? ErrorView(message: _error!, onRetry: _load)
          : _loading
              ? const WarmingView()
              : _rows.isEmpty
              ? const EmptyView(icon: Icons.favorite_border, message: Ar.noFavorites)
              : ListView.separated(
                  itemCount: _rows.length,
                  separatorBuilder: (_, __) => const Divider(height: 1),
                  itemBuilder: (context, index) {
                    final branch = _rows[index] as Map<String, dynamic>;
                    return BranchTile(
                      branch: branch,
                      onTap: () => openBranch(context, '${branch['id']}'),
                      trailing: IconButton(
                        icon: Icon(Icons.favorite, color: kGold),
                        onPressed: () => _remove('${branch['id']}'),
                      ),
                    );
                  },
                ),
    );
  }
}
