import 'package:flutter/material.dart';

import '../core/theme/app_theme.dart';

/// A business belongs to more than one category: a centre that does hair and
/// makeup shows up under both. These are the owner's own words for the picker,
/// used exactly as handed over.
const String kCategoriesHeading = 'أنواع النشاط';
const String kCategoriesHelper = 'اختار كل اللي بتشتغل فيه. المركز بيظهر للعميلة تحت كل نوع تختاره.';
const String kCategoriesEmpty = 'اختار نوع واحد على الأقل عشان المركز يظهر في البحث.';

/// The multi-select category chips, shared by the business profile and the
/// signup form so a centre is never created with one category and corrected
/// later.
///
/// The labels are the category names the API serves; nothing here invents one.
/// Chips wrap instead of scrolling: there are four at most, and a chip that is
/// half off the screen reads as broken rather than as scrollable.
class CategoryPicker extends StatelessWidget {
  const CategoryPicker({
    super.key,
    required this.categories,
    required this.selected,
    required this.onChanged,
    this.error,
  });

  /// Rows from GET /public/categories: each carries at least `code` and
  /// `nameAr`.
  final List<Map<String, dynamic>> categories;

  /// The codes the owner has chosen. More than one is the point of this widget.
  final Set<String> selected;

  final ValueChanged<Set<String>> onChanged;

  /// Shown under the chips when he tries to save with nothing chosen.
  final String? error;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(kCategoriesHeading, style: Theme.of(context).textTheme.titleMedium),
        const SizedBox(height: s4),
        Text(kCategoriesHelper, style: Theme.of(context).textTheme.bodySmall),
        const SizedBox(height: s11),
        Wrap(
          spacing: 6,
          runSpacing: 6,
          children: [
            for (final row in categories)
              _PickChip(
                label: '${row['nameAr'] ?? ''}',
                selected: selected.contains('${row['code']}'),
                onTap: () {
                  final code = '${row['code']}';
                  final next = Set<String>.from(selected);
                  if (!next.remove(code)) next.add(code);
                  onChanged(next);
                },
              ),
          ],
        ),
        if (error != null) ...[
          const SizedBox(height: s8),
          Text(error!, style: TextStyle(fontSize: 12, color: kError)),
        ],
      ],
    );
  }
}

/// The same chip the discover screen uses, so a category looks the same
/// wherever it is tapped: gold when chosen, card with a beige edge when not.
class _PickChip extends StatelessWidget {
  const _PickChip({required this.label, required this.selected, required this.onTap});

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
        // No alignment here: with one, a Container fills the width it is given
        // and every chip becomes a full-width bar instead of a chip that hugs
        // its own label.
        decoration: BoxDecoration(
          color: selected ? kGold : kCard,
          borderRadius: BorderRadius.circular(10),
          border: Border.all(color: selected ? kGold : kTileEdge),
        ),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 10),
          child: Center(
            widthFactor: 1,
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
