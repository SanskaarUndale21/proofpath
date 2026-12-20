"""Experiment lab: saved experiments (owner only) and the AI lab assistant.

The assistant is grounded: every answer starts from facts we compute here with deterministic code (the circuit
solver, titration maths and spring physics in canvas.py, plus small models below for qubit gates, heat flow, gases
and chemistry safety). The LLM only explains those facts in the learner's language. It must say when a part is
outside what the simulator models. Without an LLM key, or if the call fails, the answer is built from the facts alone.

Integrity: mode "assessed" (sandbox scored task, technical round, challenge) gets a 403. The canvas UI also hides the
panel there; this is the server side of the same rule.

Component ideas (catalogue groups, AI hints, outcome prediction) were ported from the team's reference canvas:
github.com/nileshpatil6/hackgenesis, folder canvas/.
"""
import json
import math
import threading
import time
import uuid

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from . import auth, canvas, config, db, llm

router = APIRouter(prefix="/api/canvas")

MAX_NODES, MAX_EDGES, MAX_SAVED, MAX_JSON = 150, 300, 100, 200_000
LANG_NAME = {"en": "English", "hi": "Hindi (Devanagari script)", "kn": "Kannada (Kannada script)"}

PART_FIELD = {}
for _f, _types in {
    "electronics": ("battery", "resistor", "led", "capacitor", "switch", "ammeter", "voltmeter", "ground", "and", "or", "not"),
    "electrical": ("ac", "transformer", "motor", "fuse"),
    "chemistry": ("acid", "base", "water", "beaker", "indicator", "heat"),
    "physics": ("mass", "spring", "gravity"),
    "coding": ("var", "loop", "if", "add", "print"),
    "math": ("slider", "fx", "plot"),
    "ai": ("dataset", "split", "model", "metric"),
    "finance": ("principal", "rate", "time", "emi", "compound", "cashflow", "npv"),
    "law": ("facts", "clause", "deadline", "notice"),
}.items():
    for _t in _types:
        PART_FIELD[_t] = _f
CONCEPT_FIELDS = {"electronics", "chemistry", "physics", "thermo", "coding", "math", "biology", "quantum"}
ALL_FIELDS = set(PART_FIELD.values()) | CONCEPT_FIELDS


class LabError(ValueError):
    pass


def _s(v, n=80):
    return str(v)[:n]


def clean_graph(g) -> dict:
    """Validated copy of a canvas graph: ids, types, scalar params, optional node and wire labels."""
    if not isinstance(g, dict):
        raise LabError("graph must be an object")
    nodes, edges = g.get("nodes") or [], g.get("edges") or []
    if not isinstance(nodes, list) or not isinstance(edges, list):
        raise LabError("nodes and edges must be lists")
    if len(nodes) > MAX_NODES or len(edges) > MAX_EDGES:
        raise LabError("Graph is too large")
    out, ids = [], set()
    for n in nodes:
        if not isinstance(n, dict) or not n.get("id") or not n.get("type"):
            raise LabError("Each node needs an id and a type")
        nid, typ = _s(n["id"], 64), _s(n["type"], 32)
        if nid in ids:
            raise LabError(f"Duplicate node id {nid}")
        ids.add(nid)
        params = n.get("params") or {}
        if not isinstance(params, dict):
            raise LabError("params must be an object")
        params = {_s(k, 32): (v if isinstance(v, (int, float, bool)) and not (isinstance(v, float) and not math.isfinite(v)) else _s(v, 300))
                  for k, v in list(params.items())[:20]}
        node = {"id": nid, "type": typ, "params": params}
        if n.get("label"):
            node["label"] = _s(n["label"], 60)
        pos = n.get("position")
        if isinstance(pos, dict):
            node["position"] = {"x": canvas.num(pos.get("x")), "y": canvas.num(pos.get("y"))}
        out.append(node)
    ce = []
    for e in edges:
        if not isinstance(e, dict):
            raise LabError("Bad edge")
        s, t = _s(e.get("source", ""), 64), _s(e.get("target", ""), 64)
        if s in ids and t in ids:
            edge = {"id": _s(e.get("id", ""), 64), "source": s, "target": t,
                    "sourceHandle": _s(e.get("sourceHandle") or "", 16), "targetHandle": _s(e.get("targetHandle") or "", 16)}
            if e.get("label"):
                edge["label"] = _s(e["label"], 40)
            ce.append(edge)
    return {"nodes": out, "edges": ce}


def field_of(n):
    if n["type"] == "item":
        f = n["params"].get("field")
        return f if f in ALL_FIELDS else None
    return PART_FIELD.get(n["type"])


def name_of(n):
    if n.get("label"):
        return n["label"]
    if n["type"] == "item":
        p = n["params"]
        bits = [str(p.get(k)) for k in ("gate", "formula", "symbol", "kind", "op", "name") if p.get(k) not in (None, "")]
        return f'{p.get("group", "part")} {bits[0] if bits else ""}'.strip()
    return n["type"]


# ---------------- small deterministic models ----------------
H = 1 / math.sqrt(2)
GATES = {"H": ((H, H), (H, -H)), "X": ((0, 1), (1, 0)), "Y": ((0, -1j), (1j, 0)), "Z": ((1, 0), (0, -1))}


def _apply(m, s):
    return (m[0][0] * s[0] + m[0][1] * s[1], m[1][0] * s[0] + m[1][1] * s[1])


def _nbrs(g):
    nb = {n["id"]: [] for n in g["nodes"]}
    for e in g["edges"]:
        nb[e["source"]].append(e["target"])
        nb[e["target"]].append(e["source"])
    return nb


def quantum(g):
    """Qubit chains: start at each qubit, walk the wires through gates to a measurement. CNOT joins two chains."""
    by = {n["id"]: n for n in g["nodes"]}
    q = [n for n in g["nodes"] if n["type"] == "item" and n["params"].get("group") == "quantum"]
    if not q:
        return None
    nb = _nbrs(g)
    chains, cnot_in = [], {}
    for start in [n for n in q if n["params"].get("kind") == "qubit"]:
        st = (1 + 0j, 0j) if int(canvas.num(start["params"].get("state"))) == 0 else (0j, 1 + 0j)
        ops, seen, cur, measured = [], {start["id"]}, start["id"], False
        while True:
            nxt = [x for x in nb[cur] if x not in seen and by[x]["type"] == "item" and by[x]["params"].get("group") == "quantum"
                   and by[x]["params"].get("kind") != "qubit"]
            if not nxt:
                break
            cur = nxt[0]
            seen.add(cur)
            p = by[cur]["params"]
            if p.get("kind") == "measure":
                measured = True
                break
            gate = p.get("gate")
            if gate == "CNOT":
                cnot_in.setdefault(cur, []).append(len(chains))
                ops.append("CNOT")
                break
            if gate in GATES:
                st = _apply(GATES[gate], st)
                ops.append(gate)
        p0, p1 = abs(st[0]) ** 2, abs(st[1]) ** 2
        chains.append({"qubit": name_of(start), "start": f'|{int(canvas.num(start["params"].get("state")))}>', "gates": ops,
                       "amplitudes": [_cfmt(st[0]), _cfmt(st[1])], "P(0)": round(p0, 4), "P(1)": round(p1, 4),
                       "measured": measured, "_st": st})
    joint = []
    for cid, idx in cnot_in.items():
        if len(idx) < 2:
            joint.append({"cnot": name_of(by[cid]), "note": "CNOT needs two qubit wires: a control and a target."})
            continue
        a, b = chains[idx[0]]["_st"], chains[idx[1]]["_st"]
        amp = {"00": a[0] * b[0], "01": a[0] * b[1], "10": a[1] * b[1], "11": a[1] * b[0]}  # target flips when control is 1
        probs = {k: round(abs(v) ** 2, 4) for k, v in amp.items()}
        ent = abs(amp["00"] * amp["11"] - amp["01"] * amp["10"]) > 1e-9
        joint.append({"cnot": name_of(by[cid]), "control": chains[idx[0]]["qubit"], "target": chains[idx[1]]["qubit"],
                      "P(control target)": probs, "entangled": ent})
    for c in chains:
        c.pop("_st", None)
    return {"chains": chains, "cnot": joint,
            "rules": ["H turns |0> into an equal mix: P(0) = P(1) = 0.5.", "X flips 0 and 1. Z flips the sign of |1>, which only shows after another H.",
                      "The first wire into a CNOT is the control, the second the target."]}


def _cfmt(z):
    z = complex(z)
    r, i = round(z.real, 4), round(z.imag, 4)
    return f"{r:g}" if abs(i) < 1e-9 else f"{r:g}{'+' if i >= 0 else '-'}{abs(i):g}i"


C_SPEC = {"water": 4186.0, "iron": 450.0}
K_COND = {"conductor": 400.0, "insulator": 0.04}


def thermo(g):
    items = [n for n in g["nodes"] if n["type"] == "item" and n["params"].get("field") == "thermo"]
    if not items:
        return None
    by, nb = {n["id"]: n for n in g["nodes"]}, _nbrs(g)
    kind = lambda n: n["params"].get("kind")
    out, facts = {}, []
    hot = [n for n in items if kind(n) in ("source", "sink")]
    for i, a in enumerate(hot):
        for b in hot[i + 1:]:
            path = _path(nb, a["id"], b["id"])
            if not path:
                continue
            ta, tb = canvas.num(a["params"].get("tempC")), canvas.num(b["params"].get("tempC"))
            mids = [kind(by[x]) for x in path[1:-1] if by[x]["type"] == "item"]
            k = min([K_COND[m] for m in mids if m in K_COND] or [K_COND["conductor"]])
            q = k * 1e-4 * abs(ta - tb) / 0.1   # 1 cm2 bar, 10 cm long: Fourier law q = k A dT / L
            facts.append(f"Heat flows from {max(ta, tb):g} C to {min(ta, tb):g} C (hot to cold, never the other way by itself).")
            facts.append(f"Through a 10 cm, 1 cm2 bar with k = {k:g} W/(m K): q = k A dT / L = {q:.3g} W.")
            if "insulator" in mids:
                facts.append("The insulator slows heat flow about 10,000 times compared with copper.")
    gas = next((n for n in items if kind(n) == "gas"), None)
    if gas:
        T1 = canvas.num(gas["params"].get("tempC"), 25)
        V1 = canvas.num(gas["params"].get("liters"), 1)
        src = next((by[x] for x in _reach(nb, gas["id"]) if by[x]["type"] == "item" and kind(by[x]) in ("source", "sink")), None)
        piston = any(by[x]["type"] == "item" and kind(by[x]) == "piston" for x in _reach(nb, gas["id"]))
        if src:
            T2 = canvas.num(src["params"].get("tempC"))
            r = (T2 + 273.15) / (T1 + 273.15)
            out["gas_ratio"] = round(r, 4)
            if piston:
                facts.append(f"Gas with a free piston keeps its pressure, so V2 = V1 x T2 / T1 (kelvin) = {V1:g} x {T2 + 273.15:.2f} / {T1 + 273.15:.2f} = {V1 * r:.3f} L.")
            else:
                facts.append(f"Gas in a fixed box keeps its volume, so P2 / P1 = T2 / T1 (kelvin) = {r:.3f}.")
        else:
            facts.append("Connect the gas to a heat source or an ice bath to change its temperature.")
    bodies = [n for n in items if kind(n) == "body"]
    for bd in bodies:
        mat = bd["params"].get("material", "water")
        m, t0, c = canvas.num(bd["params"].get("kg"), 1), canvas.num(bd["params"].get("tempC"), 25), C_SPEC.get(mat, 4186.0)
        src = next((by[x] for x in _reach(nb, bd["id"]) if by[x]["type"] == "item" and kind(by[x]) in ("source", "sink")), None)
        if src:
            t1 = canvas.num(src["params"].get("tempC"))
            Q = m * c * (t1 - t0)
            facts.append(f"To bring {m:g} kg of {mat} from {t0:g} C to {t1:g} C: Q = m c dT = {m:g} x {c:g} x {t1 - t0:g} = {Q / 1000:.1f} kJ.")
    if len(bodies) >= 2 and _path(nb, bodies[0]["id"], bodies[1]["id"]):
        mc = [(canvas.num(b["params"].get("kg"), 1) * C_SPEC.get(b["params"].get("material", "water"), 4186.0), canvas.num(b["params"].get("tempC"), 25)) for b in bodies]
        tf = sum(a * t for a, t in mc) / sum(a for a, _ in mc)
        facts.append(f"Bodies in contact end at one temperature: Tf = sum(m c T) / sum(m c) = {tf:.2f} C.")
    if not facts:
        facts.append("Wire a heat source or an ice bath to a conductor, a gas or a body of water to see heat move.")
    return {"facts": facts, **out}


def _reach(nb, a):
    seen, stack = {a}, [a]
    while stack:
        for y in nb.get(stack.pop(), []):
            if y not in seen:
                seen.add(y)
                stack.append(y)
    seen.discard(a)
    return seen


def _path(nb, a, b):
    prev, q = {a: None}, [a]
    while q:
        x = q.pop(0)
        if x == b:
            out = []
            while x is not None:
                out.append(x)
                x = prev[x]
            return out[::-1]
        for y in nb.get(x, []):
            if y not in prev:
                prev[y] = x
                q.append(y)
    return None


FLAMMABLE = {"CH4", "C2H6", "C3H8", "C4H10", "C2H4", "C6H6", "C2H5OH", "CH3OH", "C3H6O"}
STRONG_ACID, STRONG_BASE = {"HCl", "H2SO4", "HNO3"}, {"NaOH", "KOH", "Ca(OH)2"}


def chem_safety(g):
    acids, bases, formulas, symbols, kit = set(), set(), set(), set(), set()
    water = False
    for n in g["nodes"]:
        p, t = n["params"], n["type"]
        if t == "acid":
            acids.add(p.get("kind", "HCl"))
        elif t == "base":
            bases.add(p.get("kind", "NaOH"))
        elif t == "water":
            water = True
        elif t == "heat":
            kit.add("heat")
        elif t == "item" and p.get("field") in ("chemistry", "thermo"):
            if p.get("formula"):
                formulas.add(p["formula"])
            if p.get("symbol"):
                symbols.add(p["symbol"])
            if p.get("kind") in ("burner", "heater", "source"):
                kit.add("flame" if p.get("kind") == "burner" else "heat")
    acids |= {f for f in formulas if f in ("H3PO4", "H2CO3", "C6H8O7")}
    if not (acids or bases or formulas or symbols):
        return []
    s = []
    if acids & STRONG_ACID or bases & STRONG_BASE:
        s.append("Strong acids and bases burn skin and eyes: goggles, gloves and a lab coat, and only with a teacher present.")
    if "H2SO4" in acids and (water or bases):
        s.append("Dilute sulfuric acid by adding acid slowly to water, never water to acid: it can boil and spit.")
    if acids and bases:
        s.append("Neutralisation gives out heat. Add the base slowly and stir.")
    if symbols & {"Na", "K"} and (water or acids):
        s.append("Sodium and potassium react violently with water and acids, making hydrogen that can catch fire. Not for a school bench.")
    if symbols & {"Cl", "F"}:
        s.append("Chlorine and fluorine are toxic gases. Only in a fume hood.")
    if formulas & FLAMMABLE and kit & {"flame", "heat"}:
        s.append("Flammable vapour next to a flame or hot plate can catch fire. Keep them apart.")
    if "C6H6" in formulas:
        s.append("Benzene causes cancer. Schools use safer solvents.")
    if "CH3OH" in formulas:
        s.append("Methanol is poisonous if swallowed or breathed in.")
    if "AgNO3" in formulas:
        s.append("Silver nitrate stains skin dark and harms eyes.")
    if "BaCl2" in formulas:
        s.append("Barium chloride is toxic if swallowed.")
    if acids and formulas & {"Na2CO3"}:
        s.append("Acid with a carbonate fizzes out carbon dioxide gas. Use an open container.")
    if acids and symbols & {"Mg", "Zn", "Fe", "Al"}:
        s.append("Acid with a reactive metal gives hydrogen gas, which burns. No flames nearby.")
    s.append("This is a virtual lab. Do real chemistry only with a teacher and proper safety gear.")
    return s


def node_issues(g, solved):
    """Per node problems the learner can see on the canvas: unwired parts, LED too bright or dark, blown fuse."""
    out = {}
    wired = {e["source"] for e in g["edges"]} | {e["target"] for e in g["edges"]}
    if len(g["nodes"]) > 1:
        for n in g["nodes"]:
            if n["id"] not in wired:
                out[n["id"]] = f"{name_of(n)} is not wired to anything yet."
    parts = solved.get("electronics_parts") or {}
    bat_i = max((abs(s["i"]) for s in parts.values() if s["type"] == "battery"), default=0)
    for n in g["nodes"]:
        s = parts.get(n["id"])
        if not s or n["id"] in out:
            continue
        if s["type"] == "led":
            mA, mx = s["i"] * 1000, canvas.num(n["params"].get("maxmA"), 20)
            if mA > mx:
                out[n["id"]] = f"LED current {mA:.1f} mA is above the safe {mx:g} mA. It would burn out. Add or raise a resistor."
            elif abs(mA) < 1e-3:
                out[n["id"]] = "No current through this LED. Check the loop is closed and the + side faces the battery +."
        elif s["type"] == "battery" and bat_i > 5:
            out[n["id"]] = f"About {bat_i:.1f} A flows: this is close to a short circuit. Add a resistor in the loop."
    for n in g["nodes"]:
        if n["type"] == "fuse" and solved.get("electrical", {}).get("computed", {}).get("Is", 0) > canvas.num(n["params"].get("amps"), 3):
            out.setdefault(n["id"], "This fuse blows at the present current.")
    return out


def facts(graph, client=None) -> dict:
    """Ground truth for the assistant: what is on the canvas and what the simulators compute."""
    g = clean_graph(graph)
    by_field = {}
    for n in g["nodes"]:
        f = field_of(n)
        if f:
            by_field.setdefault(f, []).append(n)
    names = {n["id"]: name_of(n) for n in g["nodes"]}
    res = {"parts": [{"id": n["id"], "name": names[n["id"]], "type": n["type"], "field": field_of(n),
                      "params": {k: v for k, v in n["params"].items() if k not in ("ref", "group", "field")}} for n in g["nodes"]],
           "wires": [{"from": names[e["source"]], "to": names[e["target"]], **({"label": e["label"]} if e.get("label") else {})} for e in g["edges"]],
           "fields": sorted(by_field), "simulated": {}, "not_modelled": [], "safety": [], "issues": {}}
    solved = {}
    for f, ns in by_field.items():
        solver_nodes = [n for n in ns if n["type"] != "item"]
        ids = {n["id"] for n in solver_nodes}
        sub = {"field": f, "nodes": solver_nodes, "edges": [e for e in g["edges"] if e["source"] in ids and e["target"] in ids]}
        if solver_nodes and f in canvas.SIMS:
            try:
                r = canvas.SIMS[f](sub)
                res["simulated"][f] = {"numbers": r["numbers"], "steps": r["steps"], "warnings": r["warnings"]}
                solved[f] = r
                if f == "electronics" and not any(n["type"] in ("and", "or", "not") for n in solver_nodes):
                    solved["electronics_parts"] = canvas.solve_circuit(sub["nodes"], sub["edges"])
            except (canvas.GraphError, ValueError, ZeroDivisionError, KeyError) as e:
                res["simulated"][f] = {"error": str(e)}
        concept = sorted({name_of(n) for n in ns if n["type"] == "item"} - {""})
        if concept and f not in ("quantum", "thermo"):
            res["not_modelled"].extend(concept)
    qm = quantum(g)
    if qm:
        res["simulated"]["quantum"] = qm
    th = thermo(g)
    if th:
        res["simulated"]["thermo"] = th
    res["safety"] = chem_safety(g)
    res["issues"] = node_issues(g, solved)
    if isinstance(client, dict) and client:
        raw = json.dumps(client, default=str)
        res["browser_sim"] = client if len(raw) <= 3000 else {"trimmed": raw[:3000]}
    return res


# ---------------- assistant ----------------
INTENTS = {
    "predict": "What will happen when this runs? Predict the outcome with the numbers.",
    "debug": "Why is my setup not working? Find what is wrong and how to fix it.",
    "hint": "Give me one hint, not the full answer.",
    "explain": "Explain step by step with the numbers.",
    "safety": "What safety points matter here?",
    "next": "Suggest the next experiment I should try.",
}

SYSTEM = (
    "You are a friendly lab assistant inside a virtual experiment canvas for Indian students. "
    "You receive FACTS computed by a deterministic simulator. The facts are the ground truth: use their numbers exactly, "
    "never invent a number the facts do not contain, and if your own intuition disagrees with a fact, trust the fact. "
    "Parts listed in not_modelled, and any field not in simulated, are outside what the simulator models: say so plainly, "
    "then reason qualitatively and mark it as a general explanation, not a simulated result. "
    "If the learner asks for a hint, give a guiding hint and a question, not the full fix. "
    "For chemistry always include the safety points from the facts. "
    "Write every text value in {lang}. Keep numbers, units, chemical formulas, gate names and code exactly as in the facts. "
    "Short sentences, simple words, no em dashes, no emojis, no markdown. "
    "Return JSON with keys: answer (2 to 4 sentences), steps (0 to 6 short strings, step by step with numbers), "
    "safety (list of strings, may be empty), next_experiment (one sentence), "
    "node_hints (object mapping a part id from facts.parts to one short hint, only for parts that have a problem), "
    "outside_model (true if any part of the answer goes beyond what the simulator modelled)."
)


def _clean(s):
    return str(s).replace("\u2014", ", ").replace("\u2013", "-").strip()


def fallback(f, intent):
    sim = f["simulated"]
    steps, warns = [], []
    for k, v in sim.items():
        if "steps" in v:
            steps += v["steps"]
            warns += v.get("warnings", [])
        elif "error" in v:
            warns.append(v["error"])
        elif k == "thermo":
            steps += v["facts"]
        elif k == "quantum":
            for c in v["chains"]:
                steps.append(f'{c["qubit"]} {c["start"]} through {" ".join(c["gates"]) or "no gates"}: P(0) = {c["P(0)"]}, P(1) = {c["P(1)"]}.')
            for j in v["cnot"]:
                if "P(control target)" in j:
                    steps.append(f'After CNOT: {", ".join(f"{k} {p}" for k, p in j["P(control target)"].items())}{" (entangled)" if j["entangled"] else ""}.')
    issues = list(f["issues"].values())
    nm = f["not_modelled"]
    outside = f"The simulator does not model: {', '.join(nm[:6])}." if nm else ""
    if not f["parts"]:
        answer = "The canvas is empty. Add parts from the library and wire them, then ask again."
    elif intent == "debug":
        answer = " ".join((issues + warns)[:3]) or "The simulator finds no problem with this setup."
    elif intent == "hint":
        answer = (issues + warns)[0] if (issues + warns) else (f"Look at this: {steps[0]}" if steps else "Try changing one value at a time and watch what moves.")
    elif intent == "safety":
        answer = " ".join(f["safety"][:3]) or "No chemical hazards on the canvas. Electrical parts: never test mains voltage by hand."
    elif intent == "next":
        wi = canvas.WHAT_IF.get((f["fields"] or ["electronics"])[0], [])
        answer = wi[0] if wi else "Change one value and predict the result before you run it."
    else:
        answer = steps[0] if steps else (outside or "Wire the parts together so the simulator can run them.")
    if outside and outside not in answer:
        answer = f"{answer} {outside}".strip()
    wi = canvas.WHAT_IF.get((f["fields"] or ["electronics"])[0], [])
    return {"answer": answer, "steps": steps[:6] if intent in ("predict", "explain", None, "ask") else [], "safety": f["safety"],
            "next_experiment": wi[1] if len(wi) > 1 else "", "node_hints": f["issues"], "outside_model": bool(nm),
            "warnings": warns, "source": "rules"}


def assist(graph, messages, lang="en", intent=None, focus=None, client=None):
    f = facts(graph, client)
    lang = lang if lang in LANG_NAME else "en"
    intent = intent if intent in INTENTS else "ask"
    base = fallback(f, intent)
    base["facts"] = {"simulated": list(f["simulated"]), "not_modelled": f["not_modelled"]}
    if not config.llm_ready():
        return base
    convo = [m for m in (messages or []) if isinstance(m, dict) and m.get("role") in ("user", "assistant")][-8:]
    question = INTENTS.get(intent) or next((_s(m.get("content"), 600) for m in reversed(convo) if m["role"] == "user"), "What will happen?")
    payload = {"facts": f, "focus_part": focus, "conversation": [{"role": m["role"], "text": _s(m.get("content"), 600)} for m in convo[:-1]],
               "question": question}
    ans = llm.complete_json(SYSTEM.replace("{lang}", LANG_NAME[lang]), json.dumps(payload, default=str)[:12000])
    if not isinstance(ans, dict) or not ans.get("answer"):
        return base
    ids = {p["id"] for p in f["parts"]}
    hints = ans.get("node_hints") if isinstance(ans.get("node_hints"), dict) else {}
    lst = lambda k, n: [_clean(x) for x in (ans.get(k) or [])[:n] if isinstance(x, (str, int, float))] if isinstance(ans.get(k), list) else []
    return {"answer": _clean(ans["answer"])[:1200], "steps": lst("steps", 6), "safety": lst("safety", 6) or (f["safety"] if lang == "en" else []),
            "next_experiment": _clean(ans.get("next_experiment") or "")[:300],
            "node_hints": {k: _clean(v)[:200] for k, v in hints.items() if k in ids and isinstance(v, str)} or ({} if lang != "en" else f["issues"]),
            "outside_model": bool(ans.get("outside_model")) or bool(f["not_modelled"]),
            "warnings": base["warnings"], "source": "llm", "facts": base["facts"]}


# per user limiter so a chatty panel cannot burn the LLM quota (in-memory, one process)
_bk, _lk = {}, threading.Lock()


def _allow(key, cap=8, per_min=6):
    if not getattr(config, "RATE_LIMIT", True):
        return True
    now = time.monotonic()
    with _lk:
        tok, at = _bk.get(key, (cap, now))
        tok = min(cap, tok + (now - at) * per_min / 60)
        if tok < 1:
            _bk[key] = (tok, now)
            return False
        _bk[key] = (tok - 1, now)
    return True


class AssistIn(BaseModel):
    graph: dict
    messages: list[dict] = Field(default_factory=list, max_length=30)
    lang: str = "en"
    intent: str | None = None
    focus: str | None = None
    mode: str = "practice"
    client: dict | None = None


@router.post("/assist")
def post_assist(b: AssistIn, u=Depends(auth.current_user)):
    if b.mode == "assessed":
        raise HTTPException(403, "AI help is off during an assessed task")
    if not _allow(u.get("id") or u.get("learner_id") or "anon"):
        raise HTTPException(429, "Too many questions. Wait a few seconds and ask again.")
    try:
        return assist(b.graph, b.messages, b.lang, b.intent, b.focus, b.client)
    except LabError as e:
        raise HTTPException(400, str(e))


# ---------------- saved experiments (owner only) ----------------
_ready = set()


def ensure():
    key = (db.is_pg(), str(config.DATABASE_URL or config.DB_PATH))
    if key in _ready:
        return
    with db.conn() as c:
        c.execute("CREATE TABLE IF NOT EXISTS canvas_experiments(id TEXT PRIMARY KEY, learner_id TEXT NOT NULL, title TEXT, field TEXT, "
                  "graph_json TEXT, created_at TEXT, updated_at TEXT)")
        c.execute("CREATE INDEX IF NOT EXISTS canvas_exp_owner ON canvas_experiments(learner_id, updated_at)")
    _ready.add(key)


class ExperimentIn(BaseModel):
    title: str = Field(default="", max_length=80)
    field: str | None = Field(default=None, max_length=24)
    graph: dict


def _row(r, full=False):
    g = db.loads(r["graph_json"]) or {"nodes": [], "edges": []}
    out = {"id": r["id"], "title": r["title"], "field": r["field"], "parts": len(g.get("nodes", [])), "created_at": r["created_at"], "updated_at": r["updated_at"]}
    if full:
        out["graph"] = g
    return out


def _owned(c, eid, lid):
    r = c.execute("SELECT * FROM canvas_experiments WHERE id=? AND learner_id=?", (eid, lid)).fetchone()
    if not r:
        raise HTTPException(404, "Experiment not found")
    return r


def _prep(b: ExperimentIn):
    try:
        g = clean_graph(b.graph)
    except LabError as e:
        raise HTTPException(400, str(e))
    raw = json.dumps(g)
    if len(raw) > MAX_JSON:
        raise HTTPException(400, "Experiment is too large")
    field = b.field if b.field in ALL_FIELDS else None
    return _clean(b.title)[:80] or "Untitled experiment", field, raw


@router.get("/experiments")
def list_experiments(u=Depends(auth.require("learner"))):
    ensure()
    with db.conn() as c:
        rows = c.execute("SELECT * FROM canvas_experiments WHERE learner_id=? ORDER BY updated_at DESC", (u["learner_id"],)).fetchall()
    return {"items": [_row(r) for r in rows]}


@router.post("/experiments")
def create_experiment(b: ExperimentIn, u=Depends(auth.require("learner"))):
    ensure()
    title, field, raw = _prep(b)
    eid, now = uuid.uuid4().hex[:12], db.now()
    with db.conn() as c:
        n = c.execute("SELECT COUNT(*) AS n FROM canvas_experiments WHERE learner_id=?", (u["learner_id"],)).fetchone()["n"]
        if n >= MAX_SAVED:
            raise HTTPException(409, f"You can keep up to {MAX_SAVED} experiments. Delete one first.")
        c.execute("INSERT INTO canvas_experiments(id,learner_id,title,field,graph_json,created_at,updated_at) VALUES(?,?,?,?,?,?,?)",
                  (eid, u["learner_id"], title, field, raw, now, now))
        return _row(_owned(c, eid, u["learner_id"]), full=True)


@router.get("/experiments/{eid}")
def get_experiment(eid: str, u=Depends(auth.require("learner"))):
    ensure()
    with db.conn() as c:
        return _row(_owned(c, eid, u["learner_id"]), full=True)


@router.put("/experiments/{eid}")
def put_experiment(eid: str, b: ExperimentIn, u=Depends(auth.require("learner"))):
    ensure()
    title, field, raw = _prep(b)
    with db.conn() as c:
        _owned(c, eid, u["learner_id"])
        c.execute("UPDATE canvas_experiments SET title=?, field=?, graph_json=?, updated_at=? WHERE id=? AND learner_id=?",
                  (title, field, raw, db.now(), eid, u["learner_id"]))
        return _row(_owned(c, eid, u["learner_id"]), full=True)


@router.delete("/experiments/{eid}")
def delete_experiment(eid: str, u=Depends(auth.require("learner"))):
    ensure()
    with db.conn() as c:
        _owned(c, eid, u["learner_id"])
        c.execute("DELETE FROM canvas_experiments WHERE id=? AND learner_id=?", (eid, u["learner_id"]))
    return {"ok": True}
