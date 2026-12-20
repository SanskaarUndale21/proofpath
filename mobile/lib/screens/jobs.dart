// Jobs tab: invites to apply, your applications with the one next action, and open jobs to apply to.
// Applying checks every claim (resume, skills, projects, interview); no keyword filter decides.
import 'package:material_ui/material_ui.dart';

import '../api.dart';
import '../nav.dart';
import '../state.dart';
import '../theme.dart';
import '../widgets/common.dart';
import 'applications.dart' show AppRow;

class JobsScreen extends StatefulWidget {
  const JobsScreen({super.key});

  @override
  State<JobsScreen> createState() => _JobsScreenState();
}

class _JobsScreenState extends State<JobsScreen> {
  String busy = '';
  int _v = 0;
  String q = '';

  Future<void> _apply(Json j) async {
    final app = context.appRead;
    setState(() => busy = '${j['id']}');
    try {
      final a = await api.apply('${j['id']}');
      app.dataChanged();
      if (!mounted) return;
      toast(context, app.t('applied'));
      setState(() => _v++);
      openApplications(context, id: '${a['id']}');
    } on ApiError catch (e) {
      if (!mounted) return;
      if (RegExp('resume', caseSensitive: false).hasMatch(e.message)) {
        final ok = await _resume();
        if (ok && mounted) {
          setState(() => busy = '');
          return _apply(j);
        }
      } else {
        toast(context, e.message);
      }
    } finally {
      if (mounted) setState(() => busy = '');
    }
  }

  /// The server needs a resume before an application. Paste it here (text); PDF upload is on the web.
  Future<bool> _resume() async {
    final c = TextEditingController();
    final app = context.appRead;
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(ctx.t('resumeT')),
        content: SizedBox(
          width: 400,
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
            Muted(ctx.t('resumeB'), size: 13),
            const SizedBox(height: 10),
            TextField(controller: c, minLines: 6, maxLines: 10, decoration: InputDecoration(hintText: ctx.t('resumeHint'))),
          ]),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: Text(ctx.t('cancel'))),
          FilledButton(onPressed: () => Navigator.pop(ctx, true), child: Text(ctx.t('save'))),
        ],
      ),
    );
    final text = c.text.trim();
    c.dispose();
    if (ok != true || text.length < 20) return false;
    try {
      await api.resume(app.learnerId, text);
      return true;
    } on ApiError catch (e) {
      if (mounted) toast(context, e.message);
      return false;
    }
  }

  @override
  Widget build(BuildContext context) {
    final app = context.app;
    return Fetch<(List<Json>, Json?)>(
      reloadKey: '${app.dataVersion}-$_v',
      load: () async {
        final r = await Future.wait<Object?>([
          api.jobs(),
          api.myApps().then<Json?>((v) => v).catchError((_) => null),
        ]);
        return (r[0] as List<Json>, r[1] as Json?);
      },
      builder: (context, d, reload) {
        final jobs = d.$1;
        final apps = asList(d.$2?['items']);
        final invites = asList(d.$2?['invites']);
        final applied = {for (final a in apps) '${asMap(a['job'])['id']}'};
        final ql = q.toLowerCase();
        final shown = ql.isEmpty
            ? jobs
            : jobs
                .where((j) => '${j['title']} ${j['org']} ${j['location']} ${asList(j['skills']).map((s) => s['name']).join(' ')}'
                    .toLowerCase()
                    .contains(ql))
                .toList();
        return RefreshIndicator(
          onRefresh: reload,
          child: ListView(padding: const EdgeInsets.fromLTRB(16, 12, 16, 32), children: [
            Text(context.t('jobsTitle'), style: heading(context, 30)),
            const SizedBox(height: 4),
            Muted(context.t('jobsLede'), size: 14),
            if (invites.isNotEmpty) ...[
              SectionHead(context.t('invitesTitle')),
              for (final i in invites) _Invite(inv: i, onDone: () => setState(() => _v++)),
            ],
            if (apps.isNotEmpty) ...[
              SectionHead(context.t('yourApps'), action: context.t('seeAll'), onAction: () => openApplications(context)),
              for (final a in apps.take(4)) Padding(padding: const EdgeInsets.only(bottom: 8), child: AppRow(a: a)),
            ],
            SectionHead(context.t('openJobs'), note: '${jobs.length}'),
            TextField(
              decoration: InputDecoration(prefixIcon: const Icon(Icons.search), hintText: context.t('searchJobs'), isDense: true),
              onChanged: (v) => setState(() => q = v.trim()),
            ),
            const SizedBox(height: 10),
            if (shown.isEmpty) EmptyState(icon: Icons.work_off_outlined, title: context.t('noJobs'), body: context.t('noJobsB')),
            for (final j in shown)
              Padding(
                padding: const EdgeInsets.only(bottom: 10),
                child: _JobCard(
                  j: j,
                  applied: applied.contains('${j['id']}'),
                  busy: busy == '${j['id']}',
                  onApply: busy.isEmpty ? () => _apply(j) : null,
                  onOpenApp: () {
                    final a = apps.firstWhere((a) => '${asMap(a['job'])['id']}' == '${j['id']}');
                    openApplications(context, id: '${a['id']}');
                  },
                ),
              ),
          ]),
        );
      },
    );
  }
}

class _JobCard extends StatefulWidget {
  const _JobCard({required this.j, required this.applied, required this.busy, this.onApply, required this.onOpenApp});
  final Json j;
  final bool applied, busy;
  final VoidCallback? onApply;
  final VoidCallback onOpenApp;

  @override
  State<_JobCard> createState() => _JobCardState();
}

class _JobCardState extends State<_JobCard> {
  bool more = false;

  @override
  Widget build(BuildContext context) {
    final p = PP.of(context);
    final j = widget.j;
    final desc = '${j['description'] ?? ''}';
    return PCard(
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text('${j['title']}', style: heading(context, 17)),
              const SizedBox(height: 2),
              Muted('${j['org']}${j['location'] != null && '${j['location']}'.isNotEmpty ? ', ${j['location']}' : ''}', size: 13),
            ]),
          ),
          if (j['kind'] != null) Tag(context.t('jk_${j['kind']}')),
        ]),
        const SizedBox(height: 6),
        Wrap(spacing: 10, runSpacing: 4, children: [
          if ('${j['pay'] ?? ''}'.isNotEmpty) _meta(Icons.payments_outlined, '${j['pay']}'),
          if ('${j['deadline'] ?? ''}'.isNotEmpty) _meta(Icons.event_outlined, '${context.t('applyBy')} ${j['deadline']}'),
          if (asMap(j['proof'])['ai_interview'] == true) _meta(Icons.mic_none, context.t('aiInterviewStep')),
        ]),
        const SizedBox(height: 8),
        GestureDetector(
          onTap: () => setState(() => more = !more),
          child: Text(more || desc.length < 180 ? desc : '${desc.substring(0, 180)}...',
              style: TextStyle(fontSize: 13.5, height: 1.4, color: p.muted)),
        ),
        const SizedBox(height: 8),
        Wrap(spacing: 6, runSpacing: 6, children: [
          for (final s in asList(j['skills']))
            Tag('${s['name']} ${s['min_level']}+${s['must'] == true ? ' !' : ''}', color: s['must'] == true ? p.bad : null),
        ]),
        const SizedBox(height: 12),
        if (widget.applied)
          Row(children: [
            Tag(context.t('appliedTag'), color: p.ok),
            const Spacer(),
            TextButton(onPressed: widget.onOpenApp, child: Text(context.t('seeApp'))),
          ])
        else
          BigButton(label: widget.busy ? context.t('checking') : context.t('apply'), busy: widget.busy, onPressed: widget.onApply),
      ]),
    );
  }

  Widget _meta(IconData i, String t) => Row(mainAxisSize: MainAxisSize.min, children: [
        Icon(i, size: 15),
        const SizedBox(width: 4),
        Text(t, style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w700)),
      ]);
}

class _Invite extends StatefulWidget {
  const _Invite({required this.inv, required this.onDone});
  final Json inv;
  final VoidCallback onDone;

  @override
  State<_Invite> createState() => _InviteState();
}

class _InviteState extends State<_Invite> {
  bool busy = false;

  Future<void> _answer(bool yes) async {
    final app = context.appRead;
    setState(() => busy = true);
    try {
      await api.answerInvite('${widget.inv['id']}', yes);
      if (mounted) toast(context, app.t(yes ? 'inviteAccepted' : 'inviteDeclined'));
      app.dataChanged();
      widget.onDone();
    } on ApiError catch (e) {
      if (mounted) toast(context, e.message);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final job = asMap(widget.inv['job']);
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: PCard(
        hot: true,
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text('${job['title']}', style: heading(context, 17)),
          Muted('${widget.inv['org']}${job['location'] != null ? ', ${job['location']}' : ''}'),
          if ('${widget.inv['note'] ?? ''}'.isNotEmpty) QuoteBox('${widget.inv['note']}'),
          const SizedBox(height: 10),
          Row(children: [
            Expanded(child: OutlinedButton(onPressed: busy ? null : () => _answer(false), child: Text(context.t('decline')))),
            const SizedBox(width: 8),
            Expanded(child: FilledButton(onPressed: busy ? null : () => _answer(true), child: Text(context.t('acceptApply')))),
          ]),
        ]),
      ),
    );
  }
}
