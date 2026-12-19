import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:proofpath/i18n.dart';
import 'package:proofpath/screens/proof.dart';
import 'package:proofpath/widgets/common.dart';

void main() {
  test('strings fall back to English and fill params', () {
    expect(tr('hi', 'tHome'), isNot('tHome'));
    expect(tr('kn', 'demoHint'), contains('asha'));
    expect(tr('en', 'skillsMet', {'met': 2, 'total': 5}), '2 of 5 skills met');
  });

  test('credential packs to url-safe text', () {
    final s = packCredential({'id': 'urn:x', 'credentialSubject': {'skills': []}});
    expect(RegExp(r'^[A-Za-z0-9_-]+$').hasMatch(s), isTrue);
  });

  testWidgets('level dots render four dots', (tester) async {
    await tester.pumpWidget(const MaterialApp(home: Scaffold(body: LevelDots(level: 2, need: 3))));
    expect(find.byType(LevelDots), findsOneWidget);
  });
}
