"""Auth, interview adaptivity, interactive items, credential evidence/chain/revoke, graph, feedback."""
import random

from fastapi.testclient import TestClient

from app import assess, db, items, labs, main, seed

client = TestClient(main.app)


def setup_module():
    db.init_db()
    seed.run()


def _login(h):
    r = client.post("/api/auth/login", json={"handle": h, "pin": "1234"}).json()
    return {"Authorization": "Bearer " + r["token"]}, r["user"]


def test_register_login_roles():
    r = client.post("/api/auth/register", json={"role": "learner", "handle": "newbie1", "pin": "4321",
                                                 "display_name": "Neha", "lang": "hi", "target_role": "J04"}).json()
    assert r["user"]["learner_id"]
    assert client.post("/api/auth/login", json={"handle": "newbie1", "pin": "0000"}).status_code == 401
    h, u = _login("rao")
    assert u["role"] == "recruiter"
    assert client.get("/api/auth/me", headers=h).json()["org"]


def test_interactive_items_check():
    rng = random.Random(3)
    for iid, it in labs.bank().items():
        pub, key = items.present(it, "kn", rng)
        assert key and "answer" not in pub
        assert items.check(key, key)
    t = labs.trace("loop_sum", {"n": 3, "k": 2})
    assert t["steps"][-1]["out"] == ["6"]


def test_interview_adapts_and_writes_evidence():
    h, u = _login("asha")
    lid = u["learner_id"]
    r = client.post("/api/interview/start", json={"learner_id": lid, "lang": "kn"}, headers=h).json()
    iid = r["interview_id"]
    assert r["say"] and r["question"]["text"]
    r = client.post(f"/api/interview/{iid}/answer", json={"text": "I do not know."}, headers=h).json()
    assert r["last"]["move"] in ("easier", "next")
    for _ in range(8):
        if r["done"]:
            break
        r = client.post(f"/api/interview/{iid}/answer", json={
            "text": "First I would check because it narrows the cause, for example like a book index. "
                    "But it costs space, so I tested it with 50 entries and fixed it."}, headers=h).json()
    t = client.post(f"/api/interview/{iid}/finish", headers=h).json()
    assert t["turns"] and all("why" in x for x in t["turns"])
    prof = client.get(f"/api/learners/{lid}/profile", headers=h).json()
    assert any(e["source"] == "interview" for s in prof["skills"] for e in s["why"])


def test_credential_evidence_chain_revoke():
    h, u = _login("imran")
    lid = u["learner_id"]
    cred = client.post(f"/api/learners/{lid}/credential", headers=h).json()
    v = client.post("/api/verify", json={"credential": cred}).json()
    names = {c["name"]: c["ok"] for c in v["checks"]}
    assert v["valid"] and names["evidence"] and names["expiry"] and names["chain"]
    assert len(client.get(f"/api/credentials/{cred['id']}/chain").json()) >= 3
    assert client.post(f"/api/credentials/{cred['id']}/revoke", headers=h).json()["ok"]
    assert not client.post("/api/verify", json={"credential": cred}).json()["valid"]


def test_graph_feedback_candidate():
    from app import feedback
    h, u = _login("rao")
    ha, _ = _login("asha")
    assert client.get("/api/learners/L031/graph").status_code == 401          # 5.3: not public any more
    g = client.get("/api/learners/L031/graph", headers=ha).json()
    assert len(g["nodes"]) == 32 and g["edges"]
    # the free-form recruiter feedback endpoint is retired (5.1); decisions now come with an application
    assert client.post("/api/recruiter/feedback", headers=h, json={"learner_id": "L031", "decision": "not_now",
                                                                    "reasons": ["S16"], "note": "Practise emails"}).status_code == 410
    feedback.give("L031", {"id": u["id"], "org": u["org"]}, "not_now", ["S16"], "Practise emails")
    fb = client.get("/api/learners/L031/feedback", headers=ha).json()
    assert fb["from_recruiters"][0]["reasons"][0]["skill_id"] == "S16"
    assert client.get("/api/recruiter/candidate/L031").status_code == 401
    from app.hire import core
    assert client.get("/api/recruiter/candidate/L031", headers=h).status_code == 404   # raw ids are not accepted
    cand = client.get(f"/api/recruiter/candidate/{core.alias('org_rao', 'L031')}", headers=h).json()
    assert "display_name" not in cand and cand["skills"] and cand["alias"].startswith("K-")
