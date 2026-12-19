# Task board

Each task: file, what done means, how to prove it. Tick boxes in your PR description. Stubs marked `TODO(P#)` in code.

## P1: Lead, backend core

Files: `main.py`, `schemas.py`, `config.py`, `db.py`, `irt.py`, `items.py`, `assess.py`, `profile.py`

- [ ] `db.py` tables from DATA_MODEL.md, `init_db()` on startup
- [ ] `assess.start`: pick role skills that have items, serve first item near theta 0
- [ ] `assess.answer`: check answer server side, EAP update, pick next by max info, stop rule (SE under 0.5 per skill or item cap 14 total)
- [ ] flags: time under 3 s and correct, paste, tab switches stored per response
- [ ] `assess.finish`: write evidence rows, return Profile
- [ ] `profile.build`: combine evidence to level, recall-only cap at 2, build `why` list
- [ ] Integration: wire P2 scorer and P3 credential into routes
- Proof: `pytest backend/tests/test_assess.py` passes; a learner who answers all right reaches level 3+ in Python within 10 items

## P2: AI scoring + fairness + recruiter

Files: `scorer.py`, `llm.py`, `fairness.py`, `recruiter.py`

- [ ] `scorer.offline_score(task_id, text, lang)`: rubric criteria by keyword + structure for EN/HI/KN, returns TaskScore
- [ ] `llm.complete_json(prompt)`: Gemini REST and OpenAI REST, temperature 0, JSON out, timeout 20 s, returns None on failure
- [ ] `scorer.score(...)`: LLM if key set else offline; always compute offline too; `needs_review` if they differ by 2+
- [ ] Prompt: kit scoring guide, "score thinking not language, accent or length", must quote lines from the answer
- [ ] `fairness.agreement()`: run scorer on `sample_answers.csv`, exact and within-1 vs human, by language
- [ ] `fairness.probes()`: run scorer on `probe_pairs.csv` (text only), spread per set
- [ ] `fairness.dif()`: Mantel-Haenszel style check per item by college tier within ability bands from `past_attempts.csv`
- [ ] `recruiter.parse_need(text)`: map to skills (taxonomy names, aliases, keyword table), languages
- [ ] `recruiter.search(...)`: rank by proven level vs need, blind aliases, no college/marks/gender in output
- Proof: within-1 agreement at least 0.9 on 22 sample answers; every probe set spread 0; Q1 to Q6 return sensible top 5

## P3: Gap, roadmap, credential, seed

Files: `gap.py`, `credential.py`, `seed.py`

- [ ] `gap.compute(levels, role_id)`: rows with have/need/status, add unmet prerequisites, ready %
- [ ] `gap.roadmap(gap, learner)`: topological order, resource pick by skill + level + language (pref, then English) + data use (low if patchy), pack into weekly minutes, `why` per pick, checkpoint each week, fallback "practice task" when no resource
- [ ] `credential.keys()`: create Ed25519 key in `backend/keys/` on first run
- [ ] `credential.issue(profile, prev)`: canonical JSON, sign, hash, chain
- [ ] `credential.verify(cred)`: signature, issuer key, chain hash, schema; list of checks
- [ ] `seed.run()`: 120 mock learners, 2 snapshots each from `past_attempts.csv`, credentials chained
- Proof: test that flipping one level fails verify; roadmap for a patchy Kannada learner has only low data items where possible

## P4: Frontend PWA + pitch

Folder: `frontend/`

- [ ] Home: language picker (EN/HI/KN), "I am a learner" / "I am a recruiter" / "Verify a credential"
- [ ] Onboard: name, role, weekly hours, connectivity
- [ ] Test screen: code block, MCQ buttons, numeric input, progress bar, timer hidden, paste + tab-switch counters
- [ ] Task screen: text box + mic button (Web Speech, lang hi-IN / kn-IN / en-IN)
- [ ] Results: skill cards with level, tap to expand WHY (evidence list, quotes)
- [ ] Gap + roadmap: table + week cards
- [ ] Credential: summary, QR (`qrcode` lib) to `/verify/:cid`, download JSON
- [ ] Verify page: fetch or upload JSON, verify Ed25519 in browser (WebCrypto) + server, big green/red result, tamper demo button
- [ ] Recruiter: sample need chips (Q1 to Q6), blind result cards, growth sparkline
- [ ] Fairness page: probe table, agreement numbers
- [ ] All strings via `i18n.js`; works at 360 px width; no images over 30 KB
- [ ] Slides (8 max) + 2 min demo video
- Proof: Lighthouse mobile performance 90+, whole journey on a cheap phone on "Slow 3G" throttle
