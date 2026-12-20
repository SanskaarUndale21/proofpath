# HireUp

CodeBharat 2026, Problem Statement 3: The Unproven Talent. Team Roger Pirates, CB26-039.

A resume is only claims. HireUp checks them. A learner uploads a resume; every skill, project and certificate becomes "claimed, not proven" until short adaptive checks, an AI interview that asks for their own example, GitHub project checks and certificate checks turn it into evidence. Proven levels, each with the reasons behind it, go into an Ed25519 signed credential that any employer verifies in seconds from a QR or a 9 digit code, with no college name or marks. Recruiters and placement cells see candidates ranked by proof, blind by default; learners who are not selected get the reason and a week by week path to the job. Works in English, Hindi and Kannada, on basic phones and patchy data.

## Live

- Website: https://proofpath-puce.vercel.app
- API: https://proofpath-api-gamma.vercel.app (`/docs` for the OpenAPI page)
- Android app: `dist/HireUp*.apk` (the live website in a native shell)
- Demo logins and the 4 minute script: [docs/DEMO.md](docs/DEMO.md)

## Run locally (Windows paths; on macOS or Linux use `.venv/bin/`)

```
python -m venv .venv
.venv/Scripts/pip install -r backend/requirements.txt
cd backend && ../.venv/Scripts/python -m app.seed && cd ..
.venv/Scripts/uvicorn app.main:app --reload --app-dir backend     # API  http://localhost:8000/docs
cd frontend && npm install && npm run dev                         # App  http://localhost:5173
```

Optional: copy `.env.example` to `.env`. With no keys everything runs offline (rule-based scoring, parsing and interview, free neural or browser voices). Keys add AI wording and second opinions (`GEMINI_API_KEY` or `OPENAI_API_KEY`), the live avatar (`SIMLI_API_KEY`), streaming speech to text (`SARVAM_API_KEY`), email accounts (Supabase) and a shared Postgres database (`DATABASE_URL`). Set `DEMO_LOGIN=1` for the one-click demo logins.

Tests: `cd backend && ../.venv/Scripts/python -m pytest -q`. End to end: `cd frontend && npm run e2e`.
Measured results: `DATABASE_URL= .venv/Scripts/python backend/scripts/eval_report.py` regenerates [docs/RESULTS.md](docs/RESULTS.md).

## Docs

| Doc | What it covers |
|---|---|
| [docs/PITCH.md](docs/PITCH.md) | Pitch deck source, slide by slide |
| [docs/PRODUCT.md](docs/PRODUCT.md) | Every feature by user, route and status |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Stack, diagrams, data model, deployment, limits |
| [docs/SCORING.md](docs/SCORING.md) | How resumes and candidates are rated |
| [docs/ANTI_CHEAT.md](docs/ANTI_CHEAT.md) | Integrity checks and grading |
| [docs/FAIRNESS_PRIVACY.md](docs/FAIRNESS_PRIVACY.md) | Languages, access, bias, DPDP |
| [docs/RESULTS.md](docs/RESULTS.md) | Measured numbers and limits |
| [docs/DEMO.md](docs/DEMO.md) | Live demo script |
| [docs/README.md](docs/README.md) | Full docs index |

## Stack

FastAPI, SQLite or Postgres (Supabase), Ed25519 signing | Next.js 16 and React 19 PWA, WebCrypto, MediaPipe in the browser | Gemini (optional), edge-tts, Sarvam, Simli | Vercel | Flutter WebView Android app. Data: `ps3_mock_kit/` (fictional only).
