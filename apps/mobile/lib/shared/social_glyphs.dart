import 'package:flutter/material.dart';

import '../core/theme/app_theme.dart';

/// The marks a centre's own links are drawn with: one set of glyphs on a single
/// 24 grid, stroked in the app's line weight, so the row reads as one thing and
/// no brand colour ever reaches the screen.
enum SocialGlyph { facebook, instagram, tiktok, whatsapp, call }

class SocialGlyphIcon extends StatelessWidget {
  const SocialGlyphIcon(this.glyph, {super.key, this.size = 22, this.color});

  final SocialGlyph glyph;
  final double size;
  final Color? color;

  @override
  Widget build(BuildContext context) {
    final ink = color ?? kGold;
    return SizedBox(
      width: size,
      height: size,
      child: CustomPaint(painter: _GlyphPainter(glyph, ink)),
    );
  }
}

class _GlyphPainter extends CustomPainter {
  _GlyphPainter(this.glyph, this.color);

  final SocialGlyph glyph;
  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    final stroke = Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      // The grid is 24 wide, so the pen is one constant weight at every size.
      ..strokeWidth = 1.7 * size.width / 24
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round;
    final dot = Paint()..color = color;

    canvas.save();
    canvas.scale(size.width / 24, size.height / 24);

    switch (glyph) {
      case SocialGlyph.facebook:
        canvas.drawPath(
          Path()
            ..moveTo(16.0, 4.4)
            ..lineTo(14.0, 4.4)
            ..cubicTo(12.1, 4.4, 11.2, 5.5, 11.2, 7.4)
            ..lineTo(11.2, 21.0),
          stroke,
        );
        canvas.drawLine(const Offset(8.2, 12.4), const Offset(15.2, 12.4), stroke);
      case SocialGlyph.instagram:
        canvas.drawRRect(
          RRect.fromRectAndRadius(const Rect.fromLTWH(4.0, 4.0, 16.0, 16.0), const Radius.circular(5.0)),
          stroke,
        );
        canvas.drawCircle(const Offset(12, 12), 3.9, stroke);
        canvas.drawCircle(const Offset(17.0, 7.0), 1.0, dot);
      case SocialGlyph.tiktok:
        canvas.drawPath(
          Path()
            ..moveTo(13.4, 3.6)
            ..lineTo(13.4, 14.2),
          stroke,
        );
        canvas.drawCircle(const Offset(10.2, 14.8), 3.2, stroke);
        canvas.drawPath(
          Path()
            ..moveTo(13.4, 3.8)
            ..cubicTo(14.0, 6.6, 16.0, 8.4, 19.2, 8.7),
          stroke,
        );
      case SocialGlyph.whatsapp:
        // The bubble carries the handset: the two together are the mark, and
        // neither on its own would say which app this is.
        canvas.drawPath(
          Path()..addRRect(
            RRect.fromRectAndRadius(const Rect.fromLTWH(2.6, 3.2, 18.8, 15.2), const Radius.circular(5.4)),
          ),
          stroke,
        );
        canvas.drawPath(
          Path()
            ..moveTo(7.4, 18.2)
            ..lineTo(6.0, 21.6)
            ..lineTo(10.6, 18.4),
          stroke,
        );
        canvas.drawPath(
          Path()
            ..moveTo(9.6, 7.2)
            ..cubicTo(8.6, 10.4, 11.4, 14.0, 14.8, 14.0)
            ..lineTo(15.8, 12.3)
            ..lineTo(13.7, 10.9)
            ..lineTo(12.4, 12.0)
            ..cubicTo(11.2, 11.2, 10.4, 10.2, 10.0, 9.0)
            ..lineTo(11.1, 7.8)
            ..close(),
          stroke,
        );
      case SocialGlyph.call:
        canvas.drawPath(
          Path()
            ..moveTo(7.6, 3.4)
            ..lineTo(10.2, 3.4)
            ..lineTo(11.2, 7.6)
            ..lineTo(9.4, 9.0)
            ..cubicTo(10.6, 12.4, 12.6, 14.4, 16.0, 15.6)
            ..lineTo(17.4, 13.8)
            ..lineTo(21.6, 14.8)
            ..lineTo(21.6, 17.4)
            ..cubicTo(21.6, 19.2, 20.2, 20.6, 18.4, 20.4)
            ..cubicTo(10.6, 19.4, 4.6, 13.4, 3.6, 5.6)
            ..cubicTo(3.4, 3.8, 4.8, 2.4, 6.6, 2.4)
            ..close(),
          stroke,
        );
    }
    canvas.restore();
  }

  @override
  bool shouldRepaint(_GlyphPainter old) => old.glyph != glyph || old.color != color;
}
