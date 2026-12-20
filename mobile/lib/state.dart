// App-wide state: session, language, theme, tab, data version, unread count. Exposed through AppScope.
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
    api
      ..prefs = prefs
      ..token = token
      ..reauth = _reauth
      ..onSignedOut = () {
        signOut(expired: true);
      };
  }

  final SharedPreferences prefs;
  String? token;
  Json? user;
  late String lang;
  late ThemeMode themeMode;

  /// Set when the session ran out and could not be renewed, shown once on the login screen.
  bool sessionExpired = false;

  /// Bumped after anything that changes levels or progress, so open screens reload.
  int dataVersion = 0;

  /// Bottom tab index and a one-shot action for the Proof tab ("issue" or "share").
  int tab = 0;
  String? proofAction;

  /// Unread recruiter messages, shown on the inbox bell.
  int unread = 0;

  bool get signedIn => token != null && user != null;
  String get learnerId => user?['learner_id'] as String? ?? '';
  Json get learner => (user?['learner'] as Map?)?.cast<String, dynamic>() ?? const {};
  String get roleId => learner['target_role'] as String? ?? 'J01';
  bool get guideSeen => prefs.getBool('guide_learner') ?? false;

  String t(String key, [Map<String, Object?>? p]) => tr(lang, key, p);

  /// The demo server keeps sessions in memory, so a token can vanish between requests. The app signs in
  /// again with the saved handle and PIN (stored on this phone only) and retries once.
  Future<String?> _reauth() async {
    final h = prefs.getString('auth_h'), pin = prefs.getString('auth_p');
    if (h == null || pin == null) return null;
    try {
      final r = await api.login(h, pin);
      token = r['token'] as String?;
      if (token != null) await prefs.setString('token', token!);
      return token;
    } catch (_) {
      return null;
    }
  }

  /// Refresh the user from the server. Offline keeps the cached user.
  Future<void> restore() async {
    if (token == null) return;
    try {
      await _setUser(await api.me());
      refreshUnread();
    } on ApiError catch (_) {/* keep cached user; a dead session signs out through onSignedOut */}
  }

  Future<void> _afterAuth(Json r, String handle, String pin) async {
    if ((r['user'] as Map?)?['role'] != 'learner') throw ApiError(t('recruiterWeb'), status: 403);
    token = r['token'] as String;
    api.token = token;
    await prefs.setString('token', token!);
    await prefs.setString('auth_h', handle);
    await prefs.setString('auth_p', pin);
    Json u = (r['user'] as Map).cast<String, dynamic>();
    try {
      u = await api.me();
    } catch (_) {/* keep login payload */}
    sessionExpired = false;
    await _setUser(u);
    final l = u['learner'] as Map?;
    if (l != null && l['lang'] is String && langs.contains(l['lang']) && prefs.getString('lang') == null) {
      lang = l['lang'] as String;
    }
    refreshUnread();
  }

  Future<void> signIn(String handle, String pin) async {
    final h = handle.trim().toLowerCase(), p = pin.trim();
    await _afterAuth(await api.login(h, p), h, p);
  }

  Future<void> register({
    required String handle,
    required String pin,
    required String name,
    required String role,
    int hours = 6,
    String connectivity = 'patchy',
  }) async {
    final h = handle.trim().toLowerCase(), p = pin.trim();
    final r = await api.register({
      'role': 'learner',
      'handle': h,
      'pin': p,
      'display_name': name.trim(),
      'lang': lang,
      'target_role': role,
      'weekly_hours': hours,
      'connectivity': connectivity,
      'device': 'basic smartphone',
    });
    await _afterAuth(r, h, p);
  }

  Future<void> _setUser(Json u) async {
    user = u;
    await prefs.setString('user', jsonEncode(u));
    notifyListeners();
  }

  Future<void> refreshUnread() async {
    if (!signedIn) return;
    try {
      final r = await api.inbox();
      final n = r['unread'] is num ? (r['unread'] as num).toInt() : 0;
      if (n != unread) {
        unread = n;
        notifyListeners();
      }
    } catch (_) {/* offline */}
  }

  Future<void> signOut({bool expired = false}) async {
    if (token == null && user == null) return;
    token = null;
    user = null;
    api.token = null;
    tab = 0;
    unread = 0;
    sessionExpired = expired;
    await prefs.remove('token');
    await prefs.remove('user');
    await prefs.remove('auth_h');
    await prefs.remove('auth_p');
    await api.clearCache();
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

  Future<void> saveProfile(Json b) async {
    await api.patchLearner(learnerId, b);
    await restore();
    dataChanged();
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
    refreshUnread();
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
