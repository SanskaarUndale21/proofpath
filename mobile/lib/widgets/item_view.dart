// Renders every challenge kind. Answers go to the server; answer keys never reach the phone.
import 'package:material_ui/material_ui.dart';

import '../api.dart';
import '../state.dart';
import '../theme.dart';
import 'common.dart';

const _code = TextStyle(fontFamily: 'monospace', fontSize: 13.5, height: 1.45);

/// Parsons lines can be code or plain steps; only code gets the monospace face.
bool _looksLikeCode(String t) => t.startsWith(' ') || RegExp(r'[()=\[\]{};:<>]').hasMatch(t);

class ItemView extends StatefulWidget {
  const ItemView({super.key, required this.item, required this.busy, required this.onAnswer, this.skillName});
  final Json item;
  final bool busy;
  final void Function(String answer) onAnswer;
  final String? skillName;

  @override
  State<ItemView> createState() => _ItemViewState();
}

class _ItemViewState extends State<ItemView> {
  final _ctl = TextEditingController();
  List<String> placed = [];
  int? pick;

  @override
  void didUpdateWidget(ItemView old) {
    super.didUpdateWidget(old);
    if (old.item['item_id'] != widget.item['item_id'] || old.item['head'] != widget.item['head']) {
      _ctl.clear();
      placed = [];
      pick = null;
    }
  }

  @override
  void dispose() {
    _ctl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final it = widget.item;
    final kind = it['kind'] as String? ?? '';
    final label = {
      'predict_output': 'kindPredict',
      'mcq': 'kindMcq',
      'parsons': 'kindParsons',
      'spot': 'kindSpot',
      'bugline': 'kindBug',
      'sort': 'kindSort',
      'slider': 'kindSlider',
    }[kind];
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Row(children: [
        Flexible(child: Kicker(label != null ? context.t(label) : kind)),
        const SizedBox(width: 8),
        Flexible(child: Tag(widget.skillName ?? '${it['skill_id']}')),
      ]),
      const SizedBox(height: 8),
      Text('${it['head']}', style: heading(context, 20, weight: FontWeight.w600)),
      const SizedBox(height: 6),
      ...switch (kind) {
        'predict_output' => _predict(context, it),
        'mcq' => _mcq(context, it),
        'parsons' => _parsons(context, it),
        'spot' => _spot(context, it),
        'bugline' => _bugline(context, it),
        'sort' => [SortItem(key: ValueKey('${it['item_id']}${it['head']}'), item: it, busy: widget.busy, onAnswer: widget.onAnswer)],
        'slider' => [SliderItem(key: ValueKey('${it['item_id']}${it['given']}'), item: it, busy: widget.busy, onAnswer: widget.onAnswer)],
        _ => [Muted('Unsupported task type: $kind')],
      },
    ]);
  }

  Widget _primary(String text, bool enabled, VoidCallback onTap) => Padding(
        padding: const EdgeInsets.only(top: 12),
        child: FilledButton(onPressed: enabled && !widget.busy ? onTap : null, child: Text(text)),
      );

  List<Widget> _predict(BuildContext context, Json it) => [
        if (it['code'] != null) CodeBox('${it['code']}'),
        TextField(
          controller: _ctl,
          autocorrect: false,
          enableSuggestions: false,
          style: _code.copyWith(fontSize: 15),
          decoration: InputDecoration(hintText: context.t('answer')),
          onChanged: (_) => setState(() {}),
          onSubmitted: (v) {
            if (v.trim().isNotEmpty && !widget.busy) widget.onAnswer(v);
          },
        ),
        _primary(context.t('next'), _ctl.text.trim().isNotEmpty, () => widget.onAnswer(_ctl.text)),
      ];

  List<Widget> _mcq(BuildContext context, Json it) {
    final p = PP.of(context);
    return [
      const SizedBox(height: 6),
      for (final o in ((it['options'] as List?) ?? const []).cast<String>())
        Padding(
          padding: const EdgeInsets.only(bottom: 8),
          child: OutlinedButton(
            style: OutlinedButton.styleFrom(
              alignment: Alignment.centerLeft,
              backgroundColor: p.surface,
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 14),
            ),
            onPressed: widget.busy ? null : () => widget.onAnswer(o),
            child: Text(o, style: const TextStyle(fontWeight: FontWeight.w500, height: 1.35)),
          ),
        ),
    ];
  }

  List<Widget> _parsons(BuildContext context, Json it) {
    final p = PP.of(context);
    final lines = asList(it['lines']);
    String text(String id) => '${lines.firstWhere((l) => '${l['id']}' == id, orElse: () => {'text': id})['text']}';
    Widget line(String t, {required bool isPlaced, required VoidCallback onTap}) => Padding(
          padding: const EdgeInsets.only(bottom: 6),
          child: Material(
            color: isPlaced ? p.primarySoft : p.surface,
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(8),
              side: BorderSide(color: isPlaced ? p.primary.withValues(alpha: 0.5) : p.line),
            ),
            child: InkWell(
              borderRadius: BorderRadius.circular(8),
              onTap: onTap,
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 11),
                child: Text(t,
                    style: _looksLikeCode(t)
                        ? _code.copyWith(color: p.text)
                        : TextStyle(fontSize: 14.5, height: 1.35, color: p.text)),
              ),
            ),
          ),
        );
    return [
      Muted(context.t('order')),
      const SizedBox(height: 8),
      Container(
        constraints: const BoxConstraints(minHeight: 56),
        padding: const EdgeInsets.all(8),
        decoration: BoxDecoration(
          color: p.surface2,
          borderRadius: BorderRadius.circular(R.button),
          border: Border.all(color: p.line),
        ),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          if (placed.isEmpty)
            Padding(padding: const EdgeInsets.all(10), child: Muted(context.t('buildsHere'))),
          for (final id in placed)
            line(text(id), isPlaced: true, onTap: () => setState(() => placed = [...placed]..remove(id))),
        ]),
      ),
      const SizedBox(height: 10),
      for (final l in lines.where((l) => !placed.contains('${l['id']}')))
        line('${l['text']}', isPlaced: false, onTap: () => setState(() => placed = [...placed, '${l['id']}'])),
      const SizedBox(height: 6),
      Row(children: [
        OutlinedButton(onPressed: placed.isEmpty ? null : () => setState(() => placed = []), child: Text(context.t('reset'))),
        const SizedBox(width: 10),
        Expanded(
          child: FilledButton(
            onPressed: placed.length == lines.length && !widget.busy ? () => widget.onAnswer(placed.join(',')) : null,
            child: Text(context.t('check')),
          ),
        ),
      ]),
    ];
  }

  List<Widget> _spot(BuildContext context, Json it) {
    final p = PP.of(context);
    final cols = ((it['columns'] as List?) ?? const []).map((e) => '$e').toList();
    final rows = ((it['rows'] as List?) ?? const []).map((r) => (r as List).map((e) => '$e').toList()).toList();
    TableRow row(List<String> cells, {int? index}) => TableRow(
          decoration: BoxDecoration(
            color: index == null ? p.surface2 : (pick == index ? p.primarySoft : null),
            border: Border(bottom: BorderSide(color: p.line)),
          ),
          children: [
            for (var j = 0; j < cells.length; j++)
              TableRowInkWell(
                onTap: index == null ? null : () => setState(() => pick = index),
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 12),
                  child: Text(cells[j],
                      style: index == null
                          ? TextStyle(fontWeight: FontWeight.w600, fontSize: 13, color: p.muted)
                          : (j > 0 ? _code.copyWith(color: p.text) : TextStyle(fontSize: 14, color: p.text))),
                ),
              ),
          ],
        );
    return [
      Muted(context.t('tapRow')),
      const SizedBox(height: 8),
      ClipRRect(
        borderRadius: BorderRadius.circular(R.button),
        child: Container(
          decoration: BoxDecoration(border: Border.all(color: p.line), borderRadius: BorderRadius.circular(R.button)),
          child: SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Table(
              defaultColumnWidth: const IntrinsicColumnWidth(),
              children: [row(cols), for (var i = 0; i < rows.length; i++) row(rows[i], index: i)],
            ),
          ),
        ),
      ),
      _primary(context.t('check'), pick != null, () => widget.onAnswer('$pick')),
    ];
  }

  List<Widget> _bugline(BuildContext context, Json it) {
    final p = PP.of(context);
    final lines = ((it['lines'] as List?) ?? const []).map((e) => '$e').toList();
    return [
      Container(
        margin: const EdgeInsets.symmetric(vertical: 8),
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
            color: p.surface2, borderRadius: BorderRadius.circular(R.button), border: Border.all(color: p.line)),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text('${context.t('expected')}: ${it['expected']}', style: TextStyle(color: p.ok, fontWeight: FontWeight.w600)),
          const SizedBox(height: 4),
          Text('${context.t('actual')}: ${it['actual']}', style: TextStyle(color: p.bad, fontWeight: FontWeight.w600)),
        ]),
      ),
      Muted(context.t('tapLine')),
      const SizedBox(height: 8),
      Container(
        decoration: BoxDecoration(
            color: p.surface2, borderRadius: BorderRadius.circular(R.button), border: Border.all(color: p.line)),
        padding: const EdgeInsets.all(4),
        child: Column(children: [
          for (var i = 0; i < lines.length; i++)
            Material(
              color: pick == i ? p.primarySoft : Colors.transparent,
              borderRadius: BorderRadius.circular(6),
              child: InkWell(
                borderRadius: BorderRadius.circular(6),
                onTap: () => setState(() => pick = i),
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 9),
                  child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    SizedBox(width: 24, child: Text('${i + 1}', style: _code.copyWith(color: p.muted))),
                    Expanded(
                      child: SingleChildScrollView(
                        scrollDirection: Axis.horizontal,
                        child: Text(lines[i], style: _code.copyWith(color: p.text)),
                      ),
                    ),
                  ]),
                ),
              ),
            ),
        ]),
      ),
      _primary(context.t('check'), pick != null, () => widget.onAnswer('$pick')),
    ];
  }
}


/// Drag cards into buckets. Long-press and drag a card onto a box, or tap a card then tap a box (works with
/// TalkBack too). The answer is "id:bucket" pairs sorted by id.
class SortItem extends StatefulWidget {
  const SortItem({super.key, required this.item, required this.busy, required this.onAnswer});
  final Json item;
  final bool busy;
  final void Function(String) onAnswer;

  @override
  State<SortItem> createState() => _SortItemState();
}

class _SortItemState extends State<SortItem> {
  final at = <String, int>{};
  String? sel;

  void _place(String id, int? b) => setState(() {
        if (b == null) {
          at.remove(id);
        } else {
          at[id] = b;
        }
        sel = null;
      });

  Widget _card(BuildContext context, Json c) {
    final p = PP.of(context);
    final id = '${c['id']}';
    final on = sel == id;
    final chip = Material(
      color: on ? p.mk : p.surface,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(4), side: BorderSide(color: p.text, width: 1.5)),
      child: InkWell(
        onTap: () => setState(() => sel = on ? null : id),
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 44),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
            child: Text('${c['text']}', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 13.5, color: on ? p.onMk : p.text)),
          ),
        ),
      ),
    );
    return LongPressDraggable<String>(
      data: id,
      delay: const Duration(milliseconds: 180),
      feedback: Material(color: Colors.transparent, child: ConstrainedBox(constraints: const BoxConstraints(maxWidth: 260), child: Opacity(opacity: 0.9, child: chip))),
      childWhenDragging: Opacity(opacity: 0.3, child: chip),
      child: Semantics(selected: on, button: true, child: chip),
    );
  }

  @override
  Widget build(BuildContext context) {
    final p = PP.of(context);
    final cards = asList(widget.item['cards']);
    final buckets = asStrList(widget.item['buckets']);
    final pool = cards.where((c) => !at.containsKey('${c['id']}')).toList();
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Muted(context.t('sortHow'), size: 13),
      const SizedBox(height: 8),
      DragTarget<String>(
        onAcceptWithDetails: (d) => _place(d.data, null),
        builder: (context, cand, _) => GestureDetector(
          onTap: sel != null && at.containsKey(sel) ? () => _place(sel!, null) : null,
          child: Container(
            constraints: const BoxConstraints(minHeight: 60),
            padding: const EdgeInsets.all(8),
            decoration: BoxDecoration(
              color: cand.isNotEmpty ? p.primarySoft : p.bg,
              borderRadius: BorderRadius.circular(R.card),
              border: Border.all(color: p.line2, width: 1.5),
            ),
            child: pool.isEmpty
                ? Center(child: Muted(context.t('sortDone')))
                : Wrap(spacing: 6, runSpacing: 6, children: [for (final c in pool) _card(context, c)]),
          ),
        ),
      ),
      const SizedBox(height: 10),
      for (var i = 0; i < buckets.length; i++)
        Padding(
          padding: const EdgeInsets.only(bottom: 8),
          child: DragTarget<String>(
            onAcceptWithDetails: (d) => _place(d.data, i),
            builder: (context, cand, _) => Container(
              decoration: BoxDecoration(
                color: cand.isNotEmpty ? p.primarySoft : p.surface,
                borderRadius: BorderRadius.circular(R.card),
                border: Border.all(color: p.text, width: cand.isNotEmpty || sel != null ? 2.5 : 1.5),
              ),
              child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                InkWell(
                  onTap: sel == null ? null : () => _place(sel!, i),
                  child: Container(
                    constraints: const BoxConstraints(minHeight: 44),
                    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
                    color: sel != null ? p.mk : p.surface2,
                    child: Row(children: [
                      Expanded(child: Text(buckets[i], style: TextStyle(fontWeight: FontWeight.w900, color: sel != null ? p.onMk : p.text))),
                      if (sel != null) Text(context.t('putHere'), style: TextStyle(fontSize: 11, fontWeight: FontWeight.w800, color: p.onMk)),
                      const SizedBox(width: 6),
                      Text('${cards.where((c) => at['${c['id']}'] == i).length}',
                          style: TextStyle(fontWeight: FontWeight.w900, color: sel != null ? p.onMk : p.text)),
                    ]),
                  ),
                ),
                Padding(
                  padding: const EdgeInsets.all(8),
                  child: Wrap(spacing: 6, runSpacing: 6, children: [
                    for (final c in cards.where((c) => at['${c['id']}'] == i)) _card(context, c),
                  ]),
                ),
              ]),
            ),
          ),
        ),
      const SizedBox(height: 4),
      Row(children: [
        OutlinedButton(onPressed: () => setState(() { at.clear(); sel = null; }), child: Text(context.t('reset'))),
        const SizedBox(width: 8),
        Expanded(
          child: FilledButton(
            onPressed: pool.isEmpty && !widget.busy
                ? () => widget.onAnswer(((at.keys.toList()..sort()).map((id) => '$id:${at[id]}')).join(','))
                : null,
            child: Text(context.t('check')),
          ),
        ),
      ]),
    ]);
  }
}

/// Set a number on an instrument (syringe, cylinder or meter). Starts at the minimum so it gives nothing away.
class SliderItem extends StatefulWidget {
  const SliderItem({super.key, required this.item, required this.busy, required this.onAnswer});
  final Json item;
  final bool busy;
  final void Function(String) onAnswer;

  @override
  State<SliderItem> createState() => _SliderItemState();
}

class _SliderItemState extends State<SliderItem> {
  late final double min = asNum(widget.item['min']), max = asNum(widget.item['max']);
  late final double step = asNum(widget.item['step']) == 0 ? 1 : asNum(widget.item['step']);
  late final int dp = ('${widget.item['step']}'.split('.').length > 1) ? '${widget.item['step']}'.split('.')[1].length : 0;
  late double v = min;
  bool touched = false;
  late final _c = TextEditingController(text: _f(min));

  String _f(double x) => x.toStringAsFixed(dp);

  void _set(double x) {
    final c = ((x / step).round() * step).clamp(min, max).toDouble();
    setState(() {
      v = double.parse(_f(c));
      touched = true;
      _c.text = _f(v);
    });
  }

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final p = PP.of(context);
    final it = widget.item;
    final pct = max == min ? 0.0 : (v - min) / (max - min);
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      if (it['given'] != null) CodeBox('${it['given']}'),
      Row(children: [
        Expanded(child: Text('${it['label'] ?? ''}', style: const TextStyle(fontWeight: FontWeight.w800))),
        SizedBox(
          width: 110,
          child: TextField(
            controller: _c,
            keyboardType: const TextInputType.numberWithOptions(decimal: true),
            textAlign: TextAlign.right,
            style: heading(context, 18),
            decoration: InputDecoration(suffixText: '${it['unit'] ?? ''}', isDense: true),
            onSubmitted: (t) => double.tryParse(t) != null ? _set(double.parse(t)) : null,
            onChanged: (t) {
              final x = double.tryParse(t);
              if (x != null && x >= min && x <= max) setState(() { v = x; touched = true; });
            },
          ),
        ),
      ]),
      const SizedBox(height: 10),
      // the instrument: a tube that fills, with ticks and a scale
      Container(
        height: 34,
        decoration: BoxDecoration(color: p.surface2, border: Border.all(color: p.text, width: 2), borderRadius: BorderRadius.circular(it['look'] == 'meter' ? 4 : 17)),
        clipBehavior: Clip.antiAlias,
        child: Stack(children: [
          FractionallySizedBox(widthFactor: pct.clamp(0, 1), child: Container(color: p.mk)),
          Row(children: [
            for (var k = 0; k < 10; k++)
              Expanded(child: Container(decoration: BoxDecoration(border: Border(right: BorderSide(color: p.text.withValues(alpha: k == 9 ? 0 : 0.5)))))),
          ]),
        ]),
      ),
      const SizedBox(height: 4),
      Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
        for (var k = 0; k <= 5; k++) Text(_f(min + (max - min) * k / 5), style: TextStyle(fontSize: 11, color: p.muted)),
      ]),
      Row(children: [
        IconButton(tooltip: context.t('less'), onPressed: () => _set(v - step), icon: const Icon(Icons.remove)),
        Expanded(
          child: Slider(
            min: min,
            max: max,
            divisions: ((max - min) / step).round().clamp(1, 5000),
            value: v.clamp(min, max),
            semanticFormatterCallback: (x) => '${_f(x)} ${it['unit'] ?? ''}',
            onChanged: _set,
          ),
        ),
        IconButton(tooltip: context.t('more'), onPressed: () => _set(v + step), icon: const Icon(Icons.add)),
      ]),
      const SizedBox(height: 6),
      FilledButton(onPressed: touched && !widget.busy ? () => widget.onAnswer(_f(v)) : null, child: Text(context.t('check'))),
    ]);
  }
}
