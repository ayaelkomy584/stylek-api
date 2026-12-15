import 'package:flutter/widgets.dart';
import 'package:flutter_svg/flutter_svg.dart';

/// The only visual a business gets: an original vector drawn for ستايلك in the
/// beige identity (beige #EAD8C2, cream #F8F1E8, brown #563A28, gold #C99A62).
/// No photographs, no uploaded images.
class CategoryArt {
  static const _categoryAssets = {
    'barber': 'assets/vectors/categories26/barber.svg',
    'women_salon': 'assets/vectors/categories26/salon.svg',
    'makeup': 'assets/vectors/categories26/makeup.svg',
    'care': 'assets/vectors/categories26/care.svg',
  };

  static const _serviceAssets = {
    'haircut': 'assets/vectors/services26/haircut.svg',
    'beard': 'assets/vectors/services26/beard.svg',
    'shave': 'assets/vectors/services26/shave.svg',
    'fade': 'assets/vectors/services26/fade.svg',
    'kids_cut': 'assets/vectors/services26/kids_cut.svg',
    'head_massage': 'assets/vectors/services26/head_massage.svg',
    'hair_wash': 'assets/vectors/services26/hair_wash.svg',
    'mustache': 'assets/vectors/services26/mustache.svg',
    'blowdry': 'assets/vectors/services26/blowdry.svg',
    'cut_women': 'assets/vectors/services26/cut_women.svg',
    'color': 'assets/vectors/services26/color.svg',
    'highlights': 'assets/vectors/services26/highlights.svg',
    'keratin': 'assets/vectors/services26/keratin.svg',
    'perm': 'assets/vectors/services26/perm.svg',
    'bridal_style': 'assets/vectors/services26/bridal_style.svg',
    'hair_treatment': 'assets/vectors/services26/hair_treatment.svg',
    'makeup_day': 'assets/vectors/services26/makeup_day.svg',
    'bridal_makeup': 'assets/vectors/services26/bridal_makeup.svg',
    'lashes': 'assets/vectors/services26/lashes.svg',
    'brows': 'assets/vectors/services26/brows.svg',
    'nails': 'assets/vectors/services26/nails.svg',
    'skin_cleansing': 'assets/vectors/services26/skin_cleansing.svg',
    'moisturize': 'assets/vectors/services26/moisturize.svg',
    'wax': 'assets/vectors/services26/wax.svg',
    'massage': 'assets/vectors/services26/massage.svg',
    'laser': 'assets/vectors/services26/laser.svg',
  };

  static String category(String? code) => _categoryAssets[code] ?? _categoryAssets['care']!;

  static String? service(String? code) => _serviceAssets[code];

  static Widget categoryWidget(String? code, {double size = 96}) =>
      SvgPicture.asset(category(code), width: size, height: size);

  static Widget serviceWidget(String? code, {double size = 40}) {
    final asset = service(code);
    if (asset == null) {
      return SizedBox(width: size, height: size);
    }
    return SvgPicture.asset(asset, width: size, height: size);
  }
}
