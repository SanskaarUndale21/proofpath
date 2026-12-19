"""Journey: Home next-step rules, Skill sheet, progress, recruiter ask -> plan."""
from fastapi.testclient import TestClient

from app import db, main, seed

client = TestClient(main.app)


def setup_module():
    db.init_db()
    seed.run()


def _login(h):
    r = client.post("/api/auth/login", json={"handle": h, "pin": "1234"}).json()
    return {"Authorization": "Bearer " + r["token"]}, r["user"]


def test_home_owner_only_and_first_step():
    r = client.post("/api/auth/register", json={"role": "learner", "handle": "jr1", "pin": "4321",
                                                 "display_name": "Ravi", "lang": "kn", "target_role": "J06"}).json()
    h = {"Authorization": "Bearer " + r["token"]}
    lid = r["user"]["learner_id"]
    home = client.get(f"/api/learners/{lid}/home", headers=h).json()
    assert home["next"]["kind"] == "challenge"
    assert home["total"] == 5 and 0 <= home["ready_pct"] <= 100
    ha, _ = _login("asha")
    assert client.get(f"/api/learners/{lid}/home", headers=ha).status_code == 403
    assert client.get(f"/api/learners/{lid}/home").status_code == 401


def test_lesson_then_reprove_and_streak():
    h, u = _login("imran")
    lid = u["learner_id"]
    sk = client.get(f"/api/learners/{lid}/skills/S23").json()
    assert sk["skill"] == "Troubleshooting" and sk["lab"] == "dns" and sk["reprove"]["kind"] in ("items", "task")
    # a real (non-seed) proof exists so the loop can move past "challenge"
    with db.conn() as c:
        c.execute("INSERT INTO evidence(learner_id,skill_id,source,level,detail_json,created_at) VALUES(?,?,?,?,?,?)",
                  (lid, "S01", "items", 2, "{}", "2026-01-01T00:00:00.000Z"))
    ref = sk["lessons"][0]["ref"] if sk["lessons"] else "practice"
    r = client.post(f"/api/learners/{lid}/progress", headers=h,
                    json={"kind": "lesson", "ref": ref, "skill_id": "S23", "minutes": 20}).json()
    assert r["ok"] and r["streak"]["days"] >= 1 and r["streak"]["week_minutes"] >= 20
    assert r["next"]["kind"] in ("reprove", "checkpoint") and "S23" in (r["next"].get("skills") or [r["next"]["skill_id"]])
    assert client.get(f"/api/learners/{lid}/skills/S23").json()["lessons"][0]["done"] in (True, False)


def test_recruiter_ask_pins_plan_and_home():
    hr, _ = _login("rao")
    h, u = _login("asha")
    lid = u["learner_id"]
    with db.conn() as c:
        c.execute("INSERT INTO evidence(learner_id,skill_id,source,level,detail_json,created_at) VALUES(?,?,?,?,?,?)",
                  (lid, "S24", "task", 1, "{}", "2026-01-01T00:00:00.000Z"))
    assert client.post("/api/recruiter/feedback", headers=hr,
                       json={"learner_id": lid, "decision": "not_now", "reasons": ["S25"], "note": "learn tickets"}).status_code == 200
    home = client.get(f"/api/learners/{lid}/home", headers=h).json()
    assert home["next"]["kind"] == "lesson" and home["next"]["skill_id"] == "S25" and home["next"]["org"]
    week1 = client.get(f"/api/learners/{lid}/roadmap").json()["weeks"][0]
    assert week1["items"][0]["skill_id"] == "S25" and week1["items"][0]["requested_by"]


def test_reprove_short_and_delta():
    h, u = _login("imran")
    lid = u["learner_id"]
    s = client.post("/api/assess/start", json={"learner_id": lid, "role_id": "J01", "lang": "en", "skills": ["S01"]}).json()
    n = 0
    item = s["item"]
    while item:
        r = client.post(f"/api/assess/{s['session_id']}/answer", json={"item_id": item["item_id"], "answer": "x", "ms": 5000}).json()
        item, n = r["item"], n + 1
    assert n <= 3
    out = client.post(f"/api/assess/{s['session_id']}/finish").json()
    d = out["delta"]
    assert set(d) == {"changed", "ready_pct", "next"} and d["next"]["kind"]
    # all wrong in a re-prove drops at most one level
    for c in d["changed"]:
        assert c["to"] >= c["from"] - 1
    # task-only skill gets one rubric task
    t = client.post("/api/assess/start", json={"learner_id": lid, "role_id": "J06", "lang": "en", "skills": ["S24"]}).json()
    assert t["item"] is None
    assert client.get(f"/api/assess/{t['session_id']}/tasks").json()[0]["task_id"] == "P5"


def test_pipeline_and_saved_search():
    hr, _ = _login("menon")
    _, u = _login("imran")
    assert client.post("/api/recruiter/pipeline", headers=hr, json={"learner_id": u["learner_id"], "stage": "interview",
                                                                    "reasons": ["S05"]}).json()["ok"]
    assert client.post("/api/recruiter/pipeline", headers=hr, json={"learner_id": u["learner_id"], "stage": "hired"}).json()["ok"]
    p = client.get("/api/recruiter/pipeline", headers=hr).json()
    assert len([x for x in p if x["learner_id"] == u["learner_id"]]) == 1 and p[0]["stage"] == "hired"
    client.post("/api/recruiter/searches", headers=hr, json={"need_text": "Data analyst with SQL"})
    client.post("/api/recruiter/searches", headers=hr, json={"need_text": "Data analyst with SQL"})
    assert len(client.get("/api/recruiter/searches", headers=hr).json()) == 1
    assert client.get("/api/recruiter/pipeline").status_code == 401


def test_interview_proctoring_graded_and_shown():
    from app import interview
    _, u = _login("imran")
    lid = u["learner_id"]
    iv = client.post("/api/interview/start", json={"learner_id": lid, "lang": "en", "length": "short"}).json()
    integ = {"tab_hidden": 2, "hidden_s": 25, "paste_blocked": 1, "multi_face": 1, "look_away_s": 40, "junk": "x"}
    r = client.post(f"/api/interview/{iv['interview_id']}/answer", json={"text": "I would restart the router and check DNS", "integrity": integ})
    assert r.status_code == 200
    t = client.post(f"/api/interview/{iv['interview_id']}/finish").json()
    g = t["integrity"]
    assert "junk" not in g and g["tab_hidden"] == 2 and g["risk"] in ("review", "high")
    rh, _ = _login("rao")
    c = client.get(f"/api/recruiter/candidate/{lid}", headers=rh).json()
    assert c["proctor"]["risk"] == g["risk"]
    assert interview.proctor_grade({}) is None
