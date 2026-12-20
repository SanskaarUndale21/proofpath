// Lesson: one free resource for one skill, a study timer, then "I finished" and a re-prove offer.
import 'dart:async';

import 'package:material_ui/material_ui.dart';

import '../api.dart';
import '../nav.dart';
import '../state.dart';
import '../theme.dart';
import '../widgets/common.dart';

class LessonScreen extends StatefulWidget {
  const LessonScreen({super.key, required this.ref, required this.skillId});
  final String ref;
  final String skillId;

  @override
  State<LessonScreen> createState() => _LessonScreenState();
}

class _LessonScreenState extends State<LessonScreen> {
  int secs = 0;
  bool busy = false;
  late final Timer _timer;

  @override
  void initState() {
    super.initState();
    _timer = Timer.periodic(const Duration(seconds: 1), (_) => setState(() => secs++));
  }

  @override
  void dispose() {
    _timer.cancel();
    super.dispose();
  }

  Future<void> _finish(Json l) async {
    final app = context.appRead;
    setState(() => busy = true);
    try {
      await api.progress(app.learnerId,
          kind: 'lesson',
          ref: '${l['ref']}',
          skillId: widget.skillId,
          minutes: [asInt(l['minutes']), (secs / 60).round()].reduce((a, b) => a > b ? a : b));
      app.dataChanged();
      if (!mounted) return;
      toast(context, context.t('done'));
      _offer();
    } on ApiError catch (e) {
      if (mounted) toast(context, e.message);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  void _offer() {
    showModalBottomSheet<void>(
      context: context,
      builder: (c) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(20, 0, 20, 20),
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Text(c.t('reproveOffer'), style: heading(c, 24)),
            const SizedBox(height: 6),
            Muted(c.t('reproveOfferD'), size: 15),
            const SizedBox(height: 18),
            FilledButton.icon(
              onPressed: () {
                Navigator.pop(c);
                openChallenge(context, skills: [widget.skillId], replace: true);
              },
              icon: const Icon(Icons.bolt_outlined, size: 20),
              label: Text(c.t('ns_reprove_b')),
            ),
            const SizedBox(height: 8),
            OutlinedButton(
              onPressed: () {
                Navigator.pop(c);
                Navigator.pop(context);
              },
              child: Text(c.t('later')),
            ),
          ]),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final app = context.app;
    final p = PP.of(context);
    return Scaffold(
      appBar: AppBar(
        title: Text(context.t('lessonTitle'), style: TextStyle(fontSize: 15, color: p.muted)),
        actions: [
          Padding(
            padding: const EdgeInsets.only(right: 16),
            child: Center(child: Muted('${secs ~/ 60}:${(secs % 60).toString().padLeft(2, '0')}', size: 14)),
          ),
        ],
      ),
      body: Fetch<Json>(
        load: () => api.skill(app.learnerId, widget.skillId),
        builder: (context, s, _) {
          final lessons = asList(s['lessons']);
          final l = lessons.where((x) => x['ref'] == widget.ref).firstOrNull ??
              {
                'ref': 'practice',
                'title': 'Practice: ${s['skill']}',
                'minutes': 15,
                'language': '',
                'data_use': 'low',
                'type': 'practice',
              };
          final tips = ((s['tips'] as List?) ?? const []).cast<String>();
          return ListView(padding: const EdgeInsets.fromLTRB(20, 4, 20, 32), children: [
            Kicker('${s['skill']}'),
            const SizedBox(height: 4),
            Text('${l['title']}', style: heading(context, 26)),
            const SizedBox(height: 12),
            Wrap(spacing: 6, runSpacing: 6, children: [
              Tag('${l['type']}'),
              if ('${l['language'] ?? ''}'.isNotEmpty) Tag('${l['language']}'),
              Tag('${l['minutes']} ${context.t('min')}'),
              Tag('${context.t('data')}: ${l['data_use']}'),
              if (s['asked_by'] != null) Tag(context.t('askedBy', {'org': s['asked_by']}), color: p.primary),
            ]),
            const SizedBox(height: 16),
            PCard(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(context.t('studyFor', {'m': l['minutes']}), style: const TextStyle(fontWeight: FontWeight.w600)),
                const SizedBox(height: 6),
                Muted(context.t('teachesUpTo', {'n': l['up_to'] ?? s['need'] ?? 2}), size: 14),
                const SizedBox(height: 12),
                Row(children: [
                  Muted(context.t('level'), size: 14),
                  const SizedBox(width: 10),
                  LevelDots(level: asInt(s['level']), need: asIntN(s['need'])),
                ]),
              ]),
            ),
            const SizedBox(height: 12),
            if (tips.isNotEmpty)
              PCard(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(context.t('keyIdeas'), style: const TextStyle(fontWeight: FontWeight.w600)),
                  for (final x in tips)
                    Padding(
                      padding: const EdgeInsets.only(top: 8),
                      child: Text(x, style: const TextStyle(fontSize: 14, height: 1.45)),
                    ),
                ]),
              ),
            const SizedBox(height: 20),
            if ('${l['url'] ?? ''}'.startsWith('http')) ...[
              BigButton(
                label: context.t('openResource'),
                icon: Icons.open_in_new,
                ghost: true,
                onPressed: () => openUrl(context, '${l['url']}'),
              ),
              const SizedBox(height: 8),
            ],
            BigButton(
              label: context.t('m_read'),
              icon: Icons.description_outlined,
              ghost: true,
              onPressed: () => openRead(context, widget.skillId),
            ),
            const SizedBox(height: 8),
            SizedBox(
              height: 54,
              child: FilledButton.icon(
                onPressed: busy ? null : () => _finish(l),
                icon: const Icon(Icons.check, size: 20),
                label: Text(context.t('markDone')),
              ),
            ),
          ]);
        },
      ),
    );
  }
}
