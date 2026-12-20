"""FastAPI app: the API contract (docs/API.md). Owner: P1.
Run from repo root: .venv/Scripts/uvicorn app.main:app --reload --app-dir backend
"""
import re

import httpx
import uuid
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import Depends, Header, FastAPI, HTTPException, Response
from pydantic import BaseModel, Field

from . import (accounts, assess, auth, claims, feed, jobs, config, credential, data, db, fairness, feedback, gap, interview, items, journey, labs,
               llm, profile, recruiter, scorer, security, tracks, xp)
from .schemas import (RoleReq, Answer, AnswerResp, Gap, LearnerSummary, Meta, NewLearner, Profile, Roadmap, Search,
                      SearchResp, StartReq, StartResp, Task, TaskAnswer, TaskScore, VerifyReq, VerifyResp)


@asynccontextmanager
async def lifespan(_app):
    db.init_db()
    auth.startup_check()
    credential.issuer()  # creates signing key on first run
    from . import seed
    with db.conn() as c:
        row = c.execute("SELECT COUNT(*) AS n FROM learners").fetchone()
    if not (row["n"] if db.is_pg() else row[0]):
        seed.run()  # empty DB (fresh Supabase or serverless /tmp): load mock kit
    from . import demo
    demo.ensure()  # pinned demo extras (the 5 screened demo resumes, Asha's fixed verify code), once per fresh database
    yield


app = FastAPI(title="HireUp API", version="0.2.0", lifespan=lifespan)
security.install(app)          # CORS to configured origins, rate limits, API security headers (security.py)
app.include_router(accounts.router)   # Supabase onboarding, org invite codes, consents, export and delete (accounts.py)

# hiring product: every route under /api/hire (backend/app/hire), errors as {detail, ...} with 400/403/404/409/410/429
from . import hire  # noqa: E402
from .hire import core as hire_core  # noqa: E402
hire_core.install(app)
app.include_router(hire.router)

# observability: Sentry, JSON request logs with request ids, overall rate limit, health details (backend/app/ops)
from . import ops  # noqa: E402
ops.install(app)

# trust and integrations: legal pages and retention, notifications outbox, ATS webhooks and CSV, public profile, campus overview
from . import ats, campus_overview, compete_api, legal, notify, share  # noqa: E402
for _r in (legal.router, notify.router, ats.router, share.router, campus_overview.router, compete_api.router):
    app.include_router(_r)

# experiment lab: saved experiments and the grounded AI lab assistant (canvas_lab.py)
from . import canvas_lab  # noqa: E402
app.include_router(canvas_lab.router)

# social feed: posts, proof posts, reactions, comments, follows, feed moderation (social_api.py, social.py)
from . import social_api  # noqa: E402
app.include_router(social_api.router)

# teaching content: learners report a broken resource link; 3 reports from different learners hide it (learn.py)
from . import learn  # noqa: E402
app.include_router(learn.router)

# realtime speech to text: WebSocket proxy to Sarvam streaming STT (stt_stream.py)
from . import stt_stream  # noqa: E402
app.include_router(stt_stream.router)
# near realtime speech to text over HTTP (works on serverless): short PCM windows to Sarvam REST (stt_sarvam.py)
from . import stt_sarvam  # noqa: E402
app.include_router(stt_sarvam.router)

# pinned demo data: POST /api/demo/reset (token guarded) and GET /api/demo/info (demo.py)
from . import demo as _demo  # noqa: E402
app.include_router(_demo.router)

# integrity event log for every assessment: batched events, timelines, reviews and appeals (integrity.py)
from . import integrity  # noqa: E402
app.include_router(integrity.router)

# explain-why follow ups and per skill confidence for quiz sessions (probes.py)
from . import probes as _probes  # noqa: E402
app.include_router(_probes.router)

# resume reading, the learner's review and "verify my resume" claims checks (resume_api.py, resume_parse.py)
from . import resume_api  # noqa: E402
app.include_router(resume_api.router)


def _404(fn, *a, **kw):
    try:
        return fn(*a, **kw)
    except KeyError as e:
        raise HTTPException(404, str(e))
    except PermissionError as e:
        raise HTTPException(403, str(e))
    except ValueError as e:
        raise HTTPException(400, str(e))


def _learner(lid):
    with db.conn() as c:
        r = c.execute("SELECT * FROM learners WHERE id=?", (lid,)).fetchone()
    if not r:
        raise HTTPException(404, "learner not found")
    return dict(r)


def _seen(lid, authorization):
    """5.3: raw learner data by id only for the learner, a recruiter org with a revealed application from them, or
    their own placement cell with consent (hire.core.can_see_learner). Logged out: 401; anyone else: 403."""
    L = _learner(lid)
    u = _maybe_user(authorization)
    if not hire_core.can_see_learner(u, lid):
        raise HTTPException(401 if not u else 403, "login required" if not u else "You cannot see this learner")
    return L


def _acting(lid, authorization, strict=False):
    """Writes and sessions for one learner: only that learner. Anonymous practice learners (no account, not mock data)
    stay open unless strict (interviews always need a login)."""
    L = _learner(lid)
    u = _maybe_user(authorization)
    if u and u["role"] == "learner" and u["learner_id"] == lid:
        return L
    if not strict and not L["is_mock"]:
        with db.conn() as c:
            if not c.execute("SELECT 1 FROM users WHERE learner_id=?", (lid,)).fetchone():
                return L
    raise HTTPException(401 if not u else 403, "login required" if not u else "not your profile")


# ---------- meta ----------
@app.get("/api/health")
def health():
    return {"ok": True, "llm_provider": config.LLM_PROVIDER, "llm_ready": config.llm_ready(),
            "db": "postgres" if db.is_pg() else "sqlite", **stt_stream.capability(), "stt_sarvam": stt_sarvam.available(), **ops.health_extra()}


@app.get("/api/meta", response_model=Meta)
def meta():
    return {"skills": list(data.skills().values()), "roles": list(data.roles().values()), "langs": items.LANGS,
            "fields": data.fields()}


@app.get("/api/fields")
def fields():
    """Career fields with their roles. Software and IT first, then the extra fields."""
    roles = data.roles()
    out = []
    for f in data.fields():
        rs = [{"role_id": r, "title": roles[r]["title"], "skill_count": len(roles[r]["required_skills"])}
              for r in f["role_ids"] if r in roles]
        out.append({"id": f["id"], "name": f["name"], "icon": f["icon"], "description": f["description"],
                    "skill_count": len(data.field_skill_ids(f)), "roles": rs})
    return out


@app.get("/api/stats")
def stats():
    with db.conn() as c:
        n = lambda q: list(c.execute(q).fetchone().values())[0] if db.is_pg() else c.execute(q).fetchone()[0]
        return {"learners": n("SELECT COUNT(*) FROM learners"), "credentials": n("SELECT COUNT(*) FROM credentials"),
                "skills": len(data.skills()), "roles": len(data.roles()), "items": len(items.all_items())}


# ---------- auth ----------
class Register(BaseModel):
    role: str = Field(pattern="^(learner|recruiter)$")
    handle: str = Field(min_length=3, max_length=30, pattern=r"^[A-Za-z0-9_.-]+$")
    pin: str = Field(min_length=4, max_length=8, pattern=r"^\d+$")
    display_name: str = ""
    lang: str = "en"
    target_role: str = "J01"
    weekly_hours: int = 6
    connectivity: str = "patchy"
    device: str = "basic smartphone"
    org: str = ""


class Login(BaseModel):
    handle: str
    pin: str


@app.post("/api/auth/register")
def register(b: Register):
    if not config.PIN_SIGNUP:
        raise HTTPException(403, "Sign up with your email. PIN accounts are only for the demo.")
    lid = None
    if b.role == "learner":
        nl = NewLearner(display_name=b.display_name or b.handle, lang=b.lang if b.lang in items.LANGS else "en",
                        target_role=b.target_role, weekly_hours=b.weekly_hours,
                        connectivity=b.connectivity if b.connectivity in ("stable", "patchy", "daily data limit") else "patchy",
                        device=b.device)
        lid = new_learner(nl)["learner_id"]
    _404(auth.create_user, b.role, b.handle, b.pin, lid, b.org or None)
    tok, user = auth.login(b.handle, b.pin)
    return {"token": tok, "user": user}


@app.post("/api/auth/login")
def login(b: Login):
    try:
        tok, user = auth.login(b.handle, b.pin)
    except PermissionError as e:
        raise HTTPException(401, str(e))
    return {"token": tok, "user": user}


@app.get("/api/auth/me")
def me(u=Depends(auth.current_user)):
    out = dict(u)
    if u["learner_id"]:
        L = _learner(u["learner_id"])
        out["learner"] = {k: L[k] for k in ("display_name", "lang", "target_role", "weekly_hours", "connectivity", "device")}
    return out


# ---------- learners ----------
@app.get("/api/learners/demo", response_model=list[LearnerSummary])
def demo_learners():
    with db.conn() as c:
        rows = c.execute("SELECT * FROM learners WHERE is_mock=1 ORDER BY id").fetchall()
    return [{"learner_id": r["id"], "display_name": r["display_name"], "lang": r["lang"],
             "target_role": r["target_role"], "device": r["device"], "connectivity": r["connectivity"]} for r in rows]


@app.post("/api/learners")
def new_learner(b: NewLearner):
    if b.target_role not in data.roles():
        raise HTTPException(400, "unknown role")
    lid = "u_" + uuid.uuid4().hex[:10]
    with db.conn() as c:
        c.execute("INSERT INTO learners(id,display_name,lang,target_role,weekly_hours,connectivity,device,is_mock,meta_json,created_at)"
                  " VALUES(?,?,?,?,?,?,?,?,?,?)",
                  (lid, b.display_name, b.lang, b.target_role, b.weekly_hours, b.connectivity, b.device, 0, "{}", db.now()))
    return {"learner_id": lid}


class LearnerPatch(BaseModel):
    target_role: str | None = None
    lang: str | None = None
    weekly_hours: int | None = None
    connectivity: str | None = None


@app.patch("/api/learners/{lid}")
def patch_learner(lid: str, b: LearnerPatch, u=Depends(auth.current_user)):
    if u["learner_id"] != lid:
        raise HTTPException(403, "not your profile")
    if b.target_role and b.target_role not in data.roles():
        raise HTTPException(400, "unknown role")
    with db.conn() as c:
        for k, v in b.model_dump(exclude_none=True).items():
            c.execute(f"UPDATE learners SET {k}=? WHERE id=?", (v, lid))
    if b.target_role:
        tracks.reconcile_focus(lid)  # a focus skill outside the new job's pathway goes back to automatic
    return {"ok": True}


@app.get("/api/learners/{lid}/profile", response_model=Profile)
def get_profile(lid: str, authorization: str = Header(default="")):
    _seen(lid, authorization)
    return _404(profile.build, lid)


@app.get("/api/learners/{lid}/feedback")
def get_feedback(lid: str, authorization: str = Header(default="")):
    _seen(lid, authorization)
    return feedback.learner_feedback(lid)


@app.get("/api/learners/{lid}/coach")
def get_coach(lid: str, refresh: int = 0, lang: str | None = None, u=Depends(auth.current_user)):
    """AI feedback report from all evidence (owner only). Cached by a hash of the facts; ?refresh=1 rewrites."""
    _owner(lid, u)
    from . import coach
    return _404(coach.feedback, lid, bool(refresh), lang)


@app.get("/api/reports/interview/{iid}")
def get_interview_report(iid: str, lang: str | None = None, u=Depends(auth.current_user)):
    """Printable interview report: the learner who took it, or the recruiter whose application it belongs to."""
    from . import report
    return _404(report.interview_report, iid, u, lang)


@app.get("/api/leaderboard")
def get_leaderboard(role: str | None = None, field: str | None = None, u=Depends(auth.require("learner"))):
    """Proof-ranked leaderboard (blind codes, opt-out respected). Never uses college, marks or gender."""
    from . import rank
    return _404(rank.leaderboard, u["learner_id"], role, field)


class RankVisibility(BaseModel):
    hidden: bool


@app.post("/api/learners/{lid}/rank-visibility")
def post_rank_visibility(lid: str, b: RankVisibility, u=Depends(auth.current_user)):
    _owner(lid, u)
    from . import rank
    return _404(rank.set_hidden, lid, b.hidden)


@app.get("/api/learners/{lid}/graph")
def get_graph(lid: str, role: str | None = None, authorization: str = Header(default="")):
    L = _seen(lid, authorization)
    role = role or L["target_role"]
    if role not in data.roles():
        raise HTTPException(400, "unknown role")
    return gap.graph(profile.levels(lid), role)


# ---------- assessment ----------
@app.post("/api/assess/start", response_model=StartResp)
def assess_start(b: StartReq, authorization: str = Header(default="")):
    _acting(b.learner_id, authorization)
    before = profile.levels(b.learner_id) if b.skills or b.task else None
    return _404(assess.start, b.learner_id, b.role_id, b.lang, b.skills, before, b.sim, b.task)


@app.post("/api/assess/{sid}/answer", response_model=AnswerResp)
def assess_answer(sid: str, b: Answer, authorization: str = Header(default="")):
    row, state = _404(assess.session, sid)
    _acting(row["learner_id"], authorization)
    cur = state.get("current") or {}
    out = _404(assess.answer, sid, b.model_dump())
    if cur.get("item_id") == b.item_id:
        out["xp"] = xp.on_answer(row["learner_id"], sid, b.item_id, cur.get("b", 0), out["correct"], state.get("answered", 0))
    return out


@app.get("/api/assess/{sid}/tasks", response_model=list[Task])
def assess_tasks(sid: str, authorization: str = Header(default="")):
    _acting(_404(assess.session, sid)[0]["learner_id"], authorization)
    return _404(assess.tasks, sid)


@app.post("/api/assess/{sid}/task", response_model=TaskScore)
def assess_task(sid: str, b: TaskAnswer, authorization: str = Header(default="")):
    row, state = _404(assess.session, sid)
    _acting(row["learner_id"], authorization)
    if b.task_id not in state["tasks"]:
        raise HTTPException(400, "task not in this session")
    s = scorer.score(b.task_id, b.text, b.lang)  # only task id, text, language. No identity.
    assess.record_task(sid, b.task_id, s)
    xp.on_task(row["learner_id"], sid, b.task_id, s["score"])
    return s


# Interactive challenge (default, not multiple choice): build, flow, order, predict, fix, explain.
from . import interactive  # noqa: E402
from .schemas import InteractiveAnswer, InteractiveRun  # noqa: E402


@app.post("/api/assess/i/start")
def interactive_start(b: StartReq, authorization: str = Header(default="")):
    _acting(b.learner_id, authorization)
    before = profile.levels(b.learner_id) if b.skills else None
    return _404(interactive.start, b.learner_id, b.role_id, b.lang, b.skills, before)


@app.post("/api/assess/i/{sid}/run")
def interactive_run(sid: str, b: InteractiveRun, authorization: str = Header(default="")):
    _acting(_404(assess.session, sid)[0]["learner_id"], authorization)
    return _404(interactive.run, sid, b.task_id)


@app.post("/api/assess/i/{sid}/submit")
def interactive_submit(sid: str, b: InteractiveAnswer, authorization: str = Header(default="")):
    _acting(_404(assess.session, sid)[0]["learner_id"], authorization)
    return _404(interactive.submit, sid, b.model_dump())


@app.get("/api/assess/i/bank")
def interactive_bank():
    return {"counts": interactive.bank_counts(), "total": len(interactive.BANK)}


@app.post("/api/assess/{sid}/finish", response_model=Profile)
def assess_finish(sid: str, authorization: str = Header(default="")):
    row, state = _404(assess.session, sid)
    _acting(row["learner_id"], authorization)
    lid = row["learner_id"]
    if row["status"] != "done":
        snap = journey.snapshot(lid)
        if state.get("kind") == "interactive":
            interactive.evidence(lid, state)
        else:
            profile.evidence_from_session(lid, state)
        state["current"] = None
        state["delta"] = journey.delta(lid, snap)
        state["delta"]["xp"] = xp.session_xp(lid, sid) + xp.on_delta(lid, state["delta"]) + (
            xp.award(lid, "sandbox", f"{state['focus'][0]}:{sid}", xp.DAILY["sandbox"], per="ever") if state.get("sim") else 0)
        if state.get("sim"):  # a finished simulation also ticks the Sandbox node of the pathway
            journey.record(lid, "sandbox", sid, state["focus"][0], 8)
        assess._save(sid, state, status="done")
    out = profile.build(lid)
    out["delta"] = state.get("delta")
    return out


# ---------- AI interview ----------
class IvStart(BaseModel):
    learner_id: str
    role_id: str | None = None
    lang: str = "en"
    persona: str = "meera"
    length: str = "standard"
    style: str = "standard"
    app_id: str | None = None


class IvAnswer(BaseModel):
    text: str = Field(min_length=1, max_length=4000)
    mode: str = "text"
    ms: int = 0
    integrity: dict | None = None  # cumulative proctoring counters from the room


@app.post("/api/interview/start")
def interview_start(b: IvStart, authorization: str = Header(default="")):
    """Logged-in learner, own profile only. role_id: a known job role (practice) or, with app_id, the learner's own
    application (the job's role is used)."""
    L = _acting(b.learner_id, authorization, strict=True)
    role = b.role_id or L["target_role"]
    if not b.app_id and role not in data.roles():
        raise HTTPException(400, "unknown role")
    if b.app_id:
        return _run(interview.start, b.learner_id, role, b.lang if b.lang in items.LANGS else "en", L["display_name"],
                    b.persona, b.length, b.style, b.app_id)
    return _404(interview.start, b.learner_id, role, b.lang if b.lang in items.LANGS else "en", L["display_name"],
                b.persona, b.length, b.style)


def _iv_owner(iid, authorization):
    row, _st = _404(interview._load, iid)
    _acting(row["learner_id"], authorization, strict=True)
    return row


@app.post("/api/interview/{iid}/answer")
def interview_answer(iid: str, b: IvAnswer, authorization: str = Header(default="")):
    _iv_owner(iid, authorization)
    return _404(interview.answer, iid, b.text, b.mode, b.ms, b.integrity)


@app.post("/api/interview/{iid}/finish")
def interview_finish(iid: str, authorization: str = Header(default="")):
    row = _iv_owner(iid, authorization)
    snap = journey.snapshot(row["learner_id"]) if row["status"] != "done" else None
    _404(interview.finish, iid)
    out = _404(interview.transcript, iid)
    if snap:
        out["delta"] = journey.delta(row["learner_id"], snap)
        out["xp"] = out["delta"]["xp"] = xp.on_interview(row["learner_id"], iid, out) + xp.on_delta(row["learner_id"], out["delta"])
    return out


@app.get("/api/interview/{iid}")
def interview_get(iid: str, authorization: str = Header(default="")):
    row, _st = _404(interview._load, iid)
    u = auth.current_user(authorization)
    if not ((u["role"] == "learner" and u["learner_id"] == row["learner_id"]) or
            (u["role"] == "recruiter" and hire_core.can_see_learner(u, row["learner_id"]))):
        raise HTTPException(403, "not your interview")
    return _404(interview.transcript, iid)


class Speak(BaseModel):
    text: str = Field(min_length=1, max_length=1500)
    lang: str = "en"
    persona: str = "meera"


_TTS_CACHE: dict = {}


@app.post("/api/tts")
def tts(b: Speak, u=Depends(auth.current_user)):
    """Avatar voice. 204 = no cloud voice configured; the browser speaks instead.
    Cached: greetings and reactions repeat across interviews."""
    key = (b.text.strip(), b.lang, b.persona)
    out = _TTS_CACHE.get(key) or llm.tts(b.text, b.lang, b.persona)
    if not out:
        return Response(status_code=204)
    if len(_TTS_CACHE) > 300:
        _TTS_CACHE.pop(next(iter(_TTS_CACHE)))
    _TTS_CACHE[key] = out
    audio, mime = out
    # no-store: this is a POST keyed by its body; a shared CDN cache keyed by URL served one clip for every sentence
    return Response(content=audio, media_type=mime, headers={"Cache-Control": "no-store", "X-Voice": llm.persona_voice(b.lang, b.persona)})


@app.get("/api/avatar/status")
def avatar_status():
    return {"enabled": bool(config.SIMLI_API_KEY)}


class AvatarReq(BaseModel):
    persona: str = "meera"


@app.post("/api/avatar/session")
def avatar_session(b: AvatarReq, u=Depends(auth.current_user)):
    """Short-lived token for the real-time human avatar (Simli). The API key never leaves the server.
    503 when no key is set; the room then uses the drawn avatar."""
    if not config.SIMLI_API_KEY:
        raise HTTPException(503, "Real-time avatar is not set up")
    try:
        r = httpx.post("https://api.simli.ai/compose/token",
                       headers={"x-simli-api-key": config.SIMLI_API_KEY, "Content-Type": "application/json"},
                       json={"faceId": config.SIMLI_FACES.get(b.persona, config.SIMLI_FACES["meera"]),
                             "handleSilence": True, "maxSessionLength": 1200, "maxIdleTime": 120},
                       timeout=6)
        if r.status_code >= 400:
            raise HTTPException(502, f"Avatar service said {r.status_code}: {r.text[:160]}")
        return {"session_token": r.json()["session_token"], "face": b.persona}
    except httpx.HTTPError as e:
        raise HTTPException(502, f"Avatar service unreachable: {type(e).__name__}")


class Listen(BaseModel):
    audio_b64: str = Field(min_length=10, max_length=6_000_000)
    mime: str = "audio/webm"
    lang: str = "en"


@app.post("/api/stt")
def stt(b: Listen, u=Depends(auth.current_user)):
    """Speech to text for browsers without built-in recognition (Firefox, some Android webviews)."""
    text = llm.stt(b.audio_b64, b.mime, b.lang)
    if text is None:
        raise HTTPException(503, "speech service unavailable")
    return {"text": text}


# ---------- experiment canvas ----------
@app.post("/api/canvas/run")
def canvas_run(b: dict):
    from . import canvas
    try:
        return canvas.run(b)
    except canvas.GraphError as e:
        raise HTTPException(400, str(e))


# ---------- visual learning labs ----------
@app.get("/api/labs")
def labs_list():
    return [{"id": k, "title": v["title"], "skill": v["skill"]} for k, v in labs.TRACE_SNIPPETS.items()]


@app.get("/api/labs/trace/{snippet}")
def labs_trace(snippet: str, a: int | None = None, b: int | None = None, c: int | None = None,
               n: int | None = None, k: int | None = None):
    params = {x: v for x, v in dict(a=a, b=b, c=c, n=n, k=k).items() if v is not None}
    return _404(labs.trace, snippet, params)


# ---------- gap / roadmap ----------
@app.get("/api/learners/{lid}/gap", response_model=Gap)
def get_gap(lid: str, role: str | None = None, authorization: str = Header(default="")):
    L = _seen(lid, authorization)
    role = role or L["target_role"]
    if role not in data.roles():
        raise HTTPException(400, "unknown role")
    return gap.compute(profile.levels(lid), role)


@app.get("/api/learners/{lid}/roadmap", response_model=Roadmap)
def get_roadmap(lid: str, role: str | None = None, authorization: str = Header(default="")):
    L = _seen(lid, authorization)
    if role and role != L["target_role"]:
        g = get_gap(lid, role, authorization)
        return gap.roadmap(g, L["lang"], L["weekly_hours"] or 6, L["connectivity"] or "patchy")
    return journey.plan(lid, L)[1]  # includes recruiter asks + finished lessons


# ---------- journey (Home, Skill sheet, progress) ----------
def _owner(lid, u):
    if u["role"] != "learner" or u["learner_id"] != lid:
        raise HTTPException(403, "not your profile")


class ResumeIn(BaseModel):
    text: str | None = Field(None, max_length=40000)
    pdf_b64: str | None = Field(None, max_length=4_000_000)


class ProjectIn(BaseModel):
    url: str = Field(min_length=3, max_length=300)
    github_user: str | None = None


class DefenseIn(BaseModel):
    answers: list[str] = Field(min_length=1, max_length=5)


def _run(fn, *a):
    try:
        return fn(*a)
    except KeyError as e:
        raise HTTPException(404, str(e))
    except (ValueError, RuntimeError) as e:
        raise HTTPException(400, str(e))


@app.post("/api/learners/{lid}/resume")
def post_resume(lid: str, b: ResumeIn, u=Depends(auth.current_user)):
    """Read a resume (PDF or pasted text): claimed skills, GitHub repos and links. Found repos are checked right away."""
    _owner(lid, u)
    import base64
    text = b.text or ""
    if b.pdf_b64:
        try:
            text = claims.pdf_text(base64.b64decode(b.pdf_b64))
        except Exception:
            raise HTTPException(400, "Could not read that PDF. Try another file or paste the text.")
    if len(text.strip()) < 30:
        raise HTTPException(400, "The resume looks empty. Scanned image PDFs have no text: paste the text instead.")
    cl = claims.save_resume(lid, text)
    projects, errors = [], []
    import time as _time
    t0 = _time.time()   # checks run inline: past a few seconds the rest are left for the Proof page, so the upload never hangs
    late = lambda: _time.time() - t0 > 4.0
    for r in cl["repos"][:4]:
        if late():
            errors.append(f"{r}: not checked yet. Open Proof and press check to verify it.")
            continue
        try:
            projects.append(claims.add_project(lid, "https://github.com/" + r, cl.get("github_user")))
        except Exception as e:
            errors.append(f"{r}: {e}")
    from . import proof
    skip = re.compile(r"linkedin\.com/in/|github\.com/[^/]+/?$|twitter\.com|x\.com|instagram\.com|facebook\.com|mailto:", re.I)
    for link in [l for l in cl.get("links", []) if not skip.search(l)][:4]:   # certificate verify links and project links in the resume
        if late():
            errors.append(f"{link}: not checked yet. Open Proof and press check to verify it.")
            continue
        try:
            projects.append(claims.add_project(lid, link))
        except Exception as e:
            errors.append(f"{link}: {e}")
    unlinked = proof.cert_mentions(text)
    return {**cl, "status": claims.claims_status(lid), "projects": projects, "errors": errors,
            "certificates_claimed": unlinked}


@app.get("/api/learners/{lid}/claims")
def get_claims(lid: str, u=Depends(auth.current_user)):
    _owner(lid, u)
    return {"resume": claims.latest_resume(lid), "status": claims.claims_status(lid), "projects": claims.list_projects(lid)}


@app.post("/api/learners/{lid}/projects")
def post_project(lid: str, b: ProjectIn, u=Depends(auth.current_user)):
    _owner(lid, u)
    return _run(claims.add_project, lid, b.url, b.github_user)


class ProofIn(BaseModel):
    file_b64: str = Field(min_length=20, max_length=6_000_000)
    mime: str = "application/pdf"
    filename: str = "document"
    note: str = ""


@app.post("/api/learners/{lid}/proofs")
def add_proof(lid: str, b: ProofIn, u=Depends(auth.current_user)):
    """Upload a certificate, internship letter or project report. Checked: readable, issued to the candidate,
    known issuer, confirmed on the issuer's verify page, signs of editing, reuse by another account."""
    _owner(lid, u)
    if not (b.mime.startswith("image/") or "pdf" in b.mime):
        raise HTTPException(400, "Upload a PDF or a photo (JPG, PNG)")
    return _run(claims.add_proof, lid, b.file_b64, b.mime, b.filename, b.note)


@app.post("/api/projects/{pid}/defense/start")
def defense_start(pid: int, u=Depends(auth.current_user)):
    p = _run(claims.get_project, pid); _owner(p["learner_id"], u)
    return _run(claims.defense_start, pid)


@app.post("/api/projects/{pid}/defense/answer")
def defense_answer(pid: int, b: DefenseIn, u=Depends(auth.current_user)):
    p = _run(claims.get_project, pid); _owner(p["learner_id"], u)
    return _run(claims.defense_answer, pid, b.answers)


@app.get("/api/learners/{lid}/home")
def get_home(lid: str, u=Depends(auth.current_user)):
    _owner(lid, u)
    return _404(journey.home, lid)


@app.get("/api/learners/{lid}/road")
def get_road(lid: str, u=Depends(auth.current_user)):
    """Path tab: gap vs the target job, the one next skill + resource, and the weekly plan."""
    _owner(lid, u)
    return _404(journey.road, lid)


@app.get("/api/learners/{lid}/skills/{sid}")
def get_skill(lid: str, sid: str, authorization: str = Header(default="")):
    _seen(lid, authorization)
    return _404(journey.skill, lid, sid)


class Progress(BaseModel):
    kind: str
    ref: str | None = None
    skill_id: str | None = None
    minutes: int = 0


@app.post("/api/learners/{lid}/progress")
def post_progress(lid: str, b: Progress, u=Depends(auth.current_user)):
    _owner(lid, u)
    if b.skill_id and b.skill_id not in data.skills():
        raise HTTPException(400, "unknown skill")
    try:
        out = journey.record(lid, b.kind, b.ref, b.skill_id, b.minutes)
    except ValueError as e:
        raise HTTPException(400, str(e))
    except KeyError as e:
        raise HTTPException(404, str(e))
    out["xp"] = xp.on_progress(lid, b.kind, b.ref, b.skill_id)
    return out


# ---------- tracks, pathway, notes, videos, sandbox, XP (P3) ----------
@app.get("/api/tracks")
def tracks_list():
    return tracks.list_tracks()


@app.get("/api/tracks/{tid}/sandbox")
def track_sandbox(tid: str):
    return _404(tracks.sandbox, tid)


@app.get("/api/learners/{lid}/hub")
def learner_hub(lid: str, u=Depends(auth.current_user)):
    _owner(lid, u)
    return _404(tracks.hub, lid)


@app.get("/api/learners/{lid}/tracks")
def learner_tracks(lid: str, u=Depends(auth.current_user)):
    _owner(lid, u)
    return _404(tracks.list_tracks, lid)


@app.get("/api/learners/{lid}/tracks/{tid}")
def learner_track(lid: str, tid: str, role: str | None = None, u=Depends(auth.current_user)):
    _owner(lid, u)
    return _404(tracks.pathway, lid, tid, role)


class JoinTrack(BaseModel):
    role_id: str | None = None
    active: bool = True


@app.post("/api/learners/{lid}/tracks/{tid}/join")
def learner_track_join(lid: str, tid: str, b: JoinTrack, u=Depends(auth.current_user)):
    _owner(lid, u)
    return _404(tracks.join, lid, tid, b.role_id, b.active)


class FocusIn(BaseModel):
    skill_id: str | None = None


@app.get("/api/learners/{lid}/focus")
def learner_focus(lid: str, u=Depends(auth.current_user)):
    """The skill the learner is working on in the active track (null = automatic, the next gap) and the choices."""
    _owner(lid, u)
    return _run(tracks.focus, lid)


@app.put("/api/learners/{lid}/focus")
def learner_focus_set(lid: str, b: FocusIn, u=Depends(auth.current_user)):
    _owner(lid, u)
    return _run(tracks.set_focus, lid, b.skill_id or None)


@app.get("/api/learners/{lid}/xp")
def learner_xp(lid: str, u=Depends(auth.current_user)):
    _owner(lid, u)
    _learner(lid)
    return xp.summary(lid)


@app.get("/api/skills/{sid}/notes")
def skill_notes(sid: str, lang: str = "en"):
    return _404(tracks.notes, sid, lang)


@app.get("/api/skills/{sid}/videos")
def skill_videos(sid: str, lang: str = "en"):
    return _404(tracks.videos, sid, lang)


# ---------- credentials ----------
@app.get("/api/issuer")
def get_issuer():
    return credential.issuer()


@app.post("/api/learners/{lid}/credential")
def issue_credential(lid: str, authorization: str = Header(default="")):
    _acting(lid, authorization)
    return credential.issue(profile.build(lid))


@app.get("/api/learners/{lid}/credentials")
def list_credentials(lid: str, authorization: str = Header(default="")):
    _seen(lid, authorization)
    return credential.list_for(lid)


@app.get("/api/credentials/{cid}")
def get_credential(cid: str):
    c = credential.get(cid)
    if not c:
        raise HTTPException(404, "credential not found")
    return c


@app.get("/api/credentials/{cid}/evidence")
def get_evidence(cid: str):
    e = credential.evidence(cid)
    if e is None:
        raise HTTPException(404, "credential not found")
    return e


@app.get("/api/credentials/{cid}/chain")
def get_chain(cid: str):
    return credential.chain(cid)


@app.post("/api/credentials/{cid}/revoke")
def revoke(cid: str, u=Depends(auth.require("learner"))):
    return _404(credential.revoke, cid, u["learner_id"])


@app.get("/api/credentials/{cid}/code")
def credential_code(cid: str):
    return {"code": _404(credential.code_for, cid)}


@app.get("/api/verify/code/{code}")
def credential_by_code(code: str):
    return _404(credential.by_code, code)


@app.post("/api/verify", response_model=VerifyResp)
def verify(b: VerifyReq):
    return credential.verify(b.credential)


# ---------- recruiter ----------
@app.get("/api/recruiter/queries")
def recruiter_queries():
    return data.recruiter_queries()


@app.post("/api/recruiter/search", response_model=SearchResp)
def recruiter_search(b: Search, u=Depends(auth.require("recruiter"))):
    """Logged-in recruiters only, and always blind: the client's `blind` flag is ignored (5.1)."""
    skills = [s.model_dump() for s in b.skills] if b.skills else None
    out = recruiter.search(b.need_text, skills, b.languages, True, b.limit)
    cx = hire_core.context(u)
    rows = out.get("results") if isinstance(out, dict) else out
    al = hire_core.aliases(cx["org_id"], [r["learner_id"] for r in rows or []])
    for r in rows or []:   # 5.2: the org alias stands in for the learner id
        r["learner_id"] = r["alias"] = al[r["learner_id"]]
    return out


@app.get("/api/recruiter/candidate/{lid}")
def recruiter_candidate(lid: str, u=Depends(auth.require("recruiter"))):
    """Blind candidate view (logged-in recruiters). Accepts the org alias (K-...) too. Interview answers are scrubbed of
    identity. The resume is added only for an org that has an application from this learner."""
    cx = hire_core.context(u)
    lid = hire_core.guard(hire_core.resolve_learner, cx, lid)   # alias or application id (raw ids: the cell's own students)
    _learner(lid)
    out = recruiter.candidate(lid)
    words = jobs._identity_words(lid, claims.list_projects(lid))
    for t in out.get("interview") or []:
        t["answer"] = jobs.redact(t.get("answer") or "", words)
    out["alias"] = out["learner_id"] = hire_core.alias(cx["org_id"], lid)
    out["resume"] = jobs.resume_for(lid, u)
    return out


class Decision(BaseModel):
    learner_id: str
    decision: str
    reasons: list[str] = []
    note: str = ""


RETIRED = "Retired: use the job pipeline (/api/hire/...). Decisions and feedback now go through an application."


def _gone():
    raise HTTPException(410, RETIRED)


@app.post("/api/recruiter/feedback")
def recruiter_feedback(b: Decision, u=Depends(auth.require("recruiter"))):
    """Retired (5.1, L9): feedback to any learner id with no relationship. Use reject with feedback on an application."""
    _gone()


@app.get("/api/recruiter/shortlist")
def shortlist(u=Depends(auth.require("recruiter"))):
    _gone()


@app.post("/api/recruiter/shortlist/{lid}")
def shortlist_add(lid: str, u=Depends(auth.require("recruiter"))):
    _gone()


STAGES = ("shortlisted", "interview", "hired", "not_now")


class Stage(BaseModel):
    learner_id: str
    stage: str
    reasons: list[str] = []
    note: str = ""
    query: str = ""


# ---------- opportunity feed ----------
class PostIn(BaseModel):
    kind: str = "job"
    title: str
    body: str
    role_id: str | None = None
    location: str = ""
    pay: str = ""
    deadline: str = ""


def _maybe_user(authorization):
    return auth.maybe_user(authorization)


@app.get("/api/feed")
def feed_list(kind: str | None = None, authorization: str = Header(default="")):
    u = _maybe_user(authorization)
    out = {"posts": feed.list_posts(u, kind)}
    if u and u["role"] == "learner":
        out["invites"] = feed.invites(u["learner_id"])
    return out


@app.post("/api/feed")
def feed_post(b: PostIn, u=Depends(auth.require("recruiter"))):
    return _run(feed.create, u, b.kind, b.title, b.body, b.role_id, b.location, b.pay, b.deadline)


@app.post("/api/feed/{pid}/like")
def feed_like(pid: str, u=Depends(auth.current_user)):
    return _run(feed.like, pid, u)


# ---------- jobs: apply, verify, shortlist by proof (replaces keyword ATS) ----------
class JobIn(BaseModel):
    title: str = ""
    role_id: str
    location: str = ""
    description: str = ""
    skills: list[RoleReq] | None = None
    keywords: list[str] = []


@app.post("/api/jobs")
def job_create(b: JobIn, u=Depends(auth.require("recruiter"))):
    return _run(jobs.create_job, u, b.title, b.role_id, b.location, b.description,
                [s.model_dump() for s in b.skills] if b.skills else None, b.keywords)


@app.get("/api/jobs")
def job_list(mine: bool = False, authorization: str = Header(default="")):
    if mine:   # every job of the caller's org (5.9)
        u = auth.require("recruiter")(authorization)
        return jobs.list_jobs(org_id=hire_core.context(u)["org_id"])
    return jobs.list_jobs()


@app.get("/api/jobs/{jid}")
def job_get(jid: str):
    return _run(jobs.get_job, jid)


class ApplyIn(BaseModel):
    note: str = ""


@app.post("/api/jobs/{jid}/apply")
def job_apply(jid: str, b: ApplyIn, u=Depends(auth.require("learner"))):
    a = _run(jobs.apply, jid, u["learner_id"], b.note)
    return hire_core.learner_view(hire_core.app_row(a["id"]))


@app.get("/api/me/applications")
def my_apps(u=Depends(auth.require("learner"))):
    return jobs.my_applications(u["learner_id"])


@app.get("/api/jobs/{jid}/applicants")
def job_applicants(jid: str, sort: str = "proof", u=Depends(auth.require("recruiter"))):
    j = _run(jobs.get_job, jid)
    _404(jobs.check_owner, jid, u)   # any member of the org that owns the job
    return {"job": j, "applicants": jobs.applicants(jid, sort)}


class AppStage(BaseModel):
    stage: str
    reason_code: str | None = None
    note: str = ""
    override: bool = False


@app.post("/api/applications/{aid}/stage")
def app_stage(aid: str, b: AppStage, u=Depends(auth.require("recruiter"))):
    """Old stage endpoint: now goes through the state machine (409 {detail, allowed} on an illegal move)."""
    _404(jobs.check_access, aid, u)
    hire_core.transition(hire_core.context(u), aid, b.stage, b.reason_code, b.note, b.override)
    return jobs.get_application(aid)


@app.get("/api/applications/{aid}")
def app_dossier(aid: str, u=Depends(auth.current_user)):
    """Full dossier: trust, resume (redacted while blind), skill evidence, projects, interview transcript, timeline.
    The recruiter who owns the job, or the learner who applied."""
    return _404(jobs.dossier, aid, u)


class DiscoverIn(BaseModel):
    skills: list[RoleReq]
    languages: list[str] = []
    field: str | None = None
    verified_only: bool = False
    min_growth: int | None = None
    limit: int = Field(default=30, ge=1, le=100)


@app.post("/api/recruiter/discover")
def recruiter_discover(b: DiscoverIn, u=Depends(auth.require("recruiter"))):
    """Discover learners by proven skill level filters. Blind, ranked by proof only. Codes are the org's aliases."""
    return recruiter.discover([s.model_dump() for s in b.skills], b.languages or None, b.field, b.verified_only, b.min_growth, b.limit,
                              org_id=hire_core.context(u)["org_id"])


@app.get("/api/recruiter/cohort")
def recruiter_cohort(u=Depends(auth.require("recruiter"))):
    """Placement cell only (5.1, L10): readiness of the cell's own consenting students, missing skills, growth and who
    is ready for which open job. Aliases only."""
    cx = hire_core.context(u)
    if cx["org_kind"] != "institution":
        raise HTTPException(403, "Cohort view is for placement cells. Employers see campus drives in Talent.")
    return recruiter.cohort(lids=hire_core.institution_students(cx["org_id"]), org_id=cx["org_id"])


@app.get("/api/recruiter/growth/{lid}")
def recruiter_growth(lid: str, u=Depends(auth.require("recruiter"))):
    """Growth of a learner the org has a relationship with: an application to the org, a pool member, or (placement
    cell) its own consenting student. Accepts the alias (K-...) or an application id."""
    cx = hire_core.context(u)
    lid = hire_core.guard(hire_core.resolve_learner, cx, lid)   # alias or application id; raw ids only for the cell's students
    own = cx["org_kind"] == "institution" and hire_core.institution_of(lid) == cx["org_id"] and hire_core.consented(lid, "share_institution")
    if not (own or hire_core.has_application(cx["org_id"], lid) or hire_core.in_pool(cx["org_id"], lid)):
        raise HTTPException(403, "No application or pool link with this learner")
    return _404(recruiter.growth, lid)


@app.get("/api/recruiter/pipeline")
def pipeline_list(u=Depends(auth.require("recruiter"))):
    """Retired: the job pipeline replaces the per-recruiter list (GET /api/hire/board)."""
    _gone()


@app.post("/api/recruiter/pipeline")
def pipeline_move(b: Stage, u=Depends(auth.require("recruiter"))):
    """Retired (L9): stage moves now belong to applications (POST /api/hire/apps/{id}/stage)."""
    _gone()


class SavedSearch(BaseModel):
    need_text: str = Field(min_length=3, max_length=300)


@app.get("/api/recruiter/searches")
def searches(u=Depends(auth.require("recruiter"))):
    with db.conn() as c:
        return [dict(r) for r in c.execute("SELECT id, need_text, created_at FROM saved_searches WHERE recruiter_id=? "
                                           "ORDER BY created_at DESC", (u["id"],))]


@app.post("/api/recruiter/searches")
def search_save(b: SavedSearch, u=Depends(auth.require("recruiter"))):
    with db.conn() as c:
        if not c.execute("SELECT id FROM saved_searches WHERE recruiter_id=? AND need_text=?", (u["id"], b.need_text)).fetchone():
            c.execute("INSERT INTO saved_searches(recruiter_id,need_text,created_at) VALUES(?,?,?)", (u["id"], b.need_text, db.now()))
    return {"ok": True}


# ---------- fairness ----------
@app.get("/api/fairness/report")
def fairness_report():
    return fairness.report()




# ---------- identity check (on device; server keeps only a numeric template and check results) ----------
from . import identity  # noqa: E402


class IdEnroll(BaseModel):
    template: str = Field(min_length=10, max_length=4000)
    liveness: dict = {}
    consent: bool = False


class IdCheck(BaseModel):
    context: str = Field(pattern="^(interview|assess|challenge)$")
    ref: str | None = Field(None, max_length=64)
    similarity: float | None = Field(None, ge=0, le=1)
    digest: str = Field(min_length=64, max_length=64)


@app.get("/api/identity/me")
def identity_me(u=Depends(auth.require("learner"))):
    """Status plus the template, for the learner's own device to compare against."""
    t = identity.template(u["learner_id"])
    return {**identity.status(u["learner_id"]), "template": t["template"] if t else None}


@app.post("/api/identity/enroll")
def identity_enroll(b: IdEnroll, u=Depends(auth.require("learner"))):
    out = _404(identity.enroll, u["learner_id"], b.template, b.liveness, b.consent)
    accounts.record_consent(u["id"], u["learner_id"], "face_template", identity.VERSION, True, {"context": "enroll"}, identity.CONSENT_TEXT)
    return out


@app.post("/api/identity/check")
def identity_check(b: IdCheck, u=Depends(auth.require("learner"))):
    return _404(identity.check, u["learner_id"], b.context, b.similarity, b.digest, b.ref)


@app.delete("/api/identity/me")
def identity_delete(u=Depends(auth.require("learner"))):
    accounts.record_consent(u["id"], u["learner_id"], "face_template", identity.VERSION, False, {"context": "delete"})
    return identity.delete(u["learner_id"])


@app.get("/api/identity/status/{lid}")
def identity_status(lid: str, authorization: str = Header(default="")):
    """Integrity signal: checked or not, dates and counts. No template, no face data. Same access rule as the profile (5.3)."""
    _seen(lid, authorization)
    return identity.summary(lid)
