// Tracks UI, like web components/Tracks.jsx: XP strip, track cards, recommendation cards, explore tiles, badges.
import 'package:material_ui/material_ui.dart';

import '../api.dart';
import '../nav.dart';
import '../state.dart';
import '../theme.dart';
import 'common.dart';

class TrackIcon extends StatelessWidget {
  const TrackIcon(this.icon, {super.key, this.on = false, this.lg = false});
  final String? icon;
  final bool on, lg;

  @override
  Widget build(BuildContext context) => IconWell(trackIcon(icon), on: on, size: lg ? 52 : 40);
}

/// Rank, daily goal and streak in three inked cells.
class XpStrip extends StatelessWidget {
  const XpStrip({super.key, required this.xp});
  final Json xp;

  @override
  Widget build(BuildContext context) {
    final p = PP.of(context);
    final total = asInt(xp['total']), today = asInt(xp['today']), goal = asInt(xp['goal']);
    final met = xp['goal_met'] == true;
    final streak = asInt(xp['streak']);
    final days = ((xp['active_days'] as List?) ?? const []).map((e) => e == true).toList();
    Widget cell(IconData ic, String k, String v, String small, Widget foot, {bool done = false}) => Expanded(
          child: Container(
            padding: const EdgeInsets.fromLTRB(10, 10, 10, 10),
            color: done ? p.mk : null,
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Row(children: [
                Icon(ic, size: 13, color: done ? p.onMk : p.muted),
                const SizedBox(width: 4),
                Flexible(
                    child: Text(k,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w700, color: done ? p.onMk : p.muted))),
              ]),
              const SizedBox(height: 4),
              Text.rich(
                TextSpan(children: [
                  TextSpan(text: v, style: heading(context, 19, color: done ? p.onMk : null)),
                  TextSpan(
                      text: ' $small',
                      style: TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: done ? p.onMk : p.muted)),
                ]),
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
              ),
              const SizedBox(height: 6),
              foot,
            ]),
          ),
        );
    return Container(
      decoration: BoxDecoration(
        color: p.surface,
        borderRadius: BorderRadius.circular(R.card),
        border: Border.all(color: p.text, width: 1.5),
      ),
      clipBehavior: Clip.antiAlias,
      child: IntrinsicHeight(
        child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          cell(Icons.diamond_outlined, '${context.t('xpRank')} ${xp['rank_n'] ?? 1}', '${xp['rank'] ?? ''}', '$total XP',
              Bar(pct: asNum(xp['rank_pct']), h: 8)),
          VerticalDivider(width: 1.5, thickness: 1.5, color: p.text),
          cell(Icons.track_changes, context.t('xpGoal'), '${today > goal ? goal : today}', '/ $goal XP',
              Bar(pct: asNum(xp['goal_pct']), h: 8, mk: !met),
              done: met),
          VerticalDivider(width: 1.5, thickness: 1.5, color: p.text),
          cell(
            Icons.local_fire_department_outlined,
            context.t('xpStreak'),
            '$streak',
            context.t(streak == 1 ? 'day' : 'days'),
            Row(children: [
              for (final on in days)
                Container(
                  width: 7,
                  height: 7,
                  margin: const EdgeInsets.only(right: 2.5),
                  decoration: BoxDecoration(color: on ? p.mk : Colors.transparent, border: Border.all(color: p.text, width: 1)),
                ),
            ]),
          ),
        ]),
      ),
    );
  }
}

class TrackCard extends StatelessWidget {
  const TrackCard({super.key, required this.tr});
  final Json tr;

  @override
  Widget build(BuildContext context) {
    final active = tr['active'] == true;
    return PCard(
      onTap: () => openTrack(context, '${tr['id']}'),
      padding: const EdgeInsets.all(14),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          TrackIcon(tr['icon'] as String?, on: active),
          const SizedBox(width: 10),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text('${tr['name']}', style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 15)),
              Muted('${tr['role'] ?? tr['tagline'] ?? ''}', size: 12.5, maxLines: 2),
            ]),
          ),
        ]),
        if (tr['ready_pct'] != null) ...[
          const SizedBox(height: 10),
          Bar(pct: asNum(tr['ready_pct'])),
          const SizedBox(height: 6),
          Row(children: [
            Expanded(child: Muted(context.t('skillsReady', {'met': tr['met'], 'total': tr['total']}), size: 12)),
            Tag('${tr['xp'] ?? 0} XP'),
          ]),
        ],
        if (active) ...[
          const SizedBox(height: 6),
          Row(children: [
            Text(context.t('trkContinue'), style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 13)),
            const SizedBox(width: 4),
            const Icon(Icons.arrow_forward, size: 14),
          ]),
        ],
      ]),
    );
  }
}

const _recIcon = {
  'asked': Icons.work_outline,
  'sim': Icons.science_outlined,
  'check': Icons.track_changes,
  'interview': Icons.mic_none,
  'read': Icons.description_outlined,
  'track': Icons.explore_outlined,
};

class RecCard extends StatelessWidget {
  const RecCard({super.key, required this.r, this.track});
  final Json r;
  final String? track;

  @override
  Widget build(BuildContext context) {
    final p = PP.of(context);
    final kind = '${r['kind']}';
    return SizedBox(
      width: 236,
      child: PCard(
        onTap: () => openRec(context, r, track: track),
        padding: const EdgeInsets.all(14),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            Icon(_recIcon[kind] ?? Icons.bolt, size: 14, color: p.muted),
            const SizedBox(width: 4),
            Flexible(child: Muted(context.t('rec_$kind'), size: 12, maxLines: 1)),
          ]),
          const SizedBox(height: 6),
          Text('${r['title'] ?? ''}',
              maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 14.5)),
          const SizedBox(height: 4),
          Expanded(child: Muted('${r['sub'] ?? ''}', size: 12.5, maxLines: 2)),
          Row(children: [
            Flexible(
              child: Text('${r['cta'] ?? context.t('open')}',
                  maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 13)),
            ),
            const SizedBox(width: 4),
            const Icon(Icons.arrow_forward, size: 14),
            const Spacer(),
            if (asInt(r['minutes']) > 0) Muted('${r['minutes']} ${context.t('min')}', size: 12),
          ]),
        ]),
      ),
    );
  }
}

class ExploreTile extends StatelessWidget {
  const ExploreTile({super.key, required this.tr});
  final Json tr;

  @override
  Widget build(BuildContext context) {
    final roles = (tr['roles'] as List?)?.length ?? 0;
    return PCard(
      onTap: () => openTrack(context, '${tr['id']}'),
      padding: const EdgeInsets.all(12),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          TrackIcon(tr['icon'] as String?, on: tr['joined'] == true),
          const Spacer(),
          if (tr['joined'] == true)
            Tag(context.t('joined'), color: PP.of(context).ok)
          else if (tr['new'] == true)
            Tag(context.t('new'), hi: true),
        ]),
        const SizedBox(height: 8),
        Text('${tr['name']}', maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 14)),
        const SizedBox(height: 2),
        Expanded(child: Muted('${tr['tagline'] ?? ''}', size: 12, maxLines: 2)),
        Muted(context.t('skillsRoles', {'s': tr['skill_count'], 'r': roles}), size: 11.5, maxLines: 1),
      ]),
    );
  }
}

class Badges extends StatelessWidget {
  const Badges({super.key, required this.list});
  final List<Json> list;

  @override
  Widget build(BuildContext context) {
    final p = PP.of(context);
    return Wrap(spacing: 8, runSpacing: 8, children: [
      for (final b in list)
        Tooltip(
          message: '${b['hint'] ?? ''}',
          child: Container(
            width: 156,
            padding: const EdgeInsets.all(8),
            decoration: BoxDecoration(
              color: b['earned'] == true ? p.surface : p.bg,
              borderRadius: BorderRadius.circular(R.card),
              border: Border.all(color: b['earned'] == true ? p.text : p.line2, width: 1.5),
            ),
            child: Row(children: [
              IconWell(b['earned'] == true ? Icons.emoji_events_outlined : Icons.lock_outline, on: b['earned'] == true, size: 32),
              const SizedBox(width: 8),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text('${b['name']}',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(fontWeight: FontWeight.w800, fontSize: 12.5, color: b['earned'] == true ? p.text : p.muted)),
                  Muted('${b['hint'] ?? ''}', size: 10.5, maxLines: 2),
                ]),
              ),
            ]),
          ),
        ),
    ]);
  }
}
