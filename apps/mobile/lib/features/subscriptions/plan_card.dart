import 'package:flutter/material.dart';

import '../../shared/money.dart';
import '../../core/theme/app_theme.dart';

/// One subscription plan, drawn the same wherever it appears: the first-open
/// sheet, the plans page and the subscription screen.
///
/// Every number is the server's: the payable price is what he pays today and
/// the monthly figure is the server's own for that same price. The app never
/// divides a price by the months, because a figure it computed itself could
/// disagree with the one the account is charged.
class PlanCard extends StatelessWidget {
  const PlanCard({super.key, required this.plan, this.compact = true});

  final Map<String, dynamic> plan;
  final bool compact;

  @override
  Widget build(BuildContext context) {
    // The server names the amount he pays payableEgp; priceEgp is the list
    // price beside it. Reading the old name showed a centre on 199 the 299.
    final payable = (plan['payableEgp'] as num?) ??
        (plan['payablePriceEgp'] as num?) ??
        (plan['priceEgp'] as num?) ??
        0;
    final listPrice = (plan['priceEgp'] as num?) ?? payable;
    final perMonth = plan['payableMonthlyEquivalentEgp'] ?? payable;
    final best = plan['isBestValue'] == true;
    return Container(
      margin: const EdgeInsets.only(bottom: 10),
      padding: EdgeInsets.fromLTRB(compact ? 14 : 16, compact ? 12 : 14, compact ? 14 : 16, compact ? 14 : 16),
      decoration: BoxDecoration(
        gradient: LinearGradient(
          begin: Alignment.topRight,
          end: Alignment.bottomLeft,
          colors: [kTile, kPage],
        ),
        borderRadius: BorderRadius.circular(compact ? 14 : 16),
        border: Border.all(color: best ? kGold : kTile),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Text(
                '${plan['nameAr'] ?? ''}',
                style: TextStyle(fontSize: compact ? 16 : 17, fontWeight: FontWeight.w600),
              ),
              const Spacer(),
              if (best)
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 3),
                  decoration: BoxDecoration(color: kGold, borderRadius: BorderRadius.circular(20)),
                  child: Text(
                    'الأوفر',
                    style: TextStyle(fontSize: 11, color: kPage, fontWeight: FontWeight.w700),
                  ),
                ),
            ],
          ),
          SizedBox(height: compact ? 8 : 10),
          Row(
            crossAxisAlignment: CrossAxisAlignment.end,
            children: [
              Text(moneyLabel(payable), style: TextStyle(fontSize: compact ? 24 : 26, fontWeight: FontWeight.w700)),
              const SizedBox(width: 4),
              Padding(
                padding: EdgeInsets.only(bottom: compact ? 4 : 5),
                child: Text('جنيه', style: TextStyle(fontSize: 12, color: kMuted)),
              ),
              if (listPrice > payable) ...[
                const SizedBox(width: 10),
                Padding(
                  padding: EdgeInsets.only(bottom: compact ? 4 : 5),
                  child: Text(
                    moneyLabel(listPrice),
                    style: TextStyle(fontSize: 13, color: kMutedFaint, decoration: TextDecoration.lineThrough),
                  ),
                ),
              ],
            ],
          ),
          const SizedBox(height: 4),
          Text(
            'يعني شهريًا ${moneyLabel(perMonth)} جنيه',
            style: TextStyle(fontSize: 12, color: kMuted),
          ),
        ],
      ),
    );
  }
}
