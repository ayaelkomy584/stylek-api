import 'dart:math' as math;

/// Web-Mercator helpers for the map picker, kept pure so they can be tested
/// without a browser or a device. x and y are fractional tile coordinates at
/// the given zoom, the same space the OSM tile URLs use.
({double x, double y}) tilePointOf(double lat, double lng, double zoom) {
  final n = math.pow(2, zoom).toDouble();
  final x = (lng + 180) / 360 * n;
  final sinLat = math.sin(lat * math.pi / 180);
  final y = (0.5 - math.log((1 + sinLat) / (1 - sinLat)) / (4 * math.pi)) * n;
  return (x: x, y: y);
}

({double lat, double lng}) latLngOfTilePoint(double x, double y, double zoom) {
  final n = math.pow(2, zoom).toDouble();
  final lng = x / n * 360 - 180;
  final m = math.pi - 2 * math.pi * y / n;
  final lat = 180 / math.pi * math.atan(0.5 * (math.exp(m) - math.exp(-m)));
  return (lat: lat, lng: lng);
}
