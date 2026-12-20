// Quick quiz and Sandbox runner on the adaptive item engine (full screen). Quiz mode: multiple choice and
// short coding items for the role, then one written answer. Re-prove (skills given): a 3 minute check.
// Sandbox (sim): job simulations only (sort into buckets, set a slider). Case (task): one open question.
// All end on "What changed".
import 'package:material_ui/material_ui.dart';

import '../api.dart';
import '../state.dart';
import '../theme.dart';
import '../widgets/common.dart';
import '../widgets/delta_view.dart';
import '../widgets/item_view.dart';
import '../widgets/voice_input.dart';

Future<Json>? _metaCache;
Future<Json> cachedMeta() => _metaCache ??= api.meta().catchError((Object e) {
      _metaCache = null;
      throw e;
    });

class QuizScreen extends StatefulWidget {
  const QuizScreen({super.key, this.skills, this.sim = false, this.task, this.track});
  final List<String>? skills;
  final bool sim;
  final String? task, track;

  @override
  State<QuizScreen> createState() => _QuizScreenState();
}

class _QuizScreenState extends State<QuizScreen> with WidgetsBindingObserver {
  String? sid;
  Json? item, prog, delta;
  List<Json>? tasks;
  int ti = 0;
  bool? last;
  bool busy = false, voice = false;
  int gain = 0;
  String err = '';
  Map<String, String> names = {};
  int tabSwitches = 0;
  DateTime shown = DateTime.now();
  final _text = TextEditingController();

  List<String>? get focus => (widget.skills?.isEmpty ?? true) ? null : widget.skills;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    cachedMeta().then((m) {
      if (!mounted) return;
      setState(() => names = {for (final s in asList(m['skills'])) '${s['id']}': '${s['name']}'});
    }).catchError((_) {});
    if (focus != null || widget.task != null) WidgetsBinding.instance.addPostFrameCallback((_) => _begin());
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _text.dispose();
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState s) {
    if (s == AppLifecycleState.paused && sid != null && delta == null) tabSwitches++;
  }

  int get _ms => DateTime.now().difference(shown).inMilliseconds;

  Future<void> _guard(Future<void> Function() f) async {
    setState(() {
      busy = true;
      err = '';
    });
    try {
      await f();
    } on ApiError catch (e) {
      if (mounted) setState(() => err = e.message);
    } catch (e) {
      if (mounted) setState(() => err = 'Something went wrong. Try again.');
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> _begin() => _guard(() async {
        final app = context.appRead;
        final s = await api.start(
            learnerId: app.learnerId, roleId: app.roleId, lang: app.lang, skills: focus, sim: widget.sim, task: widget.task);
        sid = s['session_id'] as String;
        setState(() {
          item = (s['item'] as Map?)?.cast<String, dynamic>();
          prog = (s['progress'] as Map?)?.cast<String, dynamic>();
        });
        shown = DateTime.now();
        if (item == null) await _afterItems();
      });

  Future<void> _afterItems() async {
    final ts = await api.tasks(sid!);
    if (ts.isNotEmpty) {
      setState(() {
        tasks = ts;
        ti = 0;
      });
      shown = DateTime.now();
    } else {
      await _end();
    }
  }

  Future<void> _end() async {
    final app = context.appRead;
    final out = await api.finish(sid!);
    if (!widget.sim && widget.task == null) {
      // sandbox runs are recorded by the server when they finish
      await api
          .progress(app.learnerId,
              kind: focus != null ? 'reprove' : 'challenge',
              ref: sid,
              skillId: focus?.first,
              minutes: focus != null ? 3 : 10)
          .catchError((_) => <String, dynamic>{});
    }
    app.dataChanged();
    if (mounted) setState(() => delta = (out['delta'] as Map?)?.cast<String, dynamic>() ?? const {});
  }

  Future<void> _answer(String v) => _guard(() async {
        final r = await api.answer(sid!, {
          'item_id': item!['item_id'],
          'answer': v,
          'ms': _ms,
          'paste': false,
          'tab_switches': tabSwitches,
        });
        setState(() {
          last = r['correct'] == true;
          gain = asInt(r['xp']);
          prog = (r['progress'] as Map?)?.cast<String, dynamic>();
          item = (r['item'] as Map?)?.cast<String, dynamic>();
        });
        shown = DateTime.now();
        Future.delayed(const Duration(milliseconds: 1400), () {
          if (mounted) setState(() => last = null);
        });
        if (item == null) await _afterItems();
      });

  Future<void> _submitTask() => _guard(() async {
        await api.task(sid!, {
          'task_id': tasks![ti]['task_id'],
          'text': _text.text.trim(),
          'lang': context.appRead.lang,
          'mode': voice ? 'voice' : 'text',
          'ms': _ms,
          'paste': false,
        });
        _text.clear();
        voice = false;
        shown = DateTime.now();
        if (ti + 1 < tasks!.length) {
          setState(() => ti++);
        } else {
          await _end();
        }
      });

  Future<bool> _confirmLeave() async {
    if (sid == null || delta != null) return true;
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
    final names0 = focus?.map((s) => names[s] ?? s).join(', ') ?? '';
    final title = widget.task != null
        ? '${context.t('m_sandbox')}, ${context.t('caseQ')}'
        : widget.sim
            ? '${context.t('m_sandbox')}, $names0'
            : focus != null
                ? '${context.t('reprove')}, $names0'
                : context.t('quickQuiz');
    return PopScope(
      canPop: sid == null || delta != null,
      onPopInvokedWithResult: (didPop, _) async {
        if (didPop) return;
        final nav = Navigator.of(context);
        if (await _confirmLeave()) nav.pop();
      },
      child: Scaffold(
        appBar: AppBar(
          leading: IconButton(
            icon: const Icon(Icons.close),
            tooltip: context.t('close'),
            onPressed: () => Navigator.maybePop(context),
          ),
          titleSpacing: 0,
          title: Text(title, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 15, color: p.muted)),
          bottom: sid != null && delta == null
              ? PreferredSize(
                  preferredSize: const Size.fromHeight(3),
                  child: LinearProgressIndicator(value: _pct, minHeight: 3),
                )
              : null,
        ),
        body: SafeArea(top: false, child: _body(context)),
      ),
    );
  }

  double get _pct {
    if (item == null) return 1;
    final a = asInt(prog?['answered']), m = asInt(prog?['max']);
    return m == 0 ? 0 : (a / m).clamp(0, 1).toDouble();
  }

  Widget _error() => err.isEmpty
      ? const SizedBox.shrink()
      : Padding(
          padding: const EdgeInsets.only(top: 12),
          child: Text(err, style: TextStyle(color: PP.of(context).bad)),
        );

  Widget _body(BuildContext context) {
    final p = PP.of(context);
    if (delta != null) {
      return ListView(padding: const EdgeInsets.fromLTRB(16, 8, 16, 32), children: [
        DeltaView(d: delta!, embedded: true),
        if (widget.track != null)
          OutlinedButton.icon(
            onPressed: () => Navigator.of(context).pop(),
            icon: const Icon(Icons.route),
            label: Text(context.t('backToPath')),
          ),
      ]);
    }

    if (sid == null) {
      if (focus != null || widget.task != null) {
        return ListView(padding: const EdgeInsets.all(20), children: [
          if (err.isEmpty) ...const [Skel(h: 28, w: 220), SizedBox(height: 16), Skel(h: 140)],
          if (err.isNotEmpty) ErrorView(error: ApiError(err), onRetry: _begin),
        ]);
      }
      return ListView(padding: const EdgeInsets.fromLTRB(20, 8, 20, 32), children: [
        Text(context.t('chIntroT'), style: heading(context, 30)),
        const SizedBox(height: 10),
        Muted(context.t('chIntroB'), size: 15),
        const SizedBox(height: 18),
        PCard(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            for (final (icon, key) in [
              (Icons.extension_outlined, 'chIntro1'),
              (Icons.shuffle, 'chIntro2'),
              (Icons.visibility_outlined, 'chIntro3'),
            ])
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 6),
                child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Icon(icon, size: 20, color: p.primary),
                  const SizedBox(width: 12),
                  Expanded(child: Text(context.t(key), style: const TextStyle(fontSize: 14, height: 1.4))),
                ]),
              ),
          ]),
        ),
        const SizedBox(height: 20),
        SizedBox(
          height: 54,
          child: FilledButton(
            onPressed: busy ? null : _begin,
            child: Text(busy ? context.t('loading') : context.t('start')),
          ),
        ),
        _error(),
      ]);
    }

    final skills = ((prog?['skills'] as Map?) ?? const {}).cast<String, dynamic>();
    return ListView(padding: const EdgeInsets.fromLTRB(16, 12, 16, 32), children: [
      SizedBox(
        height: 28,
        child: Row(children: [
          Expanded(
            child: ListView(scrollDirection: Axis.horizontal, children: [
              for (final e in skills.entries)
                Padding(
                  padding: const EdgeInsets.only(right: 6),
                  child: Tag('${names[e.key] ?? e.key}, ${asInt((e.value as Map?)?['n'])}'),
                ),
            ]),
          ),
        ]),
      ),
      AnimatedSwitcher(
        duration: const Duration(milliseconds: 200),
        child: last == null
            ? const SizedBox(height: 8)
            : Padding(
                key: ValueKey(last),
                padding: const EdgeInsets.symmetric(vertical: 8),
                child: Row(children: [
                  Icon(last! ? Icons.check_circle_outline : Icons.tune, size: 18, color: last! ? p.ok : p.warn),
                  const SizedBox(width: 6),
                  Text(context.t(last! ? 'correctHarder' : 'notQuite'),
                      style: TextStyle(color: last! ? p.ok : p.warn, fontWeight: FontWeight.w800)),
                  if (last! && gain > 0) ...[const SizedBox(width: 8), Tag(context.t('xpPlus', {'n': gain}), hi: true)],
                ]),
              ),
      ),
      PCard(
        child: item != null
            ? ItemView(
                item: item!,
                busy: busy,
                onAnswer: _answer,
                skillName: names[item!['skill_id']],
              )
            : tasks != null
                ? _task(context)
                : const Column(children: [Skel(h: 20, w: 160), SizedBox(height: 12), Skel(h: 100)]),
      ),
      _error(),
    ]);
  }

  Widget _task(BuildContext context) {
    final t = tasks![ti];
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Kicker(context.t('showThinking', {'i': ti + 1, 'n': tasks!.length})),
      const SizedBox(height: 8),
      Text('${t['prompt']}', style: heading(context, 19, weight: FontWeight.w600)),
      if (t['code'] != null) CodeBox('${t['code']}'),
      const SizedBox(height: 10),
      VoiceInput(controller: _text, onVoice: () => setState(() => voice = true)),
      const SizedBox(height: 10),
      TextField(
        controller: _text,
        minLines: 5,
        maxLines: 10,
        maxLength: 4000,
        keyboardType: TextInputType.multiline,
        decoration: InputDecoration(hintText: context.t('answer')),
        onChanged: (_) => setState(() {}),
      ),
      Muted(context.t('anyLang'), size: 12),
      const SizedBox(height: 12),
      FilledButton(
        onPressed: _text.text.trim().isEmpty || busy ? null : _submitTask,
        child: Text(busy ? context.t('loading') : context.t('submit')),
      ),
    ]);
  }
}
