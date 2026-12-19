// Log in with a username and PIN. Learner accounts only in the app; recruiters use the web.
import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import '../api.dart';
import '../i18n.dart';
import '../state.dart';
import '../theme.dart';
import '../widgets/common.dart';
import '../widgets/stamp.dart';

class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key});

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final _handle = TextEditingController();
  final _pin = TextEditingController();
  bool busy = false;
  String err = '';

  @override
  void dispose() {
    _handle.dispose();
    _pin.dispose();
    super.dispose();
  }

  Future<void> _go() async {
    if (_handle.text.trim().isEmpty || _pin.text.trim().length < 4) return;
    final app = context.appRead;
    setState(() {
      busy = true;
      err = '';
    });
    try {
      await app.signIn(_handle.text, _pin.text);
    } on ApiError catch (e) {
      if (mounted) setState(() => err = e.status == 401 ? app.t('loginFail') : e.message);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  void _demo() {
    _handle.text = 'asha';
    _pin.text = '1234';
    _go();
  }

  @override
  Widget build(BuildContext context) {
    final p = PP.of(context);
    final app = context.app;
    return Scaffold(
      body: SafeArea(
        child: ListView(padding: const EdgeInsets.fromLTRB(24, 16, 24, 24), children: [
          Row(children: [
            const Wordmark(size: 20),
            const Spacer(),
            DropdownButton<String>(
              value: app.lang,
              underline: const SizedBox.shrink(),
              borderRadius: BorderRadius.circular(R.button),
              items: [for (final l in langs) DropdownMenuItem(value: l, child: Text(langNames[l]!))],
              onChanged: (l) => l == null ? null : app.setLang(l),
            ),
          ]),
          const SizedBox(height: 48),
          const Center(child: StampMark(size: 88)),
          const SizedBox(height: 24),
          Text(context.t('login'), style: heading(context, 32), textAlign: TextAlign.center),
          const SizedBox(height: 8),
          Muted(context.t('tagline'), size: 15),
          const SizedBox(height: 28),
          TextField(
            controller: _handle,
            textInputAction: TextInputAction.next,
            autocorrect: false,
            enableSuggestions: false,
            autofillHints: const [AutofillHints.username],
            decoration: InputDecoration(labelText: context.t('handle'), prefixIcon: const Icon(Icons.person_outline)),
          ),
          const SizedBox(height: 12),
          TextField(
            controller: _pin,
            obscureText: true,
            keyboardType: TextInputType.number,
            inputFormatters: [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(8)],
            textInputAction: TextInputAction.done,
            onSubmitted: (_) => _go(),
            decoration: InputDecoration(labelText: context.t('pin'), prefixIcon: const Icon(Icons.lock_outline)),
          ),
          if (err.isNotEmpty) ...[
            const SizedBox(height: 12),
            Text(err, style: TextStyle(color: p.bad)),
          ],
          const SizedBox(height: 20),
          SizedBox(
            height: 52,
            child: FilledButton(
              onPressed: busy ? null : _go,
              child: busy
                  ? SizedBox.square(
                      dimension: 20,
                      child: CircularProgressIndicator(strokeWidth: 2, color: Theme.of(context).colorScheme.onPrimary),
                    )
                  : Text(context.t('login')),
            ),
          ),
          const SizedBox(height: 10),
          OutlinedButton(onPressed: busy ? null : _demo, child: Text(context.t('tryDemo'))),
          const SizedBox(height: 16),
          Muted(context.t('privacy'), size: 12),
        ]),
      ),
    );
  }
}
