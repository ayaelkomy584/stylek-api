import 'package:flutter/widgets.dart';
import 'package:flutter_svg/flutter_svg.dart';

/// The only visual a business gets: an original vector drawn for ستايلك in
/// navy #092747 and gold #C6A15B. No photographs, no uploaded images.
class CategoryArt {
  static const _categoryAssets = {
    'barber': 'assets/vectors/categories/barber.svg',
    'women_salon': 'assets/vectors/categories/women_salon.svg',
    'makeup': 'assets/vectors/categories/makeup.svg',
    'care': 'assets/vectors/categories/care.svg',
  };

  static const _serviceAssets = {
    'haircut': 'assets/vectors/services/haircut.svg',
    'beard': 'assets/vectors/services/beard.svg',
    'facial': 'assets/vectors/services/facial.svg',
    'manicure': 'assets/vectors/services/manicure.svg',
    'massage': 'assets/vectors/services/massage.svg',
    'makeup': 'assets/vectors/services/makeup_brush.svg',
    'hair_color': 'assets/vectors/services/hair_color.svg',
    'hair_styling': 'assets/vectors/services/hair_styling.svg',
    'haircut_women': 'assets/vectors/services/haircut_women.svg',
    'underarm': 'assets/vectors/services/underarm.svg',
    'full_body': 'assets/vectors/services/full_body.svg',
    'legs': 'assets/vectors/services/legs.svg',
    'waxing': 'assets/vectors/services/waxing.svg',
    'bridal': 'assets/vectors/services/bridal.svg',
    'henna': 'assets/vectors/services/henna.svg',
    'nails': 'assets/vectors/services/nails.svg',
    'pedicure': 'assets/vectors/services/pedicure.svg',
    'hair_color_men': 'assets/vectors/services/hair_color_men.svg',
    'keratin': 'assets/vectors/services/keratin.svg',
    'protein': 'assets/vectors/services/protein.svg',
    'brows': 'assets/vectors/services/brows.svg',
    'lashes': 'assets/vectors/services/lashes.svg',
    'threading': 'assets/vectors/services/threading.svg',
    'moroccan_bath': 'assets/vectors/services/moroccan_bath.svg',
    'kids_haircut': 'assets/vectors/services/kids_haircut.svg',
    'skin_cleansing': 'assets/vectors/services/skin_cleansing.svg',
  };

  static String category(String? code) => _categoryAssets[code] ?? _categoryAssets['care']!;

  static String? service(String? code) => _serviceAssets[code];

  static Widget categoryWidget(String? code, {double size = 96}) =>
      SvgPicture.asset(category(code), width: size, height: size);

  static Widget serviceWidget(String? code, {double size = 28}) {
    final asset = service(code);
    if (asset == null) {
      return SizedBox(width: size, height: size);
    }
    return SvgPicture.asset(asset, width: size, height: size);
  }
}
