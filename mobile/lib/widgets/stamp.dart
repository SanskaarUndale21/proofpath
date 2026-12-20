// ProofPath mark, same drawing as the web Mark: outer ring, dotted inner ring, a rising path.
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
        child: CustomPaint(painter: _StampPainter(color ?? PP.of(context).text)),
      );
}

class _StampPainter extends CustomPainter {
  _StampPainter(this.ink);
  final Color ink;

  @override
  void paint(Canvas canvas, Size size) {
    final k = size.width / 32;
    final c = Offset(16 * k, 16 * k);
    final stroke = Paint()
      ..color = ink
      ..style = PaintingStyle.stroke
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round;
    canvas.drawCircle(c, 14.5 * k, stroke..strokeWidth = 2 * k);
    final dot = Paint()..color = ink;
    const n = 22;
    for (var i = 0; i < n; i++) {
      final a = 2 * math.pi * i / n;
      canvas.drawCircle(c + Offset(math.cos(a), math.sin(a)) * (11 * k), 0.55 * k, dot);
    }
    final path = Path()
      ..moveTo(8.5 * k, 19.5 * k)
      ..lineTo(12.5 * k, 16 * k)
      ..lineTo(15.5 * k, 18.5 * k)
      ..lineTo(22.5 * k, 10.5 * k);
    canvas.drawPath(path, stroke..strokeWidth = 2.4 * k);
  }

  @override
  bool shouldRepaint(_StampPainter old) => old.ink != ink;
}

class Wordmark extends StatelessWidget {
  const Wordmark({super.key, this.size = 22});
  final double size;

  @override
  Widget build(BuildContext context) => Semantics(
        label: 'ProofPath',
        child: Row(mainAxisSize: MainAxisSize.min, children: [
          StampMark(size: size * 1.3),
          SizedBox(width: size * 0.35),
          Text('ProofPath', style: heading(context, size).copyWith(letterSpacing: -0.8)),
        ]),
      );
}
