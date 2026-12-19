"""End to end smoke test of the API contract. Every PR must keep this green."""
from fastapi.testclient import TestClient

from app import assess, db, main

client = TestClient(main.app)


def setup_module():
    db.init_db()


def test_health_meta():
    assert client.get("/api/health").json()["ok"]
    m = client.get("/api/meta").json()
    ids = {x["id"] for x in m["skills"]}
    assert {f"S{i:02d}" for i in range(1, 33)} <= ids  # the 32 kit skills, plus the extra career fields
    assert {f"J{i:02d}" for i in range(1, 9)} <= {r["role_id"] for r in m["roles"]}


def test_journey_and_tamper():
    lid = client.post("/api/learners", json={"display_name": "Asha", "lang": "kn",
                                             "target_role": "J01"}).json()["learner_id"]
    r = client.post("/api/assess/start", json={"learner_id": lid, "role_id": "J01", "lang": "kn"}).json()
    sid, item = r["session_id"], r["item"]
    assert "answer" not in item
    while item:
        _, state = assess.session(sid)
        key = state["current"]["answer"]  # test cheat: answer correctly
        r = client.post(f"/api/assess/{sid}/answer", json={"item_id": item["item_id"], "answer": key,
                                                            "ms": 20000}).json()
        assert r["correct"]
        item = r["item"]
    tasks = client.get(f"/api/assess/{sid}/tasks").json()
    assert tasks
    s = client.post(f"/api/assess/{sid}/task", json={"task_id": tasks[0]["task_id"], "lang": "en",
        "text": "It is like the index of a book, so you jump to the page because it is sorted. "
                "But it costs space and slower writes."}).json()
    assert 0 <= s["score"] <= 4
    prof = client.post(f"/api/assess/{sid}/finish").json()
    py = next(x for x in prof["skills"] if x["skill_id"] == "S01")
    assert py["level"] >= 3 and py["why"]
    assert client.get(f"/api/learners/{lid}/gap").json()["rows"]
    assert client.get(f"/api/learners/{lid}/roadmap").json()["weeks"]
    cred = client.post(f"/api/learners/{lid}/credential").json()
    assert client.post("/api/verify", json={"credential": cred}).json()["valid"]
    cred["credentialSubject"]["skills"][0]["level"] = 4 if cred["credentialSubject"]["skills"][0]["level"] != 4 else 1
    assert not client.post("/api/verify", json={"credential": cred}).json()["valid"]


def test_fairness_probes_equal():
    for p in client.get("/api/fairness/report").json()["probes"]:
        assert p["spread"] == 0, p
