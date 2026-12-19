// Shared building blocks: cards, level dots, readiness ring, skeletons, error state, async loader.
import 'dart:math' as math;

import 'package:material_ui/material_ui.dart';

import '../api.dart';
import '../state.dart';
import '../theme.dart';

/// Thin-bordered surface. [hot] marks the one card that matters most on a screen.
class PCard extends StatelessWidget {
  const PCard({super.key, required this.child, this.padding = const EdgeInsets.all(16), this.onTap, this.hot = false});
  final Widget child;
  final EdgeInsets padding;
  final VoidCallback? onTap;
  final bool hot;

  @override
  Widget build(BuildContext context) {
    final p = PP.of(context);
    final radius = BorderRadius.circular(hot ? R.hero : R.card);
    return Material(
      color: p.surface,
      shape: RoundedRectangleBorder(borderRadius: radius, side: BorderSide(color: hot ? p.primary : p.line)),
      clipBehavior: Clip.antiAlias,
      child: InkWell(onTap: onTap, child: Padding(padding: padding, child: child)),
    );
  }
}

/// Small sentence-case label above a heading.
class Kicker extends StatelessWidget {
  const Kicker(this.text, {super.key, this.color});
  final String text;
  final Color? color;

  @override
  Widget build(BuildContext context) => Text(text,
      style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: color ?? PP.of(context).primary));
}

class Muted extends StatelessWidget {
  const Muted(this.text, {super.key, this.size = 13, this.maxLines});
  final String text;
  final double size;
  final int? maxLines;

  @override
  Widget build(BuildContext context) => Text(text,
      maxLines: maxLines,
      overflow: maxLines == null ? null : TextOverflow.ellipsis,
      style: TextStyle(fontSize: size, color: PP.of(context).muted, height: 1.4));
}

class Tag extends StatelessWidget {
  const Tag(this.text, {super.key, this.color});
  final String text;
  final Color? color;

  @override
  Widget build(BuildContext context) {
    final p = PP.of(context);
    final c = color ?? p.muted;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(
        color: c.withValues(alpha: 0.10),
        borderRadius: BorderRadius.circular(99),
        border: Border.all(color: c.withValues(alpha: 0.35)),
      ),
      child: Text(text, style: TextStyle(fontSize: 12, color: c, fontWeight: FontWeight.w600)),
    );
  }
}

class SectionHead extends StatelessWidget {
  const SectionHead(this.title, {super.key, this.action, this.onAction});
  final String title;
  final String? action;
  final VoidCallback? onAction;

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.fromLTRB(2, 22, 2, 8),
        child: Row(children: [
          Expanded(child: Text(title, style: heading(context, 18))),
          if (action != null) TextButton(onPressed: onAction, child: Text(action!)),
        ]),
      );
}

/// Four dots for levels 1 to 4. Filled up to [level]; a ring marks the level the job [need]s.
class LevelDots extends StatelessWidget {
  const LevelDots({super.key, required this.level, this.need, this.size = 10});
  final int level;
  final int? need;
  final double size;

  @override
  Widget build(BuildContext context) {
    final p = PP.of(context);
    final met = need != null && level >= need!;
    final fill = met ? p.ok : p.primary;
    return Semantics(
      label: 'level $level of 4${need != null ? ', needs $need' : ''}',
      child: Row(mainAxisSize: MainAxisSize.min, children: [
        for (var i = 1; i <= 4; i++)
          Container(
            width: size + 6,
            height: size + 6,
            alignment: Alignment.center,
            margin: const EdgeInsets.only(right: 2),
            decoration: need == i
                ? BoxDecoration(shape: BoxShape.circle, border: Border.all(color: met ? p.ok : p.warn, width: 1.5))
                : null,
            child: Container(
              width: size,
              height: size,
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                color: i <= level ? fill : p.line,
              ),
            ),
          ),
      ]),
    );
  }
}

/// Readiness ring for the target job.
class ReadyRing extends StatelessWidget {
  const ReadyRing({super.key, required this.pct, this.size = 88});
  final int pct;
  final double size;

  @override
  Widget build(BuildContext context) {
    final p = PP.of(context);
    return SizedBox.square(
      dimension: size,
      child: TweenAnimationBuilder<double>(
        tween: Tween(begin: 0, end: pct / 100),
        duration: const Duration(milliseconds: 600),
        curve: Curves.easeOutCubic,
        builder: (context, v, _) => CustomPaint(
          painter: _RingPainter(v, p.line, pct >= 100 ? p.ok : p.primary),
          child: Center(child: Text('$pct%', style: heading(context, size * 0.24))),
        ),
      ),
    );
  }
}

class _RingPainter extends CustomPainter {
  _RingPainter(this.v, this.track, this.ink);
  final double v;
  final Color track, ink;

  @override
  void paint(Canvas canvas, Size size) {
    final w = size.width * 0.09;
    final rect = Rect.fromLTWH(w / 2, w / 2, size.width - w, size.height - w);
    final pen = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = w
      ..strokeCap = StrokeCap.round;
    canvas.drawArc(rect, 0, 2 * math.pi, false, pen..color = track);
    if (v > 0) canvas.drawArc(rect, -math.pi / 2, 2 * math.pi * v, false, pen..color = ink);
  }

  @override
  bool shouldRepaint(_RingPainter o) => o.v != v || o.ink != ink || o.track != track;
}

/// Static skeleton block (no shimmer, cheap on low-end phones).
class Skel extends StatelessWidget {
  const Skel({super.key, this.h = 14, this.w, this.r = 8});
  final double h;
  final double? w;
  final double r;

  @override
  Widget build(BuildContext context) => Container(
        height: h,
        width: w,
        decoration: BoxDecoration(color: PP.of(context).line.withValues(alpha: 0.7), borderRadius: BorderRadius.circular(r)),
      );
}

class SkelCard extends StatelessWidget {
  const SkelCard({super.key, this.tall = false});
  final bool tall;

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.only(bottom: 12),
        child: PCard(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            const Skel(h: 12, w: 120),
            const SizedBox(height: 12),
            Skel(h: tall ? 60 : 24),
            const SizedBox(height: 12),
            const Skel(h: 12, w: 200),
          ]),
        ),
      );
}

class SkelList extends StatelessWidget {
  const SkelList({super.key, this.n = 3});
  final int n;

  @override
  Widget build(BuildContext context) => ListView(
        padding: const EdgeInsets.all(16),
        physics: const NeverScrollableScrollPhysics(),
        children: [for (var i = 0; i < n; i++) SkelCard(tall: i == 0)],
      );
}

class ErrorView extends StatelessWidget {
  const ErrorView({super.key, required this.error, required this.onRetry});
  final Object error;
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) {
    final p = PP.of(context);
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(28),
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          Icon(Icons.cloud_off_outlined, size: 40, color: p.muted),
          const SizedBox(height: 12),
          Text(context.t('cantReach'), style: heading(context, 20), textAlign: TextAlign.center),
          const SizedBox(height: 6),
          Muted(error is ApiError ? '$error' : 'Something went wrong. Try again.', size: 14),
          const SizedBox(height: 16),
          FilledButton.icon(onPressed: onRetry, icon: const Icon(Icons.refresh, size: 20), label: Text(context.t('retry'))),
        ]),
      ),
    );
  }
}

/// Loads data once (and again when [reloadKey] changes), with skeleton, error and retry.
class Fetch<T> extends StatefulWidget {
  const Fetch({super.key, required this.load, required this.builder, this.skeleton, this.reloadKey});
  final Future<T> Function() load;
  final Widget Function(BuildContext context, T data, Future<void> Function() reload) builder;
  final Widget? skeleton;
  final Object? reloadKey;

  @override
  State<Fetch<T>> createState() => _FetchState<T>();
}

class _FetchState<T> extends State<Fetch<T>> {
  T? _data;
  Object? _err;
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _run();
  }

  @override
  void didUpdateWidget(Fetch<T> old) {
    super.didUpdateWidget(old);
    if (old.reloadKey != widget.reloadKey) _run(quiet: true);
  }

  Future<void> _run({bool quiet = false}) async {
    if (!quiet) {
      setState(() {
        _loading = true;
        _err = null;
      });
    }
    try {
      final d = await widget.load();
      if (!mounted) return;
      setState(() {
        _data = d;
        _err = null;
        _loading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _err = e;
        _loading = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_err != null && _data == null) return ErrorView(error: _err!, onRetry: _run);
    if (_loading && _data == null) return widget.skeleton ?? const SkelList();
    return widget.builder(context, _data as T, () => _run(quiet: true));
  }
}

void toast(BuildContext context, String msg) {
  ScaffoldMessenger.of(context)
    ..hideCurrentSnackBar()
    ..showSnackBar(SnackBar(content: Text(msg), duration: const Duration(seconds: 3)));
}

/// Tappable row with a trailing widget, used in lists inside cards.
class LinkRow extends StatelessWidget {
  const LinkRow({super.key, required this.title, this.sub, this.leading, this.trailing, this.onTap, this.dim = false});
  final String title;
  final String? sub;
  final Widget? leading;
  final Widget? trailing;
  final VoidCallback? onTap;
  final bool dim;

  @override
  Widget build(BuildContext context) {
    final p = PP.of(context);
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(R.button),
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 12, horizontal: 4),
        child: Row(children: [
          if (leading != null) ...[leading!, const SizedBox(width: 12)],
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(title,
                  style: TextStyle(
                      fontSize: 15, fontWeight: FontWeight.w500, color: dim ? p.muted : p.text, height: 1.3)),
              if (sub != null) ...[const SizedBox(height: 2), Muted(sub!, size: 12)],
            ]),
          ),
          if (trailing != null) ...[const SizedBox(width: 10), trailing!],
        ]),
      ),
    );
  }
}

class Chevron extends StatelessWidget {
  const Chevron({super.key});
  @override
  Widget build(BuildContext context) => Icon(Icons.chevron_right, size: 20, color: PP.of(context).muted);
}

int asInt(Object? v) => v is num ? v.toInt() : int.tryParse('$v') ?? 0;
int? asIntN(Object? v) => v == null ? null : asInt(v);
List<Json> asList(Object? v) => v is List ? v.map((e) => (e as Map).cast<String, dynamic>()).toList() : <Json>[];
String ymd(Object? iso) => iso is String && iso.length >= 10 ? iso.substring(0, 10) : '';
