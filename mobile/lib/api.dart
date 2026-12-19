// Calls to the ProofPath backend. Same routes and shapes as the web client (frontend/src/lib/api.js).
import 'dart:async';
import 'dart:convert';
import 'dart:io' show SocketException;

import 'package:http/http.dart' as http;

/// Backend root. Override: flutter run --dart-define=API_BASE=http://10.0.2.2:8000
const apiBase = String.fromEnvironment('API_BASE', defaultValue: 'https://proofpath-api-livid.vercel.app');

/// Web app root, used for the verify link inside the credential QR.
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
  final _client = http.Client();
  static const _timeout = Duration(seconds: 30);

  Future<dynamic> _req(String method, String path, [Object? body]) async {
    final uri = Uri.parse('$apiBase/api$path');
    final headers = <String, String>{'Accept': 'application/json'};
    if (body != null) headers['Content-Type'] = 'application/json';
    if (token != null) headers['Authorization'] = 'Bearer $token';
    http.Response res;
    try {
      final r = http.Request(method, uri)..headers.addAll(headers);
      if (body != null) r.body = jsonEncode(body);
      res = await http.Response.fromStream(await _client.send(r).timeout(_timeout)).timeout(_timeout);
    } on TimeoutException {
      throw ApiError('The server took too long. Check your connection and try again.');
    } on SocketException {
      throw ApiError('No connection. Check your internet and try again.');
    } on http.ClientException {
      throw ApiError('Could not reach ProofPath. Try again.');
    }
    final text = utf8.decode(res.bodyBytes);
    if (res.statusCode < 200 || res.statusCode >= 300) {
      var msg = res.reasonPhrase ?? 'Request failed';
      try {
        final d = jsonDecode(text);
        if (d is Map && d['detail'] != null) msg = d['detail'] is String ? d['detail'] as String : jsonEncode(d['detail']);
      } catch (_) {/* not json */}
      throw ApiError(msg, status: res.statusCode);
    }
    if (text.isEmpty) return null;
    return jsonDecode(text);
  }

  Future<Json> _j(String m, String p, [Object? b]) async => (await _req(m, p, b) as Map).cast<String, dynamic>();
  Future<List<Json>> _l(String m, String p, [Object? b]) async =>
      (await _req(m, p, b) as List).map((e) => (e as Map).cast<String, dynamic>()).toList();

  // auth
  Future<Json> login(String handle, String pin) => _j('POST', '/auth/login', {'handle': handle, 'pin': pin});
  Future<Json> me() => _j('GET', '/auth/me');
  Future<Json> patchLearner(String lid, Json b) => _j('PATCH', '/learners/$lid', b);
  Future<Json> meta() => _j('GET', '/meta');

  // journey
  Future<Json> home(String lid) => _j('GET', '/learners/$lid/home');
  Future<Json> skill(String lid, String sid) => _j('GET', '/learners/$lid/skills/$sid');
  Future<Json> roadmap(String lid) => _j('GET', '/learners/$lid/roadmap');
  Future<Json> profile(String lid) => _j('GET', '/learners/$lid/profile');
  Future<Json> progress(String lid, {required String kind, String? ref, String? skillId, int minutes = 0}) =>
      _j('POST', '/learners/$lid/progress', {'kind': kind, 'ref': ref, 'skill_id': skillId, 'minutes': minutes});

  // assessment
  Future<Json> start({required String learnerId, required String roleId, required String lang, List<String>? skills}) =>
      _j('POST', '/assess/start', {
        'learner_id': learnerId,
        'role_id': roleId,
        'lang': lang,
        'skills': ?skills,
      });
  Future<Json> answer(String sid, Json b) => _j('POST', '/assess/$sid/answer', b);
  Future<List<Json>> tasks(String sid) => _l('GET', '/assess/$sid/tasks');
  Future<Json> task(String sid, Json b) => _j('POST', '/assess/$sid/task', b);
  Future<Json> finish(String sid) => _j('POST', '/assess/$sid/finish');

  // credentials
  Future<List<Json>> credentials(String lid) => _l('GET', '/learners/$lid/credentials');
  Future<Json> credential(String cid) => _j('GET', '/credentials/${Uri.encodeComponent(cid)}');
  Future<Json> issue(String lid) => _j('POST', '/learners/$lid/credential');
  Future<Json> verify(Json credential) => _j('POST', '/verify', {'credential': credential});
}

final api = Api.i;
