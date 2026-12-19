# ProofPath: master plan

CodeBharat 2026, PS 3 "The Unproven Talent". This file = what we build, why, who, when. Read fully before coding.

Docs: [Architecture](docs/ARCHITECTURE.md) | [API contract](docs/API.md) | [Data model](docs/DATA_MODEL.md) | [Task board](docs/TASKS.md) | [Contributing](CONTRIBUTING.md)

---

## 1. The idea in 30 seconds

**Problem:** Asha (Tier 3 college, basic phone, thinks in Kannada) built a real app. Mr Rao (recruiter, 300 resumes) filters by college name and never sees it. Degrees look identical, marks reward memory, claims can't be checked fast.

**Solution:** ProofPath gives Asha a 20 minute adaptive challenge (code + case question, text or voice, in her language). It turns what she DID into a skill level with the reason shown, a signed credential Mr Rao verifies by scanning a QR in seconds, and a week by week plan to close her gap for the job.

**Not a quiz app:** questions adapt to ability, code questions get fresh numbers each time, open tasks are scored for thinking on a rubric with quoted evidence, and the proof is cryptographically signed.

## 2. PS requirement -> what we build -> proof

| PS line | Our feature | Where | Proof at demo |
|---|---|---|---|
| Adaptive challenge that reveals skill, not memory | Rasch IRT test, next item by max information, fresh code variants, open tasks (case, explain, debug, bug report, project) | `irt.py`, `items.py`, `assess.py` | Two learners get different next items; same item shows different numbers on reload |
| English + at least one Indian language | Full UI + items + tasks in EN, HI, KN; voice in hi-IN, kn-IN | `i18n.js`, `items.py` | Run whole journey in Kannada |
| Voice explanation | Browser speech to text, then same scorer | `Assess.jsx` Mic | Speak a Hindi answer, see it scored |
| Map the gap vs chosen role | Role requirements + prerequisite graph | `gap.py` | J04 QA Tester gap table |
| Week by week roadmap, free resources | Packer by hours/week, language, data use, checkpoints | `gap.py` | Patchy Kannada learner gets low data Kannada items |
| Tamper resistant credential, verify in seconds | Ed25519 signed JSON, QR, browser + server check, hash chain | `credential.py`, `Verify.jsx` | Scan QR: green. Edit one level: red |
| Independent of college or marks | Credential, scorer, ranking never see college/marks/gender | all | Open credential JSON: no college field |
| Recruiter discovers by proven ability | Need text -> skills, blind ranked list | `recruiter.py`, `Recruiter.jsx` | Kit query Q1 to Q6 |
| Profile grows over time | Credential chain = history, growth on profile + recruiter card | `credential.py`, `seed.py` | Mock learner with 2 snapshots shows level up |
| Low end phones, patchy net | PWA, 70 KB JS gzip, no images, items under 1 KB, offline shell | `frontend/` | Chrome "Slow 3G" throttle |
| Against cheating | Fresh variants, keys never sent, time/paste/tab flags, signed proof | `assess.py` | Integrity flags shown on result |
| Against bias | Blind scoring, probe pairs equal, agreement by language, item DIF | `fairness.py` | Fairness page: all spreads 0 |
| Explainable scoring | Every level lists evidence: items, ability, band, rubric quotes | `profile.py`, `Results.jsx` | Tap a skill: see why |
| Justify algorithm choices | Table in ARCHITECTURE.md section 4 | docs | Slide 5 |
| Mock data only | `ps3_mock_kit/` | | README |
| NOT a plain quiz / chatbot | Adaptive + performance tasks + signed verification | | Judges see the loop |

## 3. Do we train a model?

No. Not required (PS: "suggested, not mandatory"), and 22 labelled answers would overfit.
- Adaptive test: Rasch with kit item difficulties (can re-fit difficulties from `past_attempts.csv`, seconds on a laptop).
- Scoring: pretrained LLM (Gemini or OpenAI) + offline rubric scorer as cross check. We MEASURE agreement with human scores instead of training.
- No GPU, no AWS needed. Free tier hosting is enough for the demo.

## 4. Team and ownership

| Who | Role | Owns | First deliverable |
|---|---|---|---|
| P1 Sanskaar | Lead, backend core, integration | `main.py schemas.py db.py irt.py items.py assess.py profile.py` | Assessment loop end to end (DONE in base) |
| P2 | AI scoring, fairness, recruiter | `scorer.py llm.py fairness.py recruiter.py` | Offline scorer exact agreement 36% -> 70%+ |
| P3 | Gap, roadmap, credential, seed | `gap.py credential.py seed.py` + `frontend/src/verify.js` | Topological roadmap + unassessed status |
| P4 | Frontend PWA, demo, slides | `frontend/` | Polished journey on 360 px phone |

Full checklists with "done means": [docs/TASKS.md](docs/TASKS.md).

## 5. Current status (base commit)

Working now, end to end, tested (`pytest backend/tests`):
- [x] Data loader, Rasch EAP, CAT item pick, fresh code variants, MCQ options in EN/HI/KN
- [x] Sessions, answers checked server side, integrity flags stored
- [x] 7 open tasks (P1 to P3 from kit, P4 to P7 added) in EN/HI/KN
- [x] Baseline offline scorer + Gemini/OpenAI client (needs key in `.env`)
- [x] Evidence -> level with why, recall cap at level 2
- [x] Gap + simple roadmap
- [x] Ed25519 credential, verify, chain, tamper test
- [x] Seed 120 mock learners, 2 snapshots each
- [x] Recruiter blind search (basic parse)
- [x] Fairness: probes (all spread 0), agreement (exact 0.36, within 1 = 1.0)
- [x] Frontend: all 9 screens wired to API, i18n, QR, mic, in-browser verify

Baseline numbers to beat:
| Metric | Now | Target |
|---|---|---|
| Scorer exact agreement with humans | 0.36 | 0.70 |
| Scorer within 1 level | 1.00 | 1.00 |
| Probe spread | 0 | 0 |
| JS bundle gzip | 69 KB | < 100 KB |

## 6. Milestones

### Before the event (prep, if rules allow; confirm with help desk)
| Day | Goal |
|---|---|
| D1 | Everyone runs base locally, reads PLAN + ARCHITECTURE, picks first TODO |
| D2 to D3 | P2 scorer tuning, P3 roadmap + verify page, P4 UI polish, P1 integrity panel + profile growth |
| D4 | Full rehearsal on a real cheap phone, fix, freeze |
| D5 | Slides, 2 min demo video, Scope Lock draft final |

### Phase 2 day (12 hours)
| Hours | Goal | Proof |
|---|---|---|
| 0 to 1 | Read PS, submit Scope Lock (5 Musts below) | Lock uploaded |
| 1 to 7 | Build Musts, riskiest first (scorer, credential) | Each Must demoable alone |
| 7 to 8.5 | Join, full journey | One learner end to end in Kannada |
| 8.5 to 10 | Test on phone + Slow 3G, fix | Checklist green |
| 10 to 12 | Demo video, README, submit | Uploaded |

Cut order if late: DIF chart -> LLM recruiter parsing -> voice -> service worker.

## 7. Scope Lock draft (5 Musts)

| ID | Must | How we prove it | Owner | Hrs |
|---|---|---|---|---|
| M1 | Adaptive test + one open task, EN + KN | Take in Kannada; next item changes with answers | P1 P4 | 3 |
| M2 | Explainable level per skill | Tap skill: evidence, ability band, quotes | P1 P2 | 2 |
| M3 | Gap + week by week roadmap from free resources | Role J04 plan respects hours, language, data | P3 | 2 |
| M4 | Signed credential, QR verify in seconds, tamper fails | Scan: green; edit: red | P3 P4 | 2 |
| M5 | Recruiter blind search + growth + fairness report | Q1 list with no names; probe spread 0 | P2 P4 | 2 |

Total 11 h with 1 h buffer. Should: voice, offline queue. Could: DIF chart.

## 8. Demo script (2 minutes)

1. (10 s) Asha vs Kunal: same degree, same certificate. Recruiter can't tell them apart.
2. (40 s) Asha picks Kannada, QA Tester. Answers 6 code items (show difficulty adapting), writes a bug report by voice.
3. (20 s) Results: tap "Attention to detail: 3", see quoted lines from her answer.
4. (15 s) Gap 60%, week plan in Kannada, low data.
5. (20 s) Credential QR. Mr Rao scans: Verified. Change one level: Not valid.
6. (15 s) Recruiter: "QA tester, clear bug reports": Asha is Candidate 2, no name, no college.

## 9. Risks and fallbacks

| Risk | Fallback |
|---|---|
| No internet / LLM down | Offline rubric scorer (already default) |
| Kannada speech recognition weak on phone | Typing always works |
| Browser lacks Ed25519 WebCrypto | Server verify (already falls back) |
| Venue blocks ports | `next build && next start` on one port, /api rewritten to backend (BACKEND_URL) |
| Merge conflicts at hour 8 | Strict file ownership, pull every 1 to 2 hours |

## 10. What we will NOT do (say it to judges)

- No camera proctoring (hurts learners with bad phones/net).
- No real job applications, payments or real personal data.
- Not every role in India: 8 entry roles from the kit.
- We do not claim zero bias. We show the checks we run and their results.
