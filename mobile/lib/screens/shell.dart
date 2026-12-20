// Signed-in learner app: top bar (inbox, help) and six bottom tabs like the web Shell:
// Home, Path, Prove, Jobs, Proof, Me. An offline strip shows when screens fall back to saved data.
import 'package:material_ui/material_ui.dart';

import '../api.dart';
import '../nav.dart';
import '../state.dart';
import '../theme.dart';
import '../widgets/guide.dart';
import '../widgets/stamp.dart';
import 'home.dart';
import 'jobs.dart';
import 'me.dart';
import 'path.dart';
import 'proof.dart';
import 'prove.dart';

class Shell extends StatefulWidget {
  const Shell({super.key});

  @override
  State<Shell> createState() => _ShellState();
}

class _ShellState extends State<Shell> with WidgetsBindingObserver {
  final _visited = <int>{0};

  static const _pages = [HomeScreen(), PathScreen(), ProveScreen(), JobsScreen(), ProofScreen(), MeScreen()];

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted && !context.appRead.guideSeen) showGuide(context);
    });
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState s) {
    if (s == AppLifecycleState.resumed && mounted) context.appRead.refreshUnread();
  }

  @override
  Widget build(BuildContext context) {
    final app = context.app;
    final p = PP.of(context);
    _visited.add(app.tab);
    final tabs = [
      (Icons.home_outlined, Icons.home, 'tHome'),
      (Icons.route_outlined, Icons.route, 'tPath'),
      (Icons.bolt_outlined, Icons.bolt, 'tProve'),
      (Icons.work_outline, Icons.work, 'tJobs'),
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
            _Bell(n: app.unread),
            IconButton(
              tooltip: app.t('howItWorks'),
              icon: const Icon(Icons.help_outline),
              onPressed: () => showGuide(context),
            ),
            const SizedBox(width: 4),
          ],
        ),
        body: Column(children: [
          ValueListenableBuilder<bool>(
            valueListenable: api.offline,
            builder: (context, off, _) => off
                ? Container(
                    width: double.infinity,
                    color: p.text,
                    padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
                    child: Row(children: [
                      Icon(Icons.cloud_off, size: 16, color: p.bg),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(app.t('offlineSaved'),
                            style: TextStyle(color: p.bg, fontSize: 12.5, fontWeight: FontWeight.w700)),
                      ),
                    ]),
                  )
                : const SizedBox.shrink(),
          ),
          Expanded(
            child: IndexedStack(
              index: app.tab,
              children: [
                for (var i = 0; i < _pages.length; i++) _visited.contains(i) ? _pages[i] : const SizedBox.shrink(),
              ],
            ),
          ),
        ]),
        bottomNavigationBar: DecoratedBox(
          decoration: BoxDecoration(border: Border(top: BorderSide(color: p.text, width: 2))),
          child: NavigationBar(
            selectedIndex: app.tab,
            onDestinationSelected: app.goTab,
            labelBehavior: NavigationDestinationLabelBehavior.alwaysShow,
            destinations: [
              for (final (off, on, key) in tabs)
                NavigationDestination(icon: Icon(off), selectedIcon: Icon(on), label: app.t(key), tooltip: app.t(key)),
            ],
          ),
        ),
      ),
    );
  }
}

class _Bell extends StatelessWidget {
  const _Bell({required this.n});
  final int n;

  @override
  Widget build(BuildContext context) {
    final p = PP.of(context);
    return IconButton(
      tooltip: context.t('inbox'),
      onPressed: () => openInbox(context),
      icon: Badge(
        isLabelVisible: n > 0,
        backgroundColor: p.bad,
        textColor: Colors.white,
        label: Text(n > 99 ? '99+' : '$n'),
        child: const Icon(Icons.notifications_none),
      ),
    );
  }
}
