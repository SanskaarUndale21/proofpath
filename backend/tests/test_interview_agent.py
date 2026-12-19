"""Agentic interviewer: plan from job + resume + project, offline fallback, adaptive action choice."""
import json

from fastapi.testclient import TestClient

from app import claims, config, db, interview, llm, main, seed

client = TestClient(main.app)
LID = "F002"


def setup_module():
    db.init_db()
    seed.run()
    rep = {"exists": True, "kind": "GitHub repository", "score": 78, "band": "verified", "languages": {"C++": 9000, "Python": 800},
           "skills": ["S35"], "title": "arduino-temp-logger", "description": "Temperature logger with a DHT22 sensor and an SD card.",
           "context": "README: reads DHT22 on pin 2, logs CSV to SD card, plot.py draws charts.", "checks": []}
    with db.conn() as c:
        c.execute("INSERT INTO projects(learner_id,url,owner,repo,report_json,defense_json,status,created_at) VALUES(?,?,?,?,?,?,?,?)",
                  (LID, "https://github.com/x/arduino-temp-logger", "x", "arduino-temp-logger", db.dumps(rep),
                   db.dumps({"files": [{"path": "src/sd_writer.cpp", "code": ""}]}), "checked", db.now()))


def test_plan_uses_job_resume_and_project():
    ctx = interview._context(LID, "J09", None)
    topics = interview.build_plan(ctx, "standard")
    cats = [t["cat"] for t in topics]
    assert cats[0] == "warmup" and "job" in cats and "resume" in cats and "project" in cats
    proj = next(t for t in topics if t["cat"] == "project")
    assert "arduino-temp-logger" in proj["en"] and "C++" in proj["en"] and "sd_writer.cpp" in proj["facts"]
    res = next(t for t in topics if t["cat"] == "resume")
    assert "Arduino" in res["en"] or "Embedded" in res["en"] or "circuits" in res["en"].lower()
    job = next(t for t in topics if t["cat"] == "job")
    assert set(job["skills"]) & {s["skill_id"] for s in ctx["job"]["skills"]}
    for lg in ("hi", "kn"):
        assert all(t.get(lg) for t in topics if not t.get("bank"))
    # a different learner gets a different plan
    other = [t.get("en") or t["id"] for t in interview.build_plan(interview._context("F001", "J17", None), "standard")]
    assert other != [t.get("en") or t["id"] for t in topics]


def test_offline_fallback_full_interview(monkeypatch):
    monkeypatch.setattr(config, "llm_ready", lambda: False)
    r = interview.start(LID, "J09", "kn", "Karthik", "arjun", "standard")
    assert r["agent"] == "rules" and r["question"]["cat"] == "warmup" and r["persona"]["name"] == "Lucas Reed"
    assert [p["cat"] for p in r["plan"]][:2] == ["warmup", "job"]
    seen = set()
    while not r["done"]:
        r = interview.answer(r["interview_id"], "First I check the supply because noise comes from it, for example on my logger I "
                                                "tested 100 readings and fixed it with a capacitor, but it costs board space.")
        assert r["last"]["by"] == "rules" and r["last"]["why"]
        if r["question"]:
            seen.add(r["question"]["cat"])
    assert {"job", "resume", "project"} <= seen | {"warmup"}
    t = interview.transcript(r["interview_id"])
    assert all(x.get("cat") and x.get("why") for x in t["turns"])
    interview.finish(r["interview_id"])
    assert interview.transcript(r["interview_id"])["categories"]


def test_agent_action_is_used_and_bounded(monkeypatch):
    calls = []

    def fake(system, user, timeout=6.0, temperature=0.4):
        calls.append(json.loads(user) if user.startswith("{") else user)
        if "adaptive interviewer agent" in system:
            p = json.loads(user)
            return {"action": "example", "reason": "Answer was vague: no real example of the SD card fix.",
                    "ack": "Okay.", "question": f"You mentioned the logger. Give me one real example from {p['current_topic']['category']}."}
        return None   # plan wording falls back to templates

    monkeypatch.setattr(config, "llm_ready", lambda: True)
    monkeypatch.setattr(llm, "complete_json_timed", fake)
    monkeypatch.setattr(llm, "complete_json", lambda *a, **k: None)
    r2 = interview.start(LID, "J09", "en", "Karthik", "kavya", "long")
    a = interview.answer(r2["interview_id"], "I like electronics and I build small gadgets at home in the evening after classes.")
    assert a["last"]["by"] == "agent" and a["last"]["move"] == "probe:example" and "vague" in a["last"]["why"]
    assert a["question"]["kind"] == "probe" and "real example" in a["question"]["text"]
    payload = next(c for c in calls if isinstance(c, dict) and "transcript_recent" in c)
    assert payload["last_answer_rubric"]["score_0_to_4"] >= 0 and payload["transcript_recent"]
    # never more than 2 follow-ups on one topic
    for _ in range(3):
        a = interview.answer(r2["interview_id"], "I would do it the same way as before, nothing more to add here really, thank you.")
    _, st = interview._load(r2["interview_id"])
    from collections import Counter
    per = Counter(t["task_id"] for t in st["turns"])
    assert max(per.values()) <= 1 + interview.MAX_FOLLOWUPS


def test_offline_open_rubric():
    from app import scorer
    assert scorer.offline_open("I do not know")["score"] == 0
    s = scorer.offline_open("In my logger project I used a capacitor because the supply was noisy, then I tested 100 readings to check it.")
    assert s["score"] >= 3 and s["criteria"]["reasoning"] and s["criteria"]["tradeoff_or_check"]
