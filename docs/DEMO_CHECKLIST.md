# Pre-demo checklist

Do this 30 minutes before judging, then again 5 minutes before (the short list at the end). Script: [DEMO.md](DEMO.md).

## 1. Servers

- [ ] API up: `curl -s https://<api-host>/api/health` returns `"ok": true`. Locally: `curl -s localhost:8000/api/health`.
- [ ] Local only: API started with `DATABASE_URL= .venv/Scripts/uvicorn app.main:app --app-dir backend --port 8000`, web on `:5173`.
- [ ] Health details: `checks.llm.mode` is `live` (or `offline rules`, which is fine: the script runs without AI), `checks.tts.ok` true.
- [ ] Demo switch on: `curl -s <api>/api/demo/info` returns the 4 demo accounts and verify code `202631031`.
      A 404 here means `DEMO_LOGIN=0`: set it to 1 or the one-click logins will not show.
- [ ] Hosted cold start: the first request after idle can take 10 to 20 s while the serverless function seeds `/tmp`.
      Open `/login` and `/verify?code=202631031` once to warm it up.

## 2. Keys (hosting environment, never in the repo)

| Key | Needed? | Without it |
|---|---|---|
| `GEMINI_API_KEY` | Optional | Rule-based interview questions and scoring, regex resume parsing. |
| `SIMLI_API_KEY` | Optional | Photo of the interviewer instead of the live face. |
| `SARVAM_API_KEY` | Optional | Browser speech recognition, or type the answer. |
| `DEMO_LOGIN=1` | Yes | No demo accounts. |
| `DEMO_RESET_TOKEN` | For the hosted reset | `POST /api/demo/reset` answers 404. |
| `ISSUER_KEY_PEM` | Yes when hosted | A new signing key on each cold start: old verify links would fail. |
| `GITHUB_TOKEN` | Optional | Live project checks share GitHub's 60 an hour limit; demo data does not need it (pinned snapshot). |

- [ ] AI quota check: one practice interview answer comes back in under 8 s. If it does not, set `LLM_PROVIDER=offline`
      and redeploy or restart: the demo is safer on rules than on a slow AI.

## 3. Reset the demo data

- [ ] Hosted: `curl -s -X POST https://<api-host>/api/demo/reset -H "X-Demo-Token: $DEMO_RESET_TOKEN"` returns
      `"ok": true` and 5 candidates (about 10 s).
- [ ] Local: `DATABASE_URL= .venv/Scripts/python backend/scripts/reset_demo.py`, then `--check` prints:
      Asha with `interview` and `not_now` (no offer yet: Hired is 0%); the 5 demo resumes ranked Meera, Kiran, Aarav, then Rohit (around 18th) and Neha (around 42nd); verify code 202631031.
- [ ] Do the reset after any rehearsal: a rehearsal interview changes Asha's state.

## 4. Browser

- [ ] Chrome or Edge, a clean profile, no extensions (writing helpers trip the integrity log), notifications off.
- [ ] Zoom 100% on the laptop; 125% if the projector is low resolution. Check the recruiter table fits.
- [ ] Tabs open: `/login`; a private window with `/verify?code=202631031`; `docs/RESULTS.md` on GitHub.
- [ ] Logged out everywhere before you start (the one-click row only shows on `/login`).
- [ ] Mic permission granted for the site in advance (padlock, Site settings, Microphone: Allow). Say one test line
      in a practice interview, then reset the data.
- [ ] Camera permission granted if you show the interview with proctoring; cover the camera if you do not want it on screen.
- [ ] Sound out to the hall works (the interviewer speaks). Volume at about 60%.

## 5. Backups

- [ ] Backup video of the full 4 minute run, recorded on the same data, saved locally (not only in the cloud), plays offline.
- [ ] Screenshots of each step in a folder, in order, in case video playback fails.
- [ ] Phone: hotspot ready in case the venue Wi-Fi drops; the phone itself logged in as Asha at the hosted URL to
      show "works on a basic phone" (Chrome, light mode).
- [ ] Laptop charger plugged in, battery saver off, screen sleep off, Do Not Disturb on.

## 6. Rehearse the failure paths once

- [ ] Start the API with `LLM_PROVIDER=offline` and no `SIMLI_API_KEY`: run the 60 second version. Everything answers.
- [ ] `DATABASE_URL= NEURAL_TTS=0 .venv/Scripts/python -m pytest backend/tests/test_demo_flow.py -q` passes (the
      demo flow with every outside service down, each step under 8 s).

## 5 minutes before

- [ ] `/api/health` ok, `/api/demo/info` lists the accounts.
- [ ] Reset done after the last rehearsal.
- [ ] Logged out, zoom right, mic allowed, sound on, notifications off.
- [ ] Backup video open in a paused player.
