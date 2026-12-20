// Me: profile (target job, language, weekly hours, connection), what employers may do (consents),
// identity check status, leaderboard visibility, theme, help and log out.
import 'package:material_ui/material_ui.dart';

import '../api.dart';
import '../i18n.dart';
import '../nav.dart';
import '../state.dart';
import '../theme.dart';
import '../widgets/common.dart';
import '../widgets/guide.dart';
import 'challenge.dart' show cachedMeta;

class MeScreen extends StatefulWidget {
  const MeScreen({super.key});

  @override
  State<MeScreen> createState() => _MeScreenState();
}

class _MeScreenState extends State<MeScreen> {
  List<Json> roles = const [];
  Json? consents, identity, rank;
  bool saving = false;

  @override
  void initState() {
    super.initState();
    cachedMeta().then((m) {
      if (mounted) setState(() => roles = asList(m['roles']));
    }).catchError((_) {});
    _load();
  }

  Future<void> _load() async {
    final r = await Future.wait<Json?>([
      api.consents().then<Json?>((v) => v).catchError((_) => null),
      api.identity().then<Json?>((v) => v).catchError((_) => null),
      api.leaderboard().then<Json?>((v) => v).catchError((_) => null),
    ]);
    if (mounted) {
      setState(() {
        consents = r[0];
        identity = r[1];
        rank = r[2];
      });
    }
  }

  Future<void> _save(Json b) async {
    final app = context.appRead;
    setState(() => saving = true);
    try {
      await app.saveProfile(b);
      if (mounted) toast(context, app.t('saved'));
    } on ApiError catch (e) {
      if (mounted) toast(context, e.message);
    } finally {
      if (mounted) setState(() => saving = false);
    }
  }

  Future<void> _consent(String purpose, bool on) async {
    final app = context.appRead;
    try {
      final r = await api.setConsent(purpose, on);
      if (mounted) setState(() => consents = r['items'] != null ? r : consents);
      await _load();
    } on ApiError catch (e) {
      if (mounted) toast(context, e.message);
    }
    if (mounted) toast(context, app.t('saved'));
  }

  Future<void> _hide(bool hidden) async {
    final app = context.appRead;
    try {
      await api.rankVisibility(app.learnerId, hidden);
      await _load();
      if (mounted) toast(context, app.t(hidden ? 'rankHiddenT' : 'rankShownT'));
    } on ApiError catch (e) {
      if (mounted) toast(context, e.message);
    }
  }

  @override
  Widget build(BuildContext context) {
    final app = context.app;
    final p = PP.of(context);
    final L = app.learner;
    final hours = asInt(L['weekly_hours']) == 0 ? 6 : asInt(L['weekly_hours']);
    final conn = '${L['connectivity'] ?? 'patchy'}';
    final you = asMap(rank?['you']);
    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(padding: const EdgeInsets.fromLTRB(16, 4, 16, 32), children: [
        Muted('@${app.user?['handle'] ?? ''}'),
        const SizedBox(height: 2),
        Text('${L['display_name'] ?? ''}', style: heading(context, 28)),
        const SizedBox(height: 14),

        SectionHead(context.t('profile')),
        PCard(
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            DropdownButtonFormField<String>(
              initialValue: roles.any((r) => r['role_id'] == app.roleId) ? app.roleId : null,
              isExpanded: true,
              decoration: InputDecoration(labelText: context.t('targetJob'), prefixIcon: const Icon(Icons.work_outline)),
              items: [for (final r in roles) DropdownMenuItem(value: '${r['role_id']}', child: Text('${r['title']}', overflow: TextOverflow.ellipsis))],
              onChanged: saving ? null : (v) => v == null || v == app.roleId ? null : _save({'target_role': v}),
            ),
            const SizedBox(height: 14),
            Text(context.t('language'), style: const TextStyle(fontWeight: FontWeight.w800)),
            const SizedBox(height: 8),
            SegmentedButton<String>(
              showSelectedIcon: false,
              segments: [for (final l in langs) ButtonSegment(value: l, label: Text(langNames[l]!))],
              selected: {app.lang},
              onSelectionChanged: (s) => app.setLang(s.first),
            ),
            const SizedBox(height: 14),
            Text(context.t('hoursWeek', {'n': hours}), style: const TextStyle(fontWeight: FontWeight.w800)),
            _HoursSlider(value: hours, onDone: (v) => _save({'weekly_hours': v})),
            Text(context.t('connection'), style: const TextStyle(fontWeight: FontWeight.w800)),
            const SizedBox(height: 8),
            SegmentedButton<String>(
              showSelectedIcon: false,
              segments: [
                ButtonSegment(value: 'stable', label: Text(context.t('connStable'))),
                ButtonSegment(value: 'patchy', label: Text(context.t('connPatchy'))),
                ButtonSegment(value: 'daily data limit', label: Text(context.t('connLimit'))),
              ],
              selected: {conn},
              onSelectionChanged: saving ? null : (s) => _save({'connectivity': s.first}),
            ),
          ]),
        ),

        SectionHead(context.t('employersMay')),
        PCard(
          padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 4),
          child: consents == null
              ? const Padding(padding: EdgeInsets.all(12), child: Skel(h: 60))
              : Column(children: [
                  for (final c in asList(consents!['items']))
                    SwitchListTile(
                      value: c['granted'] == true,
                      onChanged: (v) => _consent('${c['purpose']}', v),
                      title: Text(context.t('cs_${c['purpose']}', {'inst': consents!['institution'] ?? ''}),
                          style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 14.5)),
                      subtitle: Text(context.t('csd_${c['purpose']}'), style: const TextStyle(fontSize: 12.5)),
                    ),
                ]),
        ),

        SectionHead(context.t('identityT')),
        PCard(
          child: identity == null
              ? const Skel(h: 40)
              : Row(children: [
                  IconWell(identity!['identity_checked'] == true ? Icons.verified_user : Icons.no_accounts_outlined,
                      on: identity!['identity_checked'] == true),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(
                          identity!['identity_checked'] == true
                              ? context.t('idOn', {'date': ymd(identity!['enrolled_at'])})
                              : context.t('idOff'),
                          style: const TextStyle(fontWeight: FontWeight.w900)),
                      const SizedBox(height: 2),
                      Muted(
                          identity!['identity_checked'] == true
                              ? context.t('idCounts', {'n': identity!['checks'], 'f': identity!['flags']})
                              : context.t('idOffB'),
                          size: 12.5),
                    ]),
                  ),
                ]),
        ),

        SectionHead(context.t('leaderboard'), action: context.t('open'), onAction: () => openRank(context)),
        PCard(
          padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 4),
          child: rank == null
              ? const Padding(padding: EdgeInsets.all(12), child: Skel(h: 40))
              : SwitchListTile(
                  value: you['hidden'] != true,
                  onChanged: (v) => _hide(!v),
                  title: Text(context.t('showOnBoard'), style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 14.5)),
                  subtitle: Text(
                    you['rank'] != null ? context.t('rankLine', {'r': you['rank'], 'n': rank!['total']}) : context.t('rankNone'),
                    style: const TextStyle(fontSize: 12.5),
                  ),
                ),
        ),

        SectionHead(context.t('theme')),
        SegmentedButton<ThemeMode>(
          showSelectedIcon: false,
          segments: [
            ButtonSegment(value: ThemeMode.light, icon: const Icon(Icons.light_mode_outlined, size: 18), label: Text(context.t('light'))),
            ButtonSegment(value: ThemeMode.dark, icon: const Icon(Icons.dark_mode_outlined, size: 18), label: Text(context.t('dark'))),
            ButtonSegment(value: ThemeMode.system, icon: const Icon(Icons.brightness_auto_outlined, size: 18), label: Text(context.t('system'))),
          ],
          selected: {app.themeMode},
          onSelectionChanged: (s) => app.setTheme(s.first),
        ),
        const SizedBox(height: 14),
        PCard(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 2),
          child: Column(children: [
            LinkRow(leading: const Icon(Icons.work_history_outlined), title: context.t('myApps'), trailing: const Chevron(), onTap: () => openApplications(context)),
            LinkRow(leading: const Icon(Icons.mail_outline), title: context.t('inbox'), trailing: const Chevron(), onTap: () => openInbox(context)),
            LinkRow(leading: const Icon(Icons.insights_outlined), title: context.t('coachBtn'), trailing: const Chevron(), onTap: () => openFeedback(context)),
            LinkRow(leading: const Icon(Icons.help_outline), title: context.t('howItWorks'), trailing: const Chevron(), onTap: () => showGuide(context)),
            LinkRow(
              leading: const Icon(Icons.open_in_browser),
              title: context.t('openWeb'),
              trailing: const Chevron(),
              onTap: () => openUrl(context, '$webBase/l'),
            ),
            const Divider(),
            LinkRow(leading: Icon(Icons.logout, color: p.bad), title: context.t('logout'), onTap: () => app.signOut()),
          ]),
        ),
        const SizedBox(height: 12),
        Muted(context.t('privacy'), size: 12),
      ]),
    );
  }
}

class _HoursSlider extends StatefulWidget {
  const _HoursSlider({required this.value, required this.onDone});
  final int value;
  final void Function(int) onDone;

  @override
  State<_HoursSlider> createState() => _HoursSliderState();
}

class _HoursSliderState extends State<_HoursSlider> {
  late double v = widget.value.toDouble();

  @override
  Widget build(BuildContext context) => Slider(
        min: 1,
        max: 30,
        divisions: 29,
        value: v.clamp(1, 30),
        label: '${v.round()}',
        onChanged: (x) => setState(() => v = x),
        onChangeEnd: (x) => widget.onDone(x.round()),
      );
}
