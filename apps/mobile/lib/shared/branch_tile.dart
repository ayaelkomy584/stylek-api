import 'package:flutter/material.dart';

import '../core/api/api_client.dart';
import 'category_art.dart';
import '../core/theme/app_theme.dart';

/// Seed rows carry this prefix on both the branch name and the business name,
/// which made a card print it twice. Cards strip it and print it once, small.
const _demoMark = '[بيانات تجريبية]';

/// The phone may only give an approximate fix, so the label says so and never
/// pretends to metres.
String _distanceLine(Object raw) {
  final km = raw is num ? raw.toDouble() : double.tryParse('$raw');
  if (km == null) return '';
  if (km < 1) return 'أقرب من كيلو';
  final rounded = km.toStringAsFixed(1);
  final text = rounded.endsWith('.0') ? rounded.substring(0, rounded.length - 2) : rounded;
  return 'على بعد $text كم تقريبًا';
}

String _clean(Object? raw) {
  final text = (raw ?? '').toString().trim();
  return text.startsWith(_demoMark) ? text.substring(_demoMark.length).trim() : text;
}

/// One branch row used by home, discover and favourites. The avatar wins when
/// the business has one, otherwise the category vector keeps the layout stable.
class BranchTile extends StatelessWidget {
  const BranchTile({super.key, required this.branch, this.onTap, this.trailing});

  final Map<String, dynamic> branch;
  final VoidCallback? onTap;
  final Widget? trailing;

  @override
  Widget build(BuildContext context) {
    final categories = (branch['categories'] as List<dynamic>? ?? const []);
    final code = categories.isNotEmpty ? (categories.first as Map<String, dynamic>)['code'] as String? : null;
    final avatarUrl = branch['avatarUrl'] as String?;
    final rating = branch['ratingAverage'];
    final distance = branch['distanceKm'];
    final price = branch['minPriceEgp'];

    // An empty avatar must still look deliberate: the category vector sits on a pale tile.
    final fallback = Container(
      width: 44,
      height: 44,
      decoration: BoxDecoration(color: kTile, borderRadius: BorderRadius.circular(10)),
      alignment: Alignment.center,
      child: CategoryArt.categoryWidget(code, size: 30),
    );

    final available = branch['acceptingBookings'] == true;
    final name = _clean(branch['nameAr']);
    final address = _clean(branch['addressLine']);
    final businessName = _clean(branch['businessName']);
    final isDemo = '${branch['nameAr']}'.contains(_demoMark) || '${branch['businessName']}'.contains(_demoMark);

    return ListTile(
      onTap: onTap,
      leading: avatarUrl == null
          ? fallback
          : ClipRRect(
              borderRadius: BorderRadius.circular(10),
              child: Image.network(
                absoluteMediaUrl(avatarUrl),
                width: 44,
                height: 44,
                fit: BoxFit.cover,
                errorBuilder: (_, __, ___) => fallback,
              ),
            ),
      title: Text(name),
      // The demo mark is a tag of its own, not part of the name: inline it read
      // as if the branch were called that.
      subtitle: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisSize: MainAxisSize.min,
        children: [
          if (isDemo)
            Container(
              margin: const EdgeInsets.only(top: 2, bottom: 3),
              padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
              decoration: BoxDecoration(
                color: kTile,
                borderRadius: BorderRadius.circular(6),
                border: Border.all(color: kTileEdge),
              ),
              child: Text(
                _demoMark,
                style: TextStyle(fontSize: 10, color: kMuted),
              ),
            ),
          // Where the branch is, before what it costs: with three branches of
          // one centre in a list, the address is how a person tells them apart.
          if (address.isNotEmpty)
            Padding(
              padding: const EdgeInsets.only(top: 2),
              child: Text(
                address,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(fontSize: 12, color: kMuted),
              ),
            ),
          Text(
            [
              businessName,
              if (rating != null) '★ ${rating.toString()} (${branch['ratingCount']})',
              if (price != null) 'من ${price.toString()} جنيه',
              if (distance != null) _distanceLine(distance),
            ].where((part) => part.isNotEmpty).join(' • '),
            maxLines: 2,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(fontSize: 13, color: kMuted),
          ),
        ],
      ),
      trailing: trailing ??
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
            decoration: BoxDecoration(
              color: available ? kTile : kTile,
              borderRadius: BorderRadius.circular(999),
            ),
            child: Text(
              available ? 'متاح الآن' : 'مقفول',
              style: TextStyle(
                fontSize: 12,
                color: available ? kGoldLight : kMuted,
              ),
            ),
          ),
    );
  }
}
