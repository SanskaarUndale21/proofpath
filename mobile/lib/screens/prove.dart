// Prove: every way to create evidence in one place. Interactive challenge (default), quick quiz (multiple
// choice), AI interview, Sandbox job simulations, tracks, and a 3 minute check per skill.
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
    return Fetch<Json>(
      reloadKey: app.dataVersion,
      load: () => api.home(app.learnerId),
      builder: (context, h, reload) {
        final skills = asList(h['skills']);
        return RefreshIndicator(
          onRefresh: reload,
          child: ListView(padding: const EdgeInsets.fromLTRB(16, 12, 16, 32), children: [
            Text(context.t('proveTitle'), style: heading(context, 30)),
            const SizedBox(height: 4),
            Muted(context.t('proveLede'), size: 14),
            const SizedBox(height: 14),
            _Way(
              hot: true,
              icon: const IconWell(Icons.bolt, on: true, size: 52),
              title: context.t('fullChallenge'),
              body: context.t('fullChallengeD'),
              note: context.t('minutesN', {'n': 10}),
              onTap: () => openChallenge(context),
            ),
            _Way(
              icon: ClipRRect(
                borderRadius: BorderRadius.circular(R.button),
                child: Container(
                  decoration: BoxDecoration(border: Border.all(color: p.text, width: 1.5), borderRadius: BorderRadius.circular(R.button)),
                  child: Image.asset(avatarAsset('meera'), width: 52, height: 52, fit: BoxFit.cover, semanticLabel: context.t('annaAlt')),
                ),
              ),
              title: context.t('interview'),
              body: context.t('interviewD'),
              note: context.t('ivTime'),
              onTap: () => openInterview(context),
            ),
            _Way(
              icon: const IconWell(Icons.science_outlined, size: 52),
              title: context.t('sandbox'),
              body: context.t('sandboxD'),
              note: context.t('sandboxTime'),
              onTap: () => openSandbox(context),
            ),
            _Way(
              icon: const IconWell(Icons.radio_button_checked, size: 52),
              title: context.t('quickQuiz'),
              body: context.t('quickQuizD'),
              note: context.t('minutesN', {'n': 8}),
              onTap: () => openChallenge(context, quiz: true),
            ),
            SectionHead(context.t('quickCheck'), note: context.t('quickCheckD')),
            if (skills.isEmpty) EmptyState(title: context.t('nothingHere')),
            if (skills.isNotEmpty)
              PCard(
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 2),
                child: Column(children: [
                  for (final s in skills)
                    LinkRow(
                      title: '${s['skill']}',
                      sub: s['priority'] == true ? context.t('priority') : null,
                      trailing: Row(mainAxisSize: MainAxisSize.min, children: [
                        LevelDots(level: asInt(s['level']), need: asIntN(s['need']), size: 8),
                        const SizedBox(width: 6),
                        const Chevron(),
                      ]),
                      onTap: () => openChallenge(context, skills: ['${s['skill_id']}']),
                    ),
                ]),
              ),
          ]),
        );
      },
    );
  }
}

class _Way extends StatelessWidget {
  const _Way({required this.icon, required this.title, required this.body, this.note, required this.onTap, this.hot = false});
  final Widget icon;
  final String title, body;
  final String? note;
  final VoidCallback onTap;
  final bool hot;

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.only(bottom: 12),
        child: PCard(
          hot: hot,
          onTap: onTap,
          child: Row(children: [
            icon,
            const SizedBox(width: 14),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(title, style: heading(context, 18)),
                const SizedBox(height: 2),
                Muted(body, size: 13),
                if (note != null) ...[const SizedBox(height: 4), Text(note!, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w800))],
              ]),
            ),
            const Chevron(),
          ]),
        ),
      );
}
