// Learner Home (hub, the teammate's web design): XP strip, one Continue card for the current track,
// hiring actions that need you, your tracks, recommended, explore all tracks, badges, recruiter signals, credential.
import 'package:material_ui/material_ui.dart';

import '../api.dart';
import '../nav.dart';
import '../state.dart';
import '../theme.dart';
import '../widgets/common.dart';
import '../widgets/next_step.dart';
import '../widgets/tracks.dart';

class HomeScreen extends StatelessWidget {
  const HomeScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final app = context.app;
    return Fetch<(Json, Json?)>(
      reloadKey: app.dataVersion,
      load: () async {
        final r = await Future.wait<Object?>([
          api.hub(app.learnerId),
          api.myApps().then<Json?>((v) => v).catchError((_) => null),
        ]);
        return (r[0] as Json, r[1] as Json?);
      },
      builder: (context, d, reload) => RefreshIndicator(onRefresh: reload, child: _HomeBody(h: d.$1, apps: d.$2)),
    );
  }
}

class _HomeBody extends StatelessWidget {
  const _HomeBody({required this.h, this.apps});
  final Json h;
  final Json? apps;

  @override
  Widget build(BuildContext context) {
    final p = PP.of(context);
    final learner = asMap(h['learner']);
    final xp = asMap(h['xp']);
    final c = asMap(h['continue']);
    final tr = c['track'] == null ? null : asMap(c['track']);
    final nx = c['next'] == null ? null : asMap(c['next']);
    final mine = asList(h['mine']);
    final recs = asList(h['recommended']);
    final explore = asList(h['explore']);
    final signals = asList(h['signals']);
    final cred = h['credential'] == null ? null : asMap(h['credential']);
    final badges = asList(xp['badges']);
    final invites = asList(apps?['invites']);
    final todo = asList(apps?['items']).where((a) => a['next_action'] != null).toList();

    return ListView(padding: const EdgeInsets.fromLTRB(16, 12, 16, 32), children: [
      Kicker('${learner['role'] ?? ''}'),
      const SizedBox(height: 4),
      Text('${learner['name'] ?? ''}', style: heading(context, 32)),
      const SizedBox(height: 14),
      if (xp.isNotEmpty) XpStrip(xp: xp),
      const SizedBox(height: 14),
      if (tr != null && nx != null) _ContinueCard(c: c, tr: tr, nx: nx) else NextStepCard(n: asMap(h['next'])),

      if (invites.isNotEmpty || todo.isNotEmpty) ...[
        SectionHead(context.t('needsYou'), action: context.t('seeAll'), onAction: () => openApplications(context)),
        for (final i in invites) _InviteCard(inv: i),
        for (final a in todo) _ActionCard(a: a),
      ],

      if (mine.isNotEmpty) ...[
        SectionHead(context.t('trkYours'), action: context.t('tPath'), onAction: () => context.appRead.goTab(tabPath)),
        for (final x in mine) Padding(padding: const EdgeInsets.only(bottom: 10), child: TrackCard(tr: x)),
      ],

      if (recs.isNotEmpty) ...[
        SectionHead(context.t('trkRec')),
        SizedBox(
          height: 168,
          child: ListView.separated(
            scrollDirection: Axis.horizontal,
            clipBehavior: Clip.none,
            itemCount: recs.length,
            separatorBuilder: (_, _) => const SizedBox(width: 10),
            itemBuilder: (context, i) => RecCard(r: recs[i], track: tr?['id'] as String?),
          ),
        ),
      ],

      SectionHead(context.t('trkExplore'), note: context.t('nTracks', {'n': explore.length})),
      LayoutBuilder(builder: (context, k) {
        final cols = k.maxWidth >= 520 ? 3 : 2;
        return GridView.count(
          crossAxisCount: cols,
          shrinkWrap: true,
          physics: const NeverScrollableScrollPhysics(),
          mainAxisSpacing: 10,
          crossAxisSpacing: 10,
          childAspectRatio: 0.98,
          children: [for (final x in explore) ExploreTile(tr: x)],
        );
      }),

      if (badges.isNotEmpty) ...[
        SectionHead(context.t('xpBadges'), note: '${badges.where((b) => b['earned'] == true).length}/${badges.length}'),
        Badges(list: badges),
      ],

      if (signals.isNotEmpty) ...[
        SectionHead(context.t('signals')),
        for (final g in signals)
          Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: PCard(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Row(children: [
                  Expanded(child: Text('${g['org']}', style: const TextStyle(fontWeight: FontWeight.w900))),
                  Tag('${g['decision']}'.replaceAll('_', ' '), color: g['decision'] == 'not_now' ? p.bad : p.ok),
                ]),
                if ('${g['note'] ?? ''}'.isNotEmpty) QuoteBox('${g['note']}'),
                for (final r in asList(g['reasons']))
                  LinkRow(
                    title: '${r['skill']}',
                    trailing: Row(mainAxisSize: MainAxisSize.min, children: [
                      Tag(context.t('addedToPlan'), hi: true),
                      const SizedBox(width: 6),
                      const Chevron(),
                    ]),
                    onTap: () => openSkill(context, '${r['skill_id']}'),
                  ),
              ]),
            ),
          ),
      ],

      SectionHead(context.t('credential')),
      PCard(
        onTap: () => context.appRead.goTab(tabProof),
        child: Row(children: [
          IconWell(Icons.verified_user_outlined, on: cred != null),
          const SizedBox(width: 12),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(cred != null ? context.t('credSigned', {'date': ymd(cred['issued_at'])}) : context.t('credNone'),
                  style: const TextStyle(fontWeight: FontWeight.w800)),
              if (cred?['stale'] == true)
                Text(context.t('improvedSince', {'n': (cred!['improved'] as List?)?.length ?? 0}),
                    style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w700)),
            ]),
          ),
          const Chevron(),
        ]),
      ),
    ]);
  }
}

class _ContinueCard extends StatelessWidget {
  const _ContinueCard({required this.c, required this.tr, required this.nx});
  final Json c, tr, nx;

  @override
  Widget build(BuildContext context) {
    final kind = '${nx['kind']}';
    final iv = kind == 'interview';
    final label = context.t('m_$kind');
    final cta = kind == 'check'
        ? context.t('takeCheckpoint')
        : iv
            ? context.t('startInterview')
            : context.t('modeNow', {'m': label});
    return PCard(
      hot: true,
      padding: const EdgeInsets.all(16),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          TrackIcon(tr['icon'] as String?, lg: true),
          const SizedBox(width: 12),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Kicker('${context.t('trkContinue')}: ${tr['name']}'),
              const SizedBox(height: 6),
              Text(iv ? context.t('interview') : '${nx['skill'] ?? ''}', style: heading(context, 22)),
              const SizedBox(height: 2),
              Muted(
                  '${iv ? context.t('m_interview_sub') : '$label: ${nx['title'] ?? ''}'}'
                  '${asInt(nx['minutes']) > 0 ? ', ${nx['minutes']} ${context.t('min')}' : ''}',
                  size: 13.5),
            ]),
          ),
        ]),
        const SizedBox(height: 12),
        Bar(pct: asNum(c['ready_pct'])),
        const SizedBox(height: 6),
        Muted(context.t('readyLine', {'met': c['met'], 'total': c['total'], 'role': tr['role'], 'pct': c['ready_pct']}), size: 12.5),
        const SizedBox(height: 14),
        BigButton(
          label: cta,
          icon: stepIcon(kind),
          onPressed: () => openMode(context, kind, skill: nx['skill_id'] as String?, track: tr['id'] as String?, role: nx['role_id'] as String?),
        ),
        Center(
          child: TextButton(
            onPressed: () => openTrack(context, '${tr['id']}'),
            child: Text(context.t('trkOpenPath')),
          ),
        ),
      ]),
    );
  }
}

class _InviteCard extends StatefulWidget {
  const _InviteCard({required this.inv});
  final Json inv;

  @override
  State<_InviteCard> createState() => _InviteCardState();
}

class _InviteCardState extends State<_InviteCard> {
  bool busy = false;

  Future<void> _answer(bool yes) async {
    setState(() => busy = true);
    final app = context.appRead;
    try {
      await api.answerInvite('${widget.inv['id']}', yes);
      if (mounted) toast(context, app.t(yes ? 'inviteAccepted' : 'inviteDeclined'));
      app.dataChanged();
    } on ApiError catch (e) {
      if (mounted) toast(context, e.message);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final i = widget.inv;
    final job = asMap(i['job']);
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: PCard(
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Kicker(context.t('inviteToApply')),
          const SizedBox(height: 6),
          Text('${job['title']}', style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 16)),
          Muted('${i['org']}${job['location'] != null ? ', ${job['location']}' : ''}'),
          if ('${i['note'] ?? ''}'.isNotEmpty) QuoteBox('${i['note']}'),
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

class _ActionCard extends StatelessWidget {
  const _ActionCard({required this.a});
  final Json a;

  @override
  Widget build(BuildContext context) {
    final job = asMap(a['job']);
    final na = asMap(a['next_action']);
    final type = '${na['type']}';
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: PCard(
        onTap: () => openNextAction(context, na, appId: '${a['id']}'),
        child: Row(children: [
          IconWell(_naIcon(type), on: type == 'answer_offer'),
          const SizedBox(width: 12),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(context.t('na_$type', {'skill': na['skill'] ?? ''}), style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 15)),
              Muted('${job['title']}, ${job['org']}', size: 12.5, maxLines: 2),
            ]),
          ),
          const Chevron(),
        ]),
      ),
    );
  }
}

IconData _naIcon(String t) => switch (t) {
      'answer_offer' => Icons.celebration_outlined,
      'pick_slot' => Icons.event_available_outlined,
      'start_interview' => Icons.mic_none,
      'prove' => Icons.bolt,
      'open_path' => Icons.route_outlined,
      'reapply' => Icons.replay,
      _ => Icons.arrow_forward,
    };

IconData nextActionIcon(String t) => _naIcon(t);
