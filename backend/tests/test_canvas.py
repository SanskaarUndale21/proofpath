"""Experiment canvas: simulator numbers and the /api/canvas/run route."""
import pytest
from fastapi.testclient import TestClient

from app import canvas
from app.main import app


def led_graph(volts=9, ohms=330):
    return {"field": "electronics",
            "nodes": [{"id": "bat", "type": "battery", "params": {"volts": volts}},
                      {"id": "r1", "type": "resistor", "params": {"ohms": ohms}},
                      {"id": "led1", "type": "led", "params": {"vf": 2, "maxmA": 20, "color": "red"}}],
            "edges": [{"source": "bat", "sourceHandle": "p", "target": "r1", "targetHandle": "a"},
                      {"source": "r1", "sourceHandle": "b", "target": "led1", "targetHandle": "a"},
                      {"source": "led1", "sourceHandle": "b", "target": "bat", "targetHandle": "n"}]}


def test_led_circuit_current():
    g = canvas.validate(led_graph())
    parts = canvas.solve_circuit(g["nodes"], g["edges"])
    assert parts["led1"]["i"] * 1000 == pytest.approx(21.2, abs=0.05)
    assert parts["r1"]["v"] == pytest.approx(7.0, abs=0.02)


def test_led_off_below_forward_voltage():
    g = canvas.validate(led_graph(volts=1.5))
    parts = canvas.solve_circuit(g["nodes"], g["edges"])
    assert abs(parts["led1"]["i"]) < 1e-6


def test_series_and_parallel_resistors():
    g = canvas.validate({"field": "electronics",
                         "nodes": [{"id": "b", "type": "battery", "params": {"volts": 12}},
                                   {"id": "r1", "type": "resistor", "params": {"ohms": 100}},
                                   {"id": "r2", "type": "resistor", "params": {"ohms": 100}},
                                   {"id": "r3", "type": "resistor", "params": {"ohms": 100}}],
                         "edges": [{"source": "b", "sourceHandle": "p", "target": "r1", "targetHandle": "a"},
                                   {"source": "r1", "sourceHandle": "b", "target": "r2", "targetHandle": "a"},
                                   {"source": "r1", "sourceHandle": "b", "target": "r3", "targetHandle": "a"},
                                   {"source": "r2", "sourceHandle": "b", "target": "b", "targetHandle": "n"},
                                   {"source": "r3", "sourceHandle": "b", "target": "b", "targetHandle": "n"}]})
    parts = canvas.solve_circuit(g["nodes"], g["edges"])
    assert parts["b"]["i"] == pytest.approx(12 / 150, rel=1e-3)  # 100 + (100 || 100)
    assert parts["r2"]["i"] == pytest.approx(0.04, rel=1e-3)


def test_emi():
    assert canvas.emi(500000, 10, 60) == pytest.approx(10624, abs=1)
    assert canvas.emi(120000, 0, 12) == pytest.approx(10000)


def test_compound_and_npv():
    assert canvas.compound(100000, 10, 2) == pytest.approx(121000)
    assert canvas.npv([-100, 110], 10) == pytest.approx(0, abs=1e-9)


def test_neutralization_moles_and_ph():
    acid = {"kind": "HCl", "molar": 0.1, "ml": 25}
    r = canvas.neutralization(acid, {"kind": "NaOH", "molar": 0.1, "ml": 25})
    assert r["acid_mol"] == pytest.approx(0.0025)
    assert r["reacted_mol"] == pytest.approx(0.0025)
    assert r["v_eq_ml"] == pytest.approx(25)
    assert r["pH"] == pytest.approx(7, abs=0.01)
    assert r["heat_J"] == pytest.approx(0.0025 * 57100)
    over = canvas.neutralization(acid, {"kind": "NaOH", "molar": 0.1, "ml": 50})
    assert over["pH"] == pytest.approx(12.52, abs=0.01)
    h2so4 = canvas.neutralization({"kind": "H2SO4", "molar": 0.1, "ml": 25}, {"kind": "NaOH", "molar": 0.1, "ml": 50})
    assert h2so4["acid_mol"] == pytest.approx(0.005) and h2so4["pH"] == pytest.approx(7, abs=0.01)


def test_validate_rejects_bad_graphs():
    with pytest.raises(canvas.GraphError):
        canvas.validate({"field": "astrology", "nodes": [], "edges": []})
    with pytest.raises(canvas.GraphError):
        canvas.validate({"field": "finance", "nodes": [{"id": "a", "type": "x"}, {"id": "a", "type": "x"}], "edges": []})
    with pytest.raises(canvas.GraphError):
        canvas.validate({"field": "finance", "nodes": [{"id": str(i), "type": "x"} for i in range(500)], "edges": []})


def test_route_electronics_and_finance():
    c = TestClient(app)
    r = c.post("/api/canvas/run", json=led_graph())
    assert r.status_code == 200
    d = r.json()
    assert d["source"] == "rules" and d["numbers"]["LED current"] == "21.2 mA"
    assert d["warnings"] and len(d["what_if"]) == 2
    r = c.post("/api/canvas/run", json={"field": "finance", "nodes": [
        {"id": "p", "type": "principal", "params": {"amount": 500000}}, {"id": "r", "type": "rate", "params": {"pct": 10}},
        {"id": "t", "type": "time", "params": {"years": 5}}, {"id": "e", "type": "emi", "params": {}}], "edges": []})
    assert r.status_code == 200 and r.json()["computed"]["emi"] == pytest.approx(10623.52, abs=0.1)


def test_route_rejects_and_law():
    c = TestClient(app)
    assert c.post("/api/canvas/run", json={"field": "electronics", "nodes": [], "edges": []}).status_code == 400
    assert c.post("/api/canvas/run", json={"field": "nope"}).status_code == 400
    r = c.post("/api/canvas/run", json={"field": "law", "nodes": [
        {"id": "c", "type": "clause", "params": {"claim": "money_lent"}},
        {"id": "d", "type": "deadline", "params": {"start": "2023-04-10", "fileOn": "2026-06-01"}},
        {"id": "n", "type": "notice", "params": {"parties": True, "facts": True, "basis": False, "demand": True, "time": True, "signed": True}}], "edges": []})
    d = r.json()
    assert d["computed"]["deadline"] == "2026-04-10" and d["computed"]["in_time"] is False
    assert d["computed"]["missing"] == ["legal basis"]
