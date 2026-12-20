"""Technical round (/api/hire/tech/* for the learner, /api/hire/apps/{aid}/tech* for the recruiter).

A proctored, hands-on round: the candidate solves one task from the registry in app/technical.py (coding, logic,
circuits) while the AI interviewer watches, then answers 2 to 3 follow-up questions about their own work.
Practice rounds start from /l/prove; job rounds start from a recruiter invite on the applicant page.

Stored: the task and its per-attempt seed, every run (code, pass count, time), nudges, the submission, test results,
follow-up answers, the rubric and integrity counters, plus a low-res screen and camera snapshot about every 20 s
(no continuous video). Integrity is for human review only: never part of the score, never an automatic reject.
Blind review: camera snapshots stay hidden from the employer until identity is revealed (screen snapshots show).
"""
import json
import random
import re
import time
import uuid

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from .. import auth, data, db, interview, sandbox, technical
from . import core

router = APIRouter(prefix="/api/hire")
learner = auth.require("learner")

MAX_RUNS, MAX_SNAPS, MAX_CODE, MAX_IMG = 40, 150, 20000, 160_000
MAX_NUDGES = 3
IMG_RX = re.compile(r"^data:image/(jpeg|webp|png);base64,[A-Za-z0-9+/=]+$")


# ---------------------------------------------------------------- storage
def _row(rid):
    with db.conn() as c:
        r = c.execute("SELECT * FROM tech_rounds WHERE id=?", (rid,)).fetchone()
    if not r:
        raise core.NotFound("technical round not found")
    d = dict(r)
    d["state"] = db.loads(d.pop("state_json", None)) or {}
    return d


def _save(rid, st, **cols):
    sets = ", ".join(f"{k}=?" for k in cols)
    with db.conn() as c:
        c.execute(f"UPDATE tech_rounds SET state_json=?{', ' + sets if sets else ''} WHERE id=?", (db.dumps(st), *cols.values(), rid))


def _own(u, rid):
    r = _row(rid)
    if r["learner_id"] != u["learner_id"]:
        raise core.Forbidden("This is not your technical round")
    return r


def _elapsed(st):
    return max(0, int(time.time() - (st.get("t0") or time.time())))


def _persona(pid):
    P = interview.PERSONAS.get(pid) or interview.PERSONAS["kavya"]
    return {"id": pid if pid in interview.PERSONAS else "kavya", "name": P["en"], "first": P["first"], "role": P["role"], "g": P["g"]}


def _job_skills(job_id):
    from .. import jobs
    try:
        return [s["skill_id"] for s in jobs.get_job(job_id)["skills"]]
    except Exception:
        return []


def _learner_skills(lid):
    with db.conn() as c:
        r = c.execute("SELECT target_role FROM learners WHERE id=?", (lid,)).fetchone()
    role = data.roles().get(r["target_role"]) if r and r["target_role"] else None
    return [s["skill_id"] for s in role["required_skills"]] if role else []


def _done_tasks(lid):
    with db.conn() as c:
        return [r["task_id"] for r in c.execute("SELECT task_id FROM tech_rounds WHERE learner_id=? AND status='done' ORDER BY created_at DESC LIMIT 10", (lid,))]


def _name(lid):
    with db.conn() as c:
        r = c.execute("SELECT display_name FROM learners WHERE id=?", (lid,)).fetchone()
    return (r["display_name"] if r else "") or ""


def pending_for_app(app_id):
    """The open technical round invite for one application (invited or in progress), or None. Used by hire/my.py."""
    with db.conn() as c:
        r = c.execute("SELECT id, status, task_id, created_at FROM tech_rounds WHERE app_id=? AND status IN ('invited','active','followup') "
                      "ORDER BY created_at DESC", (app_id,)).fetchone()
    return dict(r) if r else None


def _job_brief(job_id):
    if not job_id:
        return None
    try:
        j = core._job_brief(job_id)
        return {"id": j["id"], "title": j["title"], "org": j.get("org")}
    except Exception:
        return None


# ---------------------------------------------------------------- learner: catalog, invites, start
@router.get("/tech/tasks")
def tasks(lang: str = "en", u=Depends(learner)):
    return {"items": technical.catalog(lang), "kinds": list(technical.KINDS)}


@router.get("/tech/mine")
def mine(u=Depends(learner)):
    with db.conn() as c:
        rows = [dict(r) for r in c.execute("SELECT id, app_id, job_id, task_id, kind, status, note, overall, created_at, finished_at FROM tech_rounds "
                                           "WHERE learner_id=? ORDER BY created_at DESC LIMIT 30", (u["learner_id"],))]
    inv = [{**r, "job": _job_brief(r["job_id"])} for r in rows if r["status"] in ("invited", "active", "followup") and r["app_id"]]
    done = [{**r, "job": _job_brief(r["job_id"]), "title": technical.TASKS[r["task_id"]]["title"]["en"] if r["task_id"] in technical.TASKS else None}
            for r in rows if r["status"] == "done"][:5]
    return {"invites": inv, "recent": done}


class StartIn(BaseModel):
    round_id: str | None = None
    app_id: str | None = None
    kind: str | None = None
    task_id: str | None = None
    skill: str | None = None
    lang: str = "en"
    persona: str = "kavya"
    code_lang: str | None = None


def _public_state(r):
    st = r["state"]
    lang = st.get("lang", "en")
    return {"round_id": r["id"], "status": r["status"], "task": technical.serve(r["task_id"], st, lang), "persona": _persona(st.get("persona", "kavya")),
            "minutes": st.get("minutes"), "elapsed": _elapsed(st), "code_lang": st.get("code_lang"), "draft": st.get("draft"),
            "job": _job_brief(r["job_id"]), "app_id": r["app_id"], "practice": not r["app_id"],
            "question": (st.get("fus") or [None])[st.get("fi", 0)] if r["status"] == "followup" and st.get("fi", 0) < len(st.get("fus") or []) else None,
            "n_questions": len(st.get("fus") or []), "qi": st.get("fi", 0)}


@router.post("/tech/start")
def start(b: StartIn, u=Depends(learner)):
    lid = u["learner_id"]
    lang = b.lang if b.lang in ("en", "hi", "kn") else "en"
    r = None
    if b.round_id:
        r = _own(u, b.round_id)
    elif b.app_id:
        app = core.app_row(b.app_id)
        if app["learner_id"] != lid:
            raise core.Forbidden("This is not your application")
        p = pending_for_app(b.app_id)
        if not p:
            raise core.Bad("No technical round invite for this application")
        r = _row(p["id"])
    if r and r["status"] == "done":
        raise core.Conflict("This technical round is finished")
    if r and r["status"] == "cancelled":
        raise core.Conflict("This technical round invite was withdrawn")
    if r and r["status"] in ("active", "followup"):
        return {**_public_state(r), "resumed": True, "say": None}
    seed = random.randrange(1 << 30)
    rng = random.Random(seed)
    persona = b.persona if b.persona in interview.PERSONAS else "kavya"
    if r:   # an invite: the recruiter may have fixed the task or the kind
        st0 = r["state"]
        skills = _job_skills(r["job_id"])
        tid = r["task_id"] if r["task_id"] in technical.TASKS else technical.pick(skills, st0.get("kind") or r["kind"], _done_tasks(lid), rng)
        rid = r["id"]
    else:
        skills = [b.skill] if b.skill in data.skills() else _learner_skills(lid)
        tid = b.task_id if b.task_id in technical.TASKS else technical.pick(skills, b.kind, _done_tasks(lid), rng)
        rid = "tr_" + uuid.uuid4().hex[:12]
    task = technical.TASKS[tid]
    st = {"seed": seed, "lang": lang, "persona": persona, "name": _name(lid), "t0": time.time(), "minutes": task["minutes"],
          "code_lang": b.code_lang if b.code_lang in ("js", "py") else technical.default_code_lang(skills), "runs": [], "nudges": [],
          "fus": [], "fi": 0, "skills_from": skills[:12]}
    if r:
        _save(rid, st, task_id=tid, kind=task["kind"], status="active", lang=lang, started_at=db.now())
    else:
        with db.conn() as c:
            c.execute("INSERT INTO tech_rounds(id,learner_id,app_id,job_id,org_id,task_id,kind,status,lang,state_json,invited_by,note,overall,"
                      "created_at,started_at,finished_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                      (rid, lid, None, None, None, tid, task["kind"], "active", lang, db.dumps(st), None, None, None, db.now(), db.now(), None))
    r = _row(rid)
    P = interview.PERSONAS[persona]
    hello = technical._tr(technical.SAY["hello"], lang, name=st["name"].split()[0] if st["name"] else "", iv=P.get(lang) or P["en"],
                          title=technical._tr(task["title"], lang), puchu="पूछूँगी" if P["g"] == "f" else "पूछूँगा",
                          how=technical._tr(technical.SAY["how_" + task["kind"]], lang))
    return {**_public_state(r), "say": hello, "resumed": False}


# ---------------------------------------------------------------- learner: during the task
class EventIn(BaseModel):
    type: str = Field(default="run", max_length=20)          # run | measure | draft
    code: str | None = Field(default=None, max_length=MAX_CODE)
    code_lang: str | None = None
    passed: int | None = None
    total: int | None = None
    values: dict | None = None
    ms: int | None = None


@router.post("/tech/{rid}/event")
def event(rid: str, b: EventIn, u=Depends(learner)):
    r = _own(u, rid)
    if r["status"] != "active":
        return {"ok": False}
    st = r["state"]
    if b.code is not None:
        st["draft"] = b.code
    if b.code_lang in ("js", "py"):
        st["code_lang"] = b.code_lang
    if b.values is not None:
        st["draft_values"] = {k: v for k, v in list(b.values.items())[:6] if isinstance(v, (int, float, str))}
    if b.type in ("run", "measure"):
        st["runs"] = (st.get("runs") or [])[-(MAX_RUNS - 1):] + [{"t": _elapsed(st), "type": b.type, "code": (b.code or "")[:MAX_CODE] if b.type == "run" else None,
                                                                   "code_lang": st.get("code_lang"), "passed": b.passed, "total": b.total,
                                                                   "values": st.get("draft_values") if b.type == "measure" else None, "ms": b.ms}]
    _save(rid, st)
    return {"ok": True, "runs": len(st.get("runs") or [])}


class NudgeIn(BaseModel):
    code: str | None = Field(default=None, max_length=MAX_CODE)
    idle_s: int = 0


@router.post("/tech/{rid}/nudge")
def nudge(rid: str, b: NudgeIn, u=Depends(learner)):
    """The interviewer speaks up after a long stall: encouragement, then the task's hint, then a model hint (or a generic one)."""
    r = _own(u, rid)
    st = r["state"]
    n = len(st.get("nudges") or [])
    if r["status"] != "active" or n >= MAX_NUDGES:
        return {"say": None}
    lang = st.get("lang", "en")
    by = "rules"
    if n == 0:
        say = technical._tr(technical.NUDGE["generic1"], lang)
    elif n == 1:
        say = technical.hint(r["task_id"], lang)
    else:
        say = None
        from .. import config, llm
        if config.llm_ready() and b.code:
            out = llm.complete_json_timed(
                "You are a kind technical interviewer. The candidate has been stuck for a while. Give ONE short spoken hint (max 2 sentences) "
                "about their current code: point at what to look at next. Never give the solution or code. "
                f"Write in language code '{lang}'. Return JSON {{\"text\": \"...\"}}",
                f"Task: {technical.serve(r['task_id'], st, 'en').get('statement')}\nTheir code so far:\n{(b.code or '')[:2500]}", timeout=5, temperature=0.4)
            if out and isinstance(out.get("text"), str) and 5 < len(out["text"]) < 300:
                say, by = out["text"].strip(), "model"
        say = say or technical._tr(technical.NUDGE["generic2"], lang)
    st.setdefault("nudges", []).append({"t": _elapsed(st), "idle_s": max(0, int(b.idle_s)), "say": say, "by": by})
    _save(rid, st)
    return {"say": say, "n": n + 1}


@router.post("/tech/{rid}/hidden")
def hidden(rid: str, u=Depends(learner)):
    """Hidden test inputs for this attempt, served only at submit time. The expected outputs never leave the server."""
    r = _own(u, rid)
    if r["status"] != "active" or r["kind"] != "code":
        raise core.Conflict("Hidden tests are only for an open coding round")
    st = r["state"]
    if not st.get("hidden"):
        st["hidden"] = technical.code_hidden(technical.TASKS[r["task_id"]], random.Random(st["seed"] + 7))
        st["hidden_at"] = _elapsed(st)
        _save(rid, st)
    return {"tests": [{"i": i, "args": h["args"]} for i, h in enumerate(st["hidden"])]}


class SubmitIn(BaseModel):
    code: str | None = Field(default=None, max_length=MAX_CODE)
    code_lang: str | None = None
    outputs: list | None = None
    sample_outputs: list | None = None
    answer: str | None = Field(default=None, max_length=200)
    steps: str | None = Field(default=None, max_length=4000)
    values: dict | None = None
    measures: int = 0
    integrity: dict | None = None
    auto: bool = False


def _clean_outputs(xs):
    out = []
    for o in (xs or [])[:40]:
        if not isinstance(o, dict):
            out.append({})
            continue
        d = {}
        if "value" in o:
            v = technical.safe_args(o["value"])
            if v is not None or o["value"] is None:
                d["value"] = v
        if isinstance(o.get("error"), str):
            d["error"] = o["error"][:200]
        if technical.is_finite_num(o.get("ms")):
            d["ms"] = round(float(o["ms"]), 1)
        out.append(d)
    return out


def _grade_public(g, kind):
    keep = ("verified", "client_passed", "client_mismatch", "correctness", "approach", "passed", "total", "hidden_passed", "hidden_total", "tests", "answer", "steps_expected", "reading", "values")
    return {k: g[k] for k in keep if k in g}


def _verify_on_server(tid, st, sub, g_client):
    """Re-run the submitted code on the server (sandbox.py). When that works the server's outputs are graded and the
    browser's are kept only to spot a mismatch; otherwise the browser's outputs stand, marked client-reported."""
    task = technical.TASKS[tid]
    samples = [json.loads(json.dumps(a)) for a in task["samples"]]
    res = sandbox.verify(sub["code_lang"], sub["code"], task["fn"][sub["code_lang"]], samples + [h["args"] for h in st.get("hidden") or []])
    if not res:
        return {**g_client, "verified": "client"}
    client_passed = g_client.get("passed")
    sub["client_outputs"], sub["client_sample_outputs"] = sub["outputs"], sub["sample_outputs"]
    sub["sample_outputs"], sub["outputs"] = _clean_outputs(res[:len(samples)]), _clean_outputs(res[len(samples):])
    g = technical.grade(tid, st, sub)
    return {**g, "verified": "server", "client_passed": client_passed, "client_mismatch": client_passed != g.get("passed")}


@router.post("/tech/{rid}/submit")
def submit(rid: str, b: SubmitIn, u=Depends(learner)):
    r = _own(u, rid)
    if r["status"] != "active":
        raise core.Conflict("Already submitted")
    st = r["state"]
    if b.integrity:
        st["integrity"] = technical.integrity_grade(b.integrity, interview.proctor_grade)
    sub = {"code": (b.code or "")[:MAX_CODE], "code_lang": b.code_lang if b.code_lang in ("js", "py") else st.get("code_lang", "js"),
           "outputs": _clean_outputs(b.outputs), "sample_outputs": _clean_outputs(b.sample_outputs), "answer": b.answer or "",
           "steps": b.steps or "", "values": {k: v for k, v in list((b.values or {}).items())[:6] if isinstance(v, (int, float, str))},
           "measures": max(0, int(b.measures or 0)), "auto": b.auto, "t": _elapsed(st)}
    if r["kind"] == "code" and not st.get("hidden"):
        st["hidden"] = technical.code_hidden(technical.TASKS[r["task_id"]], random.Random(st["seed"] + 7))
    g = technical.grade(r["task_id"], st, sub)
    if r["kind"] == "code":
        g = _verify_on_server(r["task_id"], st, sub, g)
    m = technical.llm_approach(r["task_id"], st, sub)
    if m:
        g["approach"] = {"score": round((g["approach"]["score"] + m["score"]) / 2), "why": g["approach"]["why"] + [f"Model review ({m['score']}/4): {m['reason']}"],
                         "by": "rules+model", "rules": g["approach"]["score"], "model": m["score"]}
    st["sub"], st["grade"] = sub, g
    P = _persona(st.get("persona", "kavya"))
    fus = technical.llm_followups(r["task_id"], st, sub, st.get("lang", "en"), P["name"]) or technical.followups(r["task_id"], st, st.get("lang", "en"))
    st["fus"] = [{**q, "by": "model" if q.get("by") == "model" else q.get("by", "rules")} for q in fus]
    st["fi"] = 0
    _save(rid, st, status="followup")
    lang = st.get("lang", "en")
    q = st["fus"][0]
    return {"grade": _grade_public(g, r["kind"]), "question": q, "qi": 0, "n_questions": len(st["fus"]),
            "say": technical._tr(technical.SAY["submitted"], lang) + " " + q["text"]}


class AnswerIn(BaseModel):
    text: str = Field(default="", max_length=4000)
    mode: str = "text"
    ms: int = 0
    integrity: dict | None = None


@router.post("/tech/{rid}/answer")
def answer(rid: str, b: AnswerIn, u=Depends(learner)):
    r = _own(u, rid)
    if r["status"] != "followup":
        raise core.Conflict("No question is open")
    st = r["state"]
    if b.integrity:
        st["integrity"] = technical.integrity_grade(b.integrity, interview.proctor_grade)
    fi = st.get("fi", 0)
    q = st["fus"][fi]
    sc = technical.score_followup(q, b.text, st.get("lang", "en"), (st.get("sub") or {}).get("code") or (st.get("sub") or {}).get("steps") or "")
    st["fus"][fi] = {**q, "a": b.text.strip(), "mode": "voice" if b.mode == "voice" else "text", "ms": max(0, int(b.ms or 0)), **sc}
    st["fi"] = fi + 1
    lang = st.get("lang", "en")
    if st["fi"] < len(st["fus"]):
        _save(rid, st)
        nq = st["fus"][st["fi"]]
        return {"done": False, "question": nq, "qi": st["fi"], "n_questions": len(st["fus"]), "last": {"score": sc["score"], "reason": sc["reason"]},
                "say": technical._tr(technical.SAY["next"], lang) + " " + nq["text"]}
    _save(rid, st)
    res = finish_round(rid)
    return {"done": True, "last": {"score": sc["score"], "reason": sc["reason"]}, "result": res,
            "say": technical._tr(technical.SAY["bye"], lang, name=(st.get("name") or "").split()[0] if st.get("name") else "")}


class FinishIn(BaseModel):
    integrity: dict | None = None


def finish_round(rid):
    """Rubric, evidence on each task skill (level capped at 3: one timed task), application refresh. Idempotent."""
    r = _row(rid)
    st = r["state"]
    if r["status"] == "done":
        return learner_view(r)
    if not st.get("grade"):
        sub = {"code": st.get("draft") or "", "code_lang": st.get("code_lang", "js"), "outputs": [], "sample_outputs": [], "answer": "", "steps": "",
               "values": st.get("draft_values") or {}, "measures": 0, "auto": True, "t": _elapsed(st), "ended_early": True}
        if r["kind"] == "code" and not st.get("hidden"):
            st["hidden"] = technical.code_hidden(technical.TASKS[r["task_id"]], random.Random(st["seed"] + 7))
        st["sub"], st["grade"] = sub, technical.grade(r["task_id"], st, sub)
    rub = technical.rubric(st["grade"], st.get("fus") or [])
    st["rubric"] = rub
    st["minutes_used"] = round(_elapsed(st) / 60, 1)
    task = technical.TASKS[r["task_id"]]
    skills = list(task["skills"])
    if r["kind"] == "code":
        skills.append("S01" if (st.get("sub") or {}).get("code_lang") == "py" else "S02")
    g = st["grade"]
    text = (f"Technical round ({task['kind']}: {task['title']['en']}): correctness {rub['correctness']}/4, approach {rub['approach']}/4, "
            f"explanation {rub['explanation']}/4, overall {rub['overall']}/100. Level capped at {rub['level_cap']}: one timed task.")
    with db.conn() as c:
        for s in dict.fromkeys(skills):
            if s not in data.skills():
                continue
            detail = {"text": text, "round_id": rid, "task_id": r["task_id"], "kind": task["kind"], "rubric": rub, "passed": g.get("passed"),
                      "total": g.get("total"), "proctor": st.get("integrity"), "capped": True, "practice": not r["app_id"]}
            c.execute("INSERT INTO evidence(learner_id,skill_id,source,level,detail_json,created_at) VALUES(?,?,?,?,?,?)",
                      (r["learner_id"], s, "technical", rub["level"], db.dumps(detail), db.now()))
    _save(rid, st, status="done", overall=rub["overall"], finished_at=db.now())
    if r["app_id"]:
        try:
            from .. import jobs
            jobs.get_application(r["app_id"], refresh=True)
        except Exception:
            pass
    return learner_view(_row(rid))


@router.post("/tech/{rid}/finish")
def finish(rid: str, b: FinishIn, u=Depends(learner)):
    r = _own(u, rid)
    if b.integrity and r["status"] != "done":
        st = r["state"]
        st["integrity"] = technical.integrity_grade(b.integrity, interview.proctor_grade)
        _save(rid, st)
    return finish_round(rid)


class IntegrityIn(BaseModel):
    integrity: dict


@router.post("/tech/{rid}/integrity")
def integrity(rid: str, b: IntegrityIn, u=Depends(learner)):
    r = _own(u, rid)
    if r["status"] == "done":
        return {"ok": False}
    st = r["state"]
    st["integrity"] = technical.integrity_grade(b.integrity, interview.proctor_grade)
    _save(rid, st)
    return {"ok": True, "risk": st["integrity"]["risk"]}


class SnapIn(BaseModel):
    screen: str | None = Field(default=None, max_length=MAX_IMG)
    cam: str | None = Field(default=None, max_length=MAX_IMG)
    counts: dict | None = None
    surface: str | None = Field(default=None, max_length=20)


@router.post("/tech/{rid}/snap")
def snap(rid: str, b: SnapIn, u=Depends(learner)):
    """One low-res screen frame and one camera frame (about every 20 s), kept for the recruiter's integrity timeline."""
    r = _own(u, rid)
    if r["status"] == "done":
        return {"ok": False}
    imgs = {k: v for k, v in (("screen", b.screen), ("cam", b.cam)) if v and IMG_RX.match(v)}
    if not imgs:
        raise core.Bad("No image")
    with db.conn() as c:
        n = c.execute("SELECT COUNT(*) AS n FROM tech_snaps WHERE round_id=?", (rid,)).fetchone()["n"]
        if n >= MAX_SNAPS:
            return {"ok": False, "n": n}
        counts = {k: int(v) for k, v in (b.counts or {}).items() if isinstance(v, (int, float)) and k in interview.PROCTOR_FIELDS + technical.SCREEN_FIELDS}
        c.execute("INSERT INTO tech_snaps(round_id,t,screen,cam,surface,counts_json,at) VALUES(?,?,?,?,?,?,?)",
                  (rid, _elapsed(r["state"]), imgs.get("screen"), imgs.get("cam"), (b.surface or "")[:20], db.dumps(counts), db.now()))
    return {"ok": True, "n": n + 1}


# ---------------------------------------------------------------- views
def _timeline(st):
    ev = [{"t": x["t"], "kind": x["type"], "passed": x.get("passed"), "total": x.get("total")} for x in st.get("runs") or []]
    ev += [{"t": x["t"], "kind": "nudge", "say": x["say"]} for x in st.get("nudges") or []]
    if st.get("hidden_at") is not None:
        ev.append({"t": st["hidden_at"], "kind": "hidden"})
    if st.get("sub"):
        ev.append({"t": st["sub"].get("t", 0), "kind": "submit", "auto": st["sub"].get("auto")})
    return sorted(ev, key=lambda x: x["t"])


def learner_view(r):
    st = r["state"]
    g = st.get("grade") or {}
    task = technical.TASKS.get(r["task_id"])
    return {"round_id": r["id"], "status": r["status"], "kind": r["kind"], "task_id": r["task_id"],
            "title": technical._tr(task["title"], st.get("lang", "en")) if task else r["task_id"], "job": _job_brief(r["job_id"]), "app_id": r["app_id"],
            "rubric": st.get("rubric"), "grade": _grade_public(g, r["kind"]) if g else None,
            "followups": [{k: f.get(k) for k in ("focus", "text", "a", "score", "reason", "criteria", "mode", "scorer")} for f in st.get("fus") or []],
            "integrity": st.get("integrity"), "minutes": st.get("minutes_used"), "runs": len(st.get("runs") or []), "nudges": len(st.get("nudges") or []),
            "finished_at": r.get("finished_at"), "code": (st.get("sub") or {}).get("code"), "code_lang": (st.get("sub") or {}).get("code_lang"),
            "answer": (st.get("sub") or {}).get("answer"), "steps": (st.get("sub") or {}).get("steps"), "values": (st.get("sub") or {}).get("values")}


@router.get("/tech/{rid}")
def get_round(rid: str, u=Depends(learner)):
    return learner_view(_own(u, rid))


# ---------------------------------------------------------------- recruiter
class InviteIn(BaseModel):
    kind: str | None = None          # code | logic | circuit | None (pick from the job's skills)
    task_id: str | None = None
    note: str = Field(default="", max_length=300)


@router.post("/apps/{aid}/tech/invite")
def invite(aid: str, b: InviteIn, cx=Depends(core.member)):
    row = core.can_app(cx, aid)
    if cx.get("team_role") == "interviewer":
        raise core.Forbidden("Interviewers cannot send invites")
    p = pending_for_app(aid)
    if p:
        return {"round_id": p["id"], "status": p["status"], "already": True}
    kind = b.kind if b.kind in technical.KINDS else None
    tid = b.task_id if b.task_id in technical.TASKS else None
    if tid:
        kind = technical.TASKS[tid]["kind"]
    if not kind:
        kind = technical.TASKS[technical.pick(_job_skills(row["job_id"]), None, (), random.Random(aid))]["kind"]
    rid = "tr_" + uuid.uuid4().hex[:12]
    with db.conn() as c:
        c.execute("INSERT INTO tech_rounds(id,learner_id,app_id,job_id,org_id,task_id,kind,status,lang,state_json,invited_by,note,overall,"
                  "created_at,started_at,finished_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                  (rid, row["learner_id"], aid, row["job_id"], cx["org_id"], tid, kind, "invited", None, db.dumps({"kind": kind}), cx["user_id"],
                   (b.note or "")[:300], None, db.now(), None, None))
    core.audit(cx, "app.tech_invite", job_id=row["job_id"], app_id=aid, detail={"kind": kind, "task_id": tid})
    job = core._job_brief(row["job_id"])
    core.notify_learner(row["learner_id"], org_id=cx["org_id"], app_id=aid, job_id=row["job_id"], kind="stage",
                        title=f"Technical round for {job['title']}",
                        body=f"{cx['org_name']} invites you to a technical round for {job['title']}: one hands-on task (about 15 to 25 minutes), "
                             "then 2 or 3 questions about your work. It is proctored: camera, full screen and screen sharing. "
                             + ((b.note or "").strip() + " " if b.note else "") + "Start it when you are ready.",
                        action={"type": "start_technical", "href": f"/l/technical?round={rid}"})
    return {"round_id": rid, "status": "invited", "kind": kind, "task_id": tid}


@router.post("/apps/{aid}/tech/{rid}/cancel")
def cancel_invite(aid: str, rid: str, cx=Depends(core.member)):
    """Withdraw an invite the candidate has not started. The tab then offers a fresh invite."""
    row = core.can_app(cx, aid)
    if cx.get("team_role") == "interviewer":
        raise core.Forbidden("Interviewers cannot cancel invites")
    r = _row(rid)
    if r["app_id"] != aid:
        raise core.NotFound("technical round not found")
    if r["status"] != "invited":
        raise core.Conflict("Only an invite that has not been started can be cancelled")
    _save(rid, r["state"], status="cancelled", finished_at=db.now())
    core.audit(cx, "app.tech_cancel", job_id=row["job_id"], app_id=aid, detail={"round_id": rid})
    job = core._job_brief(row["job_id"])
    core.notify_learner(row["learner_id"], org_id=cx["org_id"], app_id=aid, job_id=row["job_id"], kind="stage",
                        title=f"Technical round withdrawn for {job['title']}",
                        body=f"{cx['org_name']} withdrew the technical round invite for {job['title']}. You do not need to do anything.")
    return {"round_id": rid, "status": "cancelled"}


def _snaps_meta(rid, blind):
    with db.conn() as c:
        rows = [dict(r) for r in c.execute("SELECT id, t, surface, counts_json, cam IS NOT NULL AS has_cam, screen IS NOT NULL AS has_screen "
                                           "FROM tech_snaps WHERE round_id=? ORDER BY t, id", (rid,))]
    return [{"id": r["id"], "t": r["t"], "surface": r["surface"], "counts": db.loads(r["counts_json"]) or {},
             "has_cam": bool(r["has_cam"]) and not blind, "has_screen": bool(r["has_screen"])} for r in rows]


def _scrub(text, name):
    """Blind review: the candidate's own words lose their name, emails and phone numbers."""
    t = text or ""
    for part in {name, *(name or "").split()}:
        if part and len(part) > 2:
            t = re.sub(r"\b" + re.escape(part) + r"\b", "[name hidden]", t, flags=re.I)
    t = re.sub(r"[\w.+-]+@[\w-]+\.[\w.]+", "[email hidden]", t)
    return re.sub(r"\+?\d[\d -]{8,}\d", "[phone hidden]", t)


def recruiter_view(r, blind):
    st = r["state"]
    base = learner_view(r)
    if blind:
        nm = st.get("name") or _name(r["learner_id"])
        base["followups"] = [{**f, "a": _scrub(f.get("a"), nm)} for f in base["followups"]]
        base["steps"] = _scrub(base.get("steps"), nm)
        base["code"] = _scrub(base.get("code"), nm)
    task = technical.TASKS.get(r["task_id"])
    runs = [{k: x.get(k) for k in ("t", "type", "passed", "total", "code_lang", "values", "ms")} | {"code": x.get("code")} for x in st.get("runs") or []]
    return {**base, "invited_at": r["created_at"], "started_at": r.get("started_at"), "note": r.get("note"),
            "statement": technical.serve(r["task_id"], st, "en")["statement"] if task and st.get("seed") is not None else None,
            "level": task["level"] if task else None, "skills": [{"skill_id": s, "name": core.skill_name(s)} for s in (task["skills"] if task else [])],
            "runs_detail": runs, "nudges_detail": st.get("nudges") or [], "timeline": _timeline(st), "snaps": _snaps_meta(r["id"], blind),
            "blind": blind, "elapsed": st.get("minutes_used"), "approach_by": ((st.get("grade") or {}).get("approach") or {}).get("by")}


@router.get("/apps/{aid}/tech")
def app_tech(aid: str, cx=Depends(core.member)):
    row = core.can_app(cx, aid)
    blind = not core.is_revealed(aid)
    with db.conn() as c:
        ids = [x["id"] for x in c.execute("SELECT id FROM tech_rounds WHERE app_id=? ORDER BY created_at DESC", (aid,))]
    rounds = [recruiter_view(_row(i), blind) for i in ids]
    return {"rounds": rounds, "can_invite": cx.get("team_role") != "interviewer" and row["stage"] in core.ACTIVE and not pending_for_app(aid),
            "catalog": technical.catalog("en"), "blind": blind}


@router.get("/apps/{aid}/tech/{rid}/snaps")
def app_tech_snaps(aid: str, rid: str, cx=Depends(core.member)):
    core.can_app(cx, aid)
    r = _row(rid)
    if r["app_id"] != aid:
        raise core.NotFound("technical round not found")
    blind = not core.is_revealed(aid)
    with db.conn() as c:
        rows = [dict(x) for x in c.execute("SELECT id, t, screen, cam, surface, counts_json FROM tech_snaps WHERE round_id=? ORDER BY t, id", (rid,))]
    return {"items": [{"id": x["id"], "t": x["t"], "screen": x["screen"], "cam": None if blind else x["cam"], "surface": x["surface"],
                       "counts": db.loads(x["counts_json"]) or {}} for x in rows], "blind": blind}
