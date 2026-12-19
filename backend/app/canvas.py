"""Experiment canvas: validate a learner's graph, recompute the key numbers, explain them.

The browser runs the live simulation. This module repeats the core maths in Python so the
explanation is grounded in numbers we computed, never numbers an LLM made up.
"""
import json
import math
from datetime import date, timedelta

from . import config, llm

FIELDS = {"electronics", "electrical", "chemistry", "physics", "coding", "math", "ai", "finance", "law"}
MAX_NODES, MAX_EDGES = 150, 300

# terminals for the circuit solver
TERMS = {"battery": ("n", "p"), "resistor": ("a", "b"), "led": ("a", "b"), "capacitor": ("a", "b"),
         "switch": ("a", "b"), "ammeter": ("a", "b"), "voltmeter": ("a", "b"), "ground": ("g",),
         "and": ("i1", "i2", "out"), "or": ("i1", "i2", "out"), "not": ("i1", "out")}
R_INT, R_LED, R_METER, G_MIN = 0.05, 0.1, 0.001, 1e-9

ACIDS = {"HCl": (1, None), "HNO3": (1, None), "H2SO4": (2, None), "CH3COOH": (1, 1.8e-5)}
BASES = {"NaOH": (1, None), "KOH": (1, None), "Ca(OH)2": (2, None), "NH3": (1, 1.8e-5)}
KW = 1e-14


class GraphError(ValueError):
    pass


def num(v, default=0.0):
    try:
        x = float(v)
        return x if math.isfinite(x) else default
    except (TypeError, ValueError):
        return default


def validate(g: dict) -> dict:
    field = g.get("field")
    if field not in FIELDS:
        raise GraphError("Unknown field")
    nodes, edges = g.get("nodes") or [], g.get("edges") or []
    if not isinstance(nodes, list) or not isinstance(edges, list):
        raise GraphError("nodes and edges must be lists")
    if len(nodes) > MAX_NODES or len(edges) > MAX_EDGES:
        raise GraphError("Graph is too large")
    clean, ids = [], set()
    for n in nodes:
        if not isinstance(n, dict) or not n.get("id") or not n.get("type"):
            raise GraphError("Each node needs an id and a type")
        nid, typ = str(n["id"])[:64], str(n["type"])[:32]
        if nid in ids:
            raise GraphError(f"Duplicate node id {nid}")
        ids.add(nid)
        params = n.get("params") or {}
        if not isinstance(params, dict):
            raise GraphError("params must be an object")
        params = {str(k)[:32]: (v if isinstance(v, (int, float, bool)) else str(v)[:300]) for k, v in list(params.items())[:20]}
        clean.append({"id": nid, "type": typ, "params": params})
    ce = []
    for e in edges:
        if not isinstance(e, dict):
            raise GraphError("Bad edge")
        s, t = str(e.get("source", "")), str(e.get("target", ""))
        if s in ids and t in ids:
            ce.append({"id": str(e.get("id", ""))[:64], "source": s, "target": t,
                       "sourceHandle": str(e.get("sourceHandle") or "")[:16], "targetHandle": str(e.get("targetHandle") or "")[:16]})
    return {"field": field, "nodes": clean, "edges": ce}


# ---------------- linear algebra ----------------
def solve_linear(A, b):
    n = len(b)
    M = [row[:] + [b[i]] for i, row in enumerate(A)]
    for c in range(n):
        p = max(range(c, n), key=lambda r: abs(M[r][c]))
        if abs(M[p][c]) < 1e-15:
            continue
        M[c], M[p] = M[p], M[c]
        for r in range(n):
            if r != c and M[r][c]:
                f = M[r][c] / M[c][c]
                for k in range(c, n + 1):
                    M[r][k] -= f * M[c][k]
    return [0.0 if abs(M[i][i]) < 1e-15 else M[i][n] / M[i][i] for i in range(n)]


# ---------------- electronics ----------------
def solve_circuit(nodes, edges):
    """Nodal analysis. Battery and LED as Norton equivalents, capacitors open (steady state)."""
    parent = {}

    def find(x):
        parent.setdefault(x, x)
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x

    def union(a, b):
        parent[find(a)] = find(b)

    by = {n["id"]: n for n in nodes}
    wired = set()
    for n in nodes:
        for h in TERMS.get(n["type"], ()):
            find(f'{n["id"]}:{h}')
    for e in edges:
        a, b = f'{e["source"]}:{e["sourceHandle"]}', f'{e["target"]}:{e["targetHandle"]}'
        union(a, b)
        wired.update((a, b))
    bat = next((n for n in nodes if n["type"] == "battery"), None)
    if not bat:
        raise GraphError("Add a battery to power the circuit.")
    neg = f'{bat["id"]}:n'
    for n in nodes:
        if n["type"] == "ground":
            union(f'{n["id"]}:g', neg)
    for n in nodes:  # same friendly rule as the browser: an open right end returns to battery minus
        if n["type"] in ("battery", "ground", "voltmeter") or n["type"] not in TERMS:
            continue
        t = f'{n["id"]}:b'
        if t in parent and t not in wired and f'{n["id"]}:a' in wired:
            union(t, neg)
    ref = find(neg)
    idx = {}
    for n in nodes:
        for h in TERMS.get(n["type"], ()):
            r = find(f'{n["id"]}:{h}')
            if r != ref and r not in idx:
                idx[r] = len(idx)
    N = len(idx)

    def at(i, h):
        r = find(f"{i}:{h}")
        return -1 if r == ref else idx[r]

    led_on = {n["id"]: True for n in nodes if n["type"] == "led"}
    V = []
    for _ in range(12):
        G = [[0.0] * N for _ in range(N)]
        I = [0.0] * N
        for k in range(N):
            G[k][k] += G_MIN

        def cond(a, b, g):
            if a >= 0: G[a][a] += g
            if b >= 0: G[b][b] += g
            if a >= 0 and b >= 0:
                G[a][b] -= g
                G[b][a] -= g

        def inj(a, b, s):
            if a >= 0: I[a] += s
            if b >= 0: I[b] -= s

        for n in nodes:
            p, t, i = n["params"], n["type"], n["id"]
            if t == "battery":
                cond(at(i, "p"), at(i, "n"), 1 / R_INT)
                inj(at(i, "p"), at(i, "n"), num(p.get("volts"), 9) / R_INT)
            elif t == "resistor":
                cond(at(i, "a"), at(i, "b"), 1 / max(num(p.get("ohms"), 1), 1e-3))
            elif t == "ammeter" or (t == "switch" and p.get("closed", True) not in (False, "false", 0)):
                cond(at(i, "a"), at(i, "b"), 1 / R_METER)
            elif t == "led" and led_on[i]:
                cond(at(i, "a"), at(i, "b"), 1 / R_LED)
                inj(at(i, "a"), at(i, "b"), num(p.get("vf"), 2) / R_LED)
        V = solve_linear(G, I)

        def v(i, h):
            k = at(i, h)
            return 0.0 if k < 0 else V[k]

        changed = False
        for n in nodes:
            if n["type"] != "led":
                continue
            d, vf = v(n["id"], "a") - v(n["id"], "b"), num(n["params"].get("vf"), 2)
            if led_on[n["id"]] and (d - vf) / R_LED < 0:
                led_on[n["id"]], changed = False, True
            elif not led_on[n["id"]] and d > vf + 1e-6:
                led_on[n["id"]], changed = True, True
        if not changed:
            break

    def v(i, h):
        k = at(i, h)
        return 0.0 if k < 0 else V[k]

    out = {}
    for n in nodes:
        i, t, p = n["id"], n["type"], n["params"]
        if t not in TERMS or t == "ground":
            continue
        if t == "battery":
            dv = v(i, "p") - v(i, "n")
            cur = (num(p.get("volts"), 9) - dv) / R_INT
        else:
            dv = v(i, "a") - v(i, "b")
            cur = 0.0
            if t == "resistor":
                cur = dv / max(num(p.get("ohms"), 1), 1e-3)
            elif t == "ammeter" or (t == "switch" and p.get("closed", True) not in (False, "false", 0)):
                cur = dv / R_METER
            elif t == "led" and led_on[i]:
                cur = (dv - num(p.get("vf"), 2)) / R_LED
        out[i] = {"type": t, "v": dv, "i": cur, "p": dv * cur}
    return out


def electronics(g):
    nodes = g["nodes"]
    if any(n["type"] in ("and", "or", "not") for n in nodes):
        return {"numbers": {"Gates": str(sum(n["type"] in ("and", "or", "not") for n in nodes))}, "steps": [
            "Each switch is a logic input: on is 1, off is 0.",
            "An AND gate gives 1 only when both inputs are 1. An OR gate gives 1 when either input is 1. A NOT gate flips its input.",
            "The LED lights when the gate feeding it outputs 1."], "warnings": [], "computed": {}}
    parts = solve_circuit(nodes, g["edges"])
    bat = next(n for n in nodes if n["type"] == "battery")
    I = parts[bat["id"]]["i"]
    nums = {"Battery": f'{num(bat["params"].get("volts"), 9):g} V', "Current": f"{I * 1000:.1f} mA"}
    steps = [f'The {num(bat["params"].get("volts"), 9):g} V battery pushes {I * 1000:.1f} mA around the loop.']
    warns, computed = [], {"current_A": I}
    for n in nodes:
        s = parts.get(n["id"])
        if not s or n["type"] == "battery":
            continue
        if n["type"] == "resistor":
            steps.append(f'The {num(n["params"].get("ohms")):g} ohm resistor drops {s["v"]:.2f} V and turns {s["p"] * 1000:.1f} mW into heat (I = V / R).')
        elif n["type"] == "led":
            mA, mx = s["i"] * 1000, num(n["params"].get("maxmA"), 20)
            nums["LED current"] = f"{mA:.1f} mA"
            computed["led_mA"] = mA
            steps.append(f'The LED takes about {num(n["params"].get("vf"), 2):g} V to light and carries {mA:.1f} mA.')
            if mA > mx:
                warns.append(f"LED current {mA:.1f} mA is above the safe {mx:g} mA. Use a bigger resistor.")
        elif n["type"] == "capacitor":
            steps.append("In the steady state a capacitor is fully charged and passes no current.")
    if any(n["type"] == "capacitor" for n in nodes):
        R = sum(num(n["params"].get("ohms")) for n in nodes if n["type"] == "resistor") or 100
        C = sum(num(n["params"].get("uF")) for n in nodes if n["type"] == "capacitor") * 1e-6
        computed["tau_s"] = R * C
        nums["Time constant RC"] = f"{R * C:.3g} s"
    return {"numbers": nums, "steps": steps, "warnings": warns, "computed": computed}


def electrical(g):
    by = {n["type"]: n for n in g["nodes"]}
    src = by.get("ac")
    if not src:
        raise GraphError("Add an AC source.")
    vp = num(src["params"].get("vrms"), 230)
    tr, mo, fu = by.get("transformer"), by.get("motor"), by.get("fuse")
    ratio = num(tr["params"].get("ns"), 1) / max(num(tr["params"].get("np"), 1), 1) if tr else 1
    vs = vp * ratio
    i_s = vs / max(num(mo["params"].get("ohms"), 1), 0.01) if mo else 0
    nums = {"Supply": f"{vp:g} V", "Secondary": f"{vs:.2f} V", "Motor current": f"{i_s:.2f} A"}
    steps = [f"The transformer scales voltage by Ns / Np: {vp:g} x {ratio:.4f} = {vs:.2f} V." if tr else f"The motor sees the full {vp:g} V."]
    if mo:
        steps.append(f"Motor current = V / R = {vs:.2f} / {num(mo['params'].get('ohms'), 1):g} = {i_s:.2f} A.")
    warns = []
    if fu and i_s > num(fu["params"].get("amps"), 1):
        warns.append(f"The {num(fu['params'].get('amps')):g} A fuse blows at {i_s:.2f} A.")
    return {"numbers": nums, "steps": steps, "warnings": warns, "computed": {"Vs": vs, "Is": i_s}}


# ---------------- chemistry ----------------
def ph_at(acid, base, v_add, extra_ml=0.0):
    ha, ka = ACIDS.get(acid.get("kind"), (1, None))
    ob, kb = BASES.get(base.get("kind"), (1, None))
    na = num(acid.get("molar"), 0.1) * num(acid.get("ml"), 25) / 1000 * ha
    nb = num(base.get("molar"), 0.1) * v_add / 1000 * ob
    vt = (num(acid.get("ml"), 25) + v_add + extra_ml) / 1000
    d = na - nb
    eq = abs(d) < 1e-12

    def strong():
        c = d / vt
        return -math.log10((c + math.sqrt(c * c + 4 * KW)) / 2)
    if ka is None and kb is None:
        return strong()
    if ka is not None and kb is None:
        if nb <= 1e-12:
            c = na / vt
            return -math.log10((-ka + math.sqrt(ka * ka + 4 * ka * c)) / 2)
        if eq:
            return 14 + math.log10(math.sqrt(KW / ka * na / vt))
        return -math.log10(ka) + math.log10(nb / d) if d > 0 else strong()
    if ka is None:
        if eq:
            return -math.log10(math.sqrt(KW / kb * na / vt))
        return strong() if d > 0 else 14 - (-math.log10(kb) + math.log10(na / -d))
    if nb <= 1e-12:
        return -math.log10(math.sqrt(ka * na / vt))
    if eq:
        return 7 + (-math.log10(ka) + math.log10(kb)) / 2
    return -math.log10(ka) + math.log10(nb / d) if d > 0 else 14 - (-math.log10(kb) + math.log10(na / -d))


def neutralization(acid, base, extra_ml=0.0, start_c=25.0):
    ha, ka = ACIDS.get(acid.get("kind"), (1, None))
    ob, kb = BASES.get(base.get("kind"), (1, None))
    na = num(acid.get("molar"), 0.1) * num(acid.get("ml"), 25) / 1000 * ha
    per_ml = num(base.get("molar"), 0.1) / 1000 * ob
    vb = num(base.get("ml"), 50)
    nb = per_ml * vb
    reacted = min(na, nb)
    dh = 57.1 if ka is None and kb is None else 55.2
    total_ml = num(acid.get("ml"), 25) + vb + extra_ml
    q = reacted * dh * 1000
    return {"acid_mol": na, "base_mol": nb, "reacted_mol": reacted, "v_eq_ml": na / per_ml if per_ml else None,
            "pH": ph_at(acid, base, vb, extra_ml), "heat_J": q, "dT": q / (total_ml * 4.18)}


def chemistry(g):
    acid = next((n["params"] for n in g["nodes"] if n["type"] == "acid"), None)
    base = next((n["params"] for n in g["nodes"] if n["type"] == "base"), None)
    if not acid or not base:
        raise GraphError("Add an acid and a base.")
    water = sum(num(n["params"].get("ml")) for n in g["nodes"] if n["type"] == "water")
    r = neutralization(acid, base, water)
    nums = {"Acid H+": f'{r["acid_mol"] * 1000:.3f} mmol', "Base OH-": f'{r["base_mol"] * 1000:.3f} mmol',
            "Base needed": f'{r["v_eq_ml"]:.2f} mL' if r["v_eq_ml"] else "-", "Final pH": f'{r["pH"]:.2f}',
            "Heat released": f'{r["heat_J"]:.1f} J', "Temperature rise": f'{r["dT"]:.2f} C'}
    steps = [f'The acid holds {r["acid_mol"] * 1000:.3f} mmol of H+ ions.',
             f'Each OH- from the base removes one H+, forming water. You add {r["base_mol"] * 1000:.3f} mmol of OH-.',
             f'{r["reacted_mol"] * 1000:.3f} mmol react, so the final pH is {r["pH"]:.2f}.',
             f'Neutralisation releases heat: about {r["heat_J"]:.1f} J, warming the mix by {r["dT"]:.2f} C.']
    warns = [] if r["base_mol"] >= r["acid_mol"] else ["Not enough base to reach the equivalence point."]
    return {"numbers": nums, "steps": steps, "warnings": warns, "computed": r}


# ---------------- physics ----------------
def physics(g):
    m = next((n["params"] for n in g["nodes"] if n["type"] == "mass"), None)
    s = next((n["params"] for n in g["nodes"] if n["type"] == "spring"), None)
    gr = next((n["params"] for n in g["nodes"] if n["type"] == "gravity"), {"g": 9.81})
    if not m or not s:
        raise GraphError("Add a mass hanging from a spring.")
    M, k, gv = max(num(m.get("kg"), 0.5), 1e-3), max(num(s.get("k"), 20), 1e-3), num(gr.get("g"), 9.81)
    T = 2 * math.pi * math.sqrt(M / k)
    return {"numbers": {"Period": f"{T:.3f} s", "Frequency": f"{1 / T:.3f} Hz", "Rest stretch": f"{M * gv / k * 100:.1f} cm"},
            "steps": [f"Period T = 2 pi sqrt(m / k) = 2 pi sqrt({M:g} / {k:g}) = {T:.3f} s.",
                      f"Gravity sets where it rests (stretch m g / k = {M * gv / k * 100:.1f} cm) but not how fast it bounces.",
                      "Energy swaps between motion and the spring, and damping slowly removes it."],
            "warnings": [], "computed": {"T": T}}


# ---------------- finance ----------------
def emi(P, annual_pct, months):
    r = annual_pct / 12 / 100
    if months <= 0:
        return 0.0
    if r == 0:
        return P / months
    f = (1 + r) ** months
    return P * r * f / (f - 1)


def compound(P, annual_pct, years, per_year=1):
    return P * (1 + annual_pct / 100 / per_year) ** (per_year * years)


def npv(flows, pct):
    return sum(c / (1 + pct / 100) ** t for t, c in enumerate(flows))


def finance(g):
    by = {}
    for n in g["nodes"]:
        by.setdefault(n["type"], n["params"])
    P, R, Y = num(by.get("principal", {}).get("amount"), 100000), num(by.get("rate", {}).get("pct"), 10), int(num(by.get("time", {}).get("years"), 5))
    nums, steps, comp = {}, [], {}
    if "emi" in by:
        e = emi(P, R, Y * 12)
        comp["emi"] = e
        nums.update({"EMI": f"Rs {e:,.0f}", "Total paid": f"Rs {e * Y * 12:,.0f}", "Total interest": f"Rs {e * Y * 12 - P:,.0f}"})
        r = R / 1200
        steps += [f"Monthly rate r = {R:g}% / 12 = {r:.5f}, months n = {Y * 12}.",
                  f"EMI = P r (1 + r)^n / ((1 + r)^n - 1) = Rs {e:,.2f}.",
                  "Early EMIs are mostly interest because the balance is still large. Later ones are mostly principal."]
    if "compound" in by:
        m = int(num(by["compound"].get("perYear"), 1)) or 1
        A = compound(P, R, Y, m)
        comp["amount"] = A
        nums["Amount after compounding"] = f"Rs {A:,.0f}"
        steps.append(f"A = P (1 + r / m)^(m t) = Rs {A:,.0f} after {Y} years.")
    if "npv" in by:
        flows = [num(x) for x in str(by.get("cashflow", {}).get("flows", "")).replace(",", " ").split() if x.strip()]
        v = npv(flows, num(by["npv"].get("pct"), 10))
        comp["npv"] = v
        nums["NPV"] = f"Rs {v:,.0f}"
        steps.append(f"Each cash flow is divided by (1 + d)^t to get its value today. They add up to Rs {v:,.0f}.")
    if not steps:
        raise GraphError("Add an EMI, Compound interest or NPV block.")
    return {"numbers": nums, "steps": steps, "warnings": [], "computed": comp}


# ---------------- law ----------------
CLAIM_YEARS = {"money_lent": 3, "contract": 3, "property": 12, "general": 3}


def add_years(d: date, y: int) -> date:
    try:
        return d.replace(year=d.year + y)
    except ValueError:
        return d.replace(year=d.year + y, day=28)


def law(g):
    by = {}
    for n in g["nodes"]:
        by.setdefault(n["type"], n["params"])
    claim = by.get("clause", {}).get("claim", "money_lent")
    dl = by.get("deadline", {})
    try:
        start = date.fromisoformat(str(dl.get("start") or by.get("facts", {}).get("on")))
    except ValueError:
        raise GraphError("Add a start date for the limitation period.")
    if claim == "cheque":
        end = start + timedelta(days=30)
        steps = ["Section 138 of the Negotiable Instruments Act: send a written demand within 30 days of learning the cheque bounced.",
                 "The drawer then has 15 days from receiving the notice to pay.",
                 "If not paid, the complaint can be filed within one month after those 15 days end."]
    else:
        yrs = CLAIM_YEARS.get(claim, 3)
        end = add_years(start, yrs)
        steps = [f"The Limitation Act, 1963 gives {yrs} years for this kind of claim, counted from {start.isoformat()}.",
                 "A written acknowledgment (section 18) or part payment (section 19) before expiry starts a fresh period.",
                 "Sending a legal notice by itself does not stop the clock."]
    nums = {"Time starts": start.isoformat(), "Deadline": end.isoformat()}
    warns = []
    comp = {"deadline": end.isoformat()}
    if dl.get("fileOn") and claim != "cheque":
        try:
            f = date.fromisoformat(str(dl["fileOn"]))
            comp["in_time"] = f <= end
            nums["Planned filing"] = f.isoformat()
            if f > end:
                warns.append("The planned filing date is after the limitation deadline.")
        except ValueError:
            pass
    nt = by.get("notice")
    if nt:
        need = {"parties": "names and addresses", "facts": "facts with dates", "basis": "legal basis", "demand": "clear demand",
                "time": "time to comply", "signed": "date and signature"}
        miss = [v for k, v in need.items() if nt.get(k) in (False, "false", 0, None)]
        comp["missing"] = miss
        if miss:
            warns.append("Notice is missing: " + ", ".join(miss) + ".")
    steps.append("This is general information, not legal advice.")
    return {"numbers": nums, "steps": steps, "warnings": warns, "computed": comp}


def generic(g):
    kinds = sorted({n["type"] for n in g["nodes"]})
    tips = {"coding": "Blocks run in wire order. Watch the variables table change at each step.",
            "math": "The plot redraws as you move the sliders. Look at where the curve peaks and crosses zero.",
            "ai": "Read the confusion matrix: precision is about false alarms, recall is about missed cases."}
    return {"numbers": {"Parts": ", ".join(kinds)}, "steps": [tips.get(g["field"], "Step through the run to see each change.")],
            "warnings": [], "computed": {}}


SIMS = {"electronics": electronics, "electrical": electrical, "chemistry": chemistry, "physics": physics,
        "finance": finance, "law": law}

WHAT_IF = {
    "electronics": ["What if you double the resistor value?", "What if you use a 5 V battery instead?"],
    "electrical": ["What if the fuse rating were halved?", "What if the transformer had twice the secondary turns?"],
    "chemistry": ["What if the acid were twice as concentrated?", "What if you used a weak acid like acetic acid?"],
    "physics": ["What if the mass were four times heavier?", "What if the spring were twice as stiff?"],
    "finance": ["What if the loan ran for 10 years instead?", "What if the rate dropped by 1%?"],
    "law": ["What if the debtor acknowledged the debt in writing last year?", "What if the notice left out the demand?"],
    "coding": ["What if the loop ran to 10?", "What if you printed inside the loop?"],
    "math": ["What if you doubled b?", "What if a were negative?"],
    "ai": ["What if you lowered the threshold to 0.3?", "What if fraud were only 2% of rows?"],
}

SYSTEM = ("You explain a learner's virtual experiment in plain, friendly English. Use ONLY the numbers in the facts. "
          "Never invent new numbers. Keep units and chemical formulas exactly as written in the facts (V, mA, mW, HCl, NaOH, Rs). "
          "Short sentences, no em dashes. Return JSON with keys: "
          "summary (one sentence), steps (3 to 6 short strings, in order of what happens), what_if (exactly 2 questions the learner can try on the canvas).")


def _clean(s):
    return str(s).replace("\u2014", ", ").replace("\u2013", "-").strip()


def run(graph: dict) -> dict:
    g = validate(graph)
    if not g["nodes"]:
        raise GraphError("The canvas is empty.")
    res = SIMS.get(g["field"], generic)(g)
    out = {"field": g["field"], "numbers": res["numbers"], "steps": res["steps"], "warnings": res["warnings"],
           "computed": res["computed"], "what_if": WHAT_IF.get(g["field"], []), "source": "rules",
           "summary": res["steps"][0] if res["steps"] else ""}
    if config.llm_ready():
        facts = {"field": g["field"], "parts": [{"type": n["type"], "params": n["params"]} for n in g["nodes"]],
                 "computed": res["numbers"], "warnings": res["warnings"], "reference_steps": res["steps"]}
        ans = llm.complete_json(SYSTEM, json.dumps(facts)[:6000])
        if isinstance(ans, dict) and isinstance(ans.get("steps"), list) and ans["steps"]:
            out["steps"] = [_clean(s) for s in ans["steps"][:6]]
            out["summary"] = _clean(ans.get("summary", out["summary"]))
            if isinstance(ans.get("what_if"), list) and ans["what_if"]:
                out["what_if"] = [_clean(s) for s in ans["what_if"][:2]]
            out["source"] = "llm"
    return out
