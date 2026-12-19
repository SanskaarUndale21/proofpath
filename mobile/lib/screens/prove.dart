// Prove: every way to create evidence in one place.
import 'package:material_ui/material_ui.dart';

import '../api.dart';
import '../nav.dart';
import '../state.dart';
import '../theme.dart';
import '../widgets/common.dart';

class ProveScreen extends StatelessWidget {
  const ProveScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final app = context.app;
    final p = PP.of(context);
    return ListView(padding: const EdgeInsets.fromLTRB(16, 4, 16, 32), children: [
      Text(context.t('proveTitle'), style: heading(context, 28)),
      const SizedBox(height: 16),
      _bigOption(
        context,
        hot: true,
        icon: Icons.bolt_outlined,
        title: context.t('fullChallenge'),
        body: context.t('fullChallengeD'),
        note: '10 ${context.t('min')}',
        onTap: () => openChallenge(context),
      ),
      const SizedBox(height: 10),
      _bigOption(
        context,
        icon: Icons.mic_none,
        title: context.t('interview'),
        body: context.t('interviewD'),
        note: context.t('interviewWeb'),
        onTap: () => toast(context, context.t('interviewWeb')),
      ),
      SectionHead(context.t('quickCheck')),
      Padding(padding: const EdgeInsets.only(left: 2, bottom: 8), child: Muted(context.t('quickCheckD'))),
      Fetch<Json>(
        reloadKey: app.dataVersion,
        load: () => api.home(app.learnerId),
        skeleton: const SkelCard(),
        builder: (context, h, _) => PCard(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 2),
          child: Column(children: [
            for (final s in asList(h['skills']))
              LinkRow(
                title: '${s['skill']}',
                sub: s['priority'] == true ? context.t('ns_lesson_k') : null,
                trailing: Row(mainAxisSize: MainAxisSize.min, children: [
                  LevelDots(level: asInt(s['level']), need: asIntN(s['need']), size: 8),
                  const SizedBox(width: 6),
                  Icon(Icons.bolt_outlined, size: 18, color: p.primary),
                ]),
                onTap: () => openChallenge(context, skills: ['${s['skill_id']}']),
              ),
          ]),
        ),
      ),
    ]);
  }

  Widget _bigOption(BuildContext context,
      {required IconData icon,
      required String title,
      required String body,
      required String note,
      required VoidCallback onTap,
      bool hot = false}) {
    final p = PP.of(context);
    return PCard(
      hot: hot,
      onTap: onTap,
      child: Row(children: [
        Container(
          width: 52,
          height: 52,
          decoration: BoxDecoration(color: p.primarySoft, borderRadius: BorderRadius.circular(R.card)),
          child: Icon(icon, size: 28, color: p.primary),
        ),
        const SizedBox(width: 14),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(title, style: heading(context, 18)),
            const SizedBox(height: 2),
            Muted(body, size: 13),
            const SizedBox(height: 4),
            Text(note, style: TextStyle(fontSize: 12, color: p.primary, fontWeight: FontWeight.w600)),
          ]),
        ),
        const Chevron(),
      ]),
    );
  }
}
