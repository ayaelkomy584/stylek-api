import 'package:flutter/material.dart';

// One design, two palettes. Every screen reads these names, so day and night are
// the same layout with different colours rather than two apps.
class Pal {
  const Pal({
    required this.bg,
    required this.surface,
    required this.surfaceAlt,
    required this.ink,
    required this.ink2,
    required this.ink3,
    required this.gold,
    required this.goldLight,
    required this.goldDeep,
    required this.goldText,
    required this.goldTint,
    required this.goldLine,
    required this.line,
    required this.onGold,
    required this.heroGradient,
    required this.buttonGradient,
    required this.error,
    required this.success,
    required this.successLight,
    required this.brightness,
  });

  final Color bg, surface, surfaceAlt, ink, ink2, ink3;
  final Color gold, goldLight, goldDeep, goldText, goldTint, goldLine;
  final Color line, onGold, error, success, successLight;
  final List<Color> heroGradient, buttonGradient;
  final Brightness brightness;
}

/// Day, exactly the approved tokens.
const Pal palDay = Pal(
  // The brand brief: Espresso ink, Warm Gold, Cream, Ivory, Beige. Nothing
  // else is a brand colour, so the shades between them are mixed from these.
  bg: Color(0xFFFFFCF7), // Ivory
  surface: Color(0xFFFFFFFF),
  surfaceAlt: Color(0xFFF5EBDD), // Cream
  ink: Color(0xFF4B3024), // Espresso
  ink2: Color(0xFF8A7871),
  ink3: Color(0xFFA59792),
  gold: Color(0xFFC89A52), // Warm Gold
  goldLight: Color(0xFFD9B478),
  goldDeep: Color(0xFFAA8346),
  goldText: Color(0xFFAA8346),
  goldTint: Color(0xFFF5EBDD), // Cream
  goldLine: Color(0xFFEAD8C2), // Beige
  line: Color(0xFFEAD8C2), // Beige
  onGold: Color(0xFF4B3024), // Espresso on gold
  heroGradient: [Color(0xFFFFFDF9), Color(0xFFF8F0E4), Color(0xFFF0E2CC)],
  buttonGradient: [Color(0xFFD9B478), Color(0xFFC89A52)],
  error: Color(0xFFB3402A),
  success: Color(0xFF2F6B22),
  successLight: Color(0xFF5E9A4C),
  brightness: Brightness.light,
);

/// Night, the same tokens on charcoal.
const Pal palNight = Pal(
  // Charcoal stays the background; the warm tones come from the same five so
  // the night screen is the day screen lit differently, not a second brand.
  bg: Color(0xFF181818), // charcoal
  surface: Color(0xFF1F1F1F),
  surfaceAlt: Color(0xFF26221E),
  ink: Color(0xFFFFFFFF),
  ink2: Color(0xFFB3A79C),
  ink3: Color(0xFF857A70),
  gold: Color(0xFFC89A52),
  goldLight: Color(0xFFD9B478),
  goldDeep: Color(0xFFAA8346),
  goldText: Color(0xFFC89A52),
  goldTint: Color(0xFF2A211C), // Espresso, held down to sit on charcoal
  goldLine: Color(0xFF3D322A),
  line: Color(0xFF2C2723),
  onGold: Color(0xFF2A1E16),
  heroGradient: [Color(0xFF1D1A17), Color(0xFF241F1A), Color(0xFF2C231B)],
  buttonGradient: [Color(0xFFD9B478), Color(0xFFC89A52)],
  error: Color(0xFFE88B6A),
  success: Color(0xFF4C7A3F),
  successLight: Color(0xFF7BC06A),
  brightness: Brightness.dark,
);

Pal _active = palDay;
Pal get pal => _active;
set activePalette(Pal value) => _active = value;

// The names every screen already uses. They read the active palette, so a
// theme change repaints the whole app without touching a screen.
Color get kPage => _active.bg;
Color get kCard => _active.surface;
Color get kSurfaceAlt => _active.surfaceAlt;
Color get kText => _active.ink;
Color get kMuted => _active.ink2;
Color get kMutedFaint => _active.ink3;
Color get kGold => _active.goldText;
Color get kGoldFill => _active.gold;
Color get kGoldLight => _active.goldLight;
Color get kGoldDeep => _active.goldDeep;
Color get kGoldTint => _active.goldTint;
Color get kGoldLine => _active.goldLine;
Color get kLine => _active.line;
Color get kTile => _active.surfaceAlt;
Color get kTileEdge => _active.line;
Color get kOnGold => _active.onGold;
Color get kError => _active.error;
Color get kSuccess => _active.success;
Color get kSuccessLight => _active.successLight;
Color get kNavy => _active.surface;
Color get kSurface => _active.bg;
Color get kBrown => _active.ink;
Color get kHeroStart => _active.heroGradient[0];
Color get kHeroMid => _active.heroGradient[1];
Color get kHeroEnd => _active.heroGradient[2];
const String kFontFamily = 'Cairo';

LinearGradient get kGoldGradient => LinearGradient(
  begin: Alignment.topCenter,
  end: Alignment.bottomCenter,
  colors: _active.buttonGradient,
);

/// The mark gradient: the same gold in both modes, on the cap band of the S.
const LinearGradient kMarkGradient = LinearGradient(
  begin: Alignment.topCenter,
  end: Alignment.bottomCenter,
  stops: [0.0, 0.55, 1.0],
  colors: [Color(0xFFD9B478), Color(0xFFC89A52), Color(0xFFAA8346)],
);

LinearGradient get kHeroGradient => LinearGradient(
  begin: Alignment.topRight,
  end: Alignment.bottomLeft,
  colors: _active.heroGradient,
);

// Radii, from the approved table.
const double rIcon = 13;
const double rThumb = 16;
const double rTile = 18;
const double rCard = 20;
const double rHero = 24;
const double rPill = 999;

// Spacing, 4pt base. The screen gutter is 20 and the content sits 350 wide.
const double s4 = 4;
const double s9 = 9;
const double s11 = 11;
const double s13 = 13;
const double s14 = 14;
const double s18 = 18;
const double s8 = 8;
const double s12 = 12;
const double s16 = 16;
const double s20 = 20;
const double s24 = 24;
const double s28 = 28;
const double kSectionGap = 21;
const double kCardGap = 11;
const double kContentWidth = 350;

/// Type scale. Cairo everywhere except the wordmark.
TextStyle tDisplay() => TextStyle(
      fontFamily: kFontFamily, fontSize: 19.5, height: 1.42, fontWeight: FontWeight.w700, letterSpacing: -0.2, color: kText);
TextStyle tWordmarkAr() => TextStyle(
      fontFamily: kFontFamily, fontSize: 11.5, height: 1, fontWeight: FontWeight.w600, color: kGold);
TextStyle tSection() => TextStyle(
      fontFamily: kFontFamily, fontSize: 15.5, height: 1.4, fontWeight: FontWeight.w700, letterSpacing: -0.2, color: kText);
TextStyle tSectionLink() => TextStyle(
      fontFamily: kFontFamily, fontSize: 11.5, height: 1.4, fontWeight: FontWeight.w600, color: kGold);
TextStyle tHeroBody() => TextStyle(
      fontFamily: kFontFamily, fontSize: 11.5, height: 1.75, fontWeight: FontWeight.w400, color: kMuted);
TextStyle tCta() => TextStyle(
      fontFamily: kFontFamily, fontSize: 12, height: 1, fontWeight: FontWeight.w700, color: kOnGold);
TextStyle tCardTitle() => TextStyle(
      fontFamily: kFontFamily, fontSize: 13.5, height: 1.3, fontWeight: FontWeight.w700, color: kText);
TextStyle tCardTitleSm() => TextStyle(
      fontFamily: kFontFamily, fontSize: 12, height: 1.3, fontWeight: FontWeight.w700, color: kText);
TextStyle tCategory() => TextStyle(
      fontFamily: kFontFamily, fontSize: 12, height: 1.4, fontWeight: FontWeight.w600, color: kText);
TextStyle tBody() => TextStyle(
      fontFamily: kFontFamily, fontSize: 12.5, height: 1.6, fontWeight: FontWeight.w500, color: kText);
TextStyle tMeta() => TextStyle(
      fontFamily: kFontFamily, fontSize: 11, height: 1.4, fontWeight: FontWeight.w500, color: kMuted);
TextStyle tCaption() => TextStyle(
      fontFamily: kFontFamily, fontSize: 10.5, height: 1.6, fontWeight: FontWeight.w500, color: kMuted);
TextStyle tChip() => TextStyle(
      fontFamily: kFontFamily, fontSize: 9.5, height: 1, fontWeight: FontWeight.w600, color: kText);
TextStyle tNav() => TextStyle(
      fontFamily: kFontFamily, fontSize: 10, height: 1, fontWeight: FontWeight.w600, color: kMuted);
TextStyle tButton() => TextStyle(
      fontFamily: kFontFamily, fontSize: 11.5, height: 1, fontWeight: FontWeight.w700, color: kOnGold);

/// The wordmark: Playfair Display at 600 through the variable font's axis.
TextStyle tWordmark() => TextStyle(
      fontFamily: 'Playfair',
      fontSize: 14.5,
      letterSpacing: 3.6,
      fontWeight: FontWeight.w600,
      fontVariations: const [FontVariation('wght', 600)],
      color: kText,
    );

/// Card shadow is light only: at night the hairline border does the work.
List<BoxShadow> get kCardShadow => _active.brightness == Brightness.light
    ? const [
        BoxShadow(color: Color(0x0A4B3024), blurRadius: 2, offset: Offset(0, 1)),
        BoxShadow(color: Color(0x0E4B3024), blurRadius: 26, offset: Offset(0, 10)),
      ]
    : const [];

List<BoxShadow> get kButtonShadow => _active.brightness == Brightness.light
    ? const [BoxShadow(color: Color(0x42C89A52), blurRadius: 14, offset: Offset(0, 6))]
    : const [BoxShadow(color: Color(0x73000000), blurRadius: 14, offset: Offset(0, 6))];

const List<BoxShadow> kNavShadow = [
  BoxShadow(color: Color(0x0D4B3024), blurRadius: 22, offset: Offset(0, -8)),
];

ThemeData buildTheme([Pal palette = palDay]) {
  final p = palette;
  final base = ThemeData(
    useMaterial3: true,
    brightness: p.brightness,
    colorScheme: ColorScheme.fromSeed(
      seedColor: p.gold,
      brightness: p.brightness,
      primary: p.gold,
      onPrimary: p.onGold,
      surface: p.surface,
      onSurface: p.ink,
      error: p.error,
    ),
    scaffoldBackgroundColor: p.bg,
    fontFamily: kFontFamily,
  );
  return base.copyWith(
    appBarTheme: AppBarTheme(
      backgroundColor: p.bg, surfaceTintColor: Colors.transparent, foregroundColor: p.ink, elevation: 0, centerTitle: true,
      titleTextStyle: TextStyle(fontFamily: kFontFamily, fontSize: 19.5, fontWeight: FontWeight.w700, color: p.ink),
    ),
    textTheme: base.textTheme.apply(fontFamily: kFontFamily, bodyColor: p.ink, displayColor: p.ink),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        backgroundColor: p.gold, foregroundColor: p.onGold, elevation: 0,
        minimumSize: const Size.fromHeight(48),
        textStyle: const TextStyle(fontFamily: kFontFamily, fontSize: 12, fontWeight: FontWeight.w700),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(rPill)),
      ),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(
        foregroundColor: p.ink, side: BorderSide(color: p.line, width: 1), minimumSize: const Size.fromHeight(46),
        backgroundColor: p.surface,
        textStyle: const TextStyle(fontFamily: kFontFamily, fontSize: 12, fontWeight: FontWeight.w600),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(rPill)),
      ),
    ),
    textButtonTheme: TextButtonThemeData(style: TextButton.styleFrom(foregroundColor: p.goldText)),
    inputDecorationTheme: InputDecorationTheme(
      filled: true, fillColor: p.surfaceAlt,
      hintStyle: TextStyle(fontFamily: kFontFamily, color: p.ink3, fontSize: 12.5),
      labelStyle: TextStyle(fontFamily: kFontFamily, color: p.ink2, fontSize: 12.5),
      border: OutlineInputBorder(borderRadius: BorderRadius.circular(rIcon), borderSide: BorderSide(color: p.line)),
      enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(rIcon), borderSide: BorderSide(color: p.line)),
      focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(rIcon), borderSide: BorderSide(color: p.gold, width: 1.4)),
    ),
    cardTheme: CardThemeData(
      color: p.surface, elevation: 0, margin: const EdgeInsets.symmetric(vertical: kCardGap / 2),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(rCard),
        side: BorderSide(color: p.line),
      ),
    ),
    chipTheme: base.chipTheme.copyWith(
      backgroundColor: p.surfaceAlt, side: BorderSide(color: p.line),
      labelStyle: TextStyle(fontFamily: kFontFamily, fontSize: 12, color: p.ink), shape: const StadiumBorder(),
    ),
    dialogTheme: DialogThemeData(backgroundColor: p.surface, surfaceTintColor: Colors.transparent),
    navigationBarTheme: NavigationBarThemeData(
      // The bar sat on a page of the same charcoal in dark mode, with nothing
      // but a hairline to separate it, so a bar that was there read as empty
      // space. One step up keeps it a bar. The height is not forced any more:
      // the bar keeps its own height and the system inset is paid outside it.
      // The bar paints its own background, so this is the line that decides
      // what a person sees. In the day palette it was p.surface, which is pure
      // white on an Ivory page: that was the white slab under the icons, and
      // recolouring anything behind the bar could never have changed it.
      backgroundColor: p.brightness == Brightness.dark ? p.surfaceAlt : p.bg,
      elevation: 0,
      indicatorColor: Colors.transparent,
      labelTextStyle: WidgetStatePropertyAll(TextStyle(fontFamily: kFontFamily, fontSize: 10, color: p.ink2)),
    ),
    dividerColor: p.line,
    listTileTheme: ListTileThemeData(iconColor: p.goldText, textColor: p.ink),
    snackBarTheme: SnackBarThemeData(backgroundColor: p.ink, contentTextStyle: TextStyle(fontFamily: kFontFamily, color: p.surface)),
    progressIndicatorTheme: ProgressIndicatorThemeData(color: p.gold),
  );
}

/// The one raised surface: a card with the approved shadow in day mode and a
/// hairline border in both. Nothing else in the app gets a shadow.
class Raised extends StatelessWidget {
  const Raised({
    super.key,
    required this.child,
    this.padding = const EdgeInsets.all(12),
    this.radius = rCard,
    this.gold = false,
    this.onTap,
  });

  final Widget child;
  final EdgeInsets padding;
  final double radius;
  final bool gold;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final r = BorderRadius.circular(radius);
    return DecoratedBox(
      decoration: BoxDecoration(
        borderRadius: r,
        color: gold ? null : kCard,
        gradient: gold ? kGoldGradient : null,
        border: Border.all(color: gold ? kGoldDeep : kLine),
        boxShadow: gold ? kButtonShadow : kCardShadow,
      ),
      child: ClipRRect(
        borderRadius: r,
        child: Material(
          color: Colors.transparent,
          child: InkWell(
            onTap: onTap,
            child: Padding(padding: padding, child: child),
          ),
        ),
      ),
    );
  }
}
