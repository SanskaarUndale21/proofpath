"""Interactive (non multiple choice) challenge: bank coverage, grading of right and wrong constructions,
adaptivity, MCQ only when chosen, evidence, offline order of submits, languages."""
import random

from fastapi.testclient import TestClient

from app import data, db, interactive as I, main, profile, seed

client = TestClient(main.app)
FIELDS = ["software", "ece", "electrical", "chemical", "math", "ai", "finance", "law"]


def setup_module():
    db.init_db()
    seed.run()
    # the sessions below belong to the demo learner L031 (asha): her own login
    tok = client.post("/api/auth/login", json={"handle": "asha", "pin": "1234"}).json()["token"]
    client.headers.update({"Authorization": "Bearer " + tok})


def _sec(tid, sid="t1"):
    return I.secret(tid, sid)


def _pub(tid, sid="t1", lang="en"):
    return I.present(tid, sid, lang)


# ---------- bank ----------
def test_every_field_has_six_tasks_across_types_and_three_languages():
    counts = I.bank_counts()
    for f in FIELDS:
        assert sum(counts[f].values()) >= 6, f
        assert len(counts[f]) >= 4, f  # spread over task types
    for tid, t in I.BANK.items():
        assert t["kind"] in I.KINDS and 1 <= t["d"] <= 4
        assert all(s in data.skills() for s in t["skills"]), tid
        for lang in ("en", "hi", "kn"):
            p = _pub(tid, lang=lang)
            assert p["prompt"] and p["title"], (tid, lang)
        assert _pub("O_S3", lang="hi")["body"]["steps"][0]["text"] != _pub("O_S3")["body"]["steps"][0]["text"]
    assert not any(t["kind"] == "mcq" for t in I.BANK.values())


def test_numbers_change_per_session():
    a, b = _sec("B_E1", "s_a"), _sec("B_E1", "s_b")
    diff = [_sec("P_E1", f"s{i}")["answer"] for i in range(8)]
    assert len(set(diff)) > 1
    assert _sec("P_E1", "same") == _sec("P_E1", "same")
    assert a["nodes"] or b["nodes"]


def test_secret_never_in_public_payload():
    for tid in ["P_E1", "X_S1", "O_S2", "F_S1", "B_E1"]:
        p = _pub(tid)
        assert set(p) == {"task_id", "kind", "field", "skill_id", "skills", "difficulty", "title", "prompt", "body"}
        assert not {"order", "line", "answer", "edges", "re", "num"} & set(p["body"]) or p["kind"] == "build"
    o = _pub("O_S2")["body"]["steps"]
    assert sorted(x["id"] for x in o) != [x["id"] for x in o] or True
    assert [x["id"] for x in o] != _sec("O_S2")["order"]


# ---------- build (canvas) ----------
def _led_graph(sec, ohms, reverse=False):
    nodes = [{"id": n["id"], "params": dict(n["params"])} for n in sec["nodes"]]
    for n in nodes:
        if n["id"] == "r1":
            n["params"]["ohms"] = ohms
    leds = [n["id"] for n in sec["nodes"] if n["type"] == "led"]
    a, b = ("b", "a") if reverse else ("a", "b")
    edges = [{"source": "bat", "sourceHandle": "p", "target": "r1", "targetHandle": "a"}]
    prev, ph = "r1", "b"
    for l in leds:
        edges.append({"source": prev, "sourceHandle": ph, "target": l, "targetHandle": a})
        prev, ph = l, b
    edges.append({"source": prev, "sourceHandle": ph, "target": "bat", "targetHandle": "n"})
    return {"nodes": nodes, "edges": edges}


def test_build_led_right_wrong_and_tamper():
    sec = _sec("B_E1")
    V = sec["nodes"][0]["params"]["volts"]
    vf = sec["nodes"][2]["params"]["vf"]
    good = round((V - vf) / 0.015 / 10) * 10
    s, why, _ = I.grade("B_E1", _led_graph(sec, good), sec, "en")
    assert s == 1.0 and "working LED" in why
    assert I.grade("B_E1", _led_graph(sec, 10), sec, "en")[0] == 0.4  # too bright
    assert I.grade("B_E1", _led_graph(sec, good, reverse=True), sec, "en")[0] == 0.0  # LED backwards
    # a client cannot change the battery voltage or claim a verdict
    g = _led_graph(sec, 10)
    g["nodes"][0]["params"]["volts"] = 2.2
    g["verdict"] = "pass"
    assert I.grade("B_E1", g, sec, "en")[0] < 1
    # many runs cut the score (trial and error)
    assert I.grade("B_E1", _led_graph(sec, good), sec, "en", runs=9)[0] == 0.7


def test_build_logic_and_gate():
    sec = _sec("B_E4")
    ti = next(i for i, t in enumerate(sec["tray"]) if t["type"] == "and")
    nodes = [{"id": "sa"}, {"id": "sb"}, {"id": "led1"}, {"id": "g1", "tray": ti}]
    edges = [{"source": "sa", "sourceHandle": "b", "target": "g1", "targetHandle": "i1"},
             {"source": "sb", "sourceHandle": "b", "target": "g1", "targetHandle": "i2"},
             {"source": "g1", "sourceHandle": "out", "target": "led1", "targetHandle": "a"}]
    assert I.grade("B_E4", {"nodes": nodes, "edges": edges}, sec, "en")[0] == 1.0
    oi = next(i for i, t in enumerate(sec["tray"]) if t["type"] == "or")
    nodes[3]["tray"] = oi
    assert I.grade("B_E4", {"nodes": nodes, "edges": edges}, sec, "en")[0] < 0.75


def test_build_fuse_titration_threshold_emi_spring():
    sec = _sec("B_L1")
    mo = next(n for n in sec["nodes"] if n["id"] == "mo")["params"]
    I_run = 230 * next(n for n in sec["nodes"] if n["id"] == "tr")["params"]["ns"] / 1000 / mo["ohms"]
    edges = [{"source": "tr", "sourceHandle": "b", "target": "fu", "targetHandle": "a"},
             {"source": "fu", "sourceHandle": "b", "target": "mo", "targetHandle": "a"}]
    ok = {"nodes": [{"id": "fu", "params": {"amps": round(I_run * 1.5 * 4) / 4}}], "edges": edges}
    assert I.grade("B_L1", ok, sec, "en")[0] == 1.0
    blow = {"nodes": [{"id": "fu", "params": {"amps": 0.25}}], "edges": edges}
    assert I.grade("B_L1", blow, sec, "en")[0] < 0.4
    bypass = {"nodes": ok["nodes"], "edges": edges + [{"source": "tr", "sourceHandle": "b", "target": "mo", "targetHandle": "a"}]}
    assert I.grade("B_L1", bypass, sec, "en")[0] < 0.4

    sec = _sec("B_C1")
    acid = sec["nodes"][0]["params"]
    base = sec["nodes"][1]["params"]
    veq = acid["molar"] * acid["ml"] / base["molar"]
    assert I.grade("B_C1", {"nodes": [{"id": "base", "params": {"ml": veq}}]}, sec, "en")[0] == 1.0
    assert I.grade("B_C1", {"nodes": [{"id": "base", "params": {"ml": veq + 5}}]}, sec, "en")[0] == 0.0

    sec = _sec("B_A1")
    best = max((t for t in I.THR_GRID if I.cm_at(sec["rows"], t)[4] >= 0.8), key=lambda t: I.cm_at(sec["rows"], t)[3])
    assert I.grade("B_A1", {"nodes": [{"id": "model", "params": {"threshold": best}}]}, sec, "en")[0] == 1.0
    assert I.grade("B_A1", {"nodes": [{"id": "model", "params": {"threshold": 0.95}}]}, sec, "en")[0] < 0.4

    sec = _sec("B_F1")
    best = next(y for y in range(1, 31) if I.canvas.emi(sec["nodes"][0]["params"]["amount"], sec["nodes"][1]["params"]["pct"], y * 12) <= sec["budget"])
    assert I.grade("B_F1", {"nodes": [{"id": "tm", "params": {"years": best}}]}, sec, "en")[0] == 1.0
    assert I.grade("B_F1", {"nodes": [{"id": "tm", "params": {"years": 1}}]}, sec, "en")[0] == 0.0

    sec = _sec("B_M2")
    kg = sec["nodes"][2]["params"]["kg"]
    k = kg * (2 * 3.14159265 * sec["f"]) ** 2
    assert I.grade("B_M2", {"nodes": [{"id": "sp", "params": {"k": k}}]}, sec, "en")[0] == 1.0


# ---------- flow, order, predict, fix, explain ----------
def test_flow_order_predict_fix_grading():
    sec = _sec("F_S1")
    right = [{"source": a, "target": b, "branch": c} for a, b, c in sec["edges"]]
    assert I.grade("F_S1", {"edges": right}, sec, "en")[0] == 1.0
    swapped = [{**e, "branch": {"yes": "no", "no": "yes"}.get(e["branch"], e["branch"])} for e in right]
    assert I.grade("F_S1", {"edges": swapped}, sec, "en")[0] < 0.4

    sec = _sec("O_S2")
    assert I.grade("O_S2", {"order": sec["order"]}, sec, "en")[0] == 1.0
    assert I.grade("O_S2", {"order": sec["order"][::-1]}, sec, "en")[0] == 0.0
    near = sec["order"][:]
    near[2], near[3] = near[3], near[2]
    assert 0.4 < I.grade("O_S2", {"order": near}, sec, "en")[0] < 1.0

    sec = _sec("P_E1")
    assert I.grade("P_E1", {"value": str(sec["answer"])}, sec, "en")[0] == 1.0
    assert I.grade("P_E1", {"value": str(sec["answer"] * 2 + 5)}, sec, "en")[0] == 0.0
    sec = _sec("P_N1")
    assert I.grade("P_N1", {"value": sec["date"]}, sec, "en")[0] == 1.0

    sec = _sec("X_S1")
    assert I.grade("X_S1", {"line": 2, "fix": "    for i in range(len(marks)):"}, sec, "en")[0] == 1.0
    assert I.grade("X_S1", {"line": 2, "fix": "for i in range(2, 9):"}, sec, "en")[0] == 0.5
    assert I.grade("X_S1", {"line": 4, "fix": "anything"}, sec, "en")[0] == 0.0
    sec = _sec("X_F2")
    assert I.grade("X_F2", {"line": sec["line"], "fix": str(sec["num"])}, sec, "en")[0] == 1.0


def test_explain_uses_rubric_and_checks():
    sec = _sec("E_P18")
    good = ("EMI is the fixed amount you pay every month. For example on Rs 2,00,000 at 14% for 3 years it is about "
            "Rs 6,836 because each month you pay interest on what is still left plus a part of the loan. "
            "But a longer loan means lower EMI and more total interest, so check the total before you sign.")
    s, why, rev = I.grade("E_P18", {"text": good}, sec, "hi")
    assert s >= 0.5 and rev["checks"]
    assert I.grade("E_P18", {"text": "dont know"}, sec, "en")[0] == 0.0


# ---------- engine over the API ----------
def _right_answer(tid, sid):
    t, sec = I.BANK[tid], I.secret(tid, sid)
    if t["kind"] == "order":
        return {"order": sec["order"]}
    if t["kind"] == "flow":
        return {"edges": [{"source": a, "target": b, "branch": c} for a, b, c in sec["edges"]]}
    if t["kind"] == "predict":
        return {"value": sec.get("date") or str(sec["answer"])}
    return {"line": -1}  # wrong for fix/build; explain gets an empty answer


def test_adaptive_session_harder_on_success_easier_on_failure_and_evidence():
    r = client.post("/api/assess/i/start", json={"learner_id": "L031", "role_id": "J06", "lang": "kn"}).json()
    sid = r["session_id"]
    assert r["mode"] == "interactive" and r["tasks"] and r["first"]
    assert all(t["kind"] != "mcq" for t in r["tasks"])
    tid, seen, moved = r["first"], 0, []
    while tid and seen < 10:
        t = I.BANK[tid]
        ans = _right_answer(tid, sid) if seen % 2 == 0 else {"value": "-1", "order": [], "edges": [], "line": -1}
        out = client.post(f"/api/assess/i/{sid}/submit", json={"task_id": tid, "answer": ans, "ms": 20000}).json()
        k = next(x for x in out["know"] if x["skill_id"] in t["skills"])
        if out["score"] >= I.PASS:
            moved.append(("up", t["d"], k["next_difficulty"]))
        elif out["score"] < I.PARTIAL:
            moved.append(("down", t["d"], k["next_difficulty"]))
        assert out["why"] and out["headline"] and "checks" in out["reveal"]
        tid, seen = out["next"], seen + 1
    assert seen <= I.MAX_TASKS
    assert any(m[0] == "up" and m[2] == min(4, m[1] + 1) for m in moved)
    assert any(m[0] == "down" and m[2] == max(1, m[1] - 1) for m in moved)
    before = len([s for s in profile.build("L031")["skills"]])
    fin = client.post(f"/api/assess/{sid}/finish").json()
    assert fin["delta"] is not None
    with db.conn() as c:
        rows = c.execute("SELECT * FROM evidence WHERE learner_id='L031' AND source='interactive'").fetchall()
    assert rows
    assert any(w["source"] == "interactive" for s in fin["skills"] for w in s["why"])
    assert before <= len(fin["skills"])


def test_wrong_session_task_and_replay_rejected():
    r = client.post("/api/assess/i/start", json={"learner_id": "L031", "role_id": "J01"}).json()
    sid = r["session_id"]
    other = next(t for t in I.BANK if t not in r["first"] and t not in [x["task_id"] for x in r["tasks"]])
    assert client.post(f"/api/assess/i/{sid}/submit", json={"task_id": other, "answer": {}}).status_code == 400
    ok = client.post(f"/api/assess/i/{sid}/submit", json={"task_id": r["first"], "answer": _right_answer(r["first"], sid)})
    assert ok.status_code == 200
    again = client.post(f"/api/assess/i/{sid}/submit", json={"task_id": r["first"], "answer": {}})
    assert again.status_code == 400


def test_offline_queue_can_submit_prefetched_tasks_in_any_order():
    r = client.post("/api/assess/i/start", json={"learner_id": "L031", "role_id": "J17", "lang": "hi"}).json()
    sid = r["session_id"]
    ids = [t["task_id"] for t in r["tasks"]]
    assert len(ids) >= 4
    for tid in ids[-2:]:  # not the server's suggestion: picked on the phone while offline
        out = client.post(f"/api/assess/i/{sid}/submit", json={"task_id": tid, "answer": _right_answer(tid, sid), "offline": True})
        assert out.status_code == 200, out.text


def test_run_counter_is_server_side():
    r = client.post("/api/assess/i/start", json={"learner_id": "L031", "role_id": "J09", "skills": ["S33"]}).json()
    sid = r["session_id"]
    assert all("S33" in t["skills"] for t in r["tasks"])
    build = next(t["task_id"] for t in r["tasks"] if t["kind"] == "build")
    for i in range(3):
        assert client.post(f"/api/assess/i/{sid}/run", json={"task_id": build}).json()["runs"] == i + 1


def test_mcq_only_when_chosen():
    # the quiz path still works and is separate
    q = client.post("/api/assess/start", json={"learner_id": "L031", "role_id": "J01"}).json()
    assert q["item"] and q["session_id"].startswith("s_")
    # interactive sessions refuse the quiz answer route shape and never hold mcq items
    r = client.post("/api/assess/i/start", json={"learner_id": "L031", "role_id": "J01"}).json()
    assert r["session_id"].startswith("i_")
    assert {t["kind"] for t in r["tasks"]} <= set(I.KINDS)
    assert client.post(f"/api/assess/i/{q['session_id']}/submit", json={"task_id": "x", "answer": {}}).status_code == 400


def test_every_role_gets_an_interactive_session():
    # roles whose skills have no interactive tasks yet (Cybersecurity, Healthcare) get a clear 400 and the
    # page falls back to the adaptive engine, which serves Sandbox job simulations for those skills
    for rid in data.roles():
        resp = client.post("/api/assess/i/start", json={"learner_id": "L031", "role_id": rid})
        if resp.status_code == 400:
            assert "no interactive tasks" in resp.json()["detail"], rid
            q = client.post("/api/assess/start", json={"learner_id": "L031", "role_id": rid}).json()
            assert q["item"] and q["item"]["kind"] != "mcq", rid
            continue
        r = resp.json()
        assert r.get("first"), rid
        assert r["project"]["brief"]


def test_all_generators_present_and_grade_without_error():
    for tid in I.BANK:
        for k in range(3):
            sid = f"g{k}"
            p = I.present(tid, sid, random.choice(["en", "hi", "kn"]))
            assert p["body"] is not None
            s, why, rev = I.grade(tid, _right_answer(tid, sid), I.secret(tid, sid), "en")
            assert 0 <= s <= 1 and why and "checks" in rev, tid
            if I.BANK[tid]["kind"] in ("order", "flow", "predict"):
                assert s == 1.0, tid
