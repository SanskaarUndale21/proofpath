"""Package E, talent: discover by proven skill (consent, blind), invites (rate limit, org access), pools, saved searches."""
from fastapi.testclient import TestClient

from app import db, main, seed
from app.hire import core, talent

from blind_util import assert_blind

client = TestClient(main.app)


def setup_module():
    db.init_db()
    seed.run()


def _tok(h):
    r = client.post("/api/auth/login", json={"handle": h, "pin": "1234"}).json()
    return {"Authorization": "Bearer " + r["token"]}


def _lid(org, alias):
    return core.learner_of(org, alias)


def _search(h, **q):
    r = client.post("/api/hire/talent/search", json=q, headers=h)
    assert r.status_code == 200, r.text
    return r.json()


def test_search_only_consented_and_blind():
    h = _tok("rao")
    res = _search(h, skills=[{"skill_id": "S01", "min_level": 2}], limit=60)
    assert res["items"] and res["total"] >= len(res["items"])
    for it in res["items"]:
        lid = _lid("org_rao", it["alias"])
        assert core.consented(lid, "discover")
        assert_blind(it, lid)
        assert "learner_id" not in it and "credential_id" not in it and "_lid" not in it
    # sorted by match, then each card carries per skill rows with need and level
    ms = [it["match"] for it in res["items"]]
    assert ms == sorted(ms, reverse=True)
    assert all(s["need"] == 2 for it in res["items"] for s in it["skills"])
    # the whole payload text carries no raw learner ids
    assert all(_lid("org_rao", it["alias"]) not in r for it in res["items"] for r in [str(res)])


def test_withdrawn_consent_leaves_results_and_pools():
    h = _tok("rao")
    res = _search(h, skills=[{"skill_id": "S01", "min_level": 1}], limit=100)
    a = [it for it in res["items"] if it["status"] == "new"][-1]["alias"]
    lid = _lid("org_rao", a)
    p = client.post("/api/hire/pools", json={"name": "Consent check"}, headers=h).json()
    r = client.post(f"/api/hire/pools/{p['id']}/members", json={"aliases": [a], "tags": ["x"]}, headers=h).json()
    assert r["added"] == 1
    core.set_consent(lid, "discover", False)
    try:
        res2 = _search(h, skills=[{"skill_id": "S01", "min_level": 1}], limit=100)
        assert a not in {it["alias"] for it in res2["items"]}
        pool = client.get(f"/api/hire/pools/{p['id']}", headers=h).json()
        assert a not in {m["alias"] for m in pool["members"]}
        assert client.get(f"/api/hire/talent/profile/{a}", headers=h).status_code == 403
    finally:
        core.set_consent(lid, "discover", True)


def test_filters_and_job_search():
    h = _tok("rao")
    jobs = client.get("/api/hire/talent/options", headers=h).json()["jobs"]
    j = next(x for x in jobs if "Python" in x["title"] or x["skills"])
    res = _search(h, job_id=j["id"])
    assert {s["skill_id"] for s in res["parsed"]["skills"]} == {s["skill_id"] for s in j["skills"]}
    assert all(len(it["skills"]) == len(j["skills"]) for it in res["items"])
    kn = _search(h, skills=[{"skill_id": "S24", "min_level": 1}], languages=["Kannada"])
    assert all("Kannada" in it["languages"] for it in kn["items"])
    v = _search(h, skills=[{"skill_id": "S01", "min_level": 1}], verified_only=True, identity_checked=False)
    assert all(it["signed"] for it in v["items"])
    g = _search(h, skills=[{"skill_id": "S01", "min_level": 1}], min_growth=1, sort="growth")
    assert all(it["growth"] >= 1 for it in g["items"])
    assert [it["growth"] for it in g["items"]] == sorted([it["growth"] for it in g["items"]], reverse=True)
    loc = _search(h, skills=[{"skill_id": "S01", "min_level": 1}], location="Dharwad")
    assert all("Dharwad" in it["locations"] for it in loc["items"])
    t = _search(h, need_text="Support associate, calm with users, Kannada")
    assert t["parsed"]["from_text"] and t["parsed"]["skills"] and "Kannada" in t["parsed"]["languages"]
    # another org's job cannot seed a search
    assert client.post("/api/hire/talent/search", json={"job_id": j["id"]}, headers=_tok("menon")).status_code == 403
    assert client.post("/api/hire/talent/search", json={"skills": []}).status_code == 401
    assert client.post("/api/hire/talent/search", json={"skills": []}, headers=_tok("asha")).status_code == 403


def test_profile_blind_with_server_verified_credential():
    h = _tok("rao")
    res = _search(h, skills=[{"skill_id": "S01", "min_level": 1}], verified_only=True)
    a = res["items"][0]["alias"]
    lid = _lid("org_rao", a)
    p = client.get(f"/api/hire/talent/profile/{a}", headers=h)
    assert p.status_code == 200
    p = p.json()
    assert p["credential"]["present"] and p["credential"]["checks"] and "credential_id" not in str(p)
    assert p["name"] is None and p["skills"]
    assert_blind(p, lid)
    assert client.get(f"/api/hire/talent/profile/{lid}", headers=h).status_code == 404   # raw ids are not accepted


def test_invites_rate_limit_and_org_access():
    h = _tok("rao")
    opts = client.get("/api/hire/talent/options", headers=h).json()
    jid = opts["jobs"][0]["id"]
    res = _search(h, limit=100)
    new = [it["alias"] for it in res["items"] if it["status"] == "new"]
    assert len(new) > talent.INVITE_LIMIT
    # another org's job is 403
    cell_job = client.get("/api/jobs?mine=true", headers=_tok("menon")).json()[0]["id"]
    assert client.post("/api/hire/talent/invite", json={"aliases": new[:1], "job_id": cell_job}, headers=h).status_code == 403
    # interviewer role cannot invite
    assert client.post("/api/hire/talent/invite", json={"aliases": new[:1], "job_id": jid}, headers=_tok("joseph")).status_code == 403
    with db.conn() as c:
        c.execute("DELETE FROM invites WHERE org_id='org_rao' AND at>?", (talent._before(1),))
    sent = 0
    for a in new:
        r = client.post("/api/hire/talent/invite", json={"aliases": [a], "job_id": jid, "note": "Apply please"}, headers=h)
        assert r.status_code == 200, r.text
        sent += r.json()["sent"]
        if sent == talent.INVITE_LIMIT:
            break
    assert sent == talent.INVITE_LIMIT
    more = new[-1]
    r = client.post("/api/hire/talent/invite", json={"aliases": [more], "job_id": jid}, headers=h)
    assert r.status_code == 429 and r.json()["left"] == 0
    with db.conn() as c:
        m = c.execute("SELECT * FROM messages WHERE kind='invite' ORDER BY id DESC").fetchone()
        assert m and '"answer_invite"' in m["action_json"]
        assert c.execute("SELECT COUNT(*) AS n FROM audit_log WHERE action='invite.send'").fetchone()["n"] >= talent.INVITE_LIMIT
    # the invited status shows on the card
    res = _search(h, limit=100)
    assert any(it["status"] == "invited" for it in res["items"])


def test_pools_add_from_application_and_search():
    h = _tok("rao")
    p = client.post("/api/hire/pools", json={"name": "Test pool", "description": "d"}, headers=h).json()
    jid = max(client.get("/api/jobs?mine=true", headers=h).json(), key=lambda j: j["applicants"])["id"]
    rows = client.get(f"/api/jobs/{jid}/applicants", headers=h).json()["applicants"]
    app_id = rows[0]["id"]
    a = _search(h, skills=[{"skill_id": "S01", "min_level": 1}])["items"][0]["alias"]
    r = client.post(f"/api/hire/pools/{p['id']}/members", json={"app_ids": [app_id], "aliases": [a], "tags": ["t1"], "note": "n"}, headers=h).json()
    assert r["added"] == 2
    again = client.post(f"/api/hire/pools/{p['id']}/members", json={"aliases": [a]}, headers=h).json()
    assert again["added"] == 0 and "already" in again["results"][0]["detail"]
    pool = client.get(f"/api/hire/pools/{p['id']}", headers=h).json()
    assert pool["count"] == 2 and any(m["from_application"] for m in pool["members"])
    for m in pool["members"]:
        assert_blind(m, _lid("org_rao", m["alias"]))
    # another org cannot read or add
    assert client.get(f"/api/hire/pools/{p['id']}", headers=_tok("menon")).status_code == 403
    assert client.post(f"/api/hire/pools/{p['id']}/members", json={"aliases": [a]}, headers=_tok("menon")).status_code == 403
    # remove, list, suggestions shape
    assert client.delete(f"/api/hire/pools/{p['id']}/members/{a}", headers=h).json()["ok"]
    lst = client.get("/api/hire/pools", headers=h).json()["items"]
    assert any(x["id"] == p["id"] and x["members"] == 1 for x in lst)
    sug = client.get("/api/hire/pools/suggestions", headers=h).json()
    for s in sug["items"]:
        for m in s["members"]:
            assert_blind(m, _lid("org_rao", m["alias"]))
    # seeded pools exist
    assert {"Silver medalists Python", "Kannada support", "Interns 2027"} <= {x["name"] for x in lst}


def test_saved_search_new_hits_only_once():
    h = _tok("rao")
    r = client.post("/api/hire/searches", json={"name": "Web basics", "query": {"skills": [{"skill_id": "S03", "min_level": 1}]},
                                                "frequency": "daily"}, headers=h)
    assert r.status_code == 200
    sid = r.json()["id"]
    # saving primes it: today's matches are not alerts
    assert client.post(f"/api/hire/searches/{sid}/run", headers=h).json()["new_hits"] == []
    # forget two learners, run: they come back as new exactly once
    with db.conn() as c:
        seen = db.loads(c.execute("SELECT seen_json FROM searches WHERE id=?", (sid,)).fetchone()["seen_json"])
        c.execute("UPDATE searches SET seen_json=? WHERE id=?", (db.dumps(seen[2:]), sid))
    first = client.post(f"/api/hire/searches/{sid}/run", headers=h).json()
    assert len(first["new_hits"]) == 2
    for it in first["new_hits"]:
        assert_blind(it, _lid("org_rao", it["alias"]))
    assert client.post(f"/api/hire/searches/{sid}/run", headers=h).json()["new_hits"] == []
    lst = client.get("/api/hire/searches", headers=h).json()["items"]
    me = next(s for s in lst if s["id"] == sid)
    assert me["new_hits"] == 2
    hits = client.get(f"/api/hire/searches/{sid}/hits", headers=h).json()
    assert sum(1 for x in hits["items"] if x["new"]) == 2
    assert sum(1 for x in client.get(f"/api/hire/searches/{sid}/hits", headers=h).json()["items"] if x["new"]) == 2   # reading twice keeps them new
    assert client.post(f"/api/hire/searches/{sid}/seen", headers=h).json()["marked"] == 2
    assert next(s for s in client.get("/api/hire/searches", headers=h).json()["items"] if s["id"] == sid)["new_hits"] == 0
    # seeded searches have hits waiting; another org cannot run them
    assert any(s["new_hits"] > 0 for s in lst if s["id"] != sid)
    assert client.post(f"/api/hire/searches/{sid}/run", headers=_tok("menon")).status_code == 403
    assert client.post("/api/hire/searches", json={"name": "Empty", "query": {}}, headers=h).status_code == 400
    assert client.delete(f"/api/hire/searches/{sid}", headers=h).json()["ok"]


def test_search_is_fast_enough():
    import time
    h = _tok("rao")
    _search(h, skills=[{"skill_id": "S01", "min_level": 2}])
    t = time.time()
    _search(h, skills=[{"skill_id": "S01", "min_level": 2}, {"skill_id": "S02", "min_level": 2}], sort="growth")
    assert time.time() - t < 1.0
