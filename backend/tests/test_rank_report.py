"""Leaderboard (blind, fair, opt-out, movers, badges) and printable interview report access."""
from fastapi.testclient import TestClient

from app import db, main, rank, seed

client = TestClient(main.app)


def setup_module():
    db.init_db()
    seed.run()


_H = {}


def _new(handle, role="J06"):
    r = client.post("/api/auth/register", json={"role": "learner", "handle": handle, "pin": "4321",
                                                 "display_name": "Tester", "lang": "en", "target_role": role}).json()
    _H[r["user"]["learner_id"]] = {"Authorization": "Bearer " + r["token"]}
    return _H[r["user"]["learner_id"]], r["user"]["learner_id"]


def _login(h):
    r = client.post("/api/auth/login", json={"handle": h, "pin": "1234"}).json()
    return {"Authorization": "Bearer " + r["token"]}, r["user"]


def _interview(lid):
    iv = client.post("/api/interview/start", json={"learner_id": lid, "lang": "en", "length": "short"}, headers=_H[lid]).json()
    for _ in range(12):
        r = client.post(f"/api/interview/{iv['interview_id']}/answer", json={
            "text": "I would check the router lights first because they show the fault. For example in my hostel the wifi failed and a restart fixed it. Then I test with ping."}, headers=_H[lid]).json()
        if r["done"]:
            break
    client.post(f"/api/interview/{iv['interview_id']}/finish", headers=_H[lid])
    return iv["interview_id"]


def test_leaderboard_blind_and_no_identity_fields():
    h, lid = _new("rk_a")
    lb = client.get("/api/leaderboard", headers=h).json()
    assert lb["you"]["code"] == "You" and lb["total"] >= 1
    assert sum(r["you"] for r in lb["rows"]) <= 1
    for r in lb["rows"]:
        assert not {"lid", "display_name", "college_tier", "marks_percent", "gender"} & set(r)
        assert r["you"] or r["code"].startswith("K-")
    assert [r["score"] for r in lb["rows"]] == sorted((r["score"] for r in lb["rows"]), reverse=True)
    assert sum(f["max"] for f in lb["formula"]) == 100
    assert 0 <= lb["you"]["percentile"] <= 100
    assert client.get("/api/leaderboard").status_code == 401


def test_interview_raises_score_moves_and_badges():
    h, lid = _new("rk_b")
    before = client.get("/api/leaderboard", headers=h).json()["you"]
    _interview(lid)
    after = client.get("/api/leaderboard", headers=h).json()
    assert after["you"]["parts"]["interview"] > 0 and after["you"]["score"] >= before["score"]
    assert after["you"]["gain"] > 0
    assert any(b["id"] == "first_interview" and b["earned"] for b in after["you"]["all_badges"])
    assert any(m["you"] for m in after["movers"])


def test_opt_out_hides_from_others_not_self():
    h1, l1 = _new("rk_c")
    h2, l2 = _new("rk_d")
    _interview(l1)
    seen = lambda h: len(client.get("/api/leaderboard", headers=h).json()["rows"])
    n = seen(h2)
    assert client.post(f"/api/learners/{l1}/rank-visibility", json={"hidden": True}, headers=h2).status_code == 403
    assert client.post(f"/api/learners/{l1}/rank-visibility", json={"hidden": True}, headers=h1).json()["hidden"] is True
    assert seen(h2) == n - 1
    me = client.get("/api/leaderboard", headers=h1).json()
    assert me["you"]["hidden"] and any(r["you"] for r in me["rows"])
    client.post(f"/api/learners/{l1}/rank-visibility", json={"hidden": False}, headers=h1)
    assert seen(h2) == n


def test_field_scope():
    h, lid = _new("rk_e")
    lb = client.get("/api/leaderboard?field=" + rank.data.fields()[0]["id"], headers=h).json()
    assert lb["scope"]["kind"] == "field"
    assert client.get("/api/leaderboard?field=nope", headers=h).status_code == 400


def test_interview_report_owner_only():
    h, lid = _new("rk_f")
    iid = _interview(lid)
    rep = client.get(f"/api/reports/interview/{iid}", headers=h).json()
    assert rep["answers"] and all("rubric" in a and "tip" in a for a in rep["answers"])
    assert rep["actions"] and rep["integrity_note"] and rep["overall"] is not None
    h2, _ = _new("rk_g")
    assert client.get(f"/api/reports/interview/{iid}", headers=h2).status_code == 403
    hr, _ = _login("rao")   # recruiter without an application linking this interview
    assert client.get(f"/api/reports/interview/{iid}", headers=hr).status_code == 403
    assert client.get(f"/api/reports/interview/{iid}").status_code == 401
