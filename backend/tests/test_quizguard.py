"""Photo-proof quiz: parametrised templates (deterministic per seed, different across learners, answer keys correct),
time budgets and timing flags measured from render time, timing flags in the integrity record, and flags never
changing a score."""
import copy
import statistics

from fastapi.testclient import TestClient

from app import assess, db, integrity, items, main, paramitems as P, seed

client = TestClient(main.app)


def setup_module():
    db.init_db()
    seed.run()


# ---------------------------------------------------------------- templates
def test_every_template_generates_in_every_language():
    for iid in P.templates():
        for lang in ("en", "hi", "kn"):
            for s in range(15):
                g = P.generate(iid, f"L{s}:s_{s}", lang)
                assert g["head"] and "{" not in g["head"], iid
                if g["kind"] == "mcq":
                    assert g["answer"] in g["options"]
                    assert len(set(g["options"])) == len(g["options"]) >= 3


def test_deterministic_per_seed_and_different_across_learners():
    for iid in ("I026", "M5302", "M3301", "M0203", "Q1301", "M6904"):
        a, b = P.generate(iid, "L031:s_abc"), P.generate(iid, "L031:s_abc")
        assert a == b, iid
        variants = {P.generate(iid, f"L{n:03d}:s_abc")["variant"] for n in range(30)}
        assert len(variants) >= 10, iid          # thirty learners, mostly different questions
        heads = {P.generate(iid, f"L031:s_{n}")["variant"] for n in range(20)}
        assert len(heads) >= 5, iid              # new attempt, new question


def test_converted_share_per_track():
    """At least two core skills of every track serve some MCQs from templates (or, for maths, numeric generators)."""
    from app import data, fielditems
    conv = {}
    for d in fielditems.NUM.values():
        conv.setdefault(d["skill_id"], []).append("num")
    for iid in P.converted():
        conv.setdefault(P.meta(iid)["skill_id"], []).append(iid)
    for f in data.fields():
        hit = [s for s in data.field_skill_ids(f) if s in conv]
        assert len(hit) >= 2, (f["id"], hit)


def test_answer_keys_are_correct():
    for n in range(40):
        seed = f"L{n}:s_key"
        g = P.generate("I026", seed)
        assert g["answer"] == str(g["params"]["u"])
        g = P.generate("I035", seed)
        assert float(g["answer"]) == statistics.median(g["params"]["xs"])
        g = P.generate("M3301", seed)
        p = g["params"]
        assert g["answer"] == f"{p['i1'] + p['i2'] - p['i3']} mA"
        g = P.generate("I027", seed)
        assert g["answer"] == str(sum(1 for v in g["params"]["vals"] if v > g["params"]["th"]))
        g = P.generate("M5302", seed)
        p = g["params"]
        assert abs(float(g["answer"].rstrip("%")) - 100 * p["c"] / p["F"]) < 0.06
        g = P.generate("M6003", seed)
        p = g["params"]
        assert g["answer"] == ("CGST and SGST" if p["s1"] == p["s2"] else "IGST")
        g = P.generate("M4607", seed)
        s, x = g["params"]["s"], g["params"]["x"]
        want = "too lean to ignite" if x < s[1] else "too rich to ignite" if x > s[2] else "within the flammable range"
        assert g["answer"] == want
        g = P.generate("M3401", seed)
        p = g["params"]
        assert int(g["answer"], 2) == p["A"] ^ p["B"]
        g = P.generate("Q1301", seed)
        v, th, i = g["params"]["s"]["vals"], g["params"]["s"]["th"], int(g["answer"])
        assert v[i] > th and all(x <= th for x in v[:i])
        g = P.generate("Q3301", seed)
        d, i = g["visual"]["drops"], int(g["answer"])
        assert d[i] in (0.0, float(g["visual"]["V"])) and sum(1 for x in d if x == d[i]) == 1
        g = P.generate("M6904", seed)
        lines = g["visual"]["lines"]
        ok = [l for l in lines if " OK " in l and g["answer"] in l]
        fails = [l for l in lines if "FAIL" in l and g["answer"] in l]
        assert ok and len(fails) >= 7
        g = P.generate("Q6901", seed)
        assert " OK " in g["visual"]["lines"][int(g["answer"])]


def test_fix_line_checker():
    pub, ans, extra = P.present({"id": "Q0701"}, "en", "L031:s_fix")
    fix = extra["fix"]
    good = f"{fix['line']}|{fix['accept'][0]}"
    assert P.check_fix(good, fix)
    assert P.check_fix(f"{fix['line']}|  {fix['accept'][0].replace(' ', '  ')}  ", fix)   # spaces do not matter
    assert not P.check_fix(f"{(fix['line'] + 1) % len(pub['lines'])}|{fix['accept'][0]}", fix)
    assert not P.check_fix(f"{fix['line']}|pass", fix)
    assert "answer" not in pub and "fix" not in pub      # the key never leaves the server


def test_safe_evaluator_refuses_code():
    import pytest
    for bad in ("__import__('os')", "(1).__class__", "open('x')", "[x for x in range(3)]", "lambda: 1"):
        with pytest.raises(Exception):
            P.ev(bad, dict(P.FUNCS))


# ---------------------------------------------------------------- timing
def test_timing_flags_logic():
    # the photo loop: 25 s with nothing on screen, then a correct answer to a hard item 3 s after coming back
    f = P.timing_flags(True, 0.6, 30000, 40, idle_ms=25000, resume_ms=3000)
    assert [x["type"] for x in f] == ["idle_then_fast"]
    assert P.timing_flags(True, 0.6, 30000, 40, away_ms=12000, resume_ms=2000)
    assert not P.timing_flags(False, 0.6, 30000, 40, idle_ms=25000, resume_ms=3000)     # wrong answers are not flagged
    assert not P.timing_flags(True, -0.8, 30000, 40, idle_ms=25000, resume_ms=3000)     # easy items are not flagged
    assert not P.timing_flags(True, 0.6, 30000, 40, idle_ms=25000, resume_ms=20000)     # thought it through after coming back
    assert not P.timing_flags(True, 0.6, 30000, 40, idle_ms=9000, resume_ms=1000)       # a short pause is normal
    # ms is measured from render: a 20 s network delay before the item appeared is not in ms, so nothing is flagged
    assert not P.timing_flags(True, 1.2, 9000, 40, idle_ms=0, resume_ms=None)
    assert P.timing_flags(True, 1.2, 1500, 40)[0]["type"] == "very_fast_hard"


def test_budget_grows_with_difficulty_and_access_settings():
    pub = {"kind": "mcq", "head": "word " * 30, "options": ["a", "b", "c", "d"]}
    easy, hard = P.budget_s(pub, -1.5), P.budget_s(pub, 1.5)
    assert hard > easy
    assert P.budget_s(pub, 0, extra_time=True) == round(P.budget_s(pub, 0) * 1.5, 1)
    assert P.budget_s(pub, 0, hearing=True) > P.budget_s(pub, 0)


def _template_session():
    """A full challenge session for asha (L031), forced onto a hard template item."""
    s = assess.start("L031", "J01", "en")
    sid = s["session_id"]
    _row, st = assess._load(sid)
    it = items.all_items()["M5302"]
    pub, ans, extra = items.present_ex(it, "en", None, st["seed"])
    st["current"] = {"item_id": "M5302", "skill_id": "S01" if "S01" in st["skills"] else next(iter(st["skills"])), "b": 1.2,
                     "answer": ans, "pub": assess._shape(pub)}
    assess._save(sid, st)
    return sid, ans


def test_flags_never_change_scores_and_reach_the_integrity_record():
    sid, ans = _template_session()
    _row, st0 = assess._load(sid)
    snap = copy.deepcopy(st0)
    flagged = assess.answer(sid, {"item_id": "M5302", "answer": ans, "ms": 32000, "idle_ms": 26000, "resume_ms": 2500})
    _row, st1 = assess._load(sid)
    assert flagged["correct"] and st1["timing"][0]["flags"] == ["idle_then_fast"]
    th_flagged = st1["skills"][st0["current"]["skill_id"]]["theta"]
    assess._save(sid, snap)                      # same moment, same answer, no idle gap
    clean = assess.answer(sid, {"item_id": "M5302", "answer": ans, "ms": 32000})
    _row, st2 = assess._load(sid)
    assert clean["correct"] == flagged["correct"]
    assert st2["skills"][st0["current"]["skill_id"]]["theta"] == th_flagged
    assert not st2.get("timing")
    # the flagged response is in the record as a low severity timing pattern, the grade says the score is unchanged
    with db.conn() as c:
        c.execute("INSERT INTO integrity_sessions(id,kind,session_id,learner_id,mode,started_at,created_at,last_at) VALUES(?,?,?,?,?,?,?,?)",
                  (f"challenge:{sid}", "challenge", sid, "L031", "light", db.now(), db.now(), db.now()))
    tl = integrity.timeline(integrity._session("challenge", sid))
    tp = [e for e in tl["events"] if e["type"] == "timing_pattern"]
    assert len(tp) == 1 and tp[0]["severity"] == "low" and tp[0]["details"]["pattern"] == "idle_then_fast"
    assert tl["skill_score_unchanged"] is True


def test_new_event_types_are_accepted_and_accessibility_never_counts():
    for typ in ("captions_used", "replay", "text_mode", "a11y_mode"):
        assert typ in integrity.TYPES and integrity.severity(typ) == "info"
    assert integrity.severity("phone_in_frame", 5) == "medium" and integrity.severity("phone_in_frame", 1) == "low"
    assert integrity.severity("camera_covered", 2) == "info"
    ev = [{"type": "captions_used", "severity": "info"}] * 10 + [{"type": "replay", "severity": "info"}] * 5
    assert integrity.grade(ev)["points"] == 0


def test_api_serves_template_items_without_keys():
    r = client.post("/api/auth/login", json={"handle": "asha", "pin": "1234"}).json()
    h = {"Authorization": "Bearer " + r["token"]}
    s = client.post("/api/assess/start", json={"learner_id": "L031", "role_id": "J01", "lang": "hi", "skills": ["S06"]}, headers=h).json()
    item = s["item"]
    assert item and "answer" not in item
    seen = set()
    sid = s["session_id"]
    for _ in range(4):
        if not item:
            break
        seen.add(item["item_id"])
        if item.get("param"):
            assert item["variant"] and item["head"]
        out = client.post(f"/api/assess/{sid}/answer", json={"item_id": item["item_id"], "answer": "x", "ms": 4000, "delivery": "video"}, headers=h).json()
        item = out.get("item")
    assert seen & set(P.converted()) or seen & set(P.bank())


# ---------------------------------------------------------------- personal items and explain-why probes
def test_personal_items_rule_fallback():
    from app import llm, personal
    assert not llm.available()                       # tests run with no model: the rule based fallback is used
    ctx = personal.context("L031")
    assert ctx["places"] or ctx["projects"]
    pub, ans, meta = personal.make("L031", "S23", "en", "L031:s_p")
    assert pub["personal"] and ans in pub["options"] and len(set(pub["options"])) == 4
    assert any(n in pub["head"] for n in ctx["places"] + ctx["projects"])   # the learner's own place or project
    assert meta["source"] == "rule" and "answer" not in pub
    assert personal.make("L031", "S23", "en", "L031:s_p")[0] == pub         # deterministic per seed
    pub2, ans2, _ = personal.make("L031", "S05", "en", "L031:s_p")
    assert ans2 in pub2["options"] and "lost" in ans2
    assert personal.make("L031", "S62", "en", "L031:s_p") is None           # no rule and no model: a normal bank item instead
    assert personal.make("NOBODY", "S05", "en", "x:y") is None              # nothing to build on


def test_probe_consistency_lowers_confidence_never_score():
    from app import probes
    import random
    sid, ans = _template_session()
    _row, st = assess._load(sid)
    cur = dict(st["current"])
    cur["pub"]["kind"] = "mcq"
    cur["pub"]["options"] = [ans, "19%", "57.1%", "40%"]
    st["answered"] = 3
    p = None
    for k in range(40):
        p = probes.maybe_offer(st, cur, True, random.Random(k))
        if p:
            break
    assert p and any(x in p["head"] for x in ("19%", "57.1%", "40%"))
    th = {s: v["theta"] for s, v in st["skills"].items()}
    probes.record(st, p["probe_id"], "no idea really")
    conf = probes.confidence(st)
    assert conf[cur["skill_id"]]["level"] in ("medium", "low") and conf[cur["skill_id"]]["reasons"]
    assert {s: v["theta"] for s, v in st["skills"].items()} == th            # the score is untouched
    assert not probes.maybe_offer(st, cur, False, random.Random(1))          # never after a wrong answer
    good = probes.consistency("recall counts caught frauds out of all real frauds, the other number divides by alarms which is precision",
                              {"why": "recall is caught frauds divided by real frauds", "answer": ans, "wrong": "57.1%", "head": "recall"})
    assert good[0] >= 0.6


def test_probe_route_owner_only():
    r = client.post("/api/auth/login", json={"handle": "asha", "pin": "1234"}).json()
    h = {"Authorization": "Bearer " + r["token"]}
    sid, _ans = _template_session()
    assert client.post(f"/api/assess/{sid}/probe", json={"probe_id": "nope", "text": "x"}, headers=h).status_code == 400
    c = client.get(f"/api/assess/{sid}/confidence", headers=h).json()
    assert c["score_unchanged"] is True and c["skills"]
    assert client.get(f"/api/assess/{sid}/confidence").status_code in (401, 403)
