// One track: the Duolingo-style pathway for the chosen role. Each unit is a skill with nodes
// (Read, Watch, Sandbox, Checkpoint); a node opens a sheet with every way to learn or prove it.
import 'package:material_ui/material_ui.dart';

import '../api.dart';
import '../nav.dart';
import '../state.dart';
import '../theme.dart';
import '../widgets/common.dart';
import '../widgets/tracks.dart';

const _zig = [0.0, 46.0, 70.0, 46.0, 0.0, -46.0, -70.0, -46.0];
const _nodeIcon = {
  'read': Icons.description_outlined,
  'watch': Icons.play_circle_outline,
  'sandbox': Icons.science_outlined,
  'check': Icons.track_changes,
};

class TrackScreen extends StatefulWidget {
  const TrackScreen({super.key, required this.id});
  final String id;

  @override
  State<TrackScreen> createState() => _TrackScreenState();
}

class _TrackScreenState extends State<TrackScreen> {
  String? role;
  int _v = 0;
  bool busy = false;

  Future<void> _join(String? r) async {
    final app = context.appRead;
    setState(() => busy = true);
    try {
      await api.joinTrack(app.learnerId, widget.id, role: r);
      await app.restore();
      app.dataChanged();
      if (mounted) {
        toast(context, app.t('trkJoined'));
        setState(() => _v++);
      }
    } on ApiError catch (e) {
      if (mounted) toast(context, e.message);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final app = context.app;
    return Scaffold(
      appBar: AppBar(title: Text(context.t('track'))),
      body: Fetch<Json>(
        reloadKey: '${app.dataVersion}-$role-$_v',
        load: () => api.track(app.learnerId, widget.id, role: role),
        builder: (context, d, reload) {
          final tr = asMap(d['track']);
          final roles = asList(d['roles']);
          final active = d['active'] == true;
          final total = asInt(d['total']), met = asInt(d['met']);
          return RefreshIndicator(
            onRefresh: reload,
            child: ListView(padding: const EdgeInsets.fromLTRB(16, 12, 16, 40), children: [
              Row(children: [
                TrackIcon(tr['icon'] as String?, lg: true, on: active),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text('${tr['name']}', style: heading(context, 24)),
                    Muted('${tr['description'] ?? ''}', size: 13),
                  ]),
                ),
              ]),
              const SizedBox(height: 14),
              if (roles.isNotEmpty)
                DropdownButtonFormField<String>(
                  initialValue: roles.any((r) => r['role_id'] == d['role_id']) ? '${d['role_id']}' : null,
                  isExpanded: true,
                  decoration: InputDecoration(labelText: context.t('role')),
                  items: [
                    for (final r in roles)
                      DropdownMenuItem(value: '${r['role_id']}', child: Text('${r['title']}', overflow: TextOverflow.ellipsis)),
                  ],
                  onChanged: (v) => setState(() => role = v),
                ),
              const SizedBox(height: 12),
              PCard(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(context.t('readyLine', {'met': met, 'total': total, 'role': d['role'], 'pct': d['ready_pct']}),
                      style: const TextStyle(fontWeight: FontWeight.w800)),
                  const SizedBox(height: 8),
                  Bar(pct: asNum(d['ready_pct'])),
                  const SizedBox(height: 10),
                  Row(children: [
                    Tag('${d['xp'] ?? 0} XP'),
                    const Spacer(),
                    if (!active || role != null)
                      FilledButton(
                        onPressed: busy ? null : () => _join(role ?? d['role_id'] as String?),
                        child: Text(context.t(active ? 'trkSwitchRole' : 'trkJoin')),
                      )
                    else
                      Tag(context.t('trkActive'), hi: true),
                  ]),
                ]),
              ),
              const SizedBox(height: 8),
              OutlinedButton.icon(
                onPressed: () => openSandbox(context, track: widget.id),
                icon: const Icon(Icons.science_outlined),
                label: Text(context.t('sandboxOpen')),
              ),
              const SizedBox(height: 8),
              _Pathway(d: d, track: widget.id),
            ]),
          );
        },
      ),
    );
  }
}

String _nodeState(Json u, Json n) {
  if (n['kind'] == 'check') return u['status'] == 'met' ? 'proven' : (n['done'] == true ? 'done' : '');
  if (n['done'] == true) return 'done';
  return u['open'] == true ? '' : 'locked';
}

class _Pathway extends StatelessWidget {
  const _Pathway({required this.d, required this.track});
  final Json d;
  final String track;

  @override
  Widget build(BuildContext context) {
    final p = PP.of(context);
    final units = asList(d['units']);
    var k = 0, unitNo = 0;
    final out = <Widget>[];
    for (final u in units) {
      if (u['kind'] == 'interview') {
        final done = u['done'] == true, open = u['open'] == true;
        out.add(Padding(
          padding: const EdgeInsets.symmetric(vertical: 10),
          child: PCard(
            dim: !open && !done,
            onTap: () => openInterview(context, role: u['role_id'] as String? ?? d['role_id'] as String?),
            child: Row(children: [
              IconWell(Icons.mic_none, on: done),
              const SizedBox(width: 12),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(context.t('interview'), style: heading(context, 16)),
                  Muted(done ? context.t('ivDoneAgain') : context.t('ivMock', {'n': u['minutes'] ?? 10, 'role': d['role']}), size: 12.5),
                ]),
              ),
              Icon(open || done ? Icons.arrow_forward : Icons.lock_outline, size: 18),
            ]),
          ),
        ));
        continue;
      }
      unitNo++;
      final nodes = asList(u['nodes']);
      final firstOpen = u['current'] == true ? nodes.indexWhere((n) => n['done'] != true && n['available'] != false) : -1;
      final met = u['status'] == 'met';
      final locked = u['open'] != true && !met;
      out.add(Container(
        margin: const EdgeInsets.only(top: 14),
        padding: const EdgeInsets.fromLTRB(12, 10, 12, 12),
        decoration: BoxDecoration(
          color: met ? p.primarySoft : p.surface,
          borderRadius: BorderRadius.circular(R.card),
          border: Border.all(color: locked ? p.line2 : p.text, width: 1.5),
        ),
        child: Column(children: [
          Row(children: [
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Muted('${context.t('unit')} $unitNo${(u['prereq_of'] as List?)?.isNotEmpty == true ?', ${context.t('foundation')}' : ''}',
                    size: 12),
                Text('${u['skill']}', style: heading(context, 17)),
              ]),
            ),
            Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
              Text('${u['have']}/${u['need']}', style: heading(context, 18)),
              Muted(
                  met
                      ? context.t('proven')
                      : u['status'] == 'unassessed'
                          ? context.t('notChecked')
                          : u['provisional'] == true
                              ? context.t('provisional')
                              : context.t('level'),
                  size: 11.5),
            ]),
          ]),
          const SizedBox(height: 8),
          for (var ni = 0; ni < nodes.length; ni++)
            Builder(builder: (context) {
              final n = nodes[ni];
              final x = _zig[k++ % _zig.length];
              final st = _nodeState(u, n);
              return Padding(
                padding: EdgeInsets.only(left: x > 0 ? x * 1.4 : 0, right: x < 0 ? -x * 1.4 : 0, top: 6, bottom: 6),
                child: _Node(u: u, n: n, st: st, current: ni == firstOpen, onTap: () => _sheet(context, u, n, st)),
              );
            }),
        ]),
      ));
    }
    final total = asInt(d['total']), metN = asInt(d['met']);
    final all = total > 0 && metN == total;
    out.add(Padding(
      padding: const EdgeInsets.only(top: 22),
      child: Column(children: [
        IconWell(Icons.verified_user_outlined, on: all, size: 56),
        const SizedBox(height: 8),
        Muted(all ? context.t('pathAllProven') : context.t('pathProveAll', {'n': total, 'role': d['role']}),
            size: 13.5, align: TextAlign.center),
        if (all) ...[
          const SizedBox(height: 10),
          FilledButton.icon(
            onPressed: () {
              Navigator.of(context).popUntil((r) => r.isFirst);
              context.appRead.goTab(tabProof, action: 'issue');
            },
            icon: const Icon(Icons.verified_user_outlined),
            label: Text(context.t('getCredential')),
          ),
        ],
      ]),
    ));
    return Column(children: out);
  }

  void _sheet(BuildContext context, Json u, Json n, String st) => showModalBottomSheet<void>(
        context: context,
        isScrollControlled: true,
        useSafeArea: true,
        builder: (_) => _NodeSheet(u: u, n: n, st: st, d: d, track: track),
      );
}

class _Node extends StatelessWidget {
  const _Node({required this.u, required this.n, required this.st, required this.current, required this.onTap});
  final Json u, n;
  final String st;
  final bool current;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final p = PP.of(context);
    final kind = '${n['kind']}';
    final check = kind == 'check';
    final done = st == 'done' || st == 'proven';
    final locked = st == 'locked';
    final na = n['available'] == false;
    final size = check ? 64.0 : 56.0;
    final icon = locked
        ? Icons.lock_outline
        : done
            ? (check ? Icons.emoji_events_outlined : Icons.check)
            : (_nodeIcon[kind] ?? Icons.circle_outlined);
    return Semantics(
      button: true,
      label: '${n['title']}, ${u['skill']}${st.isNotEmpty ? ', $st' : ''}',
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(size),
        child: Row(mainAxisSize: MainAxisSize.min, children: [
          Stack(clipBehavior: Clip.none, children: [
            Container(
              width: size,
              height: size,
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                color: done ? p.mk : locked || na ? p.surface2 : p.surface,
                border: Border.all(color: locked || na ? p.line2 : p.text, width: current ? 3 : 2),
                boxShadow: locked || na ? null : [BoxShadow(color: p.shadow, offset: const Offset(0, 4))],
              ),
              child: Icon(icon, size: check ? 30 : 25, color: done ? p.onMk : locked || na ? p.muted : p.text),
            ),
            if (current)
              Positioned(
                top: -10,
                left: 0,
                right: 0,
                child: Center(
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 1),
                    decoration: BoxDecoration(color: p.mk, border: Border.all(color: p.text, width: 1.5)),
                    child: Text(context.t('startCaps'), style: TextStyle(fontSize: 10, fontWeight: FontWeight.w900, color: p.onMk)),
                  ),
                ),
              ),
          ]),
          const SizedBox(width: 10),
          ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 150),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
              Text('${n['title']}', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 13.5, color: locked ? p.muted : p.text)),
              Muted('${n['minutes']} ${context.t('min')}, ${n['xp'] is num ? '+${n['xp']}' : n['xp']} XP', size: 11.5),
            ]),
          ),
        ]),
      ),
    );
  }
}

class _NodeSheet extends StatelessWidget {
  const _NodeSheet({required this.u, required this.n, required this.st, required this.d, required this.track});
  final Json u, n, d;
  final String st, track;

  @override
  Widget build(BuildContext context) {
    final p = PP.of(context);
    const kinds = ['read', 'watch', 'sandbox', 'check'];
    final nodes = asList(u['nodes']);
    Json? node(String k) => nodes.where((x) => x['kind'] == k).firstOrNull;
    final locked = st == 'locked';
    final order = locked ? ['check', ...kinds.where((k) => k != 'check')] : ['${n['kind']}', ...kinds.where((k) => k != n['kind'])];
    final met = u['status'] == 'met';
    final sid = '${u['skill_id']}';
    return DraggableScrollableSheet(
      expand: false,
      initialChildSize: 0.75,
      maxChildSize: 0.95,
      builder: (context, ctl) => ListView(controller: ctl, padding: const EdgeInsets.fromLTRB(16, 0, 16, 24), children: [
        Kicker(met ? context.t('proven') : locked ? context.t('comingUp') : context.t('upNext')),
        const SizedBox(height: 6),
        Text('${u['skill']}', style: heading(context, 24)),
        const SizedBox(height: 4),
        Muted(
          locked
              ? context.t('lockedHint')
              : met
                  ? context.t('metHint', {'have': u['have'], 'role': d['role'], 'need': u['need']})
                  : u['status'] == 'unassessed'
                      ? context.t('unassessedHint', {'role': d['role'], 'need': u['need']})
                      : context.t('gapHint', {'have': u['have'], 'role': d['role'], 'need': u['need']}),
          size: 14,
        ),
        const SizedBox(height: 12),
        for (var i = 0; i < order.length; i++)
          Builder(builder: (context) {
            final k = order[i];
            final nd = node(k);
            final off = (nd?['available'] == false) || (locked && k != 'check');
            final title = k == 'sandbox' && nd?['title'] != null ? '${context.t('m_sandbox')}: ${nd!['title']}' : context.t('m_$k');
            return Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: Opacity(
                opacity: off ? 0.45 : 1,
                child: PCard(
                  hot: i == 0 && !off,
                  padding: const EdgeInsets.all(12),
                  onTap: off
                      ? null
                      : () {
                          Navigator.pop(context);
                          openMode(context, k, skill: sid, track: track, role: d['role_id'] as String?);
                        },
                  child: Row(children: [
                    IconWell(nd?['done'] == true ? Icons.check : _nodeIcon[k]!, on: nd?['done'] == true),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Text(title, style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 15)),
                        Muted(context.t('m_${k}_sub'), size: 12.5),
                      ]),
                    ),
                    const SizedBox(width: 8),
                    Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
                      Muted('${nd?['minutes'] ?? ''} ${context.t('min')}', size: 11.5),
                      Text('${nd?['xp'] is num ? '+${nd!['xp']}' : nd?['xp'] ?? ''} XP',
                          style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w800, color: p.text)),
                    ]),
                  ]),
                ),
              ),
            );
          }),
        PCard(
          padding: const EdgeInsets.all(12),
          onTap: () {
            Navigator.pop(context);
            openInterview(context, role: d['role_id'] as String?);
          },
          child: Row(children: [
            const IconWell(Icons.mic_none),
            const SizedBox(width: 12),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(context.t('m_interview'), style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 15)),
                Muted(context.t('m_interview_sub'), size: 12.5),
              ]),
            ),
            Muted('10 ${context.t('min')}', size: 11.5),
          ]),
        ),
      ]),
    );
  }
}
