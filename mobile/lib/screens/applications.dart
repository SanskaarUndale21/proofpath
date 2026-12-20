// My applications: every application with its stage and one next action, and the full application page:
// status tracker, offer to accept or decline, interview slot to pick, AI interview, feedback with the skill
// gaps and a learning path, proof report, message thread with reply, withdraw and reapply.
import 'package:material_ui/material_ui.dart';

import '../api.dart';
import '../nav.dart';
import '../state.dart';
import '../theme.dart';
import '../widgets/common.dart';

const stages = ['applied', 'review', 'interview', 'shortlisted', 'panel', 'offer', 'hired', 'not_now', 'withdrawn'];

class ApplicationsScreen extends StatelessWidget {
  const ApplicationsScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final app = context.app;
    return Scaffold(
      appBar: AppBar(title: Text(context.t('myApps'))),
      body: Fetch<Json>(
        reloadKey: app.dataVersion,
        load: api.myApps,
        builder: (context, d, reload) {
          final items = asList(d['items']);
          return RefreshIndicator(
            onRefresh: reload,
            child: ListView(padding: const EdgeInsets.fromLTRB(16, 12, 16, 32), children: [
              if (asInt(d['needs_you']) > 0) Padding(padding: const EdgeInsets.only(bottom: 10), child: Kicker(context.t('needsYouN', {'n': d['needs_you']}))),
              if (items.isEmpty)
                EmptyState(
                  icon: Icons.work_outline,
                  title: context.t('noApps'),
                  body: context.t('noAppsB'),
                  action: FilledButton(
                    onPressed: () {
                      Navigator.pop(context);
                      context.appRead.goTab(tabJobs);
                    },
                    child: Text(context.t('seeJobs')),
                  ),
                ),
              for (final a in items) Padding(padding: const EdgeInsets.only(bottom: 10), child: AppRow(a: a)),
            ]),
          );
        },
      ),
    );
  }
}

/// One application in a list: job, stage, proof score, unread count and the next action.
class AppRow extends StatelessWidget {
  const AppRow({super.key, required this.a});
  final Json a;

  @override
  Widget build(BuildContext context) {
    final p = PP.of(context);
    final job = asMap(a['job']);
    final na = a['next_action'] == null ? null : asMap(a['next_action']);
    final st = '${a['stage']}';
    final unread = asInt(a['unread']);
    return PCard(
      onTap: () => openApplications(context, id: '${a['id']}'),
      padding: const EdgeInsets.all(14),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text('${job['title']}', style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 15.5)),
              Muted('${job['org']}${job['location'] != null ? ', ${job['location']}' : ''}', size: 12.5),
            ]),
          ),
          const SizedBox(width: 8),
          Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
            Text('${a['proof_score'] ?? asMap(a['report'])['proof_score'] ?? '-'}', style: heading(context, 22)),
            Muted(context.t('proofScore'), size: 10.5),
          ]),
        ]),
        const SizedBox(height: 8),
        Row(children: [
          StageTag(stage: st),
          if (unread > 0) ...[
            const SizedBox(width: 6),
            Tag(context.t('newMsgs', {'n': unread}), color: p.bad),
          ],
        ]),
        if (na != null) ...[
          const SizedBox(height: 10),
          OutlinedButton.icon(
            style: OutlinedButton.styleFrom(backgroundColor: p.mk, foregroundColor: p.onMk),
            onPressed: () => openNextAction(context, na, appId: '${a['id']}'),
            icon: const Icon(Icons.arrow_forward, size: 18),
            label: Text(context.t('na_${na['type']}', {'skill': na['skill'] ?? ''})),
          ),
        ],
      ]),
    );
  }
}

class StageTag extends StatelessWidget {
  const StageTag({super.key, required this.stage});
  final String stage;

  @override
  Widget build(BuildContext context) {
    final p = PP.of(context);
    return switch (stage) {
      'offer' || 'hired' => Tag(context.t('stage_$stage'), hi: true),
      'not_now' || 'withdrawn' => Tag(context.t('stage_$stage'), color: p.bad),
      _ => Tag(context.t('stage_$stage')),
    };
  }
}

class ApplicationScreen extends StatefulWidget {
  const ApplicationScreen({super.key, required this.id, this.focus});
  final String id;
  final String? focus;

  @override
  State<ApplicationScreen> createState() => _ApplicationScreenState();
}

class _ApplicationScreenState extends State<ApplicationScreen> {
  int _v = 0;
  bool busy = false, _readDone = false;
  final _reply = TextEditingController();
  final _keys = {'offer': GlobalKey(), 'schedule': GlobalKey(), 'feedback': GlobalKey()};
  bool _jumped = false;

  @override
  void dispose() {
    _reply.dispose();
    super.dispose();
  }

  Future<void> _act(Future<Object?> Function() f, String okKey) async {
    final app = context.appRead;
    setState(() => busy = true);
    try {
      await f();
      app.dataChanged();
      if (mounted) {
        toast(context, app.t(okKey));
        setState(() => _v++);
      }
    } on ApiError catch (e) {
      if (mounted) toast(context, e.message);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<String?> _ask(String title, String hint, {bool required = false}) async {
    final c = TextEditingController();
    final r = await showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(title),
        content: TextField(controller: c, maxLines: 3, maxLength: 300, decoration: InputDecoration(hintText: hint)),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: Text(ctx.t('cancel'))),
          FilledButton(
            onPressed: () {
              if (required && c.text.trim().isEmpty) return;
              Navigator.pop(ctx, c.text.trim());
            },
            child: Text(ctx.t('confirm')),
          ),
        ],
      ),
    );
    c.dispose();
    return r;
  }

  void _markRead(Json d) {
    if (_readDone) return;
    _readDone = true;
    final unread = asList(d['messages']).any((m) => m['read_at'] == null && m['from'] != 'learner');
    if (unread) {
      final app = context.appRead;
      api.readAll(widget.id).then((_) => app.refreshUnread()).catchError((_) {});
    }
  }

  void _jump() {
    if (_jumped || widget.focus == null) return;
    _jumped = true;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      final c = _keys[widget.focus]?.currentContext;
      if (c != null) Scrollable.ensureVisible(c, duration: const Duration(milliseconds: 300), alignment: 0.05);
    });
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: Text(context.t('application'))),
      body: Fetch<Json>(
        reloadKey: _v,
        load: () => api.myApp(widget.id),
        builder: (context, d, reload) {
          _markRead(d);
          _jump();
          return RefreshIndicator(onRefresh: reload, child: _body(context, d));
        },
      ),
    );
  }

  Widget _body(BuildContext context, Json d) {
    final p = PP.of(context);
    final a = asMap(d['app']);
    final job = asMap(a['job']);
    final na = d['next_action'] == null ? null : asMap(d['next_action']);
    final steps = asList(d['steps']);
    final offer = d['offer'] == null ? null : asMap(d['offer']);
    final sch = d['schedule'] == null ? null : asMap(d['schedule']);
    final fb = d['feedback'] == null ? null : asMap(d['feedback']);
    final iv = asMap(d['interview']);
    final rep = asMap(d['report']);
    final reqs = asList(d['requests']);
    final reapply = d['reapply'] == null ? null : asMap(d['reapply']);
    final msgs = asList(d['messages']);
    return ListView(padding: const EdgeInsets.fromLTRB(16, 12, 16, 40), children: [
      StageTag(stage: '${a['stage']}'),
      const SizedBox(height: 8),
      Text('${job['title']}', style: heading(context, 24)),
      const SizedBox(height: 2),
      Muted('${job['org']}${job['location'] != null ? ', ${job['location']}' : ''}', size: 13.5),
      const SizedBox(height: 6),
      Wrap(spacing: 6, runSpacing: 6, children: [
        if ('${job['pay'] ?? ''}'.isNotEmpty) Tag('${job['pay']}'),
        if (job['kind'] != null) Tag(context.t('jk_${job['kind']}')),
        if ('${job['deadline'] ?? ''}'.isNotEmpty) Tag('${context.t('applyBy')} ${job['deadline']}'),
        Tag(d['revealed'] == true ? context.t('nameShared') : context.t('nameHidden'), color: d['revealed'] == true ? p.ok : null),
      ]),
      const SizedBox(height: 6),
      Muted('${a['label'] ?? ''}', size: 13.5),

      if (na != null) ...[
        const SizedBox(height: 14),
        PCard(
          hot: true,
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Kicker(context.t('nextAction')),
            const SizedBox(height: 6),
            Text(context.t('na_${na['type']}', {'skill': na['skill'] ?? ''}), style: heading(context, 19)),
            const SizedBox(height: 4),
            Muted(context.t('nad_${na['type']}'), size: 13),
            const SizedBox(height: 10),
            BigButton(label: context.t('doItNow'), icon: Icons.arrow_forward, onPressed: () => openNextAction(context, na, appId: widget.id)),
          ]),
        ),
      ],

      SectionHead(context.t('tracker')),
      PCard(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
        child: Column(children: [
          for (final (i, s) in steps.indexed)
            IntrinsicHeight(
              child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                Column(children: [
                  Container(
                    width: 22,
                    height: 22,
                    alignment: Alignment.center,
                    decoration: BoxDecoration(
                      color: s['state'] == 'done' ? p.text : s['state'] == 'now' ? p.mk : s['state'] == 'end' ? p.bad : p.surface,
                      border: Border.all(color: s['state'] == 'next' ? p.line2 : p.text, width: 1.5),
                    ),
                    child: s['state'] == 'done'
                        ? Icon(Icons.check, size: 14, color: p.bg)
                        : s['state'] == 'end'
                            ? const Icon(Icons.close, size: 14, color: Colors.white)
                            : null,
                  ),
                  if (i < steps.length - 1) Expanded(child: Container(width: 2, color: s['state'] == 'done' ? p.text : p.line2)),
                ]),
                const SizedBox(width: 10),
                Expanded(
                  child: Padding(
                    padding: const EdgeInsets.only(bottom: 14),
                    child: Row(children: [
                      Expanded(
                        child: Text(context.t('stage_${s['key']}'),
                            style: TextStyle(fontWeight: s['state'] == 'now' ? FontWeight.w900 : FontWeight.w700, color: s['state'] == 'next' ? p.muted : p.text)),
                      ),
                      if (s['at'] != null) Muted(when(s['at'], time: false), size: 12),
                    ]),
                  ),
                ),
              ]),
            ),
        ]),
      ),

      if (offer != null) ...[
        SectionHead(context.t('offerTitle'), key: _keys['offer']),
        _OfferCard(offer: offer, busy: busy, onAnswer: (yes) async {
          String reason = '';
          if (!yes) {
            final r = await _ask(context.t('declineT'), context.t('declineHint'));
            if (r == null) return;
            reason = r;
          }
          await _act(() => api.answerOffer('${offer['id']}', yes, reason), yes ? 'offerAccepted' : 'offerDeclined');
        }),
      ],

      if (sch != null) ...[
        SectionHead(context.t('scheduleTitle'), key: _keys['schedule']),
        _ScheduleCard(
          s: sch,
          busy: busy,
          onBook: (slot) => _act(() => api.book('${sch['id']}', slot), 'slotBooked'),
          onReschedule: () async {
            final r = await _ask(context.t('rescheduleT'), context.t('rescheduleHint'), required: true);
            if (r != null) await _act(() => api.reschedule('${sch['id']}', r), 'rescheduleSent');
          },
        ),
      ],

      if (iv['invited'] == true || iv['done'] == true) ...[
        SectionHead(context.t('interview')),
        PCard(
          child: Row(children: [
            IconWell(Icons.mic_none, on: iv['done'] == true),
            const SizedBox(width: 12),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(iv['done'] == true ? context.t('ivDoneScore', {'n': iv['score'] ?? '-'}) : context.t('ivInvited'),
                    style: const TextStyle(fontWeight: FontWeight.w900)),
                if (iv['practice_done'] == true && iv['done'] != true) Muted(context.t('ivPracticeCounts'), size: 12.5),
              ]),
            ),
            if (iv['done'] != true && iv['ai_on'] != false)
              FilledButton(onPressed: () => openInterview(context, appId: widget.id), child: Text(context.t('start'))),
          ]),
        ),
      ],

      if (reqs.isNotEmpty) ...[
        SectionHead(context.t('proofRequests')),
        for (final r in reqs)
          Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: PCard(
              child: Row(children: [
                Expanded(child: Text('${r['skill'] ?? r['title'] ?? r['kind'] ?? ''}', style: const TextStyle(fontWeight: FontWeight.w800))),
                if (r['skill_id'] != null)
                  FilledButton(onPressed: () => openChallenge(context, skills: ['${r['skill_id']}']), child: Text(context.t('proveIt'))),
              ]),
            ),
          ),
      ],

      if (fb != null) ...[
        SectionHead(context.t('feedbackTitle'), key: _keys['feedback']),
        _FeedbackCard(fb: fb),
      ],

      if (rep.isNotEmpty) ...[
        SectionHead(context.t('proofReport')),
        PCard(
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Row(children: [
              Text('${rep['proof_score'] ?? '-'}', style: heading(context, 34)),
              const SizedBox(width: 8),
              Expanded(child: Muted(context.t('proofScoreD'), size: 12.5)),
            ]),
            const SizedBox(height: 8),
            for (final s in asList(rep['steps']))
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 4),
                child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Icon(s['ok'] == true ? Icons.check_circle : s['ok'] == false ? Icons.cancel : Icons.remove_circle_outline,
                      size: 18, color: s['ok'] == true ? p.ok : s['ok'] == false ? p.bad : p.muted),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text('${s['name']}', style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 13.5)),
                      Muted('${s['detail'] ?? ''}', size: 12.5),
                    ]),
                  ),
                ]),
              ),
            for (final w in asStrList(rep['why'])) QuoteBox(w),
            if (asStrList(rep['next_steps']).isNotEmpty) ...[
              const SizedBox(height: 10),
              Text(context.t('raiseScore'), style: const TextStyle(fontWeight: FontWeight.w900)),
              for (final n in asStrList(rep['next_steps']))
                Padding(padding: const EdgeInsets.only(top: 4), child: Text('- $n', style: const TextStyle(fontSize: 13.5))),
            ],
            for (final r in asList(asMap(rep['skills'])['rows']).where((r) => r['status'] != 'met'))
              LinkRow(
                title: '${r['name']}',
                sub: '${context.t('level')} ${r['proven_level'] ?? 0} / ${r['min_level']}${r['must'] == true ? ', ${context.t('mustHave')}' : ''}',
                trailing: Text(context.t('proveIt'), style: const TextStyle(fontWeight: FontWeight.w900)),
                onTap: () => openChallenge(context, skills: ['${r['skill_id']}']),
              ),
          ]),
        ),
      ],

      SectionHead(context.t('messages'), note: '${msgs.length}'),
      if (msgs.isEmpty) Muted(context.t('noMessages')),
      for (final m in msgs) _Message(m: m),
      if (d['reply_ok'] == true) ...[
        const SizedBox(height: 6),
        Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
          Expanded(
            child: TextField(
              controller: _reply,
              minLines: 1,
              maxLines: 4,
              maxLength: 1000,
              decoration: InputDecoration(hintText: context.t('replyHint'), isDense: true, counterText: ''),
              onChanged: (_) => setState(() {}),
            ),
          ),
          const SizedBox(width: 8),
          SizedBox(
            height: 48,
            child: FilledButton(
              onPressed: busy || _reply.text.trim().isEmpty
                  ? null
                  : () async {
                      final t = _reply.text.trim();
                      await _act(() => api.reply(widget.id, t), 'replySent');
                      _reply.clear();
                    },
              child: const Icon(Icons.send),
            ),
          ),
        ]),
      ],

      const SizedBox(height: 20),
      if (reapply != null && reapply['ok'] == true)
        BigButton(
          label: context.t('reapply'),
          icon: Icons.replay,
          busy: busy,
          onPressed: () async {
            final r = await _ask(context.t('reapplyT'), context.t('reapplyHint'));
            if (r != null) await _act(() => api.reapply(widget.id, r), 'reapplied');
          },
        ),
      if (reapply != null && reapply['ok'] != true)
        Muted(reapply['why'] == 'closed' ? context.t('reapplyClosed') : context.t('reapplyWait', {'n': reapply['days']}), size: 12.5),
      if (d['can_withdraw'] == true)
        BigButton(
          ghost: true,
          label: context.t('withdraw'),
          icon: Icons.undo,
          busy: busy,
          onPressed: () async {
            final r = await _ask(context.t('withdrawT'), context.t('withdrawHint'));
            if (r != null) await _act(() => api.withdraw(widget.id, r), 'withdrawn');
          },
        ),
    ]);
  }
}

class _OfferCard extends StatelessWidget {
  const _OfferCard({required this.offer, required this.busy, required this.onAnswer});
  final Json offer;
  final bool busy;
  final void Function(bool yes) onAnswer;

  @override
  Widget build(BuildContext context) {
    final p = PP.of(context);
    final open = offer['status'] == 'sent' && offer['expired'] != true;
    Widget row(String k, Object? v) => v == null || '$v'.isEmpty
        ? const SizedBox.shrink()
        : Padding(
            padding: const EdgeInsets.symmetric(vertical: 3),
            child: Row(children: [
              SizedBox(width: 110, child: Muted(k, size: 13)),
              Expanded(child: Text('$v', style: const TextStyle(fontWeight: FontWeight.w800))),
            ]),
          );
    return PCard(
      hot: open,
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        row(context.t('pay'), offer['pay']),
        row(context.t('startDate'), offer['start_date']),
        row(context.t('location'), offer['location']),
        row(context.t('replyBy'), offer['reply_by']),
        if ('${offer['note'] ?? ''}'.isNotEmpty) QuoteBox('${offer['note']}'),
        const SizedBox(height: 10),
        if (open)
          Row(children: [
            Expanded(child: OutlinedButton(onPressed: busy ? null : () => onAnswer(false), child: Text(context.t('decline')))),
            const SizedBox(width: 8),
            Expanded(child: FilledButton(onPressed: busy ? null : () => onAnswer(true), child: Text(context.t('accept')))),
          ])
        else
          Tag(context.t('offer_${offer['expired'] == true ? 'expired' : offer['status']}'),
              color: offer['status'] == 'accepted' ? p.ok : p.bad),
        if (offer['decline_reason'] != null) Padding(padding: const EdgeInsets.only(top: 6), child: Muted('${offer['decline_reason']}')),
      ]),
    );
  }
}

class _ScheduleCard extends StatelessWidget {
  const _ScheduleCard({required this.s, required this.busy, required this.onBook, required this.onReschedule});
  final Json s;
  final bool busy;
  final void Function(int slot) onBook;
  final VoidCallback onReschedule;

  @override
  Widget build(BuildContext context) {
    final booked = s['booked'] == null ? null : asMap(s['booked']);
    final slots = asList(s['slots']).where((x) => x['status'] == 'open').toList();
    final picking = s['status'] == 'offered' && booked == null;
    return PCard(
      hot: picking,
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Wrap(spacing: 6, runSpacing: 6, children: [
          Tag('${s['minutes']} ${context.t('min')}'),
          Tag(context.t('mode_${s['mode']}')),
          if (asInt(s['panel_size']) > 0) Tag(context.t('panelN', {'n': s['panel_size']})),
        ]),
        if ('${s['place'] ?? ''}'.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 6), child: Text('${s['place']}', style: const TextStyle(fontWeight: FontWeight.w700))),
        if ('${s['note'] ?? ''}'.isNotEmpty) QuoteBox('${s['note']}'),
        const SizedBox(height: 10),
        if (booked != null) ...[
          Banner2('${context.t('bookedFor')} ${when(booked['start_at'])}', ok: true),
          const SizedBox(height: 8),
          if (asInt(s['reschedules_left']) > 0)
            OutlinedButton.icon(onPressed: busy ? null : onReschedule, icon: const Icon(Icons.update), label: Text(context.t('reschedule'))),
        ] else if (picking) ...[
          Text(context.t('pickSlot'), style: const TextStyle(fontWeight: FontWeight.w900)),
          const SizedBox(height: 6),
          for (final x in slots)
            Padding(
              padding: const EdgeInsets.only(bottom: 6),
              child: OutlinedButton.icon(
                onPressed: busy ? null : () => onBook(asInt(x['id'])),
                icon: const Icon(Icons.event_available),
                label: Text(when(x['start_at'])),
              ),
            ),
          if (slots.isEmpty) Muted(context.t('noSlots')),
        ] else
          Muted(context.t('sched_${s['status']}'), size: 13),
      ]),
    );
  }
}

class _FeedbackCard extends StatelessWidget {
  const _FeedbackCard({required this.fb});
  final Json fb;

  @override
  Widget build(BuildContext context) {
    final p = PP.of(context);
    final gaps = asList(fb['gaps']);
    final path = asList(fb['path']);
    final when2 = asList(fb['reapply_when']);
    final st = asMap(fb['strengths']);
    return PCard(
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Text(context.t('reason_${fb['reason_code']}'), style: heading(context, 17)),
        if ('${fb['note'] ?? ''}'.isNotEmpty) QuoteBox('${fb['note']}'),
        const SizedBox(height: 10),
        Text(context.t('strengths'), style: const TextStyle(fontWeight: FontWeight.w900)),
        const SizedBox(height: 4),
        Wrap(spacing: 6, runSpacing: 6, children: [
          for (final s in asList(st['skills'])) Tag('${s['name'] ?? s['skill'] ?? s}', color: p.ok),
          if (st['interview'] != null) Tag('${context.t('interview')} ${st['interview']}/100'),
          if (st['project'] != null) Tag('${context.t('project')} ${st['project']}'),
        ]),
        const SizedBox(height: 12),
        Text(context.t('gapsTitle'), style: const TextStyle(fontWeight: FontWeight.w900)),
        for (final g in gaps)
          LinkRow(
            title: '${g['name']}',
            sub: g['must'] == true ? context.t('mustHave') : null,
            trailing: Row(mainAxisSize: MainAxisSize.min, children: [
              LevelDots(level: asInt(g['have']), need: asIntN(g['need']), size: 8),
              const SizedBox(width: 6),
              const Chevron(),
            ]),
            onTap: () => openSkill(context, '${g['skill_id']}'),
          ),
        if (path.isNotEmpty) ...[
          const SizedBox(height: 10),
          Text(context.t('learningPath'), style: const TextStyle(fontWeight: FontWeight.w900)),
          for (final r in path)
            LinkRow(
              leading: Tag(context.t('wk', {'n': r['week'] ?? 1})),
              title: '${r['title']}',
              sub: '${r['minutes']} ${context.t('min')}${r['language'] != null ? ', ${r['language']}' : ''}',
              trailing: const Chevron(),
              onTap: () => openResource(context, r),
            ),
        ],
        if (when2.isNotEmpty) ...[
          const SizedBox(height: 10),
          Muted('${context.t('reapplyWhen')}: ${when2.map((x) => '${x['name']} ${context.t('level')} ${x['level']}').join(', ')}', size: 12.5),
        ],
      ]),
    );
  }
}

class _Message extends StatelessWidget {
  const _Message({required this.m});
  final Json m;

  @override
  Widget build(BuildContext context) {
    final p = PP.of(context);
    final mine = m['from'] == 'learner';
    return Align(
      alignment: mine ? Alignment.centerRight : Alignment.centerLeft,
      child: Container(
        constraints: const BoxConstraints(maxWidth: 330),
        margin: const EdgeInsets.only(bottom: 8),
        padding: const EdgeInsets.all(10),
        decoration: BoxDecoration(
          color: mine ? p.primarySoft : p.surface,
          borderRadius: BorderRadius.circular(R.card),
          border: Border.all(color: m['read_at'] == null && !mine ? p.text : p.line2, width: m['read_at'] == null && !mine ? 2 : 1.2),
        ),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          if ('${m['title'] ?? ''}'.isNotEmpty) Text('${m['title']}', style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 13.5)),
          if ('${m['body'] ?? ''}'.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 3), child: Text('${m['body']}', style: const TextStyle(fontSize: 13.5, height: 1.4))),
          const SizedBox(height: 4),
          Muted(when(m['at']), size: 11),
        ]),
      ),
    );
  }
}
