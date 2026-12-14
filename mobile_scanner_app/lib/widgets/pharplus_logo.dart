import 'package:flutter/material.dart';

/// PharPlus Brand Emblem (Capsule + Ascending Bars, strictly ZERO plus/cross sign).
class PharPlusLogo extends StatelessWidget {
  final double size;

  const PharPlusLogo({super.key, this.size = 56});

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: size,
      height: size,
      child: CustomPaint(painter: _PharPlusPainter()),
    );
  }
}

class _PharPlusPainter extends CustomPainter {
  @override
  void paint(Canvas canvas, Size size) {
    final w = size.width;
    final h = size.height;
    final bgRect = RRect.fromRectAndRadius(
      Rect.fromLTWH(w * 0.03, h * 0.03, w * 0.94, h * 0.94),
      Radius.circular(w * 0.24),
    );

    final bgPaint = Paint()
      ..shader = const LinearGradient(
        begin: Alignment.topLeft,
        end: Alignment.bottomRight,
        colors: [Color(0xFF0F172A), Color(0xFF1D4ED8)],
      ).createShader(Rect.fromLTWH(0, 0, w, h));
    canvas.drawRRect(bgRect, bgPaint);

    final rimPaint = Paint()
      ..color = const Color(0xFF38BDF8)
      ..style = PaintingStyle.stroke
      ..strokeWidth = (w * 0.035).clamp(1.2, 3.0);
    canvas.drawRRect(bgRect, rimPaint);

    // Sleek Medicine Capsule
    final capRect = RRect.fromRectAndRadius(
      Rect.fromLTWH(w * 0.21, h * 0.24, w * 0.58, h * 0.22),
      Radius.circular(h * 0.11),
    );
    canvas.drawRRect(capRect, Paint()..color = Colors.white);

    // Emerald capsule status dot
    canvas.drawCircle(
      Offset(w * 0.32, h * 0.35),
      h * 0.055,
      Paint()..color = const Color(0xFF10B981),
    );

    // Three ascending inventory bars (zero plus sign)
    canvas.drawRRect(
      RRect.fromRectAndRadius(
        Rect.fromLTWH(w * 0.24, h * 0.63, w * 0.12, h * 0.17),
        Radius.circular(w * 0.04),
      ),
      Paint()..color = const Color(0xFF38BDF8),
    );
    canvas.drawRRect(
      RRect.fromRectAndRadius(
        Rect.fromLTWH(w * 0.44, h * 0.56, w * 0.12, h * 0.24),
        Radius.circular(w * 0.04),
      ),
      Paint()..color = const Color(0xFF10B981),
    );
    canvas.drawRRect(
      RRect.fromRectAndRadius(
        Rect.fromLTWH(w * 0.64, h * 0.50, w * 0.12, h * 0.30),
        Radius.circular(w * 0.04),
      ),
      Paint()..color = const Color(0xFFF59E0B),
    );
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}
