"""Package E, campus: placement cell cohort (own consenting students only), heatmap, nudges, report, campus drives."""
from fastapi.testclient import TestClient

from app import db, main, seed
from app.hire import core

from blind_util import assert_blind

client = TestClient(main.app)


def setup_module():
    db.init_db()
    seed.run()


def _tok(h):
    r = client.post("/api/auth/login", json={"handle": h, "pin": "1234"}).json()
    return {"Authorization": "Bearer " + r["token"]}


def test_cohort_only_for_the_cell_and_its_students():
    assert client.get("/api/hire/campus/cohort", headers=_tok("rao")).status_code == 403
    assert client.get("/api/hire/campus/cohort").status_code == 401
    r = client.get("/api/hire/campus/cohort", headers=_tok("menon"))
    assert r.status_code == 200
    d = r.json()
    mine = set(core.institution_students("org_cell", consent=True))
    ids = {s["learner_id"] for s in d["students"]}
    assert ids and ids <= mine and d["size"] == len(ids)
    assert d["excluded"] == 3   # three students did not agree to share
    # heatmap rows add up to the cohort size
    assert d["heatmap"] and all(sum(h["levels"]) == d["size"] for h in d["heatmap"])
    # students are named for their own cell
    assert all(s["name"] for s in d["students"])
    # small groups never show a rate
    for g in d["groups"]:
        for x in g["groups"]:
            if x["n"] < 5:
                assert x["ready_share"] is None and x["readiness"] is None
    # filters narrow the list
    b = client.get("/api/hire/campus/cohort?batch=2027&branch=CSE", headers=_tok("menon")).json()
    assert b["size"] <= d["size"] and all(s["batch"] == "2027" and s["branch"] == "CSE" for s in b["students"])


def test_nudge_and_report():
    h = _tok("menon")
    d = client.get("/api/hire/campus/cohort", headers=h).json()
    lids = [s["learner_id"] for s in d["students"][:3]]
    r = client.post("/api/hire/campus/nudge", json={"learner_ids": lids}, headers=h)
    assert r.status_code == 200 and r.json()["sent"] == 3
    with db.conn() as c:
        assert c.execute("SELECT COUNT(*) AS n FROM messages WHERE template_key='campus_nudge' AND learner_id=?", (lids[0],)).fetchone()["n"] >= 1
    outsider = next(l for l in ("L001", "L002", "L004", "L006", "L007") if core.institution_of(l) != "org_cell")
    assert client.post("/api/hire/campus/nudge", json={"learner_ids": [outsider]}, headers=h).status_code == 403
    assert client.post("/api/hire/campus/nudge", json={"learner_ids": lids}, headers=_tok("rao")).status_code == 403
    csv = client.get("/api/hire/campus/report.csv", headers=h)
    assert csv.status_code == 200 and csv.text.startswith("Name,") and len(csv.text.strip().splitlines()) == d["size"] + 1


def test_drive_board_counts_and_access():
    rao, menon = _tok("rao"), _tok("menon")
    lst = client.get("/api/hire/drives", headers=rao).json()
    assert lst["can_create"]
    drv = next(x for x in lst["items"] if x["title"] == "Hubballi campus drive Jan 2027")
    d = client.get(f"/api/hire/drives/{drv['id']}", headers=rao).json()
    with db.conn() as c:
        rows = [dict(r) for r in c.execute("SELECT status, COUNT(*) AS n FROM drive_students WHERE drive_id=? GROUP BY status", (drv["id"],))]
    assert sum(r["n"] for r in rows) == 30 == d["total"]
    for r in rows:
        assert d["counts"][r["status"]] == r["n"]
        assert d["board"][0]["counts"][r["status"]] == r["n"]
    # employer sees students by alias only
    for s in d["students"]:
        assert "learner_id" not in s and "name" not in s
        assert_blind(s, core.learner_of("org_rao", s["alias"]))
    assert d["slots"] and sum(s["booked"] for s in d["slots"]) == 7
    # the cell sees its students by name plus who else is eligible
    m = client.get(f"/api/hire/drives/{drv['id']}", headers=menon).json()
    assert m["role"] == "institution" and all(s["name"] for s in m["students"]) and "eligible" in m
    # another employer-like org cannot read; learners cannot
    assert client.get(f"/api/hire/drives/{drv['id']}", headers=_tok("asha")).status_code == 403


def test_create_nominate_invite_slots():
    rao, menon = _tok("rao"), _tok("menon")
    jobs = client.get("/api/hire/talent/options", headers=rao).json()["jobs"]
    # a CGPA filter needs a reason
    bad = client.post("/api/hire/drives", json={"title": "Test drive", "job_ids": [jobs[0]["id"]], "institution_ids": ["org_cell"],
                                                "proxies": [{"key": "min_cgpa", "value": 7}]}, headers=rao)
    assert bad.status_code == 400 and bad.json()["warning"]
    r = client.post("/api/hire/drives", json={"title": "Test drive", "job_ids": [jobs[0]["id"]], "institution_ids": ["org_cell"],
                                              "timeline": {"interview_days": ["2027-03-01"]}, "capacity": 2}, headers=rao)
    assert r.status_code == 200, r.text
    did = r.json()["id"]
    assert r.json()["eligibility"]["skills"]
    # placement cells cannot create; employers cannot nominate; non-cell students are refused
    assert client.post("/api/hire/drives", json={"title": "X drive", "job_ids": [jobs[0]["id"]], "institution_ids": ["org_cell"]},
                       headers=menon).status_code == 403
    d = client.get(f"/api/hire/drives/{did}", headers=menon).json()
    pick = [x["learner_id"] for x in (d["eligible"]["ready"] + d["eligible"]["near"] + d["eligible"]["rest"])[:4]]
    assert client.post(f"/api/hire/drives/{did}/nominate", json={"learner_ids": pick}, headers=rao).status_code == 403
    outsider = next(l for l in ("L001", "L002", "L004", "L006", "L007") if core.institution_of(l) != "org_cell")
    assert client.post(f"/api/hire/drives/{did}/nominate", json={"learner_ids": [outsider]}, headers=menon).status_code == 403
    noshare = next(l for l in core.institution_students("org_cell", consent=False) if not core.consented(l, "share_institution"))
    assert client.post(f"/api/hire/drives/{did}/nominate", json={"learner_ids": [noshare]}, headers=menon).status_code == 403
    n = client.post(f"/api/hire/drives/{did}/nominate", json={"learner_ids": pick}, headers=menon).json()
    assert n["nominated"] == 4
    assert client.post(f"/api/hire/drives/{did}/nominate", json={"learner_ids": pick[:1]}, headers=menon).json()["nominated"] == 0
    # employer invites the whole nominated cohort in one go (no daily limit for a drive)
    inv = client.post(f"/api/hire/drives/{did}/invite", json={}, headers=rao).json()
    assert inv["invited"] >= 1
    after = client.get(f"/api/hire/drives/{did}", headers=rao).json()
    assert after["counts"]["invited"] == inv["invited"] and after["counts"]["nominated"] == 4 - inv["invited"]
    assert client.post(f"/api/hire/drives/{did}/invite", json={}, headers=menon).status_code == 403
    # slots fill up to capacity per day
    with db.conn() as c:
        c.execute("UPDATE drive_students SET status='proved' WHERE drive_id=?", (did,))
    s = client.post(f"/api/hire/drives/{did}/slots", headers=rao).json()
    assert s["placed"] == 2 and s["slots"][0]["booked"] == 2
