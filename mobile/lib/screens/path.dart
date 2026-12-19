// Path: the week-by-week plan to the target job. Items open lessons; week one ends with a checkpoint.
import 'package:material_ui/material_ui.dart';

import '../api.dart';
import '../nav.dart';
import '../state.dart';
import '../theme.dart';
import '../widgets/common.dart';
import 'challenge.dart';

class PathScreen extends StatelessWidget {
  const PathScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final app = context.app;
    return Fetch<(Json, Json?)>(
      reloadKey: app.dataVersion,
      load: () async {
        final rm = await api.roadmap(app.learnerId);
        Json? meta;
        try {
          meta = await cachedMeta();
        } catch (_) {/* title is optional */}
        return (rm, meta);
      },
      builder: (context, d, reload) => RefreshIndicator(onRefresh: reload, child: _PathBody(rm: d.$1, meta: d.$2)),
    );
  }
}

class _PathBody extends StatelessWidget {
  const _PathBody({required this.rm, this.meta});
  final Json rm;
  final Json? meta;

  @override
  Widget build(BuildContext context) {
    final p = PP.of(context);
    final app = context.app;
    final weeks = asList(rm['weeks']);
    final role = asList(meta?['roles']).where((r) => r['role_id'] == rm['role_id']).firstOrNull;
    return ListView(padding: const EdgeInsets.fromLTRB(16, 4, 16, 32), children: [
      Muted('${role?['title'] ?? rm['role_id'] ?? ''}'),
      const SizedBox(height: 2),
      Text(context.t('yourPath'), style: heading(context, 28)),
      const SizedBox(height: 4),
      Muted(context.t('roadmap'), size: 14),
      const SizedBox(height: 16),
      if (weeks.isEmpty)
        PCard(
          hot: true,
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(context.t('ready'), style: heading(context, 22)),
            const SizedBox(height: 4),
            Muted(context.t('pathEmpty'), size: 14),
            const SizedBox(height: 14),
            FilledButton.icon(
              onPressed: () => app.goTab(tabProof, action: 'issue'),
              icon: const Icon(Icons.verified_user_outlined, size: 20),
              label: Text(context.t('ns_credential_b')),
            ),
          ]),
        ),
      for (var wi = 0; wi < weeks.length; wi++) ...[
        _week(context, p, weeks[wi], wi == 0),
        const SizedBox(height: 12),
      ],
    ]);
  }

  Widget _week(BuildContext context, PP p, Json w, bool first) {
    final items = asList(w['items']);
    final doneN = items.where((i) => i['done'] == true).length;
    final allDone = items.isNotEmpty && doneN == items.length;
    final skills = items.map((i) => '${i['skill_id']}').toSet().take(3).toList();
    final hours = (asInt(w['minutes']) / 6).round() / 10;
    return PCard(
      hot: first,
      padding: const EdgeInsets.fromLTRB(16, 14, 16, 12),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(children: [
          Expanded(child: Text('${context.t('week')} ${w['week']}', style: heading(context, 20))),
          Muted('$doneN/${items.length}, $hours h'),
        ]),
        const SizedBox(height: 8),
        ClipRRect(
          borderRadius: BorderRadius.circular(4),
          child: LinearProgressIndicator(
            value: items.isEmpty ? 0 : doneN / items.length,
            minHeight: 4,
            color: allDone ? p.ok : p.primary,
          ),
        ),
        const SizedBox(height: 4),
        for (final i in items)
          LinkRow(
            dim: i['done'] == true,
            leading: Icon(
              i['done'] == true ? Icons.check_circle : Icons.radio_button_unchecked,
              size: 22,
              color: i['done'] == true ? p.ok : p.line,
            ),
            title: '${i['title']}',
            sub: [
              '${i['language']}, ${i['minutes']} ${context.t('min')}, ${i['data_use']} data',
              if (i['requested_by'] != null) context.t('askedBy', {'org': i['requested_by']}),
            ].join('. '),
            trailing: const Chevron(),
            onTap: () => openLesson(context, ref: '${i['resource_id']}', skillId: '${i['skill_id']}'),
          ),
        if (first && skills.isNotEmpty) ...[
          const SizedBox(height: 8),
          allDone
              ? FilledButton.icon(
                  onPressed: () => openChallenge(context, skills: skills),
                  icon: const Icon(Icons.bolt_outlined, size: 20),
                  label: Text('${context.t('checkpoint')}: ${context.t('reprove').toLowerCase()}'),
                )
              : OutlinedButton.icon(
                  onPressed: () => openChallenge(context, skills: skills),
                  icon: const Icon(Icons.bolt_outlined, size: 20),
                  label: Text('${context.t('checkpoint')}: ${context.t('reprove').toLowerCase()}'),
                ),
        ],
      ]),
    );
  }
}
