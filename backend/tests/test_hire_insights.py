"""Package F: funnel, time in stage, four-fifths fairness with the small-sample guard, keyword vs proof, audit log, privacy."""
import csv
import io
import json

from fastapi.testclient import TestClient

from app import db, main, seed
from app.hire import core, insights

from blind_util import assert_blind

client = TestClient(main.app)


def setup_module():
    db.init_db()
    seed.run()


def _tok(h):
    r = client.post("/api/auth/login", json={"handle": h, "pin": "1234"}).json()
    return {"Authorization": "Bearer " + r["token"]}


def _job(h, word="Python"):
    return next(j for j in client.get("/api/jobs?mine=true", headers=h).json() if word in j["title"])


# ---------------------------------------------------------------- pure helpers on hand fixtures
def test_stage_times_fixture():
    ev = {"a": [("applied", "2026-01-01T00:00:00Z"), ("review", "2026-01-03T00:00:00Z"), ("interview", "2026-01-04T12:00:00Z")],
          "b": [("applied", "2026-01-01T00:00:00Z"), ("review", "2026-01-05T00:00:00Z")],
          "c": [("applied", "2026-01-02T00:00:00Z"), ("review", "2026-01-08T00:00:00Z"), ("not_now", "2026-01-09T00:00:00Z")]}
    t, firsts = insights._stage_times(ev, "2026-01-10T00:00:00Z")
    assert sorted(t["applied"]["done"]) == [2, 4, 6] and insights._median(t["applied"]["done"]) == 4
    assert insights._pct(t["applied"]["done"], 90) == 6
    assert sorted(t["review"]["done"]) == [1, 1.5] and insights._median(t["review"]["done"]) == 1.25
    assert sorted(t["review"]["open"]) == [5] and sorted(t["interview"]["open"]) == [5.5]
    assert "not_now" not in t or not t["not_now"]["open"]   # exits are not "waiting"
    assert firsts["a"]["review"] == "2026-01-03T00:00:00Z"


def test_impact_ratio_and_guard_fixture():
    rows = {r["g"]: r for r in insights._impact({"A": (100, 50), "B": (60, 18), "C": (40, 18), "D": (3, 1), "E": (20, 15)})}
    assert rows["A"]["rate"] == 0.5 and rows["A"]["ref"] and rows["A"]["ratio"] == 1.0 and rows["A"]["status"] == "pass"
    assert rows["B"]["ratio"] == round(0.3 / 0.5, 2) and rows["B"]["status"] == "review"
    assert rows["C"]["ratio"] == 0.9 and rows["C"]["status"] == "pass"
    # n under 30: not enough data, even with a high rate (and it never becomes the reference)
    assert rows["E"]["status"] == "insufficient" and rows["E"]["reason"] == "small_n" and not rows["E"]["ref"]
    # n under 5: no rate, n shown as "<5"
    assert rows["D"] == {**rows["D"], "n": "<5", "rate": None, "ratio": None, "selected": None, "status": "insufficient"}
    # share under 2%: not enough data
    r = {x["g"]: x for x in insights._impact({"A": (2000, 1000), "B": (35, 5)})}
    assert r["B"]["status"] == "insufficient" and r["B"]["reason"] == "small_share"
    lo, hi = insights._wilson(5, 10)
    assert lo < 0.5 < hi and 0.18 < lo < 0.25


def test_band_wider_with_less_evidence():
    full = {"proof_score": 70, "skills": {"rows": [{"proven_level": 2}]}, "projects": {"items": [1]}, "certificates": {"items": [1]},
            "interview": {"done": True}}
    none = {"proof_score": 10, "skills": {"rows": [{"proven_level": None}]}}
    assert insights._band(full)[2] == 4 and insights._band(none)[2] == 20 and insights._band(none)[0] == 0


# ---------------------------------------------------------------- funnel
def test_funnel_counts_match_events():
    h = _tok("rao")
    j = _job(h)
    f = client.get(f"/api/hire/insights/funnel?job_id={j['id']}", headers=h).json()
    st = {s["stage"]: s for s in f["stages"]}
    assert st["applied"]["n"] == f["total"] == 42
    with db.conn() as c:
        ids = [r["id"] for r in c.execute("SELECT id FROM applications WHERE job_id=?", (j["id"],))]
        reached = {}
        for r in c.execute("SELECT app_id, to_stage FROM app_events WHERE job_id=?", (j["id"],)):
            reached.setdefault(r["app_id"], set()).add(r["to_stage"])
        cur = {r["id"]: r["stage"] for r in c.execute("SELECT id, stage FROM applications WHERE job_id=?", (j["id"],))}
    for s in ("shortlisted", "offer", "hired"):
        i = insights.IDX[s]
        exp = sum(1 for a in ids if max([insights.IDX.get(x, 0) for x in reached.get(a, set()) | {cur[a]}]) >= i)
        assert st[s]["n"] == exp
    assert [s["n"] for s in f["stages"]] == sorted([s["n"] for s in f["stages"]], reverse=True)
    assert st["hired"]["n"] >= 1 and f["exits"]["withdrawn"] >= 1
    assert all(r["median_days"] is None or r["median_days"] >= 0 for r in f["time_in_stage"])
    assert f["offers"]["accepted"] >= 1 and {s["source"] for s in f["sources"]} >= {"feed"}
    # mix never names a person and hides small cells
    for m in f["mix"]["device"]:
        assert m["n"] == "<5" or m["n"] >= 5
    # another org cannot read rao's job
    assert client.get(f"/api/hire/insights/funnel?job_id={j['id']}", headers=_tok("menon")).status_code == 403
    assert client.get("/api/hire/insights/funnel").status_code == 401


# ---------------------------------------------------------------- fairness
def test_fairness_shape_guard_and_no_people():
    h = _tok("rao")
    r = client.get("/api/hire/insights/fairness", headers=h)
    assert r.status_code == 200
    f = r.json()
    assert f["guard"] == {"min_n": 30, "min_share": 0.02, "min_cell": 5, "threshold": 0.8}
    assert {d["key"] for d in f["dimensions"]} == {"tier", "gender", "lang", "device", "connectivity"}
    statuses = set()
    for d in f["dimensions"]:
        for t in d["transitions"]:
            assert t["driver"] in ("ai", "human")
            for g in t["groups"]:
                statuses.add(g["status"])
                if g["n"] == "<5":
                    assert g["rate"] is None and g["selected"] is None
                else:
                    assert g["n"] >= 5
                    if g["n"] < 30:
                        assert g["status"] == "insufficient"
                    if g["ratio"] is not None and g["status"] != "insufficient":
                        assert g["status"] == ("pass" if g["ratio"] >= 0.8 else "review")
    assert "insufficient" in statuses and "pass" in statuses
    # no alias, application id or learner id anywhere in the fairness payload
    text = json.dumps(f)
    assert "K-" not in text and "app_" not in text
    with db.conn() as c:
        lids = [x["learner_id"] for x in c.execute("SELECT DISTINCT learner_id FROM applications")]
    for lid in lids:
        assert f'"{lid}"' not in text


def test_fairness_ratio_is_rate_over_max():
    f = client.get("/api/hire/insights/fairness", headers=_tok("rao")).json()
    for d in f["dimensions"]:
        for t in d["transitions"]:
            ref = [g for g in t["groups"] if g["ref"]]
            if not ref:
                continue
            top = ref[0]["rate"]
            for g in t["groups"]:
                if g["rate"] is not None and top:
                    assert g["ratio"] == round(g["rate"] / top, 2)


# ---------------------------------------------------------------- keyword vs proof
def test_keyword_vs_proof_overlap_shares_and_blind():
    h = _tok("rao")
    j = _job(h)
    k = client.get(f"/api/hire/insights/keyword-vs-proof?job_id={j['id']}&top=10", headers=h).json()
    rows = [r for r in core.app_rows("WHERE job_id=?", (j["id"],)) if r["stage"] != "withdrawn" and r["report"].get("skills")]
    kw = lambda r: (r["report"].get("keyword") or {}).get("score") or 0
    pf = lambda r: r["report"].get("proof_score") or 0
    ks = {r["id"] for r in sorted(rows, key=lambda r: (-kw(r), -pf(r), r["id"]))[:10]}
    ps = {r["id"] for r in sorted(rows, key=lambda r: (-pf(r), -kw(r), r["id"]))[:10]}
    assert k["n"] == len(rows) and k["overlap"] == len(ks & ps)
    assert {x["id"] for x in k["dropped_by_keywords"]} == ps - ks
    assert {x["id"] for x in k["kept_by_keywords_only"]} == ks - ps
    t23 = sum(1 for r in rows if r["id"] in ps and core.demographics(r["learner_id"])["tier"] in ("Tier 2", "Tier 3")) / 10
    assert k["proof"]["tier23_share"] == round(t23, 3)
    for x in k["dropped_by_keywords"] + k["kept_by_keywords_only"]:
        assert x["alias"].startswith("K-") and x["lo"] <= x["proof"] <= x["hi"]
    # every unrevealed person in the dropped list stays blind
    revealed = core.revealed_ids([r["id"] for r in rows])
    for r in rows:
        if r["id"] not in revealed:
            assert_blind(k, r["learner_id"])
    assert client.get(f"/api/hire/insights/keyword-vs-proof?job_id={j['id']}", headers=_tok("menon")).status_code == 403


# ---------------------------------------------------------------- audit
def test_audit_scoped_filtered_and_csv():
    rao, menon = _tok("rao"), _tok("menon")
    a = client.get("/api/hire/audit?size=200", headers=rao).json()
    assert a["total"] > 0
    with db.conn() as c:
        n = c.execute("SELECT COUNT(*) AS n FROM audit_log WHERE org_id='org_rao'").fetchone()["n"]
        cell_ids = {r["id"] for r in c.execute("SELECT id FROM audit_log WHERE org_id='org_cell'")}
    assert a["total"] == n and not ({x["id"] for x in a["items"]} & cell_ids)
    m = client.get("/api/hire/audit?size=200", headers=menon).json()
    assert {x["id"] for x in m["items"]} <= cell_ids
    rv = client.get("/api/hire/audit?action=app.reveal&size=200", headers=rao).json()
    assert rv["total"] > 0 and all(x["action"] == "app.reveal" for x in rv["items"])
    assert client.get("/api/hire/audit?kind=reveal", headers=rao).json()["total"] == rv["total"]
    # filter by the applicant alias
    al = rv["items"][0]["subject"]
    assert all(x["subject"] == al for x in client.get(f"/api/hire/audit?app={al}", headers=rao).json()["items"])
    # csv has the same rows
    r = client.get("/api/hire/audit.csv?action=app.reveal", headers=rao)
    assert r.status_code == 200 and r.headers["content-type"].startswith("text/csv")
    lines = list(csv.reader(io.StringIO(r.text)))
    assert len(lines) - 1 == rv["total"] and all(l[2] == "app.reveal" for l in lines[1:])
    # hiring manager and interviewer cannot read the audit log
    assert client.get("/api/hire/audit", headers=_tok("divya")).status_code == 403
    assert client.get("/api/hire/audit", headers=_tok("joseph")).status_code == 403


# ---------------------------------------------------------------- privacy
def test_privacy_retention_and_delete_closed_job():
    rao = _tok("rao")
    p = client.get("/api/hire/privacy", headers=rao).json()
    closed = next(x for x in p["retention"] if x["title"] == "Data entry operator")
    assert 0 < closed["days_left"] <= 90 and not closed["deleted"] and p["can_act"]
    assert p["requests"] and all(r["subject"].startswith("K-") for r in p["requests"])
    # open job cannot be purged; hiring manager cannot purge
    j = _job(rao)
    assert client.post("/api/hire/privacy/delete", json={"job_id": j["id"]}, headers=rao).status_code == 409
    assert client.post("/api/hire/privacy/delete", json={"job_id": closed["job_id"]}, headers=_tok("divya")).status_code == 403
    assert client.post("/api/hire/privacy/delete", json={"job_id": closed["job_id"]}, headers=_tok("menon")).status_code == 403
    with db.conn() as c:
        ids = [r["id"] for r in c.execute("SELECT id FROM applications WHERE job_id=?", (closed["job_id"],))]
        q = "(" + ",".join("?" * len(ids)) + ")"
        assert c.execute("SELECT COUNT(*) AS n FROM app_snapshots WHERE app_id IN " + q, tuple(ids)).fetchone()["n"] > 0
    r = client.post("/api/hire/privacy/delete", json={"job_id": closed["job_id"]}, headers=rao)
    assert r.status_code == 200 and r.json()["apps"] == len(ids)
    with db.conn() as c:
        assert c.execute("SELECT COUNT(*) AS n FROM app_snapshots WHERE app_id IN " + q, tuple(ids)).fetchone()["n"] == 0
        assert c.execute("SELECT COUNT(*) AS n FROM messages WHERE app_id IN " + q, tuple(ids)).fetchone()["n"] == 0
        for x in c.execute("SELECT report_json, stage FROM applications WHERE id IN " + q, tuple(ids)):
            assert db.loads(x["report_json"]).get("purged") and x["stage"] == "not_now"
        assert c.execute("SELECT 1 FROM audit_log WHERE action='data.delete' AND job_id=?", (closed["job_id"],)).fetchone()
    p = client.get("/api/hire/privacy", headers=rao).json()
    assert next(x for x in p["retention"] if x["job_id"] == closed["job_id"])["deleted"]
    # funnel still counts the purged applications
    assert client.get(f"/api/hire/insights/funnel?job_id={closed['job_id']}", headers=rao).json()["total"] == len(ids)


def test_data_requests_learner_and_admin():
    rao = _tok("rao")
    asha = _tok("asha")
    my = client.get("/api/hire/privacy/my", headers=asha).json()
    assert any(o["id"] == "org_rao" for o in my["orgs"]) and "org_rao" in my["data"]
    assert client.post("/api/hire/privacy/my", json={"org_id": "org_rao", "kind": "access"}, headers=asha).json()["ok"]
    assert client.post("/api/hire/privacy/my", json={"org_id": "org_rao", "kind": "access"}, headers=asha).status_code == 409
    assert client.post("/api/hire/privacy/my", json={"org_id": "org_rao", "kind": "nope"}, headers=asha).status_code == 400
    assert client.get("/api/hire/privacy/my", headers=rao).status_code == 403
    p = client.get("/api/hire/privacy", headers=rao).json()
    assert_blind(p, "L031")
    with db.conn() as c:
        rid = c.execute("SELECT id FROM data_requests WHERE learner_id='L031' AND kind='access' AND status='open'").fetchone()["id"]
    assert client.post(f"/api/hire/privacy/requests/{rid}", json={"action": "done"}, headers=_tok("divya")).status_code == 403
    r = client.post(f"/api/hire/privacy/requests/{rid}", json={"action": "done"}, headers=rao)
    assert r.status_code == 200 and r.json()["bundle"]["applications"]
    assert client.post(f"/api/hire/privacy/requests/{rid}", json={"action": "done"}, headers=rao).status_code == 409
    # erasure is refused while an application is active (Asha has one at the interview stage)
    client.post("/api/hire/privacy/my", json={"org_id": "org_rao", "kind": "erasure"}, headers=asha)
    with db.conn() as c:
        eid = c.execute("SELECT id FROM data_requests WHERE learner_id='L031' AND kind='erasure' AND status='open'").fetchone()["id"]
    assert client.post(f"/api/hire/privacy/requests/{eid}", json={"action": "done"}, headers=rao).status_code == 409
    assert client.post(f"/api/hire/privacy/requests/{eid}", json={"action": "decline"}, headers=rao).status_code == 400
    assert client.post(f"/api/hire/privacy/requests/{eid}", json={"action": "decline", "note": "Active application, withdraw first"},
                       headers=rao).json()["status"] == "declined"
