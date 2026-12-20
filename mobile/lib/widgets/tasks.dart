// Interactive task types, the phone versions of web components/challenge/{Tasks,Build}.jsx:
// put in order, connect the flow (tap to link), predict a number or date, fix the wrong line, explain it
// (voice or text), and build it (knobs; wiring boards point to the web). The server grades every answer.
import 'package:material_ui/material_ui.dart';

import '../api.dart';
import '../state.dart';
import '../theme.dart';
import 'common.dart';
import 'voice_input.dart';

typedef Submit = void Function(Json answer, {int? runs});

class TaskBody extends StatelessWidget {
  const TaskBody({super.key, required this.task, required this.busy, required this.onSubmit, this.onPaste, this.onRun});
  final Json task;
  final bool busy;
  final Submit onSubmit;
  final VoidCallback? onPaste, onRun;

  @override
  Widget build(BuildContext context) => switch ('${task['kind']}') {
        'order' => OrderTask(task: task, busy: busy, onSubmit: onSubmit),
        'flow' => FlowTask(task: task, busy: busy, onSubmit: onSubmit),
        'predict' => PredictTask(task: task, busy: busy, onSubmit: onSubmit),
        'fix' => FixTask(task: task, busy: busy, onSubmit: onSubmit),
        'explain' => ExplainTask(task: task, busy: busy, onSubmit: onSubmit),
        'build' => BuildTask(task: task, busy: busy, onSubmit: onSubmit, onRun: onRun),
        _ => Muted('Unsupported task: ${task['kind']}'),
      };
}

Json _body(Json t) => asMap(t['body']);

// ---------------- put in order ----------------
class OrderTask extends StatefulWidget {
  const OrderTask({super.key, required this.task, required this.busy, required this.onSubmit});
  final Json task;
  final bool busy;
  final Submit onSubmit;

  @override
  State<OrderTask> createState() => _OrderTaskState();
}

class _OrderTaskState extends State<OrderTask> {
  late List<Json> list = asList(_body(widget.task)['steps']);
  int? pick;

  void _move(int from, int to) => setState(() {
        final x = list.removeAt(from);
        list.insert(to, x);
      });

  void _tap(int i) {
    if (pick == null) {
      setState(() => pick = i);
    } else {
      if (pick != i) _move(pick!, i);
      setState(() => pick = null);
    }
  }

  @override
  Widget build(BuildContext context) {
    final p = PP.of(context);
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      for (var i = 0; i < list.length; i++)
        Padding(
          padding: const EdgeInsets.only(bottom: 6),
          child: Material(
            color: pick == i ? p.mk : p.surface,
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(R.button),
              side: BorderSide(color: pick != null && pick != i ? p.line2 : p.text, width: 1.5),
            ),
            clipBehavior: Clip.antiAlias,
            child: InkWell(
              onTap: () => _tap(i),
              child: Padding(
                padding: const EdgeInsets.only(left: 10),
                child: Row(children: [
                  Text('${i + 1}', style: heading(context, 18, color: pick == i ? p.onMk : null)),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Padding(
                      padding: const EdgeInsets.symmetric(vertical: 10),
                      child: Text('${list[i]['text']}',
                          style: TextStyle(fontSize: 14.5, fontWeight: FontWeight.w600, color: pick == i ? p.onMk : p.text)),
                    ),
                  ),
                  if (pick != null && pick != i) Padding(
                    padding: const EdgeInsets.only(right: 6),
                    child: Text(context.t('moveHere'), style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w800)),
                  ),
                  IconButton(
                    tooltip: context.t('moveUp'),
                    onPressed: i == 0 ? null : () => _move(i, i - 1),
                    icon: const Icon(Icons.arrow_upward, size: 20),
                  ),
                  IconButton(
                    tooltip: context.t('moveDown'),
                    onPressed: i == list.length - 1 ? null : () => _move(i, i + 1),
                    icon: const Icon(Icons.arrow_downward, size: 20),
                  ),
                ]),
              ),
            ),
          ),
        ),
      Muted(context.t('orderTip'), size: 12.5),
      const SizedBox(height: 10),
      BigButton(
        label: context.t('submit'),
        busy: widget.busy,
        onPressed: () => widget.onSubmit({'order': list.map((s) => s['id']).toList()}),
      ),
    ]);
  }
}

// ---------------- connect the flow ----------------
/// Phone version of the flow board: for every box, pick the box it leads to (decisions pick a yes and a no).
class FlowTask extends StatefulWidget {
  const FlowTask({super.key, required this.task, required this.busy, required this.onSubmit});
  final Json task;
  final bool busy;
  final Submit onSubmit;

  @override
  State<FlowTask> createState() => _FlowTaskState();
}

class _FlowTaskState extends State<FlowTask> {
  late final List<Json> nodes = asList(_body(widget.task)['nodes']);
  final links = <String, String>{}; // "id|branch" -> target id

  String _text(String id) => '${nodes.firstWhere((n) => n['id'] == id, orElse: () => {'text': id})['text']}';

  Future<void> _pick(String from, String branch) async {
    final p = PP.of(context);
    final key = '$from|$branch';
    final r = await showModalBottomSheet<String>(
      context: context,
      useSafeArea: true,
      isScrollControlled: true,
      builder: (c) => ListView(shrinkWrap: true, padding: const EdgeInsets.fromLTRB(16, 0, 16, 24), children: [
        Text(c.t('leadsTo'), style: heading(c, 18)),
        const SizedBox(height: 4),
        Muted('${_text(from)}${branch.isEmpty ? '' : ', ${c.t(branch)}'}'),
        const SizedBox(height: 10),
        for (final n in nodes.where((n) => n['id'] != from && n['kind'] != 'start'))
          Padding(
            padding: const EdgeInsets.only(bottom: 6),
            child: PCard(
              padding: const EdgeInsets.all(12),
              color: links[key] == n['id'] ? p.mk : null,
              onTap: () => Navigator.pop(c, '${n['id']}'),
              child: Row(children: [
                Icon(_kindIcon('${n['kind']}'), size: 18),
                const SizedBox(width: 8),
                Expanded(child: Text('${n['text']}', style: const TextStyle(fontWeight: FontWeight.w700))),
              ]),
            ),
          ),
        if (links.containsKey(key))
          TextButton(onPressed: () => Navigator.pop(c, ''), child: Text(c.t('removeLink'))),
      ]),
    );
    if (r == null) return;
    setState(() => r.isEmpty ? links.remove(key) : links[key] = r);
  }

  @override
  Widget build(BuildContext context) {
    final p = PP.of(context);
    Widget slot(String from, String branch) {
      final to = links['$from|$branch'];
      return Padding(
        padding: const EdgeInsets.only(top: 6),
        child: OutlinedButton(
          style: OutlinedButton.styleFrom(
            alignment: Alignment.centerLeft,
            backgroundColor: to != null ? p.primarySoft : null,
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 10),
            side: BorderSide(color: to != null ? p.text : p.line2, width: to != null ? 2 : 1.5),
          ),
          onPressed: () => _pick(from, branch),
          child: Row(children: [
            if (branch.isNotEmpty) Tag(context.t(branch), color: branch == 'yes' ? p.ok : p.bad),
            if (branch.isNotEmpty) const SizedBox(width: 8),
            const Icon(Icons.subdirectory_arrow_right, size: 18),
            const SizedBox(width: 6),
            Expanded(
              child: Text(to == null ? context.t('pickNext') : _text(to),
                  style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.w700, color: to == null ? p.muted : p.text)),
            ),
          ]),
        ),
      );
    }

    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      for (final n in nodes)
        Padding(
          padding: const EdgeInsets.only(bottom: 10),
          child: Container(
            padding: const EdgeInsets.all(10),
            decoration: BoxDecoration(
              color: n['kind'] == 'start' ? p.mk : p.surface,
              borderRadius: BorderRadius.circular(n['kind'] == 'decision' ? 14 : R.card),
              border: Border.all(color: p.text, width: 1.5),
            ),
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Row(children: [
                Icon(_kindIcon('${n['kind']}'), size: 18, color: n['kind'] == 'start' ? p.onMk : p.text),
                const SizedBox(width: 8),
                Expanded(
                  child: Text('${n['text']}',
                      style: TextStyle(fontWeight: FontWeight.w800, color: n['kind'] == 'start' ? p.onMk : p.text)),
                ),
              ]),
              if (n['kind'] == 'decision') ...[slot('${n['id']}', 'yes'), slot('${n['id']}', 'no')]
              else if (n['kind'] != 'end') slot('${n['id']}', ''),
            ]),
          ),
        ),
      Muted(context.t('flowTip'), size: 12.5),
      const SizedBox(height: 10),
      BigButton(
        label: context.t('submit'),
        busy: widget.busy,
        onPressed: links.isEmpty
            ? null
            : () => widget.onSubmit({
                  'edges': [
                    for (final e in links.entries)
                      {'source': e.key.split('|')[0], 'target': e.value, 'branch': e.key.split('|')[1]},
                  ],
                }),
      ),
    ]);
  }
}

IconData _kindIcon(String k) => switch (k) {
      'start' => Icons.play_arrow,
      'decision' => Icons.help_outline,
      'end' => Icons.flag_outlined,
      _ => Icons.crop_square,
    };

// ---------------- predict ----------------
class PredictTask extends StatefulWidget {
  const PredictTask({super.key, required this.task, required this.busy, required this.onSubmit});
  final Json task;
  final bool busy;
  final Submit onSubmit;

  @override
  State<PredictTask> createState() => _PredictTaskState();
}

class _PredictTaskState extends State<PredictTask> {
  late final Json b = _body(widget.task);
  late final Json inp = asMap(b['input']);
  late final TextEditingController _c = TextEditingController(text: inp['min'] != null ? _fmt(asNum(inp['min'])) : '');
  bool touched = false;
  DateTime? date;

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  String _fmt(double v) => v == v.roundToDouble() ? '${v.toInt()}' : v.toStringAsFixed(3).replaceFirst(RegExp(r'0+$'), '');

  @override
  Widget build(BuildContext context) {
    final p = PP.of(context);
    final given = b['given'] as List?;
    final matrix = b['matrix'] as List?;
    final isDate = inp['kind'] == 'date';
    final hasRange = inp['min'] != null && inp['max'] != null;
    final v = double.tryParse(_c.text) ?? asNum(inp['min']);
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      if (b['code'] != null) CodeBox('${b['code']}'),
      if (given != null)
        Container(
          margin: const EdgeInsets.symmetric(vertical: 6),
          decoration: BoxDecoration(border: Border.all(color: p.text, width: 1.5), borderRadius: BorderRadius.circular(R.card)),
          child: Column(children: [
            for (final r in given)
              Container(
                decoration: BoxDecoration(border: Border(bottom: BorderSide(color: p.line2))),
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
                child: Row(children: [
                  Expanded(child: Text('${(r as List).first}', style: TextStyle(color: p.muted, fontWeight: FontWeight.w700))),
                  Text('${r.last}', style: const TextStyle(fontWeight: FontWeight.w800)),
                ]),
              ),
          ]),
        ),
      if (matrix != null) CodeBox(matrix.map((r) => (r as List).join('   ')).join('\n')),
      const SizedBox(height: 8),
      Kicker(context.t('yourGuess')),
      const SizedBox(height: 8),
      if (isDate)
        OutlinedButton.icon(
          onPressed: () async {
            final d = await showDatePicker(context: context, firstDate: DateTime(1990), lastDate: DateTime(2100), initialDate: date ?? DateTime.now());
            if (d != null) setState(() => date = d);
          },
          icon: const Icon(Icons.event),
          label: Text(date == null ? context.t('pickDate') : date!.toIso8601String().substring(0, 10)),
        )
      else ...[
        if (hasRange)
          Slider(
            min: asNum(inp['min']),
            max: asNum(inp['max']),
            divisions: inp['step'] != null ? ((asNum(inp['max']) - asNum(inp['min'])) / asNum(inp['step'])).round().clamp(1, 1000) : null,
            value: v.clamp(asNum(inp['min']), asNum(inp['max'])),
            label: _c.text,
            onChanged: (x) => setState(() {
              _c.text = _fmt(x);
              touched = true;
            }),
          ),
        TextField(
          controller: _c,
          keyboardType: const TextInputType.numberWithOptions(decimal: true, signed: true),
          style: heading(context, 22),
          decoration: InputDecoration(hintText: '0', suffixText: '${inp['unit'] ?? ''}'),
          onChanged: (_) => setState(() => touched = true),
        ),
      ],
      const SizedBox(height: 12),
      BigButton(
        label: context.t('submit'),
        busy: widget.busy,
        onPressed: isDate
            ? (date == null ? null : () => widget.onSubmit({'value': date!.toIso8601String().substring(0, 10)}))
            : (!touched || _c.text.trim().isEmpty ? null : () => widget.onSubmit({'value': _c.text.trim()})),
      ),
    ]);
  }
}

// ---------------- fix it ----------------
class FixTask extends StatefulWidget {
  const FixTask({super.key, required this.task, required this.busy, required this.onSubmit});
  final Json task;
  final bool busy;
  final Submit onSubmit;

  @override
  State<FixTask> createState() => _FixTaskState();
}

class _FixTaskState extends State<FixTask> {
  late final Json b = _body(widget.task);
  late final Json fix = asMap(b['fix']);
  final _c = TextEditingController();
  int? line;

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  void _pick(int i) {
    final lines = asStrList(b['lines']);
    setState(() {
      line = i;
      _c.text = fix['prefill'] == true && i < lines.length ? lines[i].trim() : '';
    });
  }

  @override
  Widget build(BuildContext context) {
    final p = PP.of(context);
    final table = b['style'] == 'table';
    final code = b['style'] == 'code';
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Kicker(context.t('tapLine')),
      const SizedBox(height: 8),
      if (table)
        Container(
          decoration: BoxDecoration(border: Border.all(color: p.text, width: 1.5), borderRadius: BorderRadius.circular(R.card)),
          clipBehavior: Clip.antiAlias,
          child: SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: DataTable(
              showCheckboxColumn: false,
              headingRowHeight: 38,
              dataRowMinHeight: 44,
              columnSpacing: 16,
              columns: [for (final c in asStrList(b['cols'])) DataColumn(label: Text(c, style: const TextStyle(fontWeight: FontWeight.w800)))],
              rows: [
                for (var i = 0; i < (b['rows'] as List? ?? const []).length; i++)
                  DataRow(
                    selected: line == i,
                    color: WidgetStatePropertyAll(line == i ? p.mk : null),
                    onSelectChanged: (_) => _pick(i),
                    cells: [
                      for (final x in (b['rows'] as List)[i] as List)
                        DataCell(Text('$x', style: TextStyle(color: line == i ? p.onMk : p.text))),
                    ],
                  ),
              ],
            ),
          ),
        )
      else
        Container(
          decoration: BoxDecoration(
            color: code ? p.surface2 : p.surface,
            border: Border.all(color: p.text, width: 1.5),
            borderRadius: BorderRadius.circular(R.card),
          ),
          clipBehavior: Clip.antiAlias,
          child: Column(children: [
            for (final (i, l) in asStrList(b['lines']).indexed)
              InkWell(
                onTap: l.trim().isEmpty ? null : () => _pick(i),
                child: Container(
                  width: double.infinity,
                  constraints: const BoxConstraints(minHeight: 40),
                  color: line == i ? p.mk : null,
                  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 8),
                  child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    SizedBox(width: 22, child: Text('${i + 1}', style: TextStyle(color: line == i ? p.onMk : p.muted, fontSize: 12))),
                    Expanded(
                      child: Text(l.isEmpty ? ' ' : l,
                          style: TextStyle(
                            fontFamily: code ? 'monospace' : null,
                            fontSize: code ? 13 : 14.5,
                            color: line == i ? p.onMk : p.text,
                          )),
                    ),
                  ]),
                ),
              ),
          ]),
        ),
      if (line != null) ...[
        const SizedBox(height: 12),
        Text('${fix['label'] ?? context.t('fixLabel')}', style: const TextStyle(fontWeight: FontWeight.w800)),
        const SizedBox(height: 6),
        TextField(
          controller: _c,
          autofocus: true,
          maxLines: code ? 2 : 3,
          minLines: 1,
          keyboardType: fix['kind'] == 'number' ? const TextInputType.numberWithOptions(decimal: true) : TextInputType.multiline,
          style: TextStyle(fontFamily: code ? 'monospace' : null),
          decoration: InputDecoration(suffixText: '${fix['unit'] ?? ''}'),
          onChanged: (_) => setState(() {}),
        ),
      ],
      const SizedBox(height: 12),
      BigButton(
        label: context.t('submit'),
        busy: widget.busy,
        onPressed: line == null || _c.text.trim().isEmpty ? null : () => widget.onSubmit({'line': line, 'fix': _c.text}),
      ),
    ]);
  }
}

// ---------------- explain it (voice or text) ----------------
class ExplainTask extends StatefulWidget {
  const ExplainTask({super.key, required this.task, required this.busy, required this.onSubmit});
  final Json task;
  final bool busy;
  final Submit onSubmit;

  @override
  State<ExplainTask> createState() => _ExplainTaskState();
}

class _ExplainTaskState extends State<ExplainTask> {
  final _c = TextEditingController();
  bool voice = false;

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final b = _body(widget.task);
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      if (b['code'] != null) CodeBox('${b['code']}'),
      VoiceInput(controller: _c, onVoice: () => setState(() => voice = true)),
      const SizedBox(height: 10),
      TextField(
        controller: _c,
        minLines: 4,
        maxLines: 8,
        decoration: InputDecoration(hintText: context.t('typeHere')),
        onChanged: (_) => setState(() {}),
      ),
      const SizedBox(height: 6),
      Muted(context.t('anyLang'), size: 12.5),
      const SizedBox(height: 10),
      BigButton(
        label: context.t('submit'),
        busy: widget.busy,
        onPressed: _c.text.trim().length < 3 ? null : () => widget.onSubmit({'text': _c.text.trim(), 'mode': voice ? 'voice' : 'text'}),
      ),
    ]);
  }
}

// ---------------- build it ----------------
/// Knob builds (plot, threshold, value tuning) work fully. Boards that need new wires or parts are drawn on the
/// web canvas; here the learner sees the parts and can still tune the knobs and submit.
class BuildTask extends StatefulWidget {
  const BuildTask({super.key, required this.task, required this.busy, required this.onSubmit, this.onRun});
  final Json task;
  final bool busy;
  final Submit onSubmit;
  final VoidCallback? onRun;

  @override
  State<BuildTask> createState() => _BuildTaskState();
}

class _BuildTaskState extends State<BuildTask> {
  late final Json b = _body(widget.task);
  late final List<Json> nodes = [for (final n in asList(b['nodes'])) {...n, 'params': {...asMap(n['params'])}}];

  Json _node(String id) => nodes.firstWhere((n) => n['id'] == id, orElse: () => nodes.first);

  @override
  Widget build(BuildContext context) {
    final p = PP.of(context);
    final knobs = asList(b['knobs']);
    final goal = asMap(b['goal']);
    final needsBoard = b['wire'] == true || (b['tray'] as List?)?.isNotEmpty == true;
    final single = b['canvas'] == 'plot' || b['canvas'] == 'threshold';
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      if (goal['label'] != null)
        Padding(
          padding: const EdgeInsets.only(bottom: 8),
          child: Tag('${context.t('goal')}: ${goal['label']}${goal['lo'] != null ? ' ${goal['lo']} - ${goal['hi']} ${goal['unit'] ?? ''}' : ''}', hi: true),
        ),
      if (b['expr'] != null) CodeBox('f(x) = ${b['expr']}'),
      if (b['points'] != null) Muted('${context.t('target')}: ${(b['points'] as List).map((q) => '(${(q as List).join(', ')})').join('  ')}'),
      Wrap(spacing: 6, runSpacing: 6, children: [
        for (final n in nodes)
          Tag('${n['type']}${asMap(n['params'])['label'] != null ? ' ${asMap(n['params'])['label']}' : ''}'),
      ]),
      if (needsBoard) ...[
        const SizedBox(height: 10),
        Container(
          padding: const EdgeInsets.all(10),
          decoration: BoxDecoration(color: p.primarySoft, borderRadius: BorderRadius.circular(R.card), border: Border.all(color: p.text)),
          child: Muted(context.t('boardOnWeb'), size: 12.5),
        ),
      ],
      for (final k in knobs)
        Builder(builder: (context) {
          final n = _node('${k['node']}');
          final params = n['params'] as Map;
          final v = asNum(params[k['param']] ?? k['min']).clamp(asNum(k['min']), asNum(k['max'])).toDouble();
          final step = asNum(k['step']) == 0 ? 1.0 : asNum(k['step']);
          return Padding(
            padding: const EdgeInsets.only(top: 10),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Row(children: [
                Expanded(child: Text('${k['label']}', style: const TextStyle(fontWeight: FontWeight.w800))),
                Text('${v == v.roundToDouble() ? v.toInt() : v.toStringAsFixed(2)} ${k['unit'] ?? ''}', style: heading(context, 16)),
              ]),
              Row(children: [
                IconButton(
                  tooltip: context.t('less'),
                  onPressed: () => setState(() => params[k['param']] = (v - step).clamp(asNum(k['min']), asNum(k['max']))),
                  icon: const Icon(Icons.remove),
                ),
                Expanded(
                  child: Slider(
                    min: asNum(k['min']),
                    max: asNum(k['max']),
                    divisions: ((asNum(k['max']) - asNum(k['min'])) / step).round().clamp(1, 2000),
                    value: v,
                    onChanged: (x) => setState(() => params[k['param']] = x),
                  ),
                ),
                IconButton(
                  tooltip: context.t('more'),
                  onPressed: () => setState(() => params[k['param']] = (v + step).clamp(asNum(k['min']), asNum(k['max']))),
                  icon: const Icon(Icons.add),
                ),
              ]),
            ]),
          );
        }),
      const SizedBox(height: 12),
      BigButton(
        label: context.t('submit'),
        busy: widget.busy,
        onPressed: () {
          widget.onRun?.call();
          final answer = single
              ? {
                  'nodes': [
                    {'id': nodes.first['id'], 'params': nodes.first['params']},
                  ],
                }
              : {
                  'nodes': [for (final n in nodes) {'id': n['id'], 'type': n['type'], 'params': n['params']}],
                  'edges': <Json>[],
                };
          widget.onSubmit(answer, runs: 1);
        },
      ),
    ]);
  }
}
