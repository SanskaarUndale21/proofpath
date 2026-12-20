// Leaderboard: ranked by proof only (skills, projects, interview), blind codes, opt out any time.
import 'package:material_ui/material_ui.dart';

import '../api.dart';
import '../state.dart';
import '../theme.dart';
import '../widgets/common.dart';

class RankScreen extends StatefulWidget {
  const RankScreen({super.key});

  @override
  State<RankScreen> createState() => _RankScreenState();
}

class _RankScreenState extends State<RankScreen> {
  int _v = 0;

  Future<void> _hide(bool hidden) async {
    final app = context.appRead;
    try {
      await api.rankVisibility(app.learnerId, hidden);
      if (mounted) setState(() => _v++);
    } on ApiError catch (e) {
      if (mounted) toast(context, e.message);
    }
  }

  @override
  Widget build(BuildContext context) {
    final p = PP.of(context);
    return Scaffold(
      appBar: AppBar(title: Text(context.t('leaderboard'))),
      body: Fetch<Json>(
        reloadKey: _v,
        load: api.leaderboard,
        builder: (context, d, reload) {
          final you = asMap(d['you']);
          final rows = asList(d['rows']);
          return RefreshIndicator(
            onRefresh: reload,
            child: ListView(padding: const EdgeInsets.fromLTRB(16, 12, 16, 32), children: [
              Kicker('${asMap(d['scope'])['title'] ?? ''}'),
              const SizedBox(height: 6),
              PCard(
                hot: true,
                child: Row(children: [
                  Column(children: [
                    Text('#${you['rank'] ?? '-'}', style: heading(context, 34)),
                    Muted(context.t('ofN', {'n': d['total']}), size: 12),
                  ]),
                  const SizedBox(width: 16),
                  Expanded(
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(context.t('scoreN', {'n': you['score'] ?? 0}), style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 16)),
                      Muted(context.t('aheadOf', {'n': you['percentile'] ?? 0}), size: 13),
                      if (asInt(you['to_next']) > 0) Muted(context.t('toNext', {'n': you['to_next']}), size: 13),
                    ]),
                  ),
                ]),
              ),
              const SizedBox(height: 8),
              SwitchListTile(
                contentPadding: EdgeInsets.zero,
                value: you['hidden'] != true,
                onChanged: (v) => _hide(!v),
                title: Text(context.t('showOnBoard'), style: const TextStyle(fontWeight: FontWeight.w800)),
                subtitle: Text(context.t('blindNote'), style: const TextStyle(fontSize: 12.5)),
              ),
              SectionHead(context.t('topN')),
              PCard(
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
                child: Column(children: [
                  for (final r in rows)
                    Container(
                      color: r['you'] == true ? p.primarySoft : null,
                      padding: const EdgeInsets.symmetric(vertical: 10, horizontal: 4),
                      child: Row(children: [
                        SizedBox(width: 36, child: Text('${r['rank']}', style: const TextStyle(fontWeight: FontWeight.w900))),
                        Expanded(
                          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                            Text(r['you'] == true ? context.t('you') : '${r['code']}', style: const TextStyle(fontWeight: FontWeight.w800)),
                            Muted(context.t('skillsMet', {'met': r['met'], 'total': r['required']}), size: 12),
                          ]),
                        ),
                        Text('${r['score']}', style: heading(context, 18)),
                      ]),
                    ),
                ]),
              ),
              SectionHead(context.t('howScored')),
              for (final f in asList(d['formula']))
                Padding(
                  padding: const EdgeInsets.only(bottom: 6),
                  child: Text('${f['part']} (${f['max']}): ${f['how']}', style: const TextStyle(fontSize: 13, height: 1.4)),
                ),
              if (d['never'] != null) Banner2('${d['never']}', ok: true),
            ]),
          );
        },
      ),
    );
  }
}
