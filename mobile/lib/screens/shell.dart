// Signed-in learner app: top bar and five bottom tabs (Home, Path, Prove, Proof, Me), like the web Shell.
import 'package:material_ui/material_ui.dart';

import '../state.dart';
import '../widgets/guide.dart';
import '../widgets/stamp.dart';
import 'home.dart';
import 'me.dart';
import 'path.dart';
import 'proof.dart';
import 'prove.dart';

class Shell extends StatefulWidget {
  const Shell({super.key});

  @override
  State<Shell> createState() => _ShellState();
}

class _ShellState extends State<Shell> {
  final _visited = <int>{0};

  static const _pages = [HomeScreen(), PathScreen(), ProveScreen(), ProofScreen(), MeScreen()];

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted && !context.appRead.guideSeen) showGuide(context);
    });
  }

  @override
  Widget build(BuildContext context) {
    final app = context.app;
    _visited.add(app.tab);
    final tabs = [
      (Icons.home_outlined, Icons.home, 'tHome'),
      (Icons.route_outlined, Icons.route, 'tPath'),
      (Icons.bolt_outlined, Icons.bolt, 'tProve'),
      (Icons.verified_user_outlined, Icons.verified_user, 'tProof'),
      (Icons.person_outline, Icons.person, 'tMe'),
    ];
    return PopScope(
      canPop: app.tab == 0,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) app.goTab(0);
      },
      child: Scaffold(
        appBar: AppBar(
          titleSpacing: 16,
          title: const Wordmark(size: 19),
          actions: [
            IconButton(
              tooltip: app.t('howItWorks'),
              icon: const Icon(Icons.help_outline),
              onPressed: () => showGuide(context),
            ),
            const SizedBox(width: 4),
          ],
        ),
        body: IndexedStack(
          index: app.tab,
          children: [
            for (var i = 0; i < _pages.length; i++) _visited.contains(i) ? _pages[i] : const SizedBox.shrink(),
          ],
        ),
        bottomNavigationBar: DecoratedBox(
          decoration: BoxDecoration(border: Border(top: BorderSide(color: Theme.of(context).dividerColor))),
          child: NavigationBar(
            selectedIndex: app.tab,
            onDestinationSelected: app.goTab,
            destinations: [
              for (final (off, on, key) in tabs)
                NavigationDestination(icon: Icon(off), selectedIcon: Icon(on), label: app.t(key)),
            ],
          ),
        ),
      ),
    );
  }
}
