// One skill, everywhere: level vs need, why (with quote), tips, lessons, re-prove.
import 'package:material_ui/material_ui.dart';

import '../api.dart';
import '../screens/challenge.dart';
import '../screens/interactive.dart';
import '../screens/lesson.dart';
import '../state.dart';
import '../theme.dart';
import 'common.dart';

const sourceLabel = {
  'items': 'Adaptive tasks',
  'task': 'Written answer',
  'interview': 'AI interview',
  'seed': 'Earlier attempts',
};

class SkillSheet extends StatefulWidget {
  const SkillSheet({super.key, required this.sid});
  final String sid;

  @override
  State<SkillSheet> createState() => _SkillSheetState();
}

class _SkillSheetState extends State<SkillSheet> {
  late String sid = widget.sid;

  void _go(Widget screen) {
    final nav = Navigator.of(context);
    nav.pop();
    nav.push(MaterialPageRoute<void>(fullscreenDialog: screen is InteractiveScreen || screen is QuizScreen, builder: (_) => screen));
  }

  @override
  Widget build(BuildContext context) {
    final app = context.app;
    return DraggableScrollableSheet(
      expand: false,
      initialChildSize: 0.78,
      minChildSize: 0.4,
      maxChildSize: 0.95,
      builder: (context, scroll) => Fetch<Json>(
        key: ValueKey('$sid-${app.dataVersion}'),
        load: () => api.skill(app.learnerId, sid),
        skeleton: const Padding(
          padding: EdgeInsets.all(20),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Skel(h: 12, w: 100),
            SizedBox(height: 12),
            Skel(h: 28, w: 220),
            SizedBox(height: 20),
            Skel(h: 80),
          ]),
        ),
        builder: (context, s, _) => _body(context, s, scroll),
      ),
    );
  }

  Widget _body(BuildContext context, Json s, ScrollController scroll) {
    final p = PP.of(context);
    final level = asInt(s['level']);
    final need = asIntN(s['need']);
    final why = asList(s['why']);
    final top = why.where((w) => w['source'] != 'seed').firstOrNull ?? why.firstOrNull;
    final quote = why.expand((w) => (w['quotes'] as List?) ?? const []).cast<String>().firstOrNull;
    final tips = ((s['tips'] as List?) ?? const []).cast<String>();
    final lessons = asList(s['lessons']);
    final prereqs = asList(s['prereqs']);
    final status = s['status'];
    final reprove = (s['reprove'] as Map?)?['kind'] ?? 'none';
    final week = s['week'];

    Widget block(String cap, List<Widget> kids) => Padding(
          padding: const EdgeInsets.only(top: 18),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(cap, style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: p.muted)),
            const SizedBox(height: 6),
            ...kids,
          ]),
        );

    return Column(children: [
      Expanded(
        child: ListView(controller: scroll, padding: const EdgeInsets.fromLTRB(20, 0, 20, 20), children: [
          Kicker([
            s['category'] ?? '',
            if (s['asked_by'] != null) context.t('askedBy', {'org': s['asked_by']}),
          ].where((x) => '$x'.isNotEmpty).join(', ')),
          const SizedBox(height: 4),
          Text('${s['skill']}', style: heading(context, 26)),
          const SizedBox(height: 14),
          Container(
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: p.surface2,
              borderRadius: BorderRadius.circular(R.card),
              border: Border.all(color: p.line),
            ),
            child: Row(children: [
              _stat(context, context.t('level'), '$level', suffix: '/4'),
              const SizedBox(width: 22),
              _stat(context, context.t('need'), need?.toString() ?? ''),
              const SizedBox(width: 22),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  LevelDots(level: level, need: need, size: 12),
                  const SizedBox(height: 6),
                  Text(
                    [
                      status == 'met'
                          ? context.t('metTag')
                          : status == 'unassessed'
                              ? context.t('notShown')
                              : context.t('gapTag'),
                      if (s['confidence'] != null) '${s['confidence']} confidence',
                    ].join(', '),
                    style: TextStyle(
                        fontSize: 12,
                        color: status == 'met' ? p.ok : (status == 'unassessed' ? p.muted : p.warn),
                        fontWeight: FontWeight.w600),
                  ),
                ]),
              ),
            ]),
          ),
          if (top != null)
            block(context.t('whyLevel'), [
              Wrap(crossAxisAlignment: WrapCrossAlignment.center, spacing: 8, runSpacing: 6, children: [
                Tag(sourceLabel[top['source']] ?? '${top['source']}', color: p.primary),
                Text('${top['detail'] ?? ''}', style: const TextStyle(fontSize: 14, height: 1.4)),
              ]),
              if (quote != null) ...[
                const SizedBox(height: 10),
                Container(
                  padding: const EdgeInsets.fromLTRB(12, 8, 12, 8),
                  decoration: BoxDecoration(border: Border(left: BorderSide(color: p.primary, width: 3))),
                  child: Text('"$quote"', style: TextStyle(fontStyle: FontStyle.italic, color: p.text, height: 1.4)),
                ),
              ],
            ]),
          if (tips.isNotEmpty)
            block(context.t('feedback'), [
              for (final x in tips)
                Padding(
                    padding: const EdgeInsets.only(bottom: 6),
                    child: Text(x, style: const TextStyle(fontSize: 14, height: 1.45))),
            ]),
          if (prereqs.isNotEmpty)
            block(context.t('prereq'), [
              for (final pr in prereqs)
                LinkRow(
                  title: '${pr['skill']}',
                  trailing: LevelDots(level: asInt(pr['level'])),
                  onTap: () => setState(() => sid = '${pr['skill_id']}'),
                ),
            ]),
          if (lessons.isNotEmpty)
            block(
                [context.t('learnIt'), if (week != null) context.t('inWeek', {'n': week})].join(', '),
                [
                  for (final l in lessons.take(3))
                    LinkRow(
                      leading: Icon(Icons.menu_book_outlined, size: 20, color: p.primary),
                      title: '${l['title']}',
                      sub: '${l['language']}, ${l['minutes']} ${context.t('min')}, ${l['data_use']} data',
                      trailing: l['done'] == true ? Icon(Icons.check_circle_outline, color: p.ok, size: 20) : const Chevron(),
                      onTap: () => _go(LessonScreen(ref: '${l['ref']}', skillId: '${s['skill_id']}')),
                    ),
                ]),
        ]),
      ),
      if (reprove != 'none')
        SafeArea(
          top: false,
          child: Container(
            padding: const EdgeInsets.fromLTRB(20, 12, 20, 12),
            decoration: BoxDecoration(border: Border(top: BorderSide(color: p.line))),
            child: SizedBox(
              width: double.infinity,
              child: FilledButton.icon(
                onPressed: () => _go(InteractiveScreen(skills: ['${s['skill_id']}'])),
                icon: const Icon(Icons.bolt_outlined, size: 20),
                label: Text(context.t('reprove')),
              ),
            ),
          ),
        ),
    ]);
  }

  Widget _stat(BuildContext context, String cap, String v, {String suffix = ''}) =>
      Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Muted(cap, size: 12),
        Text.rich(TextSpan(children: [
          TextSpan(text: v, style: heading(context, 28)),
          TextSpan(text: suffix, style: TextStyle(fontSize: 14, color: PP.of(context).muted)),
        ])),
      ]);
}
