# HireUp for Android (Flutter)

The Android app is the HireUp website in a native shell, so every feature of the site works the same on the phone:
AI video interview (camera, talking avatar over WebRTC, mic, proctoring), feed, leaderboards, resume upload, technical round,
credentials and the recruiter side. It opens https://proofpath-puce.vercel.app/ and the site routes to /login when needed.

## What the shell adds

- Camera and microphone: Android runtime permission first, then the WebView grant (getUserMedia, WebRTC).
- Autoplay of the interviewer voice and avatar without a tap.
- File chooser for resume upload (PDF, DOCX, images; camera capture once camera permission is granted).
- Downloads: files the site builds in the page (credential PDF, exports) are saved to Downloads with an Open action;
  http downloads go to the system DownloadManager. window.print opens the Android print dialog (save as PDF).
- Cookies and local storage persist, so login survives restarts.
- Back button walks web history, then asks before exiting. Pull to refresh. Progress bar. Native offline screen with Retry.
- External links (WhatsApp share, mailto, other domains) open outside the app. Fullscreen and any orientation.
- Dark launcher icon and splash (#0A0A0B background, #D97757 mark).

## Limits inside Android WebView

- Screen sharing (getDisplayMedia) does not exist in Android WebView. The shell hides it so the technical round shows
  its own "this device cannot share its screen" message, which is noted and not held against the candidate.

## Build

```bash
cd mobile
flutter pub get
flutter build apk --release --split-per-abi   # app-arm64-v8a-release.apk, app-armeabi-v7a-release.apk, app-x86_64-release.apk
flutter build apk --release                   # app-release.apk (universal)
cd android && ./gradlew --stop                # free memory after building
```

Point the app at another deployment with `--dart-define=SITE=https://your-site.example`.

Release builds are signed with the debug key until a release keystore is added.
`packages/flutter_inappwebview_android` is a vendored copy patched for Android Gradle Plugin 9 (see HIREUP_PATCH.txt there).
