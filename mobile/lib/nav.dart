// Navigation shared by every screen. Mirrors the web hrefs (modeHref, recHref, stepHref, next_action.href).
import 'package:material_ui/material_ui.dart';

import 'api.dart';
import 'screens/applications.dart';
import 'screens/challenge.dart';
import 'screens/feedback.dart';
import 'screens/inbox.dart';
import 'screens/interactive.dart';
import 'screens/interview.dart';
import 'screens/lesson.dart';
import 'screens/rank.dart';
import 'screens/read.dart';
import 'screens/sandbox.dart';
import 'screens/track.dart';
import 'screens/verify.dart';
import 'screens/watch.dart';
import 'state.dart';
import 'widgets/common.dart';
import 'widgets/skill_sheet.dart';

const tabHome = 0, tabPath = 1, tabProve = 2, tabJobs = 3, tabProof = 4, tabMe = 5;

Future<T?> push<T>(BuildContext context, Widget page, {bool replace = false, bool full = false}) {
  final r = MaterialPageRoute<T>(fullscreenDialog: full, builder: (_) => page);
  return replace ? Navigator.of(context).pushReplacement<T, Object?>(r) : Navigator.of(context).push<T>(r);
}

Future<void> openSkill(BuildContext context, String sid) => showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      builder: (_) => SkillSheet(sid: sid),
    );

/// Default challenge: interactive tasks (order, flow, predict, fix, explain). [quiz] starts multiple choice.
Future<void> openChallenge(BuildContext context, {List<String>? skills, bool replace = false, bool quiz = false}) => quiz
    ? push(context, QuizScreen(skills: skills), replace: replace, full: true)
    : push(context, InteractiveScreen(skills: skills), replace: replace, full: true);

/// Sandbox job simulation (sort, slider) or one case question, on the adaptive engine.
Future<void> openSim(BuildContext context, {String? skill, String? task, String? track}) =>
    push(context, QuizScreen(skills: skill == null ? null : [skill], sim: skill != null, task: task, track: track), full: true);

Future<void> openLesson(BuildContext context, {required String ref, required String skillId, bool replace = false}) =>
    push(context, LessonScreen(ref: ref, skillId: skillId), replace: replace);

Future<void> openTrack(BuildContext context, String id) => push(context, TrackScreen(id: id));
Future<void> openRead(BuildContext context, String skill, {String? track}) => push(context, ReadScreen(skill: skill, track: track));
Future<void> openWatch(BuildContext context, String skill, {String? track}) => push(context, WatchScreen(skill: skill, track: track));
Future<void> openSandbox(BuildContext context, {String? track}) => push(context, SandboxScreen(track: track));
Future<void> openInterview(BuildContext context, {String? role, String? appId}) =>
    push(context, InterviewScreen(role: role, appId: appId), full: true);
Future<void> openApplications(BuildContext context, {String? id, String? focus}) =>
    push(context, id == null ? const ApplicationsScreen() : ApplicationScreen(id: id, focus: focus));
Future<void> openInbox(BuildContext context) => push(context, const InboxScreen());
Future<void> openFeedback(BuildContext context) => push(context, const FeedbackScreen());
Future<void> openVerify(BuildContext context, {String? code}) => push(context, VerifyScreen(code: code));
Future<void> openRank(BuildContext context) => push(context, const RankScreen());

/// One learning mode for a skill, like the web modeHref.
void openMode(BuildContext context, String kind, {String? skill, String? track, String? role}) {
  switch (kind) {
    case 'read':
      if (skill != null) openRead(context, skill, track: track);
    case 'watch':
      if (skill != null) openWatch(context, skill, track: track);
    case 'sandbox':
      if (skill != null) openSim(context, skill: skill, track: track);
    case 'check':
      openChallenge(context, skills: skill == null ? null : [skill]);
    case 'interview':
      openInterview(context, role: role);
    case 'hub':
      openSandbox(context, track: track);
  }
}

/// Home recommendation card target (web recHref).
void openRec(BuildContext context, Json r, {String? track}) {
  final sid = r['skill_id'] as String?;
  switch (r['kind']) {
    case 'asked':
    case 'check':
      openChallenge(context, skills: sid == null ? null : [sid]);
    case 'sim':
      openSim(context, skill: sid, track: track);
    case 'interview':
      openInterview(context, role: r['role_id'] as String?);
    case 'read':
      if (sid != null) openRead(context, sid, track: track);
    case 'track':
      if (r['track_id'] != null) openTrack(context, '${r['track_id']}');
  }
}

/// Server next-step card (web NextStep stepHref). [replace] swaps the current full-screen flow.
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
    case 'read':
    case 'watch':
    case 'sandbox':
    case 'check':
      openMode(context, '${n['kind']}', skill: sid, role: n['role_id'] as String?);
    case 'credential':
      _popToRoot(context);
      app.goTab(tabProof, action: 'issue');
    case 'share':
      _popToRoot(context);
      app.goTab(tabProof, action: 'share');
    case 'interview':
      openInterview(context, role: n['role_id'] as String?, appId: n['app_id'] as String?);
    default:
      _popToRoot(context);
      app.goTab(tabHome);
  }
}

/// Application next action (my.next_action): offer, slot, interview, prove, feedback, reapply.
void openNextAction(BuildContext context, Json a, {String? appId}) {
  final ref = '${a['ref'] ?? ''}';
  switch (a['type']) {
    case 'start_interview':
      openInterview(context, appId: ref);
    case 'prove':
      openChallenge(context, skills: [ref]);
    case 'answer_offer':
      openApplications(context, id: appId ?? _appFromHref(a), focus: 'offer');
    case 'pick_slot':
      openApplications(context, id: appId ?? _appFromHref(a), focus: 'schedule');
    case 'open_path':
      openApplications(context, id: ref, focus: 'feedback');
    case 'reapply':
      openApplications(context, id: ref);
    default:
      if (appId != null) openApplications(context, id: appId);
  }
}

String? _appFromHref(Json a) => RegExp(r'id=([\w-]+)').firstMatch('${a['href'] ?? ''}')?.group(1);

void _popToRoot(BuildContext context) => Navigator.of(context).popUntil((r) => r.isFirst);

IconData stepIcon(String? kind) => switch (kind) {
      'lesson' || 'read' => Icons.description_outlined,
      'watch' => Icons.play_circle_outline,
      'sandbox' => Icons.science_outlined,
      'checkpoint' || 'check' => Icons.track_changes,
      'credential' => Icons.verified_user_outlined,
      'interview' => Icons.mic_none,
      'share' => Icons.ios_share,
      _ => Icons.bolt_outlined,
    };

/// Track icon names from the server (lucide names on the web) to Material icons.
IconData trackIcon(String? n) => switch (n) {
      'code' => Icons.code,
      'cpu' || 'chip' => Icons.memory,
      'zap' || 'bolt' => Icons.bolt,
      'flask' || 'lab' => Icons.science_outlined,
      'heart' || 'health' || 'stethoscope' => Icons.favorite_border,
      'shield' || 'lock' => Icons.shield_outlined,
      'scale' || 'law' => Icons.balance,
      'chart' || 'finance' || 'banknote' || 'landmark' => Icons.account_balance_outlined,
      'cog' || 'wrench' || 'mech' => Icons.settings_outlined,
      'brain' || 'ai' || 'sparkles' => Icons.auto_awesome_outlined,
      'calc' || 'sigma' || 'math' => Icons.functions,
      'atom' || 'physics' => Icons.blur_on,
      'building' || 'civil' => Icons.apartment_outlined,
      'brief' => Icons.work_outline,
      'compass' => Icons.explore_outlined,
      'mic' => Icons.mic_none,
      _ => Icons.school_outlined,
    };

/// Interviewer photo for a persona (bundled copy of the web app's public/avatars).
String avatarAsset(String? persona) => 'assets/avatars/${switch (persona) {
      'kavya' => 'sarah',
      'arjun' => 'lucas',
      _ => 'anna',
    }}.jpg';

/// Opens a resource row: a real link opens in the browser, a check or practice item opens in the app.
void openResource(BuildContext context, Json r) {
  final rid = '${r['resource_id'] ?? ''}';
  final kind = '${r['kind'] ?? (rid.startsWith('check:') ? 'check' : '')}';
  final url = '${r['url'] ?? ''}';
  final sid = '${r['skill_id'] ?? ''}';
  if (url.startsWith('http')) {
    openUrl(context, url);
  } else if (kind == 'check') {
    openChallenge(context, skills: [sid]);
  } else {
    openLesson(context, ref: rid.isEmpty ? 'practice' : rid, skillId: sid);
  }
}
