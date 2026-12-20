import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:proofpath/api.dart' show Json;
import 'package:proofpath/i18n.dart';
import 'package:proofpath/screens/login.dart';
import 'package:proofpath/state.dart';
import 'package:proofpath/theme.dart';
import 'package:proofpath/screens/proof.dart';
import 'package:proofpath/strings.dart';
import 'package:proofpath/widgets/common.dart';
import 'package:proofpath/widgets/item_view.dart';
import 'package:proofpath/widgets/tasks.dart';

late AppState state;

Widget _app(Widget home) => AppScope(
      state: state,
      child: MaterialApp(theme: buildTheme(Brightness.light), home: home),
    );

Widget _wrap(Widget w) => _app(Scaffold(body: SingleChildScrollView(child: w)));

void main() {
  setUp(() async {
    SharedPreferences.setMockInitialValues({});
    state = AppState(await SharedPreferences.getInstance());
  });

  test('strings fall back to English and fill params', () {
    expect(tr('hi', 'tHome'), isNot('tHome'));
    expect(tr('kn', 'demoHint'), contains('1234'));
    expect(tr('en', 'skillsMet', {'met': 2, 'total': 5}), '2 of 5 skills met');
    expect(tr('hi', 'xpPlus', {'n': 15}), '+15 XP');
  });

  test('every key used in lib exists in en, hi and kn', () {
    final keys = <String>{};
    final re = RegExp(r"""\bt\(\s*'([A-Za-z0-9_]+)'""");
    for (final f in Directory('lib').listSync(recursive: true).whereType<File>()) {
      if (!f.path.endsWith('.dart') || f.path.endsWith('i18n.dart') || f.path.endsWith('strings.dart')) continue;
      for (final m in re.allMatches(f.readAsStringSync())) {
        keys.add(m.group(1)!);
      }
    }
    expect(keys.length, greaterThan(200));
    for (final lang in langs) {
      // a value equal to its key (like 'min') is fine; anything else returned as the key is missing
      final missing = [for (final k in keys) if (tr(lang, k) == k && !RegExp(r'^[a-z]+$').hasMatch(k)) k];
      expect(missing, isEmpty, reason: 'missing in $lang');
    }
    for (final lang in ['hi', 'kn']) {
      final gaps = more['en']!.keys.where((k) => more[lang]![k] == null).toList();
      expect(gaps, isEmpty, reason: 'strings.dart gaps in $lang');
    }
  });

  test('no em dashes in any string', () {
    for (final l in langs) {
      for (final v in more[l]!.values) {
        expect(v.contains('\u2014'), isFalse, reason: v);
      }
    }
  });

  test('credential packs to url-safe text', () {
    final s = packCredential({'id': 'urn:x', 'credentialSubject': {'skills': []}});
    expect(RegExp(r'^[A-Za-z0-9_-]+$').hasMatch(s), isTrue);
  });

  testWidgets('level dots render', (tester) async {
    await tester.pumpWidget(_app(const Scaffold(body: LevelDots(level: 2, need: 3))));
    expect(find.byType(LevelDots), findsOneWidget);
  });

  testWidgets('sort item: tap a card then a box, answer sorted by id', (tester) async {
    String? got;
    await tester.pumpWidget(_wrap(SortItem(
      item: const {
        'buckets': ['Phishing', 'Safe'],
        'cards': [
          {'id': 'b', 'text': 'Reset your password now'},
          {'id': 'a', 'text': 'Team lunch Friday'},
        ],
      },
      busy: false,
      onAnswer: (a) => got = a,
    )));
    await tester.tap(find.text('Reset your password now'));
    await tester.pump();
    await tester.tap(find.text('Phishing'));
    await tester.pump();
    await tester.tap(find.text('Team lunch Friday'));
    await tester.pump();
    await tester.tap(find.text('Safe'));
    await tester.pump();
    await tester.tap(find.text(tr('en', 'check')));
    expect(got, 'a:1,b:0');
  });

  testWidgets('order task submits ids in the chosen order', (tester) async {
    Json? got;
    await tester.pumpWidget(_wrap(TaskBody(
      task: const {
        'task_id': 't1',
        'kind': 'order',
        'body': {
          'steps': [
            {'id': 's1', 'text': 'Greet the customer'},
            {'id': 's2', 'text': 'Ask what went wrong'},
          ],
        },
      },
      busy: false,
      onSubmit: (a, {runs}) => got = a,
    )));
    await tester.pump();
    final submit = find.text(tr('en', 'submit'));
    expect(submit, findsOneWidget);
    await tester.tap(submit);
    expect(got?['order'], isA<List>());
  });

  testWidgets('login switches to create account', (tester) async {
    await tester.pumpWidget(_app(const LoginScreen()));
    await tester.pump();
    expect(find.text(tr('en', 'login')), findsWidgets);
    await tester.scrollUntilVisible(find.text(tr('en', 'newHere')), 200, scrollable: find.byType(Scrollable).first);
    await tester.tap(find.text(tr('en', 'newHere')));
    await tester.pump();
    expect(find.text(tr('en', 'yourName')), findsOneWidget);
  });
}
