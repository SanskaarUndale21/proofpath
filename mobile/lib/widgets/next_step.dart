// The one primary action on Home and end screens. Driven by the server's next-step rules.
import 'package:material_ui/material_ui.dart';

import '../api.dart';
import '../nav.dart';
import '../state.dart';
import '../theme.dart';
import 'common.dart';

class NextStepCard extends StatelessWidget {
  const NextStepCard({super.key, required this.n, this.alt, this.replace = false});
  final Json n;
  final bool replace;
  final Widget? alt;

  @override
  Widget build(BuildContext context) {
    final p = PP.of(context);
    final kind = n['kind'] as String? ?? 'challenge';
    final params = {'skill': n['skill'], 'org': n['org'], 'week': n['week']};
    final kicker = kind == 'lesson' && n['reason'] == 'recruiter_ask'
        ? context.t('ns_lesson_kr', params)
        : kind == 'credential' && n['reason'] == 'stale'
            ? context.t('ns_credential_ks')
            : context.t('ns_${kind}_k', params);
    return Container(
      padding: const EdgeInsets.all(20),
      decoration: BoxDecoration(
        color: p.surface,
        borderRadius: BorderRadius.circular(R.hero),
        border: Border.all(color: p.primary.withValues(alpha: 0.55)),
      ),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          Container(
            width: 36,
            height: 36,
            decoration: BoxDecoration(color: p.primarySoft, borderRadius: BorderRadius.circular(R.button)),
            child: Icon(stepIcon(kind), color: p.primary, size: 20),
          ),
          const SizedBox(width: 10),
          Expanded(child: Kicker(kicker)),
          if (asInt(n['minutes']) > 0) Muted('${n['minutes']} ${context.t('min')}'),
        ]),
        const SizedBox(height: 12),
        Text(context.t('ns_${kind}_t', params), style: heading(context, 24)),
        if (kind == 'lesson' && n['title'] != null) ...[
          const SizedBox(height: 4),
          Muted('${n['title']}', size: 14),
        ],
        const SizedBox(height: 16),
        SizedBox(
          width: double.infinity,
          child: FilledButton.icon(
            onPressed: () => openStep(context, n, replace: replace),
            icon: Icon(stepIcon(kind), size: 20),
            label: Text(context.t('ns_${kind}_b', params)),
          ),
        ),
        if (alt != null) ...[const SizedBox(height: 4), Center(child: alt!)],
      ]),
    );
  }
}
