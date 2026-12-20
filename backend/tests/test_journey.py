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
    sk = client.get(f"/api/learners/{lid}/skills/S23", headers=h).json()
    assert sk["skill"] == "Troubleshooting" and sk["lab"] == "dns" and sk["reprove"]["kind"] in ("items", "task")
    # a real (non-seed) proof exists so the loop can move past "challenge"
    with db.conn() as c:
        c.execute("INSERT INTO evidence(learner_id,skill_id,source,level,detail_json,created_at) VALUES(?,?,?,?,?,?)",
                  (lid, "S01", "items", 2, "{}", "2026-01-01T00:00:00.000Z"))
    # imran's one open gap for his QA target is Written communication (demo.story): a lesson there leads to proving it
    gap = client.get(f"/api/learners/{lid}/skills/S16", headers=h).json()
    ref = gap["lessons"][0]["ref"] if gap["lessons"] else "practice"
    r = client.post(f"/api/learners/{lid}/progress", headers=h,
                    json={"kind": "lesson", "ref": ref, "skill_id": "S16", "minutes": 20}).json()
    assert r["ok"] and r["streak"]["days"] >= 1 and r["streak"]["week_minutes"] >= 20
    assert r["next"]["kind"] in ("reprove", "checkpoint") and "S16" in (r["next"].get("skills") or [r["next"]["skill_id"]])
    assert client.get(f"/api/learners/{lid}/skills/S23", headers=h).json()["lessons"][0]["done"] in (True, False)


def test_recruiter_ask_pins_plan_and_home():
    hr, _ = _login("rao")
    h, u = _login("asha")
    lid = u["learner_id"]
    with db.conn() as c:
        c.execute("INSERT INTO evidence(learner_id,skill_id,source,level,detail_json,created_at) VALUES(?,?,?,?,?,?)",
                  (lid, "S24", "task", 1, "{}", "2026-01-01T00:00:00.000Z"))
    from app import feedback
    _, ru = _login("rao")
    feedback.give(lid, {"id": ru["id"], "org": ru["org"]}, "not_now", ["S16"], "write clearer tickets")   # what a reject with feedback writes
    home = client.get(f"/api/learners/{lid}/home", headers=h).json()
    assert home["next"]["kind"] == "lesson" and home["next"]["skill_id"] == "S16" and home["next"]["org"]
    week1 = client.get(f"/api/learners/{lid}/roadmap", headers=h).json()["weeks"][0]
    assert week1["items"][0]["skill_id"] == "S16" and week1["items"][0]["requested_by"]


def test_reprove_short_and_delta():
    h, u = _login("imran")
    lid = u["learner_id"]
    s = client.post("/api/assess/start", json={"learner_id": lid, "role_id": "J01", "lang": "en", "skills": ["S01"]}, headers=h).json()
    n = 0
    item = s["item"]
    while item:
        r = client.post(f"/api/assess/{s['session_id']}/answer", json={"item_id": item["item_id"], "answer": "x", "ms": 5000}, headers=h).json()
        item, n = r["item"], n + 1
    assert n <= 3
    out = client.post(f"/api/assess/{s['session_id']}/finish", headers=h).json()
    d = out["delta"]
    assert {"changed", "ready_pct", "next"} <= set(d) and d["next"]["kind"]
    # all wrong in a re-prove drops at most one level
    for c in d["changed"]:
        assert c["to"] >= c["from"] - 1
    # skill with nothing to serve gets one rubric task (S24 now has MCQs, but no job simulations)
    t = client.post("/api/assess/start", json={"learner_id": lid, "role_id": "J06", "lang": "en", "skills": ["S24"],
                                               "sim": True}, headers=h).json()
    assert t["item"] is None
    assert client.get(f"/api/assess/{t['session_id']}/tasks", headers=h).json()[0]["task_id"] == "P5"


def test_pipeline_and_saved_search():
    hr, _ = _login("menon")
    _, u = _login("imran")
    # the per-recruiter pipeline (any recruiter, any learner id) is retired: stages live on applications now
    assert client.post("/api/recruiter/pipeline", headers=hr, json={"learner_id": u["learner_id"], "stage": "interview",
                                                                    "reasons": ["S05"]}).status_code == 410
    assert client.get("/api/recruiter/pipeline", headers=hr).status_code == 410
    client.post("/api/recruiter/searches", headers=hr, json={"need_text": "Data analyst with SQL"})
    client.post("/api/recruiter/searches", headers=hr, json={"need_text": "Data analyst with SQL"})
    assert len(client.get("/api/recruiter/searches", headers=hr).json()) == 1
    assert client.get("/api/recruiter/pipeline").status_code == 401


def test_interview_proctoring_graded_and_shown():
    from app import interview
    hi, u = _login("imran")
    lid = u["learner_id"]
    iv = client.post("/api/interview/start", json={"learner_id": lid, "lang": "en", "length": "short"}, headers=hi).json()
    integ = {"tab_hidden": 2, "hidden_s": 25, "paste_blocked": 1, "multi_face": 1, "look_away_s": 40, "junk": "x"}
    r = client.post(f"/api/interview/{iv['interview_id']}/answer", json={"text": "I would restart the router and check DNS", "integrity": integ}, headers=hi)
    assert r.status_code == 200
    t = client.post(f"/api/interview/{iv['interview_id']}/finish", headers=hi).json()
    g = t["integrity"]
    assert "junk" not in g and g["tab_hidden"] == 2 and g["risk"] in ("review", "high")
    rh, _ = _login("rao")
    from app.hire import core
    c = client.get(f"/api/recruiter/candidate/{core.alias('org_rao', lid)}", headers=rh).json()   # aliases only (5.2)
    assert c["proctor"]["risk"] == g["risk"]
    assert interview.proctor_grade({}) is None


def test_resume_claims_project_check_and_defense(monkeypatch):
    from app import claims
    fake = {
        "/repos/ravi-k/shop-billing": {"fork": False, "homepage": None, "default_branch": "main", "stargazers_count": 2, "created_at": "2026-08-01T00:00:00Z"},
        "/repos/ravi-k/shop-billing/contributors?per_page=100": [{"login": "ravi-k", "contributions": 41}],
        "/repos/ravi-k/shop-billing/commits?author=ravi-k&per_page=100": [{"commit": {"author": {"date": f"2026-08-{d:02d}T10:00:00Z"}}} for d in range(1, 15)],
        "/repos/ravi-k/shop-billing/languages": {"Python": 9000, "HTML": 1000},
        "/repos/ravi-k/shop-billing/readme": {"content": __import__("base64").b64encode(("Shop billing app for small stores. " * 20).encode()).decode()},
        "/repos/ravi-k/shop-billing/git/trees/main?recursive=1": {"tree": [{"type": "blob", "path": "billing.py", "size": 900}]},
    }
    monkeypatch.setattr(claims, "_gh", lambda path: fake.get(path))
    monkeypatch.setattr(claims, "_files", lambda o, r, b: [{"path": "billing.py", "code": "def total_with_gst(items):\n    return sum(items) * 1.18\n"}])
    monkeypatch.setattr(claims.config, "llm_ready", lambda: False)
    h, u = _login("imran")
    lid = u["learner_id"]
    cv = "Imran, Dharwad. github.com/ravi-k\nSkills: Python, SQL, Git\nBuilt a shop billing app: github.com/ravi-k/shop-billing"
    r = client.post(f"/api/learners/{lid}/resume", json={"text": cv}, headers=h).json()
    assert {"Python", "SQL"} <= {c["skill"] for c in r["claims"]}
    p = r["projects"][0]
    assert p["report"]["score"] >= 70 and p["report"]["band"] == "verified"
    q = client.post(f"/api/projects/{p['id']}/defense/start", headers=h).json()["questions"]
    assert "total_with_gst" in q[0]["q"]
    ans = ["total_with_gst adds the item prices and multiplies by 1.18 because GST is 18 percent, otherwise the bill would be short."] * len(q)
    d = client.post(f"/api/projects/{p['id']}/defense/answer", json={"answers": ans}, headers=h).json()
    assert d["status"] == "defended"
    rh, _ = _login("rao")
    from app.hire import core
    c = client.get(f"/api/recruiter/candidate/{core.alias('org_rao', lid)}", headers=rh).json()   # aliases only (5.2)
    assert c["projects"][0]["band"] == "verified" and "ravi-k" not in str(c["projects"])
    other, _ = _login("asha")
    assert client.post(f"/api/projects/{p['id']}/defense/start", headers=other).status_code == 403


def test_road_path_tab():
    h, u = _login("asha")
    lid = u["learner_id"]
    r = client.get(f"/api/learners/{lid}/road", headers=h)
    assert r.status_code == 200
    d = r.json()
    s = d["summary"]
    assert s["total"] == len([x for x in d["skills"] if x["required"]]) and s["ready"] + s["to_go"] == s["total"]
    assert all(x["status"] in ("ready", "almost", "gap", "untested") for x in d["skills"])
    if d["weeks"]:
        assert d["next"] and d["next"]["resource"]["title"] and d["next"]["reason"]
        assert sum(w["state"] == "now" for w in d["weeks"]) <= 1
        # every skill still to learn gets exactly one checkpoint, in the week its last lesson sits
        cps = [c["skill_id"] for w in d["weeks"] for c in w["checkpoints"]]
        assert len(cps) == len(set(cps))
    assert client.get(f"/api/learners/{lid}/road").status_code == 401
    home = client.get(f"/api/learners/{lid}/home", headers=h).json()
    assert home["plan"]["weeks"] == len(d["weeks"])


def test_plain_why():
    from app import journey
    assert journey.plain_why("2 of 5 items correct, ability +0.21 (+/- 0.73), simulated history") == "2 of 5 questions right in earlier practice"
    assert journey.plain_why("Task P5: rubric 3/4. Clear steps.").startswith("Work task scored 3 of 4")
