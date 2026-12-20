// Calls to the ProofPath backend. Same routes and shapes as the web client (frontend/src/lib/api*.js).
// Built for patchy networks: timeouts, a retry on GET, last good GET kept on the phone and served when offline,
// and a silent re-login when the server forgets a session.
import 'dart:async';
import 'dart:convert';
import 'dart:io' show SocketException, HandshakeException;

import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';

/// Backend root. Override: flutter run --dart-define=API_BASE=http://10.0.2.2:8000
const apiBase = String.fromEnvironment('API_BASE', defaultValue: 'https://proofpath-api-livid.vercel.app');

/// Web app root, used for verify links and the interviewer photos.
const webBase = String.fromEnvironment('WEB_BASE', defaultValue: 'https://proofpath-chi.vercel.app');

typedef Json = Map<String, dynamic>;

class ApiError implements Exception {
  ApiError(this.message, {this.status});
  final String message;
  final int? status;
  bool get offline => status == null;
  @override
  String toString() => message;
}

class Api {
  Api._();
  static final Api i = Api._();

  String? token;
  SharedPreferences? prefs;

  /// Called on a 401. Returns a fresh token (silent re-login) or null to give up.
  Future<String?> Function()? reauth;

  /// Called when the session cannot be recovered.
  VoidCallback? onSignedOut;

  /// True while screens show saved data because the network failed.
  final offline = ValueNotifier<bool>(false);

  final _client = http.Client();
  static const _timeout = Duration(seconds: 25);
  static const _cachePrefix = 'c:';

  Future<http.Response> _send(String method, String path, Object? body, {Duration? timeout}) async {
    final uri = Uri.parse('$apiBase/api$path');
    final headers = <String, String>{'Accept': 'application/json'};
    if (body != null) headers['Content-Type'] = 'application/json';
    if (token != null) headers['Authorization'] = 'Bearer $token';
    final t = timeout ?? _timeout;
    try {
      final r = http.Request(method, uri)..headers.addAll(headers);
      if (body != null) r.body = jsonEncode(body);
      return await http.Response.fromStream(await _client.send(r).timeout(t)).timeout(t);
    } on TimeoutException {
      throw ApiError('The server took too long. Check your connection and try again.');
    } on SocketException {
      throw ApiError('No connection. Check your internet and try again.');
    } on HandshakeException {
      throw ApiError('Secure connection failed. Try again.');
    } on http.ClientException {
      throw ApiError('Could not reach ProofPath. Try again.');
    }
  }

  ApiError _err(http.Response res) {
    var msg = res.reasonPhrase ?? 'Request failed';
    try {
      final d = jsonDecode(utf8.decode(res.bodyBytes));
      if (d is Map && d['detail'] != null) {
        final x = d['detail'];
        msg = x is String ? x : (x is Map && x['detail'] is String ? x['detail'] as String : jsonEncode(x));
      }
    } catch (_) {/* not json */}
    return ApiError(msg.replaceAll("'", ''), status: res.statusCode);
  }

  /// One request with: GET retried once on a network error, 401 answered by one silent re-login.
  Future<http.Response> _raw(String method, String path, [Object? body, Duration? timeout]) async {
    http.Response res;
    try {
      res = await _send(method, path, body, timeout: timeout);
    } on ApiError catch (e) {
      if (!e.offline || method != 'GET') rethrow;
      await Future<void>.delayed(const Duration(milliseconds: 900));
      res = await _send(method, path, body, timeout: timeout);
    }
    if (res.statusCode == 401 && token != null && reauth != null) {
      final fresh = await reauth!();
      if (fresh != null) {
        token = fresh;
        res = await _send(method, path, body, timeout: timeout);
      }
      if (res.statusCode == 401) onSignedOut?.call();
    }
    return res;
  }

  Future<dynamic> req(String method, String path, [Object? body, Duration? timeout]) async {
    final cacheable = method == 'GET';
    http.Response res;
    try {
      res = await _raw(method, path, body, timeout);
    } on ApiError catch (e) {
      if (cacheable && e.offline) {
        final hit = prefs?.getString(_cachePrefix + path);
        if (hit != null) {
          offline.value = true;
          return jsonDecode(hit);
        }
      }
      rethrow;
    }
    if (res.statusCode < 200 || res.statusCode >= 300) throw _err(res);
    offline.value = false;
    final text = utf8.decode(res.bodyBytes);
    if (text.isEmpty) return null;
    if (cacheable && text.length < 400000) prefs?.setString(_cachePrefix + path, text);
    return jsonDecode(text);
  }

  Future<Json> _j(String m, String p, [Object? b, Duration? t]) async {
    final r = await req(m, p, b, t);
    return r is Map ? r.cast<String, dynamic>() : <String, dynamic>{};
  }

  Future<List<Json>> _l(String m, String p, [Object? b]) async {
    final r = await req(m, p, b);
    return r is List ? r.map((e) => (e as Map).cast<String, dynamic>()).toList() : <Json>[];
  }

  /// Drop every saved response (on sign out, so the next person never sees them).
  Future<void> clearCache() async {
    final p = prefs;
    if (p == null) return;
    for (final k in p.getKeys().where((k) => k.startsWith(_cachePrefix)).toList()) {
      await p.remove(k);
    }
  }

  static String _q(Map<String, Object?> m) {
    final e = m.entries.where((x) => x.value != null && '${x.value}'.isNotEmpty);
    return e.isEmpty ? '' : '?${e.map((x) => '${x.key}=${Uri.encodeQueryComponent('${x.value}')}').join('&')}';
  }

  // ---------- auth ----------
  Future<Json> login(String handle, String pin) => _j('POST', '/auth/login', {'handle': handle, 'pin': pin});
  Future<Json> register(Json b) => _j('POST', '/auth/register', b);
  Future<Json> me() => _j('GET', '/auth/me');
  Future<Json> patchLearner(String lid, Json b) => _j('PATCH', '/learners/$lid', b);
  Future<Json> meta() => _j('GET', '/meta');

  // ---------- journey ----------
  Future<Json> home(String lid) => _j('GET', '/learners/$lid/home');
  Future<Json> hub(String lid) => _j('GET', '/learners/$lid/hub');
  Future<Json> road(String lid) => _j('GET', '/learners/$lid/road');
  Future<Json> skill(String lid, String sid) => _j('GET', '/learners/$lid/skills/$sid');
  Future<Json> roadmap(String lid) => _j('GET', '/learners/$lid/roadmap');
  Future<Json> profile(String lid) => _j('GET', '/learners/$lid/profile');
  Future<Json> progress(String lid, {required String kind, String? ref, String? skillId, int minutes = 0}) =>
      _j('POST', '/learners/$lid/progress', {'kind': kind, 'ref': ref, 'skill_id': skillId, 'minutes': minutes});
  Future<Json> feedback(String lid) => _j('GET', '/learners/$lid/feedback');
  Future<Json> coach(String lid, String lang, {bool refresh = false}) =>
      _j('GET', '/learners/$lid/coach${_q({'lang': lang, 'refresh': refresh ? 1 : null})}', null, const Duration(seconds: 45));

  // ---------- tracks, notes, videos, sandbox, XP ----------
  Future<List<Json>> tracks(String lid) => _l('GET', '/learners/$lid/tracks');
  Future<Json> track(String lid, String tid, {String? role}) => _j('GET', '/learners/$lid/tracks/$tid${_q({'role': role})}');
  Future<Json> joinTrack(String lid, String tid, {String? role}) =>
      _j('POST', '/learners/$lid/tracks/$tid/join', {'role_id': role, 'active': true});
  Future<Json> xp(String lid) => _j('GET', '/learners/$lid/xp');
  Future<Json> notes(String sid) => _j('GET', '/skills/$sid/notes');
  Future<Json> videos(String sid, String lang) => _j('GET', '/skills/$sid/videos?lang=$lang');
  Future<Json> sandbox(String tid) => _j('GET', '/tracks/$tid/sandbox');

  // ---------- adaptive engine (quiz, sandbox simulations, case questions) ----------
  Future<Json> start({
    required String learnerId,
    required String roleId,
    required String lang,
    List<String>? skills,
    bool sim = false,
    String? task,
  }) =>
      _j('POST', '/assess/start', {
        'learner_id': learnerId,
        'role_id': roleId,
        'lang': lang,
        'task': ?task,
        if (task == null && skills != null) 'skills': skills,
        if (task == null && skills != null && sim) 'sim': true,
      });
  Future<Json> answer(String sid, Json b) => _j('POST', '/assess/$sid/answer', b);
  Future<List<Json>> tasks(String sid) => _l('GET', '/assess/$sid/tasks');
  Future<Json> task(String sid, Json b) => _j('POST', '/assess/$sid/task', b);
  Future<Json> finish(String sid) => _j('POST', '/assess/$sid/finish', null, const Duration(seconds: 45));

  // ---------- interactive challenge (order, flow, predict, fix, explain, build) ----------
  Future<Json> iStart({required String learnerId, required String roleId, required String lang, List<String>? skills}) =>
      _j('POST', '/assess/i/start', {'learner_id': learnerId, 'role_id': roleId, 'lang': lang, 'skills': ?skills});
  Future<void> iRun(String sid, String taskId) => req('POST', '/assess/i/$sid/run', {'task_id': taskId});
  Future<Json> iSubmit(String sid, Json b) => _j('POST', '/assess/i/$sid/submit', b, const Duration(seconds: 40));

  // ---------- AI interview, voice ----------
  Future<Json> ivStart(Json b) => _j('POST', '/interview/start', b, const Duration(seconds: 60));
  Future<Json> ivAnswer(String iid, Json b) => _j('POST', '/interview/$iid/answer', b, const Duration(seconds: 60));
  Future<Json> ivFinish(String iid) => _j('POST', '/interview/$iid/finish', null, const Duration(seconds: 60));
  Future<Json> ivReport(String iid, String lang) => _j('GET', '/reports/interview/$iid?lang=$lang', null, const Duration(seconds: 45));

  /// Interviewer voice as audio bytes (mp3 or wav). Null when the server has no cloud voice (204) or fails.
  Future<Uint8List?> tts(String text, String lang, String persona) async {
    try {
      final res = await _send('POST', '/tts', {'text': text.length > 1500 ? text.substring(0, 1500) : text, 'lang': lang, 'persona': persona},
          timeout: const Duration(seconds: 30));
      if (res.statusCode != 200 || res.bodyBytes.length < 200) return null;
      return res.bodyBytes;
    } catch (_) {
      return null;
    }
  }

  /// Speech to text for a recorded answer. Throws ApiError (503 when the speech service is off).
  Future<String> stt(Uint8List audio, String mime, String lang) async {
    final r = await _j('POST', '/stt', {'audio_b64': base64Encode(audio), 'mime': mime, 'lang': lang}, const Duration(seconds: 60));
    return '${r['text'] ?? ''}'.trim();
  }

  // ---------- credentials ----------
  Future<List<Json>> credentials(String lid) => _l('GET', '/learners/$lid/credentials');
  Future<Json> credential(String cid) => _j('GET', '/credentials/${Uri.encodeComponent(cid)}');
  Future<Json> issue(String lid) => _j('POST', '/learners/$lid/credential', null, const Duration(seconds: 45));
  Future<Json> verify(Json credential) => _j('POST', '/verify', {'credential': credential});
  Future<String> credCode(String cid) async => '${(await _j('GET', '/credentials/${Uri.encodeComponent(cid)}/code'))['code'] ?? ''}';
  Future<Json> byCode(String code) => _j('GET', '/verify/code/$code');

  // ---------- jobs and the learner side of hiring ----------
  Future<List<Json>> jobs() => _l('GET', '/jobs');
  Future<Json> apply(String jid, {String note = ''}) => _j('POST', '/jobs/$jid/apply', {'note': note}, const Duration(seconds: 60));
  Future<Json> resume(String lid, String text) => _j('POST', '/learners/$lid/resume', {'text': text}, const Duration(seconds: 60));
  Future<Json> claims(String lid) => _j('GET', '/learners/$lid/claims');
  Future<Json> myApps() => _j('GET', '/hire/my/applications');
  Future<Json> myApp(String id) => _j('GET', '/hire/my/applications/$id');
  Future<Json> withdraw(String id, String note) => _j('POST', '/hire/my/applications/$id/withdraw', {'note': note});
  Future<Json> reapply(String id, String note) => _j('POST', '/hire/my/applications/$id/reapply', {'note': note});
  Future<Json> book(String sid, int slotId) => _j('POST', '/hire/my/schedules/$sid/book', {'slot_id': slotId});
  Future<Json> reschedule(String sid, String note) => _j('POST', '/hire/my/schedules/$sid/reschedule', {'note': note});
  Future<Json> answerOffer(String oid, bool accept, String reason) =>
      _j('POST', '/hire/my/offers/$oid/answer', {'accept': accept, 'reason': reason});
  Future<Json> inbox() => _j('GET', '/hire/my/inbox');
  Future<void> readAll(String? appId) => req('POST', '/hire/my/messages/read', {'app_id': appId});
  Future<Json> reply(String id, String body) => _j('POST', '/hire/my/applications/$id/reply', {'body': body});
  Future<Json> consents() => _j('GET', '/hire/my/consents');
  Future<Json> setConsent(String purpose, bool granted) =>
      _j('POST', '/hire/my/consents', {'purpose': purpose, 'granted': granted});
  Future<Json> answerInvite(String iid, bool accept) => _j('POST', '/hire/my/invites/$iid/answer', {'accept': accept});

  // ---------- me ----------
  Future<Json> leaderboard() => _j('GET', '/leaderboard');
  Future<Json> rankVisibility(String lid, bool hidden) => _j('POST', '/learners/$lid/rank-visibility', {'hidden': hidden});
  Future<Json> identity() => _j('GET', '/identity/me');
}

final api = Api.i;
