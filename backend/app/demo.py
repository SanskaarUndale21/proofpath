"""Pinned demo data: the exact state the live demo script (docs/DEMO.md) expects, rebuilt the same way every time.

On top of seed.run() (120 kit learners, Asha with an interview invite on Rao's Python job, a rejection with
feedback and an offer waiting, the placement cell) this adds:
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
