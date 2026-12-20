"""Package A: job builder, edit with reason, close / reopen / duplicate, proxy filters, impact preview."""
import json
import re

from fastapi.testclient import TestClient

from app import claims, db, jobs, main, seed
from app.hire import core

client = TestClient(main.app)


def setup_module():
    db.init_db()
    seed.run()


def _tok(h):
    r = client.post("/api/auth/login", json={"handle": h, "pin": "1234"}).json()
    return {"Authorization": "Bearer " + r["token"]}


SPEC = {"title": "Python support trainee (test)", "kind": "internship", "role_id": "J01", "location": "Hubballi", "work_mode": "hybrid",
        "openings": 2, "pay": "Rs 12,000 a month", "deadline": "2099-01-31", "description": "Fix small bugs with the team.",
        "skills": [{"skill_id": "S01", "min_level": 2, "weight": 5, "must": True}, {"skill_id": "S05", "min_level": 2, "weight": 3},
                   {"skill_id": "S07", "min_level": 1, "weight": 1}],
        "weights": {"skills": 60, "projects": 20, "certificates": 5, "interview": 15},
        "knockouts": [{"id": "join", "q": "Can you join by this date?", "type": "date", "must": "2099-02-01"},
                      {"id": "loc", "q": "Can you work in Hubballi?", "type": "bool", "must": True}],
        "proof": {"ai_interview": True, "langs": ["en", "kn"], "project": "optional"}, "publish": True}


def _audit(jid, action):
    with db.conn() as c:
        return [dict(r) for r in c.execute("SELECT * FROM audit_log WHERE job_id=? AND action=? ORDER BY id", (jid, action))]


def test_create_job_with_custom_spec():
    h = _tok("rao")
    r = client.post("/api/hire/jobs", json=SPEC, headers=h)
    assert r.status_code == 200, r.text
    j = r.json()
    assert j["status"] == "open" and j["kind"] == "internship" and j["work_mode"] == "hybrid" and j["openings"] == 2
    sk = {s["skill_id"]: s for s in j["skills"]}
    assert sk["S01"]["must"] and sk["S01"]["weight"] == 5 and sk["S07"]["min_level"] == 1
    assert j["weights"] == SPEC["weights"]
    assert [k["id"] for k in j["knockouts"]] == ["join", "loc"] and j["knockouts"][0]["must"] == "2099-02-01"
    assert j["proof"]["langs"] == ["en", "kn"] and j["proof"]["blind"] is True
    assert j["post_id"], "a published job gets its feed post"
    with db.conn() as c:
        p = c.execute("SELECT * FROM posts WHERE id=?", (j["post_id"],)).fetchone()
    assert p["job_id"] == j["id"] and p["kind"] == "internship" and p["deadline"] == "2099-01-31"
    assert _audit(j["id"], "job.create")
    # teammate can read it, another org cannot, a hiring manager cannot create
    assert client.get(f"/api/hire/jobs/{j['id']}", headers=_tok("divya")).status_code == 200
    assert client.get(f"/api/hire/jobs/{j['id']}", headers=_tok("menon")).status_code == 403
    assert client.post("/api/hire/jobs", json=SPEC, headers=_tok("divya")).status_code == 403
    assert client.post("/api/hire/jobs", json=SPEC).status_code == 401
    assert client.post("/api/hire/jobs", json=SPEC, headers=_tok("asha")).status_code == 403


def test_draft_has_no_post_until_published():
    h = _tok("rao")
    d = client.post("/api/hire/jobs", json={**SPEC, "title": "Draft test", "publish": False}, headers=h).json()
    assert d["status"] == "draft" and not d["post_id"]
    lst = client.get("/api/hire/jobs?status=draft", headers=h).json()
    assert any(x["id"] == d["id"] for x in lst["items"]) and lst["tally"]["draft"] >= 2
    try:
        jobs.apply(d["id"], "L031")
        ok = True
    except ValueError:
        ok = False
    assert not ok, "nobody can apply to a draft"
    p = client.post(f"/api/hire/jobs/{d['id']}/publish", headers=h).json()
    assert p["status"] == "open" and p["post_id"]


def test_validation_weights_skills_basics():
    h = _tok("rao")
    bad = client.post("/api/hire/jobs", json={**SPEC, "weights": {"skills": 50, "projects": 25, "certificates": 10, "interview": 10}}, headers=h)
    assert bad.status_code == 400 and bad.json()["total"] == 95
    assert client.post("/api/hire/jobs", json={**SPEC, "skills": [{"skill_id": "S01", "min_level": 6}]}, headers=h).status_code == 400
    assert client.post("/api/hire/jobs", json={**SPEC, "skills": [{"skill_id": "NOPE", "min_level": 2}]}, headers=h).status_code == 400
    assert client.post("/api/hire/jobs", json={**SPEC, "deadline": "2001-01-01"}, headers=h).status_code == 400
    assert client.post("/api/hire/jobs", json={**SPEC, "role_id": "XX"}, headers=h).status_code == 400
    assert client.post("/api/hire/jobs", json={**SPEC, "proof": {"langs": []}}, headers=h).status_code == 400


def test_proxy_needs_reason_and_is_logged():
    h = _tok("rao")
    no = client.post("/api/hire/jobs", json={**SPEC, "proxies": [{"key": "min_marks", "value": 60}]}, headers=h)
    assert no.status_code == 400 and no.json()["key"] == "min_marks"
    short = client.post("/api/hire/jobs", json={**SPEC, "proxies": [{"key": "min_marks", "value": 60, "reason": "client"}]}, headers=h)
    assert short.status_code == 400
    why = "Client contract asks for this, checked with legal"
    r = client.post("/api/hire/jobs", json={**SPEC, "proxies": [{"key": "min_marks", "value": 60, "reason": why},
                                                                 {"key": "college_tier", "value": ["Tier 1"], "reason": why}]}, headers=h)
    assert r.status_code == 200, r.text
    j = r.json()
    px = {p["key"]: p for p in j["proxies"]}
    assert px["min_marks"]["reason"] == why and px["min_marks"]["ack_by"] and px["min_marks"]["impact"]["of"] >= 0
    acks = _audit(j["id"], "job.proxy_ack")
    assert {json.loads(a["detail_json"])["key"] for a in acks} == {"min_marks", "college_tier"}
    # an unchanged filter keeps its first acknowledgement without a new reason; a changed value needs a new one
    keep = client.patch(f"/api/hire/jobs/{j['id']}", json={"proxies": [{"key": "min_marks", "value": 60}]}, headers=h)
    assert keep.status_code == 200 and keep.json()["proxies"][0]["reason"] == why
    assert client.patch(f"/api/hire/jobs/{j['id']}", json={"proxies": [{"key": "min_marks", "value": 70}]}, headers=h).status_code == 400
    assert client.post("/api/hire/jobs", json={**SPEC, "proxies": [{"key": "religion", "value": 1, "reason": why}]}, headers=h).status_code == 400


def test_preview_impact_is_aggregate_only():
    h = _tok("rao")
    r = client.post("/api/hire/jobs/preview-impact", json={"role_id": "J01", "proxies": [{"key": "min_marks", "value": 75},
                                                                                       {"key": "college_tier", "value": ["Tier 1", "Tier 2"]}]},
                    headers=h)
    assert r.status_code == 200, r.text
    d = r.json()
    assert d["pool"]["before"] >= d["pool"]["after"] >= 0 and d["pool"]["before"] > 0
    assert d["pool"]["removed"] == d["pool"]["before"] - d["pool"]["after"]
    assert {w["key"] for w in d["warnings"]} == {"min_marks", "college_tier"} and all(w["text"] for w in d["warnings"])
    tiers = {g["g"]: g for g in d["groups"]["tier"]}
    assert tiers and all(isinstance(g["before"], int) and g["before"] >= 5 or g["before"] == "<5" for g in tiers.values())
    assert "tier23" in d["shares"]
    text = json.dumps(d)
    assert not re.search(r'"(L\d{3}|F\d{3}|u_[0-9a-f]{6,})"', text) and "K-" not in text and "learner" not in text
    assert client.post("/api/hire/jobs/preview-impact", json={"role_id": "J01"}).status_code == 401
    # no filters: before == after
    d0 = client.post("/api/hire/jobs/preview-impact", json={"role_id": "J01"}, headers=h).json()
    assert d0["pool"]["before"] == d0["pool"]["after"]


def _strong_learner():
    """A learner with a resume who has proven Python at level 2 or more."""
    from app import profile
    with db.conn() as c:
        lids = [r["learner_id"] for r in c.execute("SELECT DISTINCT learner_id FROM resumes")]
    for l in sorted(lids):
        if (profile.levels(l).get("S01") or 0) >= 2:
            return l
    raise AssertionError("no learner with Python proven")


def test_must_have_caps_at_review_never_rejects():
    h = _tok("rao")
    lid = _strong_learner()
    lv = __import__("app.profile", fromlist=["levels"]).levels(lid)
    unproven = next(s for s in ["S57", "S58", "S60", "S33", "S34", "S35", "S24", "S16"] if not lv.get(s))
    spec = {**SPEC, "title": "Must-have cap test", "proxies": [], "weights": {"skills": 100, "projects": 0, "certificates": 0, "interview": 0},
            "skills": [{"skill_id": "S01", "min_level": 1, "weight": 5}, {"skill_id": unproven, "min_level": 1, "weight": 1, "must": True}]}
    j = client.post("/api/hire/jobs", json=spec, headers=h).json()
    a = jobs.apply(j["id"], lid)
    rep = a["report"]
    assert rep["must"]["total"] == 1 and rep["must"]["met"] == 0
    assert rep["recommendation"] in ("review", "not_yet") and rep["recommendation"] != "shortlist"
    assert a["stage"] == "applied", "a must-have never rejects"
    # without the must-have the same person would be a shortlist candidate when skills carry the score
    spec2 = {**spec, "title": "No must-have", "skills": [{"skill_id": "S01", "min_level": 1, "weight": 5}]}
    j2 = client.post("/api/hire/jobs", json=spec2, headers=h).json()
    a2 = jobs.apply(j2["id"], lid)
    assert a2["report"]["must"]["total"] == 0
    assert a2["report"]["recommendation"] == "shortlist"


def test_edit_criteria_needs_reason_and_rescreens():
    h = _tok("rao")
    j = client.post("/api/hire/jobs", json={**SPEC, "title": "Edit test"}, headers=h).json()
    # no applicants: criteria change is free
    r0 = client.patch(f"/api/hire/jobs/{j['id']}", json={"skills": [{"skill_id": "S01", "min_level": 2, "weight": 4}]}, headers=h)
    assert r0.status_code == 200 and r0.json()["rescreened"] == 0
    lid = _strong_learner()
    a = jobs.apply(j["id"], lid)
    before_at = a["report"]["at"]
    no = client.patch(f"/api/hire/jobs/{j['id']}", json={"skills": [{"skill_id": "S01", "min_level": 3, "weight": 4}]}, headers=h)
    assert no.status_code == 400 and no.json()["need_reason"] is True
    # non-criteria edits do not need a reason
    t = client.patch(f"/api/hire/jobs/{j['id']}", json={"title": "Edit test renamed", "pay": "Rs 13,000"}, headers=h)
    assert t.status_code == 200 and t.json()["title"] == "Edit test renamed" and t.json()["rescreened"] == 0
    with db.conn() as c:
        assert c.execute("SELECT title FROM posts WHERE job_id=?", (j["id"],)).fetchone()["title"] == "Edit test renamed"
    ok = client.patch(f"/api/hire/jobs/{j['id']}", json={"skills": [{"skill_id": "S01", "min_level": 3, "weight": 4}],
                                                          "change_reason": "The team needs stronger Python"}, headers=h)
    assert ok.status_code == 200 and ok.json()["rescreened"] == 1
    row = core.app_row(a["id"])
    assert row["report"]["at"] >= before_at and row["report"]["skills"]["rows"][0]["min_level"] == 3
    ch = _audit(j["id"], "job.criteria_change")
    assert ch and json.loads(ch[-1]["detail_json"])["reason"] == "The team needs stronger Python"
    # weights: job admin only (divya is not)
    assert client.patch(f"/api/hire/jobs/{j['id']}", json={"weights": {"skills": 40, "projects": 40, "certificates": 5, "interview": 15},
                                                           "change_reason": "test"}, headers=_tok("divya")).status_code == 403
    # role template is fixed once people applied
    assert client.patch(f"/api/hire/jobs/{j['id']}", json={"role_id": "J06"}, headers=h).status_code == 400


def test_close_blocks_apply_and_board_is_read_only_then_reopen():
    h = _tok("rao")
    j = client.post("/api/hire/jobs", json={**SPEC, "title": "Close test"}, headers=h).json()
    lid = _strong_learner()
    a = jobs.apply(j["id"], lid)
    assert client.post(f"/api/hire/jobs/{j['id']}/close", json={"reason": "bored"}, headers=h).status_code == 400
    assert client.post(f"/api/hire/jobs/{j['id']}/close", json={"reason": "filled"}, headers=_tok("divya")).status_code == 403
    r = client.post(f"/api/hire/jobs/{j['id']}/close", json={"reason": "paused"}, headers=h)
    assert r.status_code == 200 and r.json()["status"] == "closed" and r.json()["told"] == 1 and r.json()["close_reason"] == "paused"
    with db.conn() as c:
        assert c.execute("SELECT COUNT(*) AS n FROM messages WHERE app_id=? AND template_key='job_closed'", (a["id"],)).fetchone()["n"] == 1
    other = next(l for l in ("L031", "F001", "F002") if l != lid)
    claims.latest_resume(other) or claims.save_resume(other, "SKILLS\nPython, SQL\n", use_ai=False)
    try:
        jobs.apply(j["id"], other)
        blocked = False
    except ValueError:
        blocked = True
    assert blocked
    assert client.post(f"/api/jobs/{j['id']}/apply", json={}, headers=_tok("asha")).status_code in (400, 404)
    b = client.get(f"/api/hire/jobs/{j['id']}/board", headers=h).json()
    assert b["read_only"] is True
    card = next(x for col in b["columns"] for x in col["items"] if x["id"] == a["id"])
    assert card["read_only"] and card["allowed"] == ["not_now"]
    assert client.post(f"/api/hire/apps/{a['id']}/stage", json={"to": "review"}, headers=h).status_code == 409
    assert client.post(f"/api/hire/jobs/{j['id']}/close", json={"reason": "filled"}, headers=h).status_code == 409
    re_ = client.post(f"/api/hire/jobs/{j['id']}/reopen", json={}, headers=h)
    assert re_.status_code == 200 and re_.json()["status"] == "open"
    assert client.post(f"/api/hire/apps/{a['id']}/stage", json={"to": "review"}, headers=h).status_code == 200
    assert _audit(j["id"], "job.close") and _audit(j["id"], "job.reopen")


def test_close_out_moves_active_to_not_now():
    h = _tok("rao")
    j = client.post("/api/hire/jobs", json={**SPEC, "title": "Close out test"}, headers=h).json()
    a = jobs.apply(j["id"], _strong_learner())
    r = client.post(f"/api/hire/jobs/{j['id']}/close", json={"reason": "filled", "close_out": True, "feedback_note": "All seats filled"}, headers=h)
    assert r.status_code == 200 and r.json()["closed_out"] == 1
    row = core.app_row(a["id"])
    assert row["stage"] == "not_now"
    with db.conn() as c:
        ev = c.execute("SELECT * FROM app_events WHERE app_id=? ORDER BY id DESC", (a["id"],)).fetchone()
    assert ev["reason_code"] == "role_closed"


def test_reopen_needs_new_deadline_when_passed_and_duplicate():
    h = _tok("rao")
    j = client.post("/api/hire/jobs", json={**SPEC, "title": "Reopen test"}, headers=h).json()
    client.post(f"/api/hire/jobs/{j['id']}/close", json={"reason": "paused"}, headers=h)
    with db.conn() as c:
        c.execute("UPDATE job_specs SET deadline='2001-01-01' WHERE job_id=?", (j["id"],))
    r = client.post(f"/api/hire/jobs/{j['id']}/reopen", json={}, headers=h)
    assert r.status_code == 400 and r.json()["need_deadline"]
    r = client.post(f"/api/hire/jobs/{j['id']}/reopen", json={"deadline": "2099-03-01"}, headers=h)
    assert r.status_code == 200 and r.json()["deadline"] == "2099-03-01"
    d = client.post(f"/api/hire/jobs/{j['id']}/duplicate", headers=h)
    assert d.status_code == 200
    dj = d.json()
    assert dj["status"] == "draft" and dj["applicants"] == 0 and dj["title"].endswith("(copy)")
    assert {s["skill_id"] for s in dj["skills"]} == {s["skill_id"] for s in j["skills"]} and dj["weights"] == j["weights"]
    assert dj["proxies"] == []


def test_list_counts_and_seeded_specs():
    h = _tok("rao")
    lst = client.get("/api/hire/jobs?status=open", headers=h).json()
    j01 = next(x for x in lst["items"] if "Python" in x["title"] and "Junior" in x["title"])
    assert j01["applicants"] == sum(j01["counts"].values()) and j01["new"] == j01["counts"]["applied"]
    assert "description" not in j01 and j01["owner"]["name"]
    full = client.get(f"/api/hire/jobs/{j01['id']}", headers=h).json()
    assert full["stats"]["applicants"] == j01["applicants"] and full["team"]
    assert any(s["must"] for s in full["skills"]), "seed marks must-haves on J01"
    closed = client.get("/api/hire/jobs?status=closed", headers=h).json()["items"]
    assert any(x["title"] == "Data entry operator" for x in closed)
    allj = client.get("/api/hire/jobs?status=all", headers=h).json()
    assert allj["total"] == sum(allj["tally"].values())
    sup = next(x for x in allj["items"] if "support" in x["title"].lower())
    assert client.get(f"/api/hire/jobs/{sup['id']}", headers=h).json()["proxies"][0]["key"] == "min_marks"
    # the cell sees only its own jobs
    cell = client.get("/api/hire/jobs?status=all", headers=_tok("menon")).json()["items"]
    assert cell and not ({x["id"] for x in cell} & {x["id"] for x in allj["items"]})
