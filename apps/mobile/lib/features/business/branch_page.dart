import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../core/api/api_client.dart';
import '../../shared/category_art.dart';
import '../../shared/social_glyphs.dart';
import '../../core/api/api_error.dart';
import '../../shared/error_view.dart';
import '../../shared/warming_view.dart';
import '../bookings/book_page.dart';
import '../../core/theme/app_theme.dart';

/// Branch page: text and structure only. No image slots anywhere, by decision:
/// name, description, address, hours, services and prices, ratings.
class BranchPage extends ConsumerStatefulWidget {
  const BranchPage({super.key, required this.branchId, this.teaser = false});

  final String branchId;

  /// A guest sees the teaser only: name, category, area, address and rating.
  /// Working hours, services and prices stay behind the gate.
  final bool teaser;

  @override
  ConsumerState<BranchPage> createState() => _BranchPageState();
}

class _BranchPageState extends ConsumerState<BranchPage> {
  /// Which photo the gallery is on, for the dots under it.
  int _photoPage = 0;
  static const _weekdayAr = {
    0: 'الأحد',
    1: 'الاثنين',
    2: 'الثلاثاء',
    3: 'الأربعاء',
    4: 'الخميس',
    5: 'الجمعة',
    6: 'السبت',
  };

  Map<String, dynamic>? _branch;
  /// The same centre's other branches, so one centre with three doors does not
  /// look like three separate shops.
  List<Map<String, dynamic>> _siblings = const [];
  List<dynamic> _services = const [];
  Map<String, String> _categoryNames = const {};
  String? _error;
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final api = ref.read(apiClientProvider);
      final branch = await api.branch(widget.branchId);
      var siblings = <Map<String, dynamic>>[];
      try {
        final all = await api.publicBranches(limit: 50);
        final rows = (all['data'] as List<dynamic>?) ?? const [];
        siblings = [
          for (final row in rows)
            if (row is Map<String, dynamic> &&
                '${row['businessId']}' == '${branch['businessId']}' &&
                '${row['id']}' != widget.branchId)
              row,
        ];
      } catch (_) {
        // The branch page is still the branch page without them.
      }
      final services = widget.teaser ? const <dynamic>[] : await api.branchServices(widget.branchId);
      // Each service row carries only a categoryId; the names live in
      // /public/categories, so the list can be grouped without a new endpoint.
      var names = <String, String>{};
      try {
        final categories = await api.categories();
        names = {
          for (final category in categories)
            if (category is Map<String, dynamic>) '${category['id']}': '${category['nameAr'] ?? ''}',
        };
      } catch (_) {
        // No names: the list stays flat rather than inventing headings.
      }
      if (mounted) {
        setState(() {
          _branch = branch;
          _siblings = siblings;
          _services = services;
          _categoryNames = names;
          _loading = false;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _error = arabicError(e);
          _loading = false;
        });
      }
    }
  }

  /// The shop itself, swipeable, with dots when there is more than one. Two
  /// hundred pixels keeps the name, area, address and phone on the first screen
  /// of a 390-wide phone.
  Widget _gallery(List<String> photos) {
    final page = _photoPage >= photos.length ? 0 : _photoPage;
    return Column(
      children: [
        SizedBox(
          height: 200,
          child: PageView.builder(
            itemCount: photos.length,
            onPageChanged: (index) => setState(() => _photoPage = index),
            itemBuilder: (context, index) => ClipRRect(
              borderRadius: BorderRadius.circular(18),
              child: Image.network(
                absoluteMediaUrl(photos[index]),
                width: double.infinity,
                height: 200,
                fit: BoxFit.cover,
                errorBuilder: (_, __, ___) => Container(color: kTile),
              ),
            ),
          ),
        ),
        if (photos.length > 1) ...[
          const SizedBox(height: 8),
          Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              for (var i = 0; i < photos.length; i++)
                Container(
                  margin: const EdgeInsets.symmetric(horizontal: 3),
                  width: 7,
                  height: 7,
                  decoration: BoxDecoration(
                    shape: BoxShape.circle,
                    color: i == page ? kGold : kGoldLine,
                  ),
                ),
            ],
          ),
        ],
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) {
      return const Scaffold(body: WarmingView());
    }
    if (_error != null || _branch == null) {
      return Scaffold(
        appBar: AppBar(title: const Text('الفرع')),
        body: ErrorView(message: _error ?? 'تعذر تحميل الفرع', onRetry: _load),
      );
    }

    final branch = _branch!;
    final categories = (branch['categories'] as List<dynamic>? ?? const []);
    // Live API returns categories as flat {code, nameAr}; older shape nested them
    // under 'category'. Read both. The hero follows the branch's own services
    // (via their iconCode), with the first linked category as the fallback.
    Map<String, dynamic> flat(dynamic c) {
      final m = c as Map<String, dynamic>;
      return (m['category'] as Map<String, dynamic>?) ?? m;
    }
    const iconToCategory = {
      'haircut': 'barber', 'beard': 'barber', 'shave': 'barber', 'fade': 'barber', 'kids_cut': 'barber',
      'head_massage': 'barber', 'hair_wash': 'barber', 'mustache': 'barber',
      'blowdry': 'women_salon', 'cut_women': 'women_salon', 'color': 'women_salon', 'highlights': 'women_salon',
      'keratin': 'women_salon', 'perm': 'women_salon', 'bridal_style': 'women_salon', 'hair_treatment': 'women_salon',
      'makeup_day': 'makeup', 'bridal_makeup': 'makeup', 'lashes': 'makeup', 'brows': 'makeup', 'nails': 'makeup',
      'skin_cleansing': 'care', 'moisturize': 'care', 'wax': 'care', 'massage': 'care', 'laser': 'care',
    };
    final svcList = (branch['services'] as List<dynamic>? ?? const []);
    final counts = <String, int>{};
    for (final sv in svcList) {
      final code = iconToCategory[(sv as Map<String, dynamic>)['iconCode'] as String?];
      if (code != null) counts[code] = (counts[code] ?? 0) + 1;
    }
    Map<String, dynamic>? firstCategory = categories.isNotEmpty ? flat(categories.first) : null;
    if (counts.isNotEmpty) {
      final top = (counts.entries.toList()..sort((x, y) => y.value.compareTo(x.value))).first.key;
      for (final c in categories) {
        if (flat(c)['code'] == top) {
          firstCategory = flat(c);
          break;
        }
      }
      firstCategory ??= {'code': top, 'nameAr': null};
    }
    final categoryCode = firstCategory?['code'] as String?;
    final categoryName = firstCategory?['nameAr'] as String?;
    final hours = (branch['workingHours'] as List<dynamic>? ?? const []);
    final rating = branch['rating'];
    // The centre's own block: its name, the phone behind the call glyph, and
    // the links it filled in. The links are on the profile only, never on a
    // list row or the home payload, which is the server's decision.
    final businessBlock = (branch['business'] as Map<String, dynamic>?) ?? const <String, dynamic>{};
    final businessName = '${branch['businessName'] ?? ''}'.trim();
    final businessPhone = '${businessBlock['phone'] ?? ''}'.trim();
    // The branch's own number when it has one: the phone that rings in that
    // branch, not the one at the centre's head office.
    final branchPhone = '${branch['phone'] ?? ''}'.trim();
    final callPhone = branchPhone.isNotEmpty ? branchPhone : businessPhone;
    final socials = (businessBlock['socials'] as Map<String, dynamic>?) ?? const <String, dynamic>{};
    // The shop photos the centre uploaded, in its own order.
    final photos = [
      for (final row in (branch['photos'] as List<dynamic>? ?? const []))
        if (row is Map && '${row['url'] ?? ''}'.isNotEmpty) '${row['url']}',
    ];
    // The logo is a badge beside the name, not the hero: the shop itself is
    // what a customer is deciding about.
    final logoUrl = (businessBlock['avatarUrl'] ?? branch['avatarUrl']) as String?;

    return Scaffold(
      appBar: AppBar(title: Text('${branch['nameAr']}')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          if (photos.isNotEmpty)
            _gallery(photos)
          else
            Center(
            child: Container(
                    width: 150,
                    height: 150,
                    decoration: BoxDecoration(
                      borderRadius: BorderRadius.circular(34),
                      gradient: LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: [kTile, kTile]),
                      border: Border.all(color: kTile),
                      boxShadow: const [BoxShadow(color: Color(0x66000000), blurRadius: 26, offset: Offset(0, 12))],
                    ),
                    child: Center(child: CategoryArt.categoryWidget(categoryCode, size: 96)),
                  ),
            ),
          if (businessName.isNotEmpty || logoUrl != null) ...[
            const SizedBox(height: s12),
            Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                if (logoUrl != null) ...[
                  ClipRRect(
                    borderRadius: BorderRadius.circular(40),
                    child: Image.network(
                      absoluteMediaUrl(logoUrl),
                      width: 34,
                      height: 34,
                      fit: BoxFit.cover,
                      errorBuilder: (_, __, ___) => const SizedBox(width: 34, height: 34),
                    ),
                  ),
                  const SizedBox(width: 8),
                ],
                Flexible(
                  child: Text(
                    businessName,
                    textAlign: TextAlign.center,
                    style: Theme.of(context).textTheme.titleMedium,
                  ),
                ),
              ],
            ),
          ],
          if (categoryName != null) ...[
            const SizedBox(height: 6),
            Center(
              child: Text(
                categoryName,
                style: Theme.of(context).textTheme.titleSmall?.copyWith(color: kText),
              ),
            ),
          ],
          const SizedBox(height: 12),
          Center(
            child: Text(
              '${branch['city']}${branch['area'] != null ? ' - ${branch['area']}' : ''}',
              style: Theme.of(context).textTheme.bodyMedium,
            ),
          ),
          const SizedBox(height: 4),
          Center(child: Text('${branch['addressLine']}', textAlign: TextAlign.center)),
          if (branchPhone.isNotEmpty) ...[
            const SizedBox(height: 6),
            Center(
              child: Directionality(
                textDirection: TextDirection.ltr,
                child: Text(branchPhone, style: Theme.of(context).textTheme.bodyMedium),
              ),
            ),
          ],

          ..._socialRow(socials, callPhone),
          const SizedBox(height: 16),
          Card(
            child: ListTile(
              leading: const Icon(Icons.star_border),
              title: const Text('التقييم'),
              subtitle: Text(rating == null ? 'لا توجد تقييمات بعد' : '$rating'),
            ),
          ),
          if (widget.teaser) ...[
            const SizedBox(height: 18),
            // A dim skeleton where hours and services sit for a signed-in
            // customer: the guest sees there is content behind the lock
            // instead of a black void, and none of it is real data.
            _skeletonBar(120, 14),
            _skeletonBar(),
            _skeletonBar(),
            _skeletonBar(),
            _skeletonBar(),
            _skeletonBar(),
            _skeletonBar(96, 14),
            _skeletonBar(),
            _skeletonBar(),
            _skeletonBar(),
          ],
          if (!widget.teaser) ...[
          const SizedBox(height: 8),
          Text('مواعيد العمل', style: Theme.of(context).textTheme.titleMedium),
          const SizedBox(height: 6),
          if (hours.isEmpty)
            const Text('لم تُحدد مواعيد بعد')
          else
            ...hours.map((h) {
              final day = (h as Map<String, dynamic>)['weekday'];
              return ListTile(
                dense: true,
                leading: const Icon(Icons.schedule),
                title: Text(_weekdayAr[day] ?? 'يوم $day'),
                // "من ... لـ ..." reads right in Arabic; a bare "10:00 - 23:00"
                // gets reordered by the bidi algorithm and looks reversed.
                trailing: Text(h['isClosed'] == true ? 'مغلق' : 'من ${h['opensAt']} إلى ${h['closesAt']}'),
              );
            }),
          const SizedBox(height: 8),
          Text('الخدمات والأسعار', style: Theme.of(context).textTheme.titleMedium),
          const SizedBox(height: 6),
          if (_services.isEmpty)
            const Text('لا توجد خدمات مضافة')
          else
            for (final group in _groupedServices()) ...[
              Padding(
                padding: const EdgeInsets.only(top: 12, bottom: 2),
                child: Text(group.$1, style: TextStyle(fontSize: 13, color: kGold)),
              ),
              for (final s in group.$2) _serviceTile(s as Map<String, dynamic>),
            ],
          ],
          ..._siblingsRow(),
        ],
      ),
    );
  }

  /// The centre's other branches as short chips at the bottom of the page: one
  /// tap moves to the sibling instead of going back to the list to find it.
  List<Widget> _siblingsRow() {
    if (_siblings.isEmpty) return const [];
    return [
      const SizedBox(height: s16),
      const Divider(),
      const SizedBox(height: s8),
      Wrap(
        spacing: 8,
        runSpacing: 8,
        children: [
          for (final sibling in _siblings)
            OutlinedButton(
              onPressed: () => context.push('/branch/${sibling['id']}'),
              child: Text(
                '${sibling['nameAr'] ?? ''}'.replaceAll('[بيانات تجريبية]', '').trim(),
                style: const TextStyle(fontSize: 13),
              ),
            ),
        ],
      ),
    ];
  }

  Widget _skeletonBar([double? width, double height = 18]) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: Container(
        height: height,
        width: width ?? double.infinity,
        decoration: BoxDecoration(
          color: const Color(0xFF2B241C),
          borderRadius: BorderRadius.circular(6),
        ),
      ),
    );
  }

  /// Services grouped under their category name, in the order the branch lists
  /// its categories; a service whose category is unknown goes under a flat tail.
  List<(String, List<dynamic>)> _groupedServices() {
    final order = <String>[];
    final byId = <String, List<dynamic>>{};
    for (final raw in _services) {
      final service = raw as Map<String, dynamic>;
      final id = '${service['categoryId'] ?? ''}';
      if (!byId.containsKey(id)) {
        byId[id] = [];
        order.add(id);
      }
      byId[id]!.add(service);
    }
    final groups = <(String, List<dynamic>)>[];
    for (final id in order) {
      final name = _categoryNames[id];
      if (name == null || name.isEmpty) continue;
      groups.add((name, byId[id]!));
    }
    // Anything without a known category name is still listed, at the end.
    final leftovers = [
      for (final id in order)
        if ((_categoryNames[id] ?? '').isEmpty) ...byId[id]!,
    ];
    if (leftovers.isNotEmpty) groups.add(('خدمات أخرى', leftovers));
    return groups;
  }

  Widget _serviceTile(Map<String, dynamic> service) {
    final price = service['priceEgp'];
    return ListTile(
      dense: true,
      leading: CategoryArt.serviceWidget(service['iconCode'] as String?),
      title: Text('${service['nameAr']}'),
      subtitle: Text([
        '${service['durationMinutes']} دقيقة',
        if (service['depositType'] == 'fixed' && service['depositValue'] != null)
          'عربون ${service['depositValue']} جنيه',
        if (service['depositType'] == 'percent' && service['depositValue'] != null)
          'عربون ${service['depositValue']}٪',
      ].join(' • ')),
      trailing: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(price == null ? 'السعر عند الفرع' : '$price جنيه'),
          const SizedBox(width: 8),
          const Icon(Icons.chevron_left, size: 18),
        ],
      ),
      // A branch that has stopped taking bookings must not open the booking
      // screen at all: the owner has been told he is closed.
      onTap: () {
        if (_branch?['acceptingBookings'] != true) {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(content: Text('الحجوزات مقفولة دلوقتي في الفرع ده.')),
          );
          return;
        }
        Navigator.of(context).push(
        MaterialPageRoute<void>(
          builder: (_) => BookPage(
            branchId: widget.branchId,
            serviceId: '${service['id']}',
            serviceName: '${service['nameAr']}',
            depositNote: service['depositType'] == 'fixed' && service['depositValue'] != null
                ? 'عربون ${service['depositValue']} جنيه'
                : service['depositType'] == 'percent' && service['depositValue'] != null
                    ? 'عربون ${service['depositValue']}٪'
                    : null,
          ),
        ),
        );
      },
    );
  }

  /// A centre types either the whole link or just the name it signs in with, and
  /// both have to end up as one link the phone can open.
  String _linkFor(String raw, String host, {bool at = false}) {
    final value = raw.trim();
    if (value.isEmpty) return '';
    if (value.startsWith('http://') || value.startsWith('https://')) return value;
    final handle = value.startsWith('@') ? value.substring(1) : value;
    return 'https://$host/${at ? '@' : ''}$handle';
  }

  /// واتساب is a number, never a link: the plus and any spacing go away and the
  /// digits are handed to wa.me, the one shape the app opens.
  String _whatsappLink(String raw) {
    final digits = raw.replaceAll(RegExp(r'[^0-9]'), '');
    return digits.isEmpty ? '' : 'https://wa.me/$digits';
  }

  Future<void> _open(String url) async {
    final uri = Uri.parse(url);
    if (await canLaunchUrl(uri)) {
      await launchUrl(uri, mode: LaunchMode.externalApplication);
    }
  }

  /// The centre's links under its name, in one row, the call glyph last. Only
  /// what the centre filled is drawn, and with nothing filled the row is not
  /// there at all: no empty placeholders, no gaps.
  List<Widget> _socialRow(Map<String, dynamic> socials, String phone) {
    final entries = <(SocialGlyph, String, String)>[
      (SocialGlyph.facebook, 'فيسبوك', _linkFor('${socials['facebook'] ?? ''}', 'facebook.com')),
      (SocialGlyph.instagram, 'إنستجرام', _linkFor('${socials['instagram'] ?? ''}', 'instagram.com')),
      (SocialGlyph.tiktok, 'تيك توك', _linkFor('${socials['tiktok'] ?? ''}', 'tiktok.com', at: true)),
      (SocialGlyph.whatsapp, 'واتساب', _whatsappLink('${socials['whatsapp'] ?? ''}')),
      if (phone.isNotEmpty) (SocialGlyph.call, 'اتصال', 'tel:$phone'),
    ].where((e) => e.$3.isNotEmpty).toList();
    if (entries.isEmpty) return const [];
    return [
      const SizedBox(height: s12),
      Row(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          for (final entry in entries)
            Semantics(
              button: true,
              label: entry.$2,
              child: InkResponse(
                onTap: () => _open(entry.$3),
                radius: 22,
                child: SizedBox(
                  width: 40,
                  height: 40,
                  child: Center(child: SocialGlyphIcon(entry.$1, size: 22)),
                ),
              ),
            ),
        ],
      ),
    ];
  }

}
