# ProofPath mobile (Flutter)

Learner app for ProofPath. Prove skills with adaptive tasks, see your level and the evidence behind it, follow a week-by-week path to a target job, re-prove after lessons, and share an Ed25519-signed credential by QR.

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

Build a debug APK:

```bash
flutter build apk --debug
# output: build/app/outputs/flutter-apk/app-debug.apk
```

| Define | Default | Used for |
| --- | --- | --- |
| `API_BASE` | `https://proofpath-api-livid.vercel.app` | every API call (`/api/...`) |
| `WEB_BASE` | `https://proofpath-chi.vercel.app` | verify link inside the credential QR |

## Demo logins

| Role | Username | PIN |
| --- | --- | --- |
| Learner | `asha` | `1234` |
| Recruiter | `rao` | `1234` (recruiter tools are on the web app; the mobile app is learner only) |

The login screen also has a "Try a demo account" button that signs in as `asha`.

## Screens

- Login: username and PIN, token kept in shared_preferences.
- Home: next-step card, readiness ring, streak, skill chips with level dots, recruiter signals, recent proof, credential card.
- Path: week-by-week plan with done ticks and a checkpoint re-prove.
- Prove: full challenge, quick 3 minute re-prove per skill.
- Proof: signed credential with QR (works offline when the credential is small enough), share, evidence, integrity, history.
- Me: language (English, Hindi, Kannada), light or dark theme, how it works, log out.
- Skill sheet (tap any skill): level vs need, why with quote, tips, lessons, re-prove.
- Challenge (full screen): parsons, spot, bugline, predict output, multiple choice, written answer, then "What changed".
- Lesson: study timer, mark done, re-prove offer.
- First-run guide in 5 steps, reopened from the help icon.

## Layout

```
lib/
  main.dart        app root, theme mode, login or shell
  api.dart         HTTP client, API_BASE / WEB_BASE
  state.dart       session, language, theme, tab, data version
  theme.dart       design tokens, Material 3 themes, fonts
  i18n.dart        EN / HI / KN strings
  nav.dart         skill sheet, challenge, lesson, next-step routing
  screens/         login, shell, home, path, prove, proof, me, challenge, lesson
  widgets/         common, stamp logo, skill sheet, item view, delta, next step, guide
```
