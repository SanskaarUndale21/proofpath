// App-wide state: session, language, theme, tab, data version. Exposed through AppScope.
import 'dart:convert';

import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'api.dart';
import 'i18n.dart';

class AppState extends ChangeNotifier {
  AppState(this.prefs) {
    token = prefs.getString('token');
    lang = prefs.getString('lang') ?? 'en';
    themeMode = ThemeMode.values.byName(prefs.getString('theme') ?? 'system');
    final u = prefs.getString('user');
    if (u != null) user = (jsonDecode(u) as Map).cast<String, dynamic>();
    api.token = token;
  }

  final SharedPreferences prefs;
  String? token;
  Json? user;
  late String lang;
  late ThemeMode themeMode;

  /// Bumped after anything that changes levels or progress, so open screens reload.
  int dataVersion = 0;

  /// Bottom tab index and a one-shot action for the Proof tab ("issue" or "share").
  int tab = 0;
  String? proofAction;

  bool get signedIn => token != null && user != null;
  String get learnerId => user?['learner_id'] as String? ?? '';
  Json get learner => (user?['learner'] as Map?)?.cast<String, dynamic>() ?? const {};
  String get roleId => learner['target_role'] as String? ?? 'J01';
  bool get guideSeen => prefs.getBool('guide_learner') ?? false;

  String t(String key, [Map<String, Object?>? p]) => tr(lang, key, p);

  /// Refresh the user from the server. A 401 signs out; offline keeps the cached user.
  Future<void> restore() async {
    if (token == null) return;
    try {
      await _setUser(await api.me());
    } on ApiError catch (e) {
      if (e.status == 401 || e.status == 403) await signOut();
    }
  }

  Future<void> signIn(String handle, String pin) async {
    final r = await api.login(handle.trim().toLowerCase(), pin.trim());
    if ((r['user'] as Map?)?['role'] != 'learner') throw ApiError(t('recruiterWeb'), status: 403);
    token = r['token'] as String;
    api.token = token;
    await prefs.setString('token', token!);
    Json u = (r['user'] as Map).cast<String, dynamic>();
    try {
      u = await api.me();
    } catch (_) {/* keep login payload */}
    await _setUser(u);
  }

  Future<void> _setUser(Json u) async {
    user = u;
    await prefs.setString('user', jsonEncode(u));
    notifyListeners();
  }

  Future<void> signOut() async {
    token = null;
    user = null;
    api.token = null;
    tab = 0;
    await prefs.remove('token');
    await prefs.remove('user');
    notifyListeners();
  }

  Future<void> setLang(String l) async {
    lang = l;
    await prefs.setString('lang', l);
    notifyListeners();
    if (learnerId.isNotEmpty) {
      api.patchLearner(learnerId, {'lang': l}).then((_) => restore()).catchError((_) {});
    }
  }

  Future<void> setTheme(ThemeMode m) async {
    themeMode = m;
    await prefs.setString('theme', m.name);
    notifyListeners();
  }

  Future<void> markGuideSeen() => prefs.setBool('guide_learner', true);

  void goTab(int i, {String? action}) {
    tab = i;
    proofAction = action;
    notifyListeners();
  }

  String? takeProofAction() {
    final a = proofAction;
    proofAction = null;
    return a;
  }

  void dataChanged() {
    dataVersion++;
    notifyListeners();
  }
}

class AppScope extends InheritedNotifier<AppState> {
  const AppScope({super.key, required AppState state, required super.child}) : super(notifier: state);

  static AppState of(BuildContext c) => c.dependOnInheritedWidgetOfExactType<AppScope>()!.notifier!;

  /// Read without subscribing (for callbacks).
  static AppState read(BuildContext c) => c.getInheritedWidgetOfExactType<AppScope>()!.notifier!;
}

extension Ctx on BuildContext {
  AppState get app => AppScope.of(this);
  AppState get appRead => AppScope.read(this);
  String t(String key, [Map<String, Object?>? p]) => AppScope.of(this).t(key, p);
}
