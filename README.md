# ProofPath

CodeBharat 2026, PS 3: The Unproven Talent.

Turns what a learner can DO into a skill level with reasons, a signed credential an employer verifies in seconds, and a week by week path to a real job. Works in English, Hindi and Kannada, on basic phones.

**Start here:** [PLAN.md](PLAN.md) then [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and [docs/TASKS.md](docs/TASKS.md).

## Features
- Adaptive assessment (Rasch IRT) with fresh code variants + open tasks (case, explain, debug, bug report), text or voice
- Explainable levels: every level shows the items, ability band and quoted lines behind it
- Gap map vs job role + week by week roadmap from free resources (language, hours, data aware)
- Ed25519 signed, hash chained credential with QR; verify in browser or server; edits fail
- Recruiter blind search by proven ability; growth over time
- Fairness report: probe pairs, agreement with human scores, item bias checks

## Run
```
python -m venv .venv
.venv/Scripts/pip install -r backend/requirements.txt
cd backend && ../.venv/Scripts/python -m app.seed && cd ..
.venv/Scripts/uvicorn app.main:app --reload --app-dir backend     # API  http://localhost:8000/docs
cd frontend && npm install && npm run dev                         # App  http://localhost:5173
```
Optional: copy `.env.example` to `.env` and add `GEMINI_API_KEY` or `OPENAI_API_KEY`. Without a key the offline scorer is used.

Tests: `cd backend && ../.venv/Scripts/python -m pytest -q`

## Stack
FastAPI, SQLite, cryptography (Ed25519) | Next.js 16 (App Router) + React 19 PWA, Web Speech API, WebCrypto | Data: `ps3_mock_kit/` (fictional only)
