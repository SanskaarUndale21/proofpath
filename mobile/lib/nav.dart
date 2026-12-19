// Navigation helpers shared by every screen: skill sheet, challenge, lesson, next-step routing.
import 'package:material_ui/material_ui.dart';

import 'api.dart';
import 'screens/challenge.dart';
import 'screens/lesson.dart';
import 'state.dart';
import 'widgets/common.dart';
import 'widgets/skill_sheet.dart';

const tabHome = 0, tabPath = 1, tabProve = 2, tabProof = 3, tabMe = 4;

Future<void> openSkill(BuildContext context, String sid) => showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      builder: (_) => SkillSheet(sid: sid),
    );

Future<void> openChallenge(BuildContext context, {List<String>? skills, bool replace = false}) {
  final r = MaterialPageRoute<void>(fullscreenDialog: true, builder: (_) => ChallengeScreen(skills: skills));
  return replace ? Navigator.of(context).pushReplacement(r) : Navigator.of(context).push(r);
}

Future<void> openLesson(BuildContext context, {required String ref, required String skillId, bool replace = false}) {
  final r = MaterialPageRoute<void>(builder: (_) => LessonScreen(ref: ref, skillId: skillId));
  return replace ? Navigator.of(context).pushReplacement(r) : Navigator.of(context).push(r);
}

/// Same mapping as the web NextStep stepHref.
/// [replace] swaps the current full-screen flow instead of stacking a new one.
void openStep(BuildContext context, Json n, {bool replace = false}) {
  final app = context.appRead;
  final sid = n['skill_id'] as String?;
  switch (n['kind']) {
    case 'challenge':
      openChallenge(context, replace: replace);
    case 'lesson':
      openLesson(context, ref: (n['ref'] as String?) ?? 'practice', skillId: sid ?? '', replace: replace);
    case 'reprove':
      openChallenge(context, skills: [?sid], replace: replace);
    case 'checkpoint':
      final s = (n['skills'] as List?)?.cast<String>() ?? [?sid];
      openChallenge(context, skills: s, replace: replace);
    case 'credential':
      _popToRoot(context);
      app.goTab(tabProof, action: 'issue');
    case 'share':
      _popToRoot(context);
      app.goTab(tabProof, action: 'share');
    case 'interview':
      _popToRoot(context);
      app.goTab(tabProve);
      toast(context, app.t('interviewWeb'));
    default:
      _popToRoot(context);
      app.goTab(tabHome);
  }
}

void _popToRoot(BuildContext context) => Navigator.of(context).popUntil((r) => r.isFirst);

IconData stepIcon(String? kind) => switch (kind) {
      'lesson' => Icons.menu_book_outlined,
      'checkpoint' => Icons.task_alt,
      'credential' => Icons.verified_user_outlined,
      'interview' => Icons.mic_none,
      'share' => Icons.ios_share,
      _ => Icons.bolt_outlined,
    };
