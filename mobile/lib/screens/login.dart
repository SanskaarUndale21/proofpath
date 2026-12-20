// Log in with a username and PIN, or create a learner account (name, username, PIN, target job, weekly
// hours, connection). Learner accounts only in the app; recruiters use the web.
import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import '../api.dart';
import '../i18n.dart';
import '../state.dart';
import '../theme.dart';
import '../widgets/common.dart';
import '../widgets/stamp.dart';
import 'challenge.dart' show cachedMeta;

class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key});

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final _handle = TextEditingController();
  final _pin = TextEditingController();
  final _name = TextEditingController();
  bool busy = false, join = false;
  String err = '';
  String role = 'J01', conn = 'patchy';
  int hours = 6;
  List<Json> roles = const [];

  @override
  void initState() {
    super.initState();
    cachedMeta().then((m) {
      if (mounted) setState(() => roles = asList(m['roles']));
    }).catchError((_) {});
  }

  @override
  void dispose() {
    _handle.dispose();
    _pin.dispose();
    _name.dispose();
    super.dispose();
  }

  Future<void> _go() async {
    final app = context.appRead;
    final h = _handle.text.trim(), pin = _pin.text.trim();
    if (join) {
      if (_name.text.trim().isEmpty) return setState(() => err = app.t('needName'));
      if (!RegExp(r'^[A-Za-z0-9_.-]{3,30}$').hasMatch(h)) return setState(() => err = app.t('badHandle'));
      if (!RegExp(r'^\d{4,8}$').hasMatch(pin)) return setState(() => err = app.t('badPin'));
    } else if (h.isEmpty || pin.length < 4) {
      return;
    }
    setState(() {
      busy = true;
      err = '';
    });
    try {
      if (join) {
        await app.register(handle: h, pin: pin, name: _name.text, role: role, hours: hours, connectivity: conn);
      } else {
        await app.signIn(h, pin);
      }
    } on ApiError catch (e) {
      if (mounted) {
        setState(() => err = e.offline
            ? app.t('cantReach')
            : !join && e.status == 401
                ? app.t('loginFail')
                : e.message);
      }
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  void _demo(String h) {
    setState(() => join = false);
    _handle.text = h;
    _pin.text = '1234';
    _go();
  }

  @override
  Widget build(BuildContext context) {
    final p = PP.of(context);
    final app = context.app;
    return Scaffold(
      body: SafeArea(
        child: AutofillGroup(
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
            SizedBox(height: join ? 20 : 40),
            if (!join) ...[const Center(child: StampMark(size: 88)), const SizedBox(height: 24)],
            Text(context.t(join ? 'createAccount' : 'login'), style: heading(context, 32), textAlign: TextAlign.center),
            const SizedBox(height: 8),
            Muted(context.t(join ? 'joinLede' : 'tagline'), size: 15, align: TextAlign.center),
            if (app.sessionExpired && !join) ...[
              const SizedBox(height: 14),
              Banner2(context.t('sessionExpired'), ok: null),
            ],
            const SizedBox(height: 24),
            if (join) ...[
              TextField(
                controller: _name,
                textInputAction: TextInputAction.next,
                textCapitalization: TextCapitalization.words,
                autofillHints: const [AutofillHints.name],
                decoration: InputDecoration(labelText: context.t('yourName'), prefixIcon: const Icon(Icons.badge_outlined)),
              ),
              const SizedBox(height: 12),
            ],
            TextField(
              controller: _handle,
              textInputAction: TextInputAction.next,
              autocorrect: false,
              enableSuggestions: false,
              autofillHints: [join ? AutofillHints.newUsername : AutofillHints.username],
              decoration: InputDecoration(
                labelText: context.t('handle'),
                helperText: join ? context.t('handleHelp') : null,
                prefixIcon: const Icon(Icons.person_outline),
              ),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: _pin,
              obscureText: true,
              keyboardType: TextInputType.number,
              inputFormatters: [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(8)],
              textInputAction: join ? TextInputAction.next : TextInputAction.done,
              onSubmitted: (_) => join ? null : _go(),
              decoration: InputDecoration(
                labelText: context.t('pin'),
                helperText: join ? context.t('pinHelp') : null,
                prefixIcon: const Icon(Icons.lock_outline),
              ),
            ),
            if (join) ...[
              const SizedBox(height: 12),
              DropdownButtonFormField<String>(
                initialValue: roles.any((r) => r['role_id'] == role) ? role : null,
                isExpanded: true,
                decoration: InputDecoration(labelText: context.t('targetJob'), prefixIcon: const Icon(Icons.work_outline)),
                items: [for (final r in roles) DropdownMenuItem(value: '${r['role_id']}', child: Text('${r['title']}', overflow: TextOverflow.ellipsis))],
                onChanged: (v) => setState(() => role = v ?? role),
              ),
              const SizedBox(height: 14),
              Text(context.t('hoursWeek', {'n': hours}), style: const TextStyle(fontWeight: FontWeight.w800)),
              Slider(
                min: 1,
                max: 30,
                divisions: 29,
                value: hours.toDouble(),
                label: '$hours',
                onChanged: (v) => setState(() => hours = v.round()),
              ),
              Text(context.t('connection'), style: const TextStyle(fontWeight: FontWeight.w800)),
              const SizedBox(height: 6),
              SegmentedButton<String>(
                showSelectedIcon: false,
                segments: [
                  ButtonSegment(value: 'stable', label: Text(context.t('connStable'))),
                  ButtonSegment(value: 'patchy', label: Text(context.t('connPatchy'))),
                  ButtonSegment(value: 'daily data limit', label: Text(context.t('connLimit'))),
                ],
                selected: {conn},
                onSelectionChanged: (s) => setState(() => conn = s.first),
              ),
            ],
            if (err.isNotEmpty) ...[
              const SizedBox(height: 12),
              Text(err, style: TextStyle(color: p.bad, fontWeight: FontWeight.w700)),
            ],
            const SizedBox(height: 20),
            BigButton(label: context.t(join ? 'createAccount' : 'login'), busy: busy, onPressed: _go),
            const SizedBox(height: 6),
            TextButton(
              onPressed: busy
                  ? null
                  : () => setState(() {
                        join = !join;
                        err = '';
                      }),
              child: Text(context.t(join ? 'haveAccount' : 'newHere')),
            ),
            if (!join) ...[
              const SizedBox(height: 6),
              Muted(context.t('demoHint'), size: 12.5, align: TextAlign.center),
              const SizedBox(height: 6),
              Row(children: [
                Expanded(child: OutlinedButton(onPressed: busy ? null : () => _demo('asha'), child: const Text('asha'))),
                const SizedBox(width: 8),
                Expanded(child: OutlinedButton(onPressed: busy ? null : () => _demo('imran'), child: const Text('imran'))),
              ]),
            ],
            const SizedBox(height: 16),
            Muted(context.t('privacy'), size: 12),
          ]),
        ),
      ),
    );
  }
}
