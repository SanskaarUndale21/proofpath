"""Verify my resume: review screen endpoints, claims-aware adaptive check (order, prior, early stop, skip recent),
job-posting-driven skill sets, outcome mapping, and the interview picking up claims the test could not settle."""
import base64
from pathlib import Path

from fastapi.testclient import TestClient

from app import assess, claims, db, interview, irt, jobs, main, seed

client = TestClient(main.app)
FIX = Path(__file__).resolve().parent / "fixtures" / "resumes"
JOB = {"title": "Data support trainee (claims test)", "kind": "job", "role_id": "J01", "location": "Hubballi", "work_mode": "hybrid",
       "openings": 1, "pay": "", "deadline": "2099-01-31", "description": "SQL reports and small Python scripts.",
       "skills": [{"skill_id": "S01", "min_level": 2, "weight": 3}, {"skill_id": "S05", "min_level": 2, "weight": 5, "must": True},
                  {"skill_id": "S07", "min_level": 1, "weight": 1}],
       "weights": {"skills": 60, "projects": 20, "certificates": 5, "interview": 15}, "knockouts": [],
       "proof": {"ai_interview": True, "langs": ["en"], "project": "optional"}, "publish": True}
S = {}


def setup_module():
    db.init_db()
    seed.run()
    r = client.post("/api/auth/register", json={"role": "learner", "handle": "claimsuser1", "pin": "4321", "target_role": "J01"}).json()
    S["h"] = {"Authorization": "Bearer " + r["token"]}
    S["lid"] = r["user"]["learner_id"]
    rao = client.post("/api/auth/login", json={"handle": "rao", "pin": "1234"}).json()
    S["job"] = client.post("/api/hire/jobs", json=JOB, headers={"Authorization": "Bearer " + rao["token"]}).json()["id"]


def _answer_all(sid, right):
    """Answer every item of a session, right or wrong, the way a learner would (the key never leaves the server)."""
    n = 0
    while True:
        _row, st = assess.session(sid)
        cur = st.get("current")
        if not cur:
            return n
        r = client.post(f"/api/assess/{sid}/answer", json={"item_id": cur["item_id"], "answer": cur["answer"] if right else "zz-wrong", "ms": 9000},
                        headers=S["h"])
        assert r.status_code == 200, r.text
        n += 1


def test_parse_is_not_saved_until_confirm():
    raw = (FIX / "01_two_column.pdf").read_bytes()
    r = client.post(f"/api/learners/{S['lid']}/resume/parse", json={"file_b64": base64.b64encode(raw).decode(), "filename": "cv.pdf",
                                                                     "mime": "application/pdf"}, headers=S["h"])
    assert r.status_code == 200, r.text
    p = r.json()
    sk = {s["skill_id"]: s for s in p["skills"]}
    assert sk["S05"]["claimed_level"] == 3 and sk["S05"]["evidence"]
    assert p["contact"]["email"] and p["plan"] and p["experience"][0]["org"].startswith("Quantix")
    assert client.get(f"/api/learners/{S['lid']}/claims", headers=S["h"]).json()["resume"] is None
    # someone else cannot read a resume into this profile
    other = client.post("/api/auth/login", json={"handle": "asha", "pin": "1234"}).json()
    assert client.post(f"/api/learners/{S['lid']}/resume/parse", json={"text": "x" * 40},
                       headers={"Authorization": "Bearer " + other["token"]}).status_code == 403
    S["parsed"] = p


def test_confirm_saves_the_reviewed_claims():
    p = S["parsed"]
    keep = [{"skill_id": s["skill_id"], "claimed_level": s["claimed_level"]} for s in p["skills"] if s["skill_id"] not in ("S11", "S15")]
    keep = [c if c["skill_id"] != "S01" else {**c, "claimed_level": 3} for c in keep] + [{"skill_id": "S02", "claimed_level": 3}]
    r = client.post(f"/api/learners/{S['lid']}/resume/confirm", json={"text": p["text"], "parsed": p, "claims": keep}, headers=S["h"])
    assert r.status_code == 200, r.text
    got = {c["skill_id"]: c for c in r.json()["claims"]}
    assert "S11" not in got and got["S01"]["claimed_level"] == 3 and got["S02"]["line"].startswith("Added by the learner")
    res = claims.latest_resume(S["lid"])
    assert res["reviewed"] and res["parsed"]["experience"] and res["contact"]["email"]


def test_queue_follows_the_job_posting():
    q = claims.claim_queue(S["lid"], S["job"])
    order = [(x["skill_id"], x["why"]) for x in q["queue"]]
    assert order[0] == ("S05", "must")                       # the must-have first
    assert [w for _s, w in order[:3]] == ["must", "required", "required"]
    assert order[1][0] == "S01"                              # claimed required skill before the unclaimed one
    assert ("S07", "required") in order[:3]                  # the job checks it even though the resume never claimed it
    s07 = next(x for x in q["queue"] if x["skill_id"] == "S07")
    assert s07["claimed_level"] is None and s07["target"] == 1
    s05 = next(x for x in q["queue"] if x["skill_id"] == "S05")
    assert s05["target"] == 3                               # claimed 3 beats the job's 2
    assert q["queue"][3]["why"] == "claim"
    # the generic role is used only without a job
    assert all(x["why"] == "claim" for x in claims.claim_queue(S["lid"])["queue"])


def test_claims_session_starts_at_the_claim_and_stops_early_when_met():
    r = client.post("/api/assess/claims/start", json={"lang": "en", "skills": ["S05"], "job_id": S["job"]}, headers=S["h"])
    assert r.status_code == 200, r.text
    b = r.json()
    sid = b["session_id"]
    assert b["plan"][0]["skill_id"] == "S05" and b["job"]["id"] == S["job"]
    _row, st = assess.session(sid)
    meta = st["claims"]["S05"]
    assert meta["cut"] == irt.level_cut(3) and st["skills"]["S05"]["theta"] == irt.level_cut(3)   # prior on the claimed level
    n = _answer_all(sid, right=True)
    _row, st = assess.session(sid)
    assert st["claims"]["S05"]["decided"] == "met" and assess.CLAIM_MIN <= n <= assess.CLAIM_MAX
    assert st["claims"]["S05"]["p_met"] >= assess.CLAIM_SURE
    assert client.post(f"/api/assess/{sid}/finish", headers=S["h"]).status_code == 200
    rows = {x["skill_id"]: x for x in claims.claims_status(S["lid"])}
    assert rows["S05"]["outcome"] == "confirmed" and rows["S05"]["status"] == "proven" and rows["S05"]["proof"]
    res = client.get(f"/api/assess/{sid}/claims", headers=S["h"]).json()
    assert res["skills"][0]["decided"] == "met" and res["skills"][0]["measured_level"] >= 3


def test_wrong_answers_stop_early_as_below_claim():
    b = client.post("/api/assess/claims/start", json={"lang": "hi", "skills": ["S01"]}, headers=S["h"]).json()
    n = _answer_all(b["session_id"], right=False)
    _row, st = assess.session(b["session_id"])
    assert st["claims"]["S01"]["decided"] == "not_met" and n == assess.CLAIM_MIN and st["lang"] == "hi"
    client.post(f"/api/assess/{b['session_id']}/finish", headers=S["h"])
    row = next(x for x in claims.claims_status(S["lid"]) if x["skill_id"] == "S01")
    assert row["outcome"] == "below_claim" and row["status"] == "below_claim" and row["route"] == "test"
    # the recruiter's resume tab uses the same vocabulary: overclaimed
    res = claims.latest_resume(S["lid"])
    assert next(x for x in jobs.claims_status_of(res, S["lid"]) if x["skill_id"] == "S01")["status"] == "below_claim"


def test_recently_proven_claims_are_skipped():
    q = claims.claim_queue(S["lid"], S["job"])
    assert "S05" in [x["skill_id"] for x in q["skipped"]]
    assert "S05" not in [x["skill_id"] for x in q["queue"]]


def test_recall_only_claim_is_partly_proven_and_goes_to_the_interview():
    b = client.post("/api/assess/claims/start", json={"lang": "en", "skills": ["S02"]}, headers=S["h"]).json()
    _row, st = assess.session(b["session_id"])
    assert st["claims"]["S02"]["recall_cap"] and st["claims"]["S02"]["tested_to"] == 2
    _answer_all(b["session_id"], right=True)
    _row, st = assess.session(b["session_id"])
    assert st["claims"]["S02"]["decided"] == "met_basics"
    client.post(f"/api/assess/{b['session_id']}/finish", headers=S["h"])
    row = next(x for x in claims.claims_status(S["lid"]) if x["skill_id"] == "S02")
    assert row["outcome"] == "partial" and row["status"] == "unproven" and row["route"] == "interview"
    # the interview plan asks first about the claim the test could not settle
    ctx = interview._context(S["lid"], "J01", None)
    r1 = next(t for t in interview.build_plan(ctx) if t["cat"] == "resume")
    assert r1["skills"] == ["S02"]


def test_verified_page_progress_job_flags_and_next_steps():
    r = client.get(f"/api/learners/{S['lid']}/claims/verified?job_id={S['job']}", headers=S["h"])
    assert r.status_code == 200, r.text
    v = r.json()
    p = v["progress"]
    assert p["confirmed"] >= 1 and p["below_claim"] >= 1 and p["partial"] >= 1 and p["total"] == len(v["claims"])
    assert v["claims"][0]["skill_id"] == "S05" and v["claims"][0]["job"]["must"]     # what the employer cares about comes first
    assert any(u["skill_id"] == "S07" for u in v["unclaimed"])
    kinds = {n["kind"] for n in v["next"]}
    assert {"test", "interview", "technical"} <= kinds
    assert "S02" in next(n for n in v["next"] if n["kind"] == "interview")["skills"]
    assert client.get(f"/api/learners/{S['lid']}/claims/verified", headers={}).status_code == 401


def test_outcome_mapping_unit():
    lid = S["lid"]
    with db.conn() as c:
        c.execute("INSERT INTO evidence(learner_id,skill_id,source,level,detail_json,created_at) VALUES(?,?,?,?,?,?)",
                  (lid, "S13", "task", 2, db.dumps({"text": "Task: rubric 2/4"}), db.now()))
    rows = {r["skill_id"]: r for r in claims.status_rows([{"skill_id": "S13", "skill": "x", "line": "", "claimed_level": 2},
                                                           {"skill_id": "S14", "skill": "x", "line": "", "claimed_level": 3},
                                                           {"skill_id": "S17", "skill": "x", "line": "", "claimed_level": 2}], lid)}
    assert rows["S13"]["outcome"] == "confirmed" and rows["S13"]["route"] is None
    assert rows["S14"]["outcome"] == "not_tested" and rows["S14"]["route"] == "test"
    assert rows["S17"]["route"] == "interview"     # soft skill: explained, not quizzed


def test_nothing_left_to_check_is_a_clear_error():
    r = client.post("/api/assess/claims/start", json={"lang": "en", "skills": ["S99"]}, headers=S["h"])
    assert r.status_code == 400
