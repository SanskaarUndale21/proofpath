// ProofPath mark: a violet ink stamp. Outer ring, dotted inner ring, a rising path that ends in a tick.
import 'dart:math' as math;

import 'package:material_ui/material_ui.dart';

import '../theme.dart';

class StampMark extends StatelessWidget {
  const StampMark({super.key, this.size = 32, this.color});
  final double size;
  final Color? color;

  @override
  Widget build(BuildContext context) => SizedBox.square(
        dimension: size,
        child: CustomPaint(painter: _StampPainter(color ?? PP.of(context).primary)),
      );
}

class _StampPainter extends CustomPainter {
  _StampPainter(this.ink);
  final Color ink;

  @override
  void paint(Canvas canvas, Size size) {
    final s = size.width;
    final c = Offset(s / 2, s / 2);
    final stroke = Paint()
      ..color = ink
      ..style = PaintingStyle.stroke
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round;

    // outer ring
    canvas.drawCircle(c, s * 0.46, stroke..strokeWidth = s * 0.06);

    // dotted inner ring
    final dot = Paint()..color = ink.withValues(alpha: 0.8);
    const n = 24;
    for (var i = 0; i < n; i++) {
      final a = 2 * math.pi * i / n;
      canvas.drawCircle(c + Offset(math.cos(a), math.sin(a)) * (s * 0.36), s * 0.018, dot);
    }

    // rising path ending in a tick
    final path = Path()
      ..moveTo(s * 0.24, s * 0.66)
      ..lineTo(s * 0.38, s * 0.56)
      ..lineTo(s * 0.47, s * 0.61)
      ..lineTo(s * 0.58, s * 0.47)
      ..moveTo(s * 0.55, s * 0.40)
      ..lineTo(s * 0.63, s * 0.48)
      ..lineTo(s * 0.78, s * 0.30);
    canvas.drawPath(path, stroke..strokeWidth = s * 0.075);
  }

  @override
  bool shouldRepaint(_StampPainter old) => old.ink != ink;
}

class Wordmark extends StatelessWidget {
  const Wordmark({super.key, this.size = 22});
  final double size;

  @override
  Widget build(BuildContext context) => Row(mainAxisSize: MainAxisSize.min, children: [
        StampMark(size: size * 1.35),
        SizedBox(width: size * 0.4),
        Text('ProofPath', style: heading(context, size)),
      ]);
}
