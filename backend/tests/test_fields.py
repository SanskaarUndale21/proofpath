"""Extra career fields: content, items, tasks, end to end assessment, recruiter search."""
import math
import random

from fastapi.testclient import TestClient

from app import assess, data, db, fielditems, interview, items, main, recruiter, scorer, seed

client = TestClient(main.app)
NEW_FIELDS = ["ece", "electrical", "chemical", "math", "ai", "finance", "law"]


def setup_module():
    db.init_db()
    seed.run()


def _new_skills():
    return [s for s in data.skills() if int(s[1:]) >= 33]


def test_every_new_skill_has_six_items_and_resources():
    bank = items.all_items()
    for sid in _new_skills() + ["S15"]:
        mine = [it for it in bank.values() if it["skill_id"] == sid]
        assert len(mine) >= 6, sid
        bs = [it["b"] for it in mine]
        assert min(bs) < 0 < max(bs), sid  # spans easy to hard so adaptivity works
        assert any(r["skill_id"] == sid for r in data.resources()), sid
    for r in data.resources():
        assert r["url"] == "" or r["url"].startswith("https://")


def test_generators_produce_checkable_answers():
    for iid, it in fielditems.bank().items():
        for seed_ in range(15):
            rng = random.Random(f"{iid}-{seed_}")
            public, secret = items.present(it, "hi", rng)
            assert public["item_id"] == iid and public["head"]
            tol = fielditems.tolerance(iid)
            assert items.check(secret, secret, tol), (iid, secret)
            if it["type"] == "mcq":
                assert secret in public["options"] and len(set(public["options"])) == len(public["options"]) == 4
                assert not items.check(next(o for o in public["options"] if o != secret), secret, tol)
            else:
                assert public["kind"] == "predict_output" and public["code"]
                if tol != "bin":
                    v = items.parse_number(secret)
                    assert v is not None and math.isfinite(v), (iid, secret)
                    # a clearly wrong answer is rejected
                    assert not items.check(str(v * 1.5 + 7), secret, tol), (iid, secret)
                assert fielditems.explain(iid)


def test_numeric_check_tolerance_and_formats():
    assert items.check("6,836", "6835.29", [2, 0])
    assert items.check("Rs 6835", "6835.29", [2, 0])
    assert items.check("5/36", "0.1389", [0.006, 0.01])
    assert items.check("0.14", "0.1389", [0.006, 0.01])
    assert not items.check("0.2", "0.1389", [0.006, 0.01])
    assert items.check("101101", "00101101", "bin") and not items.check("1011", "00101101", "bin")


def test_each_field_has_roles_and_tasks():
    roles = data.roles()
    for f in data.fields():
        assert f["role_ids"] and all(r in roles for r in f["role_ids"])
    for fid in NEW_FIELDS:
        tasks = [t for t, v in items.TASKS.items() if v.get("field") == fid]
        assert tasks, fid
        for t in tasks:
            assert t in scorer.TASK_RULES and t in interview.TWIST and t in interview.EASY
            for lang in ("en", "hi", "kn"):
                assert items.TASKS[t][lang] and interview.TWIST[t][lang] and interview.EASY[t][lang]
    for f in data.fields():
        for r in f["role_ids"]:
            assert items.tasks_for_role(r), r
    out = client.get("/api/fields").json()
    assert [f["id"] for f in out][:1] == ["software"] and len(out) == 10  # + cyber, health (P3 tracks)
    assert all(f["roles"] and f["icon"] for f in out)
    m = client.get("/api/meta").json()
    assert {"J17", "J09"} <= {r["role_id"] for r in m["roles"]} and len(m["fields"]) == 10


def test_offline_scorer_reads_hindi_and_kannada_for_new_tasks():
    hi = "पहले मैं बताऊँगा कि EMI हर महीने की किस्त है, इसमें ब्याज और मूलधन दोनों होते हैं। कुल लगभग 2.46 लाख देना होगा, लेकिन प्रोसेसिंग फ़ीस भी जाँचें।"
    kn = "EMI ಅಂದರೆ ಪ್ರತಿ ತಿಂಗಳ ಕಂತು, ಅದರಲ್ಲಿ ಬಡ್ಡಿ ಮತ್ತು ಅಸಲು ಇರುತ್ತದೆ. ಏಕೆಂದರೆ ಸಾಲ ಕಡಿಮೆ ಆಗುತ್ತದೆ. ಒಟ್ಟು ಸುಮಾರು 2.46 ಲಕ್ಷ, ಆದರೆ ಶುಲ್ಕ ಹೋಲಿಸಿ."
    assert scorer.offline_score("P18", hi, "hi")["score"] >= 2
    assert scorer.offline_score("P18", kn, "kn")["score"] >= 2
    assert scorer.offline_score("P16", "I do not know.", "en")["score"] == 0


def _full_assessment(role, text):
    lid = client.post("/api/learners", json={"display_name": "Test", "lang": "hi", "target_role": role}).json()["learner_id"]
    r = client.post("/api/assess/start", json={"learner_id": lid, "role_id": role, "lang": "hi"}).json()
    sid, item, n = r["session_id"], r["item"], 0
    assert item
    while item:
        _, state = assess.session(sid)
        r = client.post(f"/api/assess/{sid}/answer", json={"item_id": item["item_id"], "answer": state["current"]["answer"],
                                                            "ms": 20000}).json()
        assert r["correct"], item
        item, n = r["item"], n + 1
    assert n >= 5
    tasks = client.get(f"/api/assess/{sid}/tasks").json()
    assert tasks
    s = client.post(f"/api/assess/{sid}/task", json={"task_id": tasks[0]["task_id"], "lang": "en", "text": text}).json()
    assert 0 <= s["score"] <= 4
    prof = client.post(f"/api/assess/{sid}/finish").json()
    need = {x["skill_id"] for x in data.roles()[role]["required_skills"]}
    assert any(x["skill_id"] in need and x["level"] >= 2 for x in prof["skills"])
    assert client.get(f"/api/learners/{lid}/gap").json()["rows"]
    assert "weeks" in client.get(f"/api/learners/{lid}/roadmap").json()  # may be empty: all answers were right
    g = client.get(f"/api/learners/{lid}/graph").json()
    assert need <= {x["id"] for x in g["nodes"]}
    return lid


def test_finance_assessment_end_to_end():
    _full_assessment("J17", "I would tick each cash book entry against the bank statement to reconcile, because a cheque "
                            "deposited on the 31st may not be credited yet. But I would still check bank charges.")


def test_ece_assessment_end_to_end():
    _full_assessment("J09", "First I measure the supply with a multimeter, then check the LED polarity, because a reversed "
                            "LED stays off. Otherwise I check the resistor: I = (5 - 2) / 330, about 9 mA.")


def test_interview_for_new_field_role():
    lid = client.post("/api/learners", json={"display_name": "Iv", "lang": "kn", "target_role": "J20"}).json()["learner_id"]
    r = interview.start(lid, "J20", "kn", "Iv")
    assert r["question"]["task_id"] in items.TASKS and items.TASKS[r["question"]["task_id"]]["field"] == "law"


def test_recruiter_search_across_fields():
    p = recruiter.parse_need("junior accountant who knows GST, Hindi")
    ids = {s["skill_id"] for s in p["skills"]}
    assert {"S57", "S60"} <= ids and p["languages"] == ["Hindi"]
    assert "S35" in {s["skill_id"] for s in recruiter.parse_need("embedded trainee, microcontrollers")["skills"]}
    res = recruiter.search("junior accountant who knows GST, Hindi", limit=10)["results"]
    assert res and all("Hindi" in x["languages"] for x in res)
    assert client.post("/api/auth/login", json={"handle": "priya", "pin": "1234"}).status_code == 200
