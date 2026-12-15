import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../core/api/api_client.dart';
import '../features/subscriptions/plans_gate.dart';
import '../core/theme/app_theme.dart';

/// One card in the home ads strip. Every card is the same size whatever the ad
/// carries: a fixed 16:9 image band when there is a picture, and a text-only
/// card whose copy is centred in that same band when there is not, so a row
/// with both kinds lines up instead of stepping.
class AdCard extends StatelessWidget {
  const AdCard({super.key, required this.ad, required this.width});

  final Map<String, dynamic> ad;
  final double width;

  @override
  Widget build(BuildContext context) {
    final imageUrl = ad['imageUrl'] as String?;
    final title = '${ad['titleAr'] ?? ''}';
    final body = ad['bodyAr'] as String?;
    final branch = ad['branch'] as Map<String, dynamic>?;
    final business = ad['business'] as Map<String, dynamic>?;
    final venue = branch != null
        ? '${branch['nameAr'] ?? ''}'
        : (business != null ? '${business['nameAr'] ?? ''}' : '');

    final copy = Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: [
        Text(
          title,
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: TextStyle(fontSize: 14, fontWeight: FontWeight.w700, color: kText),
        ),
        if (body != null && body.isNotEmpty) ...[
          const SizedBox(height: 4),
          Text(
            body,
            maxLines: 2,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(fontSize: 12, height: 1.3, color: kMuted),
          ),
        ],
        if (venue.isNotEmpty) ...[
          const SizedBox(height: 6),
          Row(
            children: [
              Expanded(
                child: Text(
                  venue,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(fontSize: 12, color: kGold),
                ),
              ),
              // A quiet cue that the card opens the venue.
              Icon(Icons.chevron_left, size: 16, color: kGold),
            ],
          ),
        ],
      ],
    );

    return SizedBox(
      width: width,
      child: InkWell(
        borderRadius: BorderRadius.circular(14),
        onTap: () {
          if (branch != null && branch['id'] != null) {
            openBranch(context, '${branch['id']}');
          } else if (business != null && business['id'] != null) {
            // No public business page yet: the filtered search is the landing.
            context.push('/discover?q=${Uri.encodeComponent('${business['nameAr'] ?? ''}')}');
          }
        },
        child: Container(
          decoration: BoxDecoration(
            color: kTile,
            borderRadius: BorderRadius.circular(14),
            border: Border.all(color: kTile),
          ),
          clipBehavior: Clip.antiAlias,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            mainAxisSize: MainAxisSize.min,
            children: [
              if (imageUrl != null) ...[
                SizedBox(
                  height: 96,
                  child: Image.network(
                    absoluteMediaUrl(imageUrl),
                    fit: BoxFit.cover,
                    errorBuilder: (_, __, ___) => Container(
                      color: kTile,
                      padding: const EdgeInsets.fromLTRB(20, 8, 20, 8),
                      alignment: Alignment.centerRight,
                      child: copy,
                    ),
                  ),
                ),
                Padding(
                  padding: const EdgeInsets.fromLTRB(20, 8, 20, 12),
                  child: Align(alignment: Alignment.topRight, child: copy),
                ),
              ] else
                // No image: the card hugs its copy instead of standing as a tall
                // empty box next to an image card.
                Padding(
                  padding: const EdgeInsets.fromLTRB(20, 14, 20, 14),
                  child: Align(alignment: Alignment.topRight, child: copy),
                ),
            ],
          ),
        ),
      ),
    );
  }
}
