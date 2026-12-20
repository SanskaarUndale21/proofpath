"""Experiment lab: grounded assistant (LLM mocked), integrity switch, deterministic models, saved experiments."""
import json

from fastapi.testclient import TestClient

from app import canvas_lab, config, db, llm, main, seed

client = TestClient(main.app)
_TOK = {}


def setup_module():
    db.init_db()
    seed.run()


def _tok(h):
    if h not in _TOK:
        r = client.post("/api/auth/login", json={"handle": h, "pin": "1234"}).json()
        _TOK[h] = {"Authorization": "Bearer " + r["token"]}
    return _TOK[h]


def led_graph(ohms=None):
    nodes = [{"id": "bat", "type": "battery", "params": {"volts": 9}, "label": "My battery"},
             {"id": "led1", "type": "led", "params": {"vf": 2, "maxmA": 20, "color": "red"}}]
    edges = [{"source": "bat", "sourceHandle": "p", "target": "led1", "targetHandle": "a", "label": "+9 V"},
             {"source": "led1", "sourceHandle": "b", "target": "bat", "targetHandle": "n"}]
    if ohms:
        nodes.append({"id": "r1", "type": "resistor", "params": {"ohms": ohms}})
        edges = [{"source": "bat", "sourceHandle": "p", "target": "r1", "targetHandle": "a"},
                 {"source": "r1", "sourceHandle": "b", "target": "led1", "targetHandle": "a"},
                 {"source": "led1", "sourceHandle": "b", "target": "bat", "targetHandle": "n"}]
    return {"nodes": nodes, "edges": edges}


def q(kind, **p):
    return {"type": "item", "params": {"field": "quantum", "group": "quantum", "kind": kind, **p}}


def test_facts_flag_led_without_resistor():
    f = canvas_lab.facts(led_graph())
    assert "electronics" in f["simulated"]
    assert "led1" in f["issues"] and "above the safe" in f["issues"]["led1"]
    assert f["wires"][0]["label"] == "+9 V"
    ok = canvas_lab.facts(led_graph(470))
    assert "led1" not in ok["issues"]


def test_quantum_bell_pair_and_concepts_marked():
    g = {"nodes": [{"id": "a", **q("qubit", state=0)}, {"id": "h", **q("gate", gate="H")}, {"id": "b", **q("qubit", state=0)},
                   {"id": "cx", **q("gate", gate="CNOT")},
                   {"id": "dna", "type": "item", "params": {"field": "biology", "group": "biomol", "kind": "dna"}, "label": "DNA"}],
         "edges": [{"source": "a", "target": "h"}, {"source": "h", "target": "cx"}, {"source": "b", "target": "cx"}]}
    f = canvas_lab.facts(g)
    j = f["simulated"]["quantum"]["cnot"][0]
    assert j["P(control target)"] == {"00": 0.5, "01": 0.0, "10": 0.0, "11": 0.5} and j["entangled"]
    assert "DNA" in f["not_modelled"]


def test_thermo_gas_and_chem_safety():
    th = lambda kind, **p: {"type": "item", "params": {"field": "thermo", "group": "thermo", "kind": kind, **p}}
    g = {"nodes": [{"id": "g", **th("gas", liters=1, tempC=25)}, {"id": "s", **th("source", tempC=100)}, {"id": "p", **th("piston")},
                   {"id": "a", "type": "acid", "params": {"kind": "H2SO4", "molar": 1, "ml": 10}}, {"id": "w", "type": "water", "params": {"ml": 50}}],
         "edges": [{"source": "g", "target": "s"}, {"source": "g", "target": "p"}, {"source": "a", "target": "w"}]}
    f = canvas_lab.facts(g)
    assert f["simulated"]["thermo"]["gas_ratio"] == round(373.15 / 298.15, 4)
    assert any("never water to acid" in s for s in f["safety"])


def test_assist_fallback_without_key():
    r = client.post("/api/canvas/assist", json={"graph": led_graph(), "intent": "debug", "lang": "hi"}, headers=_tok("asha"))
    assert r.status_code == 200, r.text
    d = r.json()
    assert d["source"] == "rules" and "led1" in d["node_hints"] and "\u2014" not in json.dumps(d)


def test_assist_llm_gets_solver_facts(monkeypatch):
    seen = {}

    def fake(system, user):
        seen["system"], seen["user"] = system, json.loads(user)
        return {"answer": "LED \u0915\u0930\u0902\u091f 21.2 mA \u2014 \u0920\u0940\u0915 \u0939\u0948", "steps": ["a", "b"], "safety": [],
                "next_experiment": "x", "node_hints": {"led1": "ok", "ghost": "drop me"}, "outside_model": False}
    monkeypatch.setattr(config, "llm_ready", lambda: True)
    monkeypatch.setattr(llm, "complete_json", fake)
    r = client.post("/api/canvas/assist", json={"graph": led_graph(330), "lang": "hi", "intent": "predict",
                                                "messages": [{"role": "user", "content": "What will happen?"}]}, headers=_tok("asha"))
    d = r.json()
    assert d["source"] == "llm" and "\u2014" not in d["answer"]
    assert d["node_hints"] == {"led1": "ok"}
    assert "Hindi" in seen["system"] and "ground truth" in seen["system"]
    assert "21.2 mA" in json.dumps(seen["user"]["facts"]["simulated"]["electronics"])


def test_assist_off_in_assessed_mode_and_needs_login():
    r = client.post("/api/canvas/assist", json={"graph": led_graph(), "mode": "assessed"}, headers=_tok("asha"))
    assert r.status_code == 403 and "off during an assessed task" in r.json()["detail"]
    assert client.post("/api/canvas/assist", json={"graph": led_graph()}).status_code == 401


def test_assist_rejects_bad_graph():
    r = client.post("/api/canvas/assist", json={"graph": {"nodes": [{"id": "a"}]}}, headers=_tok("asha"))
    assert r.status_code == 400


def test_saved_experiments_owner_only():
    a, b = _tok("asha"), _tok("imran")
    r = client.post("/api/canvas/experiments", json={"title": "LED \u2014 test", "field": "electronics", "graph": led_graph(330)}, headers=a)
    assert r.status_code == 200, r.text
    e = r.json()
    assert e["parts"] == 3 and e["graph"]["nodes"][0]["label"] == "My battery" and "\u2014" not in e["title"]
    assert any(x["id"] == e["id"] for x in client.get("/api/canvas/experiments", headers=a).json()["items"])
    assert all(x["id"] != e["id"] for x in client.get("/api/canvas/experiments", headers=b).json()["items"])
    assert client.get(f"/api/canvas/experiments/{e['id']}", headers=b).status_code == 404
    assert client.put(f"/api/canvas/experiments/{e['id']}", json={"title": "x", "graph": led_graph()}, headers=b).status_code == 404
    assert client.delete(f"/api/canvas/experiments/{e['id']}", headers=b).status_code == 404
    u = client.put(f"/api/canvas/experiments/{e['id']}", json={"title": "LED v2", "graph": led_graph()}, headers=a).json()
    assert u["title"] == "LED v2" and u["parts"] == 2
    assert client.delete(f"/api/canvas/experiments/{e['id']}", headers=a).json() == {"ok": True}
    assert client.get(f"/api/canvas/experiments/{e['id']}", headers=a).status_code == 404


def test_saved_experiments_need_learner():
    assert client.get("/api/canvas/experiments").status_code == 401
