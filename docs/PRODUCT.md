# HireUp product guide

Every feature by user, what it does, where it lives and how real it is. Checked against `frontend/src/app` (routes) and `backend/app` (logic).

**Status key**

| Status | Meaning |
|---|---|
| Live | Real logic runs on real input. |
| Live (seeded) | Real logic, but a fresh deploy shows mock content (the organisers' fictional kit, demo orgs, mock feed posts). |
| Partial | Works, but part of it needs a provider key or is limited. |
| Simulated | Built on mock data or a pinned snapshot by design. |
| In progress | Code exists in the working tree, not yet committed. |

**AI and keys.** Everything core runs with no keys: rule-based scoring, resume parsing, coach, interview questions, and free neural voices (edge-tts) or the browser voice. Every AI call has an 8 second cap and a 45 second breaker, then falls back to rules (`llm.py`).

| Key | Turns on |
|---|---|
| `GEMINI_API_KEY` or `OPENAI_API_KEY` | AI wording, second-opinion scoring, AI resume reader for scans and photos, server speech to text (`POST /api/stt`, Gemini) |
| `SARVAM_API_KEY` | Live streaming speech to text (off on Vercel) |
| `SIMLI_API_KEY` | Real-time talking avatar in the interview (otherwise a drawn avatar) |
| Supabase URL and keys | Email sign in (otherwise handle and PIN) |
| Resend or SMTP, WhatsApp, MSG91 | Email, WhatsApp and SMS sending (otherwise in-app only) |
| `ISSUER_KEY_PEM` | One stable credential signing key across server instances |

---

## 1. Learner

| Feature | What it does | Route | Main backend | Status |
|---|---|---|---|---|
| Sign up and log in | Handle and PIN, or email through Supabase; password reset | `/login`, `/auth/callback`, `/reset-password` | `accounts.py`, `auth.py`, `supa.py` | Live |
| Onboarding | Role, name, language, target job | `/onboarding` | `POST /api/auth/onboard` | Live |
| Home and next step | One next action from a rule list (prove, learn, re-prove, interview, sign, share) | `/l` | `journey.py` | Live |
| Resume upload and claims | Reads PDF, DOCX or text into claims: skills, projects, certificates, links. Nothing parsed is treated as proof | `/l/resume` | `resume_api.py`, `resume_parse.py` | Live (AI reader for scans needs a key) |
| Claims check (3 minute checks) | Each claimed skill becomes "claimed, not proven" and gets a short adaptive check at the claimed level | `/l/resume/check` | `POST /api/assess/claims/start`, `claims.py`, `assess.py` | Live |
| Resume verified | Outcome per claim, the evidence behind it, what an employer can check | `/l/resume/verified` | `GET /api/learners/{lid}/claims/verified` | Live |
| Project checks and defence | GitHub repo checks (13 checks) and link checks; then 3 questions about the learner's own code | `/l/resume` | `claims.py`, `proof.py`, `/api/projects/{pid}/defense/*` | Live (GitHub API, 24 h cache) |
| Certificate checks | Upload or link; reads issuer, name, verify link, edit signs, reuse across accounts | `/l/resume` | `proof.py` | Live |
| Adaptive challenge | Rasch IRT test with fresh variants, interactive items (predict output, Parsons, spot the bug, sliders), open tasks, text or voice | `/l/challenge` | `assess.py`, `irt.py`, `items.py`, `interactive.py` | Live |
| Spoken quiz questions | The interviewer reads the question and options aloud; A B C D buttons; captions on request; one replay; watermark; blur when focus is lost | `/l/challenge`, `/l/resume/check` | `frontend/src/components/quiz/` | Live (committed in `b22e83d`) |
| Per-learner templates, "why not" follow-ups, personal questions | Numbers seeded per learner and session; "Why is X not the right answer?" probes that lower confidence, never the score; questions from the learner's own projects | `/l/challenge` | `paramitems.py`, `probes.py`, `personal.py` | Live (landed in `41f76f9`) |
| Streaming speech to text | Live transcript through Sarvam while speaking | `/l/interview` | `stt_stream.py` | In progress (needs a key, off on Vercel) |
| AI video interview | Persona interviewer, 4, 7 or 10 turns, up to 2 follow-ups per topic asking for the learner's own example; voice or typing; report | `/l/interview`, `/report/interview` | `interview.py`, `/api/tts`, `/api/stt`, `/api/avatar/*` | Live (avatar, streaming speech and AI wording are add-ons) |
| Technical round | Coding, logic or circuit task; hidden tests re-run on the server; follow-up questions about the learner's own code | `/l/technical` | `technical.py`, `hire/techround.py`, `sandbox.py` | Partial: JS is re-run on the server; Python only with `TECH_VERIFY_PY=1` on Linux, otherwise marked "client reported" |
| Prove hub | All ways to create evidence in one place | `/l/prove` | `journey.py` | Live |
| Job simulations (sandbox) | Spot the error, Parsons and numeric work tasks with fresh numbers | `/l/sandbox` | `simitems.py`, `tracks.py` | Live (fictional content by design) |
| Experiment lab | Circuit, titration and spring simulator, saved experiments, an assistant that answers from computed facts (blocked in assessed mode) | `/l/canvas` | `canvas.py`, `canvas_lab.py` | Live |
| Learn | Code trace playground, tracks, lessons, notes for 76 skills, free videos and links | `/l/learn`, `/l/track`, `/l/lesson`, `/l/read`, `/l/watch` | `labs.py`, `learn.py`, `tracks.py` | Live |
| Gap map and roadmap | Gap against the target job in prerequisite order; week by week plan from free resources sized to hours, language and data | `/l/path` | `gap.py` | Live |
| Coach and feedback | Explainable report built from facts, each line cited; AI may only reword | `/l/feedback`, `/report/learner` | `coach.py`, `feedback.py` | Live |
| Signed credential | Ed25519 signed, hash chained, QR, 9 digit code, PDF, revoke | `/l/proof` | `credential.py` | Live |
| Share | Opt-in public page and certificate PDF | `/l/me/share`, `/p/[ref]` | `share.py` | Live |
| Identity check | On-device face liveness and a stored template, to stop someone else taking the test | `/l/verify-me` | `identity.py` | Live (face processing in the browser) |
| Integrity record | Learner sees every flag from each assessed session and can appeal | inside challenge, interview, technical, reports | `integrity.py` | Live |
| Jobs and applications | Browse and apply; status, slots, offer, rejection reason, withdraw | `/l/jobs`, `/l/applications`, `/report/application` | `jobs.py`, `hire/my.py` | Live (seeded jobs) |
| Inbox and slot booking | Messages from employers; no-login slot booking link built for 2G | `/l/inbox`, `/slot` | `hire/comms.py`, `hire/schedule.py` | Live |
| Notifications | Channels and language; delivery log | `/l/me/notifications` | `notify.py` | Partial: in-app always; email, WhatsApp, SMS need provider keys |
| Feed | Posts, proof posts, reactions, comments, follows, reports | `/feed`, `/l/feed` | `social.py`, `social_api.py` | Live (seeded) |
| Leaderboards and XP | Proven skill board (verified evidence only, flagged attempts left out until cleared) and separate Effort board (XP); weekly leagues Bronze to Diamond | `/l/rank` | `compete.py`, `xp.py` | Live (other players are mock learners) |
| Account and data rights | Profile, consents per purpose, export, delete | `/l/me` | `accounts.py` | Live |

## 2. Recruiter

| Feature | What it does | Route | Main backend | Status |
|---|---|---|---|---|
| Your jobs home | Counts and one next action | `/r` | `hire/home.py` | Live (seeded) |
| Jobs and pipeline | Job list, board, bulk move | `/r/jobs` | `hire/jobspec.py`, `hire/pipeline.py` | Live |
| Post a job (3 steps) | Fills skills from the title or pasted description (rules); publish, close, reopen, duplicate | `/r/jobs/new`, `/r/jobs/edit` | `hire/assist.py` | Live (no plan limits) |
| Applicants | Blind list ranked by proof score, groups, Move to, compare, CSV | `/r/job` | `jobs.py` `screen` | Live |
| Applicant dossier | Summary card with proof sentence and top reasons; tabs Resume, Proof, Interview, Technical, Trust, Growth, Activity, Team; reveal name with a reason | `/r/applicant`, `/report/resume` | `hire/dossier.py`, `hire/apps.py` | Live |
| "Why not keywords?" | Shows the keyword match next to the proof rank, for contrast only | dossier | `jobs.py` | Live |
| Integrity review | Short view with medium and high events; full record on demand; mark each event fine or concern | dossier Trust, Interview, Technical tabs | `integrity.py` | Live |
| Interview, offer, reject | Slots, reminders, offer, rejection with a feedback draft the learner sees | dossier | `hire/schedule.py`, `hire/outcome.py` | Live |
| Messages and templates | Compose, preview, thread per application | `/r/me/templates` | `hire/comms.py` | Live (outside sends need keys) |
| Talent search | Blind discovery by proven ability, pools, saved searches, invite to apply; only learners who consented to discovery | `/r/talent`, `/r/talent/pool`, `/r/talent/profile` | `hire/talent.py` | Live |
| Top proven spotlight | Opt-in top proven learners as blind codes | `/r/talent` | `compete_api.py` | Live |
| Team and scorecards | Members, roles, interview kit, scorecards, comments | `/r/me/team` | `hire/team.py` | Live |
| Insights | Funnel, fairness by group, keyword vs proof, audit log | `/r/insights` | `hire/insights.py` | Live (seeded) |
| Privacy for the org | Consent counts, retention, data requests queue | `/r/me/privacy` | `hire/insights.py` | Live |
| ATS export | Signed webhooks and CSV export shaped for ATS import, blind until reveal | `/r/settings/integrations` | `ats.py`, see [ATS.md](ATS.md) | Live (fires only if a URL is set) |

## 3. Placement cell

| Feature | What it does | Route | Main backend | Status |
|---|---|---|---|---|
| Students | Skill heatmap, readiness, growth, nudges, CSV; only students who consented to share with their institution | `/r/campus` | `hire/campus.py` | Live (seeded) |
| Overview | Headline numbers, readiness spread, batch progress (no averages for small groups), drive funnel | `/r/campus/overview` | `campus_overview.py` | Live (seeded, demo account `menon`) |
| Campus drives | Employer creates a drive; the cell nominates; eligibility on skills only (CGPA and tier, if entered, carry a warning and are not used) | `/r/campus/drives` | `hire/campus.py` | Live |

## 4. Public verifier and everyone

| Feature | What it does | Route | Main backend | Status |
|---|---|---|---|---|
| Verify a credential | By 9 digit code, QR or pasted JSON; signature checked in the browser (WebCrypto) and on the server; chain and evidence fingerprints | `/verify` | `credential.py` | Live (demo code `202631031`) |
| Public profile | Opt-in profile page | `/p/[ref]` | `share.py` | Live |
| Fairness report | Probe pairs (same answer, different name, college or language), agreement with human scores by language, item bias (DIF), claimed vs proven | `/fairness` | `fairness.py` | Simulated (computed on the organisers' fictional kit) |
| How it works | How HireUp meets the brief | `/how` | none | Static |
| Privacy, terms, your data | Policies and the public retention table | `/privacy`, `/terms`, `/data` | `legal.py`, `retention.py` | Live |
| Grievance | File and track a ticket, reply within 30 days | `/grievance` | `legal.py` | Live (officer details are a draft) |
| Landing | Product page in en, hi, kn | `/` | none | Static |

## 5. Demo, ops and mobile

| Item | What it is | Status |
|---|---|---|
| One-click demo logins | Asha, Imran, Mr Rao, Dr Menon on `/login` when `DEMO_LOGIN=1` | Simulated by design |
| Demo reset | `POST /api/demo/reset` with `X-Demo-Token`, or `backend/scripts/reset_demo.py`; rebuilds the same state | Simulated by design |
| Demo resumes | 5 resumes in `dist/resumes`, screened on Rao's job; GitHub answers from a pinned snapshot; skill levels are simulated history, labelled in the app | Simulated (project checks are the real code) |
| Ops | Health, request ids, JSON logs, Sentry, rate limit | Live |
| Android app | Flutter WebView shell (`com.hireup.app`) around the live site: camera and mic, file chooser, downloads, print, offline screen, back button | Live (no native features of its own; screen sharing not available in WebView; release signed with the debug key) |

## 6. Removed

Billing (Razorpay), admin console, analytics and the impact page were removed in commit `619a407`. Jobs publish with no plan limit. Business model plans are in [PITCH.md](PITCH.md) slide 11.
