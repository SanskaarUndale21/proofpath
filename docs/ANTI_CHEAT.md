# HireUp anti-cheat and integrity

What HireUp detects, how it grades it, who sees it, and what it cannot see. Main code: `backend/app/integrity.py` (rules, grade, ingest) and `frontend/src/components/integrity/useIntegrity.js` (browser signals). Simulated detection rates are in [RESULTS.md](RESULTS.md) section d.

## Design rules

1. **Flags inform, they never decide.** "Flags are for a person to review. Nothing here changes a skill score, a stage or a decision" (`integrity.py`). Every timeline returns `skill_score_unchanged: true`.
2. **Honest people must not pay.** Grace windows ignore short, innocent events. Accessibility choices are logged but never counted. Every flag lists innocent causes.
3. **Prevention beats policing.** Doing beats recall (recall-only answers cap at level 2), questions get fresh numbers per learner, the interview asks for the learner's own example, projects need a defence on their own code.
4. **No video or audio leaves the device.** Camera and audio checks run in the browser; only events go to the server. IP and browser are stored only as short salted hashes.

## Two modes

| Mode | Used by | What runs |
|---|---|---|
| Light | Adaptive challenge, resume claims check, experiment lab | No camera, nothing blocked; tab, paste, typing and timing signals only. Works on old phones |
| Full | AI interview, technical round | Camera and face checks, copy and paste blocked, all browser signals |

A rules screen is shown before every assessed session (`IntegrityRules`, `IntegrityGate`).

## What is detected

Severity: **info** is shown but never counted; **low**, **medium**, **high** carry points.

### Browser signals

| Event | How | Severity |
|---|---|---|
| Tab away | Page hidden | info under 3 s, low under 30 s, medium 30 s or more |
| Window blur | Focus lost over 1.5 s | info under 3 s, else low |
| Fullscreen exit | | info under 5 s, else low |
| Paste (light) / paste blocked (full) | | first paste info, then low; blocked paste low |
| Copy from the question / copy blocked | | first copy info, then low; blocked copy low, medium from the 3rd |
| Right click | at most one per 5 s | info |
| Devtools keys | F12, Ctrl+Shift+I/J/C and similar | medium |
| Devtools panel open | Window size gap, at most one per 60 s | low |
| Split screen | Window under 75% of screen width or 60% of height | low |
| Second screen | `screen.isExtended` | low |
| Extension injecting into the page | Custom elements or cross-origin frames appear | low |
| Bulk insert | Over 25 characters inserted at once, or a jump of 60+ characters with under 3 keys typed (voice dictation excluded) | medium |
| Robotic typing | 40 keys with near-identical gaps | medium |
| Answer typed too fast | 120+ characters at over 9 per second (voice answers excluded) | medium |
| Network drop | | info |

### Camera (full mode, frames checked every 500 ms in the browser)

| Event | Rule | Severity |
|---|---|---|
| No face | event if 3 s or more; on-screen nudge after 5 s | info under 5 s, low under 30 s, medium after |
| Second face | more than one face | medium |
| Looking away | head turned or tilted, 2 s or more | info under 4 s, low under 20 s, medium after |
| Camera off | full mode with no camera | low |
| Virtual camera | device name matches OBS, ManyCam, DroidCam, "virtual" and similar | medium |
| Frozen camera | frames almost unchanged for over 12 s | info under 10 s, else medium |
| Looped camera | the same frames repeat within 20 s | medium |
| Face mismatch | identity check against the enrolled template fails | high |
| Phone in view | on-device object detector, "cell phone" only, seen twice in a row | low under 3 s, medium 3 s or more |
| Head down | 3 glances down within 60 s while not typing | low |
| Camera covered | very dark frame, 3 s or more | info under 5 s, else low |

Phone in view, head down and covered camera also run in the quiz when the learner opts in to a small consented camera (`useConsentCamera.js`, landed in `41f76f9`). If the object model cannot load (offline or blocked), there is simply no phone check.

### Audio

| Event | Rule | Severity |
|---|---|---|
| Background voice | Only while the candidate is typing and the interviewer is silent: speech-band energy dominant for 14 of 20 windows of 250 ms, lasting 6 s or more | low |

### Server side (computed, never accepted from the browser)

| Event | Rule | Severity |
|---|---|---|
| Same answer as another learner | Word 3-gram overlap (Jaccard) of 0.8 or more with one of the 400 newest answers from other learners; both answers 25+ words | medium, high at 0.9+ |
| Possible machine written answer | Style check on answers of 60+ words (stock phrases, list formatting, even sentence lengths, length). Shown as "possible", never a verdict | low |
| Impossible typing speed | Typed answer of 40+ words at over 150 words per minute | medium |
| Device change | Browser hash changes between batches | medium |
| Network change | IP hash changes | info |
| Two sessions at once | Two sessions on one account overlap by over 60 s | medium |
| Timing pattern | Correct on a hard item right after being idle or away, or far faster than the item's time budget | low |
| Late batch | Events older than 90 s are stored and marked late, not dropped | info |

### Never counted

Captions used, question replay, text-only mode, accessibility mode (hearing need, extra time). These are logged only so a reviewer understands the session.

## Grading formula

From `integrity.py`:

- Points per event: info 0, low 1, medium 3, high 6.
- Each kind of event counts at most **3** times.
- Events a reviewer marked "fine" count 0.

| Points | Grade |
|---|---|
| under 4 | Clear |
| 4 to 11 | Worth a look |
| 12 or more | Needs review |

The grade is separate from the skill score and never changes it. The older interview and technical round counters use the same 4 and 12 bands.

## How events reach the server

- Browser queue in `localStorage` (`components/integrity/queue.js`), batches of up to 60, flushed every 20 s, on reconnect, when the page hides or closes. A failed batch is retried with the same batch id.
- `POST /api/integrity/events`: owner only (learner of that session), up to 200 events per batch and 3000 per session, idempotent by batch id and event id, rate limited to 40 batches per 30 s per user.
- Only allowlisted detail fields are stored.

## Where it shows

| Who | Where | What |
|---|---|---|
| Learner | Debrief after challenge, interview, technical round, lab | Their own timeline, grade and reasons; can request a review (note of 5+ characters, up to 3 per session) |
| Recruiter | Applicant dossier, Trust, Interview and Technical tabs | Short view with medium and high events; "Show full record" on demand; mark each event fine or concern (a concern needs a note); every review is audit logged |
| Recruiter, printed | `/report/application`, `/report/interview` | Every event, no buttons |
| Leaderboards | Proven skill board | Flagged evidence is left out until cleared |

Blind mode: device details are dropped for recruiters, and the learner is shown only as an alias.

## Fairness and access

- **Grace windows:** short tab switches (under 3 s), short glances away (under 4 s), brief face loss (under 5 s) and network drops are shown but never counted. In simulation this cut honest sessions flagged from 61% to 0.4%.
- **Accessibility settings never cost points:** hearing need (captions always on, 1.3x time), extra time (1.5x), text-only mode ("noted, never penalised").
- **Low data:** on Save-Data or 2G/3G, questions switch to audio, no video avatar.
- **The question clock starts after the question finishes playing,** so slow networks are not counted against the learner.
- **Light mode** for old phones: no camera needed.
- **No automatic reject.** A flag asks a person to look; the learner can see and appeal it.

## Spoken quiz questions

**Committed (`b22e83d`):**

- The interviewer reads the question and the options aloud; the full question text is not shown as plain text, which makes a screenshot into a chatbot less useful.
- A B C D buttons with short labels.
- Rolling captions on request (6 words at a time), logged as captions used, never counted. If the device has no voice, captions turn on automatically.
- One replay per question, logged.
- A faint moving watermark with the learner's handle, the live time and the variant code, so leaked photos are traceable.
- The question blurs when the window loses focus.
- The same for the 3 minute claims checks.

**Landed in `41f76f9` and `e635030`:**

- Per-learner question templates (52 templates) that draw fresh numbers, names, data and code per learner and attempt, seeded and with answer keys checked (`paramitems.py`, `backend/content/templates.json`). New item kinds: live chart, live log, fault finding circuit, fix the line. A photo of the question is useless to someone else.
- A time budget per item, measured from when the question is shown; idle-then-fast and very-fast-on-a-hard-item timing flags in the integrity record.
- "Why is X not the right answer?" follow-ups that lower confidence, never the score (`probes.py`), with a confidence card at the end, also in the resume claims check.
- Questions built from the learner's own resume and projects (`personal.py`), at most 2 per session; AI when online, rules otherwise.
- Optional consented small camera in the quiz (`useConsentCamera.js`) with phone in view, head down while idle and covered lens events.

**Still in progress (not committed):** streaming speech to text through Sarvam (`stt_stream.py`, `stt-worklet.js`).

## Honest limits

- A web page cannot see remote desktop, a second device out of camera view, or someone whispering answers.
- Background voice detection runs only while typing and is conservative.
- The machine written check is a hint: it misses short or edited AI text (54% of pasted machine text flagged in simulation).
- Detection rates in [RESULTS.md](RESULTS.md) come from simulated sessions with assumed behaviour, not real learner logs; the false flag rate must be checked on pilot data.
- Phone detection needs the object model to load; on old phones it runs every 2 s instead of 1 s.
- Every flag can have an innocent cause; that is why a person always decides.
