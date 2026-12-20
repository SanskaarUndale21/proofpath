// Sandbox: job simulations per field (sort into buckets, set a value on an instrument, build in order)
// and open work cases. Fresh numbers every attempt; every run counts as proof.
import 'package:material_ui/material_ui.dart';

import '../api.dart';
import '../nav.dart';
import '../state.dart';
import '../theme.dart';
import '../widgets/common.dart';
import '../widgets/tracks.dart';

const _simIcon = {
  'sort': Icons.move_to_inbox_outlined,
  'slider': Icons.tune,
  'parsons': Icons.format_list_numbered,
  'spot': Icons.table_rows_outlined,
  'bugline': Icons.bug_report_outlined,
  'predict_output': Icons.terminal,
  'mcq': Icons.radio_button_checked,
};

class SandboxScreen extends StatefulWidget {
  const SandboxScreen({super.key, this.track});
  final String? track;

  @override
  State<SandboxScreen> createState() => _SandboxScreenState();
}

class _SandboxScreenState extends State<SandboxScreen> {
  String? tid;

  @override
  void initState() {
    super.initState();
    tid = widget.track;
  }

  @override
  Widget build(BuildContext context) {
    final app = context.app;
    return Scaffold(
      appBar: AppBar(title: Text(context.t('sandbox'))),
      body: Fetch<List<Json>>(
        load: () => api.tracks(app.learnerId),
        builder: (context, ts, _) {
          final cur = tid ?? ts.where((x) => x['active'] == true).firstOrNull?['id'] as String? ?? (ts.isEmpty ? null : '${ts.first['id']}');
          return Column(children: [
            SizedBox(
              height: 58,
              child: ListView(
                scrollDirection: Axis.horizontal,
                padding: const EdgeInsets.fromLTRB(12, 10, 12, 6),
                children: [
                  for (final x in ts)
                    Padding(
                      padding: const EdgeInsets.only(right: 8),
                      child: ChoiceChip(
                        label: Text('${x['name']}'),
                        selected: x['id'] == cur,
                        showCheckmark: false,
                        onSelected: (_) => setState(() => tid = '${x['id']}'),
                      ),
                    ),
                ],
              ),
            ),
            Expanded(
              child: cur == null
                  ? EmptyState(title: context.t('nothingHere'))
                  : Fetch<Json>(
                      key: ValueKey(cur),
                      load: () => api.sandbox(cur),
                      builder: (context, sb, _) => _Body(sb: sb, track: cur),
                    ),
            ),
          ]);
        },
      ),
    );
  }
}

class _Body extends StatelessWidget {
  const _Body({required this.sb, required this.track});
  final Json sb;
  final String track;

  @override
  Widget build(BuildContext context) {
    final tr = asMap(sb['track']);
    final sims = asList(sb['sims']);
    final cases = asList(sb['cases']);
    final roles = asList(sb['interview_roles']);
    return ListView(padding: const EdgeInsets.fromLTRB(16, 8, 16, 40), children: [
      Row(children: [
        TrackIcon(tr['icon'] as String?, lg: true),
        const SizedBox(width: 12),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text('${tr['name']}', style: heading(context, 22)),
            Muted(context.t('sandboxLede'), size: 13),
          ]),
        ),
      ]),
      if (sims.isNotEmpty) SectionHead(context.t('simsTitle'), note: '${sims.length}'),
      for (final s in sims)
        Padding(
          padding: const EdgeInsets.only(bottom: 8),
          child: PCard(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
            onTap: () => openSim(context, skill: '${s['skill_id']}', track: track),
            child: LinkRow(
              leading: IconWell(_simIcon[asList(s['sims']).firstOrNull?['kind']] ?? Icons.science_outlined, size: 36),
              title: '${s['skill']}',
              sub: asList(s['sims']).map((x) => '${x['title']}').join(', '),
              trailing: const Chevron(),
              onTap: () => openSim(context, skill: '${s['skill_id']}', track: track),
            ),
          ),
        ),
      if (cases.isNotEmpty) SectionHead(context.t('casesTitle'), note: '${cases.length}'),
      for (final c in cases)
        Padding(
          padding: const EdgeInsets.only(bottom: 8),
          child: PCard(
            onTap: () => openSim(context, task: '${c['task_id']}', track: track),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Wrap(spacing: 6, runSpacing: 4, children: [for (final s in asStrList(c['skills'])) Tag(s)]),
              const SizedBox(height: 8),
              Text('${c['prompt']}', style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 15, height: 1.35)),
              const SizedBox(height: 8),
              Row(children: [
                Text(context.t('answerCase'), style: const TextStyle(fontWeight: FontWeight.w900)),
                const SizedBox(width: 4),
                const Icon(Icons.arrow_forward, size: 16),
              ]),
            ]),
          ),
        ),
      if (roles.isNotEmpty) ...[
        SectionHead(context.t('m_interview')),
        PCard(
          padding: const EdgeInsets.symmetric(horizontal: 12),
          child: Column(children: [
            for (final r in roles)
              LinkRow(
                leading: const Icon(Icons.mic_none),
                title: '${r['title']}',
                trailing: const Chevron(),
                onTap: () => openInterview(context, role: '${r['role_id']}'),
              ),
          ]),
        ),
      ],
      if (sims.isEmpty && cases.isEmpty) EmptyState(title: context.t('nothingHere'), body: context.t('sandboxEmpty')),
    ]);
  }
}
