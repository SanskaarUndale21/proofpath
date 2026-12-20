# ProofPath mobile (Flutter)

Learner app for ProofPath, matching the web learner product: tracks and XP, interactive challenges and job simulations, an AI interview you can talk to, a week by week path to a target job, jobs and the full application pipeline, and an Ed25519-signed credential shared by QR or 9-digit code.

Talks to the same backend as the web app. No backend changes needed.

## Run

```bash
cd mobile
flutter pub get

# live backend (default)
flutter run

# local backend on the Android emulator
flutter run --dart-define=API_BASE=http://10.0.2.2:8000

# point the credential QR at the deployed web app's verify page
flutter run --dart-define=WEB_BASE=https://your-web-app.vercel.app
```

Build release APKs (small per-ABI files for low-end phones, plus one universal file):

```bash
flutter build apk --release --split-per-abi
# build/app/outputs/flutter-apk/app-arm64-v8a-release.apk, app-armeabi-v7a-release.apk, app-x86_64-release.apk
flutter build apk --release
# build/app/outputs/flutter-apk/app-release.apk (universal)
```

Signing: there is no release keystore in the repo, so release builds are signed with the debug key
(`android/app/build.gradle.kts`, `signingConfig = signingConfigs.getByName("debug")`). Fine for demos and
sideloading; add a keystore before publishing to a store.

| Define | Default | Used for |
| --- | --- | --- |
| `API_BASE` | `https://proofpath-api-livid.vercel.app` | every API call (`/api/...`) |
| `WEB_BASE` | `https://proofpath-chi.vercel.app` | verify link inside the credential QR |

## Demo logins

| Role | Username | PIN |
| --- | --- | --- |
| Learner | `asha` | `1234` |
| Learner | `imran` | `1234` |
| Recruiter | `rao` | `1234` (recruiter tools are on the web app; the mobile app is learner only) |

The login screen has one-tap demo buttons and a "Create account" form (name, username, PIN, target job,
weekly hours, connection).

## Screens

- Home: XP strip (rank, daily goal, streak), Continue card for the active track, Your tracks, Recommended,
  Explore all tracks, badges, interview invites and the next action on every application.
- Path: gap against the target job, the one next step, a week by week plan with free resources (open in the
  browser, mark done), track link, change target job.
- Prove: interactive challenge (order, connect a flow, predict a number or date, fix a line or cell, explain
  by voice or text, set the knobs of a build), AI interview, Sandbox, quick quiz (multiple choice and short
  coding items), quick check per skill.
- Sandbox and tracks: job simulations (sort cards into buckets by tap or drag, set a slider on an instrument),
  workplace cases, track pathway with Read, Watch, Sandbox and Checkpoint nodes, join or switch role.
- AI interview: pick Anna, Sarah or Lucas, length and style; the interviewer speaks (`/api/tts`), you answer
  by voice (recorded as 16 kHz WAV, sent to `/api/stt`, editable) or by typing; debrief with score, rubric,
  tips, what changed and XP.
- Jobs: invites to apply, your applications, open jobs with search and apply (asks for resume text if needed).
- Applications: status tracker, next action, pick an interview slot or ask for another time, accept or decline
  an offer, employer feedback with skill gaps and a learning path, proof report, message thread with reply,
  withdraw, apply again. Inbox with unread badge on the bell.
- Proof: signed credential with QR and 9-digit code, share, verify any code, feedback summary (coach),
  evidence, integrity, history.
- Me: target job, language, weekly hours, connection, consents, identity check status, leaderboard
  visibility, theme, log out. Leaderboard screen.
- English, Hindi and Kannada everywhere (`lib/i18n.dart`, `lib/strings.dart`); light and dark Marker theme.

## Patchy network

- Every request has a timeout; GETs retry once and fall back to the last copy saved on the phone
  (shared_preferences), with an "Offline" strip at the top.
- Interactive challenge answers made offline are queued on the phone and sent every 8 s and on resume.
- The live demo backend keeps its database per server instance, so a token can vanish between requests.
  The app keeps the username and PIN on the device and silently logs in again once on a 401, then retries.
  Log out clears them.

## Layout

```
lib/
  main.dart        app root, theme mode, login or shell
  api.dart         HTTP client, API_BASE / WEB_BASE
  state.dart       session, language, theme, tab, data version
  theme.dart       design tokens, Material 3 themes, fonts
  i18n.dart        EN / HI / KN strings
  nav.dart         skill sheet, challenge, lesson, next-step routing
  strings.dart     EN / HI / KN strings for the newer screens
  screens/         login, shell, home, path, prove, proof, me, track, read, watch, sandbox,
                   interactive, challenge (quick quiz), interview, jobs, applications, inbox,
                   feedback, rank, verify, lesson
  services/        offline answer queue, voice (record, speech to text, interviewer voice)
  widgets/         common, stamp logo, tracks, tasks, item view, voice input, skill sheet,
                   delta, next step, guide
```
