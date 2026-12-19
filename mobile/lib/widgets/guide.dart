// How ProofPath works. Opens once on first run; the help button reopens it.
import 'package:material_ui/material_ui.dart';

import '../state.dart';
import '../theme.dart';
import 'common.dart';

const _steps = [
  (
    Icons.bolt_outlined,
    'Prove what you can do',
    'A 10 minute challenge: build code from blocks, find a bug, explain a fix in your own words. Any language. It gets harder when you get it right, so nobody is stuck on questions that are too easy or too hard.',
    false,
  ),
  (
    Icons.visibility_outlined,
    'See your level and why',
    'Every skill gets a level from 0 to 4. Tap any skill to see the exact answer it came from. The ring on a dot shows the level the job needs.',
    true,
  ),
  (
    Icons.route_outlined,
    'Learn only your gaps',
    'Path builds a week-by-week plan for your target job, short lessons and visual labs, sized to the hours you have. Skills you already proved are skipped.',
    false,
  ),
  (
    Icons.replay,
    'Re-prove in 3 minutes',
    'After a lesson, a short check updates your level while it is fresh. Home always shows the one next step that moves you closest to job ready.',
    false,
  ),
  (
    Icons.verified_user_outlined,
    'Share proof employers trust',
    'Your credential is digitally signed and lists the evidence behind each level. An employer scans the QR and checks it in seconds, even offline. Nobody can edit it, including us.',
    false,
  ),
];

Future<void> showGuide(BuildContext context) async {
  final app = context.appRead;
  await showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    builder: (_) => const _Guide(),
  );
  await app.markGuideSeen();
}

class _Guide extends StatefulWidget {
  const _Guide();
  @override
  State<_Guide> createState() => _GuideState();
}

class _GuideState extends State<_Guide> {
  int i = 0;

  @override
  Widget build(BuildContext context) {
    final p = PP.of(context);
    final (icon, title, body, legend) = _steps[i];
    final last = i == _steps.length - 1;
    return SafeArea(
      child: Padding(
        padding: const EdgeInsets.fromLTRB(24, 0, 24, 20),
        child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(context.t('howItWorks'), style: TextStyle(fontSize: 13, color: p.muted, fontWeight: FontWeight.w600)),
          const SizedBox(height: 12),
          Row(children: [
            for (var k = 0; k < _steps.length; k++)
              Expanded(
                child: Container(
                  height: 4,
                  margin: const EdgeInsets.only(right: 4),
                  decoration: BoxDecoration(
                    color: k <= i ? p.primary : p.line,
                    borderRadius: BorderRadius.circular(2),
                  ),
                ),
              ),
          ]),
          const SizedBox(height: 24),
          AnimatedSwitcher(
            duration: const Duration(milliseconds: 180),
            child: Column(
              key: ValueKey(i),
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Container(
                  width: 56,
                  height: 56,
                  decoration: BoxDecoration(color: p.primarySoft, borderRadius: BorderRadius.circular(R.hero)),
                  child: Icon(icon, size: 28, color: p.primary),
                ),
                const SizedBox(height: 16),
                Muted(context.t('stepOf', {'i': i + 1, 'n': _steps.length})),
                const SizedBox(height: 4),
                Text(title, style: heading(context, 24)),
                const SizedBox(height: 8),
                Text(body, style: TextStyle(fontSize: 15, height: 1.5, color: p.text)),
                if (legend) ...[
                  const SizedBox(height: 14),
                  const Row(children: [LevelDots(level: 1, need: 3), SizedBox(width: 10), Muted('level 1, job needs 3')]),
                  const SizedBox(height: 8),
                  const Row(children: [LevelDots(level: 3, need: 3), SizedBox(width: 10), Muted('level 3, requirement met')]),
                ],
              ],
            ),
          ),
          const SizedBox(height: 28),
          Row(children: [
            OutlinedButton(
              onPressed: () => i > 0 ? setState(() => i--) : Navigator.pop(context),
              child: Text(i > 0 ? context.t('back') : context.t('skip')),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: FilledButton(
                onPressed: () => last ? Navigator.pop(context) : setState(() => i++),
                child: Text(last ? context.t('getStarted') : context.t('next')),
              ),
            ),
          ]),
        ]),
      ),
    );
  }
}
