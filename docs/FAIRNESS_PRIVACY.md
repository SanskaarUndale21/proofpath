# HireUp fairness, access and privacy

How HireUp avoids bias, works for learners with basic phones and patchy data, and handles personal data under India's DPDP Act. Scoring rules are in [SCORING.md](SCORING.md); integrity fairness is in [ANTI_CHEAT.md](ANTI_CHEAT.md); measured fairness numbers are in [RESULTS.md](RESULTS.md).

## 1. Languages

- The whole interface is in **English, Hindi and Kannada** (`frontend/src/lib/i18n`, `LANGS = ['en','hi','kn']`). Missing strings fall back to English. The choice is remembered on the device.
- Questions, open tasks, the interview, roadmap resources and feedback run in the chosen language.
- Voices: neural voices for en-IN, hi-IN and kn-IN (edge-tts), with the browser voice as fallback. Speech to text in all three (browser, or Sarvam streaming when configured).
- The scorer is told to judge thinking, not language. Measured: the same answer in English, Hindi and Kannada got the same score in 7 of 8 sets (max difference 1). One known gap is named in RESULTS.md. Hindi and Kannada texts were written by the team and still need native speaker review.
- Typing is always available next to voice; typed and spoken answers are scored the same way.

## 2. Low-end phones and low data

| Feature | Where |
|---|---|
| Installable web app with a service worker: pages and key reads (home, profile, roadmap, gap, credentials, skills) open from cache when offline | `frontend/public/sw.js` |
| Light integrity mode: no camera, nothing blocked, for old phones | `useIntegrity.js` |
| On Save-Data or 2G/3G, quiz questions switch to audio with no video avatar | `components/quiz/prefs.js` |
| Integrity events queue on the device and upload in small retry-safe batches; late batches are kept, not trusted less | `components/integrity/queue.js` |
| Rule-based scoring and parsing: no wait for an AI round trip; every AI call capped at 8 s | `scorer.py`, `llm.py` |
| Roadmap picks low-data resources first when the connection is not stable | `gap.py` |
| No-login slot booking link built for 2G | `/slot` |
| Android app shell with an offline screen | `mobile/` |

## 3. Accessibility

- Delivery modes for quiz questions: video, audio, text only. Text only is "noted, never penalised".
- Hearing need: captions always on and 1.3x time. Extra time: 1.5x. Neither costs points.
- Captions and one replay per spoken question.
- The question clock starts after the question finishes playing.
- Reduced motion is respected across the app (`prefers-reduced-motion`).
- About 537 `aria-` attributes across the web app; translated labels are required.
- Theme choice is remembered on the device.

## 4. Bias handling

| Rule | How |
|---|---|
| Identity never reaches the scorer | `scorer.py` receives task, answer text and language only |
| Ranking uses proof only | Proof score uses proven skills, projects, certificates and interview; never name, college, marks, gender, age or city |
| Credentials carry no proxies | Fields containing college, marks, gender or tier are rejected; the subject id is a hash |
| Blind review by default | Per-org codes like `K-7QD2M`; reveal only at shortlist or later, with a reason, logged, learner told; messages hide names and contacts while blind |
| Campus drives | CGPA or tier, if entered, carry a warning and are not used for eligibility |
| Keyword match is not used to rank | Shown only for contrast ("Why not keywords?") |
| Nobody is auto-rejected | Must-have skills cap a recommendation at review; flags ask a person to look |
| Rejection with a reason | The learner sees the reason, the skill it names, and an updated roadmap |

**Fairness checks** (`fairness.py`, public page `/fairness`), computed on the organisers' fictional kit:

- **Probe pairs:** the same answer under different names, college tiers and home languages must get one identical score. 5 of 5 kit sets do.
- **Agreement with human scores** per language (kit sample answers).
- **Item bias (DIF):** Mantel-Haenszel per item, Tier 1 and 2 against Tier 3 within 3 ability bands; flagged when |log odds ratio| > 0.64 with at least 20 answers and 10 per group; smaller items are marked unreliable, never flagged.
- **Claimed vs proven** per group.
- Recruiters also see fairness by group in `/r/insights`.

## 5. Privacy and DPDP

### Consent

- Consent is recorded per purpose, with the terms version, a hash of the text shown and the time: terms, privacy, interview camera, interview mic, face template, proctoring (`accounts.py`, terms version `2026-12`). Learners see the latest choice per purpose and the full history.
- Discovery by recruiters (`discover`) and sharing with the learner's institution (`share_institution`) are separate opt-ins. Only consenting learners appear in talent search and the placement cell view.
- The public profile and Top proven spotlight are opt-in.

### Data minimisation

- No college, marks or gender are needed to use HireUp.
- Only the task and answer text are sent to an AI provider, never identity.
- No camera video or audio is uploaded for integrity checks; face checks run on the device.
- IP and browser are stored only as short salted hashes. Sentry runs without personal data.
- The demo uses only fictional data from the organisers' kit and team-made resumes.

### Data rights

| Right | How | Route |
|---|---|---|
| Access | Export every row about the caller (`hireup-export-1` format) | `GET /api/me/export`, `/l/me` |
| Erasure | Delete account and data; org audit entries are kept but anonymised as "deleted learner"; Supabase login removed when the service key is set | `POST /api/me/delete`, `/l/me` |
| Correction and requests to an employer | Access, correction or erasure request sent to a specific org, resolved in the org's privacy queue | `/r/me/privacy` |
| Withdraw consent | Per purpose | `/api/me/consents`, `/l/me` |

Demo accounts cannot be deleted, so the demo stays stable.

### Retention (`retention.py`, DPDP section 8(7))

| Data | Kept for | Then |
|---|---|---|
| Technical round snapshots | 30 days | deleted |
| Interview media | 30 days | deleted |
| Identity checks | 180 days | deleted |
| Face templates | 365 days unused | deleted |
| Interview answer text | 365 days after finishing | words removed, scores kept |
| Message outbox | 180 days | deleted |
| Webhook delivery logs | 90 days | deleted |
| Closed grievances | 3 years | deleted |

The table is public at `GET /api/legal/retention` and on `/data`. A run is triggered by `POST /api/legal/retention/run` (dry run by default) or `/api/legal/cron` with an admin key; no schedule is configured yet.

### Grievance

- Public page `/grievance`: file a ticket and track it by its number (`GRV-YYMM-XXXXXX`).
- Categories: privacy, data correction, data erasure, consent, assessment, hiring, account, other.
- Reply within **30 days**.
- The grievance officer's name and contact come from settings; the current values are a draft placeholder and must be filled before a real launch.
- Abuse limits: 5 tickets per IP per hour, a hidden honeypot field.

## 6. Honest limits

- Fairness numbers come from fictional kit data and small samples; they do not prove zero bias in the wild.
- The offline scorer matches words per language; dialects and Kannada in Roman script can miss credit.
- Retention is not run on a schedule yet.
- The grievance officer details are a draft.
- Policies at `/privacy` and `/terms` should get a legal review before a real launch.
