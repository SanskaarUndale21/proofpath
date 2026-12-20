# How HireUp rates resumes and candidates

Exact rules, taken from the code. File references are to `backend/app/`. Measured accuracy of these rules is in [RESULTS.md](RESULTS.md).

Principle: a resume is a list of claims. Only evidence (answers, tasks, interviews, verified projects and certificates) moves a skill level or a rank. Every number on screen comes with its reasons.

## 1. Skill levels (0 to 4)

### 1.1 Adaptive test (Rasch IRT, computerised adaptive testing)

| Part | Rule | File |
|---|---|---|
| Model | Rasch (1PL): P(correct) = 1 / (1 + e^-(ability - difficulty)) | `irt.py` |
| Ability estimate | EAP on a grid from -4 to 4 in steps of 0.1, normal prior N(mean, 1); returns mean and standard error (SE) | `irt.py` |
| Next item | Maximum Fisher information p(1-p), times a weight by item kind: MCQ 0.7, predict output 1.0, Parsons, spot, sort, slider 1.1, bug line and live items 1.15, fix line 1.2. Doing beats recall | `irt.py`, `items.py` |
| Next skill | Skills that can be shown by doing first, then the largest SE | `assess.py` |
| Early stop | A skill stops when SE is 0.5 or less (`TARGET_SE`) | `config.py`, `assess.py` |
| Item caps | Per skill: 3 (Python 5, recall-only 2, re-prove 3). Per session: 16 (`MAX_ITEMS`) | `assess.py`, `config.py` |
| Ability to level | ability >= -1.5 is level 1, >= -0.25 level 2, >= 0.9 level 3, >= 1.9 level 4. No correct answers is level 0 | `irt.py` |
| Recall-only cap | If only MCQ items were used, the level is capped at 2 | `profile.py` |
| Thin evidence cap | Fewer than 3 answers: a level of 3 or more is capped at 2. Items only with n < 3 or SE > 0.65 is marked provisional | `profile.py` |
| Re-prove | A short re-prove can lower a level by at most 1, and only if nothing was answered correctly | `profile.py` |
| Fresh questions | Code items regenerated with shifted numbers and the answer recomputed; templates seeded per learner and session; numeric field problems with tolerance | `items.py`, `paramitems.py`, `fielditems.py`, `simitems.py` |

Timing flags (answer under 3 s, paste, tab switches) are stored but never change the score.

Difficulties come from the organisers' kit; items written by the team have expert-set difficulties, not calibrated on real learners.

### 1.2 Claims check (the claimed level as a prior)

Used by the 3 minute checks after a resume upload (`assess.py`, `claims.py`).

| Part | Rule |
|---|---|
| Target level | The higher of the claimed level and the job's level; 2 if neither is known. Recall-only targets are capped at 2 |
| Skipped | Skills already proven at the target in the last 30 days |
| Scope | At most 6 skills per check |
| Prior | The prior mean is set at the ability cut of the target level |
| Early stop | After at least 3 answers (2 for recall-only): P(ability above the cut) >= 0.85 is **met**, <= 0.15 is **not met** |
| Cap | 6 items per skill (recall-only 3). At the cap: **unsure**, or **met basics** for recall-only if P >= 0.5 |

### 1.3 Open answers (rubric 0 to 4)

`scorer.py`. The scorer receives only the task, the answer text and the language: never the name, gender, college or marks.

| Part | Rule |
|---|---|
| Offline scorer (always runs) | Needs topic words. 1 base point, +1 shows understanding, +1 gives an example or reason, +1 names a trade-off. Jargon without an example is capped at 1; a single sentence of 8 words or fewer is capped at 2 |
| AI scorer (if a key is set) | Same rubric, told to judge thinking, not language |
| Final | The AI score if available, else the offline score |
| Disagreement | If the two differ by 2 or more, the answer is marked **needs review** for a person |

### 1.4 AI interview

`interview.py`. Each topic's score is the rubric score (0 to 4) of the learner's combined answers on that topic. Up to 2 follow-ups per topic ask for the learner's own example and fix, so a memorised line does not score high. Category scores are plain means. Finishing writes `interview` evidence at level = rubric score. The integrity grade is reported next to it and never changes it.

### 1.5 Technical round

`technical.py`, `hire/techround.py`, `sandbox.py`.

- Correctness = (sample tests passed + 2 x hidden tests passed) / (samples + 2 x hidden). 4 only at 100%, otherwise min(3, round(4 x fraction)).
- Approach is capped at 1 if no test passes.
- Overall = 100 x (0.5 x correctness + 0.25 x approach + 0.25 x explanation) / 4. Level = min(3, overall // 25).
- JavaScript is re-run on the server in a sandboxed node process (2 s per test, 20 s total) and the server's result is used; a mismatch with the browser is flagged. Python is re-run only with `TECH_VERIFY_PY=1` on Linux; otherwise the result is marked "client reported".

### 1.6 Combining evidence into one level

`profile.py` `_combine` uses the latest row per source (items, task, interview, project, technical, ...):

| Case | Level | Confidence |
|---|---|---|
| One source | That level | medium for items, low otherwise |
| All sources within 1 level | The highest | high |
| Sources disagree by more than 1 | The lowest | low |

The "why" shown with every level is the last 5 evidence rows: source, level, ability with SE, hardest item solved, any cap applied and quoted lines.

### 1.7 Confidence follow-ups

`probes.py`. On some correct MCQ answers (35% chance, from the third answer, at most 2 per session) the learner is asked "Why is X not the right answer?". Points: skipped +0.5, failed +1.5, good -0.5, timing flag +1. Under 1 is high confidence, under 2.5 medium, else low. **It never changes the ability or the level.** Recruiters see a band around the level: high 0, medium +/- 0.5, low +/- 1 (`hire/dossier.py`).

## 2. Project verification

### 2.1 GitHub repos (`claims.py` `check_repo`)

| Signal | Points |
|---|---|
| Owner matches the candidate | +25 |
| Not a fork | +15 (a fork gets 15 x the candidate's commit share) |
| Candidate's commit share | +20 x min(1, share / 0.6) |
| Distinct days with commits | +15 x min(days, 10) / 10 |
| README over 300 characters, not the default template | +10 |
| Live homepage responds | +10 |
| Languages fit the claimed skills | +5 |
| Meaningful commit messages (3+ commits, at most half lazy) | +5 |
| Has tests | +5 |
| Template or tutorial repo name | -15 |
| Browser uploads make up half the commits or more | -15 |
| Bulk upload (over 90% of lines in one week, 2 days or fewer) | -10 |

Caps: a fork with none of the candidate's commits scores at most **20**; not the owner and under 20% of lines, at most 25; not the owner and no commits, at most 15. Score is clamped to 0 to 100.

**Bands:** verified 70 or more, needs defence 40 to 69, unverified under 40.

The 13 checks shown to the recruiter: Owned by the candidate; Original, not a fork; Candidate wrote most of it (60%+); Built over time (3+ days); Explained in a README; Live demo works; Matches claimed skills; Not a common tutorial project; Lines written by the candidate (50%+); Not a one-shot upload; Meaningful commit messages; Has tests; Account history (90+ days).

GitHub answers are cached for 24 hours (404s too). If GitHub is unreachable, a 60 second breaker trips and the check says it will run again later. Optional `GITHUB_TOKEN` raises the rate limit.

Honest limit: without the candidate signing in with GitHub, HireUp cannot prove the account is theirs, so a resume pointing at someone else's account that matches the claimed name can pass ownership. Other signals (forks, missing repos, claims far above proven levels) still catch it, as in the demo.

### 2.2 Other project links (`proof.py` `check_link`)

Score = 30 live + 5 HTTPS + 20 substantial content + 15 names the candidate + 20 looks real + 10 shows the claimed skills. A login wall caps the score at 35. AI reading is used only when the page is live; AI red flags become failed checks.

### 2.3 Project defence (`claims.py`)

3 questions about the learner's own code (AI made, or offline templates from function and class names). Offline grading per answer: key term hit, 15+ words, a reason word, 2+ key terms, up to 4. An average of 2.5 or more marks the project **defended** and writes project evidence at level min(3, round(score)).

## 3. Certificate verification (`proof.py`)

| Path | Score |
|---|---|
| Uploaded file | 15 readable + 20 candidate's name in it + 10 known issuer + 35 confirmed on the issuer's verify page + 10 has a credential id + 10 no signs of editing |
| Certificate link | 25 live + 20 is a certificate page + 35 names the candidate + 20 known issuer |

- **Issuer page:** if a verify URL is found, the page is fetched; it confirms the certificate if it loads and shows the candidate's name or the credential id.
- **Name match:** any part of the name longer than 2 letters, case-insensitive.
- **Known issuers:** Coursera, NPTEL, SWAYAM, edX, Udemy, Google, Microsoft, AWS, Amazon, Cisco, IBM, Oracle, NASSCOM, Skill India, NSDC, ICAI, NISM, AICTE, Infosys, TCS, Wipro, HackerRank, LinkedIn Learning, Meta, Salesforce, Red Hat, CompTIA.
- **Caps:** the same file already used by another account scores at most 10; signs of editing at most 45; no verify link at most 65 (so at best "needs defence").
- Bands as for projects. A certificate mentioned in the resume with no file or link stays "claimed only".

## 4. Candidate proof score for a job (`jobs.py`)

**proof = round((skills x 50 + projects x 25 + certificates x 10 + interview x 15) / 100)**, each part 0 to 100. A job can store its own weights; the default is these.

| Part | How it is computed |
|---|---|
| Skills (50) | Each required skill has a weight 1 to 5 (default 3). Met (proven level >= required) earns the full weight; below earns weight x (have / need) x 0.7; unproven earns 0. Score = 100 x points / total weight |
| Projects (25) | Per project: check score x (1 if its skills overlap the job's, else 0.6). If defended: min(100, value x 0.7 + defence / 4 x 45). The best project counts |
| Certificates (10) | The best certificate score |
| Interview (15) | The interview for this application, else the latest finished one: mean task score / 4 x 100. Not taken is 0 |

**Recommendation:**

| Result | Rule |
|---|---|
| shortlist | proof >= 65 and skills part >= 60 |
| review | proof >= 40 |
| not yet | otherwise |

**Must-have cap:** if any must-have skill is not met, a shortlist becomes review. It never rejects anyone, and the reason says so. Nobody is auto-rejected: a person decides.

**Keyword score (computed, not used for ranking).** 100 x keywords found / keywords, whole-word match on skill names, aliases and long words. It is not part of the proof score. It is used only for: the "Why not keywords?" contrast in the dossier, the stuffed-resume penalty in trust (below), and an optional sort by keyword. The default sort is proof. In the demo the keyword stuffed resume is 1st of 5 by keywords and 18th of 47 by proof.

## 5. Trust score (`jobs.py`)

Advisory. It informs a person and never rejects. A factor with nothing to check is left out of the total ("no data"), so missing evidence never reads as dishonesty.

**trust = round(100 x points earned / max points of the factors that have data)**. High 75 or more, medium 50 or more, else low.

| Factor | Max | How points are earned |
|---|---|---|
| Claims | 25 | Start at 25. Each overclaim costs 3 if one level off, 7 if more. Untested claims cost min(10, 2 x count). A stuffed resume (keyword >= 60 and skills < 40) costs 8 |
| Projects | 20 | Per project: 15 x share of authenticity checks passed + defence points (5 if defence >= 2.5, scaled if lower, 2.5 if not defended); averaged |
| Certificates | 15 | Issuer site 5, no editing 4, not reused 4, issued to the candidate 2; unknown results earn half; a reused file earns 0 |
| Integrity | 25 | Interview: clear 15, worth a look 8, needs review 2. Challenge: 10 minus a penalty for pasted, tab switching and too fast answers. Scaled to 25 |
| Consistency | 15 | Share of skills checked by 2+ sources whose latest levels agree within 1 |

Known gap: certificate links do not produce the issuer site, editing or reuse checks, so a linked certificate tops out at 8.5 of 15 in trust.

## 6. XP and proven skill are separate

| | Effort (XP) | Proven skill |
|---|---|---|
| File | `xp.py` | `compete.py` |
| Counts | Activity: items, tasks, interviews, level ups | Evidence: items, tasks, interactive, interview, technical, project |
| Rules | Item XP = 10 + 5 x clamp(round(difficulty + 1), 0, 3). Daily caps per activity (items 300, tasks 150, interviews 150, level ups 400). Repeats of the same item the same day halve each time; past 15 easy items a day XP halves every 10 more. 60 awards per minute limit | Points per skill level: 1 = 10, 2 = 25, 3 = 45, 4 = 70, top 8 skills; best project (defended 40, verified 25); interview +15; technical round +15 |
| Flagged attempts | n/a | Evidence with a flag, or interview risk "worth a look" or "needs review", is left out until a reviewer clears it |
| Used by recruiters | Never | The opt-in Top proven spotlight, shown as blind codes |

Boards have minimum group sizes (5 people, friends 3). Leagues run in groups of 30; the top and bottom 5 move; demotion only in groups of 11 or more. XP never changes a level or a recruiter rank.

Note: the simulated past checks from the organisers' kit (`seed` evidence) count towards levels for mock learners and are labelled simulated in the app.

## 7. Gap map and roadmap (`gap.py`)

- Gap list: the job's required skills plus unmet prerequisites (a prerequisite is covered at level 1), in topological order. Each skill is met, gap or unassessed.
- Roadmap: an unassessed skill first gets "take the check" (20 min); then notes (15 min); then a free resource chosen by low data first (if the connection is not stable), preferred language, then English, the smallest step up, the shortest. Fallback: a practice task (60 min). Steps are packed into weeks by weekly minutes, each week ending in a checkpoint.

## 8. Fairness rules in scoring and ranking

- **Never used to score or rank:** name, college, marks, gender, age, city. The scorer gets text only; `jobs.py` screening and recruiter search use proven levels; language is a filter only when the recruiter asks for a spoken language.
- **Credentials** reject any field containing college, marks, gender or tier.
- **Blind mode by default:** applicants are per-org codes (`K-` + HMAC). A name is revealed only at shortlist, panel, offer or hired, with a reason code, not by interviewers; every reveal is logged and the learner is told.
- **Campus drives:** CGPA or college tier, if a cell enters them, carry a warning and are not used for eligibility; eligibility uses skills only.
- **Leaderboards** can group by city, state or college (as a view), never as a score input.
- **Fairness checks** (`fairness.py`, `/fairness`): same answer under different names, colleges and languages must score the same; agreement with human scores per language; item bias by college tier (Mantel-Haenszel). See [FAIRNESS_PRIVACY.md](FAIRNESS_PRIVACY.md).
