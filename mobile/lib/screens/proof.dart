// Proof: the signed credential (QR, 9-digit code, share, history), verify by code, coach feedback and the
// evidence behind every level.
import 'dart:convert';
import 'dart:io' show ZLibEncoder;

import 'package:material_ui/material_ui.dart';
import 'package:qr_flutter/qr_flutter.dart';
import 'package:share_plus/share_plus.dart';

import '../api.dart';
import '../nav.dart';
import '../state.dart';
import '../theme.dart';
import '../widgets/common.dart';
import '../widgets/skill_sheet.dart' show sourceLabel;

/// Same packing as the web client: deflate-raw then base64url, so the QR alone can be verified offline.
String packCredential(Json cred) {
  final raw = ZLibEncoder(raw: true, level: 9).convert(utf8.encode(jsonEncode(cred)));
  return base64Url.encode(raw).replaceAll('=', '');
}

String verifyLink(Json cred) {
  final packed = packCredential(cred);
  return packed.length < 1700
      ? '$webBase/verify?c=$packed'
      : '$webBase/verify?id=${Uri.encodeComponent('${cred['id']}')}';
}

class ProofScreen extends StatefulWidget {
  const ProofScreen({super.key});

  @override
  State<ProofScreen> createState() => _ProofScreenState();
}

class _ProofScreenState extends State<ProofScreen> {
  List<Json>? list;
  Json? cred, prof;
  Object? err;
  bool busy = false;
  List<Json>? diff;
  int _version = -1;
  final codes = <String, String>{};

  Future<void> _code(Json c) async {
    final id = '${c['id']}';
    if (codes.containsKey(id)) return;
    codes[id] = '';
    try {
      final k = await api.credCode(id);
      if (mounted) setState(() => codes[id] = k);
    } catch (_) {
      codes.remove(id);
    }
  }

  String _fmt(String k) => k.length == 9 ? '${k.substring(0, 3)} ${k.substring(3, 6)} ${k.substring(6)}' : k;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final app = context.app;
    if (app.dataVersion != _version) {
      _version = app.dataVersion;
      WidgetsBinding.instance.addPostFrameCallback((_) => _load());
    } else if (app.proofAction != null && list != null) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) _runAction();
      });
    }
  }

  Future<void> _load() async {
    if (!mounted) return;
    final app = context.appRead;
    setState(() => err = null);
    try {
      final r = await Future.wait([api.credentials(app.learnerId), api.profile(app.learnerId)]);
      if (!mounted) return;
      setState(() {
        list = r[0] as List<Json>;
        prof = r[1] as Json;
        cred = list!.isEmpty ? null : list!.last;
      });
      _runAction();
    } catch (e) {
      if (mounted) setState(() => err = e);
    }
  }

  void _runAction() {
    final a = context.appRead.takeProofAction();
    if (a == 'issue') _issue();
    if (a == 'share' && cred != null) _share();
  }

  Future<void> _issue() async {
    final app = context.appRead;
    setState(() => busy = true);
    try {
      final before = cred;
      await api.issue(app.learnerId);
      final l = await api.credentials(app.learnerId);
      final now = l.last;
      final prev = {
        for (final s in asList((before?['credentialSubject'] as Map?)?['skills'])) '${s['skill_id']}': asInt(s['level'])
      };
      final d = [
        for (final s in asList((now['credentialSubject'] as Map?)?['skills']))
          if (asInt(s['level']) != (prev['${s['skill_id']}'] ?? 0)) {...s, 'from': prev['${s['skill_id']}'] ?? 0}
      ];
      if (!mounted) return;
      setState(() {
        list = l;
        cred = now;
        diff = d;
      });
      app.dataChanged();
      toast(context, app.t('credIssued'));
    } on ApiError catch (e) {
      if (mounted) toast(context, e.message);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> _share() async {
    final app = context.appRead;
    final link = verifyLink(cred!);
    final name = (cred!['credentialSubject'] as Map?)?['displayName'] ?? '';
    final code = codes['${cred!['id']}'] ?? '';
    await SharePlus.instance.share(ShareParams(
      title: app.t('shareTitle'),
      subject: app.t('shareSubject', {'name': name}),
      text: app.t('shareText', {'link': link, 'code': code.isEmpty ? '-' : _fmt(code), 'web': '$webBase/verify'}),
    ));
  }

  @override
  Widget build(BuildContext context) {
    if (err != null && list == null) return ErrorView(error: err!, onRetry: _load);
    if (list == null) return const SkelList();
    final p = PP.of(context);
    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(padding: const EdgeInsets.fromLTRB(16, 4, 16, 32), children: [
        Text(context.t('yourProof'), style: heading(context, 28)),
        const SizedBox(height: 4),
        Muted(context.t('proofLede'), size: 14),
        const SizedBox(height: 14),
        if (diff != null) ...[_diffCard(context, p), const SizedBox(height: 12)],
        if (cred == null) _emptyCred(context) else _credCard(context, p, cred!),
        const SizedBox(height: 12),
        Row(children: [
          Expanded(
            child: OutlinedButton.icon(
              onPressed: () => openVerify(context),
              icon: const Icon(Icons.verified_outlined, size: 18),
              label: Text(context.t('verifyCode'), maxLines: 1),
            ),
          ),
          const SizedBox(width: 8),
          Expanded(
            child: OutlinedButton.icon(
              onPressed: () => openFeedback(context),
              icon: const Icon(Icons.insights_outlined, size: 18),
              label: Text(context.t('coachBtn'), maxLines: 1),
            ),
          ),
        ]),
        SectionHead(context.t('evidence')),
        _evidence(context, p),
        if (asInt((prof?['integrity'] as Map?)?['answers']) > 0) ...[
          const SizedBox(height: 12),
          _integrity(context, p, (prof!['integrity'] as Map).cast<String, dynamic>()),
        ],
        if (list!.length > 1) ...[
          SectionHead(context.t('growth')),
          PCard(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 2),
            child: Column(children: [
              for (final (i, c) in list!.reversed.indexed)
                LinkRow(
                  title: ymd(c['validFrom']),
                  sub: context.t('totalLevel', {'n': _total(c)}),
                  trailing: i == 0
                      ? Tag(context.t('latest'), color: p.ok)
                      : (identical(c, cred) ? Icon(Icons.qr_code_2, size: 18, color: p.primary) : const Chevron()),
                  onTap: () => setState(() => cred = c),
                ),
            ]),
          ),
          const SizedBox(height: 8),
          Muted(context.t('chainNote'), size: 12),
        ],
      ]),
    );
  }

  int _total(Json c) =>
      asList((c['credentialSubject'] as Map?)?['skills']).fold(0, (a, s) => a + asInt(s['level']));

  Widget _diffCard(BuildContext context, PP p) => PCard(
        hot: true,
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Kicker(context.t('whatChanged')),
          const SizedBox(height: 6),
          if (diff!.isEmpty) Muted(context.t('noChange'), size: 14),
          for (final s in diff!)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 4),
              child: Row(children: [
                Expanded(child: Text('${s['skill']}')),
                Muted('${s['from']}', size: 14),
                Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 6),
                    child: Icon(Icons.east, size: 14, color: p.muted)),
                Text('${s['level']}', style: TextStyle(fontWeight: FontWeight.w700, color: p.ok)),
              ]),
            ),
        ]),
      );

  Widget _emptyCred(BuildContext context) => PCard(
        hot: true,
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Text(context.t('credNone'), style: heading(context, 22)),
          const SizedBox(height: 6),
          Muted(context.t('credNoneB'), size: 14),
          const SizedBox(height: 14),
          FilledButton.icon(
            onPressed: busy ? null : _issue,
            icon: const Icon(Icons.verified_user_outlined, size: 20),
            label: Text(context.t('ns_credential_b')),
          ),
        ]),
      );

  Widget _credCard(BuildContext context, PP p, Json c) {
    final link = verifyLink(c);
    final subj = (c['credentialSubject'] as Map?) ?? const {};
    _code(c);
    final code = codes['${c['id']}'] ?? '';
    return PCard(
      hot: true,
      padding: const EdgeInsets.all(20),
      child: Column(children: [
        Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Kicker(context.t('credSigned', {'date': ymd(c['validFrom'])})),
              const SizedBox(height: 2),
              Text('${subj['displayName'] ?? ''}', style: heading(context, 24)),
            ]),
          ),
          Tag('Ed25519', color: p.ok),
        ]),
        const SizedBox(height: 16),
        Container(
          padding: const EdgeInsets.all(12),
          decoration: BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.circular(R.card),
            border: Border.all(color: p.line),
          ),
          child: QrImageView(
            data: link,
            size: 230,
            errorCorrectionLevel: QrErrorCorrectLevel.L,
            eyeStyle: const QrEyeStyle(eyeShape: QrEyeShape.square, color: Color(0xFF182028)),
            dataModuleStyle: const QrDataModuleStyle(dataModuleShape: QrDataModuleShape.square, color: Color(0xFF182028)),
            semanticsLabel: context.t('qrLabel'),
          ),
        ),
        const SizedBox(height: 12),
        Kicker(context.t('codeK')),
        const SizedBox(height: 4),
        code.isEmpty
            ? const Skel(h: 30, w: 170)
            : SelectableText(_fmt(code), style: heading(context, 30).copyWith(letterSpacing: 2, fontFeatures: const [FontFeature.tabularFigures()])),
        Muted(context.t('codeHint', {'web': webBase.replaceFirst('https://', '')}), size: 12, align: TextAlign.center),
        const SizedBox(height: 10),
        Muted(link.contains('?c=') ? context.t('qrOffline') : context.t('qrLink'), size: 12),
        const SizedBox(height: 14),
        Row(children: [
          Expanded(
            child: FilledButton.icon(
              onPressed: _share,
              icon: const Icon(Icons.ios_share, size: 18),
              label: Text(context.t('ns_share_b')),
            ),
          ),
          const SizedBox(width: 10),
          Expanded(
            child: OutlinedButton(
              onPressed: busy ? null : _issue,
              child: Text(busy ? context.t('loading') : context.t('ns_credential_b'), maxLines: 1),
            ),
          ),
        ]),
        const SizedBox(height: 14),
        const Divider(),
        for (final s in asList(subj['skills']))
          LinkRow(
            title: '${s['skill']}',
            sub: context.t('confidenceN', {'c': s['confidence']}),
            trailing: LevelDots(level: asInt(s['level']), size: 8),
            onTap: () => openSkill(context, '${s['skill_id']}'),
          ),
      ]),
    );
  }

  Widget _evidence(BuildContext context, PP p) {
    final skills = asList(prof?['skills']);
    if (skills.isEmpty) return PCard(child: Muted(context.t('evidenceEmpty'), size: 14));
    return PCard(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 2),
      child: Column(children: [
        for (final s in skills)
          LinkRow(
            title: '${s['skill']}',
            sub: [
              sourceLabel[asList(s['why']).firstOrNull?['source']] ?? '${asList(s['why']).firstOrNull?['source'] ?? ''}',
              if (s['confidence'] != null) context.t('confidenceN', {'c': s['confidence']}),
            ].where((x) => x.isNotEmpty).join(', '),
            trailing: Row(mainAxisSize: MainAxisSize.min, children: [
              LevelDots(level: asInt(s['level']), size: 8),
              const Chevron(),
            ]),
            onTap: () => openSkill(context, '${s['skill_id']}'),
          ),
      ]),
    );
  }

  Widget _integrity(BuildContext context, PP p, Json g) {
    Tag t(String label, int n, {bool good = true}) => Tag('$n $label', color: n > 0 && !good ? p.warn : p.ok);
    return PCard(
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(context.t('integrity'), style: const TextStyle(fontWeight: FontWeight.w700)),
        const SizedBox(height: 8),
        Wrap(spacing: 6, runSpacing: 6, children: [
          Tag(context.t('nAnswers', {'n': g['answers']})),
          t(context.t('veryFast'), asInt(g['fast_correct']), good: false),
          t(context.t('pasted'), asInt(g['pasted']), good: false),
          t(context.t('appSwitches'), asInt(g['tab_switches']), good: false),
        ]),
        if (g['note'] != null) ...[const SizedBox(height: 8), Muted('${g['note']}', size: 12)],
      ]),
    );
  }
}
