// Mic button that records a spoken answer, sends it to /api/stt and fills the text box with what was said.
// The learner can always edit the text or just type. Reports whether voice was used.
import 'dart:async';

import 'package:material_ui/material_ui.dart';

import '../services/voice.dart';
import '../state.dart';
import '../theme.dart';
import 'common.dart';

class VoiceInput extends StatefulWidget {
  const VoiceInput({super.key, required this.controller, this.onVoice, this.onRecording});
  final TextEditingController controller;

  /// Called once text came from speech.
  final VoidCallback? onVoice;

  /// Called with true when recording starts, false when it ends.
  final ValueChanged<bool>? onRecording;

  @override
  State<VoiceInput> createState() => VoiceInputState();
}

class VoiceInputState extends State<VoiceInput> {
  final _rec = Recorder();
  bool rec = false, busy = false;
  double level = 0;
  String note = '';
  Timer? _tick, _cap;

  @override
  void initState() {
    super.initState();
    _rec.onLevel = (v) {
      if (mounted) setState(() => level = v);
    };
  }

  @override
  void dispose() {
    _tick?.cancel();
    _cap?.cancel();
    _rec.dispose();
    super.dispose();
  }

  Future<void> toggle() => rec ? _stop() : _start();

  Future<void> _start() async {
    final app = context.appRead;
    final ok = await _rec.start();
    if (!mounted) return;
    if (!ok) {
      setState(() => note = app.t('micDenied'));
      return;
    }
    setState(() {
      rec = true;
      note = '';
    });
    widget.onRecording?.call(true);
    _tick = Timer.periodic(const Duration(seconds: 1), (_) {
      if (mounted) setState(() {});
    });
    _cap = Timer(const Duration(seconds: Recorder.maxSeconds), _stop);
  }

  Future<void> _stop() async {
    if (!rec) return;
    final app = context.appRead;
    _tick?.cancel();
    _cap?.cancel();
    setState(() {
      rec = false;
      busy = true;
      level = 0;
    });
    widget.onRecording?.call(false);
    final wav = await _rec.stop();
    String? text;
    if (wav != null) text = await transcribe(wav, app.lang);
    if (!mounted) return;
    setState(() {
      busy = false;
      note = wav == null ? app.t('micEmpty') : text == null ? app.t('sttFail') : '';
    });
    if (text != null) {
      final c = widget.controller;
      c.text = c.text.trim().isEmpty ? text : '${c.text.trim()} $text';
      c.selection = TextSelection.collapsed(offset: c.text.length);
      widget.onVoice?.call();
    }
  }

  @override
  Widget build(BuildContext context) {
    final p = PP.of(context);
    final secs = _rec.elapsed.inSeconds;
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      SizedBox(
        height: 52,
        child: rec
            ? FilledButton.icon(
                style: FilledButton.styleFrom(backgroundColor: p.bad, foregroundColor: Colors.white, side: BorderSide(color: p.text, width: 2)),
                onPressed: _stop,
                icon: const Icon(Icons.stop),
                label: Text('${context.t('stopSpeak')}  ${secs ~/ 60}:${(secs % 60).toString().padLeft(2, '0')}'),
              )
            : OutlinedButton.icon(
                onPressed: busy ? null : _start,
                icon: busy
                    ? const SizedBox.square(dimension: 18, child: CircularProgressIndicator(strokeWidth: 2))
                    : const Icon(Icons.mic_none),
                label: Text(busy ? context.t('transcribing') : context.t('speakAnswer')),
              ),
      ),
      if (rec) ...[
        const SizedBox(height: 6),
        Bar(pct: level * 100, mk: true, h: 8),
      ],
      if (note.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 6), child: Muted(note, size: 12.5)),
    ]);
  }
}
