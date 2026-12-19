# ProofPath: team plan (Phase 2, 12 hours)

## One line
Asha (Tier 3, basic phone, thinks in Kannada) proves what she can DO in 20 minutes, gets a signed credential Mr Rao can verify in 10 seconds, and a week-by-week path to the job.

## Slice (say this to judges)
- User: Tier 3 / self-taught learner on a basic phone, English, Hindi or Kannada.
- Job: 8 entry roles from the kit (dev, web, data, QA, IT support, customer support, BA, backend).
- NOT doing: real proctoring by camera, real job applications, payments, any real personal data.

## How it maps to our Phase 1 idea
| Phase 1 note | What we build |
|---|---|
| AI based interviews | Open tasks (case, explain, project, bug report) answered by text or voice, scored on the kit rubric by an LLM + offline rubric scorer, with quoted evidence |
| Playground based learning | Code tasks: predict output, debug a snippet, fresh numbers every time |
| Anti-cheating and authenticity | Fresh variants, timing flags, paste/tab flags, Ed25519 signed + hash-chained credential |
| Pain points: proxy, cheating, referrals, not too strict | Blind scoring (no name/college sent to scorer), no camera, works on patchy net |

## Five Musts (Scope Lock draft)
| ID | Must | Proof for judges | Owner |
|---|---|---|---|
| M1 | Adaptive assessment in EN + HI/KN (code items + 1 open task, text or voice) | Take test in Kannada on a phone-sized screen; difficulty changes after each answer | P1 + P4 |
| M2 | Explainable level per skill | Click any skill: see items, ability estimate, rubric points and quoted lines that gave the level | P2 |
| M3 | Gap map + week-by-week roadmap from free resources | Pick role J04, see gaps and plan that fits learner's hours/language/data | P3 |
| M4 | Signed credential verifiable in seconds | Scan QR, see "Verified"; edit one level in JSON, see "Tampered" | P3 |
| M5 | Recruiter blind search + growth + fairness report | Run kit query Q1, ranked list with no names/colleges; probe pairs show 0 score gap | P2 + P4 |

Should: voice answers via browser speech, offline answer queue. Could: LLM parsing of recruiter needs, item bias (DIF) chart.

## Who does what (4 people)
Each person owns folders. Talk through the API contract (`backend/app/main.py` routes), not by editing each other's files.

### P1: Lead / backend core (Sanskaar)
- `backend/app/irt.py`, `items.py`, `assess.py`, `db.py`, `main.py`
- Adaptive test loop, sessions, anti-cheat flags, API contract, integration, final demo run.

### P2: AI scoring + fairness
- `backend/app/scorer.py`, `llm.py`, `fairness.py`, `recruiter.py`
- Offline rubric scorer (EN/HI/KN keyword + structure), Gemini/OpenAI scorer, compare vs `sample_answers.csv` human scores, probe pair test, blind recruiter ranking.
- Proof numbers: exact / within-1 agreement with humans, probe spread = 0.

### P3: Gap, roadmap, credential
- `backend/app/gap.py`, `credential.py`, `seed.py`
- Prereq graph, gap list, roadmap packer (hours/week, language, data use), Ed25519 sign + verify, hash chain for growth, QR.

### P4: Frontend PWA + pitch
- `frontend/` (React + Vite): language picker, test screen, results with "why", roadmap, credential + QR, verify page, recruiter view, fairness page.
- Mobile first (360px wide), small bundle, i18n EN/HI/KN, service worker.
- Also owns slides + 2 min demo video.

## Git rules
- Branch per person: `p2-scorer`, `p3-credential`, `p4-frontend`. PR into `main`, lead merges.
- Pull `main` every 1-2 hours. Never commit `.env`, keys, `.venv`, `node_modules`, `.claude`.
- Commit small, clear messages.

## 12 hour clock
| Hours | All | Proof at end |
|---|---|---|
| 0-1 | Read PS, Scope Lock submit, contract check | Lock uploaded |
| 1-4 | Each builds own Must, backend runs with stubs | Each module unit tested |
| 4-7 | Join: test -> score -> level -> gap -> credential | One learner end to end |
| 7-9 | Recruiter, fairness, voice, i18n polish | Q1 query + probe report |
| 9-10.5 | Fix breaks, test on a real cheap phone, slow 3G throttle | Demo works offline-ish |
| 10.5-12 | Demo video, README, submission | Uploaded |

Cut order if late: DIF chart, LLM recruiter parsing, voice, service worker.

## Run locally
```
python -m venv .venv && .venv/Scripts/pip install -r backend/requirements.txt
.venv/Scripts/uvicorn app.main:app --reload --app-dir backend
cd frontend && npm i && npm run dev
```
Copy `.env.example` to `.env`, add `GEMINI_API_KEY` or `OPENAI_API_KEY` (optional, offline scorer works without).
