import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import '../core/theme/app_theme.dart';

/// Empty state: raised icon tile, one Arabic sentence and one way forward.
class EmptyView extends StatelessWidget {
  const EmptyView({super.key, required this.icon, required this.message, this.actionLabel = 'اكتشف المراكز', this.route = '/discover'});

  final IconData icon;
  final String message;
  final String actionLabel;
  final String route;

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(28),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              width: 92,
              height: 92,
              decoration: BoxDecoration(
                borderRadius: BorderRadius.circular(26),
                gradient: LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: [kTile, kTile]),
                border: Border.all(color: kTile),
                boxShadow: const [BoxShadow(color: Color(0x66000000), blurRadius: 22, offset: Offset(0, 10))],
              ),
              child: Icon(icon, size: 40, color: kGold),
            ),
            const SizedBox(height: 18),
            Text(message, textAlign: TextAlign.center, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600)),
            const SizedBox(height: 18),
            FilledButton(onPressed: () => context.push(route), child: Text(actionLabel)),
          ],
        ),
      ),
    );
  }
}
