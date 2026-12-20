// AI interview: pick an interviewer, length and style, then a spoken conversation. The interviewer's voice
// plays from /api/tts; the learner answers by voice (recorded, sent to /api/stt, text shown and editable)
// or by typing. Ends with a debrief: overall score, per-answer rubric, tips, what changed and XP.
import 'package:material_ui/material_ui.dart';

import '../api.dart';
import '../nav.dart';
import '../services/voice.dart';
import '../state.dart';
import '../theme.dart';
import '../widgets/common.dart';
import '../widgets/delta_view.dart';
import '../widgets/voice_input.dart';

const personas = [
  ('meera', 'Anna Brooks', 'ivHr'),
  ('kavya', 'Sarah Mitchell', 'ivTech'),
  ('arjun', 'Lucas Reed', 'ivManager'),
];

class InterviewScreen extends StatefulWidget {
  const InterviewScreen({super.key, this.role, this.appId});
  final String? role, appId;

  @override
  State<InterviewScreen> createState() => _InterviewScreenState();
}

class _Turn {
  _Turn(this.who, this.text);
  final String who; // 'iv' or 'me'
  final String text;
}

class _InterviewScreenState extends State<InterviewScreen> {
  String persona = 'meera', length = 'standard', style = 'standard';
  Json? iv; // start payload
  Json? q; // current question
  int turn = 0, maxTurns = 0;
  final turns = <_Turn>[];
  bool busy = false, voiceUsed = false, done = false, speaking = false;
  String err = '';
  Json? fin, report;
  final _c = TextEditingController();
  final _speaker = Speaker();
  final _scroll = ScrollController();
  DateTime shown = DateTime.now();

  String get iid => '${iv?['interview_id']}';

  @override
  void dispose() {
    _speaker.dispose();
    _c.dispose();
    _scroll.dispose();
    super.dispose();
  }

  Future<void> _say(String text) async {
    setState(() => speaking = true);
    await _speaker.say(text, context.appRead.lang, persona);
    if (mounted) setState(() => speaking = false);
  }

  void _toBottom() => WidgetsBinding.instance.addPostFrameCallback((_) {
        if (_scroll.hasClients) _scroll.animateTo(_scroll.position.maxScrollExtent, duration: const Duration(milliseconds: 250), curve: Curves.easeOut);
      });

  Future<void> _start() async {
    final app = context.appRead;
    setState(() {
      busy = true;
      err = '';
    });
    try {
      final r = await api.ivStart({
        'learner_id': app.learnerId,
        'lang': app.lang,
        'persona': persona,
        'length': length,
        'style': style,
        if (widget.appId != null) 'app_id': widget.appId,
        if (widget.appId == null && widget.role != null) 'role_id': widget.role,
      });
      setState(() {
        iv = r;
        q = asMap(r['question']);
        turn = asInt(r['turn']);
        maxTurns = asInt(r['max_turns']);
        turns
          ..clear()
          ..add(_Turn('iv', '${r['hello'] ?? ''}'))
          ..add(_Turn('iv', '${q?['text'] ?? ''}'));
        shown = DateTime.now();
      });
      _toBottom();
      _say('${r['say'] ?? ''}');
    } on ApiError catch (e) {
      setState(() => err = e.message);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> _answer() async {
    final text = _c.text.trim();
    if (text.isEmpty) return;
    await _speaker.stop();
    setState(() {
      busy = true;
      err = '';
      turns.add(_Turn('me', text));
    });
    _toBottom();
    try {
      final r = await api.ivAnswer(iid, {'text': text, 'mode': voiceUsed ? 'voice' : 'text', 'ms': DateTime.now().difference(shown).inMilliseconds});
      _c.clear();
      voiceUsed = false;
      final nq = r['question'] == null ? null : asMap(r['question']);
      setState(() {
        turn = asInt(r['turn']);
        q = nq;
        done = r['done'] == true;
        if ('${r['ack'] ?? ''}'.trim().isNotEmpty) turns.add(_Turn('iv', '${r['ack']}'));
        if (nq != null) turns.add(_Turn('iv', '${nq['text']}'));
        shown = DateTime.now();
      });
      _toBottom();
      if (done) {
        _say('${r['say'] ?? ''}');
        await _finish();
      } else {
        _say('${r['say'] ?? ''}');
      }
    } on ApiError catch (e) {
      setState(() {
        err = e.message;
        turns.removeLast();
        _c.text = text;
      });
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> _finish() async {
    final app = context.appRead;
    setState(() {
      busy = true;
      err = '';
    });
    try {
      final f = await api.ivFinish(iid);
      app.dataChanged();
      Json? rep;
      try {
        rep = await api.ivReport(iid, app.lang);
      } catch (_) {/* the transcript is enough */}
      if (mounted) {
        setState(() {
          fin = f;
          report = rep;
        });
      }
    } on ApiError catch (e) {
      if (mounted) setState(() => err = e.message);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<bool> _confirmLeave() async {
    if (iv == null || fin != null) return true;
    final r = await showDialog<bool>(
      context: context,
      builder: (c) => AlertDialog(
        title: Text(c.t('ivLeaveT')),
        content: Text(c.t('ivLeaveB')),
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
    return PopScope(
      canPop: iv == null || fin != null,
      onPopInvokedWithResult: (didPop, _) async {
        if (didPop) return;
        final nav = Navigator.of(context);
        if (await _confirmLeave()) {
          await _speaker.stop();
          nav.pop();
        }
      },
      child: Scaffold(
        appBar: AppBar(
          leading: IconButton(icon: const Icon(Icons.close), tooltip: context.t('close'), onPressed: () => Navigator.maybePop(context)),
          title: Text(context.t('interview')),
          actions: [
            if (iv != null && fin == null)
              IconButton(
                tooltip: context.t(_speaker.muted ? 'soundOn' : 'soundOff'),
                onPressed: () {
                  setState(() => _speaker.muted = !_speaker.muted);
                  if (_speaker.muted) _speaker.stop();
                },
                icon: Icon(_speaker.muted ? Icons.volume_off : Icons.volume_up),
              ),
          ],
          bottom: iv != null && fin == null && maxTurns > 0
              ? PreferredSize(
                  preferredSize: const Size.fromHeight(6),
                  child: LinearProgressIndicator(value: (turn / maxTurns).clamp(0, 1).toDouble(), minHeight: 6),
                )
              : null,
        ),
        body: SafeArea(top: false, child: fin != null ? _debrief(context) : iv == null ? _setup(context) : _room(context)),
      ),
    );
  }

  Widget _setup(BuildContext context) {
    final p = PP.of(context);
    return ListView(padding: const EdgeInsets.fromLTRB(16, 14, 16, 32), children: [
      Text(context.t('ivSetupT'), style: heading(context, 28)),
      const SizedBox(height: 6),
      Muted(widget.appId != null ? context.t('ivForApp') : context.t('ivSetupB'), size: 14),
      const SizedBox(height: 16),
      Text(context.t('ivWho'), style: const TextStyle(fontWeight: FontWeight.w900)),
      const SizedBox(height: 8),
      Row(children: [
        for (final (id, name, roleKey) in personas)
          Expanded(
            child: Padding(
              padding: const EdgeInsets.only(right: 6),
              child: Semantics(
                selected: persona == id,
                button: true,
                label: name,
                child: PCard(
                  color: persona == id ? p.mk : null,
                  padding: const EdgeInsets.all(8),
                  onTap: () => setState(() => persona = id),
                  child: Column(children: [
                    ClipRRect(
                      borderRadius: BorderRadius.circular(4),
                      child: Image.asset(avatarAsset(id), height: 72, width: 72, fit: BoxFit.cover),
                    ),
                    const SizedBox(height: 6),
                    Text(name.split(' ').first,
                        style: TextStyle(fontWeight: FontWeight.w900, color: persona == id ? p.onMk : p.text)),
                    Text(context.t(roleKey),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(fontSize: 11, color: persona == id ? p.onMk : p.muted)),
                  ]),
                ),
              ),
            ),
          ),
      ]),
      const SizedBox(height: 16),
      Text(context.t('ivLength'), style: const TextStyle(fontWeight: FontWeight.w900)),
      const SizedBox(height: 8),
      SegmentedButton<String>(
        showSelectedIcon: false,
        segments: [
          ButtonSegment(value: 'short', label: Text(context.t('ivShort'))),
          ButtonSegment(value: 'standard', label: Text(context.t('ivStandard'))),
          ButtonSegment(value: 'long', label: Text(context.t('ivLong'))),
        ],
        selected: {length},
        onSelectionChanged: (s) => setState(() => length = s.first),
      ),
      const SizedBox(height: 16),
      Text(context.t('ivStyle'), style: const TextStyle(fontWeight: FontWeight.w900)),
      const SizedBox(height: 8),
      SegmentedButton<String>(
        showSelectedIcon: false,
        segments: [
          ButtonSegment(value: 'supportive', label: Text(context.t('ivSupportive'))),
          ButtonSegment(value: 'standard', label: Text(context.t('ivStandardS'))),
          ButtonSegment(value: 'demanding', label: Text(context.t('ivDemanding'))),
        ],
        selected: {style},
        onSelectionChanged: (s) => setState(() => style = s.first),
      ),
      const SizedBox(height: 16),
      PCard(
        dim: true,
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          for (final k in ['ivRule1', 'ivRule2', 'ivRule3'])
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 3),
              child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                const Icon(Icons.check, size: 16),
                const SizedBox(width: 8),
                Expanded(child: Text(context.t(k), style: const TextStyle(fontSize: 13.5))),
              ]),
            ),
        ]),
      ),
      const SizedBox(height: 16),
      BigButton(label: context.t('startInterview'), icon: Icons.mic_none, busy: busy, onPressed: _start),
      if (err.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 10), child: Text(err, style: TextStyle(color: p.bad))),
    ]);
  }

  Widget _room(BuildContext context) {
    final p = PP.of(context);
    final P = asMap(iv?['persona']);
    final plan = asList(iv?['plan']);
    return Column(children: [
      Container(
        padding: const EdgeInsets.fromLTRB(16, 10, 16, 10),
        decoration: BoxDecoration(border: Border(bottom: BorderSide(color: p.line2))),
        child: Row(children: [
          Container(
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(6),
              border: Border.all(color: speaking ? p.mk : p.text, width: speaking ? 4 : 2),
            ),
            child: ClipRRect(
              borderRadius: BorderRadius.circular(3),
              child: Image.asset(avatarAsset(persona), width: 64, height: 64, fit: BoxFit.cover, semanticLabel: '${P['name']}'),
            ),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text('${P['name'] ?? ''}', style: heading(context, 17)),
              Muted('${P['role'] ?? ''}${asMap(iv?['job'])['title'] != null ? ', ${asMap(iv?['job'])['title']}' : ''}', size: 12, maxLines: 2),
              const SizedBox(height: 4),
              Row(children: [
                Icon(speaking ? Icons.graphic_eq : Icons.hearing, size: 14),
                const SizedBox(width: 4),
                Text(speaking ? context.t('ivSpeaking') : context.t('ivListening'), style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700)),
                const Spacer(),
                Text('${(turn + (done ? 0 : 1)).clamp(1, maxTurns == 0 ? 1 : maxTurns)}/$maxTurns', style: const TextStyle(fontWeight: FontWeight.w900)),
              ]),
            ]),
          ),
        ]),
      ),
      if (plan.isNotEmpty)
        SizedBox(
          height: 40,
          child: ListView(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.fromLTRB(16, 8, 16, 4),
            children: [
              for (final x in plan)
                Padding(
                  padding: const EdgeInsets.only(right: 6),
                  child: Tag('${x['label']}', hi: q != null && x['task_id'] == q!['task_id']),
                ),
            ],
          ),
        ),
      Expanded(
        child: ListView(controller: _scroll, padding: const EdgeInsets.fromLTRB(16, 8, 16, 12), children: [
          for (final t in turns.where((t) => t.text.trim().isNotEmpty))
            Align(
              alignment: t.who == 'me' ? Alignment.centerRight : Alignment.centerLeft,
              child: Container(
                constraints: const BoxConstraints(maxWidth: 320),
                margin: const EdgeInsets.only(bottom: 8),
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                decoration: BoxDecoration(
                  color: t.who == 'me' ? p.primarySoft : p.surface,
                  borderRadius: BorderRadius.circular(R.card),
                  border: Border.all(color: p.text, width: 1.5),
                ),
                child: Text(t.text, style: const TextStyle(fontSize: 14.5, height: 1.4)),
              ),
            ),
          if (q?['code'] != null) CodeBox('${q!['code']}'),
          if (q != null && !busy)
            Align(
              alignment: Alignment.centerLeft,
              child: TextButton.icon(
                onPressed: speaking ? _speaker.stop : () => _say('${q!['text']}'),
                icon: Icon(speaking ? Icons.stop : Icons.replay),
                label: Text(context.t(speaking ? 'stopVoice' : 'hearAgain')),
              ),
            ),
          if (busy) const Padding(padding: EdgeInsets.all(8), child: Center(child: CircularProgressIndicator())),
          if (err.isNotEmpty) Text(err, style: TextStyle(color: p.bad)),
        ]),
      ),
      if (!done)
        Container(
          padding: const EdgeInsets.fromLTRB(16, 10, 16, 12),
          decoration: BoxDecoration(color: p.bg, border: Border(top: BorderSide(color: p.text, width: 2))),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            VoiceInput(
              controller: _c,
              onVoice: () => setState(() => voiceUsed = true),
              onRecording: (on) {
                if (on) _speaker.stop();
              },
            ),
            const SizedBox(height: 8),
            Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
              Expanded(
                child: TextField(
                  controller: _c,
                  minLines: 1,
                  maxLines: 4,
                  textInputAction: TextInputAction.newline,
                  decoration: InputDecoration(hintText: context.t('typeAnswer'), isDense: true),
                  onChanged: (_) => setState(() {}),
                ),
              ),
              const SizedBox(width: 8),
              SizedBox(
                height: 48,
                child: FilledButton(
                  onPressed: busy || _c.text.trim().isEmpty ? null : _answer,
                  child: const Icon(Icons.send),
                ),
              ),
            ]),
            if (turns.where((t) => t.who == 'me').isNotEmpty)
              TextButton(onPressed: busy ? null : _finish, child: Text(context.t('ivEndNow'))),
          ]),
        )
      else if (fin == null)
        Padding(
          padding: const EdgeInsets.all(16),
          child: BigButton(label: context.t('seeResults'), busy: busy, onPressed: _finish),
        ),
    ]);
  }

  Widget _debrief(BuildContext context) {
    final p = PP.of(context);
    final r = report;
    final overall = r != null ? asInt(r['overall']) : null;
    final answers = asList(r?['answers']);
    final crit = asList(r?['criteria']);
    final cats = asList(r?['categories'] ?? fin?['categories']);
    final turnsF = asList(fin?['turns']);
    return ListView(padding: const EdgeInsets.fromLTRB(16, 14, 16, 32), children: [
      Kicker(context.t('ivDebrief')),
      const SizedBox(height: 8),
      PCard(
        hot: true,
        child: Row(children: [
          if (overall != null) ReadyRing(pct: overall, size: 84),
          if (overall != null) const SizedBox(width: 14),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(context.t('ivThanks'), style: heading(context, 20)),
              const SizedBox(height: 4),
              Muted('${r?['role'] ?? asMap(fin?['job'])['title'] ?? ''}', size: 13),
              if (asInt(fin?['xp']) > 0) Padding(padding: const EdgeInsets.only(top: 6), child: Tag(context.t('xpPlus', {'n': fin!['xp']}), hi: true)),
            ]),
          ),
        ]),
      ),
      if (cats.isNotEmpty) ...[
        SectionHead(context.t('ivByTopic')),
        PCard(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
          child: Column(children: [
            for (final c in cats)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 6),
                child: Row(children: [
                  SizedBox(width: 90, child: Text('${c['label']}', style: const TextStyle(fontWeight: FontWeight.w800))),
                  Expanded(child: Bar(pct: asNum(c['score']) * 25)),
                  const SizedBox(width: 8),
                  Text('${asNum(c['score']).toStringAsFixed(1)}/4', style: const TextStyle(fontWeight: FontWeight.w800)),
                ]),
              ),
          ]),
        ),
      ],
      if (crit.isNotEmpty) ...[
        SectionHead(context.t('ivRubric')),
        Wrap(spacing: 6, runSpacing: 6, children: [
          for (final c in crit) Tag('${c['name']}: ${c['met']}/${c['of']}', color: asInt(c['met']) >= asInt(c['of']) ? p.ok : p.warn),
        ]),
      ],
      SectionHead(context.t('ivAnswers')),
      for (final a in answers.isNotEmpty ? answers : turnsF)
        Padding(
          padding: const EdgeInsets.only(bottom: 10),
          child: PCard(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Row(children: [
                Expanded(child: Muted('${a['cat'] ?? ''}'.toUpperCase(), size: 11)),
                LevelBox(asIntN(a['score']), label: '${a['score'] ?? '-'}/4'),
              ]),
              const SizedBox(height: 4),
              Text('${a['question']}', style: const TextStyle(fontWeight: FontWeight.w800)),
              QuoteBox('${a['answer']}'),
              if ('${a['reason'] ?? ''}'.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 6), child: Muted('${a['reason']}', size: 13)),
              for (final ru in asList(a['rubric']))
                Padding(
                  padding: const EdgeInsets.only(top: 3),
                  child: Row(children: [
                    Icon(ru['ok'] == true ? Icons.check_circle : Icons.radio_button_unchecked, size: 16, color: ru['ok'] == true ? p.ok : p.muted),
                    const SizedBox(width: 6),
                    Text('${ru['name']}', style: const TextStyle(fontSize: 13)),
                  ]),
                ),
              if (a['tip'] != null) Padding(
                padding: const EdgeInsets.only(top: 6),
                child: Text('${context.t('tip')}: ${a['tip']}', style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13)),
              ),
            ]),
          ),
        ),
      if (r?['integrity_note'] != null) Muted('${r!['integrity_note']}', size: 11.5),
      if (fin?['delta'] != null) ...[const SizedBox(height: 14), DeltaView(d: asMap(fin!['delta']), embedded: true)],
      const SizedBox(height: 8),
      BigButton(ghost: true, label: context.t('seeCoach'), icon: Icons.insights_outlined, onPressed: () => openFeedback(context)),
    ]);
  }
}
