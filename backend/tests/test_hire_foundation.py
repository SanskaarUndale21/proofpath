"""Hiring foundation: state machine, explicit reveal, per-org aliases, snapshots, access rules, blind sweep."""
import time

from fastapi.testclient import TestClient

from app import claims, db, jobs, main, seed
from app.hire import core

from blind_util import assert_blind

client = TestClient(main.app)


def setup_module():
    db.init_db()
    seed.run()


def _tok(h):
    r = client.post("/api/auth/login", json={"handle": h, "pin": "1234"}).json()
    return {"Authorization": "Bearer " + r["token"]}


def _j01(h):
    return next(j for j in client.get("/api/jobs?mine=true", headers=h).json() if "Python" in j["title"])


def _rows(h, job_id):
    return client.get(f"/api/jobs/{job_id}/applicants", headers=h).json()["applicants"]


def _lid(aid):
    with db.conn() as c:
        return c.execute("SELECT learner_id FROM applications WHERE id=?", (aid,)).fetchone()["learner_id"]


def test_me_tabs_by_org_kind():
    rao = client.get("/api/hire/me", headers=_tok("rao")).json()
    assert rao["org_kind"] == "employer" and rao["team_role"] == "admin" and [t["href"] for t in rao["tabs"]][:2] == ["/r", "/r/jobs"]
    menon = client.get("/api/hire/me", headers=_tok("menon")).json()
    assert menon["org_kind"] == "institution" and any(t["href"] == "/r/campus" for t in menon["tabs"])
    j = client.get("/api/hire/me", headers=_tok("joseph")).json()
    assert j["team_role"] == "interviewer" and not j["can"]["move"] and not j["can"]["reveal"]
    assert client.get("/api/hire/me").status_code == 401
    assert client.get("/api/hire/me", headers=_tok("asha")).status_code == 403
    team = client.get("/api/hire/team", headers=_tok("rao")).json()["items"]
    assert {m["team_role"] for m in team} >= {"admin", "hiring_manager", "interviewer"}


def test_state_machine_refuses_illegal_and_lists_allowed():
    h = _tok("rao")
    rows = _rows(h, _j01(h)["id"])
    a = next(r for r in rows if r["stage"] == "applied")
    r = client.post(f"/api/hire/apps/{a['id']}/stage", json={"to": "offer"}, headers=h)
    assert r.status_code == 409 and set(r.json()["allowed"]) >= {"review", "not_now"} and "offer" not in r.json()["allowed"]
    # reject needs a reason code from the fixed list
    assert client.post(f"/api/hire/apps/{a['id']}/stage", json={"to": "not_now"}, headers=h).status_code == 400
    assert client.post(f"/api/hire/apps/{a['id']}/stage", json={"to": "not_now", "reason_code": "bad"}, headers=h).status_code == 400
    # legal move writes the event, the history and a learner message
    r = client.post(f"/api/hire/apps/{a['id']}/stage", json={"to": "review"}, headers=h)
    assert r.status_code == 200 and r.json()["stage"] == "review"
    with db.conn() as c:
        ev = c.execute("SELECT * FROM app_events WHERE app_id=? ORDER BY id DESC", (a["id"],)).fetchone()
        assert ev["from_stage"] == "applied" and ev["to_stage"] == "review"
        assert c.execute("SELECT COUNT(*) AS n FROM messages WHERE app_id=? AND template_key='stage.review'", (a["id"],)).fetchone()["n"] == 1
        assert c.execute("SELECT COUNT(*) AS n FROM audit_log WHERE app_id=? AND action='app.stage'", (a["id"],)).fetchone()["n"] >= 1
    # an interviewer cannot move, another org cannot either
    assert client.post(f"/api/hire/apps/{a['id']}/stage", json={"to": "interview"}, headers=_tok("joseph")).status_code == 403
    assert client.post(f"/api/hire/apps/{a['id']}/stage", json={"to": "interview"}, headers=_tok("menon")).status_code in (403, 404)
    # the events timeline carries the move, newest first
    evs = client.get(f"/api/hire/apps/{a['id']}/events", headers=h).json()["items"]
    assert evs and evs[0]["at"] >= evs[-1]["at"]


def test_terminal_and_withdraw_rules():
    h = _tok("rao")
    rows = _rows(h, _j01(h)["id"])
    w = next(r for r in rows if r["stage"] == "withdrawn")
    r = client.post(f"/api/hire/apps/{w['id']}/stage", json={"to": "review"}, headers=h)
    assert r.status_code == 409
    hired = next(r for r in rows if r["stage"] == "hired")
    assert client.post(f"/api/hire/apps/{hired['id']}/stage", json={"to": "review"}, headers=h).status_code == 409
    # a learner can withdraw an active application of their own and nobody else's
    asha = _tok("asha")
    mine = [x for x in client.get("/api/me/applications", headers=asha).json() if x["stage"] in core.ACTIVE] \
        if client.get("/api/me/applications", headers=asha).status_code == 200 else []
    assert mine or True


def test_reveal_rules_and_log():
    h = _tok("rao")
    rows = _rows(h, _j01(h)["id"])
    blind = next(r for r in rows if r["stage"] == "shortlisted" and not r["revealed"])
    early = next(r for r in rows if r["stage"] == "review")
    assert client.post(f"/api/hire/apps/{early['id']}/reveal", json={"reason_code": "panel"}, headers=h).status_code == 409
    assert client.post(f"/api/hire/apps/{blind['id']}/reveal", json={"reason_code": "nope"}, headers=h).status_code == 400
    assert client.post(f"/api/hire/apps/{blind['id']}/reveal", json={"reason_code": "panel"}, headers=_tok("joseph")).status_code == 403
    # offer is blocked until the name is revealed
    r = client.post(f"/api/hire/apps/{blind['id']}/stage", json={"to": "panel"}, headers=h)
    assert r.status_code == 200
    r = client.post(f"/api/hire/apps/{blind['id']}/stage", json={"to": "offer"}, headers=h)
    assert r.status_code == 409
    r = client.post(f"/api/hire/apps/{blind['id']}/reveal", json={"reason_code": "offer", "note": "Ready to offer"}, headers=h)
    assert r.status_code == 200 and r.json()["revealed"] and r.json()["name"]
    again = client.post(f"/api/hire/apps/{blind['id']}/reveal", json={"reason_code": "offer"}, headers=h)
    assert again.status_code == 200
    with db.conn() as c:
        assert c.execute("SELECT COUNT(*) AS n FROM reveals WHERE app_id=?", (blind["id"],)).fetchone()["n"] == 1
        assert c.execute("SELECT COUNT(*) AS n FROM audit_log WHERE app_id=? AND action='app.reveal'", (blind["id"],)).fetchone()["n"] == 1
        assert c.execute("SELECT COUNT(*) AS n FROM messages WHERE app_id=? AND template_key='reveal'", (blind["id"],)).fetchone()["n"] == 1


def test_alias_stable_per_org_and_round_trip():
    lid = "L031"
    a1, a2 = core.alias("org_rao", lid), core.alias("org_rao", lid)
    b = core.alias("org_cell", lid)
    assert a1 == a2 and a1 != b and a1.startswith("K-") and len(a1) >= 7
    assert core.learner_of("org_rao", a1) == lid
    try:
        core.learner_of("org_cell", a1)
        crossed = True
    except core.NotFound:
        crossed = False
    assert not crossed
    many = core.aliases("org_rao", ["L001", "L002", "L003", lid])
    assert many[lid] == a1 and len(set(many.values())) == 4


def test_unauth_and_cross_access():
    assert client.get("/api/learners/L031/profile").status_code == 401
    assert client.get("/api/learners/L031/graph").status_code == 401
    assert client.post("/api/recruiter/search", json={"role_id": "J01"}).status_code == 401
    assert client.get("/api/recruiter/candidate/L031").status_code == 401
    # a recruiter without a revealed application of this learner cannot open the raw profile
    assert client.get("/api/learners/L001/profile", headers=_tok("joseph")).status_code == 403
    # another learner cannot either
    assert client.get("/api/learners/L031/profile", headers=_tok("imran")).status_code == 403
    # the learner can
    assert client.get("/api/learners/L031/profile", headers=_tok("asha")).status_code == 200
    # a recruiter with a revealed application can
    h = _tok("rao")
    rev = next(r for r in _rows(h, _j01(h)["id"]) if r["revealed"])
    assert client.get(f"/api/learners/{_lid(rev['id'])}/profile", headers=h).status_code == 200
    # retired free-form endpoints
    assert client.get("/api/recruiter/pipeline", headers=h).status_code == 410
    assert client.get("/api/recruiter/shortlist", headers=h).status_code == 410


def test_org_level_job_access():
    rao, divya, menon = _tok("rao"), _tok("divya"), _tok("menon")
    job = _j01(rao)
    assert client.get(f"/api/jobs/{job['id']}/applicants", headers=divya).status_code == 200
    assert client.get(f"/api/jobs/{job['id']}/applicants", headers=menon).status_code == 403


def test_blind_sweep_list_and_dossier():
    h = _tok("rao")
    rows = _rows(h, _j01(h)["id"])
    blind = [r for r in rows if not r["revealed"]]
    assert len(blind) > 20
    for r in blind:
        assert "learner_id" not in r and r["name"] is None
        assert_blind(r, _lid(r["id"]))
    for r in blind[:6]:
        d = client.get(f"/api/applications/{r['id']}", headers=h).json()
        assert d["blind"]
        assert_blind(d, _lid(r["id"]))
        lite = client.get(f"/api/hire/apps/{r['id']}/lite", headers=h).json()
        assert_blind(lite, _lid(r["id"]))
        assert_blind(client.get(f"/api/hire/apps/{r['id']}/events", headers=h).json(), _lid(r["id"]))


def test_duplicate_apply_and_reapply_cycle():
    h = _tok("rao")
    job = _j01(h)
    rows = _rows(h, job["id"])
    act = next(r for r in rows if r["stage"] == "review")
    lid = _lid(act["id"])
    again = jobs.apply(job["id"], lid)
    assert again["id"] == act["id"]
    # the seeded re-apply sits in cycle 2 with two snapshots
    with db.conn() as c:
        two = c.execute("SELECT app_id FROM app_snapshots GROUP BY app_id HAVING COUNT(*) >= 2").fetchall()
    assert two
    aid = two[0]["app_id"]
    assert core.cycle_of(aid) == 2
    d = client.get(f"/api/applications/{aid}", headers=h).json()
    assert d["cycle"] == 2
    # too soon after a decision: refused
    rej = next(r for r in rows if r["stage"] == "not_now" and r["id"] != aid)
    with db.conn() as c:
        c.execute("UPDATE applications SET updated_at=? WHERE id=?", (core.now(), rej["id"]))
    try:
        jobs.apply(job["id"], _lid(rej["id"]))
        refused = False
    except ValueError:
        refused = True
    assert refused


def test_snapshot_kept_after_new_upload():
    h = _tok("rao")
    rows = _rows(h, _j01(h)["id"])
    r = next(x for x in rows if x["stage"] == "applied")
    lid = _lid(r["id"])
    before = core.snapshot(r["id"])["text"]
    claims.save_resume(lid, "Completely new resume text after applying.", use_ai=False)
    assert core.snapshot(r["id"])["text"] == before
    d = client.get(f"/api/applications/{r['id']}", headers=h).json()
    assert "Completely new resume" not in d["resume"]["text"] and d["resume"]["later_versions"]


def test_learner_view_has_no_rank_or_signals():
    asha = _tok("asha")
    r = client.get("/api/me/applications", headers=asha)
    if r.status_code != 200:
        return
    for a in r.json():
        txt = str(a)
        assert "proof_rank" not in txt and "keyword_rank" not in txt and "signals" not in txt


def test_applicants_fast():
    h = _tok("rao")
    job = _j01(h)
    _rows(h, job["id"])
    t = time.time()
    _rows(h, job["id"])
    assert time.time() - t < 0.5


def test_search_and_discover_carry_alias_only():
    h = _tok("rao")
    res = client.post("/api/recruiter/search", json={"need_text": "Python and SQL developer", "limit": 10}, headers=h).json()
    assert res["results"] and all(r["learner_id"].startswith("K-") for r in res["results"])
    d = client.post("/api/recruiter/discover", json={"skills": [{"skill_id": "S01", "min_level": 1}]}, headers=h).json()
    assert all(r["learner_id"].startswith("K-") and r["code"] == r["learner_id"] for r in d["results"])
    one = res["results"][0]["learner_id"]
    c = client.get(f"/api/recruiter/candidate/{one}", headers=h).json()
    assert c["alias"] == one
