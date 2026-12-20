// Interactive challenge (the default way to prove skills, no multiple choice): put in order, connect the flow,
// predict, fix it, explain it, build it. All tasks arrive at start; answers go to the server, which grades them.
// If the network drops, answers wait on the phone and are sent when back online; the next task is picked locally.
import 'dart:async';

import 'package:material_ui/material_ui.dart';

import '../api.dart';
import '../nav.dart';
import '../services/queue.dart';
import '../state.dart';
import '../theme.dart';
import '../widgets/common.dart';
import '../widgets/delta_view.dart';
import '../widgets/tasks.dart';
import 'challenge.dart';

const kinds = ['build', 'flow', 'order', 'predict', 'fix', 'explain'];
const _kindIcon = {
  'build': Icons.handyman_outlined,
  'flow': Icons.account_tree_outlined,
  'order': Icons.format_list_numbered,
  'predict': Icons.speed,
  'fix': Icons.build_outlined,
  'explain': Icons.chat_bubble_outline,
};

class InteractiveScreen extends StatefulWidget {
  const InteractiveScreen({super.key, this.skills});
  final List<String>? skills;

  @override
  State<InteractiveScreen> createState() => _InteractiveScreenState();
}

class _InteractiveScreenState extends State<InteractiveScreen> {
  String mode = 'interactive';
  Json? sess;
  bool busy = false;
  String err = '';

  List<String>? get focus => (widget.skills?.isEmpty ?? true) ? null : widget.skills;

  @override
  void initState() {
    super.initState();
    if (focus != null) WidgetsBinding.instance.addPostFrameCallback((_) => _begin());
  }

  Future<void> _begin() async {
    if (mode == 'quiz') {
      push(context, QuizScreen(skills: focus), replace: true, full: true);
      return;
    }
    final app = context.appRead;
    setState(() {
      busy = true;
      err = '';
    });
    try {
      final s = await api.iStart(learnerId: app.learnerId, roleId: app.roleId, lang: app.lang, skills: focus);
      if (mounted) setState(() => sess = s);
    } on ApiError catch (e) {
      if (!mounted) return;
      // skills with no interactive tasks yet: the adaptive engine serves job simulations instead
      if (RegExp('no interactive tasks', caseSensitive: false).hasMatch(e.message) || e.status == 404) {
        push(context, QuizScreen(skills: focus), replace: true, full: true);
      } else {
        setState(() => err = e.message);
      }
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    if (sess != null) return _Runner(sess: sess!, focus: focus);
    final p = PP.of(context);
    return Scaffold(
      appBar: AppBar(
        leading: IconButton(icon: const Icon(Icons.close), tooltip: context.t('close'), onPressed: () => Navigator.maybePop(context)),
        title: Text(focus != null ? context.t('reprove') : context.t('challenge')),
      ),
      body: focus != null
          ? (err.isEmpty ? const SkelList(n: 2) : ErrorView(error: ApiError(err), onRetry: _begin))
          : ListView(padding: const EdgeInsets.fromLTRB(16, 14, 16, 32), children: [
              Text(context.t('chTitle'), style: heading(context, 28)),
              const SizedBox(height: 6),
              Muted(context.t('chLede'), size: 14),
              const SizedBox(height: 14),
              Row(children: [
                for (final (k, a, b) in [
                  ('interactive', context.t('modeInteractive'), context.t('modeInteractiveD')),
                  ('quiz', context.t('quickQuiz'), context.t('modeQuizD')),
                ])
                  Expanded(
                    child: Padding(
                      padding: EdgeInsets.only(right: k == 'interactive' ? 8 : 0),
                      child: Semantics(
                        selected: mode == k,
                        button: true,
                        child: PCard(
                          color: mode == k ? p.mk : null,
                          padding: const EdgeInsets.all(12),
                          onTap: () => setState(() => mode = k),
                          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                            Text(a, style: TextStyle(fontWeight: FontWeight.w900, fontSize: 15, color: mode == k ? p.onMk : p.text)),
                            const SizedBox(height: 2),
                            Text(b, style: TextStyle(fontSize: 12, color: mode == k ? p.onMk : p.muted)),
                          ]),
                        ),
                      ),
                    ),
                  ),
              ]),
              const SizedBox(height: 12),
              if (mode == 'interactive')
                PCard(
                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
                  child: Column(children: [
                    for (final k in kinds)
                      LinkRow(
                        leading: Icon(_kindIcon[k], size: 20),
                        title: context.t('k_$k'),
                        sub: context.t('kd_$k'),
                      ),
                  ]),
                ),
              const SizedBox(height: 10),
              Muted(context.t('chFair'), size: 12.5),
              if (mode == 'interactive') Muted(context.t('offlineOk'), size: 12.5),
              const SizedBox(height: 14),
              BigButton(label: busy ? context.t('loading') : context.t('start'), busy: busy, onPressed: _begin),
              if (err.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 10), child: Text(err, style: TextStyle(color: p.bad))),
            ]),
    );
  }
}

class _Runner extends StatefulWidget {
  const _Runner({required this.sess, this.focus});
  final Json sess;
  final List<String>? focus;

  @override
  State<_Runner> createState() => _RunnerState();
}

class _RunnerState extends State<_Runner> with WidgetsBindingObserver {
  late final Json sess = widget.sess;
  late final String sid = '${sess['session_id']}';
  late final Map<String, Json> byId = {for (final t in asList(sess['tasks'])) '${t['task_id']}': t};
  late String cur = '${sess['first']}';
  late List<Json> know = asList(sess['know']);
  late Json prog = asMap(sess['progress']);
  late final AnswerQueue queue = AnswerQueue(context.appRead.prefs, sid);
  Json? result;
  String? nextId;
  Json? end;
  bool busy = false, offlineNote = false;
  String err = '';
  final done = <String>[];
  final log = <Json>[];
  DateTime shown = DateTime.now();
  int tabs = 0, runs = 0, pending = 0;
  Timer? _timer;
  final _scroll = ScrollController();

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    pending = queue.length;
    _timer = Timer.periodic(const Duration(seconds: 8), (_) {
      if (queue.length > 0) _flush();
    });
    if (pending > 0) _flush();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _timer?.cancel();
    _scroll.dispose();
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState s) {
    if (s == AppLifecycleState.paused && end == null) tabs++;
    if (s == AppLifecycleState.resumed && queue.length > 0) _flush();
  }

  void _apply(Json r) {
    if (r['know'] != null) know = asList(r['know']);
    if (r['progress'] != null) prog = asMap(r['progress']);
  }

  Future<bool> _flush() async {
    final ok = await queue.flush((b) => api.iSubmit(sid, b), _apply);
    if (mounted) setState(() => pending = queue.length);
    return ok;
  }

  /// Same rule as the server (interactive._pick), used only while offline.
  String? _localPick() {
    if (done.length >= asInt(prog['max'])) return null;
    final order = asStrList(sess['order']);
    final perSkill = asInt(asMap(sess['rules'])['per_skill']);
    int att(String s) => log.where((a) => a['skill'] == s).length;
    final open = <(String, int, int, List<Json>)>[];
    for (var i = 0; i < order.length; i++) {
      final s = order[i];
      final left = byId.values.where((t) => asStrList(t['skills']).contains(s) && !done.contains(t['task_id'])).toList();
      if (left.isNotEmpty && att(s) < (perSkill == 0 ? 3 : perSkill)) open.add((s, i, att(s), left));
    }
    if (open.isEmpty) return null;
    open.sort((a, b) => a.$3 != b.$3 ? a.$3 - b.$3 : a.$2 - b.$2);
    final (s, _, _, left) = open.first;
    final last = log.where((a) => a['skill'] == s).lastOrNull;
    final target = last == null ? 2 : asInt(byId[last['task_id']]?['difficulty']);
    left.sort((a, b) => (asInt(a['difficulty']) - target).abs().compareTo((asInt(b['difficulty']) - target).abs()));
    return '${left.first['task_id']}';
  }

  Future<void> _submit(Json answer, {int? runs}) async {
    final task = byId[cur]!;
    final body = {
      'task_id': cur,
      'answer': answer,
      'ms': DateTime.now().difference(shown).inMilliseconds,
      'paste': false,
      'tab_switches': tabs,
      'runs': runs ?? this.runs,
    };
    final order = asStrList(sess['order']);
    final skill = asStrList(task['skills']).firstWhere(order.contains, orElse: () => '${task['skill_id']}');
    setState(() {
      busy = true;
      err = '';
      done.add(cur);
      log.add({'task_id': cur, 'kind': task['kind'], 'skill': skill});
    });
    try {
      if (queue.length > 0 && !await _flush()) throw ApiError('offline');
      final r = await api.iSubmit(sid, body);
      _apply(r);
      setState(() {
        result = r;
        nextId = r['next'] as String?;
        offlineNote = false;
      });
    } on ApiError catch (e) {
      if (e.offline) {
        await queue.add(body);
        setState(() {
          pending = queue.length;
          offlineNote = true;
          result = {'offline': true};
          nextId = _localPick();
        });
      } else {
        setState(() {
          err = e.message;
          done.removeLast();
          log.removeLast();
        });
      }
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  void _next() {
    if (nextId != null) {
      setState(() {
        result = null;
        cur = nextId!;
        runs = 0;
        shown = DateTime.now();
      });
      if (_scroll.hasClients) _scroll.animateTo(0, duration: const Duration(milliseconds: 250), curve: Curves.easeOut);
    } else {
      _finish();
    }
  }

  Future<void> _finish() async {
    final app = context.appRead;
    setState(() {
      busy = true;
      err = '';
    });
    try {
      if (!await _flush()) {
        setState(() => err = app.t('savedOffline'));
        return;
      }
      final out = await api.finish(sid);
      final f = widget.focus;
      await api
          .progress(app.learnerId, kind: f != null ? 'reprove' : 'challenge', ref: sid, skillId: f?.first, minutes: f != null ? 4 : 12)
          .catchError((_) => <String, dynamic>{});
      app.dataChanged();
      if (mounted) setState(() => end = out);
    } on ApiError catch (e) {
      if (mounted) setState(() => err = e.offline ? app.t('savedOffline') : e.message);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<bool> _confirmLeave() async {
    if (end != null) return true;
    final r = await showDialog<bool>(
      context: context,
      builder: (c) => AlertDialog(
        title: Text(c.t('leaveT')),
        content: Text(c.t('leaveB')),
        actions: [
          TextButton(onPressed: () => Navigator.pop(c, false), child: Text(c.t('stay'))),
          TextButton(onPressed: () => Navigator.pop(c, true), child: Text(c.t('leave'))),
        ],
      ),
    );
    return r ?? false;
  }

  @override
  Widget build(BuildContext context) {
    final p = PP.of(context);
    final task = byId[cur]!;
    final max = asInt(prog['max']);
    return PopScope(
      canPop: end != null,
      onPopInvokedWithResult: (didPop, _) async {
        if (didPop) return;
        final nav = Navigator.of(context);
        if (await _confirmLeave()) nav.pop();
      },
      child: Scaffold(
        appBar: AppBar(
          leading: IconButton(icon: const Icon(Icons.close), tooltip: context.t('close'), onPressed: () => Navigator.maybePop(context)),
          title: Text(end != null ? context.t('resultsTitle') : context.t('challenge')),
          bottom: end == null
              ? PreferredSize(
                  preferredSize: const Size.fromHeight(6),
                  child: LinearProgressIndicator(value: max == 0 ? 0 : (done.length / max).clamp(0, 1).toDouble(), minHeight: 6),
                )
              : null,
        ),
        body: SafeArea(
          top: false,
          child: end != null
              ? _results(context)
              : ListView(controller: _scroll, padding: const EdgeInsets.fromLTRB(16, 12, 16, 32), children: [
                  _KnowStrip(know: know),
                  if (pending > 0)
                    Padding(
                      padding: const EdgeInsets.only(top: 8),
                      child: Row(children: [
                        const Icon(Icons.cloud_off, size: 16),
                        const SizedBox(width: 6),
                        Expanded(child: Muted(context.t('pendingN', {'n': pending}), size: 12.5)),
                      ]),
                    ),
                  const SizedBox(height: 12),
                  PCard(
                    hot: result == null,
                    child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                      Row(children: [
                        Icon(_kindIcon[task['kind']] ?? Icons.bolt, size: 16),
                        const SizedBox(width: 6),
                        Kicker(context.t('k_${task['kind']}')),
                        const Spacer(),
                        for (var i = 1; i <= 4; i++)
                          Container(
                            width: 8,
                            height: 8,
                            margin: const EdgeInsets.only(left: 2),
                            color: i <= asInt(task['difficulty']) ? p.text : p.surface2,
                          ),
                        const SizedBox(width: 8),
                        Text('${done.length + (result == null ? 1 : 0)}/$max', style: const TextStyle(fontWeight: FontWeight.w800)),
                      ]),
                      const SizedBox(height: 10),
                      Text('${task['title']}', style: heading(context, 21)),
                      const SizedBox(height: 6),
                      Text('${task['prompt']}', style: const TextStyle(fontSize: 15, height: 1.45)),
                      const SizedBox(height: 12),
                      if (result == null)
                        TaskBody(
                          key: ValueKey(cur),
                          task: task,
                          busy: busy,
                          onSubmit: _submit,
                          onRun: () {
                            runs++;
                            api.iRun(sid, cur).catchError((_) {});
                          },
                        )
                      else
                        _Result(r: result!, kind: '${task['kind']}', offlineNote: offlineNote),
                    ]),
                  ),
                  if (result != null) ...[
                    const SizedBox(height: 14),
                    BigButton(label: nextId != null ? context.t('next') : context.t('finish'), busy: busy, onPressed: _next),
                  ],
                  if (err.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 10), child: Text(err, style: TextStyle(color: p.bad))),
                ]),
        ),
      ),
    );
  }

  Widget _results(BuildContext context) {
    final lv = {for (final s in asList(end!['skills'])) '${s['skill_id']}': s};
    final shownKnow = know.where((k) => k['level'] != null).toList();
    final project = sess['project'] == null ? null : asMap(sess['project']);
    return ListView(padding: const EdgeInsets.fromLTRB(16, 12, 16, 32), children: [
      for (final k in shownKnow)
        Padding(
          padding: const EdgeInsets.only(bottom: 10),
          child: PCard(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Row(children: [
                Expanded(child: Text('${k['skill']}', style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 16))),
                LevelBox(asIntN(lv['${k['skill_id']}']?['level']) ?? asIntN(k['level'])),
              ]),
              if (k['why'] != null) Padding(padding: const EdgeInsets.only(top: 6), child: Muted('${k['why']}', size: 13.5)),
              Align(
                alignment: Alignment.centerLeft,
                child: TextButton(onPressed: () => openSkill(context, '${k['skill_id']}'), child: Text(context.t('seeEvidence'))),
              ),
            ]),
          ),
        ),
      if (end!['delta'] != null) DeltaView(d: asMap(end!['delta']), embedded: true),
      if (project != null)
        PCard(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Kicker(context.t('projectK')),
            const SizedBox(height: 6),
            Text('${project['brief']}', style: const TextStyle(fontSize: 14.5, height: 1.4)),
            const SizedBox(height: 4),
            Muted(context.t('projectD'), size: 12.5),
          ]),
        ),
    ]);
  }
}

class _KnowStrip extends StatelessWidget {
  const _KnowStrip({required this.know});
  final List<Json> know;

  @override
  Widget build(BuildContext context) => Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(context.t('whatWeKnow'), style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 13)),
        const SizedBox(height: 6),
        SizedBox(
          height: 86,
          child: ListView.separated(
            scrollDirection: Axis.horizontal,
            itemCount: know.length,
            separatorBuilder: (_, _) => const SizedBox(width: 8),
            itemBuilder: (context, i) {
              final k = know[i];
              return SizedBox(
                width: 190,
                child: PCard(
                  dim: k['level'] == null,
                  padding: const EdgeInsets.all(10),
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Row(children: [
                      Expanded(child: Text('${k['skill']}', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 13))),
                      LevelBox(asIntN(k['level'])),
                    ]),
                    const SizedBox(height: 4),
                    Muted(k['level'] != null ? '${k['why'] ?? ''}' : context.t('notYet'), size: 11, maxLines: 1),
                    Text(k['settled'] == true ? context.t('settled') : context.t('checking'),
                        style: const TextStyle(fontSize: 11, fontStyle: FontStyle.italic, fontWeight: FontWeight.w700)),
                  ]),
                ),
              );
            },
          ),
        ),
      ]);
}

class _Result extends StatelessWidget {
  const _Result({required this.r, required this.kind, required this.offlineNote});
  final Json r;
  final String kind;
  final bool offlineNote;

  @override
  Widget build(BuildContext context) {
    final p = PP.of(context);
    if (r['offline'] == true) {
      return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Banner2(context.t('savedOffline'), ok: null),
        if (offlineNote) Padding(padding: const EdgeInsets.only(top: 8), child: Muted(context.t('offlineNext'))),
      ]);
    }
    final rev = asMap(r['reveal']);
    final checks = asList(rev['checks']);
    final quotes = asStrList(rev['quotes']);
    final steps = asStrList(rev['steps']);
    final v = '${r['verdict']}';
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Banner2('${r['headline'] ?? ''}', ok: v == 'pass' ? true : v == 'miss' ? false : null, trailing: '${(asNum(r['score']) * 100).round()}%'),
      if (asInt(r['xp']) > 0) Padding(padding: const EdgeInsets.only(top: 8), child: Align(alignment: Alignment.centerLeft, child: Tag(context.t('xpPlus', {'n': r['xp']}), hi: true))),
      const SizedBox(height: 12),
      Kicker(context.t('whyScore')),
      const SizedBox(height: 6),
      Text('${r['why'] ?? ''}', style: const TextStyle(fontSize: 14.5, height: 1.4)),
      for (final c in checks)
        Padding(
          padding: const EdgeInsets.only(top: 6),
          child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Icon(c['ok'] == true ? Icons.check_circle : Icons.cancel, size: 18, color: c['ok'] == true ? p.ok : p.bad),
            const SizedBox(width: 6),
            Expanded(child: Text('${c['text']}', style: const TextStyle(fontSize: 13.5))),
          ]),
        ),
      if (kind == 'predict' && rev['answer'] != null)
        Padding(
          padding: const EdgeInsets.only(top: 10),
          child: Row(children: [
            Expanded(child: Text('${context.t('yourGuess')}: ${rev['you'] ?? '-'} ${rev['unit'] ?? ''}', style: const TextStyle(fontWeight: FontWeight.w700))),
            Expanded(child: Text('${context.t('actual')}: ${rev['answer']} ${rev['unit'] ?? ''}', style: const TextStyle(fontWeight: FontWeight.w900))),
          ]),
        ),
      for (final q in quotes) QuoteBox(q),
      if (steps.isNotEmpty) ...[
        const SizedBox(height: 10),
        Kicker(context.t('method')),
        for (final (i, s) in steps.indexed) Padding(padding: const EdgeInsets.only(top: 4), child: Text('${i + 1}. $s')),
      ],
      if (rev['hint'] != null) Padding(padding: const EdgeInsets.only(top: 8), child: Muted('${rev['hint']}')),
    ]);
  }
}
