// Voice in and out. Records a spoken answer as 16 kHz mono WAV (small, and the speech service reads it
// directly), and plays the interviewer's voice from /api/tts. Both degrade to text when unavailable.
import 'dart:async';
import 'dart:io';
import 'dart:typed_data';

import 'package:audioplayers/audioplayers.dart';
import 'package:path_provider/path_provider.dart';
import 'package:record/record.dart';

import '../api.dart';

class Recorder {
  final _rec = AudioRecorder();
  String? _path;
  DateTime? _t0;
  StreamSubscription<Amplitude>? _amp;

  /// 0..1 loudness while recording, for a level bar.
  void Function(double level)? onLevel;

  static const maxSeconds = 90; // keeps the upload under the server's body limit on slow links
  bool get recording => _path != null;
  Duration get elapsed => _t0 == null ? Duration.zero : DateTime.now().difference(_t0!);

  /// Asks for the microphone if needed. False when refused or not available.
  Future<bool> start() async {
    try {
      if (!await _rec.hasPermission()) return false;
      final dir = await getTemporaryDirectory();
      _path = '${dir.path}/answer_${DateTime.now().millisecondsSinceEpoch}.wav';
      await _rec.start(
        const RecordConfig(encoder: AudioEncoder.wav, sampleRate: 16000, numChannels: 1, autoGain: true, noiseSuppress: true),
        path: _path!,
      );
      _t0 = DateTime.now();
      _amp = _rec.onAmplitudeChanged(const Duration(milliseconds: 160)).listen((a) {
        final db = a.current.isFinite ? a.current : -60;
        onLevel?.call(((db + 50) / 50).clamp(0, 1).toDouble());
      });
      return true;
    } catch (_) {
      _path = null;
      return false;
    }
  }

  /// Stops and returns the WAV bytes (null if nothing usable was recorded).
  Future<Uint8List?> stop() async {
    final p = _path;
    _path = null;
    _t0 = null;
    await _amp?.cancel();
    _amp = null;
    try {
      final out = await _rec.stop();
      final f = File(out ?? p ?? '');
      if (!await f.exists()) return null;
      final bytes = await f.readAsBytes();
      unawaited(f.delete().catchError((_) => f));
      return bytes.length > 3200 ? bytes : null; // under 0.1 s is silence
    } catch (_) {
      return null;
    }
  }

  Future<void> cancel() async {
    await stop();
  }

  Future<void> dispose() async {
    await _amp?.cancel();
    try {
      await _rec.dispose();
    } catch (_) {}
  }
}

/// Records, then turns speech into text through the server. Text stays editable by the learner.
Future<String?> transcribe(Uint8List wav, String lang) async {
  try {
    final t = await api.stt(wav, 'audio/wav', lang);
    return t.isEmpty ? null : t;
  } on ApiError {
    return null;
  }
}

class Speaker {
  final _player = AudioPlayer();
  final _cache = <String, Uint8List>{};
  bool muted = false;

  /// Speaks [text] in the interviewer's voice. Completes when playback ends (or fails quietly).
  Future<void> say(String text, String lang, String persona) async {
    if (muted || text.trim().isEmpty) return;
    final key = '$persona|$lang|$text';
    final bytes = _cache[key] ?? await api.tts(text, lang, persona);
    if (bytes == null || muted) return;
    if (_cache.length > 12) _cache.remove(_cache.keys.first);
    _cache[key] = bytes;
    try {
      final dir = await getTemporaryDirectory();
      final ext = bytes.length > 3 && bytes[0] == 0x52 && bytes[1] == 0x49 ? 'wav' : 'mp3';
      final f = File('${dir.path}/tts_${key.hashCode}.$ext');
      if (!await f.exists()) await f.writeAsBytes(bytes, flush: true);
      final done = Completer<void>();
      await _player.stop();
      final sub = _player.onPlayerStateChanged.listen((s) {
        if ((s == PlayerState.completed || s == PlayerState.stopped) && !done.isCompleted) done.complete();
      });
      await _player.play(DeviceFileSource(f.path));
      await done.future.timeout(const Duration(minutes: 2), onTimeout: () {});
      await sub.cancel();
    } catch (_) {/* voice is a bonus; the text is always on screen */}
  }

  Future<void> stop() async {
    try {
      await _player.stop();
    } catch (_) {}
  }

  Future<void> dispose() async {
    try {
      await _player.dispose();
    } catch (_) {}
  }
}
