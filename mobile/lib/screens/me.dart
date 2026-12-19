// Me: language, theme, how it works, log out.
import 'package:material_ui/material_ui.dart';

import '../i18n.dart';
import '../state.dart';
import '../theme.dart';
import '../widgets/common.dart';
import '../widgets/guide.dart';

class MeScreen extends StatelessWidget {
  const MeScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final app = context.app;
    final p = PP.of(context);
    final L = app.learner;
    return ListView(padding: const EdgeInsets.fromLTRB(16, 4, 16, 32), children: [
      Muted('@${app.user?['handle'] ?? ''}'),
      const SizedBox(height: 2),
      Text('${L['display_name'] ?? ''}', style: heading(context, 28)),
      const SizedBox(height: 16),
      PCard(
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Text(context.t('language'), style: const TextStyle(fontWeight: FontWeight.w600)),
          const SizedBox(height: 8),
          SegmentedButton<String>(
            showSelectedIcon: false,
            segments: [for (final l in langs) ButtonSegment(value: l, label: Text(langNames[l]!))],
            selected: {app.lang},
            onSelectionChanged: (s) => app.setLang(s.first),
          ),
          const SizedBox(height: 18),
          Text(context.t('theme'), style: const TextStyle(fontWeight: FontWeight.w600)),
          const SizedBox(height: 8),
          SegmentedButton<ThemeMode>(
            showSelectedIcon: false,
            segments: [
              ButtonSegment(
                  value: ThemeMode.light, icon: const Icon(Icons.light_mode_outlined, size: 18), label: Text(context.t('light'))),
              ButtonSegment(
                  value: ThemeMode.dark, icon: const Icon(Icons.dark_mode_outlined, size: 18), label: Text(context.t('dark'))),
              ButtonSegment(
                  value: ThemeMode.system,
                  icon: const Icon(Icons.brightness_auto_outlined, size: 18),
                  label: Text(context.t('system'))),
            ],
            selected: {app.themeMode},
            onSelectionChanged: (s) => app.setTheme(s.first),
          ),
        ]),
      ),
      const SizedBox(height: 12),
      PCard(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 2),
        child: Column(children: [
          LinkRow(
            leading: Icon(Icons.help_outline, color: p.primary),
            title: context.t('howItWorks'),
            trailing: const Chevron(),
            onTap: () => showGuide(context),
          ),
          const Divider(),
          LinkRow(
            leading: Icon(Icons.logout, color: p.bad),
            title: context.t('logout'),
            onTap: () => app.signOut(),
          ),
        ]),
      ),
      const SizedBox(height: 12),
      Muted(context.t('privacy'), size: 12),
    ]);
  }
}
