import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../core/l10n/ar.dart';
import 'home_page.dart';

class HomeShell extends StatefulWidget {
  const HomeShell({super.key});

  @override
  State<HomeShell> createState() => _HomeShellState();
}

class _HomeShellState extends State<HomeShell> {
  int _index = 0;

  static const _paths = ['/', '/discover', '/bookings', '/favorites', '/account'];

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: IndexedStack(
        index: _index,
        children: const [
          HomePage(),
          PlaceholderTab(title: Ar.discover, icon: Icons.explore_outlined),
          PlaceholderTab(title: Ar.bookings, icon: Icons.event_note_outlined),
          PlaceholderTab(title: Ar.favorites, icon: Icons.favorite_border),
          PlaceholderTab(title: Ar.account, icon: Icons.person_outline),
        ],
      ),
      bottomNavigationBar: NavigationBar(
        selectedIndex: _index,
        onDestinationSelected: (value) {
          setState(() => _index = value);
          context.go(_paths[value]);
        },
        destinations: const [
          NavigationDestination(icon: Icon(Icons.home_outlined), selectedIcon: Icon(Icons.home), label: Ar.home),
          NavigationDestination(icon: Icon(Icons.explore_outlined), label: Ar.discover),
          NavigationDestination(icon: Icon(Icons.event_note_outlined), label: Ar.bookings),
          NavigationDestination(icon: Icon(Icons.favorite_border), label: Ar.favorites),
          NavigationDestination(icon: Icon(Icons.person_outline), label: Ar.account),
        ],
      ),
    );
  }
}

class PlaceholderTab extends StatelessWidget {
  const PlaceholderTab({super.key, required this.title, required this.icon});

  final String title;
  final IconData icon;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: Text(title)),
      body: Center(
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(icon, size: 56, color: const Color(0xFF12305C)),
            const SizedBox(height: 12),
            Text(Ar.comingSoon, style: Theme.of(context).textTheme.bodyMedium),
          ],
        ),
      ),
    );
  }
}
