// Watch: a free video on the skill, in the learner's language when there is one. Videos open in the
// YouTube app or browser (no heavy player in the app); "Mark as watched" records the minutes.
import 'package:material_ui/material_ui.dart';

import '../api.dart';
import '../nav.dart';
import '../state.dart';
import '../theme.dart';
import '../widgets/common.dart';

class WatchScreen extends StatefulWidget {
  const WatchScreen({super.key, required this.skill, this.track});
  final String skill;
  final String? track;

  @override
  State<WatchScreen> createState() => _WatchScreenState();
}

class _WatchScreenState extends State<WatchScreen> {
  final t0 = DateTime.now();
  bool busy = false, done = false;
  String? opened;

  Future<void> _done() async {
    final app = context.appRead;
    setState(() => busy = true);
    try {
      final r = await api.progress(app.learnerId,
          kind: 'video', ref: opened ?? 'search', skillId: widget.skill, minutes: DateTime.now().difference(t0).inMinutes.clamp(1, 120));
      app.dataChanged();
      if (mounted) {
        setState(() => done = true);
        toast(context, asInt(r['xp']) > 0 ? app.t('xpPlus', {'n': r['xp']}) : app.t('saved'));
      }
    } on ApiError catch (e) {
      if (mounted) toast(context, e.message);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  void _open(String url) {
    opened = url;
    openUrl(context, url);
  }

  @override
  Widget build(BuildContext context) {
    final app = context.app;
    final p = PP.of(context);
    return Scaffold(
      appBar: AppBar(title: Text(context.t('m_watch'))),
      body: Fetch<Json>(
        reloadKey: app.lang,
        load: () => api.videos(widget.skill, app.lang),
        builder: (context, v, _) {
          final vids = asList(v['videos']);
          final searches = asList(v['searches']);
          return ListView(padding: const EdgeInsets.fromLTRB(16, 14, 16, 40), children: [
            Kicker(context.t('m_watch')),
            const SizedBox(height: 6),
            Text('${v['skill']}', style: heading(context, 28)),
            const SizedBox(height: 4),
            Muted(context.t('m_watch_sub'), size: 14),
            const SizedBox(height: 14),
            if (vids.isEmpty) EmptyState(icon: Icons.videocam_off_outlined, title: context.t('noVideo')),
            for (final x in vids)
              Padding(
                padding: const EdgeInsets.only(bottom: 10),
                child: PCard(
                  hot: x == vids.first,
                  onTap: () => _open('${x['url']}'),
                  child: Row(children: [
                    Container(
                      width: 64,
                      height: 48,
                      decoration: BoxDecoration(color: p.text, borderRadius: BorderRadius.circular(R.button)),
                      child: Icon(Icons.play_arrow, color: p.mk, size: 32),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Text('${x['title']}', style: const TextStyle(fontWeight: FontWeight.w800)),
                        const SizedBox(height: 2),
                        Muted(
                            [
                              if (x['minutes'] != null) '${x['minutes']} ${context.t('min')}',
                              if (x['language'] != null) '${x['language']}',
                              if (x['data_use'] != null) '${context.t('data')}: ${x['data_use']}',
                            ].join(', '),
                            size: 12),
                      ]),
                    ),
                    const Icon(Icons.open_in_new, size: 18),
                  ]),
                ),
              ),
            if (searches.isNotEmpty) ...[
              SectionHead(context.t('moreVideos')),
              Wrap(spacing: 8, runSpacing: 8, children: [
                for (final s in searches)
                  OutlinedButton.icon(
                    onPressed: () => _open('${s['url']}'),
                    icon: const Icon(Icons.search, size: 18),
                    label: Text('${s['label']}'),
                  ),
              ]),
            ],
            const SizedBox(height: 10),
            Muted(context.t('dataNote'), size: 12),
            const SizedBox(height: 18),
            BigButton(
              label: done ? context.t('doneXp') : context.t('markWatched'),
              icon: done ? Icons.check : Icons.done_all,
              busy: busy,
              onPressed: done ? null : _done,
            ),
            const SizedBox(height: 8),
            BigButton(
              ghost: true,
              label: context.t('m_read'),
              icon: Icons.description_outlined,
              onPressed: () => openRead(context, widget.skill, track: widget.track),
            ),
          ]);
        },
      ),
    );
  }
}
