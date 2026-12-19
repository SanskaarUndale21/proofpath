// ProofPath learner app. Prove skills, see why, learn the gaps, share signed proof.
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'screens/login.dart';
import 'screens/shell.dart';
import 'state.dart';
import 'theme.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  final state = AppState(await SharedPreferences.getInstance());
  state.restore(); // refresh the cached user in the background
  runApp(ProofPathApp(state: state));
}

class ProofPathApp extends StatelessWidget {
  const ProofPathApp({super.key, required this.state});
  final AppState state;

  @override
  Widget build(BuildContext context) => AppScope(
        state: state,
        child: Builder(builder: (context) {
          final app = context.app;
          return MaterialApp(
            title: 'ProofPath',
            debugShowCheckedModeBanner: false,
            theme: buildTheme(Brightness.light),
            darkTheme: buildTheme(Brightness.dark),
            themeMode: app.themeMode,
            home: app.signedIn ? const Shell(key: ValueKey('shell')) : const LoginScreen(),
          );
        }),
      );
}
