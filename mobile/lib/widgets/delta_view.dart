// "What changed": level changes and readiness before and after, then the next step.
import 'package:material_ui/material_ui.dart';

import '../api.dart';
import '../nav.dart';
import '../state.dart';
import '../theme.dart';
import 'common.dart';
import 'next_step.dart';

class DeltaView extends StatelessWidget {
  const DeltaView({super.key, required this.d, this.embedded = false});
  final Json d;

  /// Inside another scroll view: a plain column instead of a list.
  final bool embedded;

  @override
  Widget build(BuildContext context) {
    final p = PP.of(context);
    final rp = (d['ready_pct'] as Map?) ?? const {};
    final from = asInt(rp['from']), to = asInt(rp['to']);
    final up = to - from;
    final changed = asList(d['changed']);
    final next = (d['next'] as Map?)?.cast<String, dynamic>();
    final xp = asInt(d['xp']);
    final kids = <Widget>[
      Kicker(context.t('whatChanged')),
      if (xp > 0) ...[const SizedBox(height: 10), Banner2(context.t('xpPlus', {'n': xp}), ok: true)],
      const SizedBox(height: 10),
      PCard(
        hot: true,
        child: Row(children: [
          ReadyRing(pct: to, size: 92),
          const SizedBox(width: 16),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(context.t('ready'), style: heading(context, 20)),
              const SizedBox(height: 4),
              Row(children: [
                Muted('$from%', size: 15),
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 6),
                  child: Icon(Icons.east, size: 16, color: p.muted),
                ),
                Text('$to%', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700, color: p.text)),
                if (up != 0) ...[
                  const SizedBox(width: 8),
                  Tag('${up > 0 ? '+' : ''}$up', color: up > 0 ? p.ok : p.warn),
                ],
              ]),
            ]),
          ),
        ]),
      ),
      const SizedBox(height: 14),
      if (changed.isEmpty)
        PCard(child: Muted(context.t('noChange'), size: 14))
      else
        PCard(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
          child: Column(children: [
            for (final c in changed) _row(context, c),
          ]),
        ),
      if (next != null) ...[const SizedBox(height: 16), NextStepCard(n: next, replace: true)],
      const SizedBox(height: 8),
      TextButton(onPressed: () => Navigator.of(context).pop(), child: Text(context.t('backHome'))),
    ];
    return embedded
        ? Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: kids)
        : ListView(padding: const EdgeInsets.fromLTRB(20, 8, 20, 32), children: kids);
  }

  Widget _row(BuildContext context, Json c) {
    final p = PP.of(context);
    final a = asInt(c['from']), b = asInt(c['to']);
    final down = b < a;
    return InkWell(
      onTap: () => openSkill(context, '${c['skill_id']}'),
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 12, horizontal: 4),
        child: Row(children: [
          Expanded(child: Text('${c['skill']}', style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w500))),
          Text('$a', style: TextStyle(color: p.muted, fontSize: 16)),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 6),
            child: Icon(Icons.east, size: 16, color: p.muted),
          ),
          Text('$b', style: heading(context, 18, color: down ? p.warn : p.ok)),
          const SizedBox(width: 10),
          LevelDots(level: b, size: 8),
        ]),
      ),
    );
  }
}
