# Contributing

## Setup (Windows, Git Bash)
```
git clone https://github.com/SanskaarUndale21/proofpath.git
cd proofpath
python -m venv .venv
.venv/Scripts/pip install -r backend/requirements.txt
cp .env.example .env            # add a key if you have one, optional
.venv/Scripts/uvicorn app.main:app --reload --app-dir backend   # http://localhost:8000/docs
```
Frontend (second terminal):
```
cd frontend
npm install
npm run dev                      # http://localhost:5173, Next.js, rewrites /api to :8000 (BACKEND_URL to change)
```
Tests: `.venv/Scripts/pytest backend/tests -q`

## Branches
- `main` always runs. No direct pushes except the lead.
- Your branch: `p2-scorer`, `p3-credential`, `p4-frontend` (or `p2-<feature>`).
- `git pull origin main` every 1 to 2 hours, merge, fix conflicts in your own files.
- Open a PR, write which TASKS.md boxes it ticks and how you tested.

## Rules
- Own your files (see docs/TASKS.md). Need a change in someone else's file? Ask them.
- API changes: update `backend/app/schemas.py` and `docs/API.md` in the same PR.
- Never commit `.env`, `backend/keys/`, `*.db`, `.venv`, `node_modules`, `.claude`.
- Never send name, gender, college or marks into scorer, ranking or credential.
- Mock data only. No real people.
- Commit messages: short, present tense, what changed (`Add offline rubric scorer for Kannada`).
