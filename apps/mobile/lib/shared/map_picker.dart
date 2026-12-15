
import 'package:flutter/material.dart';
import 'package:geolocator/geolocator.dart';

import 'tile_math.dart';
import '../core/theme/app_theme.dart';

/// Picks a point on a map. Tiles come from OpenStreetMap, which needs no key and
/// no billing account; the attribution line below is required by their terms and
/// is the only Latin text on the screen. The customer taps the map to drop the
/// pin, drags to move the map, and confirms with «تأكيد الموقع».
class MapPickerPage extends StatefulWidget {
  const MapPickerPage({super.key, this.initialLat, this.initialLng});

  final double? initialLat;
  final double? initialLng;

  @override
  State<MapPickerPage> createState() => _MapPickerPageState();
}

class _MapPickerPageState extends State<MapPickerPage> {
  static const _zoom = 15.0;
  static const _tile = 256.0;

  double _lat = 31.0364;
  double _lng = 31.3807;
  Offset? _pin; // pin position in local pixels, null until the first tap
  String? _error;

  @override
  void initState() {
    super.initState();
    if (widget.initialLat != null && widget.initialLng != null) {
      _lat = widget.initialLat!;
      _lng = widget.initialLng!;
    } else {
      _centreOnDevice();
    }
  }

  Future<void> _centreOnDevice() async {
    try {
      var permission = await Geolocator.checkPermission();
      if (permission == LocationPermission.denied) {
        permission = await Geolocator.requestPermission();
      }
      if (permission == LocationPermission.denied || permission == LocationPermission.deniedForever) {
        return;
      }
      final position = await Geolocator.getCurrentPosition(
        locationSettings: const LocationSettings(accuracy: LocationAccuracy.low, timeLimit: Duration(seconds: 8)),
      );
      if (!mounted) return;
      setState(() {
        _lat = position.latitude;
        _lng = position.longitude;
        });
    } catch (_) {
    }
  }

  ({int x, int y, double fx, double fy}) _tileOf(double lat, double lng) {
    final point = tilePointOf(lat, lng, _zoom);
    final xi = point.x.floor();
    final yi = point.y.floor();
    return (x: xi, y: yi, fx: point.x - xi, fy: point.y - yi);
  }

  ({double lat, double lng}) _latLngOf(Offset pixel, Offset centre) {
    final a = _tileOf(_lat, _lng);
    final dx = (pixel.dx - centre.dx) / _tile;
    final dy = (pixel.dy - centre.dy) / _tile;
    return latLngOfTilePoint(a.x + a.fx + dx, a.y + a.fy + dy, _zoom);
  }

  void _drag(Offset delta) {
    setState(() {
      final a = _tileOf(_lat, _lng);
      final point = latLngOfTilePoint(a.x + a.fx - delta.dx / _tile, a.y + a.fy - delta.dy / _tile, _zoom);
      _lat = point.lat;
      _lng = point.lng;
      if (_pin != null) _pin = _pin! - delta;
    });
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('الموقع على الخريطة')),
      body: LayoutBuilder(
        builder: (context, constraints) {
          final size = Size(constraints.maxWidth, constraints.maxHeight);
          final centre = Offset(size.width / 2, size.height / 2);
          final a = _tileOf(_lat, _lng);
          return Column(
            children: [
              Expanded(
                child: GestureDetector(
                  onPanUpdate: (d) => _drag(d.delta),
                  onTapUp: (d) => setState(() {
                    _pin = d.localPosition;
                    _error = null;
                  }),
                  child: Stack(
                    children: [
                      Container(color: kPage),
                      for (var i = -1; i <= 1; i++)
                        for (var j = -1; j <= 1; j++)
                          Positioned(
                            left: centre.dx + (i - a.fx) * _tile,
                            top: centre.dy + (j - a.fy) * _tile,
                            width: _tile,
                            height: _tile,
                            child: Image.network(
                              'https://tile.openstreetmap.org/${_zoom.toInt()}/${a.x + i}/${a.y + j}.png',
                              fit: BoxFit.cover,
                              gaplessPlayback: true,
                              errorBuilder: (_, __, ___) => Container(color: const Color(0xFF211B15)),
                            ),
                          ),
                      if (_pin != null)
                        Positioned(
                          left: _pin!.dx - 18,
                          top: _pin!.dy - 36,
                          child: Icon(Icons.location_on, size: 36, color: kGold),
                        ),
                      Positioned(
                        left: 8,
                        bottom: 6,
                        child: Text('© OpenStreetMap', style: TextStyle(fontSize: 10, color: kMutedFaint)),
                      ),
                    ],
                  ),
                ),
              ),
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 12, 16, 16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    if (_error != null)
                      Padding(
                        padding: const EdgeInsets.only(bottom: 8),
                        child: Text(_error!, textAlign: TextAlign.center, style: TextStyle(color: kError)),
                      ),
                    FilledButton(
                      onPressed: () {
                        if (_pin == null) {
                          setState(() => _error = 'اختار مكانك على الخريطة الأول.');
                          return;
                        }
                        final point = _latLngOf(_pin!, centre);
                        Navigator.of(context).pop(point);
                      },
                      style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(50)),
                      child: const Text('تأكيد الموقع'),
                    ),
                  ],
                ),
              ),
            ],
          );
        },
      ),
    );
  }
}
