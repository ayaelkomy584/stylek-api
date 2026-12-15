import 'package:flutter_test/flutter_test.dart';
import 'package:stylek/shared/tile_math.dart';

void main() {
  test('a point survives the round trip to tile space and back', () {
    for (final point in [(31.0364, 31.3807), (30.0444, 31.2357), (24.7136, 46.6753)]) {
      final tile = tilePointOf(point.$1, point.$2, 15);
      final back = latLngOfTilePoint(tile.x, tile.y, 15);
      expect(back.lat, closeTo(point.$1, 1e-6));
      expect(back.lng, closeTo(point.$2, 1e-6));
    }
  });

  test('a tap east of the centre lands east, and south lands south', () {
    final centre = tilePointOf(31.0364, 31.3807, 15);
    final east = latLngOfTilePoint(centre.x + 0.01, centre.y, 15);
    final south = latLngOfTilePoint(centre.x, centre.y + 0.01, 15);
    expect(east.lng, greaterThan(31.3807));
    expect(east.lat, closeTo(31.0364, 1e-6));
    expect(south.lat, lessThan(31.0364));
  });
}
