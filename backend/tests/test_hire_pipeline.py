"""Package A: job board, applicant list filters, cross-job board, bulk moves, blind CSV export."""
import time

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


def _j01(h):
    return next(j for j in client.get("/api/hire/jobs", headers=h).json()["items"] if "Junior software" in j["title"])


def _lid(aid):
    with db.conn() as c:
        return c.execute("SELECT learner_id FROM applications WHERE id=?", (aid,)).fetchone()["learner_id"]


def test_board_columns_sum_and_blind():
    h = _tok("rao")
    j = _j01(h)
    t = time.time()
    b = client.get(f"/api/hire/jobs/{j['id']}/board", headers=h).json()
    assert time.time() - t < 2.0
    assert [c["stage"] for c in b["columns"]] == ["applied", "review", "interview", "shortlisted", "panel", "offer", "hired", "not_now", "withdrawn"]
    assert sum(c["count"] for c in b["columns"]) == b["total"] == j["applicants"] == 42
    assert sum(1 for c in b["columns"] if c["count"]) >= 6
    assert b["read_only"] is False and b["flips"] >= 1
    for c in b["columns"]:
        assert c["count"] == len(c["items"]) and all(x["stage"] == c["stage"] for x in c["items"])
        proofs = [x["proof"] or 0 for x in c["items"]]
        assert proofs == sorted(proofs, reverse=True)
    blind = [x for c in b["columns"] for x in c["items"] if not x["revealed"]]
    assert blind and all(x["name"] is None and "learner_id" not in x for x in blind)
    for x in blind[:12]:
        assert_blind(x, _lid(x["id"]))
    kw = client.get(f"/api/hire/jobs/{j['id']}/board?sort=keyword", headers=h).json()
    ap = next(c for c in kw["columns"] if c["stage"] == "applied")["items"]
    ks = [x["keyword"] or 0 for x in ap]
    assert ks == sorted(ks, reverse=True)
    assert client.get(f"/api/hire/jobs/{j['id']}/board", headers=_tok("menon")).status_code == 403
    assert client.get(f"/api/hire/jobs/{j['id']}/board").status_code == 401


def test_list_filters_and_sort():
    h = _tok("rao")
    j = _j01(h)
    base = f"/api/hire/jobs/{j['id']}/apps"
    allx = client.get(base, headers=h).json()
    assert allx["total"] == 42
    rv = client.get(base + "?stage=review", headers=h).json()["items"]
    assert rv and all(x["stage"] == "review" for x in rv)
    two = client.get(base + "?stage=review,interview", headers=h).json()["items"]
    assert len(two) > len(rv) and {x["stage"] for x in two} == {"review", "interview"}
    rec = client.get(base + "?rec=shortlist", headers=h).json()["items"]
    assert all(x["recommendation"] == "shortlist" for x in rec)
    tm = client.get(base + "?trust_min=80", headers=h).json()["items"]
    assert all((x["trust"]["score"] or 0) >= 80 for x in tm)
    ivd = client.get(base + "?iv=done", headers=h).json()["items"]
    assert ivd and all(x["interview"]["done"] for x in ivd)
    sk = client.get(base + "?skill=S01:2", headers=h).json()["items"]
    assert 0 < len(sk) < 42
    for x in sk[:5]:
        row = core.app_row(x["id"])
        lv = next(r for r in row["report"]["skills"]["rows"] if r["skill_id"] == "S01")["proven_level"]
        assert (lv or 0) >= 2
    one = allx["items"][5]
    q = client.get(base + f"?q={one['alias'].lower()}", headers=h).json()["items"]
    assert [x["id"] for x in q] == [one["id"]]
    srt = client.get(base + "?sort=keyword", headers=h).json()["items"]
    assert [x["keyword"] or 0 for x in srt] == sorted([x["keyword"] or 0 for x in srt], reverse=True)
    wait = client.get(base + "?sort=waiting", headers=h).json()["items"]
    assert [x["days_in_stage"] for x in wait] == sorted([x["days_in_stage"] for x in wait], reverse=True)
    pg = client.get(base + "?size=10&page=2", headers=h).json()
    assert pg["total"] == 42 and len(pg["items"]) == 10 and pg["items"][0]["id"] == allx["items"][10]["id"]
    assert client.get(base + "?skill=bad", headers=h).status_code == 400


def test_bulk_move_reports_each_item():
    h = _tok("rao")
    j = _j01(h)
    items = client.get(f"/api/hire/jobs/{j['id']}/apps?stage=applied", headers=h).json()["items"]
    hired = client.get(f"/api/hire/jobs/{j['id']}/apps?stage=hired", headers=h).json()["items"]
    ids = [items[0]["id"], items[1]["id"], hired[0]["id"]]
    r = client.post("/api/hire/apps/bulk", json={"ids": ids, "action": "stage", "to": "review"}, headers=h)
    assert r.status_code == 200
    res = {x["id"]: x for x in r.json()["results"]}
    assert res[ids[0]]["ok"] and res[ids[1]]["ok"] and not res[ids[2]]["ok"] and res[ids[2]]["status"] == 409
    assert r.json()["ok"] == 2 and r.json()["failed"] == 1
    assert core.app_row(ids[0])["stage"] == "review"
    # invite to AI interview in bulk, one item from another org fails with 403
    with db.conn() as c:
        cell_app = c.execute("SELECT a.id FROM applications a JOIN job_specs s ON s.job_id=a.job_id WHERE s.org_id='org_cell' LIMIT 1").fetchone()["id"]
    r = client.post("/api/hire/apps/bulk", json={"ids": [ids[0], cell_app], "action": "invite_interview"}, headers=h)
    res = {x["id"]: x for x in r.json()["results"]}
    assert res[ids[0]]["ok"] and res[cell_app]["status"] == 403
    # reject in bulk needs a reason code
    r = client.post("/api/hire/apps/bulk", json={"ids": [ids[1]], "action": "stage", "to": "not_now"}, headers=h)
    assert r.json()["results"][0]["status"] == 400
    # a hiring manager cannot move anyone
    r = client.post("/api/hire/apps/bulk", json={"ids": [ids[1]], "action": "stage", "to": "interview"}, headers=_tok("divya"))
    assert r.json()["results"][0]["status"] == 403
    assert client.post("/api/hire/apps/bulk", json={"ids": ids, "action": "explode"}, headers=h).status_code == 400


def test_export_csv_blind_for_unrevealed():
    h = _tok("rao")
    j = _j01(h)
    r = client.get(f"/api/hire/jobs/{j['id']}/export.csv", headers=h)
    assert r.status_code == 200 and r.headers["content-type"].startswith("text/csv")
    lines = r.text.strip().splitlines()
    assert lines[0].startswith("candidate,name,stage") and len(lines) == 43
    items = client.get(f"/api/hire/jobs/{j['id']}/apps", headers=h).json()["items"]
    for x in items:
        line = next(l for l in lines if l.startswith(x["alias"] + ","))
        if x["revealed"]:
            assert x["name"] and x["name"] in line
        else:
            assert_blind(line, _lid(x["id"]))
    with db.conn() as c:
        assert c.execute("SELECT COUNT(*) AS n FROM audit_log WHERE job_id=? AND action='app.export'", (j["id"],)).fetchone()["n"] >= 1
    sel = client.get(f"/api/hire/jobs/{j['id']}/export.csv?ids={items[0]['id']},{items[1]['id']}", headers=h)
    assert len(sel.text.strip().splitlines()) == 3
    assert client.get(f"/api/hire/jobs/{j['id']}/export.csv", headers=_tok("menon")).status_code == 403


def test_cross_board_and_interviewer_scope():
    h = _tok("rao")
    b = client.get("/api/hire/board", headers=h).json()
    assert len(b["jobs"]) >= 3 and b["total"] == sum(c["count"] for c in b["columns"])
    assert all(x.get("job_title") for c in b["columns"] for x in c["items"])
    j = _j01(h)
    one = client.get(f"/api/hire/board?job_id={j['id']}", headers=h).json()
    assert one["total"] == 42
    assert client.get(f"/api/hire/board?job_id={j['id']}", headers=_tok("menon")).status_code == 403
    # joseph (interviewer) sees only what he is assigned to
    jb = client.get(f"/api/hire/jobs/{j['id']}/board", headers=_tok("joseph")).json()
    seen = [x["id"] for c in jb["columns"] for x in c["items"]]
    with db.conn() as c:
        uid = c.execute("SELECT id FROM users WHERE handle='joseph'").fetchone()["id"]
        mine = {r["app_id"] for r in c.execute("SELECT app_id FROM scorecards WHERE interviewer_id=?", (uid,))}
    assert set(seen) <= mine | {r for r in seen if core._assigned({"user_id": uid}, r)}
    assert all(not x["allowed"] for c in jb["columns"] for x in c["items"])
