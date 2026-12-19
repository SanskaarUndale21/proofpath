// Learner Home: one next step, readiness, streak, skills, recent proof, recruiter signals, credential.
import 'package:material_ui/material_ui.dart';

import '../api.dart';
import '../nav.dart';
import '../state.dart';
import '../theme.dart';
import '../widgets/common.dart';
import '../widgets/next_step.dart';

const _srcIcon = {'items': Icons.bolt_outlined, 'task': Icons.menu_book_outlined, 'interview': Icons.mic_none};

class HomeScreen extends StatelessWidget {
  const HomeScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final app = context.app;
    return Fetch<Json>(
      reloadKey: app.dataVersion,
      load: () => api.home(app.learnerId),
      builder: (context, h, reload) => RefreshIndicator(onRefresh: reload, child: _HomeBody(h: h)),
    );
  }
}

class _HomeBody extends StatelessWidget {
  const _HomeBody({required this.h});
  final Json h;

  @override
  Widget build(BuildContext context) {
    final p = PP.of(context);
    final app = context.app;
    final learner = (h['learner'] as Map?) ?? const {};
    final streak = (h['streak'] as Map?) ?? const {};
    final days = asInt(streak['days']);
    final next = (h['next'] as Map?)?.cast<String, dynamic>() ?? {'kind': 'challenge'};
    final skills = asList(h['skills']);
    final recent = asList(h['recent']);
    final signals = asList(h['signals']);
    final cred = (h['credential'] as Map?)?.cast<String, dynamic>();
    final active = ((streak['active_days'] as List?) ?? const []).map((e) => e == true).toList();

    return ListView(padding: const EdgeInsets.fromLTRB(16, 4, 16, 32), children: [
      Padding(
        padding: const EdgeInsets.fromLTRB(2, 4, 2, 14),
        child: Row(children: [
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Muted('${learner['role'] ?? ''}', size: 13, maxLines: 1),
              const SizedBox(height: 2),
              Text('${learner['name'] ?? ''}', style: heading(context, 28)),
            ]),
          ),
          if (days > 0)
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
              decoration: BoxDecoration(
                borderRadius: BorderRadius.circular(99),
                border: Border.all(color: p.warn.withValues(alpha: 0.4)),
                color: p.warn.withValues(alpha: 0.08),
              ),
              child: Row(mainAxisSize: MainAxisSize.min, children: [
                Icon(Icons.local_fire_department_outlined, size: 16, color: p.warn),
                const SizedBox(width: 4),
                Text(context.t('streak', {'n': days}),
                    style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: p.warn)),
              ]),
            ),
        ]),
      ),
      NextStepCard(
        n: next,
        alt: next['kind'] != 'challenge'
            ? TextButton(
                onPressed: () => app.goTab(tabProve),
                child: Text('${context.t('or')} ${context.t('proveTitle').toLowerCase()}'),
              )
            : null,
      ),
      const SizedBox(height: 12),
      PCard(
        child: Row(children: [
          ReadyRing(pct: asInt(h['ready_pct'])),
          const SizedBox(width: 16),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(context.t('skillsMet', {'met': h['met'], 'total': h['total']}),
                  style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 15)),
              const SizedBox(height: 2),
              Muted('${context.t('readyFor')} ${learner['role'] ?? ''}', maxLines: 2),
              const SizedBox(height: 10),
              Row(children: [
                for (final on in active)
                  Container(
                    width: 9,
                    height: 9,
                    margin: const EdgeInsets.only(right: 4),
                    decoration: BoxDecoration(
                      shape: BoxShape.circle,
                      color: on ? p.ok : Colors.transparent,
                      border: Border.all(color: on ? p.ok : p.line, width: 1.5),
                    ),
                  ),
                const SizedBox(width: 6),
                Flexible(
                  child: Muted(
                    '${streak['week_minutes'] ?? 0}/${streak['goal_minutes'] ?? 0} ${context.t('min')} ${context.t('thisWeek')}',
                    size: 11,
                    maxLines: 1,
                  ),
                ),
              ]),
            ]),
          ),
        ]),
      ),
      SectionHead(context.t('yourSkills'), action: context.t('tPath'), onAction: () => app.goTab(tabPath)),
      SizedBox(
        height: 84,
        child: ListView.separated(
          scrollDirection: Axis.horizontal,
          itemCount: skills.length,
          separatorBuilder: (_, _) => const SizedBox(width: 8),
          itemBuilder: (context, i) => SkillChip(s: skills[i]),
        ),
      ),
      if (signals.isNotEmpty) ...[
        SectionHead(context.t('signals')),
        for (final g in signals)
          Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: PCard(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Row(children: [
                  Expanded(child: Text('${g['org']}', style: const TextStyle(fontWeight: FontWeight.w700))),
                  Tag('${g['decision']}'.replaceAll('_', ' '), color: g['decision'] == 'not_now' ? p.bad : p.ok),
                ]),
                if ('${g['note'] ?? ''}'.isNotEmpty) ...[const SizedBox(height: 6), Muted('${g['note']}', size: 14)],
                for (final r in asList(g['reasons']))
                  LinkRow(
                    title: '${r['skill']}',
                    sub: context.t('addedToPlan'),
                    trailing: const Chevron(),
                    onTap: () => openSkill(context, '${r['skill_id']}'),
                  ),
              ]),
            ),
          ),
      ],
      if (recent.isNotEmpty) ...[
        SectionHead(context.t('recentProof'), action: context.t('tProof'), onAction: () => app.goTab(tabProof)),
        PCard(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 2),
          child: Column(children: [
            for (final e in recent)
              LinkRow(
                leading: _IconWell(_srcIcon[e['source']] ?? Icons.check),
                title: '${e['skill']}',
                sub: '${e['source']}, ${ymd(e['at'])}',
                trailing: Row(mainAxisSize: MainAxisSize.min, children: [
                  Text('${context.t('level')} ${e['level']}',
                      style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: p.primary)),
                ]),
                onTap: () => openSkill(context, '${e['skill_id']}'),
              ),
          ]),
        ),
      ],
      SectionHead(context.t('credential')),
      PCard(
        onTap: () => app.goTab(tabProof),
        child: Row(children: [
          Icon(Icons.verified_user_outlined, size: 30, color: cred != null ? p.ok : p.muted),
          const SizedBox(width: 12),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(
                cred != null ? context.t('credSigned', {'date': ymd(cred['issued_at'])}) : context.t('credNone'),
                style: const TextStyle(fontWeight: FontWeight.w700),
              ),
              if (cred?['stale'] == true)
                Text(context.t('improvedSince', {'n': (cred!['improved'] as List?)?.length ?? 0}),
                    style: TextStyle(fontSize: 13, color: p.primary)),
              if (cred != null && cred['stale'] != true) Muted('${cred['skills']} skills, ${context.t('signedBy')}', size: 12),
            ]),
          ),
          const Chevron(),
        ]),
      ),
    ]);
  }
}

class _IconWell extends StatelessWidget {
  const _IconWell(this.icon);
  final IconData icon;

  @override
  Widget build(BuildContext context) {
    final p = PP.of(context);
    return Container(
      width: 34,
      height: 34,
      decoration: BoxDecoration(color: p.primarySoft, borderRadius: BorderRadius.circular(R.button)),
      child: Icon(icon, size: 18, color: p.primary),
    );
  }
}

/// Skill pill: name and level dots. Tap opens the skill sheet.
class SkillChip extends StatelessWidget {
  const SkillChip({super.key, required this.s});
  final Json s;

  @override
  Widget build(BuildContext context) {
    final p = PP.of(context);
    final level = asInt(s['level']);
    final need = asIntN(s['need']);
    final status = s['status'] ?? (need != null && level >= need ? 'met' : 'gap');
    final edge = status == 'met' ? p.ok : (s['priority'] == true ? p.primary : p.line);
    return Material(
      color: p.surface,
      shape: StadiumBorder(side: BorderSide(color: edge)),
      child: InkWell(
        customBorder: const StadiumBorder(),
        onTap: () => openSkill(context, '${s['skill_id']}'),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
          child: Column(mainAxisAlignment: MainAxisAlignment.center, crossAxisAlignment: CrossAxisAlignment.start, children: [
            ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 170),
              child: Text('${s['skill']}',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 14)),
            ),
            const SizedBox(height: 6),
            LevelDots(level: level, need: need, size: 9),
          ]),
        ),
      ),
    );
  }
}
