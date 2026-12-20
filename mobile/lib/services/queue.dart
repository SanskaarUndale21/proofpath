// Offline answer queue for the interactive challenge. When a submit fails on the network, the answer is kept
// on the phone (shared_preferences) and sent, in order, as soon as the next request gets through.
import 'dart:convert';

import 'package:shared_preferences/shared_preferences.dart';

import '../api.dart';

class AnswerQueue {
  AnswerQueue(this.prefs, this.sid);
  final SharedPreferences prefs;
  final String sid;

  String get _key => 'iq_$sid';

  List<Json> read() {
    try {
      final s = prefs.getString(_key);
      if (s == null) return [];
      return (jsonDecode(s) as List).map((e) => (e as Map).cast<String, dynamic>()).toList();
    } catch (_) {
      return [];
    }
  }

  Future<void> _write(List<Json> q) => q.isEmpty ? prefs.remove(_key) : prefs.setString(_key, jsonEncode(q));

  int get length => read().length;

  Future<void> add(Json body) => _write([...read(), {...body, 'offline': true}]);

  /// Sends queued answers in order. Returns true when the queue is empty. [onResult] gets each server reply.
  /// A refusal from the server (for example a duplicate after a retry) drops that answer so the queue never stalls.
  Future<bool> flush(Future<Json> Function(Json body) send, void Function(Json r) onResult) async {
    var q = read();
    while (q.isNotEmpty) {
      try {
        onResult(await send(q.first));
      } on ApiError catch (e) {
        if (e.offline) return false;
      }
      q = q.sublist(1);
      await _write(q);
    }
    return true;
  }
}
