// Path: your road to the job. 1) where you stand vs the job (gap), 2) the one thing to learn next,
// 3) the week by week plan with free resources (open links, mark done). Role can be changed here.
import 'package:material_ui/material_ui.dart';

import '../api.dart';
import '../nav.dart';
import '../state.dart';
import '../theme.dart';
import '../widgets/common.dart';
import 'read.dart' show resourceIcon;

class PathScreen extends StatefulWidget {
  const PathScreen({super.key});

  @override
  State<PathScreen> createState() => _PathScreenState();
}

class _PathScreenState extends State<PathScreen> {
  bool busy = false;

  Future<void> _role(String rid) async {
    final app = context.appRead;
    setState(() => busy = true);
    try {
      await app.saveProfile({'target_role': rid});
      if (mounted) toast(context, app.t('pathUpdated'));
    } on ApiError catch (e) {
      if (mounted) toast(context, e.message);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> _mark(Json i) async {
    final app = context.appRead;
    setState(() => busy = true);
    try {
      final r = await api.progress(app.learnerId,
          kind: 'lesson', ref: '${i['resource_id']}', skillId: '${i['skill_id']}', minutes: asInt(i['minutes']).clamp(1, 240));
      app.dataChanged();
      if (mounted) toast(context, asInt(r['xp']) > 0 ? app.t('xpPlus', {'n': r['xp']}) : app.t('pathMarked'));
    } on ApiError catch (e) {
      if (mounted) toast(context, e.message);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final app = context.app;
    return Fetch<(Json, Json?, Json?)>(
      reloadKey: app.dataVersion,
      load: () async {
        final r = await Future.wait<Object?>([
          api.road(app.learnerId),
          api.meta().then<Json?>((v) => v).catchError((_) => null),
          api.tracks(app.learnerId).then<Json?>((ts) => ts.where((x) => x['active'] == true).firstOrNull).catchError((_) => null),
        ]);
        return (r[0] as Json, r[1] as Json?, r[2] as Json?);
      },
      builder: (context, x, reload) => RefreshIndicator(onRefresh: reload, child: _body(context, x.$1, x.$2, x.$3)),
    );
  }

  Widget _body(BuildContext context, Json d, Json? meta, Json? trk) {
    final p = PP.of(context);
    final s = asMap(d['summary']);
    final L = asMap(d['learner']);
    final skills = asList(d['skills']);
    final next = d['next'] == null ? null : asMap(d['next']);
    final weeks = asList(d['weeks']);
    final roles = asList(meta?['roles']);
    final allUntested = asInt(s['total']) > 0 && s['untested'] == s['total'];
    return ListView(padding: const EdgeInsets.fromLTRB(16, 12, 16, 40), children: [
      Kicker(context.t('roadTo')),
      const SizedBox(height: 6),
      Text('${L['role'] ?? ''}', style: heading(context, 28)),
      const SizedBox(height: 6),
      Muted(context.t('pathExplain'), size: 14),
      const SizedBox(height: 14),
      PCard(
        child: Row(children: [
          _stat(context, '${s['ready'] ?? 0}/${s['total'] ?? 0}', context.t('stReady')),
          _stat(context, '${s['to_go'] ?? 0}', context.t('stToGo')),
          _stat(context, '${s['hours'] ?? 0} h', context.t('stHours')),
          _stat(context, '${s['weeks'] ?? 0}', context.t('stWeeks')),
        ]),
      ),
      if (allUntested) ...[
        const SizedBox(height: 12),
        PCard(
          hot: true,
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(context.t('noneProved'), style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 16)),
            const SizedBox(height: 4),
            Muted(context.t('noneProvedB'), size: 13.5),
            const SizedBox(height: 10),
            BigButton(label: context.t('takeCheck'), icon: Icons.bolt, onPressed: () => openChallenge(context)),
          ]),
        ),
      ],
      if (trk != null) ...[
        const SizedBox(height: 12),
        PCard(
          onTap: () => openTrack(context, '${trk['id']}'),
          child: Row(children: [
            const IconWell(Icons.route),
            const SizedBox(width: 12),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(context.t('trkPathH', {'name': trk['name']}), style: const TextStyle(fontWeight: FontWeight.w900)),
                Muted(context.t('trkPathB'), size: 12.5),
              ]),
            ),
            const Chevron(),
          ]),
        ),
      ],
      if (roles.isNotEmpty) ...[
        const SizedBox(height: 12),
        DropdownButtonFormField<String>(
          initialValue: roles.any((r) => r['role_id'] == L['role_id']) ? '${L['role_id']}' : null,
          isExpanded: true,
          decoration: InputDecoration(labelText: context.t('targetJob')),
          items: [
            for (final r in roles)
              DropdownMenuItem(value: '${r['role_id']}', child: Text('${r['title']}', overflow: TextOverflow.ellipsis)),
          ],
          onChanged: busy ? null : (v) => v == null || v == L['role_id'] ? null : _role(v),
        ),
      ],
      _Step(n: '1', title: context.t('s1'), sub: context.t('s1d'),
          action: TextButton(onPressed: () => openFeedback(context), child: Text(context.t('seeFeedback')))),
      PCard(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 2),
        child: Column(children: [
          for (final k in skills)
            LinkRow(
              title: '${k['skill']}',
              sub: [
                if (k['asked_by'] != null) context.t('askedBy', {'org': k['asked_by']}),
                if ((k['prereq_of'] as List?)?.isNotEmpty == true) context.t('foundation'),
                if (k['week'] != null) context.t('inWeek', {'n': k['week']}),
              ].join(', '),
              trailing: Row(mainAxisSize: MainAxisSize.min, children: [
                LevelDots(level: asInt(k['have']), need: asIntN(k['need']), size: 8),
                const SizedBox(width: 6),
                _StatusTag(status: '${k['status']}'),
              ]),
              onTap: () => openSkill(context, '${k['skill_id']}'),
            ),
          if (skills.isEmpty) Padding(padding: const EdgeInsets.all(12), child: Muted(context.t('pathEmpty'))),
        ]),
      ),
      _Step(n: '2', title: context.t('s2'), sub: context.t('s2d')),
      if (next != null)
        _NextUp(n: next, busy: busy, onDone: _mark)
      else
        PCard(
          hot: true,
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(context.t('nothingLeft'), style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 16)),
            Muted(context.t('nothingLeftB'), size: 13.5),
            const SizedBox(height: 10),
            BigButton(
              label: context.t('signProof'),
              icon: Icons.verified_user_outlined,
              onPressed: () => context.appRead.goTab(tabProof, action: 'issue'),
            ),
            const SizedBox(height: 8),
            BigButton(ghost: true, label: context.t('seeJobs'), icon: Icons.work_outline, onPressed: () => context.appRead.goTab(tabJobs)),
          ]),
        ),
      if (weeks.isNotEmpty) ...[
        _Step(n: '3', title: context.t('s3'), sub: context.t('s3d', {'weeks': weeks.length, 'h': s['hours']})),
        for (final w in weeks) _Week(w: w, busy: busy, onDone: _mark, current: w['week'] == d['current_week']),
      ],
      const SizedBox(height: 8),
      Text(context.t('lessonsHint'), style: TextStyle(color: p.muted, fontSize: 12)),
    ]);
  }

  Widget _stat(BuildContext context, String v, String k) => Expanded(
        child: Column(children: [
          Text(v, style: heading(context, 20)),
          const SizedBox(height: 2),
          Muted(k, size: 11.5, maxLines: 1, align: TextAlign.center),
        ]),
      );
}

class _Step extends StatelessWidget {
  const _Step({required this.n, required this.title, required this.sub, this.action});
  final String n, title, sub;
  final Widget? action;

  @override
  Widget build(BuildContext context) {
    final p = PP.of(context);
    return Padding(
      padding: const EdgeInsets.fromLTRB(0, 24, 0, 10),
      child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Container(
          width: 34,
          height: 34,
          alignment: Alignment.center,
          decoration: BoxDecoration(color: p.mk, borderRadius: BorderRadius.circular(3)),
          child: Text(n, style: TextStyle(fontWeight: FontWeight.w900, fontSize: 20, color: p.onMk)),
        ),
        const SizedBox(width: 10),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(title, style: heading(context, 18)),
            Muted(sub, size: 12.5),
          ]),
        ),
        ?action,
      ]),
    );
  }
}

class _StatusTag extends StatelessWidget {
  const _StatusTag({required this.status});
  final String status;

  @override
  Widget build(BuildContext context) {
    final p = PP.of(context);
    return switch (status) {
      'ready' || 'met' => Tag(context.t('stReadyTag'), color: p.ok),
      'almost' => Tag(context.t('stAlmost'), color: p.warn),
      'gap' => Tag(context.t('stGap'), color: p.bad),
      _ => Tag(context.t('stUntested')),
    };
  }
}

class _NextUp extends StatelessWidget {
  const _NextUp({required this.n, required this.busy, required this.onDone});
  final Json n;
  final bool busy;
  final Future<void> Function(Json) onDone;

  @override
  Widget build(BuildContext context) {
    final r = asMap(n['resource']);
    final kind = '${r['kind']}';
    final isLink = '${r['url'] ?? ''}'.startsWith('http');
    return PCard(
      hot: true,
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Kicker('${n['skill']}, ${context.t('level')} ${n['have']} / ${n['need']}'),
        const SizedBox(height: 8),
        Text('${r['title'] ?? ''}', style: heading(context, 20)),
        const SizedBox(height: 4),
        if ('${n['reason'] ?? ''}'.isNotEmpty) Muted('${n['reason']}', size: 13.5),
        if ('${r['why'] ?? ''}'.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 4), child: Muted('${r['why']}', size: 12.5)),
        const SizedBox(height: 8),
        Wrap(spacing: 6, runSpacing: 6, children: [
          if (r['minutes'] != null) Tag('${r['minutes']} ${context.t('min')}'),
          if (r['language'] != null) Tag('${r['language']}'),
          if (r['data_use'] != null) Tag('${context.t('data')}: ${r['data_use']}'),
          if (r['provider'] != null && '${r['provider']}'.isNotEmpty) Tag('${r['provider']}'),
        ]),
        const SizedBox(height: 12),
        BigButton(
          label: kind == 'check' ? context.t('takeCheck') : isLink ? context.t('openResource') : context.t('startLesson'),
          icon: kind == 'check' ? Icons.bolt : isLink ? Icons.open_in_new : Icons.menu_book_outlined,
          onPressed: () => openResource(context, {...r, 'skill_id': r['skill_id'] ?? n['skill_id']}),
        ),
        if (kind != 'check') ...[
          const SizedBox(height: 8),
          BigButton(ghost: true, label: context.t('markDone'), icon: Icons.check, busy: busy, onPressed: () => onDone(r)),
        ],
      ]),
    );
  }
}

class _Week extends StatelessWidget {
  const _Week({required this.w, required this.busy, required this.onDone, required this.current});
  final Json w;
  final bool busy, current;
  final Future<void> Function(Json) onDone;

  @override
  Widget build(BuildContext context) {
    final p = PP.of(context);
    final items = asList(w['items']);
    final after = asList(w['after']);
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: PCard(
        hot: current,
        padding: const EdgeInsets.fromLTRB(12, 12, 12, 6),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            Text(context.t('weekN', {'n': w['week']}), style: heading(context, 17)),
            const SizedBox(width: 8),
            if (current) Tag(context.t('thisWeekTag'), hi: true),
            const Spacer(),
            Muted('${(asInt(w['minutes']) / 60).toStringAsFixed(1)} h', size: 12),
          ]),
          for (final i in items)
            LinkRow(
              leading: Icon(i['done'] == true ? Icons.check_box : resourceIcon('${i['kind']}'),
                  size: 22, color: i['done'] == true ? p.ok : p.text),
              title: '${i['title']}',
              dim: i['done'] == true,
              sub: [
                '${i['minutes']} ${context.t('min')}',
                if (i['language'] != null) '${i['language']}',
                if (i['provider'] != null && '${i['provider']}'.isNotEmpty) '${i['provider']}',
                if (i['requested_by'] != null) context.t('askedBy', {'org': i['requested_by']}),
              ].join(', '),
              trailing: i['done'] == true || i['kind'] == 'check'
                  ? const Chevron()
                  : IconButton(
                      tooltip: context.t('markDone'),
                      onPressed: busy ? null : () => onDone(i),
                      icon: const Icon(Icons.check_circle_outline),
                    ),
              onTap: () => openResource(context, i),
            ),
          if (after.isNotEmpty) ...[
            const Divider(),
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 6),
              child: Muted(
                  '${context.t('afterWeek')}: ${after.map((a) => '${a['skill']} ${context.t('level')} ${a['level']}').join(', ')}',
                  size: 12),
            ),
          ],
        ]),
      ),
    );
  }
}
