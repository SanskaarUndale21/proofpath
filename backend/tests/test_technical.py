"""Technical round: task registry, deterministic grading, hidden tests stay on the server, follow-ups, evidence (capped),
recruiter invite -> learner next action -> result on the applicant page, snapshots hidden while blind."""
import random

from fastapi.testclient import TestClient

from app import auth, db, main, seed, technical

client = TestClient(main.app)
_TOK = {}
JS_OK = {
    "C1": "function twoSum(nums, target) { const seen = new Map(); for (let i = 0; i < nums.length; i++) { if (seen.has(target - nums[i])) return [seen.get(target - nums[i]), i]; seen.set(nums[i], i) } return [] }",
}
PY_NESTED = "def two_sum(nums, target):\n    for i in range(len(nums)):\n        for j in range(i + 1, len(nums)):\n            if nums[i] + nums[j] == target:\n                return [i, j]\n"


def setup_module():
    db.init_db()
    seed.run()


def _tok(h):
    if h not in _TOK:
        r = client.post("/api/auth/login", json={"handle": h, "pin": "1234"}).json()
        _TOK[h] = {"Authorization": "Bearer " + r["token"]}
    return _TOK[h]


def _account(lid):
    h = "t_" + lid.lower()
    with db.conn() as c:
        if not c.execute("SELECT 1 FROM users WHERE handle=?", (h,)).fetchone():
            auth.create_user("learner", h, "1234", lid)
    return _tok(h)


def _ref_outputs(tid, args_list):
    t = technical.TASKS[tid]
    return [{"value": t["ref"](*a), "ms": 1} for a in args_list]


def test_registry_and_hidden_refs():
    assert {t["kind"] for t in technical.TASKS.values()} == {"code", "logic", "circuit"}
    assert len([t for t in technical.TASKS.values() if t["kind"] == "code"]) >= 8
    for tid, t in technical.TASKS.items():
        st = {"seed": 11}
        pub = technical.serve(tid, st, "hi")
        assert pub["statement"] and pub["title"]
        assert "expected" not in str(pub.get("hidden", ""))
        if t["kind"] == "code":
            hid = technical.code_hidden(t, random.Random(3))
            assert len(hid) >= 4
            st["hidden"] = hid
            g = technical.grade(tid, st, {"code": "x", "code_lang": "py", "outputs": _ref_outputs(tid, [h["args"] for h in hid]),
                                          "sample_outputs": [{"value": s["expected"]} for s in pub["samples"]]})
            assert g["correctness"]["score"] == 4, tid
            assert technical.followups(tid, {**st, "grade": g}, "kn")


def test_nested_loops_and_approach():
    assert technical.nested_loops(PY_NESTED, "py")
    assert not technical.nested_loops("def f(a):\n    for x in a:\n        pass\n    for y in a:\n        pass\n", "py")
    assert not technical.nested_loops(JS_OK["C1"], "js")
    assert technical.nested_loops("for (let i=0;i<n;i++) { for (let j=0;j<n;j++) { x++ } }", "js")
    t = technical.TASKS["C1"]
    good = technical._approach_rules(t, JS_OK["C1"], "js")[0]
    bad = technical._approach_rules(t, PY_NESTED, "py")[0]
    assert good > bad


def test_logic_and_circuit_grading():
    st = {"seed": 5}
    params, ans, steps, unit = technical.TASKS["L3"]["make"](random.Random(5))
    work = " then ".join(f"{v:.2f}" for _, v in steps)
    g = technical.grade("L3", st, {"answer": f"{ans}", "steps": work})
    assert g["correctness"]["score"] == 4 and g["approach"]["score"] == 4
    assert technical.grade("L3", st, {"answer": "1", "steps": ""})["correctness"]["score"] == 0
    p = technical.TASKS["E1"]["params"](random.Random(5))
    ideal = (p["V"] - p["vf"]) / (p["target_mA"] / 1000)
    best = min(technical.TASKS["E1"]["options"]["R"], key=lambda r: abs(r - ideal))
    g = technical.grade("E1", st, {"values": {"R": best}, "steps": f"R = ({p['V']} - {p['vf']}) / {p['target_mA'] / 1000} = {ideal:.0f}", "measures": 1})
    assert g["correctness"]["score"] >= 3 and g["approach"]["score"] == 4
    assert technical.grade("E1", st, {"values": {"R": 100}})["correctness"]["score"] in (0, 1, 2, 3, 4)
    p3 = technical.TASKS["E3"]["params"](random.Random(5))
    right = min(f for f in technical.FUSES if f > p3["P"] / p3["V"])
    assert technical.grade("E3", st, {"values": {"A": right}})["correctness"]["score"] == 4


def test_practice_round_end_to_end():
    h = _tok("asha")
    r = client.post("/api/hire/tech/start", json={"task_id": "C1", "lang": "en", "code_lang": "js"}, headers=h)
    assert r.status_code == 200, r.text
    s = r.json()
    rid = s["round_id"]
    assert s["task"]["kind"] == "code" and s["task"]["samples"] and "hidden" not in s["task"] and s["say"]
    assert client.post(f"/api/hire/tech/{rid}/event", json={"type": "run", "code": JS_OK["C1"], "code_lang": "js", "passed": 2, "total": 2}, headers=h).json()["ok"]
    assert client.post(f"/api/hire/tech/{rid}/nudge", json={"idle_s": 100}, headers=h).json()["say"]
    hid = client.post(f"/api/hire/tech/{rid}/hidden", headers=h).json()["tests"]
    assert hid and all("expected" not in x for x in hid)
    outs = _ref_outputs("C1", [x["args"] for x in hid])
    sub = client.post(f"/api/hire/tech/{rid}/submit", json={"code": JS_OK["C1"], "code_lang": "js", "outputs": outs,
                                                           "sample_outputs": [{"value": x["expected"]} for x in s["task"]["samples"]],
                                                           "integrity": {"tab_hidden": 1, "screen_not_monitor": 1}}, headers=h).json()
    assert sub["grade"]["correctness"]["score"] == 4 and sub["question"]["text"] and sub["n_questions"] >= 2
    res = None
    for i in range(sub["n_questions"]):
        a = client.post(f"/api/hire/tech/{rid}/answer", json={"text": "It is O(n) time because I keep a Map of seen numbers, so each lookup is constant; "
                                                                    "for an empty list it returns an empty array.", "mode": "text"}, headers=h).json()
        res = a.get("result") or res
    assert a["done"] and res["rubric"]["overall"] > 50 and res["rubric"]["level"] <= 3
    assert res["integrity"]["risk"] in ("clear", "review", "high") and res["integrity"]["screen_not_monitor"] == 1
    with db.conn() as c:
        ev = c.execute("SELECT level FROM evidence WHERE source='technical' AND detail_json LIKE ?", (f"%{rid}%",)).fetchall()
    assert ev and all(e["level"] <= 3 for e in ev)
    assert client.post(f"/api/hire/tech/{rid}/submit", json={}, headers=h).status_code == 409


def test_invite_next_action_and_recruiter_view():
    rao = _tok("rao")
    with db.conn() as c:
        row = c.execute("SELECT a.id, a.learner_id FROM applications a JOIN jobs j ON j.id=a.job_id WHERE j.org='Rao Softworks (demo)' "
                        "AND a.stage IN ('review','interview','applied') AND a.learner_id NOT IN ('L031','F001','F002') ORDER BY a.id").fetchone()
    aid, lid = row["id"], row["learner_id"]
    inv = client.post(f"/api/hire/apps/{aid}/tech/invite", json={"kind": "logic"}, headers=rao)
    assert inv.status_code == 200, inv.text
    rid = inv.json()["round_id"]
    assert client.post(f"/api/hire/apps/{aid}/tech/invite", json={}, headers=rao).json()["already"]
    lh = _account(lid)
    apps = client.get("/api/hire/my/applications", headers=lh).json()["items"]
    mine = next(a for a in apps if a["id"] == aid)
    assert mine["next_action"]["type"] == "start_technical"
    s = client.post("/api/hire/tech/start", json={"round_id": rid, "lang": "hi"}, headers=lh).json()
    assert s["task"]["kind"] == "logic" and s["job"]
    img = "data:image/jpeg;base64," + "A" * 200
    assert client.post(f"/api/hire/tech/{rid}/snap", json={"screen": img, "cam": img, "counts": {"tab_hidden": 1}}, headers=lh).json()["ok"]
    assert client.post(f"/api/hire/tech/{rid}/snap", json={"screen": "javascript:alert(1)"}, headers=lh).status_code == 400
    client.post(f"/api/hire/tech/{rid}/submit", json={"answer": "12", "steps": "no idea"}, headers=lh)
    fin = client.post(f"/api/hire/tech/{rid}/finish", json={}, headers=lh).json()
    assert fin["status"] == "done"
    v = client.get(f"/api/hire/apps/{aid}/tech", headers=rao).json()
    rd = v["rounds"][0]
    assert rd["status"] == "done" and rd["rubric"] and rd["snaps"]
    snaps = client.get(f"/api/hire/apps/{aid}/tech/{rid}/snaps", headers=rao).json()
    assert snaps["items"][0]["screen"] and (snaps["items"][0]["cam"] is None) == snaps["blind"]
    # other people cannot read it
    assert client.get(f"/api/hire/tech/{rid}", headers=_tok("asha")).status_code == 403


def test_followup_relevance_gate():
    q = {"focus": "complexity", "text": "What is the time and space complexity of your solution, and which part of the code decides it?", "keys": ["o(", "time"]}
    code = JS_OK["C1"]
    off = technical.score_followup(q, "I like working in teams and I am a quick learner who loves technology and new challenges every day.", "en", code)
    assert off["score"] <= 1 and off["reason"].startswith("Off-topic") and not off["relevance"]["on_question"]
    generic = technical.score_followup(q, "It is good code and it works well, I tested it many times before.", "en", code)
    assert generic["score"] <= 1
    good = technical.score_followup(q, "My loop makes one pass and the seen Map gives constant lookups, so it is O(n) time and O(n) space "
                                       "because every number is stored once.", "en", code)
    assert good["score"] >= 3 and good["relevance"] == {"on_question": True, "on_own_work": True, "checked": True}
    # an answer in Hindi is not judged by English keywords
    hi = technical.score_followup(q, "मैंने seen मैप इस्तेमाल किया क्योंकि हर संख्या एक बार ही देखी जाती है", "hi", code)
    assert hi["relevance"]["checked"] is False


def test_intro_is_task_kind_specific():
    h = _tok("asha")
    for kind, word in (("code", "sample tests"), ("logic", "reasoning"), ("circuit", "bench")):
        s = client.post("/api/hire/tech/start", json={"kind": kind, "lang": "en"}, headers=h).json()
        assert word in s["say"], (kind, s["say"])
        client.post(f"/api/hire/tech/{s['round_id']}/finish", json={}, headers=h)


def test_server_verifies_js_and_flags_mismatch():
    from app import sandbox
    h = _tok("asha")
    s = client.post("/api/hire/tech/start", json={"task_id": "C1", "lang": "en", "code_lang": "js"}, headers=h).json()
    rid = s["round_id"]
    hid = client.post(f"/api/hire/tech/{rid}/hidden", headers=h).json()["tests"]
    wrong = "function twoSum(nums, target) { return [0, 1] }"
    # the browser claims every test passed for code that is wrong
    sub = client.post(f"/api/hire/tech/{rid}/submit", json={"code": wrong, "code_lang": "js", "outputs": _ref_outputs("C1", [x["args"] for x in hid]),
                                                           "sample_outputs": [{"value": x["expected"]} for x in s["task"]["samples"]]}, headers=h).json()
    g = sub["grade"]
    if sandbox.available("js"):
        assert g["verified"] == "server" and g["client_mismatch"] and g["passed"] < g["client_passed"]
    else:
        assert g["verified"] == "client"
    client.post(f"/api/hire/tech/{rid}/finish", json={}, headers=h)


def test_sandbox_blocks_host_access():
    from app import sandbox
    if not sandbox.available("js"):
        return
    r = sandbox.verify("js", "function f(){ return typeof require + typeof process }", "f", [[]])
    assert r[0]["value"] == "undefinedundefined"
    assert "error" in sandbox.verify("js", "function f(){ return this.constructor.constructor('return process')() }", "f", [[]])[0]
    assert sandbox.verify("js", "function f(){ while(true){} }", "f", [[]])[0]["error"] == "Time limit exceeded"


def test_cancel_invite_and_reinvite():
    rao = _tok("rao")
    with db.conn() as c:
        row = c.execute("SELECT a.id FROM applications a JOIN jobs j ON j.id=a.job_id WHERE j.org='Rao Softworks (demo)' "
                        "AND a.stage IN ('review','interview','applied') AND a.learner_id NOT IN ('L031','F001','F002') ORDER BY a.id DESC").fetchone()
    aid = row["id"]
    first = client.post(f"/api/hire/apps/{aid}/tech/invite", json={"kind": "code"}, headers=rao).json()
    if first.get("already"):
        client.post(f"/api/hire/apps/{aid}/tech/{first['round_id']}/cancel", headers=rao)
        first = client.post(f"/api/hire/apps/{aid}/tech/invite", json={"kind": "code"}, headers=rao).json()
    assert not client.get(f"/api/hire/apps/{aid}/tech", headers=rao).json()["can_invite"]
    c1 = client.post(f"/api/hire/apps/{aid}/tech/{first['round_id']}/cancel", headers=rao)
    assert c1.status_code == 200 and c1.json()["status"] == "cancelled"
    assert client.post(f"/api/hire/apps/{aid}/tech/{first['round_id']}/cancel", headers=rao).status_code == 409
    v = client.get(f"/api/hire/apps/{aid}/tech", headers=rao).json()
    assert v["can_invite"] and v["rounds"][0]["status"] == "cancelled"
    again = client.post(f"/api/hire/apps/{aid}/tech/invite", json={"kind": "logic"}, headers=rao).json()
    assert not again.get("already") and again["round_id"] != first["round_id"]
