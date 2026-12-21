import 'dart:async';

import 'package:flutter/material.dart';
import 'package:geolocator/geolocator.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/api/api_client.dart';
import '../../core/notifications/bell_tick.dart';
import '../../core/storage/token_store.dart';
import '../subscriptions/plans_gate.dart';
import '../../core/l10n/ar.dart';
import 'package:flutter_svg/flutter_svg.dart';
import '../../shared/error_view.dart';
import '../../shared/unique_rows.dart';
import '../../shared/branch_category.dart';
import '../../shared/warming_view.dart';
import '../../core/api/api_error.dart';
import '../../core/theme/app_theme.dart';
import '../../core/ui/stylek_icons.dart';

/// The customer home, built from the approved design tokens: header lockup,
/// location, bell, search, hero, the four categories, then his five sections in
/// his order, over the four-tab bar.
class HomePage extends ConsumerStatefulWidget {
  const HomePage({super.key});

  @override
  ConsumerState<HomePage> createState() => _HomePageState();
}

/// The category row, measured off the approved proof: a fixed tile height so
/// the four labels line up, 34 dp of emoji ink, and the label's ink 62 dp under
/// the tile's top edge.
const double kCategoryTileHeight = 106;
const double kEmojiInk = 34;
const double kCategoryLabelTop = 59;

/// Height of the lockup box, derived from the cap height of the word inside it.
const double kLockupHeight = 12.32;

class _HomePageState extends ConsumerState<HomePage>
    with WidgetsBindingObserver {
  Map<String, dynamic>? _home;
  List<dynamic> _categories = const [];
  List<dynamic> _ads = const [];
  String? _error;
  double? _lat;
  double? _lng;

  /// The branch list behind the location sheet, and the area the customer
  /// picked from it. Null means the chip still shows the city the app serves.
  List<dynamic> _areaRows = const [];
  String? _areaPicked;
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    bellTick.addListener(_loadUnread);
    _load();
    _loadUnread();
  }

  @override
  void dispose() {
    bellTick.removeListener(_loadUnread);
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  /// The server writes a notification when the event happens, not when this
  /// screen opens, so the count is read again every time the app comes back.
  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) _loadUnread();
  }

  /// The number on the bell. A signed-out phone has none, and a failure here
  /// leaves the bell as it was rather than showing a wrong count.
  Future<void> _loadUnread() async {
    try {
      final count = await ref.read(apiClientProvider).unreadNotifications();
      if (mounted) setState(() => _unread = count);
    } catch (_) {
      // No session, or the endpoint is not up yet: no number.
    }
  }

  Future<void> _load() async {
    try {
      final api = ref.read(apiClientProvider);
      // The areas come from the public branch list, so the sheet can only offer
      // places that really have a branch.
      final all = await api.publicBranches(limit: 50);
      _areaRows = (all['data'] as List<dynamic>?) ?? const [];
      final home = await api.publicHome(lat: _lat, lng: _lng);
      final categories = await api.categories();
      List<dynamic> ads = const [];
      try {
        ads = await api.publicAds();
      } catch (_) {
        // The hero is an extra: without it the screen still works.
      }
      if (mounted) {
        setState(() {
          _home = home;
          _categories = categories;
          _ads = ads;
        });
      }
    } catch (e) {
      if (mounted) setState(() => _error = arabicError(e));
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  /// Asked once, never blocking the screen: the OS prompt only appears when the
  /// customer taps. Without a fix the nearby section is simply not drawn.
  Future<void> _askForLocation() async {
    try {
      final serviceOn = await Geolocator.isLocationServiceEnabled();
      if (!serviceOn) {
        if (mounted) setState(() {});
        return;
      }
      var permission = await Geolocator.checkPermission();
      if (permission == LocationPermission.denied) {
        permission = await Geolocator.requestPermission();
      }
      if (permission == LocationPermission.denied ||
          permission == LocationPermission.deniedForever) {
        if (mounted) setState(() {});
        return;
      }
      final position = await Geolocator.getCurrentPosition(
        locationSettings: const LocationSettings(
            accuracy: LocationAccuracy.low, timeLimit: Duration(seconds: 8)),
      );
      if (!mounted) return;
      setState(() {
        _lat = position.latitude;
        _lng = position.longitude;
      });
      await _load();
    } catch (_) {
      // A refused or failed fix leaves the nearby section out, nothing else.
    }
  }

  int _unread = 0;

  /// The chip is never dead. The sheet offers the device fix first, then the
  /// areas that actually have branches, read from the public branch list.
  Future<void> _openLocationSheet() async {
    final seen = <String>{};
    final areas = <Map<String, dynamic>>[];
    for (final row in _areaRows) {
      final branch = (row as Map).cast<String, dynamic>();
      final area = '${branch['area'] ?? ''}'.trim();
      if (area.isEmpty || !seen.add(area)) continue;
      areas.add(branch);
    }
    await showModalBottomSheet<void>(
      context: context,
      backgroundColor: kPage,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(rHero)),
      ),
      builder: (sheetContext) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(s20, s11, s20, s18),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(0, s4, 0, s4),
                child: Text('اختار منطقتك', style: tSection()),
              ),
              _sheetRow(
                icon: Icons.my_location,
                label: 'استخدم موقعي الحالي',
                onTap: () {
                  Navigator.of(sheetContext).pop();
                  _askForLocation();
                },
              ),
              for (final branch in areas)
                _sheetRow(
                  icon: Icons.place_outlined,
                  label: '${branch['city'] ?? ''} · ${branch['area'] ?? ''}',
                  selected: _areaPicked ==
                      '${branch['city'] ?? ''} · ${branch['area'] ?? ''}',
                  onTap: () {
                    Navigator.of(sheetContext).pop();
                    _pickArea(branch);
                  },
                ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _sheetRow({
    required IconData icon,
    required String label,
    required VoidCallback onTap,
    bool selected = false,
  }) {
    return InkWell(
      borderRadius: BorderRadius.circular(rIcon),
      onTap: onTap,
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: s12),
        child: Row(
          children: [
            Icon(icon, size: 17, color: selected ? kGold : kMuted),
            const SizedBox(width: s9),
            Expanded(
              child: Text(label,
                  style: selected ? tBody().copyWith(color: kGold) : tBody()),
            ),
            if (selected) Icon(Icons.check, size: 15, color: kGold),
          ],
        ),
      ),
    );
  }

  /// Picking an area anchors the home request on that area's own coordinates,
  /// so «القريبة» stays true to its name: near the place he chose.
  void _pickArea(Map<String, dynamic> branch) {
    final lat = (branch['lat'] as num?)?.toDouble();
    final lng = (branch['lng'] as num?)?.toDouble();
    setState(() {
      _areaPicked = '${branch['city'] ?? ''} · ${branch['area'] ?? ''}';
      if (lat != null) _lat = lat;
      if (lng != null) _lng = lng;
    });
    _load();
  }

  List<dynamic> _section(String key) =>
      ((_home?[key] as List<dynamic>?) ?? const []);

  /// The card already shows the discount on its own, so the title drops a
  /// leading "خصم 20%" that would repeat it. Anything else is shown as sent.
  String _offerWhat(String title) {
    final t = title.replaceAll('[بيانات تجريبية]', '').trim();
    final rest =
        t.replaceFirst(RegExp(r'^خصم\s*[\d.]+\s*%?\s*(?:على\s*)?'), '').trim();
    return rest;
  }

  /// One storefront per category, and the dark twin when the theme is dark.
  /// The plain front is for a row that names no trade, so it never claims one.
  String _storefrontArt(String code) {
    final base = switch (code) {
      'barber' => 'storefront-barber',
      'women_salon' => 'storefront-salon',
      'makeup' => 'storefront-makeup',
      _ => 'storefront-plain',
    };
    return 'assets/vectors/home/$base${_dark ? '-dark' : ''}.svg';
  }

  @override
  Widget build(BuildContext context) {
    if (_error != null && _home == null) {
      return ErrorView(message: _error!, onRetry: _load);
    }
    if (_loading && _home == null) {
      return const WarmingView();
    }
    // The app runs edge to edge, so the status bar is drawn over the content.
    // The inset comes from the device, never from a fixed number: whatever the
    // status bar is on this phone, the header starts under it.
    return SafeArea(
      top: true,
      bottom: false,
      left: false,
      right: false,
      child: ListView(
        padding: EdgeInsets.zero,
        children: [
          _header(),
          _search(),
          if (_ads.isNotEmpty) _hero(_ads.first as Map<String, dynamic>),
          _categoriesRow(),
          if (_section('topRated').isNotEmpty)
            _storeSection(Ar.bestRated, _section('topRated')),
          _nearbySection(),
          _adsOffersSection(_section('offers')),
          if (_section('availableNow').isNotEmpty)
            _storeSection('المراكز المتاحة الآن', _section('availableNow')),
          if (_section('newest').isNotEmpty) ..._newestSection(),
          const SizedBox(height: 24),
        ],
      ),
    );
  }

  Widget _pad(Widget child) => Padding(
        padding: const EdgeInsets.symmetric(horizontal: s20),
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: kContentWidth),
            child: child,
          ),
        ),
      );

  bool get _dark => Theme.of(context).brightness == Brightness.dark;

  /// The lockup as drawn: one file per mode, the S is the mark itself, the
  /// rest of the word is completed under it and ستايلك sits below that.
  ///
  /// Sized by the word's cap, never by the height of the box: the S is twice
  /// the cap and the Arabic line hangs below the word, so fitting the box would
  /// shrink the word against what was on the screen before. 51.073 of the
  /// file's 1000 units is the cap, so a box of 10.63 / 0.4909 dp makes the word
  /// exactly the size it renders at in Playfair today.
  /// The English lockup as drawn, with ستايلك set as ordinary text under it in
  /// the brand gold, centred on the lockup's own centre.
  ///
  /// The asset is sized by the word's cap, never by the height of its box: the
  /// S is taller than the cap, so a height-driven fit would shrink the word.
  /// The cap is 0.893 of the box, so 11 dp of cap is a 12.32 dp box, and the
  /// file's own 6.67:1 ratio makes it 82.2 dp wide.
  Widget _lockup() => Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          SvgPicture.asset(
            'assets/vectors/brand/stylek-lockup${_dark ? '-dark' : ''}.svg',
            height: kLockupHeight,
            fit: BoxFit.contain,
            // The ink is flush to the asset's own box, so the box edge sits on
            // the outermost strokes: clip none keeps the antialiased edge
            // instead of slicing it flat.
            clipBehavior: Clip.none,
          ),
          const SizedBox(height: 1),
          const Text(
            'ستايلك',
            textAlign: TextAlign.center,
            style: TextStyle(
              fontFamily: kFontFamily,
              fontSize: 10,
              height: 1,
              fontWeight: FontWeight.w600,
              color: Color(0xFFC89A52),
            ),
          ),
        ],
      );

  Widget _header() {
    return Padding(
      padding: const EdgeInsets.fromLTRB(s18, s12, s18, s8),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.center,
        children: [
          InkWell(
            borderRadius: BorderRadius.circular(rIcon),
            onTap: _openLocationSheet,
            child: Container(
              height: 32,
              padding: const EdgeInsets.symmetric(horizontal: 9),
              decoration: BoxDecoration(
                color: kCard,
                borderRadius: BorderRadius.circular(rIcon),
                border: Border.all(color: kLine),
              ),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  SvgPicture.asset(Ik.functional('location', dark: _dark),
                      width: Ik.inlineSize, height: Ik.inlineSize),
                  const SizedBox(width: 4),
                  // No area picked is not the same as being in a town: the chip
                  // asks for the area instead of naming one he may not be in.
                  Text(_areaPicked ?? 'حدد موقعي', style: tMeta()),
                  const SizedBox(width: 2),
                  Icon(Icons.expand_more, size: 14, color: kMuted),
                ],
              ),
            ),
          ),
          // The logo sits alone on the left edge; the bell belongs with the
          // location, because both answer "where am I and what's new".
          const SizedBox(width: 8),
          // A screen reader gets a name for the bell and a button-sized hit
          // area, instead of an unnamed node over the whole header.
          Semantics(
            button: true,
            label: 'الإشعارات',
            child: InkWell(
              borderRadius: BorderRadius.circular(rIcon),
              onTap: () async {
                // A visitor has no notifications of their own, so the bell leads
                // to the same door the guest tabs use. Opening the list instead
                // showed him "sign in again" with a retry that could never work.
                final token = await TokenStore().readAccessToken();
                if (!mounted) return;
                if (token == null) {
                  showGuestLock(context);
                  return;
                }
                await context.push('/notifications');
                _loadUnread();
              },
              child: Container(
                height: 32,
                width: 32,
                decoration: BoxDecoration(
                  color: kCard,
                  borderRadius: BorderRadius.circular(rIcon),
                  border: Border.all(color: kLine),
                ),
                alignment: Alignment.center,
                child: Stack(
                  clipBehavior: Clip.none,
                  children: [
                    SvgPicture.asset(Ik.functional('notification', dark: _dark),
                        width: Ik.inlineSize, height: Ik.inlineSize),
                    if (_unread > 0)
                      Positioned(
                        top: -6,
                        right: -6,
                        child: Container(
                          padding: const EdgeInsets.symmetric(
                              horizontal: 4, vertical: 1),
                          constraints: const BoxConstraints(minWidth: 15),
                          decoration: BoxDecoration(
                            color: kGold,
                            borderRadius: BorderRadius.circular(999),
                            border: Border.all(color: kCard, width: 1.5),
                          ),
                          alignment: Alignment.center,
                          child: Text(
                            _unread > 9 ? '9+' : '$_unread',
                            style: TextStyle(
                                fontSize: 9,
                                height: 1.2,
                                fontWeight: FontWeight.w700,
                                color: kOnGold),
                          ),
                        ),
                      ),
                  ],
                ),
              ),
            ),
          ),
          const Spacer(),
          _lockup(),
        ],
      ),
    );
  }

  Widget _search() {
    return _pad(
      Padding(
        padding: const EdgeInsets.only(bottom: s16),
        child: InkWell(
          borderRadius: BorderRadius.circular(rThumb),
          onTap: () => context.push('/discover'),
          child: Container(
            height: 44,
            padding: const EdgeInsets.symmetric(horizontal: s12),
            decoration: BoxDecoration(
              color: kSurfaceAlt,
              borderRadius: BorderRadius.circular(rThumb),
              border: Border.all(color: kLine),
            ),
            child: Row(
              children: [
                SvgPicture.asset(Ik.functional('search', dark: _dark),
                    width: Ik.inlineSize, height: Ik.inlineSize),
                const SizedBox(width: s8),
                Text(Ar.searchHint,
                    style: tBody().copyWith(color: kMutedFaint)),
              ],
            ),
          ),
        ),
      ),
    );
  }

  /// The ad card. It is drawn at the top of home and again inside the
  /// إعلانات وعروض rail, so one widget keeps the two identical; the rail's copy
  /// is the compact one and carries the الإعلان badge.
  Widget _adCard(Map<String, dynamic> ad,
      {String? badge, bool compact = false}) {
    final title = '${ad['titleAr'] ?? ad['title'] ?? ''}'
        .replaceAll('[بيانات تجريبية]', '')
        .trim();
    final body = '${ad['bodyAr'] ?? ad['body'] ?? ''}'
        .replaceAll('[بيانات تجريبية]', '')
        .trim();
    final branchId = '${ad['branchId'] ?? ''}';
    return InkWell(
      borderRadius: BorderRadius.circular(rHero),
      onTap: branchId.isEmpty ? null : () => context.push('/branch/$branchId'),
      child: Container(
        padding: EdgeInsets.fromLTRB(
            s16, compact ? s12 : s16, s12, compact ? s12 : s16),
        decoration: BoxDecoration(
          gradient: kHeroGradient,
          borderRadius: BorderRadius.circular(rHero),
          border: Border.all(color: kGoldLine),
        ),
        child: Row(
          children: [
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: [
                  if (badge != null) ...[
                    Container(
                      padding: const EdgeInsets.symmetric(
                          horizontal: 8, vertical: 2),
                      decoration: BoxDecoration(
                          color: kGold,
                          borderRadius: BorderRadius.circular(20)),
                      child: Text(
                        badge,
                        style: TextStyle(
                          fontFamily: kFontFamily,
                          fontSize: 10,
                          height: 1.2,
                          fontWeight: FontWeight.w700,
                          color: kPage,
                        ),
                      ),
                    ),
                    const SizedBox(height: s4),
                  ],
                  Text(title,
                      style: tDisplay(),
                      maxLines: compact ? 1 : 2,
                      overflow: TextOverflow.ellipsis),
                  if (body.isNotEmpty) ...[
                    const SizedBox(height: s4),
                    Text(body,
                        style: tHeroBody(),
                        maxLines: compact ? 1 : 3,
                        overflow: TextOverflow.ellipsis),
                  ],
                ],
              ),
            ),
            const SizedBox(width: s8),
            // The approved banner art, the dark twin at night.
            SvgPicture.asset(
              _dark
                  ? 'assets/vectors/home/hero-dark.svg'
                  : 'assets/vectors/home/hero.svg',
              width: compact ? 74 : 92,
              height: compact ? 74 : 92,
            ),
          ],
        ),
      ),
    );
  }

  Widget _hero(Map<String, dynamic> ad) => _pad(
        Padding(
          padding: const EdgeInsets.only(bottom: s14),
          child: _adCard(ad),
        ),
      );

  Widget _categoriesRow() {
    final rows = _categories.take(4).toList();
    if (rows.isEmpty) return const SizedBox.shrink();
    return _pad(
      Padding(
        padding: const EdgeInsets.only(bottom: kSectionGap),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            for (var i = 0; i < rows.length; i++) ...[
              if (i > 0) const SizedBox(width: s9),
              Expanded(child: _categoryTile(rows[i] as Map<String, dynamic>)),
            ],
          ],
        ),
      ),
    );
  }

  /// One category tile: the 3D emoji on top, the label under it, on a fixed
  /// 106 dp height so the four labels share a baseline even when the last one
  /// wraps to two lines.
  Widget _categoryTile(Map<String, dynamic> row) {
    final code = '${row['code']}';
    final emoji = _emojiFor(code);
    // The PNGs are a 256 px canvas with the drawing on a common baseline: 16 px
    // of margin at the bottom, and the ink is 224 px tall except the woman at
    // 215. Sizing each box by its own ink puts 34 dp of ink on every tile and
    // keeps the top of the ink 16 dp under the tile's top edge.
    final box = kEmojiInk * 256 / emoji.ink;
    final boxTop = 16 - box * 16 / 256;
    return SizedBox(
      height: kCategoryTileHeight,
      child: Raised(
        radius: rTile,
        padding: EdgeInsets.zero,
        onTap: () => context.push('/discover?category=$code'),
        child: Column(
          children: [
            SizedBox(height: boxTop),
            Image.asset(
              'assets/emoji/categories/${emoji.file}',
              height: box,
              width: box,
              fit: BoxFit.contain,
              filterQuality: FilterQuality.high,
            ),
            SizedBox(height: kCategoryLabelTop - (boxTop + box)),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 6),
              child: Text(
                '${row['nameAr']}',
                textAlign: TextAlign.center,
                maxLines: 2,
                overflow: TextOverflow.clip,
                // Half a point under the usual category size is what lets
                // كوافير حريمي sit on one line in an 80.75 dp tile, as it does in
                // the approved proof; العناية والتجمل stays the only two-line
                // label. The line height keeps the two lines 16.7 dp apart.
                style: tCategory().copyWith(fontSize: 11.5, height: 1.452),
              ),
            ),
          ],
        ),
      ),
    );
  }

  /// The 3D emoji for each category, and the ink height of its file.
  ({String file, double ink}) _emojiFor(String code) => switch (code) {
        'barber' => (file: 'barber_pole_3d.png', ink: 224),
        'women_salon' => (
            file: 'woman_getting_haircut_3d_default.png',
            ink: 215
          ),
        'makeup' => (file: 'lipstick_3d.png', ink: 224),
        _ => (file: 'lotion_bottle_3d.png', ink: 224),
      };

  Widget _sectionTitle(String text) {
    return Padding(
      padding: const EdgeInsets.only(bottom: s12),
      child: Row(
        children: [
          Expanded(child: Text(text, style: tSection())),
          InkWell(
            onTap: () => context.push('/discover'),
            child: Text('الكل', style: tSectionLink()),
          ),
        ],
      ),
    );
  }

  /// Nearby is always on screen: a section that vanishes when there is no fix
  /// looks like a broken page, and the ask is best made where it is wanted.
  Widget _nearbySection() {
    final rows = _section('nearby');
    if (rows.isNotEmpty) return _storeSection('المراكز القريبة', rows);
    return _pad(
      Padding(
        padding: const EdgeInsets.only(bottom: kSectionGap),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Padding(
              padding: const EdgeInsets.only(bottom: s12),
              child: Text('المراكز القريبة', style: tSection()),
            ),
            Raised(
              radius: rCard,
              padding: const EdgeInsets.all(s13),
              child: Row(
                children: [
                  Expanded(
                      child: Text('فعّل موقعك عشان تشوف المراكز القريبة منك',
                          style: tBody())),
                  const SizedBox(width: s8),
                  SizedBox(
                    height: 30,
                    child: FilledButton(
                      onPressed: _askForLocation,
                      style: FilledButton.styleFrom(
                        minimumSize: const Size(0, 30),
                        padding: const EdgeInsets.symmetric(horizontal: 14),
                      ),
                      child: const Text('حدد موقعي',
                          style: TextStyle(
                              fontSize: 11,
                              height: 1,
                              fontWeight: FontWeight.w700)),
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  /// A branch counts as new for a fortnight. All three demo branches were
  /// seeded in the same second, so badging every one of them would say nothing:
  /// the badge shows only when the section also holds a branch that is not new.
  static const _newWindow = Duration(days: 14);

  DateTime? _addedAt(Map<String, dynamic> branch) {
    final raw = branch['createdAt'];
    return raw is String ? DateTime.tryParse(raw) : null;
  }

  bool _isNew(Map<String, dynamic> branch) {
    final added = _addedAt(branch);
    if (added == null) return false;
    return DateTime.now().toUtc().difference(added.toUtc()) < _newWindow;
  }

  /// Which branches in the newest section carry «جديد». The threshold is a
  /// fortnight, but the demo seed added all three in the same second, so when
  /// every row is new the badge marks only the most recent one: a badge on all
  /// three would tell the customer nothing.
  Set<String> _newBadgeIds(List<dynamic> rows) {
    final flags =
        rows.map((r) => _isNew((r as Map).cast<String, dynamic>())).toList();
    if (!flags.contains(true)) return const {};
    if (flags.every((f) => f)) return {'${(rows.first as Map)['id']}'};
    return {
      for (var i = 0; i < rows.length; i++)
        if (flags[i]) '${(rows[i] as Map)['id']}'
    };
  }

  List<dynamic> _newestRows() {
    final rows = _section('newest')
        .map((r) => (r as Map).cast<String, dynamic>())
        .toList();
    rows.sort((a, b) {
      final da = _addedAt(a);
      final db = _addedAt(b);
      if (da == null || db == null) return 0;
      return db.compareTo(da);
    });
    return rows;
  }

  List<Widget> _newestSection() {
    final rows = _newestRows();
    return [
      _storeSection('المراكز المضافة حديثًا', rows,
          badgeIds: _newBadgeIds(rows))
    ];
  }

  Widget _storeSection(String title, List<dynamic> rows,
      {Set<String> badgeIds = const {}}) {
    // A centre that works in two categories can come back twice in a list built
    // per category. Inside one section that is a duplicate, so it is drawn once.
    rows = uniqueBranches(rows);
    return _pad(
      Padding(
        padding: const EdgeInsets.only(bottom: kSectionGap),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            _sectionTitle(title),
            SizedBox(
              height: 214,
              child: LayoutBuilder(
                builder: (context, constraints) {
                  // Two cards fill the rail exactly, so the row ends in the gap
                  // between cards. The sliver of a third card showed half a word
                  // and a stray star, which reads as a rendering fault.
                  final cardWidth =
                      ((constraints.maxWidth - 2 * s11) / 2).ceilToDouble();
                  return ListView.separated(
                    scrollDirection: Axis.horizontal,
                    itemCount: rows.length,
                    separatorBuilder: (_, __) => const SizedBox(width: s11),
                    itemBuilder: (context, index) {
                      final row = (rows[index] as Map).cast<String, dynamic>();
                      String? previous;
                      if (index > 0) {
                        final prev =
                            (rows[index - 1] as Map).cast<String, dynamic>();
                        previous = businessCategoryCode(prev) ?? '';
                      }
                      return _storeCard(row,
                          width: cardWidth,
                          previousCategory: previous,
                          badge: badgeIds.contains('${row['id']}'));
                    },
                  );
                },
              ),
            ),
          ],
        ),
      ),
    );
  }

  /// The availability marker is gold or grey only: never green, never red.
  Widget _availabilityChip(Map<String, dynamic> branch) {
    final active = '${branch['status']}' == 'active';
    final accepting = branch['acceptingBookings'] == true;
    final String label;
    final Color fg;
    final bool bordered;
    if (!active) {
      label = 'مغلق';
      fg = kMuted;
      bordered = true;
    } else if (accepting) {
      label = 'متاح الآن';
      fg = kGold;
      bordered = false;
    } else {
      label = 'مشغول';
      fg = kMuted;
      bordered = false;
    }
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 3),
      decoration: BoxDecoration(
        color: label == 'مشغول' ? kSurfaceAlt : kCard,
        borderRadius: BorderRadius.circular(rPill),
        border: Border.all(color: bordered ? kLine : Colors.transparent),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Container(
              width: 5,
              height: 5,
              decoration: BoxDecoration(color: fg, shape: BoxShape.circle)),
          const SizedBox(width: 4),
          Text(label, style: tChip().copyWith(color: fg)),
        ],
      ),
    );
  }

  Widget _storeCard(Map<String, dynamic> branch,
      {double width = 150, String? previousCategory, bool badge = false}) {
    final name =
        '${branch['nameAr'] ?? ''}'.replaceAll('[بيانات تجريبية]', '').trim();
    final business = '${branch['businessName'] ?? ''}'
        .replaceAll('[بيانات تجريبية]', '')
        .trim();
    final rating = branch['rating'] ?? branch['ratingAverage'];
    final category = businessCategoryCode(branch) ?? '';
    // The category decides the drawing, always. A second card of the same trade
    // next to the first gets the plain front instead, which claims no trade and
    // so cannot be wrong.
    final art = (previousCategory != null && previousCategory == category)
        ? 'plain'
        : category;
    final price = branch['minPriceEgp'];
    // The centre's own logo replaces the drawing when it has one. It is fitted
    // inside the plate rather than cropped to it: a mark cut off at the edges
    // reads as a broken picture.
    final logoUrl = branch['avatarUrl'] as String?;
    return SizedBox(
      width: width,
      child: Raised(
        radius: rCard,
        padding: const EdgeInsets.fromLTRB(s13, s11, s13, s13),
        onTap: () => context.push('/branch/${branch['id']}'),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            // The approved illustration goes here when it arrives. Until then a
            // neutral plate, never a stand-in drawing.
            Stack(
              children: [
                Container(
                  height: 70,
                  width: double.infinity,
                  decoration: BoxDecoration(
                    color: kGoldTint,
                    borderRadius: BorderRadius.circular(rThumb),
                  ),
                  alignment: Alignment.center,
                  clipBehavior: Clip.antiAlias,
                  child: logoUrl == null
                      ? SvgPicture.asset(_storefrontArt(art),
                          width: 96, height: 62)
                      : Image.network(
                          absoluteMediaUrl(logoUrl),
                          height: 70,
                          fit: BoxFit.contain,
                          errorBuilder: (_, __, ___) => SvgPicture.asset(
                              _storefrontArt(art),
                              width: 96,
                              height: 62),
                        ),
                ),
                if (badge)
                  Positioned(
                    top: 6,
                    left: 6,
                    child: Container(
                      padding: const EdgeInsets.symmetric(
                          horizontal: 7, vertical: 2),
                      decoration: BoxDecoration(
                        color: kGold,
                        borderRadius: BorderRadius.circular(rPill),
                      ),
                      child: Text('جديد',
                          style: tChip().copyWith(
                              color: kOnGold, fontWeight: FontWeight.w700)),
                    ),
                  ),
              ],
            ),
            const SizedBox(height: s8),
            // The section ranks shops, so the shop leads and its branch follows.
            Text(business.isEmpty ? name : business,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: tCardTitle()),
            const SizedBox(height: 2),
            Text(name,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: tCaption()),
            if ('${branch['addressLine'] ?? ''}'
                .replaceAll('[بيانات تجريبية]', '')
                .trim()
                .isNotEmpty)
              Padding(
                padding: const EdgeInsets.only(top: 2),
                child: Text(
                  '${branch['addressLine'] ?? ''}'
                      .replaceAll('[بيانات تجريبية]', '')
                      .trim(),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: tMeta(),
                ),
              ),
            const SizedBox(height: s4),
            Row(
              children: [
                if (rating != null) ...[
                  Icon(Icons.star_rounded, size: 12, color: kGold),
                  const SizedBox(width: 2),
                  Text('$rating', style: tMeta()),
                  const SizedBox(width: s4),
                ],
                if (price != null)
                  Flexible(
                    child: Text('من $price جنيه',
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: tMeta()),
                  ),
              ],
            ),
            const SizedBox(height: s4),
            _availabilityChip(branch),
          ],
        ),
      ),
    );
  }

  /// The offer card leads with the discount, carries the shop's illustration
  /// and one button. A card with a title and a paragraph in it is not an offer.
  /// إعلانات وعروض: one rail carrying both kinds of card, the ads that the
  /// hero did not take, then the offers. The first ad is the hero at the top of
  /// the page and is consumed there, so it is not drawn a second time down
  /// here. Each card says what it is on its own, so the two are told apart
  /// without reading the body. With nothing to show the whole section is left
  /// out, heading included.
  Widget _adsOffersSection(List<dynamic> rows) {
    final allAds =
        _ads.whereType<Map>().map((ad) => ad.cast<String, dynamic>()).toList();
    final ads =
        allAds.length > 1 ? allAds.sublist(1) : <Map<String, dynamic>>[];
    final count = ads.length + rows.length;
    if (count == 0) return const SizedBox.shrink();
    return _pad(
      Padding(
        padding: const EdgeInsets.only(bottom: kSectionGap),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            _sectionTitle(Ar.adsOffers),
            SizedBox(
              height: 138,
              child: LayoutBuilder(
                builder: (context, constraints) {
                  // One card fills the strip. With more, the card is 48 short of
                  // the strip so the next card's own edge shows: the peek is the
                  // next card, not a piece of one.
                  final cardWidth = count == 1
                      ? constraints.maxWidth
                      : constraints.maxWidth - 48;
                  return ListView.separated(
                    scrollDirection: Axis.horizontal,
                    itemCount: count,
                    separatorBuilder: (_, __) => const SizedBox(width: s11),
                    itemBuilder: (context, index) {
                      if (index < ads.length) {
                        return SizedBox(
                          width: cardWidth,
                          child: _adCard(ads[index],
                              badge: 'الإعلان', compact: true),
                        );
                      }
                      final offer = (rows[index - ads.length] as Map)
                          .cast<String, dynamic>();
                      return SizedBox(
                          width: cardWidth, child: _offerCard(offer));
                    },
                  );
                },
              ),
            ),
          ],
        ),
      ),
    );
  }

  /// One offer card. The discount figure at the top is its own badge: a
  /// percentage or an amount, drawn from what the server sent.
  Widget _offerCard(Map<String, dynamic> offer) {
    final branch = (offer['branch'] as Map<String, dynamic>?) ?? const {};
    final type = '${offer['discountType'] ?? ''}';
    final value = offer['discountValue'];
    final String big;
    if (type == 'percent' && value != null) {
      big = '${'$value'.split('.').first}%';
    } else if (value != null) {
      big = '${'$value'.split('.').first} جنيه';
    } else {
      big = 'عرض';
    }
    final cats = branch['categories'] as List<dynamic>?;
    final category = (cats != null && cats.isNotEmpty)
        ? '${(cats.first as Map)['code']}'
        : '';
    return Raised(
      radius: rCard,
      padding: const EdgeInsets.fromLTRB(s13, s11, s13, s13),
      onTap: () => context.push('/branch/${branch['id'] ?? offer['branchId']}'),
      child: Row(
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(big,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      fontFamily: kFontFamily,
                      fontSize: 24,
                      height: 1,
                      fontWeight: FontWeight.w800,
                      letterSpacing: -0.5,
                      color: kGold,
                    )),
                const SizedBox(height: s4),
                if (_offerWhat('${offer['titleAr'] ?? ''}').isNotEmpty)
                  Text(_offerWhat('${offer['titleAr'] ?? ''}'),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: tCardTitleSm()),
                const SizedBox(height: 2),
                Text(
                    '${branch['nameAr'] ?? ''}'
                        .replaceAll('[بيانات تجريبية]', '')
                        .trim(),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: tMeta()),
                const Spacer(),
                SizedBox(
                  height: 26,
                  child: FilledButton(
                    onPressed: () => context
                        .push('/branch/${branch['id'] ?? offer['branchId']}'),
                    style: FilledButton.styleFrom(
                      minimumSize: const Size(0, 26),
                      padding: const EdgeInsets.symmetric(horizontal: 12),
                    ),
                    child: const Text('شاهد العرض',
                        style: TextStyle(
                            fontSize: 11,
                            height: 1,
                            fontWeight: FontWeight.w700)),
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(width: s8),
          Container(
            width: 76,
            height: 76,
            decoration: BoxDecoration(
              color: kGoldTint,
              borderRadius: BorderRadius.circular(rThumb),
            ),
            alignment: Alignment.center,
            child: SvgPicture.asset(_storefrontArt(category),
                width: 64, height: 54),
          ),
        ],
      ),
    );
  }
}
