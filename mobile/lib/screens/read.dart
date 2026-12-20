// Read: short notes on one skill (key ideas, on the job, quick self check, interview questions, free resources).
// "Mark as read" records the minutes and earns XP.
import 'package:material_ui/material_ui.dart';

import '../api.dart';
import '../nav.dart';
import '../state.dart';
import '../theme.dart';
import '../widgets/common.dart';

class ReadScreen extends StatefulWidget {
  const ReadScreen({super.key, required this.skill, this.track});
  final String skill;
  final String? track;

  @override
  State<ReadScreen> createState() => _ReadScreenState();
}

class _ReadScreenState extends State<ReadScreen> {
  final t0 = DateTime.now();
  bool busy = false, done = false;
  final _shown = <int>{};

  Future<void> _done() async {
    final app = context.appRead;
    setState(() => busy = true);
    try {
      final r = await api.progress(app.learnerId,
          kind: 'read', ref: 'notes', skillId: widget.skill, minutes: DateTime.now().difference(t0).inMinutes.clamp(1, 120));
      app.dataChanged();
      if (mounted) {
        setState(() => done = true);
        toast(context, asInt(r['xp']) > 0 ? app.t('xpPlus', {'n': r['xp']}) : app.t('saved'));
      }
    } on ApiError catch (e) {
      if (mounted) toast(context, e.message);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final p = PP.of(context);
    return Scaffold(
      appBar: AppBar(title: Text(context.t('m_read'))),
      body: Fetch<Json>(
        load: () => api.notes(widget.skill),
        builder: (context, n, _) {
          final ideas = asStrList(n['ideas']);
          final onJob = asList(n['on_job']);
          final practice = asList(n['practice']);
          final ivq = asStrList(n['interview']);
          final res = asList(n['resources']);
          final pre = asList(n['prereqs']);
          TextStyle h3 = heading(context, 18);
          return ListView(padding: const EdgeInsets.fromLTRB(16, 14, 16, 40), children: [
            Kicker('${n['category'] ?? context.t('m_read')}'),
            const SizedBox(height: 6),
            Text('${n['skill']}', style: heading(context, 28)),
            if (pre.isNotEmpty) ...[
              const SizedBox(height: 6),
              Wrap(spacing: 6, runSpacing: 6, children: [
                Muted(context.t('buildsOn'), size: 12.5),
                for (final x in pre)
                  ActionChip(label: Text('${x['skill']}'), onPressed: () => openSkill(context, '${x['skill_id']}')),
              ]),
            ],
            if (ideas.isNotEmpty) ...[
              const SizedBox(height: 18),
              Text(context.t('keyIdeas'), style: h3),
              const SizedBox(height: 6),
              for (var i = 0; i < ideas.length; i++)
                Padding(
                  padding: const EdgeInsets.only(bottom: 8),
                  child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Container(
                      width: 26,
                      alignment: Alignment.center,
                      color: p.mk,
                      child: Text('${i + 1}', style: TextStyle(fontWeight: FontWeight.w900, color: p.onMk)),
                    ),
                    const SizedBox(width: 10),
                    Expanded(child: Text(ideas[i], style: const TextStyle(fontSize: 15, height: 1.45))),
                  ]),
                ),
            ],
            if (onJob.isNotEmpty) ...[
              const SizedBox(height: 14),
              Text(context.t('onTheJob'), style: h3),
              for (final x in onJob)
                Padding(
                  padding: const EdgeInsets.only(top: 6),
                  child: Text.rich(TextSpan(children: [
                    TextSpan(text: '${x['title']}. ', style: const TextStyle(fontWeight: FontWeight.w800)),
                    TextSpan(text: '${x['head'] ?? ''}'),
                  ])),
                ),
            ],
            if (practice.isNotEmpty) ...[
              const SizedBox(height: 18),
              Text(context.t('selfCheck'), style: h3),
              const SizedBox(height: 6),
              for (var i = 0; i < practice.length; i++)
                Padding(
                  padding: const EdgeInsets.only(bottom: 8),
                  child: PCard(
                    padding: const EdgeInsets.all(12),
                    onTap: () => setState(() => _shown.contains(i) ? _shown.remove(i) : _shown.add(i)),
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text('${practice[i]['q']}', style: const TextStyle(fontWeight: FontWeight.w800)),
                      const SizedBox(height: 6),
                      if (_shown.contains(i)) ...[
                        QuoteBox('${context.t('answerIs')}: ${practice[i]['answer']}'),
                        if (practice[i]['trap'] != null) Padding(
                          padding: const EdgeInsets.only(top: 6),
                          child: Muted('${context.t('trap')}: ${practice[i]['trap']}', size: 12.5),
                        ),
                      ] else
                        Muted(context.t('tapReveal'), size: 12.5),
                    ]),
                  ),
                ),
            ],
            if (ivq.isNotEmpty) ...[
              const SizedBox(height: 14),
              Text(context.t('ivQuestions'), style: h3),
              for (final q in ivq) Padding(padding: const EdgeInsets.only(top: 6), child: QuoteBox(q)),
            ],
            if (res.isNotEmpty) ...[
              const SizedBox(height: 18),
              Text(context.t('goDeeper'), style: h3),
              const SizedBox(height: 4),
              PCard(
                padding: const EdgeInsets.symmetric(horizontal: 12),
                child: Column(children: [
                  for (final r in res)
                    LinkRow(
                      leading: Icon(_resIcon('${r['type'] ?? r['kind']}'), size: 20),
                      title: '${r['title']}',
                      sub: [
                        if (r['minutes'] != null) '${r['minutes']} ${context.t('min')}',
                        if (r['language'] != null) '${r['language']}',
                        if (r['data_use'] != null) '${context.t('data')}: ${r['data_use']}',
                      ].join(', '),
                      trailing: const Icon(Icons.open_in_new, size: 18),
                      onTap: () => openUrl(context, '${r['url'] ?? ''}'),
                    ),
                ]),
              ),
            ],
            const SizedBox(height: 20),
            BigButton(
              label: done ? context.t('doneXp') : context.t('markRead'),
              icon: done ? Icons.check : Icons.done_all,
              busy: busy,
              onPressed: done ? null : _done,
            ),
            const SizedBox(height: 8),
            BigButton(
              ghost: true,
              label: context.t('takeCheckpoint'),
              icon: Icons.track_changes,
              onPressed: () => openChallenge(context, skills: [widget.skill]),
            ),
            const SizedBox(height: 10),
            if (n['source'] != null) Muted('${n['source']}', size: 11.5),
          ]);
        },
      ),
    );
  }
}

IconData _resIcon(String k) => switch (k) {
      'video' => Icons.play_circle_outline,
      'course' => Icons.school_outlined,
      'practice' => Icons.bolt_outlined,
      'interactive' => Icons.science_outlined,
      'check' => Icons.track_changes,
      _ => Icons.article_outlined,
    };

IconData resourceIcon(String k) => _resIcon(k);
