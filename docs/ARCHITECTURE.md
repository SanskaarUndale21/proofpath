# ProofPath Architecture

> Turn what a learner can DO into proof an employer can verify in seconds, and show the shortest path to a job.

## 1. Problem slice

| | |
|---|---|
| Primary user | Asha: Tier 3 final year, basic Android phone, patchy data, thinks best in Kannada |
| Secondary users | Mr Rao (recruiter, 300 resumes, needs a fast trusted signal), Dr Menon (placement officer), Imran (self-taught) |
| Root causes we attack | (1) Proxies (college, marks) stand in for ability. (2) Claims cannot be checked fast. (3) Tests reward memory and English. (4) No feedback on what to learn next. |
| We do NOT solve | Camera proctoring, real job applications, salary, real personal data, every job in India |

## 2. System overview

```mermaid
flowchart LR
  subgraph Phone["Learner phone (PWA, EN / HI / KN)"]
    UI[React UI] --> SW[Service worker<br/>offline cache + answer queue]
    UI --> STT[Browser speech to text<br/>voice answers]
  end

  subgraph API["FastAPI backend"]
    A[assess.py<br/>adaptive engine] --> IRT[irt.py<br/>Rasch EAP]
    A --> IT[items.py<br/>variants, i18n]
    A --> SC[scorer.py<br/>rubric scorer]
    SC --> LLM[llm.py<br/>Gemini / OpenAI]
    A --> PR[profile.py<br/>evidence to level]
    PR --> GAP[gap.py<br/>gap + roadmap]
    PR --> CR[credential.py<br/>Ed25519 sign + hash chain]
    PR --> RC[recruiter.py<br/>blind search]
    SC --> FA[fairness.py<br/>probes, agreement, DIF]
    DB[(SQLite)]
  end

  KIT[(ps3_mock_kit<br/>fictional data)] --> API
  UI <-->|JSON over HTTPS| API
  EMP[Employer] -->|scan QR| VER[Verify page<br/>WebCrypto check]
  VER -->|optional| CR
```

## 3. One learner journey (the demo)

```mermaid
sequenceDiagram
  participant L as Learner (Asha)
  participant UI as PWA
  participant B as Backend
  participant E as Employer (Mr Rao)
  L->>UI: pick Kannada, target role QA Tester
  UI->>B: POST /api/assess/start
  loop adaptive items (8 to 14)
    B-->>UI: next item (fresh numbers, no answer key)
    L->>UI: answer
    UI->>B: POST /answer (+ time, paste, tab flags)
    B->>B: update ability (EAP), pick most informative item
  end
  B-->>UI: open task (bug report / case) in Kannada
  L->>UI: type or speak answer
  UI->>B: POST /task (text only, no name, no college)
  B->>B: rubric score + quoted evidence (LLM + offline cross check)
  B-->>UI: levels per skill + WHY
  UI->>B: GET roadmap
  B-->>UI: gaps + week by week plan (free, Kannada, low data)
  UI->>B: POST credential
  B-->>UI: signed credential + QR
  E->>UI: scan QR, open verify page
  UI->>UI: verify Ed25519 signature in browser
  UI-->>E: Verified, issued by ProofPath, levels + evidence
```

## 4. Components and algorithm choices (with why)

| Component | Choice | Why (judges ask this) | Rejected |
|---|---|---|---|
| Adaptive test | Rasch 1PL IRT, EAP ability on a grid, next item = max Fisher information | Kit gives one difficulty per item and about 40 answers per item, too little to fit 2PL. Rasch is explainable: chance depends only on ability minus difficulty | Fixed quiz (rewards memory, wastes time), 2PL/3PL (unstable on small data) |
| Item anti-cheat | Code items regenerated with fresh numbers, same structure | Answers can't be shared or memorised; difficulty stays comparable | Camera proctoring (needs good phone + data, excludes Asha) |
| Open answers | Kit rubric 0 to 4, scored by LLM with quoted evidence, cross checked by an offline rubric scorer; disagreement of 2+ goes to human review | Tests thinking, not recall; works in Hindi and Kannada; explainable | LLM only (unexplainable, drifts), keyword only (gameable) |
| Voice | Browser Web Speech API (hi-IN, kn-IN, en-IN), transcript then same scorer | Zero server cost, works on Android Chrome | Server ASR (cost, upload size on patchy net) |
| Skill level | Evidence combiner: item ability to level via fixed cut points; open task score maps to the same 0 to 4 scale; recall-only evidence capped at level 2 | levels.md says a level needs observed work. Every level shows its evidence | Self rating, marks |
| Gap map | Role requirements + prerequisite graph from taxonomy (topological order) | Learn Python before Data structures | Flat list |
| Roadmap | Greedy packer: per gap step pick resource by (skill, level reached, language, data use), fill weekly minutes, add proof checkpoint each week | Fits Asha's hours, language and data plan. Every pick has a reason | Black box recommender (no data to train on) |
| Credential | JSON credential (W3C VC shaped), canonical JSON, Ed25519 signature, QR to verify URL, previous credential hash (chain) | Verify in seconds, offline in browser; any edit breaks signature; chain shows growth and blocks silent rewrites | Blockchain (slow, costly, not needed), PDF certificate (easy to fake) |
| Recruiter | Parse need into skills + language, rank by proven level and confidence, blind by default (no name, gender, college, marks) | Removes proxies at the first screen | Keyword resume match |
| Fairness | Probe pairs (same answer, different name/college/language) must get equal score; scorer vs human agreement by language; item DIF by college tier; scorer never receives identity | PS asks for bias handling with evidence | "AI is unbiased" claim |
| Offline / low end | PWA, app shell cached, answers queued in localStorage and synced, item payload under 1 KB, no images, no video | 53 of 120 mock learners use a basic smartphone | Native app (install friction) |

## 5. Level explanation (what "why" looks like)

```
Python: Level 3 (Strong)
  Evidence 1  adaptive code items: 9 answered, 7 correct
              ability 1.12 (+/- 0.41). Level 3 band = ability 0.9 to 1.9
              hardest solved: difficulty 1.35
  Evidence 2  debug task P6: rubric 3/4
              "len(marks) is zero so it divides by zero" -> correct cause
              "return 0 if not marks" -> fix with reason
  Integrity   no flags (median time 41 s, no paste)
```

## 6. Credential format

```json
{
  "@context": ["https://www.w3.org/ns/credentials/v2"],
  "type": ["VerifiableCredential", "SkillCredential"],
  "id": "urn:proofpath:cred:9f2c...",
  "issuer": {"id": "did:key:z6Mk...", "name": "ProofPath (demo)"},
  "validFrom": "2026-12-20T10:00:00Z",
  "credentialSubject": {
    "id": "urn:proofpath:learner:7a1e...",
    "displayName": "Asha",
    "skills": [{"skill_id": "S01", "skill": "Python", "level": 3, "evidence_hash": "sha256:..."}],
    "roleFit": {"role_id": "J04", "met": 4, "required": 5}
  },
  "previousCredential": "sha256:... or null",
  "proof": {"type": "Ed25519Signature2020", "verificationMethod": "did:key:z6Mk...", "proofValue": "base64url..."}
}
```

No college, no marks, no gender in the credential. Signature covers canonical JSON (sorted keys, no spaces, UTF-8) of everything except `proof`.

## 7. Data

- Source: `ps3_mock_kit/` (fictional). Read only. Loaded by `backend/app/data.py`.
- App data: SQLite `backend/proofpath.db` (git ignored). Tables in [DATA_MODEL.md](DATA_MODEL.md).
- Seed: the 120 mock learners get profiles from `past_attempts.csv` (2 snapshots each to show growth).

## 8. Security and integrity

| Threat | Control |
|---|---|
| Answer key leak | Keys never sent to client; code items regenerated per session |
| Answer sharing | Fresh variants; identical open answers to a public sample flagged |
| Speed / bot | Per item time; under 3 s correct flagged; flags shown, never auto fail |
| Paste / tab switch | Counted client side, sent with answer, shown in integrity panel |
| Edited credential | Ed25519 signature fails |
| Rewriting history | Each credential carries hash of previous one |
| Identity bias | Scorer and ranker get answer text and skills only |

Design rule from the handbook: anti cheat must not punish honest people with poor internet or old phones. So: flags inform, never auto reject; no camera; long timeouts.

## 9. Repo layout

```
backend/
  app/
    main.py         FastAPI routes (the contract)        P1
    schemas.py      request/response models              P1
    config.py       env settings                         P1
    db.py           SQLite                               P1
    data.py         kit loader                           P1
    irt.py          Rasch, EAP, item pick                P1
    items.py        variants, i18n, open tasks           P1
    assess.py       session state machine                P1
    profile.py      evidence -> level + why              P1/P2
    scorer.py       rubric scorer (offline + LLM)        P2
    llm.py          Gemini / OpenAI client               P2
    fairness.py     probes, agreement, DIF               P2
    recruiter.py    need parsing + blind ranking         P2
    gap.py          gap + roadmap                        P3
    credential.py   sign, verify, chain                  P3
    seed.py         profiles for mock learners           P3
  tests/
frontend/
  src/pages/        one file per screen                  P4
  src/api.js        typed calls to backend               P4
  src/i18n.js       EN / HI / KN strings                 P4
docs/               architecture, API, data model, tasks
ps3_mock_kit/       organiser data, do not edit
```

## 10. Honest limits

- Item bank is small (40 items, 25 are Python). Levels for other skills lean on open tasks.
- Offline rubric scorer is a cross check, not a replacement for human review on edge cases.
- Browser speech recognition quality for Kannada varies by phone; typing is always available.
- Fairness checks show no gap on the kit probes; that does not prove zero bias in the wild.
