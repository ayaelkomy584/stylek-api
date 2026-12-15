/// The approved icon library. Every icon is two files, a light one drawn for
/// Ivory and a dark twin drawn for charcoal, so the app never tints a vector at
/// runtime: it picks the file that was drawn for the mode on screen.
class Ik {
  /// Everything the app draws comes from `ui/`: the library files keep their
  /// gold baseline dash, and that dash is stripped from the copies the UI uses,
  /// because inside a button or a tile it hangs off centre and reads as a stray
  /// line rather than a mark.
  static String _path(String group, String name, bool dark) =>
      'assets/vectors/icons/ui/$name${dark ? '_dark' : ''}.svg';

  /// A functional icon: search, location, notification, and the rest.
  static String functional(String name, {required bool dark}) => _path('functional', name, dark);

  /// A category icon, by the category code the API sends.
  static String category(String code, {required bool dark}) =>
      _path('category', _categoryName(code), dark);

  /// The tab bar copies, with the gold baseline dash removed: in a tab bar that
  /// line falls between the icon and its label and reads as a divider.
  static String tab(String name, {required bool dark}) => _path('tab', name, dark);

  static String _categoryName(String code) => switch (code) {
        'barber' => 'barber_men',
        'women_salon' => 'womens_hair',
        'makeup' => 'makeup',
        _ => 'skincare',
      };

  /// Optical size: 24 inline and in the tab bar, 40 in the category tiles.
  static const double inlineSize = 24;
  static const double tileSize = 40;
}
