# HireUp architecture

How HireUp is built, how data moves, and where the limits are. Scoring details are in [SCORING.md](SCORING.md), integrity in [ANTI_CHEAT.md](ANTI_CHEAT.md), endpoints in [API.md](API.md) (older, partial).

## 1. Stack

| Layer | Choice | Where |
|---|---|---|
| Web app | Next.js 16 (App Router), React 19, installable PWA with a service worker | `frontend/` |
| API | FastAPI (Python 3.12 in CI) | `backend/app/`, entry `index.py` on Vercel |
| Database | SQLite locally; Postgres (Supabase) when `DATABASE_URL` is set, through psycopg with prepared statements off so the Supabase pooler works | `backend/app/db.py` |
| Accounts | Supabase Auth (email) verified on the server with JWKS, or handle and PIN (PBKDF2, 120,000 rounds); demo tokens are stateless HMAC signed | `supa.py`, `auth.py`, `accounts.py` |
| AI text | Gemini (default) or OpenAI, optional; 8 s cap, 45 s breaker, rule-based fallback | `llm.py` |
| Speech to text | Browser Web Speech API; server STT through Gemini; live streaming STT through a Sarvam WebSocket proxy (in progress, needs a key, off on Vercel) | `components/voice.js`, `llm.py`, `stt_stream.py` |
| Text to speech | edge-tts neural voices (en-IN, hi-IN, kn-IN), then OpenAI or Gemini TTS if a key is set, then the browser voice | `llm.py` |
| Avatar | Simli real-time avatar (short-lived token from the API); drawn avatar without a key | `main.py`, `simli-client` |
| On-device vision | MediaPipe Tasks Vision in the browser (face, phone detection); no video leaves the device | `components/integrity/useIntegrity.js` |
| Signing | Ed25519 (Python `cryptography`), verified in the browser with WebCrypto | `credential.py`, `frontend/src/lib/verify.js` |
| Project checks | GitHub REST API, 24 h cache in the database | `claims.py` |
| Monitoring | Sentry (no personal data, scrubbed), JSON logs, request ids, rate limits | `backend/app/ops/`, `security.py` |
| Hosting | Vercel: one project for the web app, one for the API | `frontend/.vercel`, `.vercel` |
| Android | Flutter WebView shell, package `com.hireup.app` | `mobile/` |

## 2. Components

```mermaid
flowchart LR
  subgraph Device["Learner or recruiter device"]
    WEB["Next.js web app (PWA)<br/>en / hi / kn"]
    APK["Android app<br/>Flutter WebView"] --> WEB
    WEB --> SW["Service worker<br/>offline cache"]
    WEB --> Q["Integrity queue<br/>localStorage, batched"]
    WEB --> MP["MediaPipe in browser<br/>face, phone"]
    WEB --> WC["WebCrypto<br/>Ed25519 verify"]
  end

  subgraph API["FastAPI on Vercel"]
    AUTH["accounts / auth / supa"]
    RES["resume_parse / claims / proof"]
    ASM["assess / irt / items / paramitems"]
    INT["interview / technical / sandbox"]
    SCO["scorer / profile / gap / coach"]
    CRED["credential"]
    HIRE["jobs / hire/* / recruiter / campus"]
    INTEG["integrity"]
    LEGAL["legal / retention / fairness"]
    LLM["llm (optional AI)"]
  end

  DB[("SQLite or Postgres<br/>(Supabase)")]
  GH["GitHub API"]
  AI["Gemini or OpenAI"]
  SV["Sarvam STT"]
  SIM["Simli avatar"]
  TTS["edge-tts voices"]
  SUPA["Supabase Auth"]

  WEB <-->|"/api JSON"| API
  Q -->|batches| INTEG
  RES --> GH
  LLM --> AI
  INT --> LLM
  SCO --> LLM
  RES --> LLM
  INT --> SV
  INT --> SIM
  LLM --> TTS
  AUTH --> SUPA
  API --> DB
  VER["Employer, no login"] -->|"/verify?code="| WEB
```

## 3. Data model overview

Tables are created in `backend/app/db.py` and `backend/app/hire/schema.py`, plus a few module tables. The main ones:

| Area | Tables | Purpose |
|---|---|---|
| Learning core | `learners`, `sessions`, `responses`, `evidence` | Learner profile; assessment state (secret answers stay here); each answer with difficulty and timing; append-only evidence per skill |
| Credentials | `credentials`, `cred_codes` | Signed JSON, hash, previous hash, revoked flag; 9 digit verify codes |
| Accounts and consent | `users`, `tokens`, `auth_identities`, `consent_records`, `consents`, `data_requests` | Logins; consent per purpose and version; access, correction and erasure requests |
| Resume and projects | `resumes`, `projects`, `gh_cache` | Parsed claims; project checks; cached GitHub answers |
| Interviews | `interviews`, `app_interviews`, `tech_rounds`, `tech_snaps` | AI interview and technical round state; low-res snapshots (deleted after 30 days) |
| Hiring | `orgs`, `org_members`, `job_specs`, `jobs`, `applications`, `app_snapshots`, `app_events`, `aliases`, `reveals`, `offers`, `rejections`, `schedules`, `slots`, `messages`, `scorecards`, `comments`, `pools`, `searches`, `drives`, `drive_students`, `audit_log` | Org jobs, blind aliases, logged reveals, the full pipeline, campus drives, audit |
| Integrity | `integrity_sessions`, `integrity_events`, `integrity_batches`, `integrity_reviews`, `integrity_appeals` | Event log, idempotent batches, reviewer decisions, learner appeals |
| Identity | `identity_templates`, `identity_checks` | Face template and checks (deleted after 365 days unused and 180 days) |
| Engagement | `xp_events`, `league_state`, `league_members`, `league_weeks`, `follows`, `social_*` | Effort XP (never used for levels), leagues, feed |
| Legal and ops | `grievances`, `notify_outbox`, `notify_prefs`, `org_webhooks`, `webhook_deliveries` | Grievance tickets, message outbox, ATS webhooks |

Rules: evidence is append only; secret answers never leave `sessions`; college, marks and gender exist only in the fictional kit data for the fairness report and never reach the scorer, ranking or credential. The older ER diagram is in [DATA_MODEL.md](DATA_MODEL.md).

## 4. Key flows

### 4.1 Resume upload to claims check

```mermaid
sequenceDiagram
  participant L as Learner
  participant W as Web app
  participant A as API
  participant G as GitHub
  participant AI as AI (optional)
  L->>W: upload resume (PDF, DOCX, text)
  W->>A: POST /api/learners/{lid}/resume
  A->>A: rules parser: skills, projects, certificates, links
  A-->>AI: only for scans or photos, if a key is set
  A-->>W: claims list, every item "claimed, not proven"
  L->>W: confirm claims
  W->>A: POST /resume/confirm
  par project checks
    A->>G: repo, commits, contributors, languages, README, tests
    G-->>A: answers (cached 24 h)
    A->>A: 13 checks, score 0 to 100, band
  and skill checks
    W->>A: POST /api/assess/claims/start
    A->>A: prior at the claimed level, short adaptive check per skill
  end
  A-->>W: per claim: met, not met, unsure, with the why
  W->>A: GET /claims/verified
```

### 4.2 Adaptive test

```mermaid
sequenceDiagram
  participant L as Learner
  participant W as Web app
  participant A as API (assess, irt)
  W->>A: POST /api/assess/start (skill, language)
  loop until SE <= 0.5 per skill, or item caps
    A->>A: pick skill, then item with max information (Rasch), fresh variant
    A-->>W: item, no answer key
    L->>W: answer (tap, type or speak)
    W->>A: POST /{sid}/answer (+ timing)
    A->>A: check on server, update ability (EAP on a grid)
  end
  A->>A: ability to level, recall-only cap at 2, thin evidence cap
  A-->>W: level per skill with why (items, ability band, hardest item)
  W->>A: POST /finish, evidence written
```

### 4.3 AI interview

```mermaid
sequenceDiagram
  participant L as Learner
  participant W as Web app
  participant A as API (interview)
  participant V as Voices and avatar
  W->>A: POST /api/interview/start (persona, length, language)
  A-->>W: first question
  W->>V: speak (edge-tts or browser voice), avatar if Simli key
  loop 4, 7 or 10 turns
    L->>W: speak or type
    W->>A: POST /{iid}/answer (transcript)
    A->>A: rubric score 0 to 4; follow-up asks for own example (max 2 per topic)
    A-->>W: next question (AI move capped at 6 s, else rules)
  end
  W->>A: POST /{iid}/finish
  A->>A: evidence at level = rubric score; integrity grade kept separate
  A-->>W: report with quoted reasons
```

### 4.4 Credential issue and verify

```mermaid
sequenceDiagram
  participant L as Learner
  participant A as API (credential)
  participant E as Employer browser
  L->>A: POST /api/learners/{lid}/credential
  A->>A: build W3C VC shaped JSON, no college, marks, gender or tier
  A->>A: previousCredential = hash of last credential
  A->>A: Ed25519 sign canonical JSON, store, make 9 digit code
  A-->>L: credential, QR (/verify?code=...&c=packed credential)
  E->>E: open /verify, read the packed credential from the QR
  E->>E: verify Ed25519 with WebCrypto in the browser
  E->>A: GET /api/verify/code/{code} (or POST /api/verify)
  A-->>E: schema, no identity, issuer, signature, expiry, revoked, evidence, chain
```

### 4.5 Recruiter screening

```mermaid
sequenceDiagram
  participant R as Recruiter
  participant A as API (jobs, hire)
  participant L as Learner
  R->>A: post job (skills, levels, must-haves)
  L->>A: apply
  A->>A: proof score = skills 50, projects 25, interview 15, certificates 10
  A->>A: recommendation (shortlist, review, not yet), must-have cap, trust score
  A-->>R: blind list (K-codes), best proof first, reasons
  R->>A: move stage, or reveal name (reason, logged, learner told)
  R->>A: reject with reason
  A-->>L: reason and the skill it names, roadmap updated
```

## 5. Deployment

| Piece | How |
|---|---|
| Web app | Vercel project for `frontend/`. `/api` is rewritten to `BACKEND_URL`. Strict CSP, HSTS, no framing. |
| API | Vercel project at the repo root; `index.py` imports `app.main:app`. `.vercelignore` keeps the web app, tests, keys, docs and databases out. No `vercel.json`. |
| Startup | Create tables, check auth config, load or create the signing key, seed the fictional kit if `learners` is empty, then pin the demo data. |
| Database | Set `DATABASE_URL` to the Supabase Postgres URI (Session pooler if the network has no IPv6). Without it each instance uses SQLite in `/tmp`. |
| Signing key | Set `ISSUER_KEY_PEM` so every instance signs with the same key. Set `HIRE_ALIAS_SECRET` for stable blind codes. |
| CI | GitHub Actions: Python 3.12 and Node 22, no secrets, offline AI. |
| Android | `mobile/`, Flutter, points at the live site (override with `--dart-define=SITE=`). |

Live: web https://proofpath-puce.vercel.app, API https://proofpath-api-gamma.vercel.app.

## 6. Known limits

- **SQLite per instance on Vercel.** Without `DATABASE_URL`, each serverless instance has its own SQLite file in `/tmp`, re-seeded when empty. Data written on one instance is not seen by another. Demo login tokens are signed and stateless for this reason. A shared database needs the Supabase pooler URL.
- **Signing key per instance.** Without `ISSUER_KEY_PEM`, each instance makes its own key, so a credential issued on one instance fails the issuer check on another. When the packed credential is small enough (under 1800 characters), the QR carries it, so a scan still verifies in the browser.
- **Rate limits are per process** (in-memory buckets). A shared limit would need Redis or a database table.
- **Streaming speech to text is off on Vercel** (WebSockets); the browser voice and `POST /api/stt` remain.
- **Retention job is not scheduled.** `/api/legal/cron` exists, but no cron is configured.
- **Python code is not re-run on the server** in the technical round unless `TECH_VERIFY_PY=1` on Linux; results are marked "client reported".
- **Item difficulties** come from the organisers' kit or are expert-set; they are not calibrated on real learners.
- **Android release builds** are signed with the debug key; WebView has no screen sharing.

## 7. Repo layout

```
backend/app/        FastAPI modules (assess, irt, claims, proof, jobs, interview, credential, integrity, ...)
backend/app/hire/   recruiter and placement cell (orgs, jobs, dossier, pipeline, talent, campus, comms)
backend/app/ops/    health, logs, Sentry, rate limit
backend/tests/      pytest suite
backend/scripts/    eval_report.py (RESULTS.md), reset_demo.py
frontend/src/app/   Next.js routes (/l learner, /r recruiter, /verify, /fairness, ...)
frontend/src/components/  quiz, integrity, recruit, technical, ...
frontend/src/lib/   api client, i18n (en, hi, kn), verify.js
mobile/             Flutter WebView app
ps3_mock_kit/       organisers' fictional data, read only
dist/               demo resumes and Android APK
```
