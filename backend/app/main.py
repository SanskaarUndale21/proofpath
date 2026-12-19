"""FastAPI app: the API contract (docs/API.md). Owner: P1.
Run from repo root: .venv/Scripts/uvicorn app.main:app --reload --app-dir backend
"""
import uuid
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from . import assess, config, credential, data, db, fairness, gap, items, profile, recruiter, scorer
from .schemas import (Answer, AnswerResp, Gap, LearnerSummary, Meta, NewLearner, Profile, Roadmap,
                      Search, SearchResp, StartReq, StartResp, Task, TaskAnswer, TaskScore, VerifyReq,
                      VerifyResp)



@asynccontextmanager
async def lifespan(_app):
    db.init_db()
    credential.issuer()  # creates signing key on first run
    yield


app = FastAPI(title="ProofPath API", version="0.1.0", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])


def _404(fn, *a, **kw):
    try:
        return fn(*a, **kw)
    except KeyError as e:
        raise HTTPException(404, str(e))
    except ValueError as e:
        raise HTTPException(400, str(e))


# ---------- meta ----------
@app.get("/api/health")
def health():
    return {"ok": True, "llm_provider": config.LLM_PROVIDER, "llm_ready": config.llm_ready()}


@app.get("/api/meta", response_model=Meta)
def meta():
    return {"skills": list(data.skills().values()), "roles": list(data.roles().values()),
            "langs": items.LANGS}


# ---------- learners ----------
@app.get("/api/learners/demo", response_model=list[LearnerSummary])
def demo_learners():
    with db.conn() as c:
        rows = c.execute("SELECT * FROM learners WHERE is_mock=1 ORDER BY id").fetchall()
    return [{"learner_id": r["id"], "display_name": r["display_name"], "lang": r["lang"],
             "target_role": r["target_role"], "device": r["device"], "connectivity": r["connectivity"]}
            for r in rows]


@app.post("/api/learners")
def new_learner(b: NewLearner):
    if b.target_role not in data.roles():
        raise HTTPException(400, "unknown role")
    lid = "u_" + uuid.uuid4().hex[:10]
    with db.conn() as c:
        c.execute("INSERT INTO learners VALUES(?,?,?,?,?,?,?,?,?,?)",
                  (lid, b.display_name, b.lang, b.target_role, b.weekly_hours, b.connectivity,
                   b.device, 0, "{}", db.now()))
    return {"learner_id": lid}


@app.get("/api/learners/{lid}/profile", response_model=Profile)
def get_profile(lid: str):
    return _404(profile.build, lid)


def _learner(lid):
    with db.conn() as c:
        r = c.execute("SELECT * FROM learners WHERE id=?", (lid,)).fetchone()
    if not r:
        raise HTTPException(404, "learner not found")
    return dict(r)


# ---------- assessment ----------
@app.post("/api/assess/start", response_model=StartResp)
def assess_start(b: StartReq):
    _learner(b.learner_id)
    return _404(assess.start, b.learner_id, b.role_id, b.lang)


@app.post("/api/assess/{sid}/answer", response_model=AnswerResp)
def assess_answer(sid: str, b: Answer):
    return _404(assess.answer, sid, b.model_dump())


@app.get("/api/assess/{sid}/tasks", response_model=list[Task])
def assess_tasks(sid: str):
    return _404(assess.tasks, sid)


@app.post("/api/assess/{sid}/task", response_model=TaskScore)
def assess_task(sid: str, b: TaskAnswer):
    row, state = _404(assess.session, sid)
    if b.task_id not in state["tasks"]:
        raise HTTPException(400, "task not in this session")
    # Only task id, text and language reach the scorer. No identity.
    s = scorer.score(b.task_id, b.text, b.lang)
    assess.record_task(sid, b.task_id, s)
    return s


@app.post("/api/assess/{sid}/finish", response_model=Profile)
def assess_finish(sid: str):
    row, state = _404(assess.session, sid)
    if row["status"] != "done":
        profile.evidence_from_session(row["learner_id"], state)
        state["current"] = None
        assess._save(sid, state, status="done")
    return profile.build(row["learner_id"])


# ---------- gap / roadmap ----------
@app.get("/api/learners/{lid}/gap", response_model=Gap)
def get_gap(lid: str, role: str | None = None):
    L = _learner(lid)
    role = role or L["target_role"]
    if role not in data.roles():
        raise HTTPException(400, "unknown role")
    return gap.compute(profile.levels(lid), role)


@app.get("/api/learners/{lid}/roadmap", response_model=Roadmap)
def get_roadmap(lid: str, role: str | None = None):
    L = _learner(lid)
    g = get_gap(lid, role)
    return gap.roadmap(g, L["lang"], L["weekly_hours"] or 6, L["connectivity"] or "patchy")


# ---------- credentials ----------
@app.get("/api/issuer")
def get_issuer():
    return credential.issuer()


@app.post("/api/learners/{lid}/credential")
def issue_credential(lid: str):
    _learner(lid)
    return credential.issue(profile.build(lid))


@app.get("/api/learners/{lid}/credentials")
def list_credentials(lid: str):
    return credential.list_for(lid)


@app.get("/api/credentials/{cid}")
def get_credential(cid: str):
    c = credential.get(cid)
    if not c:
        raise HTTPException(404, "credential not found")
    return c


@app.post("/api/verify", response_model=VerifyResp)
def verify(b: VerifyReq):
    return credential.verify(b.credential)


# ---------- recruiter ----------
@app.get("/api/recruiter/queries")
def recruiter_queries():
    return data.recruiter_queries()


@app.post("/api/recruiter/search", response_model=SearchResp)
def recruiter_search(b: Search):
    skills = [s.model_dump() for s in b.skills] if b.skills else None
    return recruiter.search(b.need_text, skills, b.languages, b.blind, b.limit)


# ---------- fairness ----------
@app.get("/api/fairness/report")
def fairness_report():
    return fairness.report()


# ---------- frontend (built) ----------
DIST = Path(__file__).resolve().parents[2] / "frontend" / "dist"
if DIST.exists():
    app.mount("/", StaticFiles(directory=DIST, html=True), name="web")
