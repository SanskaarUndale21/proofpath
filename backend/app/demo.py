"""Pinned demo data: the exact state the live demo script (docs/DEMO.md) expects, rebuilt the same way every time.

On top of seed.run() (120 kit learners, Asha with an interview invite on Rao's Python job, a rejection with
feedback, the placement cell; story() below makes Asha and Imran mid journey) this adds:
  - the 5 resumes in dist/resumes as applicants on Rao's "Junior software developer" job, already screened:
    resume text parsed by rules, every claimed GitHub repo checked from a pinned snapshot of the real GitHub answers
    (demo_data/github_snapshot.json, captured once by backend/scripts/capture_demo_github.py), so the result is the
    same offline and does not depend on GitHub rate limits. Their skill levels are simulated challenge history
    (labelled so), the project checks are real.
  - a fixed verify code for Asha's latest credential (VERIFY_CODE), so the verify step can be typed from the script.

build() is idempotent. reset() = fresh seed + build(). POST /api/demo/reset runs reset() on the hosted demo, only when
DEMO_LOGIN is on and DEMO_RESET_TOKEN is set and matches.
"""
import hmac
import json
import threading
import time
from pathlib import Path

from fastapi import APIRouter, Header, HTTPException

from . import claims, config, credential, db, profile

HERE = Path(__file__).resolve().parent / "demo_data"
VERIFY_CODE = "202631031"   # Asha (L031): 9 digits, typed on /verify during the demo
DEMO_JOB_ROLE = "J01"       # Rao's "Junior software developer, Python and SQL"

# the 5 demo resumes: who they are and the simulated challenge history behind them (J01 skills: Python S01, Git S04,
# SQL S05, Debugging S07, Data structures S06, Problem solving S32, Teamwork S18). Good resumes: proven work.
# Bad resumes: claims far above what they could show.
CANDIDATES = [
    {"id": "D001", "stem": "01_GOOD_Aarav_Deshpande_VLSI", "name": "Aarav Deshpande", "lang": "kn", "kind": "good",
     "levels": {"S01": 2, "S04": 3, "S07": 2, "S06": 2, "S32": 3}},
    {"id": "D002", "stem": "02_GOOD_Meera_Kulkarni_FullStack", "name": "Meera Kulkarni", "lang": "kn", "kind": "good",
     "levels": {"S01": 3, "S04": 3, "S05": 2, "S07": 3, "S06": 2, "S32": 2, "S18": 2}},
    {"id": "D003", "stem": "03_GOOD_Kiran_Patil_AI_ML", "name": "Kiran Patil", "lang": "kn", "kind": "good",
     "levels": {"S01": 3, "S04": 2, "S05": 2, "S07": 2, "S06": 2, "S32": 3}},
    {"id": "D004", "stem": "04_BAD_Rohit_Verma_keyword_stuffed", "name": "Rohit Verma", "lang": "hi", "kind": "keyword_stuffed",
     "levels": {"S01": 1, "S05": 1}},
    {"id": "D005", "stem": "05_BAD_Neha_Joshi_borrowed_projects", "name": "Neha Joshi", "lang": "en", "kind": "borrowed_projects",
     "levels": {"S01": 1}},
]
IDS = [c["id"] for c in CANDIDATES]
_lock = threading.Lock()


def _load(name):
    p = HERE / name
    return json.loads(p.read_text(encoding="utf-8")) if p.exists() else {}


def resumes() -> dict:
    return _load("resumes.json")


def snapshot() -> dict:
    return _load("github_snapshot.json")


def load_snapshot():
    """Put the pinned GitHub answers in gh_cache (fresh), so project checks read them instead of the network."""
    rows = (snapshot().get("answers") or {})
    now = time.time()
    with db.conn() as c:
        c.executemany("INSERT INTO gh_cache(key,body,fetched_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET "
                      "body=excluded.body, fetched_at=excluded.fetched_at", [(k, db.dumps(v), now) for k, v in rows.items()])
    return len(rows)


def demo_job_id() -> str | None:
    with db.conn() as c:
        r = c.execute("SELECT j.id FROM jobs j JOIN users u ON u.id=j.recruiter_id WHERE u.handle='rao' AND j.role_id=? "
                      "ORDER BY j.created_at LIMIT 1", (DEMO_JOB_ROLE,)).fetchone()
    return r["id"] if r else None


def _clear(lid):
    with db.conn() as c:
        aids = [r["id"] for r in c.execute("SELECT id FROM applications WHERE learner_id=?", (lid,))]
        for t, col in [("evidence", "learner_id"), ("credentials", "learner_id"), ("resumes", "learner_id"), ("projects", "learner_id"),
                       ("applications", "learner_id"), ("learners", "id")]:
            c.execute(f"DELETE FROM {t} WHERE {col}=?", (lid,))
        for aid in aids:
            c.execute("DELETE FROM app_interviews WHERE app_id=?", (aid,))


def clear():
    """Remove the 5 demo candidates and everything hanging off them (a plain reseed would leave their resumes behind)."""
    for lid in IDS:
        _clear(lid)


def _candidate(cand, text, job_id, at):
    from . import jobs
    lid = cand["id"]
    _clear(lid)
    meta = {"claimed_skills": sorted(cand["levels"]), "artefacts": ["resume"], "preferred_language": cand["lang"],
            "demo": "dist/resumes/" + cand["stem"] + ".pdf"}
    with db.conn() as c:
        c.execute("INSERT INTO learners(id,display_name,lang,target_role,weekly_hours,connectivity,device,is_mock,meta_json,created_at)"
                  " VALUES(?,?,?,?,?,?,?,?,?,?)", (lid, cand["name"], cand["lang"], DEMO_JOB_ROLE, 8, "stable", "laptop", 1, db.dumps(meta), at))
        for sid, lvl in cand["levels"].items():
            c.execute("INSERT INTO evidence(learner_id,skill_id,source,level,detail_json,created_at) VALUES(?,?,?,?,?,?)",
                      (lid, sid, "seed", lvl, db.dumps({"text": f"level {lvl}, simulated challenge history for the demo"}), at))
    credential.issue(profile.build(lid), issued_at=at)
    cl = claims.save_resume(lid, text, use_ai=False)
    projects = []
    for r in cl["repos"][:4]:
        try:
            projects.append(claims.add_project(lid, "https://github.com/" + r, cl.get("github_user")))
        except Exception as e:   # snapshot missing a repo: leave it unchecked rather than fail the reset
            projects.append({"repo": r, "error": str(e)})
    with db.conn() as c:
        c.execute("UPDATE resumes SET created_at=? WHERE learner_id=?", (at, lid))
    app = jobs.apply(job_id, lid, at=at)
    return {"id": lid, "name": cand["name"], "kind": cand["kind"], "app_id": app["id"],
            "projects": [{"repo": (p.get("owner", "") + "/" + p.get("repo", "")) if "owner" in p else p.get("repo"),
                          "score": (p.get("report") or {}).get("score"), "band": (p.get("report") or {}).get("band"),
                          "error": p.get("error")} for p in projects]}


def _pin_verify_code(lid="L031"):
    cid = credential.latest_id(lid)
    if not cid:
        return None
    with db.conn() as c:
        c.execute("DELETE FROM cred_codes WHERE code=? OR cred_id=?", (VERIFY_CODE, cid))
        c.execute("INSERT INTO cred_codes(code,cred_id,created_at) VALUES(?,?,?)", (VERIFY_CODE, cid, db.now()))
    return cid


def build() -> dict:
    """Add the pinned demo state on top of a seeded database. Safe to run again: same rows, same answers."""
    from .hire import seed_hire
    job_id = demo_job_id()
    if not job_id:
        raise RuntimeError("Rao's demo job is missing: run the seed first")
    load_snapshot()
    texts = resumes()
    out = []
    for i, cand in enumerate(CANDIDATES):
        r = texts.get(cand["stem"])
        if r:
            out.append(_candidate(cand, r["text"], job_id, seed_hire.ago(6 - i)))
    return {"job_id": job_id, "candidates": out, "verify_code": VERIFY_CODE, "verify_cred": _pin_verify_code(),
            "asha": asha_state()}


# ---------------------------------------------------------------- the two demo learners' story (seed.run calls story())
# Activity tables a plain reseed leaves behind for a mock learner: cleared for the demo learners so a reset is exact.
STORY_IDS = ("L031", "L032")
_ACTIVITY = ["sessions", "interviews", "progress", "xp_events", "learner_tracks", "learner_focus", "notify_outbox",
             "integrity_sessions", "integrity_events", "integrity_appeals", "tech_rounds", "identity_checks"]
STORY_TAG = "demo_story"

# Asha (L031), target Technical support associate (J06: S24 3, S16 3, S23 2, S25 2, S17 2). Mid journey: 3 of 5 proven,
# Customer handling one level short, Written communication two short. (skill, source, level, days ago, detail)
ASHA = [
    ("S16", "items", 1, 11, {"text": "5 of 8 adaptive items correct, ability -0.62 (+/- 0.55)", "theta": -0.62, "se": 0.55, "n": 8}),
    ("S23", "items", 2, 10, {"text": "9 of 13 adaptive items correct, ability +0.21 (+/- 0.41)", "theta": 0.21, "se": 0.41, "n": 13}),
    ("S17", "items", 2, 8, {"text": "8 of 12 adaptive items correct, ability +0.10 (+/- 0.44)", "theta": 0.10, "se": 0.44, "n": 12}),
    ("S23", "task", 2, 6, {"text": "Task P5: rubric 2/4. Found the printer was offline and walked the caller through it; no check that it printed.",
                           "scorer": "rubric", "criteria": {"example": True, "reasoning": True, "tradeoff or check": False, "specific": True}}),
    ("S24", "task", 2, 6, {"text": "Task P5: rubric 2/4. Calm and polite, repeated the problem back; did not set a time to call again.",
                           "scorer": "rubric", "criteria": {"example": True, "reasoning": True, "tradeoff or check": False, "specific": True}}),
    ("S25", "sandbox", 3, 4, {"text": "12 of 14 adaptive items correct, ability +0.94 (+/- 0.36). Job simulations in the Sandbox: "
                                      "logged, prioritised and routed 6 clinic tickets", "theta": 0.94, "se": 0.36, "n": 14}),
]
ASHA_IV = [  # practice AI interview for her target role, 3 days ago, camera on, nothing flagged
    ("D1", "S24", 2, "A clinic receptionist calls, angry: the billing screen froze during a queue of patients. What do you do?",
     "First I tell her I understand the queue is waiting. I ask what she sees on the screen, then I ask her to note the patient "
     "names on paper so nobody is lost, and I restart the billing app with her on the line.", "Keeps the caller calm and gives a "
     "workaround first; no follow-up time agreed."),
    ("D2", "S17", 2, "Explain to the clinic owner, in simple words, why the Wi-Fi drops when the microwave is on.",
     "Both use the same kind of radio waves, so the microwave makes noise on the same channel. Moving the router or changing "
     "the channel to 5 GHz stops it.", "Clear and correct, in plain words; could check that the owner understood."),
]
# Imran (L032), self-taught, target QA tester (J04: S09 2, S30 2, S31 3, S16 2, S07 1): 4 of 5 proven, strong project.
IMRAN = [
    ("S07", "items", 2, 3, {"text": "9 of 13 adaptive items correct, ability +0.30 (+/- 0.40)", "theta": 0.30, "se": 0.40, "n": 13}),
    ("S30", "task", 2, 7, {"text": "Task P4: rubric 2/4. Steps to reproduce and expected result present; one edge case missed.",
                           "scorer": "rubric", "criteria": {"example": True, "reasoning": True, "tradeoff or check": False, "specific": True}}),
    ("S31", "task", 3, 7, {"text": "Task P4: rubric 3/4. Spotted the wrong total and the date bug, both with exact inputs.",
                           "scorer": "rubric", "criteria": {"example": True, "reasoning": True, "tradeoff or check": True, "specific": True}}),
    ("S16", "task", 1, 7, {"text": "Task P4: rubric 1/4. The bug report title is vague and the actual result is missing.",
                           "scorer": "rubric", "criteria": {"example": True, "reasoning": False, "tradeoff or check": False, "specific": False}}),
    ("S31", "items", 3, 5, {"text": "12 of 14 adaptive items correct, ability +1.02 (+/- 0.35)", "theta": 1.02, "se": 0.35, "n": 14}),
    ("S30", "sandbox", 2, 2, {"text": "10 of 13 adaptive items correct, ability +0.48 (+/- 0.40). Job simulations in the Sandbox: "
                                      "wrote test cases for a bus booking page", "theta": 0.48, "se": 0.40, "n": 13}),
]


def _ev(c, lid, sid, source, level, at, detail):
    c.execute("INSERT INTO evidence(learner_id,skill_id,source,level,detail_json,created_at) VALUES(?,?,?,?,?,?)",
              (lid, sid, source, level, db.dumps({**detail, "story": STORY_TAG}), at))


def _clear_activity():
    # only tables this database already has (a failed statement would abort the seed's Postgres transaction)
    q = ("SELECT table_name AS name FROM information_schema.tables WHERE table_schema='public'" if db.is_pg()
         else "SELECT name FROM sqlite_master WHERE type='table'")
    with db.conn() as c:
        have = {r["name"] for r in c.execute(q)}
        for t in _ACTIVITY:
            if t in have:
                c.executemany(f"DELETE FROM {t} WHERE learner_id=?", [(l,) for l in STORY_IDS])


def _tick_plan(lid, days, left=1):
    """Mark the learning plan's steps done except the last `left` (the step still to learn), one active day each."""
    from . import journey
    _, rm = journey.plan(lid)
    items = [i for w in rm["weeks"] for i in w["items"]]
    todo = items[:len(items) - left] if left else items
    with db.conn() as c:
        for k, it in enumerate(todo):
            d = days[k % len(days)]
            kind, ref = ("read", it["resource_id"]) if it["resource_id"].startswith("notes:") else ("lesson", it["resource_id"])
            c.execute("INSERT INTO progress(learner_id,kind,ref,skill_id,minutes,created_at) VALUES(?,?,?,?,?,?)",
                      (lid, kind, ref[:40], it["skill_id"], min(30, it.get("minutes") or 15), _ago(d, 2 + k % 5)))
        for d in days:   # a short practice every active day, so the streak and the week view are real
            c.execute("INSERT INTO progress(learner_id,kind,ref,skill_id,minutes,created_at) VALUES(?,?,?,?,?,?)",
                      (lid, "sandbox", "practice", None, 12, _ago(d, 1)))


def _ago(days, hours=0):
    from .hire import seed_hire
    return seed_hire.ago(days, hours)


def story():
    """Asha and Imran as coherent mid-journey learners: proof rows with sources (challenge, sandbox, task, interview,
    proctoring clear), a practice interview, lessons done on consecutive days, a project for Imran and a new signed
    credential version. Runs inside seed.run after the kit evidence and before the hiring seed, so their applications
    are screened with this proof. Deterministic apart from dates, which are relative to now."""
    from .seed import _gh_checks, _gh_report, _interview_row, _turn
    from .interview import proctor_grade
    _clear_activity()
    with db.conn() as c:
        have = {r["id"] for r in c.execute("SELECT id FROM learners WHERE id IN (?,?)", STORY_IDS)}
    if "L031" in have:
        with db.conn() as c:
            for sid, src, lvl, d, det in ASHA:
                _ev(c, "L031", sid, src, lvl, _ago(d, 3), det)
        iid, at = f"iv_{STORY_TAG}_asha", _ago(3, 4)
        crit = {"example": True, "reasoning": True, "tradeoff or check": False, "specific": True}
        turns = [_turn(t, "main", q, a, sc, "next", "enough evidence for this task", crit, why) for t, _, sc, q, a, why in ASHA_IV]
        st, scores = _interview_row(iid, "L031", None, "Asha", {"title": "Practice: Technical support associate", "org": "HireUp practice"},
                                    turns, {"tab_hidden": 0}, {t: [s] for t, s, *_ in ASHA_IV})
        st["practice"] = True
        with db.conn() as c:
            c.execute("INSERT INTO interviews(id,learner_id,role_id,lang,state_json,status,created_at) VALUES(?,?,?,?,?,?,?)",
                      (iid, "L031", "J06", "kn", db.dumps(st), "done", at))
            for t, sid, *_ in ASHA_IV:
                sc = scores[t]
                _ev(c, "L031", sid, "interview", sc["score"], at, {
                    "text": f"Interview task {t}: rubric {sc['score']}/4. {sc['reason']}", "quotes": sc["quotes"], "scorer": "rubric",
                    "interview_id": iid, "criteria": sc["criteria"], "proctor": proctor_grade({"tab_hidden": 0})})
        _tick_plan("L031", [0, 1, 2, 3, 4, 5, 6])
        credential.issue(profile.build("L031"), issued_at=_ago(1, 6))
    if "L032" in have:
        with db.conn() as c:
            for sid, src, lvl, d, det in IMRAN:
                _ev(c, "L032", sid, src, lvl, _ago(d, 5), det)
            u = "imran-demo"
            rep = _gh_report(_gh_checks(u, 38, 36, 14, "2026-08-03 to 2026-11-28", 2610, 2730, live=None, acct_days=310,
                                        langs="Python 91%, YAML 9%", msgs=(33, 38)), 82, 36, 14,
                             "API tests for a public weather service: pytest, a bug report per failure, runs on every push.",
                             skills=("S09", "S30", "S31"), created="2026-08-03")
            c.execute("INSERT INTO projects(learner_id,url,owner,repo,report_json,defense_json,status,created_at) VALUES(?,?,?,?,?,?,?,?)",
                      ("L032", f"https://github.com/{u}/weather-api-tests", u, "weather-api-tests", db.dumps(rep), db.dumps(None),
                       "verified", _ago(12)))
        _tick_plan("L032", [0, 1, 2, 3, 4], left=0)
        credential.issue(profile.build("L032"), issued_at=_ago(2, 6))


def asha_state() -> dict:
    with db.conn() as c:
        rows = [dict(r) for r in c.execute("SELECT a.id, a.stage, j.title FROM applications a JOIN jobs j ON j.id=a.job_id "
                                           "WHERE a.learner_id='L031' ORDER BY a.created_at")]
    return {"applications": rows}


def reset() -> dict:
    """Fresh seed, then the pinned demo state. Deterministic: run it twice, get the same demo."""
    from . import seed
    with _lock:
        t = time.time()
        clear()
        seed.run()
        out = build()
        out["seconds"] = round(time.time() - t, 1)
        return out


def ensure() -> None:
    """Cold start (serverless /tmp or a fresh database): build the demo extras once if they are missing."""
    if not config.DEMO_LOGIN:
        return
    with db.conn() as c:
        have = c.execute("SELECT COUNT(*) AS n FROM applications WHERE learner_id=?", (IDS[0],)).fetchone()
    if not (have["n"] if db.is_pg() else have[0]):
        try:
            build()
        except Exception:   # the demo extras are optional: never block the API from starting
            pass


router = APIRouter()


@router.post("/api/demo/reset")
def demo_reset(x_demo_token: str = Header(default="")):
    """Rebuild the demo data before judging. 404 unless DEMO_LOGIN is on and DEMO_RESET_TOKEN is set; 403 on a wrong token."""
    if not (config.DEMO_LOGIN and config.DEMO_RESET_TOKEN):
        raise HTTPException(404, "Not found")
    if not hmac.compare_digest(x_demo_token.encode(), config.DEMO_RESET_TOKEN.encode()):
        raise HTTPException(403, "Wrong demo reset token")
    out = reset()
    return {"ok": True, "seconds": out["seconds"], "job_id": out["job_id"], "verify_code": out["verify_code"],
            "candidates": [{k: c[k] for k in ("id", "name", "kind")} for c in out["candidates"]]}


@router.get("/api/demo/info")
def demo_info():
    """What the login page and the demo script need: the demo accounts and the pinned verify code. Off without DEMO_LOGIN."""
    if not config.DEMO_LOGIN:
        raise HTTPException(404, "Not found")
    return {"accounts": [{"handle": "asha", "role": "learner"}, {"handle": "imran", "role": "learner"},
                         {"handle": "rao", "role": "recruiter"}, {"handle": "menon", "role": "placement"}],
            "verify_code": VERIFY_CODE}
