# Live demo script (4 minutes)

Problem Statement 3, "The Unproven Talent". One story: Asha, a Tier 3 learner in Hubballi who thinks in Kannada and
owns a basic phone, and Mr Rao, who has 300 resumes for 3 posts. We follow her through the five scenes of the case
study and close each of the 7 places where evidence of ability is lost today.

Before you start: run [DEMO_CHECKLIST.md](DEMO_CHECKLIST.md). Demo data is pinned: `backend/scripts/reset_demo.py`
locally, or `POST /api/demo/reset` on the hosted demo, gives the exact state below every time.

| Who | Login | What is waiting |
|---|---|---|
| Asha (learner) | `asha` / `1234`, or "Try the demo as: Asha" on /login | Mid journey, target Technical support associate: 3 of 5 skills proven, Customer handling and Written communication still to learn. Interview invite on Rao's Python job (still open), a "Not now" with a reason on the support job, 3 matched jobs she has not applied to, a 7 day streak |
| Imran (self-taught) | `imran` / `1234` | No degree story: 4 of 5 QA tester skills proven, a verified test project on GitHub, no applications yet; resume upload |
| Mr Rao (recruiter) | `rao` / `1234` | "Junior software developer, Python and SQL" with 47 applicants, including the 5 resumes from `dist/resumes`, already screened |
| Dr Menon (placement cell) | `menon` / `1234` | KLE Tech placement cell: cohort, drives |

Verify code for Asha's credential: **202631031** (fixed by the reset, works logged out at `/verify?code=202631031`).

Asha's Home after a reset (numbers are fixed by `demo.story()` in the seed):
- Journey: Learn 80%, Prove 60% (3 of 5), Interview 50% (one practice interview done; Rao's invite is the next step), Apply 50% (one application in progress), Hired 0%.
- "Your skills vs the job" radar: Ticketing tools 3, Troubleshooting 2, Explaining ideas 2 (all at or above need), Customer handling 2 of 3, Written communication 1 of 3.
- Two different numbers, labelled as such: the **proof score for a job** (0 to 100, per application: 34 for Rao's Python job, shown the same on the invite, the Home dial and the application) and **total proof points** in the feed (all proven skills plus interview and project points, used for the leaderboard).
- Jobs for you: IT support executive (Kaveri, 80% ready), Customer support executive (Kaveri, 60%), Web development intern (Rao, 40%).

Open these tabs before you go on stage (all at 100% zoom, logged out):
1. `/login`
2. `/verify?code=202631031` (logged out, a private window)
3. `docs/RESULTS.md` rendered on GitHub (for questions)

## The 4 minute run

Times are cumulative. Lines in quotes are what you say; keep them short and let the screen talk.

### 0:00 to 0:20 Hook, the filter (scene 1)
- Screen: `/login`. Nothing clicked yet.
- Say: "Mr Rao has 300 resumes for 3 posts. He filters on college and marks. Asha, Tier 3, Hubballi, Kannada, a basic phone, never gets read. Her ability is real; her evidence is lost at the degree, the marks and the resume."
- Click: **Try the demo as: Asha**. Lands on her Home. A first-visit tour may open ("Step 1 of 5"): click **Skip**.
- Proves: no email, college or marks asked; the account is about what she can do. (Evidence loss: degree, marks.)

### 0:20 to 0:55 Language wall and the memorised answer (scenes 2 and 4)
- Click: language switch to **ಕನ್ನಡ** (top bar). The whole app turns Kannada.
- Click: **Prove** (or Home's next step) to open the adaptive challenge, `/l/challenge`.
- Answer one item. Point at the level and the "why this level" line under it.
- Say: "Not a quiz. Each question is picked for her level, adaptive testing, so she reaches a stable level in about 14 items instead of 30. Recall questions cap at a low level; only doing earns a high one. Every level says why."
- Proves: PS3 Assess (adaptive, Indian language, reveals skill not memory), explainable scoring. (Evidence loss: the one-day test.)

### 0:55 to 1:40 The AI interview for Rao's job (scene 2, the memorised answer)
- Click: Home, **Start the interview** (the invite from Rao's job). Language ಕನ್ನಡ is already on from the header.
- Setup screen: interviewer Anna Brooks, Length **5 min**, Answer by **Speaking** (or **Typing** if the mic is unsure), Camera **On, verified** (Off makes it practice only: fine for rehearsals, not for the live run). Start.
- If the face does not load within 8 s the room switches to the photo and the voice by itself; carry on.
- Answer the first question by voice (mic) or typing. Use a textbook line on purpose, for example: "An index is a data structure used to optimise query performance."
- Point at the follow-up: it asks for her own example. Answer with one: "In my club form the same person came twice, I added a phone number check."
- Say: "A memorised line scores 1. The follow-up asks for her own example and her own fix. The score is the thinking, not the English or the accent."
- Proves: AI evaluation with explainable criteria, speech in Kannada, anti-memorisation probes. (Evidence loss: screening, the one-day test.)

### 1:40 to 2:00 Rejection with a reason, and the path (scene 5)
- Open `/l/applications`. Under Finished: "Technical support associate", **Not selected**. Click **Read your feedback**: the reason and the skill it names.
- Click: the path link, `/l/path`. Show the week-by-week roadmap with free resources for that exact gap.
- Say: "Today she gets silence. Here she gets the reason, the gap against the role, and a free week-by-week plan to close it."
- Proves: PS3 Map the gap, roadmap. (Evidence loss: the feedback gap.)

### 2:00 to 2:20 Proof that travels (scene 3, the copied certificate)
- Switch to the private window: `/verify?code=202631031`.
- Point at: valid signature, issuer, levels with their evidence, issued and growth dates.
- Say: "Any employer checks this in seconds, without logging in, without her college name. Change one byte and the signature fails. A copied certificate cannot pass."
- Proves: PS3 Make proof portable (signed credential, verify in seconds). (Evidence loss: degree, marks, portfolio.)

### 2:20 to 3:25 Mr Rao: from 300 resumes to proof (scenes 1 and 3)
- Back in the main window: log out, **Try the demo as: Mr Rao** (Skip the tour if it opens). Open **Jobs**, "Junior software developer, Python and SQL" (47 applicants). The list is blind: codes, no names, no colleges, best proof first.
- The 5 resumes from `dist/resumes` are in the New group: proof **70** (Meera, 7 of 7 skills proven), **68** (Kiran), **57** (Aarav), then **29** with "0 of 7 skills proven" (Rohit, the keyword stuffer) and **8** (Neha, borrowed projects).
- Open the 29 card. Point at "Rank N of 47" and **Why not keywords?**: by keywords he is first of the 5 demo resumes, by proof 18th of 47. Show the projects: forks with none of his commits and a repo that does not exist.
- Open the 8 card: every project fails "Owned by the candidate" (facebook/react, tensorflow, someone else's GPU chip).
- Open the 70 card: 3 repos verified (her commits, built over days, live demos work).
- Say: "Keywords reward copying the job post. Proof rewards work. Blind by default: names and colleges stay hidden until Rao reveals. Nothing is auto-rejected; a person decides, and every flag says why."
- Proves: PS3 Close the loop (discover by proven ability), cheating and bias handling. (Evidence loss: resume, screening, portfolio.)

### 3:25 to 3:45 Dr Menon: growth over time
- Log out, **Try the demo as: Dr Menon**. Open the placement cell overview.
- Point at: the cohort's proven levels over time and who is ready for which drive.
- Say: "The college sees growth, not a one-day score. The profile keeps growing; every new proof is a new signed version."
- Proves: PS3 "show how a learner's profile grows over time".

### 3:45 to 4:00 Close with numbers
- Say: "Measured, not claimed: 3 of 3 genuine resumes verified and 2 of 2 bad ones caught; adaptive test 54% shorter; the same answer in English, Hindi and Kannada scores the same in 7 of 8 sets; 0.4% of honest sessions flagged for a look. All in docs/RESULTS.md, with the limits."

## 60 second version

1. (0 to 10 s) `/login`, "Try the demo as: Asha". "Tier 3, Kannada, basic phone. Filtered out by college and marks."
2. (10 to 25 s) Switch to ಕನ್ನಡ, open the challenge, answer one item. "Adaptive, in Kannada, and every level says why."
3. (25 to 40 s) Private window `/verify?code=202631031`. "Signed proof, verified in seconds, no college name."
4. (40 to 60 s) Rao's job, best proof first; open the 29 card, **Why not keywords?** "First by keywords, 18th by proof; the borrowed projects fail ownership checks. Blind list, people decide, every score explained."

## If something breaks on stage

| Symptom | Do this | Why it is safe |
|---|---|---|
| AI is slow or down | Keep going | Every AI call has an 8 s cap and a rule-based fallback (questions, scoring, resume parsing). After one failure the AI is skipped for 45 s so nothing waits twice. |
| Avatar face does not appear | Keep going | After 8 s the room uses the photo and the voice. |
| No voice | Keep going | Falls back to the browser's voice; text is always on screen. |
| Mic blocked | Type the answer | Typed answers are scored the same way. |
| Data looks wrong | `POST /api/demo/reset` (hosted) or `reset_demo.py` (local), then reload | Rebuilds the same state in about 10 s. |
| Site down | Play the backup video | See the checklist. |

To rehearse the worst case, start the API with `LLM_PROVIDER=offline` and no `SIMLI_API_KEY` or `SARVAM_API_KEY`:
the whole script still runs. `backend/tests/test_demo_flow.py` checks this on every test run.

## Q&A cheat sheet

**Cheating?** Four layers. (1) Doing beats recall: memorised MCQ answers cap at a low level; levels above it need
doing items, open answers or a defended project. (2) The interview probes for the candidate's own example and fix.
(3) Projects: GitHub ownership, own commit share, forks, days of work, live demo, then a code walk-through on their own
files. (4) Integrity log: tab switches, paste, camera and typing signals, the same answer as another learner,
impossible timings. Simulated: honest sessions flagged 0.4%, tab switchers and pasters 100%, collusion 89%. Flags ask a
person to look; nothing is auto-rejected, and the learner can see and appeal every flag.

**Fairness and bias?** The scorer never receives name, gender, college or marks (the kit's 5 fairness probe sets get
identical scores). The same answer in English, Hindi and Kannada scores the same in 7 of 8 sets (one gap left, named in
RESULTS.md). Recruiter view is blind by default. Grace windows stop honest phone users being flagged (61% would be
without them). Fairness report per group at `/fairness`.

**Why not just an ATS?** An ATS ranks words. In the demo, keyword ranking puts the keyword stuffer first of the 5
resumes; proof ranking puts him 4th of 5 and 18th of 47. An ATS also gives no reason; we give the reason and the path.

**Scale?** Stateless API, Postgres (Supabase) in production, scoring is rules first so most requests need no AI.
Adaptive tests need about 14 items instead of 30. The AI is called with an 8 s cap and a breaker.

**Cost?** Rules handle scoring and parsing offline; the AI is optional and used for follow-up questions and second
opinions, on a small fast model. Voices are free neural voices with the browser voice as fallback.

**Privacy and DPDP?** Mock data only in the demo. Consent per purpose, export and delete my data, data minimisation (no
marks or college needed), learner-controlled sharing, blind recruiter view, retention limits, a grievance page. Only task
and answer text are sent to the AI, never identity.

**Business model?** Free for learners, always. Employers pay per hiring seat or per verified hire; colleges pay for the
placement cell view and drives. Proof is the product, so we never sell learner data.

**Data?** The organisers' mock kit (120 learners, item bank, roles, sample answers, fairness probes) plus our own tasks
and simulations. No real personal data. The 5 demo resumes use real public GitHub repos.

**Offline and low-end phones?** Works on a basic phone and patchy network: small pages, rule-based scoring with no
internet round trip to an AI, retry-safe batched event upload, light mode without camera for old phones, text always
next to voice.

**How do you know the numbers?** `backend/scripts/eval_report.py` regenerates docs/RESULTS.md offline with fixed seeds.
Small samples and simulations are labelled as such there.
