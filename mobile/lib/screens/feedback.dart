// Feedback summary (coach): readiness, strengths, patterns from every check and interview, and the actions
// that move the needle, plus what recruiters said.
import 'package:material_ui/material_ui.dart';

import '../api.dart';
import '../nav.dart';
import '../state.dart';
import '../theme.dart';
import '../widgets/common.dart';

class FeedbackScreen extends StatefulWidget {
  const FeedbackScreen({super.key});

  @override
  State<FeedbackScreen> createState() => _FeedbackScreenState();
}

class _FeedbackScreenState extends State<FeedbackScreen> {
  bool refresh = false;
  int _v = 0;

  void _act(Json a) {
    final link = '${a['link'] ?? ''}';
    final skill = RegExp(r'S\d+').firstMatch(link)?.group(0);
    switch ('${a['kind'] ?? ''}') {
      case 'interview':
        openInterview(context);
      case 'challenge' || 'check' || 'prove':
        openChallenge(context, skills: skill != null ? [skill] : null);
      case 'learn' || 'lesson' || 'read':
        skill != null ? openRead(context, skill) : context.appRead.goTab(tabPath);
      default:
        if (link.contains('interview')) {
          openInterview(context);
        } else if (link.contains('/path') || link.contains('/road')) {
          Navigator.pop(context);
          context.appRead.goTab(tabPath);
        } else if (skill != null) {
          openChallenge(context, skills: [skill]);
        } else if (link.contains('jobs')) {
          Navigator.pop(context);
          context.appRead.goTab(tabJobs);
        }
    }
  }

  @override
  Widget build(BuildContext context) {
    final app = context.app;
    final p = PP.of(context);
    return Scaffold(
      appBar: AppBar(
        title: Text(context.t('coachBtn')),
        actions: [
          IconButton(
            tooltip: context.t('refresh'),
            icon: const Icon(Icons.refresh),
            onPressed: () => setState(() {
              refresh = true;
              _v++;
            }),
          ),
        ],
      ),
      body: Fetch<(Json, Json?)>(
        reloadKey: '$_v-${app.lang}-${app.dataVersion}',
        load: () async {
          final c = await api.coach(app.learnerId, app.lang, refresh: refresh);
          refresh = false;
          final f = await api.feedback(app.learnerId).then<Json?>((v) => v).catchError((_) => null);
          return (c, f);
        },
        builder: (context, d, reload) {
          final c = d.$1;
          final f = d.$2;
          final recs = asList(f?['from_recruiters']);
          return RefreshIndicator(
            onRefresh: reload,
            child: ListView(padding: const EdgeInsets.fromLTRB(16, 12, 16, 32), children: [
              PCard(
                hot: true,
                child: Row(children: [
                  ReadyRing(pct: asInt(c['ready_pct']), size: 84),
                  const SizedBox(width: 14),
                  Expanded(
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Kicker('${c['role'] ?? ''}'),
                      const SizedBox(height: 4),
                      Text(context.t('skillsMet', {'met': c['met'] ?? 0, 'total': c['required'] ?? 0}), style: heading(context, 18)),
                      if (f?['headline'] != null) Padding(padding: const EdgeInsets.only(top: 4), child: Muted('${f!['headline']}', size: 13)),
                    ]),
                  ),
                ]),
              ),
              if (asList(c['actions']).isNotEmpty) ...[
                SectionHead(context.t('doNext')),
                for (final a in asList(c['actions']))
                  Padding(
                    padding: const EdgeInsets.only(bottom: 8),
                    child: PCard(
                      onTap: () => _act(a),
                      child: Row(children: [
                        Expanded(
                          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                            Text('${a['title']}', style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 15)),
                            if (a['why'] != null) Padding(padding: const EdgeInsets.only(top: 3), child: Muted('${a['why']}', size: 13)),
                            if (a['effect'] != null) Padding(padding: const EdgeInsets.only(top: 4), child: Tag('${a['effect']}', hi: true)),
                          ]),
                        ),
                        const Chevron(),
                      ]),
                    ),
                  ),
              ],
              if (asList(c['strengths']).isNotEmpty) ...[
                SectionHead(context.t('strengths')),
                for (final s in asList(c['strengths']))
                  Padding(
                    padding: const EdgeInsets.only(bottom: 8),
                    child: PCard(
                      child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Icon(Icons.check_circle, color: p.ok, size: 20),
                        const SizedBox(width: 10),
                        Expanded(
                          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                            Text('${s['title']}', style: const TextStyle(fontWeight: FontWeight.w900)),
                            if (s['detail'] != null) Muted('${s['detail']}', size: 13),
                          ]),
                        ),
                      ]),
                    ),
                  ),
              ],
              if (asList(c['patterns']).isNotEmpty) ...[
                SectionHead(context.t('patterns')),
                for (final s in asList(c['patterns']))
                  Padding(
                    padding: const EdgeInsets.only(bottom: 8),
                    child: PCard(
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Text('${s['text']}', style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 14)),
                        if (s['tip'] != null) Padding(padding: const EdgeInsets.only(top: 4), child: Text('${context.t('tip')}: ${s['tip']}', style: TextStyle(color: p.muted, fontSize: 13))),
                      ]),
                    ),
                  ),
              ],
              if (recs.isNotEmpty) ...[
                SectionHead(context.t('fromRecruiters')),
                for (final r in recs)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 8),
                    child: PCard(
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Text('${r['org'] ?? ''}', style: const TextStyle(fontWeight: FontWeight.w900)),
                        if (r['note'] != null) QuoteBox('${r['note']}'),
                        for (final g in asList(r['reasons'])) Muted('- ${g['skill'] ?? g}', size: 13),
                      ]),
                    ),
                  ),
              ],
              const SizedBox(height: 8),
              BigButton(ghost: true, label: context.t('startInterview'), icon: Icons.mic_none, onPressed: () => openInterview(context)),
            ]),
          );
        },
      ),
    );
  }
}
