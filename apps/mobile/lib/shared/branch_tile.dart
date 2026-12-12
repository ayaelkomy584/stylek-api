import 'package:flutter/material.dart';

import '../core/api/api_client.dart';
import 'category_art.dart';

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

    return ListTile(
      onTap: onTap,
      leading: avatarUrl == null
          ? CategoryArt.categoryWidget(code, size: 44)
          : ClipRRect(
              borderRadius: BorderRadius.circular(10),
              child: Image.network(absoluteMediaUrl(avatarUrl), width: 44, height: 44, fit: BoxFit.cover),
            ),
      title: Text('${branch['nameAr']}'),
      subtitle: Text([
        '${branch['businessName'] ?? ''}',
        '${branch['city'] ?? ''}${branch['area'] != null ? ' - ${branch['area']}' : ''}',
        if (rating != null) '★ ${rating.toString()} (${branch['ratingCount']})' else 'لا تقييمات بعد',
        if (price != null) 'من ${price.toString()} جنيه',
        if (distance != null) '${distance.toString()} كم',
      ].where((part) => part.isNotEmpty).join(' • ')),
      trailing: trailing ?? (branch['acceptingBookings'] == true
          ? const Icon(Icons.check_circle_outline, color: Color(0xFFB68B2E))
          : const Icon(Icons.pause_circle_outline)),
    );
  }
}
