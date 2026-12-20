// Shared building blocks: cards, kicker, tags, level dots, bars, readiness ring, skeletons, empty and error
// states, an async loader with retry, and small parsing helpers.
import 'dart:math' as math;

import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';

import '../api.dart';
import '../state.dart';
import '../theme.dart';

/// Inked card. [hot] marks the one card that matters most on a screen: hard shadow and a lime top strip.
class PCard extends StatelessWidget {
  const PCard({
    super.key,
    required this.child,
    this.padding = const EdgeInsets.all(16),
    this.onTap,
    this.hot = false,
    this.color,
    this.dim = false,
  });
  final Widget child;
  final EdgeInsets padding;
  final VoidCallback? onTap;
  final bool hot, dim;
  final Color? color;

  @override
  Widget build(BuildContext context) {
    final p = PP.of(context);
    final radius = BorderRadius.circular(R.card);
    final inner = Material(
      color: color ?? p.surface,
      shape: RoundedRectangleBorder(
          borderRadius: radius, side: BorderSide(color: dim ? p.line2 : p.text, width: 1.5)),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: hot
            ? Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                Container(height: 8, decoration: BoxDecoration(color: p.mk, border: Border(bottom: BorderSide(color: p.text, width: 1.5)))),
                Padding(padding: padding, child: child),
              ])
            : Padding(padding: padding, child: child),
      ),
    );
    if (!hot) return inner;
    return DecoratedBox(decoration: BoxDecoration(borderRadius: radius, boxShadow: p.hard), child: inner);
  }
}

/// Lime highlighter label above a heading.
class Kicker extends StatelessWidget {
  const Kicker(this.text, {super.key, this.color});
  final String text;
  final Color? color;

  @override
  Widget build(BuildContext context) {
    final p = PP.of(context);
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
      decoration: BoxDecoration(color: color ?? p.mk, borderRadius: BorderRadius.circular(R.tag)),
      child: Text(text,
          maxLines: 2,
          overflow: TextOverflow.ellipsis,
          style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w800, color: color == null ? p.onMk : Colors.white)),
    );
  }
}

class Muted extends StatelessWidget {
  const Muted(this.text, {super.key, this.size = 13, this.maxLines, this.align});
  final String text;
  final double size;
  final int? maxLines;
  final TextAlign? align;

  @override
  Widget build(BuildContext context) => Text(text,
      maxLines: maxLines,
      textAlign: align,
      overflow: maxLines == null ? null : TextOverflow.ellipsis,
      style: TextStyle(fontSize: size, color: PP.of(context).muted, height: 1.4));
}

class Tag extends StatelessWidget {
  const Tag(this.text, {super.key, this.color, this.hi = false});
  final String text;
  final Color? color;

  /// Highlighter tag (lime fill).
  final bool hi;

  @override
  Widget build(BuildContext context) {
    final p = PP.of(context);
    final c = color ?? p.text;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
      decoration: BoxDecoration(
        color: hi ? p.mk : Colors.transparent,
        borderRadius: BorderRadius.circular(R.tag),
        border: Border.all(color: hi ? p.text : (color ?? p.line2)),
      ),
      child: Text(text,
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: TextStyle(fontSize: 12, color: hi ? p.onMk : c, fontWeight: FontWeight.w800)),
    );
  }
}

class SectionHead extends StatelessWidget {
  const SectionHead(this.title, {super.key, this.action, this.onAction, this.note});
  final String title;
  final String? action, note;
  final VoidCallback? onAction;

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.fromLTRB(2, 22, 0, 8),
        child: Row(children: [
          Expanded(child: Text(title, style: heading(context, 18))),
          if (note != null) Muted(note!, size: 12),
          if (action != null) TextButton(onPressed: onAction, child: Text(action!)),
        ]),
      );
}

/// Flat progress bar with an inked frame. [mk] fills it with the highlighter.
class Bar extends StatelessWidget {
  const Bar({super.key, required this.pct, this.mk = false, this.h = 10});
  final num pct;
  final bool mk;
  final double h;

  @override
  Widget build(BuildContext context) {
    final p = PP.of(context);
    final v = (pct / 100).clamp(0, 1).toDouble();
    return Semantics(
      value: '${pct.round()}%',
      child: Container(
        height: h,
        decoration: BoxDecoration(color: p.surface2, border: Border.all(color: p.text, width: 1.5)),
        alignment: Alignment.centerLeft,
        child: FractionallySizedBox(widthFactor: v, child: Container(color: mk ? p.mk : p.primary)),
      ),
    );
  }
}

/// Square icon well. [on] = earned or done (lime fill).
class IconWell extends StatelessWidget {
  const IconWell(this.icon, {super.key, this.on = false, this.size = 40});
  final IconData icon;
  final bool on;
  final double size;

  @override
  Widget build(BuildContext context) {
    final p = PP.of(context);
    return Container(
      width: size,
      height: size,
      decoration: BoxDecoration(
        color: on ? p.mk : p.surface2,
        borderRadius: BorderRadius.circular(R.button),
        border: Border.all(color: p.text, width: 1.5),
      ),
      child: Icon(icon, size: size * 0.5, color: on ? p.onMk : p.text),
    );
  }
}

/// Four squares for levels 1 to 4. Filled up to [level]; a ring marks the level the job [need]s.
class LevelDots extends StatelessWidget {
  const LevelDots({super.key, required this.level, this.need, this.size = 10});
  final int level;
  final int? need;
  final double size;

  @override
  Widget build(BuildContext context) {
    final p = PP.of(context);
    final met = need != null && level >= need!;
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
                ? BoxDecoration(border: Border.all(color: met ? p.ok : p.bad, width: 1.5), borderRadius: BorderRadius.circular(2))
                : null,
            child: Container(
              width: size,
              height: size,
              decoration: BoxDecoration(
                color: i <= level ? (met ? p.mk : p.text) : Colors.transparent,
                border: Border.all(color: i <= level ? p.text : p.line2, width: 1.2),
              ),
            ),
          ),
      ]),
    );
  }
}

/// Level badge: "L2" box, lime at level 3 and 4.
class LevelBox extends StatelessWidget {
  const LevelBox(this.level, {super.key, this.label});
  final int? level;
  final String? label;

  @override
  Widget build(BuildContext context) {
    final p = PP.of(context);
    final l = level ?? 0;
    final hi = l >= 3;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 3),
      decoration: BoxDecoration(
        color: hi ? p.mk : p.surface2,
        borderRadius: BorderRadius.circular(4),
        border: Border.all(color: l == 0 ? p.line2 : p.text, width: 1.5),
      ),
      child: Text(label ?? (level == null ? '?' : 'L$l'),
          style: TextStyle(fontWeight: FontWeight.w900, fontSize: 13, color: hi ? p.onMk : (l == 0 ? p.muted : p.text))),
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
        duration: const Duration(milliseconds: 500),
        curve: Curves.easeOutCubic,
        builder: (context, v, _) => CustomPaint(
          painter: _RingPainter(v, p.surface2, p.text, p.mk),
          child: Center(child: Text('$pct%', style: heading(context, size * 0.24))),
        ),
      ),
    );
  }
}

class _RingPainter extends CustomPainter {
  _RingPainter(this.v, this.track, this.ink, this.mk);
  final double v;
  final Color track, ink, mk;

  @override
  void paint(Canvas canvas, Size size) {
    final w = size.width * 0.12;
    final rect = Rect.fromLTWH(w / 2, w / 2, size.width - w, size.height - w);
    final pen = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = w;
    canvas.drawArc(rect, 0, 2 * math.pi, false, pen..color = track);
    if (v > 0) canvas.drawArc(rect, -math.pi / 2, 2 * math.pi * v, false, pen..color = v >= 1 ? mk : ink);
    canvas.drawCircle(rect.center, size.width / 2 - 0.75, Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.5
      ..color = ink);
  }

  @override
  bool shouldRepaint(_RingPainter o) => o.v != v || o.ink != ink || o.track != track;
}

/// Static skeleton block (no shimmer, cheap on low-end phones).
class Skel extends StatelessWidget {
  const Skel({super.key, this.h = 14, this.w, this.r = 3});
  final double h;
  final double? w;
  final double r;

  @override
  Widget build(BuildContext context) => Container(
        height: h,
        width: w,
        decoration: BoxDecoration(color: PP.of(context).surface2, borderRadius: BorderRadius.circular(r)),
      );
}

class SkelCard extends StatelessWidget {
  const SkelCard({super.key, this.tall = false});
  final bool tall;

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.only(bottom: 12),
        child: PCard(
          dim: true,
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

class EmptyState extends StatelessWidget {
  const EmptyState({super.key, required this.title, this.body, this.icon = Icons.inbox_outlined, this.action});
  final String title;
  final String? body;
  final IconData icon;
  final Widget? action;

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 28, horizontal: 16),
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          IconWell(icon, size: 52),
          const SizedBox(height: 12),
          Text(title, style: heading(context, 18), textAlign: TextAlign.center),
          if (body != null) ...[const SizedBox(height: 6), Muted(body!, size: 14, align: TextAlign.center)],
          if (action != null) ...[const SizedBox(height: 14), action!],
        ]),
      );
}

class ErrorView extends StatelessWidget {
  const ErrorView({super.key, required this.error, required this.onRetry});
  final Object error;
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) => Center(
        child: SingleChildScrollView(
          child: EmptyState(
            icon: Icons.cloud_off_outlined,
            title: context.t('cantReach'),
            body: error is ApiError ? '$error' : context.t('somethingWrong'),
            action: FilledButton.icon(
                onPressed: onRetry, icon: const Icon(Icons.refresh, size: 20), label: Text(context.t('retry'))),
          ),
        ),
      );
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

/// Opens a link in the browser or the right app. Shows a toast when it cannot.
Future<void> openUrl(BuildContext context, String? url) async {
  final u = Uri.tryParse(url ?? '');
  final msg = context.t('cantOpen');
  final m = ScaffoldMessenger.of(context);
  if (u == null || !u.hasScheme) {
    m.showSnackBar(SnackBar(content: Text(msg)));
    return;
  }
  try {
    final ok = await launchUrl(u, mode: LaunchMode.externalApplication);
    if (!ok) m.showSnackBar(SnackBar(content: Text(msg)));
  } catch (_) {
    m.showSnackBar(SnackBar(content: Text(msg)));
  }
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
      child: ConstrainedBox(
        constraints: const BoxConstraints(minHeight: 52),
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 10, horizontal: 4),
          child: Row(children: [
            if (leading != null) ...[leading!, const SizedBox(width: 12)],
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(title,
                    style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700, color: dim ? p.muted : p.text, height: 1.3)),
                if (sub != null && sub!.isNotEmpty) ...[const SizedBox(height: 2), Muted(sub!, size: 12.5)],
              ]),
            ),
            if (trailing != null) ...[const SizedBox(width: 10), trailing!],
          ]),
        ),
      ),
    );
  }
}

class Chevron extends StatelessWidget {
  const Chevron({super.key});
  @override
  Widget build(BuildContext context) => Icon(Icons.arrow_forward, size: 18, color: PP.of(context).text);
}

/// Big result banner (pass = lime, miss = red).
class Banner2 extends StatelessWidget {
  const Banner2(this.text, {super.key, this.ok = true, this.trailing});
  final String text;
  final bool? ok;
  final String? trailing;

  @override
  Widget build(BuildContext context) {
    final p = PP.of(context);
    final bg = ok == true ? p.mk : ok == false ? p.bad : p.surface2;
    final fg = ok == true ? p.onMk : ok == false ? (p.isDark ? p.bg : Colors.white) : p.text;
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(R.card),
        border: Border.all(color: p.text, width: 2),
        boxShadow: p.hardSm,
      ),
      child: Row(children: [
        Expanded(child: Text(text, style: TextStyle(fontWeight: FontWeight.w900, fontSize: 17, color: fg))),
        if (trailing != null) Text(trailing!, style: TextStyle(fontWeight: FontWeight.w900, fontSize: 20, color: fg)),
      ]),
    );
  }
}

/// Quote block with an inked left rule and a highlighter wash.
class QuoteBox extends StatelessWidget {
  const QuoteBox(this.text, {super.key});
  final String text;

  @override
  Widget build(BuildContext context) {
    final p = PP.of(context);
    return Container(
      width: double.infinity,
      margin: const EdgeInsets.only(top: 6),
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
      decoration: BoxDecoration(color: p.primarySoft, border: Border(left: BorderSide(color: p.text, width: 4))),
      child: Text(text, style: const TextStyle(fontSize: 14, height: 1.4)),
    );
  }
}

/// Monospace block for code and given data.
class CodeBox extends StatelessWidget {
  const CodeBox(this.code, {super.key});
  final String code;

  @override
  Widget build(BuildContext context) {
    final p = PP.of(context);
    return Container(
      width: double.infinity,
      margin: const EdgeInsets.symmetric(vertical: 8),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: p.surface2,
        borderRadius: BorderRadius.circular(R.card),
        border: Border.all(color: p.text, width: 1.5),
      ),
      child: SingleChildScrollView(
        scrollDirection: Axis.horizontal,
        child: Text(code, style: TextStyle(fontFamily: 'monospace', fontSize: 13.5, height: 1.45, color: p.text)),
      ),
    );
  }
}

/// Primary full-width button with a busy spinner.
class BigButton extends StatelessWidget {
  const BigButton({super.key, required this.label, this.onPressed, this.icon, this.busy = false, this.ghost = false});
  final String label;
  final VoidCallback? onPressed;
  final IconData? icon;
  final bool busy, ghost;

  @override
  Widget build(BuildContext context) {
    final p = PP.of(context);
    final child = busy
        ? SizedBox.square(dimension: 20, child: CircularProgressIndicator(strokeWidth: 2.4, color: ghost ? p.text : p.onPrimary))
        : Row(mainAxisSize: MainAxisSize.min, children: [
            if (icon != null) ...[Icon(icon, size: 20), const SizedBox(width: 8)],
            Flexible(child: Text(label, textAlign: TextAlign.center)),
          ]);
    return SizedBox(
      width: double.infinity,
      height: 52,
      child: ghost
          ? OutlinedButton(onPressed: busy ? null : onPressed, child: child)
          : FilledButton(onPressed: busy ? null : onPressed, child: child),
    );
  }
}

int asInt(Object? v) => v is num ? v.toInt() : int.tryParse('$v') ?? 0;
int? asIntN(Object? v) => v == null ? null : asInt(v);
double asNum(Object? v) => v is num ? v.toDouble() : double.tryParse('$v') ?? 0;
Json asMap(Object? v) => v is Map ? v.cast<String, dynamic>() : <String, dynamic>{};
List<Json> asList(Object? v) =>
    v is List ? v.whereType<Map>().map((e) => e.cast<String, dynamic>()).toList() : <Json>[];
List<String> asStrList(Object? v) => v is List ? v.map((e) => '$e').toList() : <String>[];
String str(Object? v) => v == null ? '' : '$v';
String ymd(Object? iso) => iso is String && iso.length >= 10 ? iso.substring(0, 10) : '';

const _mon = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/// "20 Dec, 15:30" in local time.
String when(Object? iso, {bool time = true}) {
  final d = DateTime.tryParse('${iso ?? ''}')?.toLocal();
  if (d == null) return '';
  final hm = '${d.hour.toString().padLeft(2, '0')}:${d.minute.toString().padLeft(2, '0')}';
  return '${d.day} ${_mon[d.month - 1]}${time ? ', $hm' : ''}';
}
