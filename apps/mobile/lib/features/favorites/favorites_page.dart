import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api/api_client.dart';
import '../../core/l10n/ar.dart';
import '../../shared/branch_tile.dart';
import '../business/branch_page.dart';

class FavoritesPage extends ConsumerStatefulWidget {
  const FavoritesPage({super.key});

  @override
  ConsumerState<FavoritesPage> createState() => _FavoritesPageState();
}

class _FavoritesPageState extends ConsumerState<FavoritesPage> {
  List<dynamic> _rows = const [];
  String? _error;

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
      if (mounted) setState(() => _error = '$e');
    }
  }

  Future<void> _remove(String branchId) async {
    await ref.read(apiClientProvider).removeFavorite(branchId);
    await _load();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text(Ar.favorites)),
      body: _error != null
          ? Center(child: Text(_error!))
          : _rows.isEmpty
              ? const Center(child: Text(Ar.noFavorites))
              : ListView.separated(
                  itemCount: _rows.length,
                  separatorBuilder: (_, __) => const Divider(height: 1),
                  itemBuilder: (context, index) {
                    final branch = _rows[index] as Map<String, dynamic>;
                    return BranchTile(
                      branch: branch,
                      onTap: () => Navigator.of(context).push(
                        MaterialPageRoute(builder: (_) => BranchPage(branchId: '${branch['id']}')),
                      ),
                      trailing: IconButton(
                        icon: const Icon(Icons.favorite, color: Color(0xFFB68B2E)),
                        onPressed: () => _remove('${branch['id']}'),
                      ),
                    );
                  },
                ),
    );
  }
}
