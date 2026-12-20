// Verify a credential by its 9-digit code: fetch it, then check the signature, issuer, status and evidence.
import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import '../api.dart';
import '../state.dart';
import '../theme.dart';
import '../widgets/common.dart';

class VerifyScreen extends StatefulWidget {
  const VerifyScreen({super.key, this.code});
  final String? code;

  @override
  State<VerifyScreen> createState() => _VerifyScreenState();
}

class _VerifyScreenState extends State<VerifyScreen> {
  late final _c = TextEditingController(text: widget.code ?? '');
  bool busy = false;
  String err = '';
  Json? cred, res;

  @override
  void initState() {
    super.initState();
    if ((widget.code ?? '').length == 9) WidgetsBinding.instance.addPostFrameCallback((_) => _go());
  }

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  Future<void> _go() async {
    final code = _c.text.replaceAll(RegExp(r'\D'), '');
    if (code.length != 9) return setState(() => err = context.t('code9'));
    setState(() {
      busy = true;
      err = '';
      cred = null;
      res = null;
    });
    try {
      final c = await api.byCode(code);
      final r = await api.verify(c);
      if (mounted) {
        setState(() {
          cred = c;
          res = r;
        });
      }
    } on ApiError catch (e) {
      if (mounted) setState(() => err = e.message);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final p = PP.of(context);
    final subj = asMap(cred?['credentialSubject']);
    return Scaffold(
      appBar: AppBar(title: Text(context.t('verifyCode'))),
      body: ListView(padding: const EdgeInsets.fromLTRB(16, 12, 16, 32), children: [
        Muted(context.t('verifyLede'), size: 14),
        const SizedBox(height: 12),
        TextField(
          controller: _c,
          keyboardType: TextInputType.number,
          inputFormatters: [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(9)],
          style: heading(context, 24).copyWith(letterSpacing: 4),
          decoration: InputDecoration(labelText: context.t('codeK'), hintText: '123456789'),
          onSubmitted: (_) => _go(),
        ),
        const SizedBox(height: 12),
        BigButton(label: context.t('verifyBtn'), icon: Icons.verified_outlined, busy: busy, onPressed: _go),
        if (err.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 10), child: Text(err, style: TextStyle(color: p.bad, fontWeight: FontWeight.w700))),
        if (res != null) ...[
          const SizedBox(height: 16),
          Banner2(res!['valid'] == true ? context.t('credValid') : context.t('credInvalid'), ok: res!['valid'] == true),
          const SizedBox(height: 10),
          PCard(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text('${subj['displayName'] ?? ''}', style: heading(context, 22)),
              Muted(context.t('credSigned', {'date': ymd(cred?['validFrom'])}), size: 12.5),
              const SizedBox(height: 8),
              for (final c in asList(res!['checks']))
                Padding(
                  padding: const EdgeInsets.symmetric(vertical: 3),
                  child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Icon(c['ok'] == true ? Icons.check_circle : Icons.cancel, size: 18, color: c['ok'] == true ? p.ok : p.bad),
                    const SizedBox(width: 8),
                    Expanded(child: Text('${c['detail'] ?? c['name']}', style: const TextStyle(fontSize: 13.5))),
                  ]),
                ),
              const Divider(height: 20),
              for (final s in asList(subj['skills']))
                Padding(
                  padding: const EdgeInsets.symmetric(vertical: 4),
                  child: Row(children: [
                    Expanded(child: Text('${s['skill']}', style: const TextStyle(fontWeight: FontWeight.w700))),
                    LevelDots(level: asInt(s['level']), size: 8),
                  ]),
                ),
            ]),
          ),
        ],
      ]),
    );
  }
}
