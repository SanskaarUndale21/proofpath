"""Interactive skill challenge: build it, order the flow, predict then run, fix it, explain it.

No multiple choice. Every task is generated per session from a seed (session id + task id), so the
numbers differ for every learner and answers cannot be shared. The learner sends what they BUILT
(a graph, an order, a number, a tapped line and its fix, a written answer). The server re-runs the
simulation or the check itself and never trusts a verdict from the phone.

Adaptivity (same idea as assess.py, on a 1..4 difficulty scale):
- start at difficulty 2 on the target role's top skills,
- full pass (score >= 0.75): next task for that skill is one step harder,
- miss (score < 0.4): one step easier, and the next task uses a different task type,
- partial: same difficulty, different type,
- a skill is settled when it is bracketed (pass at d and miss at d+1), passed at 4, missed at 1,
  has 3 tasks, or runs out of tasks. Stop when every skill is settled or after MAX_TASKS.

Level shown by an attempt: d for a full pass, d - 1 for partial, d - 2 for a miss (floor 0).
A skill's level is the best level shown. The WHY quotes the attempt that set it.
"""
import math
import random
import re
import uuid
from datetime import date, timedelta

from . import canvas, data, db

MAX_TASKS = 8
PER_SKILL = 3
TOP_SKILLS = 3
PASS, PARTIAL = 0.75, 0.4
KINDS = ("build", "flow", "order", "predict", "fix", "explain")
MIN_MS = {"build": 8000, "flow": 8000, "order": 5000, "predict": 3000, "fix": 4000, "explain": 15000}
LANGS = ("en", "hi", "kn")
FIELD_NAMES = {"software": "Software and IT", "ece": "Electronics and Communication", "electrical": "Electrical",
               "chemical": "Chemical Engineering", "math": "Mathematics", "ai": "AI Engineering",
               "finance": "Finance", "law": "Law"}


def H(en, hi, kn):
    return {"en": en, "hi": hi, "kn": kn}


def F(_h, **kw):
    return {k: v.format(**kw) for k, v in _h.items()}


def _loc(obj, lang):
    """Resolve every {en, hi, kn} dict to one language, recursively."""
    if isinstance(obj, dict):
        if set(obj) == set(LANGS):
            return obj.get(lang) or obj["en"]
        return {k: _loc(v, lang) for k, v in obj.items()}
    if isinstance(obj, list):
        return [_loc(v, lang) for v in obj]
    return obj


def fmt(x, places=2):
    if abs(x - round(x)) < 1e-9:
        return str(int(round(x)))
    return f"{x:.{places}f}".rstrip("0").rstrip(".")


def rs(x):
    return "Rs " + f"{round(x):,}"


BANK = {}


def task(tid, field, skill, kind, d, title, skills=None):
    def deco(gen):
        BANK[tid] = {"id": tid, "field": field, "skill_id": skill, "skills": skills or [skill], "kind": kind,
                     "d": d, "title": title, "gen": gen}
        return gen
    return deco


# ============================================================================
# shared graders
# ============================================================================
def C(ok, h):
    """One explainable check line: did it pass, and what was checked."""
    return {"ok": bool(ok), "text": h}


def grade_predict(ans, sec):
    """Tolerance check. Full inside tol, half inside 2.5 x tol."""
    steps = sec.get("steps", [])
    if sec.get("date"):
        k = date.fromisoformat(sec["date"])
        try:
            g = date.fromisoformat(str(ans.get("value", "")).strip()[:10])
        except ValueError:
            return 0.0, H("No valid date given.", "कोई सही तारीख़ नहीं दी।", "ಸರಿಯಾದ ದಿನಾಂಕ ನೀಡಿಲ್ಲ."), \
                {"answer": sec["date"], "you": ans.get("value"), "steps": steps, "checks": [C(False, H("A date was entered", "तारीख़ डाली गई", "ದಿನಾಂಕ ನಮೂದಿಸಲಾಗಿದೆ"))]}
        off = abs((g - k).days)
        s = 1.0 if off <= sec.get("tol_days", 1) else 0.5 if off <= 31 else 0.0
        why = F(H("You said {g}, the right date is {k} ({o} days apart).", "आपने {g} कहा, सही तारीख़ {k} है ({o} दिन का अंतर)।",
                  "ನೀವು {g} ಹೇಳಿದಿರಿ, ಸರಿಯಾದ ದಿನಾಂಕ {k} ({o} ದಿನಗಳ ಅಂತರ)."), g=g.isoformat(), k=k.isoformat(), o=off)
        checks = [C(off <= 1, H("Exact date (within 1 day)", "सटीक तारीख़ (1 दिन के भीतर)", "ನಿಖರ ದಿನಾಂಕ (1 ದಿನದೊಳಗೆ)")),
                  C(off <= 31, H("Right period (within a month)", "सही अवधि (एक महीने के भीतर)", "ಸರಿಯಾದ ಅವಧಿ (ಒಂದು ತಿಂಗಳೊಳಗೆ)"))]
        return s, why, {"answer": sec["date"], "you": g.isoformat(), "steps": steps, "checks": checks}
    k, unit = sec["answer"], sec.get("unit", "")
    try:
        g = float(str(ans.get("value", "")).replace(",", "").strip())
    except ValueError:
        return 0.0, H("No number given.", "कोई संख्या नहीं दी।", "ಯಾವುದೇ ಸಂಖ್ಯೆ ನೀಡಿಲ್ಲ."), \
            {"answer": k, "unit": unit, "steps": steps, "checks": [C(False, H("A number was entered", "संख्या डाली गई", "ಸಂಖ್ಯೆ ನಮೂದಿಸಲಾಗಿದೆ"))]}
    a, r = sec.get("tol", (0.01, 0.01))
    band = max(a, r * abs(k)) + 1e-9
    err = abs(g - k)
    s = 1.0 if err <= band else 0.5 if err <= 2.5 * band else 0.0
    why = F(H("You predicted {g} {u}, the run gives {k} {u}.", "आपका अनुमान {g} {u}, नतीजा {k} {u}।", "ನಿಮ್ಮ ಊಹೆ {g} {u}, ಫಲಿತಾಂಶ {k} {u}."),
            g=fmt(g, 3), k=fmt(k, 3), u=unit)
    tol_txt = fmt(band, 3)
    checks = [C(err <= band, F(H("Within the allowed margin (+/- {t})", "तय सीमा के भीतर (+/- {t})", "ಅನುಮತಿಸಿದ ಅಂತರದೊಳಗೆ (+/- {t})"), t=tol_txt)),
              C(err <= 2.5 * band, H("Close: right method, small slip", "क़रीब: तरीका सही, छोटी चूक", "ಹತ್ತಿರ: ವಿಧಾನ ಸರಿ, ಸಣ್ಣ ತಪ್ಪು"))]
    return s, why, {"answer": k, "you": g, "unit": unit, "steps": steps, "viz": sec.get("viz"), "checks": checks}


def grade_order(ans, sec):
    want = sec["order"]
    got = [x for x in ans.get("order", []) if x in want]
    if sorted(got) != sorted(want):
        return 0.0, H("Not every step was placed.", "हर चरण नहीं लगाया गया।", "ಎಲ್ಲ ಹಂತಗಳನ್ನು ಇಡಲಾಗಿಲ್ಲ."), \
            {"right_place": [], "checks": [C(False, H("All steps placed", "सभी चरण लगाए", "ಎಲ್ಲ ಹಂತಗಳನ್ನು ಇಡಲಾಗಿದೆ"))]}
    pos = {x: i for i, x in enumerate(got)}
    pairs = [(want[i], want[j]) for i in range(len(want)) for j in range(i + 1, len(want))]
    ok = sum(pos[a] < pos[b] for a, b in pairs)
    p = ok / len(pairs)
    s = 1.0 if p == 1 else round(max(0.0, 2 * p - 1) * 0.85, 2)
    right = [x for i, x in enumerate(got) if want[i] == x]
    why = F(H("{ok} of {n} step pairs in the right order, {r} of {m} steps in the exact spot.",
              "{n} में से {ok} चरण-जोड़े सही क्रम में, {m} में से {r} चरण ठीक जगह पर।",
              "{n} ರಲ್ಲಿ {ok} ಹಂತ-ಜೋಡಿಗಳು ಸರಿಯಾದ ಕ್ರಮದಲ್ಲಿ, {m} ರಲ್ಲಿ {r} ಹಂತಗಳು ಸರಿಯಾದ ಸ್ಥಳದಲ್ಲಿ."), ok=ok, n=len(pairs), r=len(right), m=len(want))
    checks = [C(True, H("All steps placed", "सभी चरण लगाए", "ಎಲ್ಲ ಹಂತಗಳನ್ನು ಇಡಲಾಗಿದೆ")),
              C(pos[want[0]] == 0, H("Right first step", "पहला चरण सही", "ಮೊದಲ ಹಂತ ಸರಿ")),
              C(pos[want[-1]] == len(want) - 1, H("Right last step", "आख़िरी चरण सही", "ಕೊನೆಯ ಹಂತ ಸರಿ")),
              C(p == 1, H("Every step before the ones that depend on it", "हर चरण अपने पर निर्भर चरणों से पहले", "ಪ್ರತಿ ಹಂತ ಅದನ್ನು ಅವಲಂಬಿಸಿದ ಹಂತಗಳ ಮುಂಚೆ"))]
    return s, why, {"right_place": right, "checks": checks}


def grade_flow(ans, sec):
    req = {(a, b, c or "") for a, b, c in sec["edges"]}
    got = set()
    for e in ans.get("edges", [])[:60]:
        if not isinstance(e, dict):
            continue
        br = str(e.get("branch") or "")
        br = br if br in ("yes", "no") else ""
        got.add((str(e.get("source")), str(e.get("target")), br))
    hits = req & got
    wrong = got - req
    s = round(max(0.0, min(1.0, (len(hits) - 0.5 * len(wrong)) / len(req))), 2)
    branches = [x for x in req if x[2]]
    bhit = [x for x in branches if x in got]
    why = F(H("{h} of {n} links right, {w} wrong links. Decision branches right: {b} of {bn}.",
              "{n} में से {h} कड़ियाँ सही, {w} गलत कड़ियाँ। निर्णय की शाखाएँ सही: {bn} में से {b}।",
              "{n} ರಲ್ಲಿ {h} ಕೊಂಡಿಗಳು ಸರಿ, {w} ತಪ್ಪು ಕೊಂಡಿಗಳು. ನಿರ್ಧಾರ ಶಾಖೆಗಳು ಸರಿ: {bn} ರಲ್ಲಿ {b}."),
            h=len(hits), n=len(req), w=len(wrong), b=len(bhit), bn=len(branches))
    checks = [C(len(hits) == len(req), H("Every needed link is there", "हर ज़रूरी कड़ी मौजूद", "ಅಗತ್ಯವಿರುವ ಪ್ರತಿ ಕೊಂಡಿ ಇದೆ")),
              C(len(bhit) == len(branches), H("Yes and no branches go the right way", "हाँ और ना की शाखाएँ सही दिशा में", "ಹೌದು ಮತ್ತು ಇಲ್ಲ ಶಾಖೆಗಳು ಸರಿಯಾದ ದಿಕ್ಕಿನಲ್ಲಿ")),
              C(not wrong, H("No wrong links", "कोई गलत कड़ी नहीं", "ಯಾವುದೇ ತಪ್ಪು ಕೊಂಡಿ ಇಲ್ಲ"))]
    return s, why, {"right": [list(x) for x in hits], "wrong": [list(x) for x in wrong], "checks": checks}


def _num(text):
    t = str(text).replace(",", "").replace("Rs", "").replace("\u20b9", "")
    m = re.search(r"-?\d+(?:\.\d+)?", t)
    return float(m.group(0)) if m else None


def grade_fix(ans, sec):
    line = ans.get("line")
    fix = str(ans.get("fix", ""))[:400]
    c_line = H("Tapped the faulty line", "गलत लाइन पर टैप किया", "ತಪ್ಪು ಸಾಲನ್ನು ಟ್ಯಾಪ್ ಮಾಡಲಾಗಿದೆ")
    c_fix = H("The fix is right", "सुधार सही है", "ಸರಿಪಡಿಸುವಿಕೆ ಸರಿ")
    if line != sec["line"]:
        return 0.0, H("The tapped line was not the faulty one.", "टैप की गई लाइन गलत वाली नहीं थी।", "ಟ್ಯಾಪ್ ಮಾಡಿದ ಸಾಲು ತಪ್ಪಾದದ್ದಲ್ಲ."), \
            {"line": None, "checks": [C(False, c_line), C(False, c_fix)]}
    ok = False
    if "num" in sec:
        g = _num(fix)
        allowed = sec["num"] if isinstance(sec["num"], list) else [sec["num"]]
        ok = g is not None and any(abs(g - v) <= max(sec.get("tol", 0.0), 1e-9) for v in allowed)
    elif "re" in sec:
        norm = re.sub(r"\s+", " ", fix.strip().lower())
        ok = any(re.search(p, norm) for p in sec["re"])
    elif "kw_any" in sec:
        low = fix.lower()
        ok = len(low.split()) >= 4 and any(k in low for k in sec["kw_any"]) and not any(k in low for k in sec.get("kw_none", []))
    s = 1.0 if ok else 0.5
    why = H("Found the faulty line and the fix is right.", "गलत लाइन ढूँढी और सुधार सही है।", "ತಪ್ಪು ಸಾಲು ಕಂಡುಹಿಡಿದು ಸರಿಯಾಗಿ ಸರಿಪಡಿಸಲಾಗಿದೆ.") if ok else \
        H("Found the faulty line, but the fix is not right yet.", "गलत लाइन ढूँढी, पर सुधार अभी सही नहीं।", "ತಪ್ಪು ಸಾಲು ಕಂಡುಹಿಡಿಯಲಾಗಿದೆ, ಆದರೆ ಸರಿಪಡಿಸುವಿಕೆ ಇನ್ನೂ ಸರಿಯಿಲ್ಲ.")
    return s, why, {"line": sec["line"], "fix_ok": ok, "hint": sec.get("hint", ""), "checks": [C(True, c_line), C(ok, c_fix)]}


# ============================================================================
# canvas helpers for build tasks
# ============================================================================
def N(nid, typ, x, y, **params):
    return {"id": nid, "type": typ, "x": x, "y": y, "params": params}


def E(s, sh, t, th):
    return {"source": s, "sourceHandle": sh, "target": t, "targetHandle": th}


TRAY_LIMIT = 4


def rebuild(ans, sec):
    """Learner graph -> trusted graph. Scaffold nodes keep their type and locked params; only knob
    params change, clamped to the knob range. Extra nodes must come from the tray."""
    scaffold = {n["id"]: n for n in sec["nodes"]}
    knobs = {(k["node"], k["param"]): k for k in sec.get("knobs", [])}
    tray = sec.get("tray", [])
    out, extra = [], 0
    sent = {str(n.get("id")): n for n in (ans.get("nodes") or [])[:40] if isinstance(n, dict)}
    for nid, base in scaffold.items():
        p = dict(base["params"])
        got = (sent.get(nid) or {}).get("params") or {}
        for (kn, kp), k in knobs.items():
            if kn == nid and kp in got:
                v = canvas.num(got[kp], p.get(kp, k["min"]))
                v = min(k["max"], max(k["min"], v))
                p[kp] = round(v / k["step"]) * k["step"] if k.get("snap") else v
        out.append({"id": nid, "type": base["type"], "params": p})
    for nid, n in sent.items():
        if nid in scaffold or extra >= TRAY_LIMIT:
            continue
        ti = n.get("tray")
        if not isinstance(ti, int) or not 0 <= ti < len(tray):
            continue
        out.append({"id": nid[:32], "type": tray[ti]["type"], "params": dict(tray[ti].get("params", {}))})
        extra += 1
    ids = {n["id"] for n in out}
    handles = {n["id"]: set(canvas.TERMS.get(n["type"], ())) | {"in", "out", "i1", "i2", "a", "b", "p", "n", "g"} for n in out}
    edges = [dict(e) for e in sec.get("edges", [])]
    if sec.get("wire"):
        for e in (ans.get("edges") or [])[:60]:
            if not isinstance(e, dict):
                continue
            s, t = str(e.get("source", "")), str(e.get("target", ""))
            sh, th = str(e.get("sourceHandle") or ""), str(e.get("targetHandle") or "")
            if s in ids and t in ids and s != t and sh in handles[s] and th in handles[t]:
                edges.append({"source": s, "target": t, "sourceHandle": sh, "targetHandle": th})
    return out, edges


def runs_factor(runs):
    if runs <= 3:
        return 1.0, ""
    if runs <= 6:
        return 0.85, f" Took {runs} runs, so a small cut."
    return 0.7, f" Took {runs} runs, so trial and error cut the score."


def logic_table(nodes, edges, fn):
    by = {n["id"]: n for n in nodes}

    def input_of(nid, h):
        for e in edges:
            if e["target"] == nid and e["targetHandle"] == h:
                return e["source"]
            if e["source"] == nid and e["sourceHandle"] == h:
                return e["target"]
        return None

    sw = [n for n in nodes if n["type"] == "switch"][:4]
    led = next((n for n in nodes if n["type"] == "led"), None)
    rows = []
    for m in range(1 << len(sw)):
        st = {s["id"]: bool(m >> (len(sw) - 1 - i) & 1) for i, s in enumerate(sw)}
        val = {}

        def get(nid, depth=0):
            if nid is None or depth > 30:
                return 0
            if nid in val:
                return val[nid]
            n, r = by[nid], 0
            t = n["type"]
            if t == "switch":
                r = 1 if st.get(nid) else 0
            elif t == "battery":
                r = 1
            elif t == "and":
                r = get(input_of(nid, "i1"), depth + 1) & get(input_of(nid, "i2"), depth + 1)
            elif t == "or":
                r = get(input_of(nid, "i1"), depth + 1) | get(input_of(nid, "i2"), depth + 1)
            elif t == "not":
                r = 0 if get(input_of(nid, "i1"), depth + 1) else 1
            elif t in ("led", "resistor"):
                r = get(input_of(nid, "a"), depth + 1)
            val[nid] = r
            return r
        for n in nodes:
            get(n["id"])
        ins = [int(st[s["id"]]) for s in sw]
        rows.append((ins, val.get(led["id"], 0) if led else 0, int(fn(*ins)) if len(ins) == 2 else 0))
    return rows


# ============================================================================
# BUILD tasks (canvas). Each has its own server-side check.
# ============================================================================
LED_VF = {"red": 2.0, "green": 2.2, "yellow": 2.1}


@task("B_E1", "ece", "S33", "build", 2, H("Light the LED safely", "LED को सुरक्षित रूप से जलाइए", "LED ಅನ್ನು ಸುರಕ್ಷಿತವಾಗಿ ಬೆಳಗಿಸಿ"))
def _(r):
    V, col = r.choice([5, 9, 12]), r.choice(["red", "green", "yellow"])
    nodes = [N("bat", "battery", 0, 0, volts=V), N("r1", "resistor", 240, 0, ohms=100),
             N("led1", "led", 120, 150, color=col, vf=LED_VF[col], maxmA=20)]
    knobs = [{"node": "r1", "param": "ohms", "label": "Resistance", "min": 10, "max": 2000, "step": 10, "unit": "ohm"}]
    goal = {"metric": "ledmA", "lo": 10, "hi": 20, "unit": "mA", "label": "LED current"}
    prompt = F(H("Wire the {V} V battery, the resistor and the {c} LED into one loop. Set the resistor so the LED runs at 10 to 20 mA. The LED + side must face the battery + side. Press Run to test.",
                 "{V} V बैटरी, रेज़िस्टर और {c} LED को एक लूप में जोड़िए। रेज़िस्टर ऐसा रखिए कि LED में 10 से 20 mA चले। LED का + सिरा बैटरी के + की ओर हो। जाँचने के लिए Run दबाइए।",
                 "{V} V ಬ್ಯಾಟರಿ, ರೆಸಿಸ್ಟರ್ ಮತ್ತು {c} LED ಅನ್ನು ಒಂದು ಲೂಪ್‌ನಲ್ಲಿ ಜೋಡಿಸಿ. LED ನಲ್ಲಿ 10 ರಿಂದ 20 mA ಹರಿಯುವಂತೆ ರೆಸಿಸ್ಟರ್ ಹೊಂದಿಸಿ. LED ನ + ತುದಿ ಬ್ಯಾಟರಿಯ + ಕಡೆ ಇರಲಿ. ಪರೀಕ್ಷಿಸಲು Run ಒತ್ತಿ."), V=V, c=col)
    body = {"canvas": "electronics", "nodes": nodes, "edges": [], "wire": True, "knobs": knobs, "tray": [], "goal": goal}
    return {"prompt": prompt, "body": body}, {"check": "led", **body}


@task("B_E2", "ece", "S33", "build", 3, H("Two LEDs in series", "सीरीज़ में दो LED", "ಸರಣಿಯಲ್ಲಿ ಎರಡು LED"))
def _(r):
    V = r.choice([9, 12])
    nodes = [N("bat", "battery", 0, 0, volts=V), N("r1", "resistor", 250, 0, ohms=100),
             N("led1", "led", 0, 160, color="red", vf=2.0, maxmA=20), N("led2", "led", 250, 160, color="green", vf=2.2, maxmA=20)]
    knobs = [{"node": "r1", "param": "ohms", "label": "Resistance", "min": 10, "max": 2000, "step": 10, "unit": "ohm"}]
    goal = {"metric": "ledmA", "lo": 12, "hi": 18, "unit": "mA", "label": "LED current"}
    prompt = F(H("Run a red and a green LED in series from {V} V with one resistor. Both must glow at 12 to 18 mA. Wire it and pick the resistor.",
                 "{V} V से एक रेज़िस्टर के साथ लाल और हरी LED को सीरीज़ में चलाइए। दोनों में 12 से 18 mA हो। वायर कीजिए और रेज़िस्टर चुनिए।",
                 "{V} V ನಿಂದ ಒಂದೇ ರೆಸಿಸ್ಟರ್ ಜೊತೆ ಕೆಂಪು ಮತ್ತು ಹಸಿರು LED ಅನ್ನು ಸರಣಿಯಲ್ಲಿ ನಡೆಸಿ. ಎರಡರಲ್ಲೂ 12 ರಿಂದ 18 mA ಇರಲಿ. ವೈರ್ ಮಾಡಿ ಮತ್ತು ರೆಸಿಸ್ಟರ್ ಆರಿಸಿ."), V=V)
    body = {"canvas": "electronics", "nodes": nodes, "edges": [], "wire": True, "knobs": knobs, "tray": [], "goal": goal}
    return {"prompt": prompt, "body": body}, {"check": "led", **body}


def check_led(nodes, edges, sec):
    try:
        parts = canvas.solve_circuit(nodes, edges)
    except canvas.GraphError as e:
        return 0.0, str(e), {}
    bat = next(n for n in nodes if n["type"] == "battery")
    leds = [n for n in nodes if n["type"] == "led"]
    mA = [parts[n["id"]]["i"] * 1000 for n in leds]
    I = abs(parts[bat["id"]]["i"])
    R = next(n["params"]["ohms"] for n in nodes if n["type"] == "resistor")
    g = sec["goal"]
    m = {"ledmA": round(min(mA), 2), "battery_A": round(I, 4), "ohms": R}
    if I > 2:
        return 0.0, "Short circuit: the battery current is over 2 A.", m
    if all(g["lo"] <= x <= g["hi"] for x in mA):
        return 1.0, f"Built a working LED circuit: {fmt(min(mA), 1)} mA from {fmt(bat['params']['volts'])} V with {fmt(R)} ohm.", m
    if all(x > 1 for x in mA):
        side = "too bright, it will overheat" if max(mA) > g["hi"] else "too dim"
        return 0.4, f"The LED lights at {fmt(min(mA), 1)} mA, but that is {side}. Target {g['lo']} to {g['hi']} mA.", m
    return 0.0, "No current through the LED. Check the loop is closed and the LED + faces battery +.", m


LOGIC = {"or": (lambda a, b: a or b, H("LED on when door A OR door B is open", "दरवाज़ा A या दरवाज़ा B खुला हो तो LED जले", "ಬಾಗಿಲು A ಅಥವಾ ಬಾಗಿಲು B ತೆರೆದಿದ್ದರೆ LED ಬೆಳಗಲಿ")),
         "and": (lambda a, b: a and b, H("LED on only when switch A AND switch B are both on", "LED तभी जले जब स्विच A और स्विच B दोनों ऑन हों", "ಸ್ವಿಚ್ A ಮತ್ತು ಸ್ವಿಚ್ B ಎರಡೂ ಆನ್ ಇದ್ದಾಗ ಮಾತ್ರ LED ಬೆಳಗಲಿ")),
         "andnot": (lambda a, b: a and not b, H("LED on when A is on and B is off (machine runs only when the guard is closed)", "LED तब जले जब A ऑन और B ऑफ़ हो (गार्ड बंद होने पर ही मशीन चले)", "A ಆನ್ ಮತ್ತು B ಆಫ್ ಇದ್ದಾಗ LED ಬೆಳಗಲಿ (ಗಾರ್ಡ್ ಮುಚ್ಚಿದಾಗ ಮಾತ್ರ ಯಂತ್ರ ಓಡಲಿ)"))}


def _logic_task(key):
    def gen(r):
        nodes = [N("sa", "switch", 0, 0, closed=False, label="A"), N("sb", "switch", 0, 130, closed=False, label="B"),
                 N("led1", "led", 330, 65, color="red", vf=2.0, maxmA=20)]
        tray = [{"type": "and", "label": "AND gate"}, {"type": "or", "label": "OR gate"}, {"type": "not", "label": "NOT gate"}]
        r.shuffle(tray)
        goal = {"metric": "truth", "label": "Truth table"}
        prompt = {k: v + {"en": ". Add gates from the tray, wire switches to gate inputs and the gate output to the LED.",
                          "hi": "। ट्रे से गेट जोड़िए, स्विच को गेट इनपुट से और गेट आउटपुट को LED से जोड़िए।",
                          "kn": ". ಟ್ರೇಯಿಂದ ಗೇಟ್ ಸೇರಿಸಿ, ಸ್ವಿಚ್‌ಗಳನ್ನು ಗೇಟ್ ಇನ್‌ಪುಟ್‌ಗೆ ಮತ್ತು ಗೇಟ್ ಔಟ್‌ಪುಟ್ ಅನ್ನು LED ಗೆ ಜೋಡಿಸಿ."}[k]
                  for k, v in LOGIC[key][1].items()}
        body = {"canvas": "electronics", "nodes": nodes, "edges": [], "wire": True, "knobs": [], "tray": tray, "goal": goal}
        return {"prompt": prompt, "body": body}, {"check": "logic", "fn": key, **body}
    return gen


task("B_E3", "ece", "S34", "build", 1, H("Door alarm logic", "दरवाज़ा अलार्म लॉजिक", "ಬಾಗಿಲು ಅಲಾರ್ಮ್ ಲಾಜಿಕ್"))(_logic_task("or"))
task("B_E4", "ece", "S34", "build", 2, H("Two key safety logic", "दो चाबी सुरक्षा लॉजिक", "ಎರಡು ಕೀ ಸುರಕ್ಷತಾ ಲಾಜಿಕ್"))(_logic_task("and"))
task("B_E5", "ece", "S34", "build", 3, H("Machine guard interlock", "मशीन गार्ड इंटरलॉक", "ಯಂತ್ರ ಗಾರ್ಡ್ ಇಂಟರ್‌ಲಾಕ್"))(_logic_task("andnot"))


def check_logic(nodes, edges, sec):
    fn = LOGIC[sec["fn"]][0]
    rows = logic_table(nodes, edges, fn)
    match = sum(got == want for _, got, want in rows)
    outs = {got for _, got, _ in rows}
    m = {"rows": [{"in": i, "led": g, "want": w} for i, g, w in rows]}
    if match == len(rows):
        gates = sorted({n["type"].upper() for n in nodes if n["type"] in ("and", "or", "not")})
        return 1.0, f"Built working logic with {' + '.join(gates)}: LED matches all {len(rows)} rows of the truth table.", m
    if match == len(rows) - 1 and len(outs) > 1:
        return 0.3, f"Close: {match} of {len(rows)} truth table rows right.", m
    return 0.0, f"Only {match} of {len(rows)} truth table rows right.", m


@task("B_L1", "electrical", "S42", "build", 3, H("Protect the motor with a fuse", "फ़्यूज़ से मोटर बचाइए", "ಫ್ಯೂಸ್‌ನಿಂದ ಮೋಟಾರ್ ರಕ್ಷಿಸಿ"))
def _(r):
    ns, rated = r.choice([(52, 12), (104, 24)])
    Is = r.choice([1.5, 2.0, 2.5, 3.0, 4.0])
    vs = 230 * ns / 1000
    ohms = round(vs / Is, 2)
    nodes = [N("ac", "ac", 0, 0, vrms=230, hz=50), N("tr", "transformer", 260, 0, np=1000, ns=ns),
             N("fu", "fuse", 0, 160, amps=10), N("mo", "motor", 260, 160, ohms=ohms, ratedV=rated)]
    knobs = [{"node": "fu", "param": "amps", "label": "Fuse rating", "min": 0.25, "max": 20, "step": 0.25, "unit": "A"}]
    goal = {"metric": "fuse", "label": "Fuse protects without blowing"}
    prompt = F(H("The transformer feeds a {R} V motor. Wire the fuse in series between the transformer and the motor, then pick a fuse rating that does not blow in normal running but is no more than double the running current.",
                 "ट्रांसफ़ॉर्मर {R} V मोटर को चलाता है। फ़्यूज़ को ट्रांसफ़ॉर्मर और मोटर के बीच सीरीज़ में जोड़िए, फिर ऐसी रेटिंग चुनिए जो सामान्य चलने पर न उड़े पर चलने वाले करंट के दोगुने से ज़्यादा न हो।",
                 "ಟ್ರಾನ್ಸ್‌ಫಾರ್ಮರ್ {R} V ಮೋಟಾರ್‌ಗೆ ಶಕ್ತಿ ಕೊಡುತ್ತದೆ. ಫ್ಯೂಸ್ ಅನ್ನು ಟ್ರಾನ್ಸ್‌ಫಾರ್ಮರ್ ಮತ್ತು ಮೋಟಾರ್ ನಡುವೆ ಸರಣಿಯಲ್ಲಿ ಜೋಡಿಸಿ, ಸಾಮಾನ್ಯ ಓಟದಲ್ಲಿ ಹಾರದ ಆದರೆ ಓಡುವ ಕರೆಂಟ್‌ನ ಎರಡರಷ್ಟಕ್ಕಿಂತ ಹೆಚ್ಚಿಲ್ಲದ ರೇಟಿಂಗ್ ಆರಿಸಿ."), R=rated)
    body = {"canvas": "electrical", "nodes": nodes, "edges": [E("ac", "p", "tr", "a")], "wire": True, "knobs": knobs, "tray": [], "goal": goal}
    return {"prompt": prompt, "body": body}, {"check": "fuse", **body}


def _reach(edges, start, skip=None):
    seen, q, order = {start}, [start], []
    while q:
        x = q.pop(0)
        for e in edges:
            o = e["target"] if e["source"] == x else e["source"] if e["target"] == x else None
            if o and o not in seen and o != skip:
                seen.add(o)
                order.append(o)
                q.append(o)
    return order


def check_fuse(nodes, edges, sec):
    by = {n["id"]: n for n in nodes}
    order = _reach(edges, "ac")
    if "mo" not in order or "fu" not in order:
        return 0.0, "The fuse or the motor is not wired to the supply.", {}
    if "mo" in _reach(edges, "ac", skip="fu"):
        return 0.1, "The fuse is not in series: current can reach the motor without passing through it.", {}
    tr, mo, fu = by["tr"]["params"], by["mo"]["params"], by["fu"]["params"]
    ratio = tr["ns"] / tr["np"]
    Is = 230 * ratio / mo["ohms"]
    I = Is if "tr" in order and order.index("fu") > order.index("tr") else Is * ratio
    A = fu["amps"]
    m = {"fuse_A": A, "current_A": round(I, 3)}
    if A < I:
        return 0.1, f"The {fmt(A)} A fuse blows at the normal {fmt(I)} A.", m
    if 1.1 * I <= A <= 2 * I:
        return 1.0, f"Wired a fuse in series and sized it right: {fmt(A)} A for a {fmt(I)} A motor.", m
    if A > 2 * I:
        return 0.5, f"The {fmt(A)} A fuse is more than double the {fmt(I)} A running current, so it may not protect the motor.", m
    return 0.5, f"The {fmt(A)} A fuse is too close to the {fmt(I)} A running current and will trip on start-up.", m


@task("B_L2", "electrical", "S40", "build", 2, H("Set the transformer turns", "ट्रांसफ़ॉर्मर के टर्न सेट कीजिए", "ಟ್ರಾನ್ಸ್‌ಫಾರ್ಮರ್ ಸುತ್ತುಗಳನ್ನು ಹೊಂದಿಸಿ"))
def _(r):
    rated = r.choice([12, 24, 48, 110])
    nodes = [N("ac", "ac", 0, 0, vrms=230, hz=50), N("tr", "transformer", 240, 0, np=1000, ns=500),
             N("mo", "motor", 240, 160, ohms=round(rated / 2, 2), ratedV=rated)]
    knobs = [{"node": "tr", "param": "ns", "label": "Secondary turns", "min": 1, "max": 800, "step": 1, "unit": "turns"}]
    edges = [E("ac", "p", "tr", "a"), E("tr", "b", "mo", "a")]
    goal = {"metric": "Vs", "lo": rated * 0.95, "hi": rated * 1.05, "unit": "V", "label": "Motor voltage"}
    prompt = F(H("230 V mains, 1000 primary turns. Set the secondary turns so the {R} V motor gets its rated voltage (within 5%).",
                 "230 V मेन, 1000 प्राइमरी टर्न। सेकेंडरी टर्न ऐसे रखिए कि {R} V मोटर को रेटेड वोल्टेज मिले (5% के भीतर)।",
                 "230 V ಮೇನ್ಸ್, 1000 ಪ್ರೈಮರಿ ಸುತ್ತುಗಳು. {R} V ಮೋಟಾರ್‌ಗೆ ರೇಟೆಡ್ ವೋಲ್ಟೇಜ್ (5% ಒಳಗೆ) ಸಿಗುವಂತೆ ಸೆಕೆಂಡರಿ ಸುತ್ತುಗಳನ್ನು ಹೊಂದಿಸಿ."), R=rated)
    body = {"canvas": "electrical", "nodes": nodes, "edges": edges, "wire": False, "knobs": knobs, "tray": [], "goal": goal}
    return {"prompt": prompt, "body": body}, {"check": "transformer", **body}


def check_transformer(nodes, edges, sec):
    by = {n["id"]: n for n in nodes}
    vs = 230 * by["tr"]["params"]["ns"] / by["tr"]["params"]["np"]
    rated = by["mo"]["params"]["ratedV"]
    err = abs(vs - rated) / rated
    m = {"Vs": round(vs, 2)}
    if err <= 0.05:
        return 1.0, f"Set a {fmt(by['tr']['params']['ns'])} turn secondary: {fmt(vs, 1)} V for a {rated} V motor.", m
    if err <= 0.15:
        return 0.5, f"{fmt(vs, 1)} V is {fmt(err * 100, 0)}% off the {rated} V rating.", m
    return 0.0, f"{fmt(vs, 1)} V is far from the {rated} V rating.", m


@task("B_C1", "chemical", "S44", "build", 2, H("Titrate to neutral", "न्यूट्रल तक टाइट्रेट कीजिए", "ತಟಸ್ಥದವರೆಗೆ ಟೈಟ್ರೇಟ್ ಮಾಡಿ"))
def _(r):
    Ma, Va, Mb = r.choice([0.08, 0.1, 0.12, 0.15]), r.choice([20, 25]), r.choice([0.1, 0.2])
    nodes = [N("acid", "acid", 0, 0, kind="HCl", molar=Ma, ml=Va), N("base", "base", 0, 150, kind="NaOH", molar=Mb, ml=5),
             N("ind", "indicator", 0, 300, kind="Phenolphthalein"), N("bk", "beaker", 260, 150)]
    edges = [E("acid", "out", "bk", "in"), E("base", "out", "bk", "in"), E("ind", "out", "bk", "in")]
    knobs = [{"node": "base", "param": "ml", "label": "NaOH to add", "min": 0, "max": 60, "step": 0.1, "unit": "mL"}]
    goal = {"metric": "pH", "lo": 6.5, "hi": 7.5, "label": "Final pH"}
    prompt = F(H("{Va} mL of {Ma} M HCl is in the beaker. Add just enough {Mb} M NaOH to reach the equivalence point (pH 7). Work out the volume first, then run.",
                 "बीकर में {Ma} M HCl का {Va} mL है। समतुल्य बिंदु (pH 7) तक पहुँचने के लिए ठीक उतना {Mb} M NaOH डालिए। पहले आयतन निकालिए, फिर Run कीजिए।",
                 "ಬೀಕರ್‌ನಲ್ಲಿ {Ma} M HCl ನ {Va} mL ಇದೆ. ಸಮಾನತಾ ಬಿಂದು (pH 7) ತಲುಪಲು ಸರಿಯಾದಷ್ಟು {Mb} M NaOH ಸೇರಿಸಿ. ಮೊದಲು ಪರಿಮಾಣ ಲೆಕ್ಕ ಹಾಕಿ, ನಂತರ Run ಮಾಡಿ."), Va=Va, Ma=fmt(Ma), Mb=fmt(Mb))
    body = {"canvas": "chemistry", "nodes": nodes, "edges": edges, "wire": False, "knobs": knobs, "tray": [], "goal": goal, "hide_eq": True}
    return {"prompt": prompt, "body": body}, {"check": "titrate", **body}


@task("B_C2", "chemical", "S44", "build", 3, H("Weak acid titration", "कमज़ोर अम्ल का टाइट्रेशन", "ದುರ್ಬಲ ಆಮ್ಲ ಟೈಟ್ರೇಷನ್"))
def _(r):
    Ma, Mb = r.choice([0.1, 0.12, 0.15]), r.choice([0.1, 0.2])
    nodes = [N("acid", "acid", 0, 0, kind="CH3COOH", molar=Ma, ml=25), N("base", "base", 0, 150, kind="NaOH", molar=Mb, ml=5),
             N("bk", "beaker", 280, 75)]
    edges = [E("acid", "out", "bk", "in"), E("base", "out", "bk", "in")]
    tray = [{"type": "indicator", "params": {"kind": "Phenolphthalein"}, "label": "Phenolphthalein"},
            {"type": "indicator", "params": {"kind": "Methyl orange"}, "label": "Methyl orange"}]
    r.shuffle(tray)
    knobs = [{"node": "base", "param": "ml", "label": "NaOH to add", "min": 0, "max": 60, "step": 0.1, "unit": "mL"}]
    goal = {"metric": "pH", "label": "Equivalence point"}
    prompt = F(H("25 mL of {Ma} M acetic acid (weak) is titrated with {Mb} M NaOH. Add the indicator that changes colour at this equivalence point, wire it to the beaker, and add exactly enough base.",
                 "{Ma} M एसिटिक अम्ल (कमज़ोर) के 25 mL को {Mb} M NaOH से टाइट्रेट करना है। वह इंडिकेटर जोड़िए जो इस समतुल्य बिंदु पर रंग बदले, उसे बीकर से जोड़िए, और ठीक उतना बेस डालिए।",
                 "{Ma} M ಅಸಿಟಿಕ್ ಆಮ್ಲದ (ದುರ್ಬಲ) 25 mL ಅನ್ನು {Mb} M NaOH ನಿಂದ ಟೈಟ್ರೇಟ್ ಮಾಡಬೇಕು. ಈ ಸಮಾನತಾ ಬಿಂದುವಿನಲ್ಲಿ ಬಣ್ಣ ಬದಲಿಸುವ ಸೂಚಕ ಸೇರಿಸಿ, ಬೀಕರ್‌ಗೆ ಜೋಡಿಸಿ, ಸರಿಯಾದಷ್ಟು ಬೇಸ್ ಸೇರಿಸಿ."), Ma=fmt(Ma), Mb=fmt(Mb))
    body = {"canvas": "chemistry", "nodes": nodes, "edges": edges, "wire": True, "knobs": knobs, "tray": tray, "goal": goal, "hide_eq": True}
    return {"prompt": prompt, "body": body}, {"check": "weak", **body}


def check_titrate(nodes, edges, sec, weak=False):
    acid = next(n["params"] for n in nodes if n["type"] == "acid")
    base = next(n["params"] for n in nodes if n["type"] == "base")
    res = canvas.neutralization(acid, base)
    veq, v = res["v_eq_ml"], base["ml"]
    off = abs(v - veq)
    m = {"pH": round(res["pH"], 2), "ml": v}
    s = 1.0 if off <= 0.3 else 0.5 if off <= 1.0 else 0.0
    why = (f"Reached the equivalence point: {fmt(v, 1)} mL of base, pH {fmt(res['pH'], 2)}." if s == 1 else
           f"Added {fmt(v, 1)} mL, {fmt(off, 1)} mL away from the equivalence point (pH {fmt(res['pH'], 2)}).")
    if not weak:
        return s, why, m
    ind = [n for n in nodes if n["type"] == "indicator" and any(
        {e["source"], e["target"]} == {n["id"], "bk"} for e in edges)]
    good = any(n["params"].get("kind") == "Phenolphthalein" for n in ind)
    total = round(0.6 * s + (0.4 if good else 0), 2)
    why += " Phenolphthalein is right: a weak acid with strong base ends above pH 7." if good else \
        " Indicator is wrong or not wired: the end point is near pH 8.7, so phenolphthalein is needed."
    return total, why, m


@task("B_M1", "math", "S48", "build", 2, H("Fit the curve through two points", "दो बिंदुओं से वक्र गुज़ारिए", "ಎರಡು ಬಿಂದುಗಳ ಮೂಲಕ ವಕ್ರ ಹಾಯಿಸಿ"))
def _(r):
    a, b, c = r.choice([-2, -1, 1, 2]), r.choice([-3, -2, -1, 1, 2, 3]), r.choice([-2, -1, 0, 1, 2, 3])
    x1, x2 = 1, r.choice([2, -1, -2])
    pts = [[x1, a * x1 * x1 + b * x1 + c], [x2, a * x2 * x2 + b * x2 + c]]
    knobs = [{"node": "f", "param": "a", "label": "a", "min": -5, "max": 5, "step": 0.5, "unit": ""},
             {"node": "f", "param": "b", "label": "b", "min": -5, "max": 5, "step": 0.5, "unit": ""}]
    nodes = [N("f", "fx", 0, 0, a=0.5, b=0.5, c=c)]
    goal = {"metric": "points", "label": "Passes through both points"}
    prompt = F(H("f(x) = a x\u00b2 + b x + {c}. Set a and b so the curve passes through P({x1}, {y1}) and Q({x2}, {y2}). Solve it on paper first: each run is counted.",
                 "f(x) = a x\u00b2 + b x + {c}। a और b ऐसे रखिए कि वक्र P({x1}, {y1}) और Q({x2}, {y2}) से गुज़रे। पहले कागज़ पर हल कीजिए: हर Run गिना जाता है।",
                 "f(x) = a x\u00b2 + b x + {c}. ವಕ್ರ P({x1}, {y1}) ಮತ್ತು Q({x2}, {y2}) ಮೂಲಕ ಹಾದುಹೋಗುವಂತೆ a ಮತ್ತು b ಹೊಂದಿಸಿ. ಮೊದಲು ಕಾಗದದ ಮೇಲೆ ಬಿಡಿಸಿ: ಪ್ರತಿ Run ಎಣಿಸಲಾಗುತ್ತದೆ."),
               c=c, x1=x1, y1=pts[0][1], x2=x2, y2=pts[1][1])
    body = {"canvas": "plot", "nodes": nodes, "edges": [], "wire": False, "knobs": knobs, "tray": [], "goal": goal,
            "points": pts, "expr": "a*x^2 + b*x + c"}
    return {"prompt": prompt, "body": body}, {"check": "curve", **body}


def check_curve(nodes, edges, sec):
    p = nodes[0]["params"]
    f = lambda x: p["a"] * x * x + p["b"] * x + p["c"]
    hit = [abs(f(x) - y) <= 0.25 for x, y in sec["points"]]
    m = {"a": p["a"], "b": p["b"]}
    if all(hit):
        return 1.0, f"Solved for a = {fmt(p['a'])}, b = {fmt(p['b'])}: the curve passes through both points.", m
    if any(hit):
        return 0.4, "The curve passes through one point but misses the other.", m
    return 0.0, "The curve misses both points.", m


@task("B_M2", "math", "S48", "build", 3, H("Tune the spring to a frequency", "स्प्रिंग को आवृत्ति पर सेट कीजिए", "ಸ್ಪ್ರಿಂಗ್ ಅನ್ನು ಆವರ್ತನಕ್ಕೆ ಹೊಂದಿಸಿ"))
def _(r):
    kg, f = r.choice([0.2, 0.25, 0.4, 0.5]), r.choice([1.5, 2.0, 2.5])
    nodes = [N("g", "gravity", 0, 0, g=9.81), N("sp", "spring", 0, 120, k=10, damp=3), N("m", "mass", 0, 250, kg=kg, pullCm=5)]
    edges = [E("g", "out", "sp", "in"), E("sp", "out", "m", "in")]
    knobs = [{"node": "sp", "param": "k", "label": "Spring stiffness", "min": 1, "max": 400, "step": 0.5, "unit": "N/m"}]
    goal = {"metric": "freq", "lo": f * 0.97, "hi": f * 1.03, "unit": "Hz", "label": "Frequency"}
    prompt = F(H("A {kg} kg mass hangs on a spring. Set the stiffness k so it bounces at {f} Hz. Use f = (1 / 2 pi) sqrt(k / m).",
                 "{kg} kg का भार स्प्रिंग पर लटका है। कठोरता k ऐसी रखिए कि यह {f} Hz पर उछले। f = (1 / 2 pi) sqrt(k / m) लगाइए।",
                 "{kg} kg ತೂಕ ಸ್ಪ್ರಿಂಗ್‌ಗೆ ತೂಗುಬಿದ್ದಿದೆ. ಅದು {f} Hz ನಲ್ಲಿ ಪುಟಿಯುವಂತೆ ಗಡಸುತನ k ಹೊಂದಿಸಿ. f = (1 / 2 pi) sqrt(k / m) ಬಳಸಿ."), kg=fmt(kg), f=fmt(f))
    body = {"canvas": "physics", "nodes": nodes, "edges": edges, "wire": False, "knobs": knobs, "tray": [], "goal": goal}
    return {"prompt": prompt, "body": body}, {"check": "spring", "f": f, **body}


def check_spring(nodes, edges, sec):
    by = {n["type"]: n["params"] for n in nodes}
    f = math.sqrt(by["spring"]["k"] / by["mass"]["kg"]) / (2 * math.pi)
    err = abs(f - sec["f"]) / sec["f"]
    m = {"freq": round(f, 3)}
    if err <= 0.03:
        return 1.0, f"Tuned k = {fmt(by['spring']['k'])} N/m for {fmt(f, 2)} Hz.", m
    if err <= 0.10:
        return 0.5, f"{fmt(f, 2)} Hz is {fmt(err * 100, 0)}% off the target.", m
    return 0.0, f"{fmt(f, 2)} Hz is far from {fmt(sec['f'])} Hz.", m


def _scores(r, npos, nneg, sep):
    sig = lambda z: 1 / (1 + math.exp(-z))
    rows = [[round(sig(r.gauss(sep, 1.0)), 2), 1] for _ in range(npos)] + [[round(sig(r.gauss(-sep, 1.0)), 2), 0] for _ in range(nneg)]
    r.shuffle(rows)
    return rows


def cm_at(rows, t):
    tp = sum(1 for s, y in rows if s >= t and y)
    fp = sum(1 for s, y in rows if s >= t and not y)
    fn = sum(1 for s, y in rows if s < t and y)
    return tp, fp, fn, (tp / (tp + fp) if tp + fp else 0), (tp / (tp + fn) if tp + fn else 0)


THR_GRID = [round(0.05 + 0.01 * i, 2) for i in range(91)]


def _thr_task(goal_key):
    def gen(r):
        rows = _scores(r, 40, 160, r.choice([1.1, 1.3, 1.5]))
        knobs = [{"node": "model", "param": "threshold", "label": "Threshold", "min": 0.05, "max": 0.95, "step": 0.01, "unit": ""}]
        nodes = [N("model", "model", 0, 0, threshold=0.5)]
        if goal_key == "recall":
            prompt = H("A fraud model gives every payment a score. Set the threshold so the model catches at least 80% of fraud (recall 0.8 or more) with as few false alarms as possible.",
                       "फ़्रॉड मॉडल हर भुगतान को स्कोर देता है। थ्रेशोल्ड ऐसा रखिए कि कम से कम 80% फ़्रॉड पकड़ा जाए (recall 0.8 या ज़्यादा) और गलत अलार्म जितने कम हो सकें।",
                       "ಫ್ರಾಡ್ ಮಾದರಿ ಪ್ರತಿ ಪಾವತಿಗೆ ಸ್ಕೋರ್ ನೀಡುತ್ತದೆ. ಕನಿಷ್ಠ 80% ಫ್ರಾಡ್ ಹಿಡಿಯುವಂತೆ (recall 0.8 ಅಥವಾ ಹೆಚ್ಚು) ಮತ್ತು ಸುಳ್ಳು ಅಲಾರ್ಮ್ ಕಡಿಮೆ ಇರುವಂತೆ ಥ್ರೆಶೋಲ್ಡ್ ಹೊಂದಿಸಿ.")
        else:
            prompt = H("A loan model flags risky applicants for manual review. Reviewers are few, so at least 90% of flagged ones must really be risky (precision 0.9 or more). Catch as many as you can within that.",
                       "लोन मॉडल जोखिम वाले आवेदकों को जाँच के लिए चिह्नित करता है। जाँचने वाले कम हैं, इसलिए चिह्नित में से कम से कम 90% सच में जोखिम वाले हों (precision 0.9 या ज़्यादा)। इसके भीतर जितने हो सकें पकड़िए।",
                       "ಸಾಲ ಮಾದರಿ ಅಪಾಯದ ಅರ್ಜಿದಾರರನ್ನು ಪರಿಶೀಲನೆಗೆ ಗುರುತಿಸುತ್ತದೆ. ಪರಿಶೀಲಕರು ಕಡಿಮೆ, ಆದ್ದರಿಂದ ಗುರುತಿಸಿದವರಲ್ಲಿ ಕನಿಷ್ಠ 90% ನಿಜವಾಗಿ ಅಪಾಯದವರಾಗಿರಲಿ (precision 0.9 ಅಥವಾ ಹೆಚ್ಚು). ಅದರೊಳಗೆ ಸಾಧ್ಯವಾದಷ್ಟು ಹಿಡಿಯಿರಿ.")
        goal = {"metric": goal_key, "label": "Recall 0.8 or more" if goal_key == "recall" else "Precision 0.9 or more"}
        body = {"canvas": "threshold", "nodes": nodes, "edges": [], "wire": False, "knobs": knobs, "tray": [], "goal": goal, "rows": rows}
        return {"prompt": prompt, "body": body}, {"check": "thr_" + goal_key, **body}
    return gen


task("B_A1", "ai", "S53", "build", 3, H("Set the fraud threshold", "फ़्रॉड थ्रेशोल्ड सेट कीजिए", "ಫ್ರಾಡ್ ಥ್ರೆಶೋಲ್ಡ್ ಹೊಂದಿಸಿ"))(_thr_task("recall"))
task("B_A2", "ai", "S53", "build", 2, H("Flag risky loans precisely", "जोखिम वाले लोन सटीक चिह्नित कीजिए", "ಅಪಾಯದ ಸಾಲಗಳನ್ನು ನಿಖರವಾಗಿ ಗುರುತಿಸಿ"))(_thr_task("precision"))


def check_thr(nodes, edges, sec):
    rows, t = sec["rows"], nodes[0]["params"]["threshold"]
    tp, fp, fn, prec, rec = cm_at(rows, t)
    m = {"precision": round(prec, 3), "recall": round(rec, 3), "tp": tp, "fp": fp, "fn": fn}
    grid = [cm_at(rows, g) for g in THR_GRID]
    if sec["check"] == "thr_recall":
        best = max((x[3] for x in grid if x[4] >= 0.8), default=0)
        if rec >= 0.8 and prec >= best - 0.03:
            return 1.0, f"Set threshold {fmt(t)}: recall {fmt(rec)} with the best precision {fmt(prec)}.", m
        if rec >= 0.8:
            return 0.6, f"Recall {fmt(rec)} meets the goal, but precision {fmt(prec)} could be {fmt(best)} with a higher threshold.", m
        return (0.25 if rec >= 0.7 else 0.0), f"Recall {fmt(rec)} is below 0.8: too much fraud is missed.", m
    best = max((x[4] for x in grid if x[3] >= 0.9 and x[0] > 0), default=0)
    if prec >= 0.9 and rec >= best - 0.05 and tp > 0:
        return 1.0, f"Set threshold {fmt(t)}: precision {fmt(prec)} while catching {fmt(rec)} of risky loans.", m
    if prec >= 0.9 and tp > 0:
        return 0.6, f"Precision {fmt(prec)} meets the goal, but recall {fmt(rec)} could reach {fmt(best)} with a lower threshold.", m
    return (0.25 if prec >= 0.8 else 0.0), f"Precision {fmt(prec)} is below 0.9: too many false flags.", m


@task("B_F1", "finance", "S59", "build", 2, H("Fit the EMI to a budget", "EMI को बजट में लाइए", "EMI ಅನ್ನು ಬಜೆಟ್‌ಗೆ ಹೊಂದಿಸಿ"))
def _(r):
    P, R, Y = r.choice([300000, 500000, 800000]), r.choice([9, 10.5, 12]), r.choice([4, 5, 6, 7, 8])
    budget = math.ceil(canvas.emi(P, R, Y * 12) / 500) * 500
    nodes = [N("pr", "principal", 0, 0, amount=P), N("rt", "rate", 0, 120, pct=R), N("tm", "time", 0, 240, years=1),
             N("emi", "emi", 280, 120)]
    edges = [E("pr", "out", "emi", "in"), E("rt", "out", "emi", "in"), E("tm", "out", "emi", "in")]
    knobs = [{"node": "tm", "param": "years", "label": "Loan years", "min": 1, "max": 30, "step": 1, "unit": "yr"}]
    goal = {"metric": "emi", "hi": budget, "label": "EMI within budget"}
    prompt = F(H("A shop owner borrows {P} at {R}% a year and can pay at most {B} a month. Pick the loan length that fits the budget with the least total interest.",
                 "एक दुकानदार {R}% सालाना पर {P} उधार लेता है और महीने में ज़्यादा से ज़्यादा {B} दे सकता है। ऐसी अवधि चुनिए जो बजट में आए और कुल ब्याज सबसे कम हो।",
                 "ಅಂಗಡಿ ಮಾಲೀಕರು ವರ್ಷಕ್ಕೆ {R}% ಬಡ್ಡಿಗೆ {P} ಸಾಲ ಪಡೆಯುತ್ತಾರೆ, ತಿಂಗಳಿಗೆ ಗರಿಷ್ಠ {B} ಕಟ್ಟಬಹುದು. ಬಜೆಟ್‌ಗೆ ಹೊಂದುವ ಮತ್ತು ಒಟ್ಟು ಬಡ್ಡಿ ಕಡಿಮೆ ಇರುವ ಅವಧಿ ಆರಿಸಿ."),
               P=rs(P), R=fmt(R), B=rs(budget))
    body = {"canvas": "finance", "nodes": nodes, "edges": edges, "wire": False, "knobs": knobs, "tray": [], "goal": goal}
    return {"prompt": prompt, "body": body}, {"check": "emi", "budget": budget, **body}


def check_emi(nodes, edges, sec):
    by = {n["type"]: n["params"] for n in nodes}
    P, R, Y = by["principal"]["amount"], by["rate"]["pct"], int(by["time"]["years"])
    e = canvas.emi(P, R, Y * 12)
    best = next(y for y in range(1, 31) if canvas.emi(P, R, y * 12) <= sec["budget"])
    m = {"emi": round(e), "years": Y}
    if e > sec["budget"]:
        return 0.0, f"{Y} years gives EMI {rs(e)}, over the {rs(sec['budget'])} budget.", m
    if Y == best:
        return 1.0, f"Picked {Y} years: EMI {rs(e)} fits the budget with the least interest.", m
    extra = canvas.emi(P, R, Y * 12) * Y * 12 - canvas.emi(P, R, best * 12) * best * 12
    return (0.6 if Y <= best + 2 else 0.4), f"{Y} years fits the budget, but {best} years also fits and saves {rs(extra)} of interest.", m


CHECKS = {"led": check_led, "logic": check_logic, "fuse": check_fuse, "transformer": check_transformer,
          "titrate": check_titrate, "weak": lambda n, e, s: check_titrate(n, e, s, weak=True), "curve": check_curve,
          "spring": check_spring, "thr_recall": check_thr, "thr_precision": check_thr, "emi": check_emi}


def grade_build(ans, sec, runs):
    nodes, edges = rebuild(ans, sec)
    s, why, m = CHECKS[sec["check"]](nodes, edges, sec)
    raw = s
    f, note = runs_factor(runs)
    if s > 0 and f < 1:
        s, why = round(s * f, 2), why + note
    checks = [C(raw >= PASS, H("The server re-ran your build and it meets the goal", "सर्वर ने आपका निर्माण दोबारा चलाया और लक्ष्य पूरा हुआ",
                                 "ಸರ್ವರ್ ನಿಮ್ಮ ರಚನೆಯನ್ನು ಮತ್ತೆ ಓಡಿಸಿತು ಮತ್ತು ಗುರಿ ತಲುಪಿದೆ")),
              C(raw >= PARTIAL, H("It works, even if not fully on target", "यह चलता है, भले लक्ष्य पूरा न हो", "ಇದು ಕೆಲಸ ಮಾಡುತ್ತದೆ, ಗುರಿ ಪೂರ್ತಿ ತಲುಪದಿದ್ದರೂ")),
              C(f == 1, F(H("Planned, not trial and error ({n} runs, 3 allowed)", "योजना से, अंदाज़े से नहीं ({n} रन, 3 की छूट)",
                            "ಯೋಜನೆಯಿಂದ, ಊಹೆಯಿಂದ ಅಲ್ಲ ({n} ರನ್, 3 ಅನುಮತಿ)"), n=runs))]
    return s, why, {"measured": m, "checks": checks}


# ============================================================================
# FLOW tasks (decision flowcharts). edges: (from, to, branch)
# ============================================================================
def _flow(tid, field, skill, d, title, prompt, nodes, edges):
    def gen(r):
        # box ids are random per session, so ids like d1, d2 cannot hint at the answer
        alias = dict(zip([i for i, _, _ in nodes], (f"n{x}" for x in r.sample(range(100, 999), len(nodes)))))
        ns = [{"id": alias[i], "text": t, "kind": k} for i, k, t in nodes]
        first, rest = ns[0], ns[1:]
        r.shuffle(rest)
        return {"prompt": prompt, "body": {"nodes": [first] + rest}}, {"edges": [(alias[a], alias[b], c) for a, b, c in edges]}
    task(tid, field, skill, "flow", d, title)(gen)


FLOW_HINT = H(" Tap a dot, then tap the box it leads to. Decisions have a yes and a no dot.",
              " एक बिंदु पर टैप कीजिए, फिर उस बॉक्स पर जिस तक वह जाता है। निर्णय में हाँ और ना के बिंदु हैं।",
              " ಒಂದು ಬಿಂದುವನ್ನು ಟ್ಯಾಪ್ ಮಾಡಿ, ನಂತರ ಅದು ಹೋಗುವ ಪೆಟ್ಟಿಗೆಯನ್ನು ಟ್ಯಾಪ್ ಮಾಡಿ. ನಿರ್ಧಾರಗಳಿಗೆ ಹೌದು ಮತ್ತು ಇಲ್ಲ ಬಿಂದುಗಳಿವೆ.")


def P2(h):
    return {k: h[k] + FLOW_HINT[k] for k in LANGS}


_flow("F_S1", "software", "S23", 2, H("No internet: troubleshooting flow", "इंटरनेट नहीं: ट्रबलशूटिंग फ़्लो", "ಇಂಟರ್ನೆಟ್ ಇಲ್ಲ: ಟ್ರಬಲ್‌ಶೂಟಿಂಗ್ ಫ್ಲೋ"),
      P2(H("Connect the boxes into the flow a support engineer follows when a user has no internet.",
           "बॉक्स जोड़कर वह फ़्लो बनाइए जो सपोर्ट इंजीनियर यूज़र का इंटरनेट न चलने पर अपनाता है।",
           "ಬಳಕೆದಾರರಿಗೆ ಇಂಟರ್ನೆಟ್ ಇಲ್ಲದಾಗ ಸಪೋರ್ಟ್ ಇಂಜಿನಿಯರ್ ಅನುಸರಿಸುವ ಫ್ಲೋ ಆಗಿ ಪೆಟ್ಟಿಗೆಗಳನ್ನು ಜೋಡಿಸಿ.")),
      [("st", "start", "User says: no internet"), ("d1", "decision", "Is the cable or Wi-Fi connected?"),
       ("s1", "step", "Reconnect, then test again"), ("d2", "decision", "Can you ping the router?"),
       ("s2", "step", "Check IP settings or restart the router"), ("d3", "decision", "Can you ping 8.8.8.8?"),
       ("s3", "end", "Provider outage: raise a ticket with the ISP"), ("s4", "end", "DNS problem: change DNS and flush the cache")],
      [("st", "d1", ""), ("d1", "s1", "no"), ("d1", "d2", "yes"), ("d2", "s2", "no"), ("d2", "d3", "yes"), ("d3", "s3", "no"), ("d3", "s4", "yes")])

_flow("F_S2", "software", "S07", 3, H("API returns error 500: debug flow", "API एरर 500 दे रहा है: डीबग फ़्लो", "API ದೋಷ 500 ನೀಡುತ್ತಿದೆ: ಡೀಬಗ್ ಫ್ಲೋ"),
      P2(H("Users report the /orders API returns error 500. Connect the steps into a sound debugging flow.",
           "यूज़र बता रहे हैं कि /orders API एरर 500 देता है। चरणों को जोड़कर सही डीबगिंग फ़्लो बनाइए।",
           "/orders API ದೋಷ 500 ನೀಡುತ್ತಿದೆ ಎಂದು ಬಳಕೆದಾರರು ಹೇಳುತ್ತಾರೆ. ಹಂತಗಳನ್ನು ಜೋಡಿಸಿ ಸರಿಯಾದ ಡೀಬಗಿಂಗ್ ಫ್ಲೋ ಮಾಡಿ.")),
      [("st", "start", "Report: /orders returns 500"), ("s1", "step", "Reproduce with the same request"),
       ("d1", "decision", "Does it fail every time?"), ("sa", "step", "Find the pattern: data, load or timing"),
       ("s2", "step", "Read the server log and stack trace"), ("s3", "step", "Write a failing test for the case"),
       ("s4", "step", "Fix the code and run all tests"), ("en", "end", "Deploy and watch the error rate")],
      [("st", "s1", ""), ("s1", "d1", ""), ("d1", "sa", "no"), ("d1", "s2", "yes"), ("sa", "s2", ""), ("s2", "s3", ""), ("s3", "s4", ""), ("s4", "en", "")])

_flow("F_S3", "software", "S27", 2, H("Map the order process", "ऑर्डर प्रक्रिया का नक्शा बनाइए", "ಆರ್ಡರ್ ಪ್ರಕ್ರಿಯೆಯ ನಕ್ಷೆ ಮಾಡಿ"),
      P2(H("An online shop handles orders this way. Connect the boxes into the process map, with both branches of each decision.",
           "एक ऑनलाइन दुकान ऑर्डर ऐसे संभालती है। बॉक्स जोड़कर प्रक्रिया का नक्शा बनाइए, हर निर्णय की दोनों शाखाओं के साथ।",
           "ಒಂದು ಆನ್‌ಲೈನ್ ಅಂಗಡಿ ಆರ್ಡರ್‌ಗಳನ್ನು ಹೀಗೆ ನಿಭಾಯಿಸುತ್ತದೆ. ಪ್ರತಿ ನಿರ್ಧಾರದ ಎರಡೂ ಶಾಖೆಗಳೊಂದಿಗೆ ಪ್ರಕ್ರಿಯೆ ನಕ್ಷೆ ಮಾಡಿ.")),
      [("st", "start", "Customer places an order"), ("d1", "decision", "Is the item in stock?"), ("s1", "step", "Pack the item"),
       ("s2", "end", "Ship and send the tracking link"), ("s3", "step", "Tell the customer the new date"),
       ("d2", "decision", "Customer accepts the delay?"), ("s4", "step", "Order from the supplier"), ("s5", "end", "Refund the payment")],
      [("st", "d1", ""), ("d1", "s1", "yes"), ("s1", "s2", ""), ("d1", "s3", "no"), ("s3", "d2", ""), ("d2", "s4", "yes"), ("d2", "s5", "no"), ("s4", "s1", "")])

_flow("F_S4", "software", "S23", 3, H("Printer will not print", "प्रिंटर प्रिंट नहीं कर रहा", "ಪ್ರಿಂಟರ್ ಮುದ್ರಿಸುತ್ತಿಲ್ಲ"),
      P2(H("A user says the office printer will not print. Connect the checks in the order a support engineer should make them.",
           "यूज़र कहता है ऑफ़िस प्रिंटर प्रिंट नहीं कर रहा। जाँचों को उस क्रम में जोड़िए जिसमें सपोर्ट इंजीनियर को करनी चाहिए।",
           "ಕಚೇರಿ ಪ್ರಿಂಟರ್ ಮುದ್ರಿಸುತ್ತಿಲ್ಲ ಎಂದು ಬಳಕೆದಾರರು ಹೇಳುತ್ತಾರೆ. ಸಪೋರ್ಟ್ ಇಂಜಿನಿಯರ್ ಮಾಡಬೇಕಾದ ಕ್ರಮದಲ್ಲಿ ಪರಿಶೀಲನೆಗಳನ್ನು ಜೋಡಿಸಿ.")),
      [("st", "start", "User: the printer does not print"), ("d1", "decision", "Is it on and showing ready?"),
       ("s1", "end", "Power on, clear the jam or error"), ("d2", "decision", "Does a test page print from the printer?"),
       ("s2", "end", "Hardware fault: call the vendor"), ("d3", "decision", "Is the job stuck in the print queue?"),
       ("s3", "end", "Clear the queue, restart the spooler"), ("s4", "end", "Reinstall or update the driver")],
      [("st", "d1", ""), ("d1", "s1", "no"), ("d1", "d2", "yes"), ("d2", "s2", "no"), ("d2", "d3", "yes"), ("d3", "s3", "yes"), ("d3", "s4", "no")])

_flow("F_E1", "ece", "S38", 3, H("LED does not light: fault finding", "LED नहीं जलती: खराबी खोजिए", "LED ಬೆಳಗುತ್ತಿಲ್ಲ: ದೋಷ ಹುಡುಕಿ"),
      P2(H("An LED on a new board does not light. Connect the measurements into a fault finding flow.",
           "नए बोर्ड पर LED नहीं जलती। मापों को जोड़कर खराबी खोजने का फ़्लो बनाइए।",
           "ಹೊಸ ಬೋರ್ಡ್‌ನಲ್ಲಿ LED ಬೆಳಗುತ್ತಿಲ್ಲ. ಅಳತೆಗಳನ್ನು ಜೋಡಿಸಿ ದೋಷ ಹುಡುಕುವ ಫ್ಲೋ ಮಾಡಿ.")),
      [("st", "start", "LED on the new board is dark"), ("d1", "decision", "5 V present at the supply pins?"),
       ("s1", "end", "Fix the supply or connector"), ("d2", "decision", "LED fitted the right way round?"),
       ("s2", "end", "Turn the LED around"), ("d3", "decision", "Voltage across the resistor near 0?"),
       ("s3", "end", "No current: look for an open joint"), ("s4", "end", "Check the resistor value against the design")],
      [("st", "d1", ""), ("d1", "s1", "no"), ("d1", "d2", "yes"), ("d2", "s2", "no"), ("d2", "d3", "yes"), ("d3", "s3", "yes"), ("d3", "s4", "no")])

_flow("F_L1", "electrical", "S41", 3, H("Shock from a drill: what next", "ड्रिल से झटका: आगे क्या", "ಡ್ರಿಲ್‌ನಿಂದ ಶಾಕ್: ಮುಂದೇನು"),
      P2(H("A worker felt a shock from the metal body of a drill. Connect the safe response, from first action to the root cause.",
           "एक कर्मचारी को ड्रिल की धातु बॉडी से झटका लगा। पहले कदम से असली कारण तक सुरक्षित प्रतिक्रिया जोड़िए।",
           "ಒಬ್ಬ ಕಾರ್ಮಿಕನಿಗೆ ಡ್ರಿಲ್‌ನ ಲೋಹದ ದೇಹದಿಂದ ಶಾಕ್ ತಗುಲಿತು. ಮೊದಲ ಕ್ರಮದಿಂದ ಮೂಲ ಕಾರಣದವರೆಗೆ ಸುರಕ್ಷಿತ ಪ್ರತಿಕ್ರಿಯೆ ಜೋಡಿಸಿ.")),
      [("st", "start", "Worker felt a shock from the drill"), ("s1", "step", "Stop work and unplug the drill"),
       ("d1", "decision", "Is the worker hurt?"), ("s2", "step", "First aid and medical help"),
       ("s3", "step", "Tag the drill: do not use"), ("s4", "step", "Test earth continuity of drill and socket"),
       ("d2", "decision", "Is the earth path broken?"), ("s5", "end", "Repair earthing, test RCD trip time"),
       ("s6", "end", "Send the drill for an insulation test")],
      [("st", "s1", ""), ("s1", "d1", ""), ("d1", "s2", "yes"), ("d1", "s3", "no"), ("s2", "s3", ""), ("s3", "s4", ""), ("s4", "d2", ""),
       ("d2", "s5", "yes"), ("d2", "s6", "no")])

_flow("F_C1", "chemical", "S46", 2, H("Acid spill response", "अम्ल गिरने पर प्रतिक्रिया", "ಆಮ್ಲ ಚೆಲ್ಲಿದಾಗ ಪ್ರತಿಕ್ರಿಯೆ"),
      P2(H("Acid has spilled on the lab floor. Connect the safe response in order.",
           "लैब के फ़र्श पर अम्ल गिर गया है। सुरक्षित प्रतिक्रिया को क्रम से जोड़िए।",
           "ಲ್ಯಾಬ್ ನೆಲದ ಮೇಲೆ ಆಮ್ಲ ಚೆಲ್ಲಿದೆ. ಸುರಕ್ಷಿತ ಪ್ರತಿಕ್ರಿಯೆಯನ್ನು ಕ್ರಮವಾಗಿ ಜೋಡಿಸಿ.")),
      [("st", "start", "Acid spills on the lab floor"), ("d1", "decision", "Is anyone splashed?"),
       ("s1", "step", "Rinse at eyewash or shower 15 min, call first aid"), ("s2", "step", "Warn others and keep them away"),
       ("s3", "step", "Put on gloves and goggles"), ("s4", "step", "Cover with sodium bicarbonate"),
       ("s5", "step", "Absorb and collect in a labelled waste drum"), ("en", "end", "Report the incident")],
      [("st", "d1", ""), ("d1", "s1", "yes"), ("d1", "s2", "no"), ("s1", "s2", ""), ("s2", "s3", ""), ("s3", "s4", ""), ("s4", "s5", ""), ("s5", "en", "")])

_flow("F_F1", "finance", "S61", 2, H("Account opening with KYC", "KYC के साथ खाता खोलना", "KYC ಜೊತೆ ಖಾತೆ ತೆರೆಯುವುದು"),
      P2(H("A customer wants to open a savings account. Connect the KYC flow a bank associate follows.",
           "ग्राहक बचत खाता खोलना चाहता है। बैंक कर्मचारी जो KYC फ़्लो अपनाता है उसे जोड़िए।",
           "ಗ್ರಾಹಕರು ಉಳಿತಾಯ ಖಾತೆ ತೆರೆಯಲು ಬಯಸುತ್ತಾರೆ. ಬ್ಯಾಂಕ್ ಸಿಬ್ಬಂದಿ ಅನುಸರಿಸುವ KYC ಫ್ಲೋ ಜೋಡಿಸಿ.")),
      [("st", "start", "Customer wants an account"), ("s1", "step", "Collect ID, address proof and PAN"),
       ("d1", "decision", "Documents valid and match the person?"), ("s2", "step", "Ask for correct documents"),
       ("s3", "step", "In-person or video verification"), ("d2", "decision", "High risk (PEP or large cash)?"),
       ("s4", "step", "Enhanced due diligence and approval"), ("en", "end", "Open the account")],
      [("st", "s1", ""), ("s1", "d1", ""), ("d1", "s2", "no"), ("s2", "s1", ""), ("d1", "s3", "yes"), ("s3", "d2", ""), ("d2", "s4", "yes"),
       ("s4", "en", ""), ("d2", "en", "no")])

_flow("F_N1", "law", "S66", 3, H("Personal data breach response", "निजी डेटा लीक पर प्रतिक्रिया", "ವೈಯಕ್ತಿಕ ಡೇಟಾ ಸೋರಿಕೆಗೆ ಪ್ರತಿಕ್ರಿಯೆ"),
      P2(H("A customer database was exposed. Connect the response a compliance associate should drive under the DPDP Act.",
           "ग्राहकों का डेटाबेस खुल गया। DPDP अधिनियम के तहत अनुपालन सहयोगी को जो प्रतिक्रिया चलानी चाहिए, उसे जोड़िए।",
           "ಗ್ರಾಹಕರ ಡೇಟಾಬೇಸ್ ಬಹಿರಂಗವಾಯಿತು. DPDP ಕಾಯ್ದೆಯಡಿ ಅನುಸರಣಾ ಸಹಾಯಕರು ನಡೆಸಬೇಕಾದ ಪ್ರತಿಕ್ರಿಯೆಯನ್ನು ಜೋಡಿಸಿ.")),
      [("st", "start", "Customer database exposed"), ("s1", "step", "Contain it: close access, rotate keys"),
       ("d1", "decision", "Is personal data involved?"), ("s2", "step", "Log as a security incident"),
       ("s3", "step", "Inform the Data Protection Board"), ("s4", "step", "Inform each affected person in plain words"),
       ("en", "end", "Fix the root cause, record lessons")],
      [("st", "s1", ""), ("s1", "d1", ""), ("d1", "s2", "no"), ("d1", "s3", "yes"), ("s3", "s4", ""), ("s4", "en", ""), ("s2", "en", "")])


# ============================================================================
# ORDER tasks (sequence). Graded by pairwise order.
# ============================================================================
ORDER_HINT = H(" Tap a step, then tap where it goes.", " एक चरण पर टैप कीजिए, फिर उस जगह पर जहाँ वह जाएगा।",
               " ಒಂದು ಹಂತವನ್ನು ಟ್ಯಾಪ್ ಮಾಡಿ, ನಂತರ ಅದು ಹೋಗುವ ಸ್ಥಳವನ್ನು ಟ್ಯಾಪ್ ಮಾಡಿ.")


def _order(tid, field, skill, d, title, prompt, steps):
    def gen(r):
        ids = [f"s{x}" for x in r.sample(range(100, 999), len(steps))]  # random ids: no order hint
        shown = list(zip(ids, steps))
        while [i for i, _ in shown] == ids:
            r.shuffle(shown)
        return ({"prompt": {k: prompt[k] + ORDER_HINT[k] for k in LANGS},
                 "body": {"steps": [{"id": i, "text": t} for i, t in shown]}}, {"order": ids})
    task(tid, field, skill, "order", d, title)(gen)


_order("O_S1", "software", "S04", 1, H("Ship a change with git", "git से बदलाव भेजिए", "git ಮೂಲಕ ಬದಲಾವಣೆ ಕಳುಹಿಸಿ"),
       H("Put the steps to share your code change with the team in order.", "अपने कोड बदलाव को टीम तक पहुँचाने के चरण क्रम में लगाइए।",
         "ನಿಮ್ಮ ಕೋಡ್ ಬದಲಾವಣೆಯನ್ನು ತಂಡಕ್ಕೆ ಹಂಚುವ ಹಂತಗಳನ್ನು ಕ್ರಮದಲ್ಲಿ ಇಡಿ."),
       ["Edit the file", "git status to see what changed", "git add the file", "git commit -m \"message\"",
        "git pull --rebase to get others' work", "git push"])
_order("O_S2", "software", "S05", 2, H("Build the SQL query", "SQL क्वेरी बनाइए", "SQL ಕ್ವೆರಿ ರಚಿಸಿ"),
       H("Build a query: cities with more than 5 paid orders, biggest first. Arrange the clauses.",
         "क्वेरी बनाइए: 5 से ज़्यादा भुगतान वाले ऑर्डर वाले शहर, सबसे बड़े पहले। क्लॉज़ क्रम में लगाइए।",
         "ಕ್ವೆರಿ ರಚಿಸಿ: 5 ಕ್ಕಿಂತ ಹೆಚ್ಚು ಪಾವತಿಸಿದ ಆರ್ಡರ್ ಇರುವ ನಗರಗಳು, ದೊಡ್ಡದು ಮೊದಲು. ಕ್ಲಾಸ್‌ಗಳನ್ನು ಜೋಡಿಸಿ."),
       ["SELECT city, COUNT(*) AS n", "FROM orders", "WHERE status = 'paid'", "GROUP BY city", "HAVING COUNT(*) > 5", "ORDER BY n DESC"])
_order("O_S3", "software", "S09", 1, H("Test a feature", "फ़ीचर टेस्ट कीजिए", "ಫೀಚರ್ ಪರೀಕ್ಷಿಸಿ"),
       H("Put a tester's steps in order, from requirement to closing the bug.", "आवश्यकता से बग बंद होने तक टेस्टर के चरण क्रम में लगाइए।",
         "ಅಗತ್ಯದಿಂದ ಬಗ್ ಮುಚ್ಚುವವರೆಗೆ ಟೆಸ್ಟರ್‌ನ ಹಂತಗಳನ್ನು ಕ್ರಮದಲ್ಲಿ ಇಡಿ."),
       ["Read the requirement", "Write the test case with the expected result", "Run the test", "Compare actual with expected",
        "Log a bug with steps to reproduce", "Retest after the fix"])
_order("O_S4", "software", "S25", 1, H("Life of a support ticket", "सपोर्ट टिकट का सफ़र", "ಸಪೋರ್ಟ್ ಟಿಕೆಟ್‌ನ ಜೀವನ"),
       H("Put the life of a support ticket in order.", "सपोर्ट टिकट के चरण क्रम में लगाइए।", "ಸಪೋರ್ಟ್ ಟಿಕೆಟ್‌ನ ಹಂತಗಳನ್ನು ಕ್ರಮದಲ್ಲಿ ಇಡಿ."),
       ["Log the ticket with the user's details", "Set priority by impact and urgency", "Assign it to the right team",
        "Work on it and update the user", "Resolve and note the fix", "User confirms, close the ticket"])
_order("O_E1", "ece", "S37", 2, H("From schematic to board", "स्कीमैटिक से बोर्ड तक", "ಸ್ಕೀಮ್ಯಾಟಿಕ್‌ನಿಂದ ಬೋರ್ಡ್‌ವರೆಗೆ"),
       H("Put the PCB design steps in order.", "PCB डिज़ाइन के चरण क्रम में लगाइए।", "PCB ವಿನ್ಯಾಸದ ಹಂತಗಳನ್ನು ಕ್ರಮದಲ್ಲಿ ಇಡಿ."),
       ["Draw the schematic", "Run the electrical rules check (ERC)", "Assign footprints", "Place components on the board",
        "Route the traces", "Run the design rules check (DRC)", "Generate Gerber files"])
_order("O_E2", "ece", "S38", 2, H("Measure current with a multimeter", "मल्टीमीटर से करंट मापिए", "ಮಲ್ಟಿಮೀಟರ್‌ನಿಂದ ಕರೆಂಟ್ ಅಳೆಯಿರಿ"),
       H("Put the steps to measure a circuit's current safely in order.", "सर्किट का करंट सुरक्षित रूप से मापने के चरण क्रम में लगाइए।",
         "ಸರ್ಕ್ಯೂಟ್‌ನ ಕರೆಂಟ್ ಅನ್ನು ಸುರಕ್ಷಿತವಾಗಿ ಅಳೆಯುವ ಹಂತಗಳನ್ನು ಕ್ರಮದಲ್ಲಿ ಇಡಿ."),
       ["Switch off the circuit", "Move the red probe to the mA jack", "Set the dial to DC current",
        "Break the circuit and put the meter in series", "Switch on and read", "Switch off and move the probe back to V"])
_order("O_L1", "electrical", "S41", 2, H("Lockout and tagout", "लॉकआउट और टैगआउट", "ಲಾಕ್‌ಔಟ್ ಮತ್ತು ಟ್ಯಾಗ್‌ಔಟ್"),
       H("You must repair a motor starter. Put the isolation steps in a safe order.", "आपको मोटर स्टार्टर ठीक करना है। आइसोलेशन के चरण सुरक्षित क्रम में लगाइए।",
         "ನೀವು ಮೋಟಾರ್ ಸ್ಟಾರ್ಟರ್ ರಿಪೇರಿ ಮಾಡಬೇಕು. ಪ್ರತ್ಯೇಕಿಸುವ ಹಂತಗಳನ್ನು ಸುರಕ್ಷಿತ ಕ್ರಮದಲ್ಲಿ ಇಡಿ."),
       ["Tell everyone affected", "Identify every energy source", "Switch off at the isolator", "Fit your lock and tag",
        "Release stored energy", "Prove dead with a tested voltage tester", "Start the work"])
_order("O_C1", "chemical", "S45", 3, H("Start up a distillation column", "डिस्टिलेशन कॉलम चालू कीजिए", "ಡಿಸ್ಟಿಲೇಷನ್ ಕಾಲಮ್ ಪ್ರಾರಂಭಿಸಿ"),
       H("Put the start-up steps of a distillation column in order.", "डिस्टिलेशन कॉलम चालू करने के चरण क्रम में लगाइए।",
         "ಡಿಸ್ಟಿಲೇಷನ್ ಕಾಲಮ್ ಪ್ರಾರಂಭಿಸುವ ಹಂತಗಳನ್ನು ಕ್ರಮದಲ್ಲಿ ಇಡಿ."),
       ["Check valves, levels and instruments", "Start cooling water to the condenser", "Start the feed",
        "Heat the reboiler slowly", "Run on total reflux until temperatures settle", "Draw product at the set reflux ratio"])
_order("O_C2", "chemical", "S47", 2, H("Run a titration", "टाइट्रेशन कीजिए", "ಟೈಟ್ರೇಷನ್ ಮಾಡಿ"),
       H("Put the burette steps of a titration in order.", "टाइट्रेशन में ब्यूरेट के चरण क्रम में लगाइए।", "ಟೈಟ್ರೇಷನ್‌ನಲ್ಲಿ ಬ್ಯೂರೆಟ್ ಹಂತಗಳನ್ನು ಕ್ರಮದಲ್ಲಿ ಇಡಿ."),
       ["Rinse the burette with the titrant", "Fill it and clear air bubbles from the tip", "Note the initial reading",
        "Add titrant slowly while swirling", "Stop at the first lasting colour change", "Note the final reading",
        "Repeat until two titres agree within 0.1 mL"])
_order("O_M1", "math", "S48", 1, H("Solve a quadratic", "द्विघात समीकरण हल कीजिए", "ವರ್ಗ ಸಮೀಕರಣ ಬಿಡಿಸಿ"),
       H("Put the steps to solve a quadratic equation by formula in order.", "सूत्र से द्विघात समीकरण हल करने के चरण क्रम में लगाइए।",
         "ಸೂತ್ರದಿಂದ ವರ್ಗ ಸಮೀಕರಣ ಬಿಡಿಸುವ ಹಂತಗಳನ್ನು ಕ್ರಮದಲ್ಲಿ ಇಡಿ."),
       ["Rewrite as a x\u00b2 + b x + c = 0", "Read off a, b and c", "Work out b\u00b2 - 4ac", "Take its square root",
        "Use x = (-b \u00b1 root) / 2a", "Put both answers back to check"])
_order("O_A1", "ai", "S15", 2, H("Machine learning pipeline", "मशीन लर्निंग पाइपलाइन", "ಮಷೀನ್ ಲರ್ನಿಂಗ್ ಪೈಪ್‌ಲೈನ್"),
       H("Put the steps of a clean machine learning project in order. Watch for leakage.",
         "साफ़ मशीन लर्निंग प्रोजेक्ट के चरण क्रम में लगाइए। लीकेज से बचिए।", "ಸ್ವಚ್ಛ ಮಷೀನ್ ಲರ್ನಿಂಗ್ ಯೋಜನೆಯ ಹಂತಗಳನ್ನು ಕ್ರಮದಲ್ಲಿ ಇಡಿ. ಲೀಕೇಜ್ ಗಮನಿಸಿ."),
       ["Collect the data", "Clean it and handle missing values", "Split into train and test sets", "Fit scaling on the train set only",
        "Train the model", "Evaluate on the test set", "Deploy and monitor for drift"])
_order("O_A2", "ai", "S55", 3, H("Answer questions from documents", "दस्तावेज़ों से सवालों के जवाब", "ದಾಖಲೆಗಳಿಂದ ಪ್ರಶ್ನೆಗಳಿಗೆ ಉತ್ತರ"),
       H("Build a chatbot that answers from the company's documents. Put the retrieval steps in order.",
         "कंपनी के दस्तावेज़ों से जवाब देने वाला चैटबॉट बनाइए। रिट्रीवल के चरण क्रम में लगाइए।",
         "ಕಂಪನಿಯ ದಾಖಲೆಗಳಿಂದ ಉತ್ತರಿಸುವ ಚಾಟ್‌ಬಾಟ್ ರಚಿಸಿ. ರಿಟ್ರೀವಲ್ ಹಂತಗಳನ್ನು ಕ್ರಮದಲ್ಲಿ ಇಡಿ."),
       ["Split documents into chunks", "Embed each chunk", "Store embeddings in a vector index", "Embed the user's question",
        "Retrieve the closest chunks", "Put chunks and question in the prompt", "Generate the answer with sources"])
_order("O_A3", "ai", "S56", 2, H("Feature pipeline", "फ़ीचर पाइपलाइन", "ಫೀಚರ್ ಪೈಪ್‌ಲೈನ್"),
       H("Put the steps of a data pipeline that feeds model training in order.", "मॉडल ट्रेनिंग को डेटा देने वाली पाइपलाइन के चरण क्रम में लगाइए।",
         "ಮಾದರಿ ತರಬೇತಿಗೆ ಡೇಟಾ ಒದಗಿಸುವ ಪೈಪ್‌ಲೈನ್ ಹಂತಗಳನ್ನು ಕ್ರಮದಲ್ಲಿ ಇಡಿ."),
       ["Extract raw data from sources", "Validate schema and types", "Clean and remove duplicates", "Create features",
        "Save versioned features for training"])
_order("O_F1", "finance", "S58", 2, H("Month-end close", "महीने के अंत की क्लोज़िंग", "ತಿಂಗಳಾಂತ್ಯದ ಕ್ಲೋಸಿಂಗ್"),
       H("Put a small company's month-end closing steps in order.", "एक छोटी कंपनी के महीने के अंत की क्लोज़िंग के चरण क्रम में लगाइए।",
         "ಸಣ್ಣ ಕಂಪನಿಯ ತಿಂಗಳಾಂತ್ಯದ ಕ್ಲೋಸಿಂಗ್ ಹಂತಗಳನ್ನು ಕ್ರಮದಲ್ಲಿ ಇಡಿ."),
       ["Record all bills and invoices of the month", "Reconcile the bank account", "Post depreciation and accruals",
        "Prepare the trial balance", "Fix differences in the trial balance", "Prepare the profit and loss and balance sheet"])
_order("O_N1", "law", "S64", 2, H("Send a legal notice", "क़ानूनी नोटिस भेजिए", "ಕಾನೂನು ನೋಟಿಸ್ ಕಳುಹಿಸಿ"),
       H("A client is owed money for goods delivered. Put the steps to send a legal notice in order.",
         "ग्राहक को सामान के पैसे मिलने हैं। क़ानूनी नोटिस भेजने के चरण क्रम में लगाइए।",
         "ಕಕ್ಷಿದಾರರಿಗೆ ಸರಕಿನ ಹಣ ಬರಬೇಕಿದೆ. ಕಾನೂನು ನೋಟಿಸ್ ಕಳುಹಿಸುವ ಹಂತಗಳನ್ನು ಕ್ರಮದಲ್ಲಿ ಇಡಿ."),
       ["Collect facts, dates and documents", "Check the limitation period", "Draft parties, facts and legal basis",
        "Add a clear demand and time to comply", "Client reviews and approves", "Sign, date, send by registered post AD",
        "Keep the receipt and AD card as proof"])
_order("O_N2", "law", "S65", 2, H("Criminal case: FIR to judgment", "आपराधिक मामला: FIR से फ़ैसले तक", "ಅಪರಾಧ ಪ್ರಕರಣ: FIR ನಿಂದ ತೀರ್ಪಿನವರೆಗೆ"),
       H("Put the stages of a criminal case under the BNSS in order.", "BNSS के तहत आपराधिक मामले के चरण क्रम में लगाइए।",
         "BNSS ಅಡಿಯಲ್ಲಿ ಅಪರಾಧ ಪ್ರಕರಣದ ಹಂತಗಳನ್ನು ಕ್ರಮದಲ್ಲಿ ಇಡಿ."),
       ["Information reaches the police", "FIR is registered", "Investigation and evidence", "Police report (charge sheet) filed",
        "Magistrate takes cognizance", "Charges are framed", "Trial: evidence and arguments", "Judgment"])
_order("O_N3", "law", "S63", 1, H("Research a legal question", "क़ानूनी सवाल पर शोध", "ಕಾನೂನು ಪ್ರಶ್ನೆಯ ಸಂಶೋಧನೆ"),
       H("Put the steps of legal research in order.", "क़ानूनी शोध के चरण क्रम में लगाइए।", "ಕಾನೂನು ಸಂಶೋಧನೆಯ ಹಂತಗಳನ್ನು ಕ್ರಮದಲ್ಲಿ ಇಡಿ."),
       ["Frame the legal question", "Find the governing statute and section", "Search case law on the point",
        "Read full judgments, not just headnotes", "Check the cases are not overruled", "Cite them correctly in your note"])


# ============================================================================
# PREDICT tasks (predict, then see the run). Fresh numbers per session.
# ============================================================================
def num_in(unit="", lo=None, hi=None, step=None):
    out = {"kind": "number", "unit": unit}
    if lo is not None:
        out.update({"min": lo, "max": hi, "step": step})
    return out


@task("P_S1", "software", "S01", "predict", 1, H("Predict the loop total", "लूप का जोड़ बताइए", "ಲೂಪ್ ಮೊತ್ತ ಊಹಿಸಿ"))
def _(r):
    n, k = r.randint(3, 6), r.randint(2, 4)
    code = f"total = 0\nfor i in range({n}):\n    total += i * {k}\nprint(total)"
    trace, t = [], 0
    for i in range(n):
        t += i * k
        trace.append(f"i = {i}: total = {t}")
    return ({"prompt": H("What does this Python code print? Predict, then watch it run.", "यह Python कोड क्या प्रिंट करेगा? अनुमान लगाइए, फिर चलता देखिए।",
                         "ಈ Python ಕೋಡ್ ಏನು ಮುದ್ರಿಸುತ್ತದೆ? ಊಹಿಸಿ, ನಂತರ ಓಡುವುದನ್ನು ನೋಡಿ."),
             "body": {"code": code, "input": num_in()}},
            {"answer": t, "tol": (0, 0), "steps": trace, "viz": {"kind": "trace"}})


@task("P_S2", "software", "S01", "predict", 3, H("Predict the count", "गिनती बताइए", "ಎಣಿಕೆ ಊಹಿಸಿ"))
def _(r):
    n, a, b = r.randint(15, 30), r.choice([3, 4]), r.choice([5, 7])
    code = f"count = 0\nfor i in range(1, {n + 1}):\n    if i % {a} == 0 or i % {b} == 0:\n        count += 1\nprint(count)"
    hits = [i for i in range(1, n + 1) if i % a == 0 or i % b == 0]
    return ({"prompt": H("What does this code print?", "यह कोड क्या प्रिंट करेगा?", "ಈ ಕೋಡ್ ಏನು ಮುದ್ರಿಸುತ್ತದೆ?"),
             "body": {"code": code, "input": num_in()}},
            {"answer": len(hits), "tol": (0, 0), "steps": [f"Counted: {', '.join(map(str, hits))}"], "viz": {"kind": "trace"}})


@task("P_S3", "software", "S02", "predict", 2, H("Predict the JavaScript output", "JavaScript आउटपुट बताइए", "JavaScript ಔಟ್‌ಪುಟ್ ಊಹಿಸಿ"))
def _(r):
    xs = sorted(r.sample(range(1, 15), 6))
    k, t = r.choice([2, 3]), r.choice([10, 15, 20])
    out = [x * k for x in xs if x * k > t]
    code = f"const xs = [{', '.join(map(str, xs))}]\nconst r = xs.map(x => x * {k}).filter(x => x > {t})\nconsole.log(r.length)"
    return ({"prompt": H("What does this JavaScript print?", "यह JavaScript क्या प्रिंट करेगा?", "ಈ JavaScript ಏನು ಮುದ್ರಿಸುತ್ತದೆ?"),
             "body": {"code": code, "input": num_in()}},
            {"answer": len(out), "tol": (0, 0), "steps": [f"After map: {[x * k for x in xs]}", f"After filter (> {t}): {out}"], "viz": {"kind": "trace"}})


@task("P_S4", "software", "S11", "predict", 2, H("Median of daily sales", "रोज़ की बिक्री का माध्यिका", "ದಿನದ ಮಾರಾಟದ ಮಧ್ಯಮ"))
def _(r):
    xs = [r.randint(10, 60) * 100 for _ in range(7)] + [r.randint(200, 400) * 100]
    xs = r.sample(xs, len(xs))
    s = sorted(xs)
    med = (s[3] + s[4]) / 2
    return ({"prompt": H("A shop's sales for 8 days (one day had a bulk order). What is the median daily sale in rupees?",
                         "एक दुकान की 8 दिन की बिक्री (एक दिन थोक ऑर्डर था)। रोज़ की बिक्री का माध्यिका (median) कितने रुपये है?",
                         "ಒಂದು ಅಂಗಡಿಯ 8 ದಿನದ ಮಾರಾಟ (ಒಂದು ದಿನ ಬಲ್ಕ್ ಆರ್ಡರ್). ದಿನದ ಮಾರಾಟದ ಮಧ್ಯಮ (median) ಎಷ್ಟು ರೂಪಾಯಿ?"),
             "body": {"given": [["Sales", ", ".join(map(str, xs))]], "input": num_in("Rs")}},
            {"answer": med, "tol": (1, 0), "unit": "Rs", "steps": [f"Sorted: {s}", f"Middle two: {s[3]} and {s[4]}, median = {fmt(med)}",
                                                               f"The mean would be {fmt(sum(xs) / 8)}, pulled up by the bulk order."]})


@task("P_E1", "ece", "S33", "predict", 1, H("Predict the current", "करंट का अनुमान", "ಕರೆಂಟ್ ಊಹಿಸಿ"))
def _(r):
    V, R = r.choice([5, 9, 12]), r.choice([220, 330, 470, 1000])
    I = V / R * 1000
    graph = {"field": "electronics", "nodes": [N("bat", "battery", 0, 0, volts=V), N("r1", "resistor", 220, 0, ohms=R), N("am", "ammeter", 110, 130)],
             "edges": [E("bat", "p", "r1", "a"), E("r1", "b", "am", "a"), E("am", "b", "bat", "n")]}
    return ({"prompt": F(H("A {V} V battery drives a {R} ohm resistor. What will the ammeter read, in mA?",
                           "{V} V बैटरी {R} ohm रेज़िस्टर चलाती है। एमीटर कितना mA दिखाएगा?",
                           "{V} V ಬ್ಯಾಟರಿ {R} ohm ರೆಸಿಸ್ಟರ್ ನಡೆಸುತ್ತದೆ. ಆಮೀಟರ್ ಎಷ್ಟು mA ತೋರಿಸುತ್ತದೆ?"), V=V, R=R),
             "body": {"input": num_in("mA", 0, 60, 0.1)}},
            {"answer": I, "tol": (0.1, 0.02), "unit": "mA", "steps": [f"I = V / R = {V} / {R} = {fmt(I / 1000, 4)} A = {fmt(I, 2)} mA"],
             "viz": {"kind": "graph", "graph": graph}})


@task("P_E2", "ece", "S36", "predict", 3, H("Predict the ADC reading", "ADC रीडिंग का अनुमान", "ADC ರೀಡಿಂಗ್ ಊಹಿಸಿ"))
def _(r):
    v = round(r.uniform(0.5, 4.5), 2)
    code = round(v / 5 * 1023)
    return ({"prompt": F(H("A 10-bit ADC with a 5 V reference reads a sensor at {v} V. What number does it give?",
                           "5 V रेफ़रेंस वाला 10-bit ADC {v} V पर सेंसर पढ़ता है। यह कौन सी संख्या देगा?",
                           "5 V ರೆಫರೆನ್ಸ್ ಇರುವ 10-bit ADC {v} V ನಲ್ಲಿ ಸೆನ್ಸರ್ ಓದುತ್ತದೆ. ಅದು ಯಾವ ಸಂಖ್ಯೆ ನೀಡುತ್ತದೆ?"), v=v),
             "body": {"input": num_in("", 0, 1023, 1)}},
            {"answer": code, "tol": (2, 0), "steps": [f"10 bits give 0 to 1023. Reading = {v} / 5 x 1023 = {fmt(v / 5 * 1023, 1)}, about {code}."]})


@task("P_E3", "ece", "S35", "predict", 2, H("Count the blinks", "ब्लिंक गिनिए", "ಮಿನುಗು ಎಣಿಸಿ"))
def _(r):
    d = r.choice([200, 250, 500])
    code = f"void loop() {{\n  digitalWrite(LED, HIGH);\n  delay({d});\n  digitalWrite(LED, LOW);\n  delay({d});\n}}"
    n = 10000 // (2 * d)
    return ({"prompt": H("How many times does the LED turn on in 10 seconds?", "10 सेकंड में LED कितनी बार जलेगी?", "10 ಸೆಕೆಂಡುಗಳಲ್ಲಿ LED ಎಷ್ಟು ಬಾರಿ ಬೆಳಗುತ್ತದೆ?"),
             "body": {"code": code, "input": num_in("", 0, 60, 1)}},
            {"answer": n, "tol": (0, 0), "steps": [f"One blink = {d} ms on + {d} ms off = {2 * d} ms.", f"10000 / {2 * d} = {n} blinks."]})


@task("P_L1", "electrical", "S39", "predict", 2, H("Predict the power drawn", "खपत की शक्ति का अनुमान", "ಬಳಸುವ ಶಕ್ತಿ ಊಹಿಸಿ"))
def _(r):
    I, pf = r.choice([4, 6, 8, 10]), r.choice([0.8, 0.85, 0.9])
    P = 230 * I * pf / 1000
    return ({"prompt": F(H("A single phase pump runs at 230 V, {I} A, power factor {pf}. Real power in kW?",
                           "एक सिंगल फ़ेज़ पंप 230 V, {I} A, पावर फ़ैक्टर {pf} पर चलता है। असली शक्ति kW में?",
                           "ಒಂದು ಸಿಂಗಲ್ ಫೇಸ್ ಪಂಪ್ 230 V, {I} A, ಪವರ್ ಫ್ಯಾಕ್ಟರ್ {pf} ನಲ್ಲಿ ಓಡುತ್ತದೆ. ನಿಜವಾದ ಶಕ್ತಿ kW ನಲ್ಲಿ?"), I=I, pf=pf),
             "body": {"input": num_in("kW", 0, 3, 0.01)}},
            {"answer": P, "tol": (0.02, 0.02), "unit": "kW", "steps": [f"P = V x I x pf = 230 x {I} x {pf} = {fmt(P * 1000)} W = {fmt(P, 2)} kW"]})


@task("P_L2", "electrical", "S39", "predict", 3, H("Three phase power", "थ्री फ़ेज़ शक्ति", "ಮೂರು ಫೇಸ್ ಶಕ್ತಿ"))
def _(r):
    I, pf = r.choice([10, 15, 20]), r.choice([0.8, 0.85])
    P = math.sqrt(3) * 415 * I * pf / 1000
    return ({"prompt": F(H("A three phase motor: 415 V line, {I} A line current, power factor {pf}. Real power in kW?",
                           "एक थ्री फ़ेज़ मोटर: 415 V लाइन, {I} A लाइन करंट, पावर फ़ैक्टर {pf}। असली शक्ति kW में?",
                           "ಮೂರು ಫೇಸ್ ಮೋಟಾರ್: 415 V ಲೈನ್, {I} A ಲೈನ್ ಕರೆಂಟ್, ಪವರ್ ಫ್ಯಾಕ್ಟರ್ {pf}. ನಿಜವಾದ ಶಕ್ತಿ kW ನಲ್ಲಿ?"), I=I, pf=pf),
             "body": {"input": num_in("kW", 0, 20, 0.1)}},
            {"answer": P, "tol": (0.1, 0.02), "unit": "kW", "steps": [f"P = sqrt(3) x VL x IL x pf = 1.732 x 415 x {I} x {pf} = {fmt(P, 2)} kW"]})


@task("P_L3", "electrical", "S40", "predict", 1, H("Transformer output", "ट्रांसफ़ॉर्मर आउटपुट", "ಟ್ರಾನ್ಸ್‌ಫಾರ್ಮರ್ ಔಟ್‌ಪುಟ್"))
def _(r):
    ns = r.choice([50, 100, 120, 200])
    vs = 230 * ns / 1000
    graph = {"field": "electrical", "nodes": [N("ac", "ac", 0, 0, vrms=230, hz=50), N("tr", "transformer", 220, 0, np=1000, ns=ns),
                                               N("mo", "motor", 220, 140, ohms=10, ratedV=round(vs))],
             "edges": [E("ac", "p", "tr", "a"), E("tr", "b", "mo", "a")]}
    return ({"prompt": F(H("230 V into a transformer with 1000 primary and {ns} secondary turns. Output voltage?",
                           "1000 प्राइमरी और {ns} सेकेंडरी टर्न वाले ट्रांसफ़ॉर्मर में 230 V। आउटपुट वोल्टेज?",
                           "1000 ಪ್ರೈಮರಿ ಮತ್ತು {ns} ಸೆಕೆಂಡರಿ ಸುತ್ತುಗಳ ಟ್ರಾನ್ಸ್‌ಫಾರ್ಮರ್‌ಗೆ 230 V. ಔಟ್‌ಪುಟ್ ವೋಲ್ಟೇಜ್?"), ns=ns),
             "body": {"input": num_in("V", 0, 100, 0.1)}},
            {"answer": vs, "tol": (0.2, 0.02), "unit": "V", "steps": [f"Vs = Vp x Ns / Np = 230 x {ns} / 1000 = {fmt(vs, 2)} V"],
             "viz": {"kind": "graph", "graph": graph}})


@task("P_C1", "chemical", "S43", "predict", 2, H("Weigh out NaOH", "NaOH तौलिए", "NaOH ತೂಕ ಮಾಡಿ"))
def _(r):
    M, V = r.choice([0.1, 0.2, 0.5]), r.choice([250, 500, 1000])
    g = M * V / 1000 * 40
    return ({"prompt": F(H("How many grams of NaOH (40 g/mol) make {V} mL of {M} M solution?",
                           "{M} M घोल का {V} mL बनाने के लिए कितने ग्राम NaOH (40 g/mol) चाहिए?",
                           "{M} M ದ್ರಾವಣದ {V} mL ಮಾಡಲು ಎಷ್ಟು ಗ್ರಾಂ NaOH (40 g/mol) ಬೇಕು?"), V=V, M=M),
             "body": {"input": num_in("g", 0, 30, 0.1)}},
            {"answer": g, "tol": (0.05, 0.02), "unit": "g", "steps": [f"moles = {M} x {V / 1000} L = {fmt(M * V / 1000, 4)} mol", f"mass = moles x 40 = {fmt(g, 2)} g"]})


@task("P_C2", "chemical", "S43", "predict", 3, H("Mix two streams", "दो धाराएँ मिलाइए", "ಎರಡು ಹರಿವು ಮಿಶ್ರಣ"))
def _(r):
    fa, fb = r.choice([100, 200, 300]), r.choice([100, 150, 250])
    a, b = r.choice([10, 20, 30]), r.choice([40, 50, 60])
    out = (fa * a + fb * b) / (fa + fb)
    return ({"prompt": F(H("Stream A: {fa} kg/h at {a}% salt. Stream B: {fb} kg/h at {b}% salt. Salt % in the mixed outlet?",
                           "धारा A: {fa} kg/h, {a}% नमक। धारा B: {fb} kg/h, {b}% नमक। मिले हुए आउटलेट में नमक % कितना?",
                           "ಹರಿವು A: {fa} kg/h, {a}% ಉಪ್ಪು. ಹರಿವು B: {fb} kg/h, {b}% ಉಪ್ಪು. ಮಿಶ್ರ ಔಟ್‌ಲೆಟ್‌ನಲ್ಲಿ ಉಪ್ಪು % ಎಷ್ಟು?"), fa=fa, fb=fb, a=a, b=b),
             "body": {"input": num_in("%", 0, 100, 0.1)}},
            {"answer": out, "tol": (0.2, 0.01), "unit": "%", "steps": [f"Salt in = {fa} x {a}% + {fb} x {b}% = {fmt((fa * a + fb * b) / 100)} kg/h",
                                                                   f"Total flow = {fa + fb} kg/h, so {fmt(out, 2)}%"]})


@task("P_C3", "chemical", "S44", "predict", 1, H("pH of a strong acid", "प्रबल अम्ल का pH", "ಪ್ರಬಲ ಆಮ್ಲದ pH"))
def _(r):
    c = r.choice([0.1, 0.01, 0.001, 0.05, 0.02])
    ph = -math.log10(c)
    return ({"prompt": F(H("What is the pH of {c} M HCl?", "{c} M HCl का pH क्या है?", "{c} M HCl ನ pH ಎಷ್ಟು?"), c=c),
             "body": {"input": num_in("", 0, 14, 0.01)}},
            {"answer": ph, "tol": (0.05, 0), "steps": [f"HCl is strong, so [H+] = {c} M.", f"pH = -log10({c}) = {fmt(ph, 2)}"]})


@task("P_M1", "math", "S49", "predict", 2, H("Two dice", "दो पासे", "ಎರಡು ದಾಳ"))
def _(r):
    s = r.choice([4, 5, 6, 8, 9, 10])
    ways = sum(1 for a in range(1, 7) for b in range(1, 7) if a + b == s)
    return ({"prompt": F(H("Two fair dice are rolled. Probability that the sum is {s}? Give a decimal.",
                           "दो पासे फेंके गए। जोड़ {s} आने की प्रायिकता? दशमलव में बताइए।",
                           "ಎರಡು ದಾಳ ಎಸೆಯಲಾಗಿದೆ. ಮೊತ್ತ {s} ಬರುವ ಸಂಭವನೀಯತೆ? ದಶಮಾಂಶದಲ್ಲಿ ನೀಡಿ."), s=s),
             "body": {"input": num_in("", 0, 1, 0.001)}},
            {"answer": ways / 36, "tol": (0.006, 0), "steps": [f"{ways} of the 36 outcomes add to {s}.", f"{ways} / 36 = {fmt(ways / 36, 4)}"]})


@task("P_M2", "math", "S50", "predict", 2, H("Determinant", "सारणिक", "ಡಿಟರ್ಮಿನೆಂಟ್"))
def _(r):
    a, b, c, d = (r.randint(-5, 9) for _ in range(4))
    return ({"prompt": H("Find the determinant of the matrix.", "आव्यूह का सारणिक निकालिए।", "ಮ್ಯಾಟ್ರಿಕ್ಸ್‌ನ ಡಿಟರ್ಮಿನೆಂಟ್ ಕಂಡುಹಿಡಿಯಿರಿ."),
             "body": {"matrix": [[a, b], [c, d]], "input": num_in()}},
            {"answer": a * d - b * c, "tol": (0, 0), "steps": [f"det = a d - b c = {a} x {d} - {b} x {c} = {a * d - b * c}"]})


@task("P_M3", "math", "S51", "predict", 2, H("Slope of a curve", "वक्र का ढाल", "ವಕ್ರದ ಇಳಿಜಾರು"))
def _(r):
    a, b, x0 = r.choice([1, 2, 3, -1]), r.choice([-4, -2, 1, 3]), r.choice([-2, -1, 1, 2, 3])
    slope = 2 * a * x0 + b
    return ({"prompt": F(H("f(x) = {a} x\u00b2 + ({b}) x. What is the slope of the curve at x = {x0}?",
                           "f(x) = {a} x\u00b2 + ({b}) x। x = {x0} पर वक्र का ढाल क्या है?",
                           "f(x) = {a} x\u00b2 + ({b}) x. x = {x0} ನಲ್ಲಿ ವಕ್ರದ ಇಳಿಜಾರು ಎಷ್ಟು?"), a=a, b=b, x0=x0),
             "body": {"input": num_in("", -30, 30, 0.5)}},
            {"answer": slope, "tol": (0, 0), "steps": [f"f'(x) = 2 x {a} x + ({b})", f"f'({x0}) = {slope}"],
             "viz": {"kind": "tangent", "a": a, "b": b, "x0": x0}})


@task("P_M4", "math", "S52", "predict", 1, H("Up then down", "पहले बढ़ा, फिर घटा", "ಮೊದಲು ಏರಿಕೆ, ನಂತರ ಇಳಿಕೆ"))
def _(r):
    p0, up, dn = r.choice([500, 800, 1200, 2000]), r.choice([10, 20, 25]), r.choice([10, 20, 25])
    final = p0 * (1 + up / 100) * (1 - dn / 100)
    return ({"prompt": F(H("A Rs {p} item's price rises {u}%, then falls {d}%. New price?",
                           "Rs {p} की चीज़ का दाम {u}% बढ़ा, फिर {d}% घटा। नया दाम?",
                           "Rs {p} ವಸ್ತುವಿನ ಬೆಲೆ {u}% ಏರಿ ನಂತರ {d}% ಇಳಿಯಿತು. ಹೊಸ ಬೆಲೆ?"), p=p0, u=up, d=dn),
             "body": {"input": num_in("Rs", 0, 3000, 1)}},
            {"answer": final, "tol": (1, 0), "unit": "Rs", "steps": [f"{p0} x {1 + up / 100} = {fmt(p0 * (1 + up / 100))}",
                                                                 f"x {1 - dn / 100} = {fmt(final)}. Percent changes do not cancel."]})


@task("P_A1", "ai", "S54", "predict", 2, H("Neuron output", "न्यूरॉन आउटपुट", "ನ್ಯೂರಾನ್ ಔಟ್‌ಪುಟ್"))
def _(r):
    w1, w2, b = r.choice([0.5, -1, 2]), r.choice([1.5, -0.5, 1]), r.choice([-1, 0.5, 1])
    x1, x2 = r.choice([1, 2, 3]), r.choice([-1, 2, 4])
    z = w1 * x1 + w2 * x2 + b
    return ({"prompt": F(H("A neuron with ReLU: weights w1 = {w1}, w2 = {w2}, bias {b}. Inputs x1 = {x1}, x2 = {x2}. Output?",
                           "ReLU वाला न्यूरॉन: भार w1 = {w1}, w2 = {w2}, बायस {b}। इनपुट x1 = {x1}, x2 = {x2}। आउटपुट?",
                           "ReLU ಇರುವ ನ್ಯೂರಾನ್: ತೂಕ w1 = {w1}, w2 = {w2}, ಬಯಾಸ್ {b}. ಇನ್‌ಪುಟ್ x1 = {x1}, x2 = {x2}. ಔಟ್‌ಪುಟ್?"), w1=w1, w2=w2, b=b, x1=x1, x2=x2),
             "body": {"input": num_in("", -10, 20, 0.5)}},
            {"answer": max(0, z), "tol": (0.01, 0), "steps": [f"z = {w1} x {x1} + {w2} x {x2} + {b} = {fmt(z)}", f"ReLU(z) = max(0, z) = {fmt(max(0, z))}"]})


@task("P_F1", "finance", "S59", "predict", 3, H("Most you should pay today", "आज ज़्यादा से ज़्यादा कितना दें", "ಇಂದು ಗರಿಷ್ಠ ಎಷ್ಟು ಕೊಡಬೇಕು"))
def _(r):
    flows = [r.choice([30000, 40000, 50000]) for _ in range(3)]
    d = r.choice([8, 10, 12])
    pv = sum(c / (1 + d / 100) ** (t + 1) for t, c in enumerate(flows))
    return ({"prompt": F(H("A machine will earn {f} at the end of years 1, 2 and 3. At a {d}% discount rate, what is the most you should pay for it today (NPV = 0)?",
                           "एक मशीन साल 1, 2 और 3 के अंत में {f} कमाएगी। {d}% डिस्काउंट दर पर आज इसके लिए ज़्यादा से ज़्यादा कितना देना चाहिए (NPV = 0)?",
                           "ಒಂದು ಯಂತ್ರ 1, 2, 3 ನೇ ವರ್ಷದ ಕೊನೆಯಲ್ಲಿ {f} ಗಳಿಸುತ್ತದೆ. {d}% ಡಿಸ್ಕೌಂಟ್ ದರದಲ್ಲಿ ಇಂದು ಗರಿಷ್ಠ ಎಷ್ಟು ಕೊಡಬೇಕು (NPV = 0)?"),
                         f=", ".join(rs(x) for x in flows), d=d),
             "body": {"input": num_in("Rs")}},
            {"answer": pv, "tol": (0, 0.01), "unit": "Rs", "steps": [f"Year {t + 1}: {rs(c)} / {fmt(1 + d / 100)}^{t + 1} = {rs(c / (1 + d / 100) ** (t + 1))}" for t, c in enumerate(flows)]
             + [f"Total present value = {rs(pv)}. Pay more than this and NPV goes negative."]})


@task("P_F2", "finance", "S60", "predict", 2, H("Invoice with GST", "GST के साथ बिल", "GST ಸಹಿತ ಬಿಲ್"))
def _(r):
    base, g = r.choice([1200, 2500, 4800, 7500]), r.choice([5, 12, 18])
    tot = base * (1 + g / 100)
    return ({"prompt": F(H("Goods worth Rs {b} before tax, GST at {g}%. Total invoice amount?",
                           "कर से पहले Rs {b} का सामान, GST {g}%। कुल बिल राशि?",
                           "ತೆರಿಗೆ ಮುನ್ನ Rs {b} ಸರಕು, GST {g}%. ಒಟ್ಟು ಬಿಲ್ ಮೊತ್ತ?"), b=base, g=g),
             "body": {"input": num_in("Rs")}},
            {"answer": tot, "tol": (1, 0), "unit": "Rs", "steps": [f"GST = {base} x {g}% = {fmt(base * g / 100)}", f"Total = {fmt(tot)}"]})


@task("P_F3", "finance", "S60", "predict", 3, H("GST inside a price", "दाम में छिपा GST", "ಬೆಲೆಯೊಳಗಿನ GST"))
def _(r):
    tot, g = r.choice([1180, 2360, 5900, 1050, 2240]), r.choice([18, 5, 12])
    gst = tot * g / (100 + g)
    return ({"prompt": F(H("A bill shows Rs {t} including {g}% GST. How much of it is GST?",
                           "बिल पर {g}% GST सहित Rs {t} है। इसमें GST कितना है?",
                           "ಬಿಲ್‌ನಲ್ಲಿ {g}% GST ಸಹಿತ Rs {t} ಇದೆ. ಅದರಲ್ಲಿ GST ಎಷ್ಟು?"), t=tot, g=g),
             "body": {"input": num_in("Rs")}},
            {"answer": gst, "tol": (1, 0), "unit": "Rs", "steps": [f"GST = total x {g} / (100 + {g}) = {fmt(gst, 2)}", f"Not {fmt(tot * g / 100)}: the {g}% is on the price before tax."]})


def _rand_date(r):
    return date(2023, 1, 1) + timedelta(days=r.randint(0, 600))


@task("P_N1", "law", "S62", "predict", 2, H("Last date to file", "दायर करने की आख़िरी तारीख़", "ದಾಖಲಿಸಲು ಕೊನೆಯ ದಿನಾಂಕ"))
def _(r):
    d0 = _rand_date(r)
    end = canvas.add_years(d0, 3)
    return ({"prompt": F(H("Money was lent on {d} with no date fixed for repayment. Under the Limitation Act, what is the last date to file a suit to recover it?",
                           "{d} को पैसा उधार दिया गया, लौटाने की तारीख़ तय नहीं थी। परिसीमा अधिनियम के तहत वसूली का मुक़दमा दायर करने की आख़िरी तारीख़ क्या है?",
                           "{d} ರಂದು ಹಣ ಸಾಲ ನೀಡಲಾಯಿತು, ಮರುಪಾವತಿ ದಿನಾಂಕ ನಿಗದಿಯಾಗಿರಲಿಲ್ಲ. ಕಾಲಮಿತಿ ಕಾಯ್ದೆಯಡಿ ವಸೂಲಿ ದಾವೆ ಹೂಡಲು ಕೊನೆಯ ದಿನಾಂಕ ಯಾವುದು?"), d=d0.isoformat()),
             "body": {"input": {"kind": "date"}}},
            {"date": end.isoformat(), "tol_days": 1, "steps": ["Article 19: 3 years from the date the loan is made.", f"{d0.isoformat()} + 3 years = {end.isoformat()}"]})


@task("P_N2", "law", "S65", "predict", 3, H("Cheque bounce notice deadline", "चेक बाउंस नोटिस की समय सीमा", "ಚೆಕ್ ಬೌನ್ಸ್ ನೋಟಿಸ್ ಗಡುವು"))
def _(r):
    d0 = _rand_date(r)
    end = d0 + timedelta(days=30)
    return ({"prompt": F(H("Your client received the bank's cheque return memo on {d}. By what date must the demand notice under section 138 of the NI Act be sent?",
                           "आपके ग्राहक को {d} को बैंक का चेक रिटर्न मेमो मिला। NI अधिनियम की धारा 138 के तहत माँग नोटिस किस तारीख़ तक भेजना ज़रूरी है?",
                           "ನಿಮ್ಮ ಕಕ್ಷಿದಾರರಿಗೆ {d} ರಂದು ಬ್ಯಾಂಕ್ ಚೆಕ್ ರಿಟರ್ನ್ ಮೆಮೊ ಸಿಕ್ಕಿತು. NI ಕಾಯ್ದೆಯ ಸೆಕ್ಷನ್ 138 ಅಡಿ ಬೇಡಿಕೆ ನೋಟಿಸ್ ಯಾವ ದಿನಾಂಕದೊಳಗೆ ಕಳುಹಿಸಬೇಕು?"), d=d0.isoformat()),
             "body": {"input": {"kind": "date"}}},
            {"date": end.isoformat(), "tol_days": 1, "steps": ["Section 138(b): notice within 30 days of receiving the information from the bank.", f"{d0.isoformat()} + 30 days = {end.isoformat()}"]})


# ============================================================================
# FIX tasks (tap the faulty line, then supply the fix)
# ============================================================================
FIX_CODE = H("Type the corrected line", "सही की हुई लाइन लिखिए", "ಸರಿಪಡಿಸಿದ ಸಾಲು ಬರೆಯಿರಿ")
FIX_NUM = H("Type the correct value", "सही मान लिखिए", "ಸರಿಯಾದ ಮೌಲ್ಯ ಬರೆಯಿರಿ")
FIX_TEXT = H("Rewrite it correctly", "इसे सही लिखिए", "ಇದನ್ನು ಸರಿಯಾಗಿ ಬರೆಯಿರಿ")


@task("X_S1", "software", "S07", "fix", 2, H("Fix the average", "औसत ठीक कीजिए", "ಸರಾಸರಿ ಸರಿಪಡಿಸಿ"))
def _(r):
    lines = ["def average(marks):", "    total = 0", "    for i in range(1, len(marks)):", "        total += marks[i]",
             "    return total / len(marks)", "", f"print(average([{', '.join(str(r.randint(40, 95)) for _ in range(4))}]))"]
    return ({"prompt": H("This prints a wrong average. Tap the faulty line, then fix it.", "यह गलत औसत छापता है। गलत लाइन पर टैप कीजिए, फिर ठीक कीजिए।",
                         "ಇದು ತಪ್ಪು ಸರಾಸರಿ ಮುದ್ರಿಸುತ್ತದೆ. ತಪ್ಪು ಸಾಲನ್ನು ಟ್ಯಾಪ್ ಮಾಡಿ, ನಂತರ ಸರಿಪಡಿಸಿ."),
             "body": {"style": "code", "lines": lines, "fix": {"kind": "text", "label": FIX_CODE, "prefill": True}}},
            {"line": 2, "re": [r"for i in range\(\s*(0\s*,\s*)?len\(marks\)\s*\)\s*:?", r"for \w+ in marks\s*:?"], "hint": "range(1, ...) skips the first mark."})


@task("X_S2", "software", "S02", "fix", 3, H("Fix the age check", "उम्र की जाँच ठीक कीजिए", "ವಯಸ್ಸಿನ ಪರಿಶೀಲನೆ ಸರಿಪಡಿಸಿ"))
def _(r):
    age = r.choice([18, 21])
    lines = ["function canVote(age) {", f"  if (age = {age}) {{", "    return true", "  }", f"  return age > {age}", "}"]
    return ({"prompt": F(H("canVote(12) returns true. Tap the faulty line and fix it.", "canVote(12) true लौटाता है। गलत लाइन पर टैप करके ठीक कीजिए।",
                           "canVote(12) true ಹಿಂತಿರುಗಿಸುತ್ತದೆ. ತಪ್ಪು ಸಾಲನ್ನು ಟ್ಯಾಪ್ ಮಾಡಿ ಸರಿಪಡಿಸಿ.")),
             "body": {"style": "code", "lines": lines, "fix": {"kind": "text", "label": FIX_CODE, "prefill": True}}},
            {"line": 1, "re": [rf"if \(\s*age\s*===?\s*{age}\s*\)", rf"if \(\s*age\s*>=\s*{age}\s*\)"], "hint": "= assigns, == or === compares."})


@task("X_S3", "software", "S05", "fix", 3, H("Fix the SQL filter", "SQL फ़िल्टर ठीक कीजिए", "SQL ಫಿಲ್ಟರ್ ಸರಿಪಡಿಸಿ"))
def _(r):
    n = r.choice([3, 5, 10])
    lines = ["SELECT city, COUNT(*) AS orders", "FROM orders", f"WHERE COUNT(*) > {n}", "GROUP BY city"]
    return ({"prompt": F(H("This query should list cities with more than {n} orders, but it errors. Tap the faulty line and write the right clause.",
                           "यह क्वेरी {n} से ज़्यादा ऑर्डर वाले शहर दिखाए, पर एरर देती है। गलत लाइन पर टैप करके सही क्लॉज़ लिखिए।",
                           "ಈ ಕ್ವೆರಿ {n} ಕ್ಕಿಂತ ಹೆಚ್ಚು ಆರ್ಡರ್ ಇರುವ ನಗರಗಳನ್ನು ತೋರಿಸಬೇಕು, ಆದರೆ ದೋಷ ನೀಡುತ್ತದೆ. ತಪ್ಪು ಸಾಲು ಟ್ಯಾಪ್ ಮಾಡಿ ಸರಿಯಾದ ಕ್ಲಾಸ್ ಬರೆಯಿರಿ."), n=n),
             "body": {"style": "code", "lines": lines, "fix": {"kind": "text", "label": FIX_CODE, "prefill": True}}},
            {"line": 2, "re": [rf"having count\(\*\)\s*>\s*{n}", rf"having orders\s*>\s*{n}"], "hint": "Filter groups with HAVING, after GROUP BY."})


@task("X_S4", "software", "S20", "fix", 3, H("Fix the network settings", "नेटवर्क सेटिंग ठीक कीजिए", "ನೆಟ್‌ವರ್ಕ್ ಸೆಟ್ಟಿಂಗ್ ಸರಿಪಡಿಸಿ"))
def _(r):
    o = r.choice([1, 10, 20])
    bad = r.randint(0, 3)
    rows = []
    for i in range(4):
        gw = f"192.168.{o}.1" if i != bad else f"192.168.{o + 1}.1"
        rows.append([f"PC{i + 1}", f"192.168.{o}.{11 + i}", "255.255.255.0", gw])
    return ({"prompt": H("One office PC cannot reach the internet. Tap its row and type the right gateway.",
                         "ऑफ़िस का एक PC इंटरनेट तक नहीं पहुँचता। उसकी पंक्ति पर टैप करके सही गेटवे लिखिए।",
                         "ಕಚೇರಿಯ ಒಂದು PC ಇಂಟರ್ನೆಟ್ ತಲುಪುತ್ತಿಲ್ಲ. ಅದರ ಸಾಲನ್ನು ಟ್ಯಾಪ್ ಮಾಡಿ ಸರಿಯಾದ ಗೇಟ್‌ವೇ ಬರೆಯಿರಿ."),
             "body": {"style": "table", "cols": ["PC", "IP address", "Mask", "Gateway"], "rows": rows,
                      "fix": {"kind": "text", "label": FIX_NUM, "prefill": False}}},
            {"line": bad, "re": [rf"^192\.168\.{o}\.1$"], "hint": "The gateway must be in the PC's own subnet."})


@task("X_S5", "software", "S16", "fix", 2, H("Fix the customer email", "ग्राहक ईमेल ठीक कीजिए", "ಗ್ರಾಹಕ ಇಮೇಲ್ ಸರಿಪಡಿಸಿ"))
def _(r):
    t = r.randint(4000, 9000)
    lines = ["Dear Ms Rao,", f"Thank you for raising ticket #{t} about the failed payment.",
             "This happened because you did not read the instructions properly.",
             "We have reversed the charge; it will reach your account in 3 working days.", "Regards, Support team"]
    return ({"prompt": H("One sentence in this support email will upset the customer. Tap it and rewrite it.",
                         "इस सपोर्ट ईमेल का एक वाक्य ग्राहक को नाराज़ करेगा। उस पर टैप करके दोबारा लिखिए।",
                         "ಈ ಸಪೋರ್ಟ್ ಇಮೇಲ್‌ನ ಒಂದು ವಾಕ್ಯ ಗ್ರಾಹಕರನ್ನು ಬೇಸರಗೊಳಿಸುತ್ತದೆ. ಅದನ್ನು ಟ್ಯಾಪ್ ಮಾಡಿ ಮತ್ತೆ ಬರೆಯಿರಿ."),
             "body": {"style": "text", "lines": lines, "fix": {"kind": "text", "label": FIX_TEXT, "prefill": False}}},
            {"line": 2, "kw_any": ["sorry", "apolog", "understand", "regret", "inconvenience", "माफ़", "क्षमा", "ಕ್ಷಮಿ"],
             "kw_none": ["you did not", "your fault", "you didn't", "properly"], "hint": "Own the problem, do not blame the customer."})


@task("X_E1", "ece", "S35", "fix", 3, H("Fix the blink code", "ब्लिंक कोड ठीक कीजिए", "ಬ್ಲಿಂಕ್ ಕೋಡ್ ಸರಿಪಡಿಸಿ"))
def _(r):
    pin = r.choice([5, 9, 13])
    lines = [f"#define LED_PIN {pin}", "void setup() {", "  pinMode(LED_PIN, INPUT);", "}", "void loop() {",
             "  digitalWrite(LED_PIN, HIGH);", "  delay(500);", "  digitalWrite(LED_PIN, LOW);", "  delay(500);", "}"]
    return ({"prompt": H("The LED stays dark. Tap the faulty line and fix it.", "LED बंद रहती है। गलत लाइन पर टैप करके ठीक कीजिए।",
                         "LED ಆರಿಯೇ ಇರುತ್ತದೆ. ತಪ್ಪು ಸಾಲನ್ನು ಟ್ಯಾಪ್ ಮಾಡಿ ಸರಿಪಡಿಸಿ."),
             "body": {"style": "code", "lines": lines, "fix": {"kind": "text", "label": FIX_CODE, "prefill": True}}},
            {"line": 2, "re": [rf"pinmode\(\s*(led_pin|{pin})\s*,\s*output\s*\)"], "hint": "A pin that drives an LED must be an OUTPUT."})


@task("X_E2", "ece", "S33", "fix", 2, H("Fix the parts list", "पुर्ज़ों की सूची ठीक कीजिए", "ಭಾಗಗಳ ಪಟ್ಟಿ ಸರಿಪಡಿಸಿ"))
def _(r):
    V = r.choice([5, 9, 12])
    R = (V - 2) / 0.015
    rows = [["Supply", f"{V} V"], ["LED", "red, 2 V, 15 mA"], ["Resistor", f"{fmt(R / 10, 0)} ohm"], ["Board", "single sided"]]
    return ({"prompt": F(H("This LED driver parts list has one wrong value. Tap it and type the right value in ohm or volts.",
                           "इस LED ड्राइवर की पुर्ज़ा सूची में एक मान गलत है। उस पर टैप करके सही मान ohm या volt में लिखिए।",
                           "ಈ LED ಡ್ರೈವರ್ ಭಾಗಗಳ ಪಟ್ಟಿಯಲ್ಲಿ ಒಂದು ಮೌಲ್ಯ ತಪ್ಪಾಗಿದೆ. ಅದನ್ನು ಟ್ಯಾಪ್ ಮಾಡಿ ಸರಿಯಾದ ಮೌಲ್ಯವನ್ನು ohm ಅಥವಾ volt ನಲ್ಲಿ ಬರೆಯಿರಿ.")),
             "body": {"style": "table", "cols": ["Part", "Value"], "rows": rows, "fix": {"kind": "number", "label": FIX_NUM, "unit": "ohm"}}},
            {"line": 2, "num": [R, 180 if V == 5 else 470 if V == 9 else 680], "tol": R * 0.1, "hint": f"R = (V - 2) / 0.015 = {fmt(R)} ohm."})


@task("X_L1", "electrical", "S42", "fix", 3, H("Fix the circuit schedule", "सर्किट शेड्यूल ठीक कीजिए", "ಸರ್ಕ್ಯೂಟ್ ವೇಳಾಪಟ್ಟಿ ಸರಿಪಡಿಸಿ"))
def _(r):
    rows = [["Lights", "1.5 mm\u00b2", "10 A"], ["Sockets", "2.5 mm\u00b2", "16 A"], ["Geyser", "4 mm\u00b2", "25 A"], ["Fans", "1.5 mm\u00b2", "6 A"]]
    bad = r.choice([0, 1, 3])
    rows[bad][2] = "32 A"
    ok = {"1.5 mm\u00b2": [6, 10], "2.5 mm\u00b2": [16, 20]}[rows[bad][1]]
    return ({"prompt": H("One MCB in this house wiring schedule is too big for its cable and will let the cable overheat. Tap the row and type a safe MCB rating in A.",
                         "इस घर की वायरिंग शेड्यूल में एक MCB अपने केबल के लिए बहुत बड़ा है और केबल गरम होने देगा। पंक्ति पर टैप करके सुरक्षित MCB रेटिंग A में लिखिए।",
                         "ಈ ಮನೆ ವೈರಿಂಗ್ ವೇಳಾಪಟ್ಟಿಯಲ್ಲಿ ಒಂದು MCB ಅದರ ಕೇಬಲ್‌ಗೆ ತುಂಬಾ ದೊಡ್ಡದು, ಕೇಬಲ್ ಬಿಸಿಯಾಗಲು ಬಿಡುತ್ತದೆ. ಸಾಲು ಟ್ಯಾಪ್ ಮಾಡಿ ಸುರಕ್ಷಿತ MCB ರೇಟಿಂಗ್ A ನಲ್ಲಿ ಬರೆಯಿರಿ."),
             "body": {"style": "table", "cols": ["Circuit", "Cable", "MCB"], "rows": rows, "fix": {"kind": "number", "label": FIX_NUM, "unit": "A"}}},
            {"line": bad, "num": ok, "tol": 0, "hint": "1.5 mm\u00b2 copper takes 6 or 10 A MCBs; 2.5 mm\u00b2 takes 16 or 20 A."})


@task("X_C1", "chemical", "S47", "fix", 3, H("Fix the titration record", "टाइट्रेशन रिकॉर्ड ठीक कीजिए", "ಟೈಟ್ರೇಷನ್ ದಾಖಲೆ ಸರಿಪಡಿಸಿ"))
def _(r):
    rows, bad = [], r.randint(0, 2)
    start = 0.0
    for i in range(3):
        ini = round(start + r.choice([0.0, 0.1, 0.2, 0.5]), 1)
        titre = round(r.uniform(18.0, 18.4), 1)
        fin = round(ini + titre, 1)
        shown = titre if i != bad else round(titre + r.choice([1.0, -1.0, 0.9]), 1)
        rows.append([f"Trial {i + 1}", f"{ini:.1f}", f"{fin:.1f}", f"{shown:.1f}"])
        if i == bad:
            right = titre
        start = 0.0
    return ({"prompt": H("One titre in this lab notebook is calculated wrong. Tap the row and type the right titre in mL.",
                         "इस लैब नोटबुक में एक टाइटर गलत निकाला गया है। पंक्ति पर टैप करके सही टाइटर mL में लिखिए।",
                         "ಈ ಲ್ಯಾಬ್ ನೋಟ್‌ಬುಕ್‌ನಲ್ಲಿ ಒಂದು ಟೈಟರ್ ತಪ್ಪಾಗಿ ಲೆಕ್ಕ ಹಾಕಲಾಗಿದೆ. ಸಾಲು ಟ್ಯಾಪ್ ಮಾಡಿ ಸರಿಯಾದ ಟೈಟರ್ mL ನಲ್ಲಿ ಬರೆಯಿರಿ."),
             "body": {"style": "table", "cols": ["Trial", "Initial (mL)", "Final (mL)", "Titre (mL)"], "rows": rows,
                      "fix": {"kind": "number", "label": FIX_NUM, "unit": "mL"}}},
            {"line": bad, "num": right, "tol": 0.05, "hint": "Titre = final reading - initial reading."})


@task("X_M1", "math", "S48", "fix", 2, H("Find the wrong step", "गलत चरण खोजिए", "ತಪ್ಪು ಹಂತ ಹುಡುಕಿ"))
def _(r):
    a, x, b = r.choice([2, 3, 4, 5]), r.randint(2, 9), r.randint(3, 15)
    c = a * x + b
    bad = r.choice([1, 2])
    l1 = f"{a}x = {c - b}" if bad != 1 else f"{a}x = {c + b}"
    l2 = f"x = {x}" if bad != 2 else f"x = {x + 1}"
    if bad == 1:
        l2 = f"x = {fmt((c + b) / a)}"
    lines = [f"{a}x + {b} = {c}", l1, l2]
    return ({"prompt": H("A student solved this equation. Tap the first wrong step and type its correct right-hand side value.",
                         "एक छात्र ने यह समीकरण हल किया। पहले गलत चरण पर टैप करके उसके दाईं ओर का सही मान लिखिए।",
                         "ಒಬ್ಬ ವಿದ್ಯಾರ್ಥಿ ಈ ಸಮೀಕರಣ ಬಿಡಿಸಿದ್ದಾನೆ. ಮೊದಲ ತಪ್ಪು ಹಂತ ಟ್ಯಾಪ್ ಮಾಡಿ, ಅದರ ಬಲಭಾಗದ ಸರಿಯಾದ ಮೌಲ್ಯ ಬರೆಯಿರಿ."),
             "body": {"style": "code", "lines": lines, "fix": {"kind": "number", "label": FIX_NUM}}},
            {"line": bad, "num": c - b if bad == 1 else x, "tol": 0, "hint": "Subtract the same number on both sides, then divide."})


@task("X_A1", "ai", "S56", "fix", 2, H("Fix the evaluation", "मूल्यांकन ठीक कीजिए", "ಮೌಲ್ಯಮಾಪನ ಸರಿಪಡಿಸಿ"))
def _(r):
    lines = ["X_train, X_test, y_train, y_test = split(X, y, test=0.25)", "model.fit(X_train, y_train)",
             "pred = model.predict(X_train)", "print(accuracy(y_test, pred))"]
    return ({"prompt": H("This evaluation is broken. Tap the faulty line and fix it.", "यह मूल्यांकन टूटा है। गलत लाइन पर टैप करके ठीक कीजिए।",
                         "ಈ ಮೌಲ್ಯಮಾಪನ ತಪ್ಪಾಗಿದೆ. ತಪ್ಪು ಸಾಲು ಟ್ಯಾಪ್ ಮಾಡಿ ಸರಿಪಡಿಸಿ."),
             "body": {"style": "code", "lines": lines, "fix": {"kind": "text", "label": FIX_CODE, "prefill": True}}},
            {"line": 2, "re": [r"pred\s*=\s*model\.predict\(\s*x_test\s*\)"], "hint": "Predict on the test set to compare with y_test."})


@task("X_A2", "ai", "S55", "fix", 2, H("Fix the prompt template", "प्रॉम्प्ट टेम्पलेट ठीक कीजिए", "ಪ್ರಾಂಪ್ಟ್ ಟೆಂಪ್ಲೇಟ್ ಸರಿಪಡಿಸಿ"))
def _(r):
    lines = ["You are a support assistant for a bank.", "Answer using only the context below.", "Context: {question}",
             "Question: {question}", "If the answer is not in the context, say you do not know."]
    return ({"prompt": H("The bot makes up answers. Tap the faulty line in this prompt template and fix it.",
                         "बॉट जवाब गढ़ता है। इस प्रॉम्प्ट टेम्पलेट की गलत लाइन पर टैप करके ठीक कीजिए।",
                         "ಬಾಟ್ ಉತ್ತರಗಳನ್ನು ಕಟ್ಟುತ್ತದೆ. ಈ ಪ್ರಾಂಪ್ಟ್ ಟೆಂಪ್ಲೇಟ್‌ನ ತಪ್ಪು ಸಾಲು ಟ್ಯಾಪ್ ಮಾಡಿ ಸರಿಪಡಿಸಿ."),
             "body": {"style": "code", "lines": lines, "fix": {"kind": "text", "label": FIX_CODE, "prefill": True}}},
            {"line": 2, "re": [r"context:\s*\{\s*(context|docs|chunks|documents|retrieved)\s*\}"], "hint": "The retrieved context never reaches the model."})


@task("X_F1", "finance", "S57", "fix", 2, H("Fix the journal entry", "जर्नल एंट्री ठीक कीजिए", "ಜರ್ನಲ್ ಎಂಟ್ರಿ ಸರಿಪಡಿಸಿ"))
def _(r):
    rows = [["Bought stock on credit", "Purchases", "Supplier"], ["Paid rent in cash", "Cash", "Rent"],
            ["Sold goods for cash", "Cash", "Sales"], ["Paid salary by bank", "Salary", "Bank"]]
    r.shuffle(rows)
    bad = next(i for i, x in enumerate(rows) if x[0].startswith("Paid rent"))
    return ({"prompt": H("One journal entry has debit and credit the wrong way round. Tap it and write the right entry as: debit account, credit account.",
                         "एक जर्नल एंट्री में डेबिट और क्रेडिट उल्टे हैं। उस पर टैप करके सही एंट्री लिखिए: डेबिट खाता, क्रेडिट खाता।",
                         "ಒಂದು ಜರ್ನಲ್ ಎಂಟ್ರಿಯಲ್ಲಿ ಡೆಬಿಟ್ ಮತ್ತು ಕ್ರೆಡಿಟ್ ತಿರುಗುಮುರುಗಾಗಿವೆ. ಅದನ್ನು ಟ್ಯಾಪ್ ಮಾಡಿ ಸರಿಯಾದ ಎಂಟ್ರಿ ಬರೆಯಿರಿ: ಡೆಬಿಟ್ ಖಾತೆ, ಕ್ರೆಡಿಟ್ ಖಾತೆ."),
             "body": {"style": "table", "cols": ["Transaction", "Debit", "Credit"], "rows": rows, "fix": {"kind": "text", "label": FIX_TEXT, "prefill": False}}},
            {"line": bad, "re": [r"^(dr\.?\s*)?rent( a/c| account)?\W+(cr\.?\s*)?cash( a/c| account)?$"], "hint": "Rent is an expense: debit Rent, credit Cash."})


@task("X_F2", "finance", "S58", "fix", 3, H("Balance the trial balance", "ट्रायल बैलेंस मिलाइए", "ಟ್ರಯಲ್ ಬ್ಯಾಲೆನ್ಸ್ ಹೊಂದಿಸಿ"))
def _(r):
    dr = [("Cash", r.randint(20, 60) * 1000), ("Stock", r.randint(40, 90) * 1000), ("Rent", r.randint(10, 20) * 1000)]
    cr_cap = sum(v for _, v in dr) - 25000
    cr = [("Capital", cr_cap), ("Creditors", 25000)]
    bad = r.randint(0, 2)
    name, right = dr[bad]
    s = str(right)
    wrong = int(s[0] + s[2] + s[1] + s[3:]) if s[1] != s[2] else right + 9000
    rows = [[n, f"{(wrong if i == bad else v):,}", ""] for i, (n, v) in enumerate(dr)] + [[n, "", f"{v:,}"] for n, v in cr]
    return ({"prompt": H("Debits and credits do not match. One debit amount was typed with two digits swapped. Tap it and type the right amount.",
                         "डेबिट और क्रेडिट नहीं मिलते। एक डेबिट राशि में दो अंक उलट गए हैं। उस पर टैप करके सही राशि लिखिए।",
                         "ಡೆಬಿಟ್ ಮತ್ತು ಕ್ರೆಡಿಟ್ ಹೊಂದುತ್ತಿಲ್ಲ. ಒಂದು ಡೆಬಿಟ್ ಮೊತ್ತದಲ್ಲಿ ಎರಡು ಅಂಕಿಗಳು ಅದಲುಬದಲಾಗಿವೆ. ಅದನ್ನು ಟ್ಯಾಪ್ ಮಾಡಿ ಸರಿಯಾದ ಮೊತ್ತ ಬರೆಯಿರಿ."),
             "body": {"style": "table", "cols": ["Account", "Debit (Rs)", "Credit (Rs)"], "rows": rows, "fix": {"kind": "number", "label": FIX_NUM, "unit": "Rs"}}},
            {"line": bad, "num": right, "tol": 0, "hint": "The difference is divisible by 9, the sign of a transposition."})


@task("X_F3", "finance", "S10", "fix", 2, H("Fix the spreadsheet formula", "स्प्रेडशीट फ़ॉर्मूला ठीक कीजिए", "ಸ್ಪ್ರೆಡ್‌ಶೀಟ್ ಸೂತ್ರ ಸರಿಪಡಿಸಿ"))
def _(r):
    bad = r.randint(0, 3)
    rows = []
    for i in range(4):
        rw = i + 2
        f = f"=B{rw}*C{rw}" if i != bad else f"=B{rw}*C{rw - 1 if rw > 2 else rw + 1}"
        rows.append([f"Row {rw}", ["Rice", "Dal", "Oil", "Sugar"][i], str(r.randint(2, 9)), str(r.randint(40, 180)), f])
    return ({"prompt": H("Each total should be quantity x price on the same row. One formula is wrong. Tap it and type the right formula.",
                         "हर कुल उसी पंक्ति की मात्रा x कीमत होना चाहिए। एक फ़ॉर्मूला गलत है। उस पर टैप करके सही फ़ॉर्मूला लिखिए।",
                         "ಪ್ರತಿ ಒಟ್ಟು ಅದೇ ಸಾಲಿನ ಪ್ರಮಾಣ x ಬೆಲೆ ಆಗಿರಬೇಕು. ಒಂದು ಸೂತ್ರ ತಪ್ಪಾಗಿದೆ. ಅದನ್ನು ಟ್ಯಾಪ್ ಮಾಡಿ ಸರಿಯಾದ ಸೂತ್ರ ಬರೆಯಿರಿ."),
             "body": {"style": "table", "cols": ["", "Item", "Qty (B)", "Price (C)", "Total (D)"], "rows": rows,
                      "fix": {"kind": "text", "label": FIX_CODE, "prefill": True}}},
            {"line": bad, "re": [rf"^=?\s*(b{bad + 2}\s*\*\s*c{bad + 2}|c{bad + 2}\s*\*\s*b{bad + 2}|product\(b{bad + 2}\s*,\s*c{bad + 2}\))$"],
             "hint": "Both references must point to the same row."})


@task("X_N1", "law", "S62", "fix", 3, H("Fix the employment contract", "नौकरी का अनुबंध ठीक कीजिए", "ಉದ್ಯೋಗ ಒಪ್ಪಂದ ಸರಿಪಡಿಸಿ"))
def _(r):
    yrs = r.choice([2, 3, 5])
    lines = ["1. The employee will work as an accounts executive from the joining date.",
             "2. Salary is paid on the last working day of each month.",
             f"3. After leaving, the employee shall not work for any company in India for {yrs} years.",
             "4. Either side may end this contract with one month's written notice."]
    return ({"prompt": H("One clause will not hold up under the Indian Contract Act. Tap it and rewrite it so it can be enforced.",
                         "एक धारा भारतीय अनुबंध अधिनियम में टिक नहीं पाएगी। उस पर टैप करके उसे लागू होने लायक़ दोबारा लिखिए।",
                         "ಒಂದು ಷರತ್ತು ಭಾರತೀಯ ಒಪ್ಪಂದ ಕಾಯ್ದೆಯಡಿ ನಿಲ್ಲುವುದಿಲ್ಲ. ಅದನ್ನು ಟ್ಯಾಪ್ ಮಾಡಿ ಜಾರಿಗೊಳಿಸಬಹುದಾದಂತೆ ಮತ್ತೆ ಬರೆಯಿರಿ."),
             "body": {"style": "text", "lines": lines, "fix": {"kind": "text", "label": FIX_TEXT, "prefill": False}}},
            {"line": 2, "kw_any": ["during", "while employed", "confidential", "solicit", "trade secret", "दौरान", "गोपनीय", "ಸಮಯದಲ್ಲಿ", "ಗೌಪ್ಯ"],
             "kw_none": ["any company in india"], "hint": "Section 27: a restraint after employment is void. Limit it to the job period or to confidentiality."})


@task("X_N2", "law", "S64", "fix", 2, H("Fix the demand in the notice", "नोटिस की माँग ठीक कीजिए", "ನೋಟಿಸ್‌ನ ಬೇಡಿಕೆ ಸರಿಪಡಿಸಿ"))
def _(r):
    inv, paid = r.choice([300000, 450000, 520000]), r.choice([50000, 80000, 100000])
    lines = [f"1. Our client supplied goods under invoice no. {r.randint(100, 999)} for Rs {inv:,}.",
             f"2. You paid Rs {paid:,} on account and nothing after that.",
             f"3. You are called upon to pay Rs {inv + paid:,} within 15 days of this notice.",
             "4. Failing which our client will start legal proceedings at your cost."]
    return ({"prompt": H("The amount demanded in this legal notice does not match the facts. Tap the line and type the right amount in rupees.",
                         "इस क़ानूनी नोटिस में माँगी गई राशि तथ्यों से मेल नहीं खाती। लाइन पर टैप करके सही राशि रुपये में लिखिए।",
                         "ಈ ಕಾನೂನು ನೋಟಿಸ್‌ನಲ್ಲಿ ಕೇಳಿದ ಮೊತ್ತ ಸಂಗತಿಗಳಿಗೆ ಹೊಂದುತ್ತಿಲ್ಲ. ಸಾಲು ಟ್ಯಾಪ್ ಮಾಡಿ ಸರಿಯಾದ ಮೊತ್ತ ರೂಪಾಯಿಗಳಲ್ಲಿ ಬರೆಯಿರಿ."),
             "body": {"style": "text", "lines": lines, "fix": {"kind": "number", "label": FIX_NUM, "unit": "Rs"}}},
            {"line": 2, "num": inv - paid, "tol": 0, "hint": "Demand = invoice - amount already paid."})


# ============================================================================
# EXPLAIN tasks: the open workplace tasks, scored by the rubric scorer
# ============================================================================
EXPLAIN = {"P1": ("software", ["S17", "S05"]), "P4": ("software", ["S09", "S16", "S30"]), "P5": ("software", ["S24", "S23"]),
           "P6": ("software", ["S07", "S01"]), "P7": ("software", ["S26", "S27"]), "P8": ("ece", ["S33", "S38"]),
           "P9": ("ece", ["S36", "S35"]), "P10": ("electrical", ["S40", "S39"]), "P11": ("electrical", ["S41", "S42"]),
           "P12": ("chemical", ["S46", "S45"]), "P13": ("chemical", ["S47", "S44"]), "P14": ("math", ["S49", "S17"]),
           "P15": ("math", ["S52", "S48"]), "P16": ("ai", ["S53", "S15"]), "P17": ("ai", ["S55", "S56"]),
           "P18": ("finance", ["S59", "S17"]), "P19": ("finance", ["S57", "S58"]), "P20": ("law", ["S64", "S62"]),
           "P21": ("law", ["S66", "S63"])}
EXPLAIN_TITLE = H("Explain it in your words", "अपने शब्दों में समझाइए", "ನಿಮ್ಮ ಮಾತುಗಳಲ್ಲಿ ವಿವರಿಸಿ")


def _explain(pid, field, skills):
    def gen(r):
        from .items import TASKS
        t = TASKS[pid]
        body = {"ref": pid}
        if t.get("code"):
            body["code"] = t["code"]
        return {"prompt": H(t["en"], t.get("hi") or t["en"], t.get("kn") or t["en"]), "body": body}, {"ref": pid}
    task("E_" + pid, field, skills[0], "explain", 3, EXPLAIN_TITLE, skills=skills)(gen)


for _pid, (_f, _s) in EXPLAIN.items():
    _explain(_pid, _f, _s)


CRIT = {"attempt": H("Answered the question", "सवाल का जवाब दिया", "ಪ್ರಶ್ನೆಗೆ ಉತ್ತರಿಸಿದೆ"),
        "on_topic": H("Stays on the topic", "विषय पर टिका", "ವಿಷಯದ ಮೇಲೆ ಇದೆ"),
        "relevant": H("Stays on the topic", "विषय पर टिका", "ವಿಷಯದ ಮೇಲೆ ಇದೆ"),
        "understands": H("Shows the core idea", "मुख्य बात समझी", "ಮುಖ್ಯ ವಿಚಾರ ತೋರಿಸಿದೆ"),
        "example": H("Gives an example", "उदाहरण दिया", "ಉದಾಹರಣೆ ನೀಡಿದೆ"),
        "reasoning": H("Gives a reason", "कारण बताया", "ಕಾರಣ ನೀಡಿದೆ"),
        "tradeoff_or_check": H("Mentions a check or a trade-off", "जाँच या समझौते की बात की", "ಪರಿಶೀಲನೆ ಅಥವಾ ರಾಜಿ ಉಲ್ಲೇಖಿಸಿದೆ"),
        "specific": H("Specific detail, not vague", "ठोस बात, धुंधली नहीं", "ನಿರ್ದಿಷ್ಟ ವಿವರ, ಅಸ್ಪಷ್ಟವಲ್ಲ"),
        "ownership": H("Says what they did", "बताया कि ख़ुद क्या किया", "ತಾವು ಏನು ಮಾಡಿದರು ಎಂದು ಹೇಳಿದೆ"),
        "failure_and_fix": H("A real problem and its fix", "असली समस्या और उसका हल", "ನಿಜವಾದ ಸಮಸ್ಯೆ ಮತ್ತು ಪರಿಹಾರ")}


def grade_explain(ans, sec, lang):
    from . import scorer
    text = str(ans.get("text", ""))[:4000]
    s = scorer.score(sec["ref"], text, lang)
    crit = s.get("criteria", {}) or {}
    checks = [C(v, CRIT.get(k, k)) for k, v in crit.items() if isinstance(v, bool)]
    why = F(H("Rubric {n} of 4. {r}", "रूब्रिक 4 में से {n}। {r}", "ರೂಬ್ರಿಕ್ 4 ರಲ್ಲಿ {n}. {r}"), n=s["score"], r=s.get("reason", ""))
    return round(s["score"] / 4, 2), why, \
        {"rubric": s["score"], "criteria": crit, "quotes": s.get("quotes", []), "scorer": s.get("scorer"), "checks": checks}


# ============================================================================
# engine
# ============================================================================
POOL_MAX = 18
PROJECT = {
    "software": H("Build a tiny to-do list page or script that saves tasks to a file. Put the code on GitHub.",
                  "एक छोटा टू-डू लिस्ट पेज या स्क्रिप्ट बनाइए जो काम फ़ाइल में सेव करे। कोड GitHub पर डालिए।",
                  "ಕೆಲಸಗಳನ್ನು ಫೈಲ್‌ನಲ್ಲಿ ಉಳಿಸುವ ಸಣ್ಣ ಟು-ಡು ಪಟ್ಟಿ ಪುಟ ಅಥವಾ ಸ್ಕ್ರಿಪ್ಟ್ ರಚಿಸಿ. ಕೋಡ್ ಅನ್ನು GitHub ಗೆ ಹಾಕಿ."),
    "ece": H("Build an LED blinker or a 2 input logic circuit on the canvas or a breadboard. Photo or screenshot plus a short note.",
             "कैनवस या ब्रेडबोर्ड पर LED ब्लिंकर या 2 इनपुट लॉजिक सर्किट बनाइए। फ़ोटो या स्क्रीनशॉट और छोटा नोट।",
             "ಕ್ಯಾನ್ವಾಸ್ ಅಥವಾ ಬ್ರೆಡ್‌ಬೋರ್ಡ್‌ನಲ್ಲಿ LED ಬ್ಲಿಂಕರ್ ಅಥವಾ 2 ಇನ್‌ಪುಟ್ ಲಾಜಿಕ್ ಸರ್ಕ್ಯೂಟ್ ರಚಿಸಿ. ಫೋಟೋ ಅಥವಾ ಸ್ಕ್ರೀನ್‌ಶಾಟ್ ಮತ್ತು ಸಣ್ಣ ಟಿಪ್ಪಣಿ."),
    "electrical": H("Draw the wiring plan for one room: lights, sockets, MCB sizes and earthing, with your reasons.",
                    "एक कमरे की वायरिंग योजना बनाइए: लाइट, सॉकेट, MCB साइज़ और अर्थिंग, कारण सहित।",
                    "ಒಂದು ಕೋಣೆಯ ವೈರಿಂಗ್ ಯೋಜನೆ ರಚಿಸಿ: ದೀಪಗಳು, ಸಾಕೆಟ್‌ಗಳು, MCB ಗಾತ್ರ ಮತ್ತು ಅರ್ಥಿಂಗ್, ಕಾರಣಗಳೊಂದಿಗೆ."),
    "chemical": H("Write a one page lab method: make 250 mL of 0.1 M NaOH and standardise it, with safety steps.",
                  "एक पेज की लैब विधि लिखिए: 0.1 M NaOH का 250 mL बनाइए और मानकीकरण कीजिए, सुरक्षा चरणों सहित।",
                  "ಒಂದು ಪುಟದ ಲ್ಯಾಬ್ ವಿಧಾನ ಬರೆಯಿರಿ: 0.1 M NaOH ನ 250 mL ಮಾಡಿ ಪ್ರಮಾಣೀಕರಿಸಿ, ಸುರಕ್ಷತಾ ಹಂತಗಳೊಂದಿಗೆ."),
    "math": H("Make a small sheet that shows how a loan or a price change grows month by month, with a chart.",
              "एक छोटी शीट बनाइए जो दिखाए कि लोन या दाम महीने दर महीने कैसे बढ़ता है, चार्ट के साथ।",
              "ಸಾಲ ಅಥವಾ ಬೆಲೆ ಬದಲಾವಣೆ ತಿಂಗಳಿಂದ ತಿಂಗಳಿಗೆ ಹೇಗೆ ಬೆಳೆಯುತ್ತದೆ ಎಂದು ತೋರಿಸುವ ಸಣ್ಣ ಶೀಟ್ ಮಾಡಿ, ಚಾರ್ಟ್ ಜೊತೆ."),
    "ai": H("Train a tiny classifier on a public dataset and report precision and recall at two thresholds.",
            "एक सार्वजनिक डेटासेट पर छोटा क्लासिफ़ायर ट्रेन कीजिए और दो थ्रेशोल्ड पर precision और recall बताइए।",
            "ಒಂದು ಸಾರ್ವಜನಿಕ ಡೇಟಾಸೆಟ್‌ನಲ್ಲಿ ಸಣ್ಣ ಕ್ಲಾಸಿಫೈಯರ್ ತರಬೇತಿ ನೀಡಿ, ಎರಡು ಥ್ರೆಶೋಲ್ಡ್‌ಗಳಲ್ಲಿ precision ಮತ್ತು recall ವರದಿ ಮಾಡಿ."),
    "finance": H("Make a month of books for a small shop in a spreadsheet: journal, ledger and a trial balance that matches.",
                 "एक छोटी दुकान का एक महीने का हिसाब स्प्रेडशीट में बनाइए: जर्नल, लेजर और मिलता हुआ ट्रायल बैलेंस।",
                 "ಸಣ್ಣ ಅಂಗಡಿಯ ಒಂದು ತಿಂಗಳ ಲೆಕ್ಕವನ್ನು ಸ್ಪ್ರೆಡ್‌ಶೀಟ್‌ನಲ್ಲಿ ಮಾಡಿ: ಜರ್ನಲ್, ಲೆಡ್ಜರ್ ಮತ್ತು ಹೊಂದುವ ಟ್ರಯಲ್ ಬ್ಯಾಲೆನ್ಸ್."),
    "law": H("Draft a one page legal notice for unpaid dues from made-up facts, with every essential part.",
             "काल्पनिक तथ्यों से बकाया राशि का एक पेज का क़ानूनी नोटिस बनाइए, हर ज़रूरी हिस्से के साथ।",
             "ಕಲ್ಪಿತ ಸಂಗತಿಗಳಿಂದ ಬಾಕಿ ಹಣಕ್ಕಾಗಿ ಒಂದು ಪುಟದ ಕಾನೂನು ನೋಟಿಸ್ ರಚಿಸಿ, ಪ್ರತಿ ಅಗತ್ಯ ಭಾಗದೊಂದಿಗೆ."),
}


def bank_counts():
    out = {}
    for t in BANK.values():
        out.setdefault(t["field"], {}).setdefault(t["kind"], 0)
        out[t["field"]][t["kind"]] += 1
    return out


def tasks_for(skill):
    return [t for t in BANK.values() if skill in t["skills"]]


def secret(tid, sid):
    return BANK[tid]["gen"](random.Random(f"{sid}:{tid}"))[1]


def present(tid, sid, lang):
    """Public payload. Deterministic per (session, task), so the secret is re-made at grading time."""
    t = BANK[tid]
    pub, _ = t["gen"](random.Random(f"{sid}:{tid}"))
    out = {"task_id": tid, "kind": t["kind"], "field": t["field"], "skill_id": t["skill_id"], "skills": t["skills"],
           "difficulty": t["d"], "title": t["title"], "prompt": pub["prompt"], "body": pub.get("body", {})}
    return tr_steps(_loc(out, lang), lang)


def _settled(v, left):
    att = v["att"]
    if len(att) >= PER_SKILL or not left:
        return True
    passed = {a["d"] for a in att if a["score"] >= PASS}
    missed = {a["d"] for a in att if a["score"] < PARTIAL}
    if 4 in passed or 1 in missed:
        return True
    return any(d + 1 in missed for d in passed)


def _shows(a):
    d, s = a["d"], a["score"]
    return max(0, d if s >= PASS else d - 1 if s >= PARTIAL else d - 2)


def _left(state, s):
    done = set(state["done_ids"])
    return [BANK[t] for t in state["pool"] if t not in done and s in BANK[t]["skills"]]


def _know(state):
    sk = data.skills()
    out = []
    for s in state["order"]:
        v = state["skills"][s]
        best = max(v["att"], key=lambda a: (_shows(a), a["d"]), default=None)
        out.append({"skill_id": s, "skill": sk.get(s, {}).get("name", s), "level": _shows(best) if best else None,
                    "tasks": len(v["att"]), "settled": _settled(v, _left(state, s)), "next_difficulty": v["target"],
                    "why": _loc(best["why"], state["lang"]) if best else None,
                    "best_difficulty": best["d"] if best else None})
    return out


def _pick(state):
    """Next task: least tested open skill, difficulty nearest its target, a new type after a miss or a partial."""
    if state["answered"] >= state["max"]:
        return None
    kinds_used = {}
    for a in state["log"]:
        kinds_used[a["kind"]] = kinds_used.get(a["kind"], 0) + 1
    open_ = []
    for i, s in enumerate(state["order"]):
        left = _left(state, s)
        if left and not _settled(state["skills"][s], left):
            open_.append((len(state["skills"][s]["att"]), i, s, left))
    if not open_:
        return None
    early = len(state["log"]) < 2  # open with something to do, not something to write
    _, _, s, pool = min(open_, key=lambda x: (x[0], early and all(t["kind"] == "explain" for t in x[3]), x[1]))
    v = state["skills"][s]
    last = v["att"][-1] if v["att"] else None
    avoid = last["kind"] if last and last["score"] < PASS else None
    return min(pool, key=lambda t: (abs(t["d"] - v["target"]), t["kind"] == avoid,
                                    t["kind"] == "explain" and len(state["log"]) < 2, kinds_used.get(t["kind"], 0), t["id"]))["id"]


def _role_skills(role_id, focus):
    if focus:
        sk = [s for s in focus if s in data.skills() and tasks_for(s)][:3]
        if not sk:
            raise ValueError("no interactive tasks for these skills")
        return sk
    req = [x["skill_id"] for x in data.roles()[role_id]["required_skills"]]
    hands_on = lambda s: any(t["kind"] != "explain" for t in tasks_for(s))  # noqa: E731
    have = [s for s in req if hands_on(s) and any(t["skills"][0] == s for t in BANK.values())]
    have += [s for s in req if s not in have and tasks_for(s)]
    return have[:TOP_SKILLS]


def _pool(order):
    """Every task the session may serve, prefetched so the challenge keeps working offline."""
    out = []
    for s in order:
        for t in sorted(tasks_for(s), key=lambda t: (t["d"], t["id"])):
            if t["id"] not in out:
                out.append(t["id"])
    return out[:POOL_MAX]


def _load(sid):
    with db.conn() as c:
        r = c.execute("SELECT * FROM sessions WHERE id=?", (sid,)).fetchone()
    if not r:
        raise KeyError("session not found")
    st = db.loads(r["state_json"])
    if st.get("kind") != "interactive":
        raise ValueError("not an interactive session")
    return dict(r), st


def _save(sid, state, status="active"):
    with db.conn() as c:
        c.execute("UPDATE sessions SET state_json=?, status=? WHERE id=?", (db.dumps(state), status, sid))


def _progress(state):
    return {"done": state["answered"], "max": state["max"]}


def start(learner_id, role_id, lang="en", focus=None, before=None):
    if role_id not in data.roles():
        raise KeyError("unknown role")
    lang = lang if lang in LANGS else "en"
    order = _role_skills(role_id, focus)
    if not order:
        raise ValueError("no interactive tasks for this role")
    sid = "i_" + uuid.uuid4().hex[:12]
    pool = _pool(order)
    cap = sum(min(PER_SKILL, len(tasks_for(s))) for s in order)
    mx = min(6 if focus else MAX_TASKS, PER_SKILL * len(order), cap, len(pool))
    state = {"kind": "interactive", "lang": lang, "order": order, "max": mx, "answered": 0, "pool": pool,
             "done_ids": [], "log": [], "runs": {}, "skills": {s: {"target": 2, "att": []} for s in order},
             "mode": "reprove" if focus else "full", "focus": focus or [], "before": before or {}, "served_at": {}}
    first = _pick(state)
    state["served_at"][first] = db.now()
    with db.conn() as c:
        c.execute("INSERT INTO sessions VALUES(?,?,?,?,?,?,?)",
                  (sid, learner_id, role_id, lang, db.dumps(state), "active", db.now()))
    field = BANK[first]["field"]
    return {"session_id": sid, "mode": "interactive", "first": first,
            "tasks": [present(t, sid, lang) for t in state["pool"]],
            "know": _know(state), "progress": _progress(state), "rules": {"pass": PASS, "partial": PARTIAL, "per_skill": PER_SKILL},
            "order": order, "project": {"field": field, "brief": _loc(PROJECT[field], lang)}}


def run(sid, task_id):
    """Counts a Run press on a build task (server side, so it cannot be hidden)."""
    row, state = _load(sid)
    if task_id not in state["pool"]:
        raise ValueError("task not in this session")
    state["runs"][task_id] = int(state["runs"].get(task_id, 0)) + 1
    _save(sid, state)
    return {"runs": state["runs"][task_id]}


def grade(tid, ans, sec, lang, runs=0):
    kind = BANK[tid]["kind"]
    if kind == "build":
        return grade_build(ans, sec, runs)
    if kind == "flow":
        return grade_flow(ans, sec)
    if kind == "order":
        return grade_order(ans, sec)
    if kind == "predict":
        return grade_predict(ans, sec)
    if kind == "fix":
        return grade_fix(ans, sec)
    return grade_explain(ans, sec, lang)


VERDICT = {"pass": H("Pass. Next one is harder.", "पास। अगला कठिन होगा।", "ಪಾಸ್. ಮುಂದಿನದು ಕಠಿಣ."),
           "partial": H("Partly right. Same level, a different kind of task next.", "आंशिक सही। अगला उसी स्तर पर, अलग तरह का काम।", "ಭಾಗಶಃ ಸರಿ. ಮುಂದೆ ಅದೇ ಮಟ್ಟ, ಬೇರೆ ರೀತಿಯ ಕೆಲಸ."),
           "miss": H("Not yet. Next one is easier.", "अभी नहीं। अगला आसान होगा।", "ಇನ್ನೂ ಇಲ್ಲ. ಮುಂದಿನದು ಸುಲಭ.")}


def submit(sid, b):
    row, state = _load(sid)
    if row["status"] == "done":
        raise ValueError("session finished")
    tid = b.get("task_id")
    if tid not in state["pool"]:
        raise ValueError("task not in this session")
    if tid in state["done_ids"]:
        raise ValueError("task already answered")
    if state["answered"] >= state["max"]:
        raise ValueError("no tasks left")
    t = BANK[tid]
    ans = b.get("answer") or {}
    if not isinstance(ans, dict):
        raise ValueError("answer must be an object")
    runs = max(int(state["runs"].get(tid, 0)), int(b.get("runs", 0) or 0))
    score, why, reveal = grade(tid, ans, secret(tid, sid), state["lang"], runs)
    score = max(0.0, min(1.0, float(score)))
    ms = int(b.get("ms", 0))
    flags = {"fast": score >= PASS and 0 < ms < MIN_MS[t["kind"]], "paste": bool(b.get("paste")),
             "tab_switches": int(b.get("tab_switches", 0)), "runs": runs, "ms": ms, "offline": bool(b.get("offline"))}
    s = next((x for x in t["skills"] if x in state["skills"]), state["order"][0])
    v = state["skills"][s]
    att = {"task_id": tid, "kind": t["kind"], "d": t["d"], "score": round(score, 2), "why": why, "ms": ms}
    v["att"].append(att)
    state["log"].append({**att, "skill": s})
    v["target"] = min(4, t["d"] + 1) if score >= PASS else max(1, t["d"] - 1) if score < PARTIAL else t["d"]
    state["answered"] += 1
    state["done_ids"].append(tid)
    with db.conn() as c:
        c.execute("INSERT INTO responses(session_id,item_id,skill_id,b,correct,ms,flags_json,created_at) VALUES(?,?,?,?,?,?,?,?)",
                  (sid, tid, s, float(t["d"] - 2.5), int(score >= PASS), ms, db.dumps(flags), db.now()))
    nxt = _pick(state)
    if nxt:
        state["served_at"][nxt] = db.now()
    _save(sid, state)
    verdict = "pass" if score >= PASS else "partial" if score >= PARTIAL else "miss"
    lang = state["lang"]
    return {"task_id": tid, "score": round(score, 2), "verdict": verdict, "headline": _loc(VERDICT[verdict], lang),
            "why": _loc(why, lang), "reveal": tr_steps(_loc(reveal, lang), lang), "know": _know(state), "next": nxt,
            "progress": _progress(state), "done": nxt is None}


def evidence(learner_id, state):
    """One evidence row per tested skill (source 'interactive'), so profile.build levels and WHY update."""
    sk = data.skills()
    rows = []
    for s in state["order"]:
        v = state["skills"][s]
        if not v["att"]:
            continue
        best = max(v["att"], key=lambda a: (_shows(a), a["d"]))
        lvl = _shows(best)
        n_pass = sum(a["score"] >= PASS for a in v["att"])
        kinds = sorted({a["kind"] for a in v["att"]})
        text = (f"Interactive: {_loc(best['why'], 'en')} (difficulty {best['d']} of 4). {n_pass} of {len(v['att'])} tasks passed "
                f"({', '.join(kinds)}).")
        if state.get("mode") == "reprove" and s in state.get("before", {}):
            prev = state["before"][s]
            lvl = max(lvl, prev - 1) if n_pass == 0 else max(lvl, prev)
            text += f" Re-prove check (was level {prev})."
        rows.append({"skill_id": s, "source": "interactive", "level": lvl,
                     "detail": {"text": text, "skill": sk.get(s, {}).get("name", s),
                                "tasks": [{k: (_loc(a[k], "en") if k == "why" else a[k]) for k in a} for a in v["att"]]}})
    with db.conn() as c:
        for r in rows:
            c.execute("INSERT INTO evidence(learner_id,skill_id,source,level,detail_json,created_at) VALUES(?,?,?,?,?,?)",
                      (learner_id, r["skill_id"], r["source"], r["level"], db.dumps(r["detail"]), db.now()))
    return rows


def tr_steps(obj, lang):
    """Step and box labels are written in English in the bank; swap in the Hindi or Kannada label."""
    if lang == "en":
        return obj
    i = 0 if lang == "hi" else 1
    if isinstance(obj, dict):
        return {k: (STEPS[v][i] if k == "text" and isinstance(v, str) and v in STEPS else tr_steps(v, lang)) for k, v in obj.items()}
    if isinstance(obj, list):
        return [tr_steps(v, lang) for v in obj]
    return obj



# Hindi and Kannada labels for every order step and flowchart box (code and SQL stay as written).
STEPS = {
    "User says: no internet": ("यूज़र: इंटरनेट नहीं चल रहा", "ಬಳಕೆದಾರ: ಇಂಟರ್ನೆಟ್ ಇಲ್ಲ"),
    "Check IP settings or restart the router": ("IP सेटिंग जाँचिए या राउटर रीस्टार्ट कीजिए", "IP ಸೆಟ್ಟಿಂಗ್ ಪರಿಶೀಲಿಸಿ ಅಥವಾ ರೌಟರ್ ಮರುಪ್ರಾರಂಭಿಸಿ"),
    "DNS problem: change DNS and flush the cache": ("DNS समस्या: DNS बदलिए और कैश साफ़ कीजिए", "DNS ಸಮಸ್ಯೆ: DNS ಬದಲಿಸಿ, ಕ್ಯಾಶ್ ತೆರವುಗೊಳಿಸಿ"),
    "Provider outage: raise a ticket with the ISP": ("प्रदाता की खराबी: ISP के पास टिकट डालिए", "ಪೂರೈಕೆದಾರರ ಸ್ಥಗಿತ: ISP ಗೆ ಟಿಕೆಟ್ ಹಾಕಿ"),
    "Can you ping the router?": ("क्या राउटर पिंग होता है?", "ರೌಟರ್ ಪಿಂಗ್ ಆಗುತ್ತದೆಯೇ?"),
    "Is the cable or Wi-Fi connected?": ("क्या केबल या Wi-Fi जुड़ा है?", "ಕೇಬಲ್ ಅಥವಾ Wi-Fi ಸಂಪರ್ಕವಿದೆಯೇ?"),
    "Can you ping 8.8.8.8?": ("क्या 8.8.8.8 पिंग होता है?", "8.8.8.8 ಪಿಂಗ್ ಆಗುತ್ತದೆಯೇ?"),
    "Reconnect, then test again": ("फिर से जोड़िए, फिर जाँचिए", "ಮತ್ತೆ ಸಂಪರ್ಕಿಸಿ, ನಂತರ ಪರೀಕ್ಷಿಸಿ"),
    "Report: /orders returns 500": ("शिकायत: /orders 500 देता है", "ದೂರು: /orders 500 ನೀಡುತ್ತದೆ"),
    "Read the server log and stack trace": ("सर्वर लॉग और स्टैक ट्रेस पढ़िए", "ಸರ್ವರ್ ಲಾಗ್ ಮತ್ತು ಸ್ಟ್ಯಾಕ್ ಟ್ರೇಸ್ ಓದಿ"),
    "Deploy and watch the error rate": ("डिप्लॉय कीजिए और एरर दर देखिए", "ಡಿಪ್ಲಾಯ್ ಮಾಡಿ, ದೋಷ ದರ ಗಮನಿಸಿ"),
    "Fix the code and run all tests": ("कोड ठीक कीजिए और सारे टेस्ट चलाइए", "ಕೋಡ್ ಸರಿಪಡಿಸಿ, ಎಲ್ಲಾ ಟೆಸ್ಟ್ ಓಡಿಸಿ"),
    "Find the pattern: data, load or timing": ("पैटर्न खोजिए: डेटा, लोड या समय", "ಮಾದರಿ ಹುಡುಕಿ: ಡೇಟಾ, ಲೋಡ್ ಅಥವಾ ಸಮಯ"),
    "Reproduce with the same request": ("उसी अनुरोध से दोहराइए", "ಅದೇ ವಿನಂತಿಯಿಂದ ಮರುಸೃಷ್ಟಿಸಿ"),
    "Write a failing test for the case": ("उस केस के लिए फ़ेल होने वाला टेस्ट लिखिए", "ಆ ಪ್ರಕರಣಕ್ಕೆ ವಿಫಲವಾಗುವ ಟೆಸ್ಟ್ ಬರೆಯಿರಿ"),
    "Does it fail every time?": ("क्या हर बार फ़ेल होता है?", "ಪ್ರತಿ ಬಾರಿಯೂ ವಿಫಲವಾಗುತ್ತದೆಯೇ?"),
    "Customer places an order": ("ग्राहक ऑर्डर देता है", "ಗ್ರಾಹಕರು ಆರ್ಡರ್ ಮಾಡುತ್ತಾರೆ"),
    "Tell the customer the new date": ("ग्राहक को नई तारीख़ बताइए", "ಗ್ರಾಹಕರಿಗೆ ಹೊಸ ದಿನಾಂಕ ತಿಳಿಸಿ"),
    "Refund the payment": ("भुगतान लौटाइए", "ಪಾವತಿ ಹಿಂದಿರುಗಿಸಿ"),
    "Order from the supplier": ("सप्लायर से मँगवाइए", "ಪೂರೈಕೆದಾರರಿಂದ ತರಿಸಿ"),
    "Ship and send the tracking link": ("भेजिए और ट्रैकिंग लिंक दीजिए", "ಕಳುಹಿಸಿ, ಟ್ರ್ಯಾಕಿಂಗ್ ಲಿಂಕ್ ನೀಡಿ"),
    "Is the item in stock?": ("क्या सामान स्टॉक में है?", "ವಸ್ತು ಸ್ಟಾಕ್‌ನಲ್ಲಿದೆಯೇ?"),
    "Customer accepts the delay?": ("क्या ग्राहक देरी मानता है?", "ಗ್ರಾಹಕರು ವಿಳಂಬ ಒಪ್ಪುತ್ತಾರೆಯೇ?"),
    "Pack the item": ("सामान पैक कीजिए", "ವಸ್ತು ಪ್ಯಾಕ್ ಮಾಡಿ"),
    "User: the printer does not print": ("यूज़र: प्रिंटर प्रिंट नहीं करता", "ಬಳಕೆದಾರ: ಪ್ರಿಂಟರ್ ಮುದ್ರಿಸುತ್ತಿಲ್ಲ"),
    "Hardware fault: call the vendor": ("हार्डवेयर खराबी: वेंडर को बुलाइए", "ಹಾರ್ಡ್‌ವೇರ್ ದೋಷ: ಮಾರಾಟಗಾರರನ್ನು ಕರೆಯಿರಿ"),
    "Reinstall or update the driver": ("ड्राइवर दोबारा डालिए या अपडेट कीजिए", "ಡ್ರೈವರ್ ಮರುಸ್ಥಾಪಿಸಿ ಅಥವಾ ನವೀಕರಿಸಿ"),
    "Clear the queue, restart the spooler": ("कतार साफ़ कीजिए, स्पूलर रीस्टार्ट कीजिए", "ಸರತಿ ತೆರವುಗೊಳಿಸಿ, ಸ್ಪೂಲರ್ ಮರುಪ್ರಾರಂಭಿಸಿ"),
    "Does a test page print from the printer?": ("क्या प्रिंटर से टेस्ट पेज छपता है?", "ಪ್ರಿಂಟರ್‌ನಿಂದ ಟೆಸ್ಟ್ ಪುಟ ಮುದ್ರಣವಾಗುತ್ತದೆಯೇ?"),
    "Is it on and showing ready?": ("क्या यह चालू है और रेडी दिखाता है?", "ಅದು ಆನ್ ಆಗಿ ರೆಡಿ ತೋರಿಸುತ್ತಿದೆಯೇ?"),
    "Is the job stuck in the print queue?": ("क्या काम प्रिंट कतार में अटका है?", "ಕೆಲಸ ಪ್ರಿಂಟ್ ಸರತಿಯಲ್ಲಿ ಸಿಕ್ಕಿಹಾಕಿಕೊಂಡಿದೆಯೇ?"),
    "Power on, clear the jam or error": ("चालू कीजिए, जाम या एरर हटाइए", "ಆನ್ ಮಾಡಿ, ಜಾಮ್ ಅಥವಾ ದೋಷ ತೆರವುಗೊಳಿಸಿ"),
    "LED on the new board is dark": ("नए बोर्ड पर LED बंद है", "ಹೊಸ ಬೋರ್ಡ್‌ನಲ್ಲಿ LED ಆರಿದೆ"),
    "Turn the LED around": ("LED को उलटिए", "LED ಅನ್ನು ತಿರುಗಿಸಿ"),
    "Check the resistor value against the design": ("रेज़िस्टर का मान डिज़ाइन से मिलाइए", "ರೆಸಿಸ್ಟರ್ ಮೌಲ್ಯವನ್ನು ವಿನ್ಯಾಸದೊಂದಿಗೆ ಹೋಲಿಸಿ"),
    "No current: look for an open joint": ("करंट नहीं: खुला जोड़ खोजिए", "ಕರೆಂಟ್ ಇಲ್ಲ: ತೆರೆದ ಜೋಡಣೆ ಹುಡುಕಿ"),
    "LED fitted the right way round?": ("क्या LED सही दिशा में लगी है?", "LED ಸರಿಯಾದ ದಿಕ್ಕಿನಲ್ಲಿ ಅಳವಡಿಸಲಾಗಿದೆಯೇ?"),
    "5 V present at the supply pins?": ("क्या सप्लाई पिन पर 5 V है?", "ಸರಬರಾಜು ಪಿನ್‌ಗಳಲ್ಲಿ 5 V ಇದೆಯೇ?"),
    "Voltage across the resistor near 0?": ("क्या रेज़िस्टर पर वोल्टेज लगभग 0 है?", "ರೆಸಿಸ್ಟರ್ ಮೇಲಿನ ವೋಲ್ಟೇಜ್ ಸುಮಾರು 0 ಇದೆಯೇ?"),
    "Fix the supply or connector": ("सप्लाई या कनेक्टर ठीक कीजिए", "ಸರಬರಾಜು ಅಥವಾ ಕನೆಕ್ಟರ್ ಸರಿಪಡಿಸಿ"),
    "Worker felt a shock from the drill": ("कर्मचारी को ड्रिल से झटका लगा", "ಕಾರ್ಮಿಕನಿಗೆ ಡ್ರಿಲ್‌ನಿಂದ ಶಾಕ್ ತಗುಲಿತು"),
    "Tag the drill: do not use": ("ड्रिल पर टैग: इस्तेमाल न करें", "ಡ್ರಿಲ್‌ಗೆ ಟ್ಯಾಗ್: ಬಳಸಬೇಡಿ"),
    "Repair earthing, test RCD trip time": ("अर्थिंग ठीक कीजिए, RCD ट्रिप समय जाँचिए", "ಅರ್ಥಿಂಗ್ ಸರಿಪಡಿಸಿ, RCD ಟ್ರಿಪ್ ಸಮಯ ಪರೀಕ್ಷಿಸಿ"),
    "Is the worker hurt?": ("क्या कर्मचारी को चोट है?", "ಕಾರ್ಮಿಕನಿಗೆ ಗಾಯವಾಗಿದೆಯೇ?"),
    "Is the earth path broken?": ("क्या अर्थ का रास्ता टूटा है?", "ಅರ್ಥ್ ಮಾರ್ಗ ಮುರಿದಿದೆಯೇ?"),
    "Send the drill for an insulation test": ("ड्रिल को इंसुलेशन टेस्ट के लिए भेजिए", "ಡ್ರಿಲ್ ಅನ್ನು ಇನ್ಸುಲೇಷನ್ ಪರೀಕ್ಷೆಗೆ ಕಳುಹಿಸಿ"),
    "Stop work and unplug the drill": ("काम रोकिए और ड्रिल का प्लग निकालिए", "ಕೆಲಸ ನಿಲ್ಲಿಸಿ, ಡ್ರಿಲ್ ಪ್ಲಗ್ ತೆಗೆಯಿರಿ"),
    "Test earth continuity of drill and socket": ("ड्रिल और सॉकेट की अर्थ निरंतरता जाँचिए", "ಡ್ರಿಲ್ ಮತ್ತು ಸಾಕೆಟ್‌ನ ಅರ್ಥ್ ನಿರಂತರತೆ ಪರೀಕ್ಷಿಸಿ"),
    "First aid and medical help": ("प्राथमिक उपचार और डॉक्टरी मदद", "ಪ್ರಥಮ ಚಿಕಿತ್ಸೆ ಮತ್ತು ವೈದ್ಯಕೀಯ ನೆರವು"),
    "Acid spills on the lab floor": ("लैब के फ़र्श पर अम्ल गिरा", "ಲ್ಯಾಬ್ ನೆಲದಲ್ಲಿ ಆಮ್ಲ ಚೆಲ್ಲಿತು"),
    "Put on gloves and goggles": ("दस्ताने और चश्मा पहनिए", "ಕೈಗವಸು ಮತ್ತು ಕನ್ನಡಕ ಧರಿಸಿ"),
    "Report the incident": ("घटना की रिपोर्ट कीजिए", "ಘಟನೆ ವರದಿ ಮಾಡಿ"),
    "Absorb and collect in a labelled waste drum": ("सोखकर लेबल लगे कचरा ड्रम में जमा कीजिए", "ಹೀರಿಕೊಂಡು ಲೇಬಲ್ ಇರುವ ತ್ಯಾಜ್ಯ ಡ್ರಮ್‌ನಲ್ಲಿ ಸಂಗ್ರಹಿಸಿ"),
    "Warn others and keep them away": ("दूसरों को चेताइए और दूर रखिए", "ಇತರರನ್ನು ಎಚ್ಚರಿಸಿ, ದೂರ ಇರಿಸಿ"),
    "Is anyone splashed?": ("क्या किसी पर छींटे पड़े?", "ಯಾರ ಮೇಲಾದರೂ ಸಿಡಿದಿದೆಯೇ?"),
    "Cover with sodium bicarbonate": ("सोडियम बाइकार्बोनेट से ढकिए", "ಸೋಡಿಯಂ ಬೈಕಾರ್ಬೋನೇಟ್‌ನಿಂದ ಮುಚ್ಚಿ"),
    "Rinse at eyewash or shower 15 min, call first aid": ("आईवॉश या शावर पर 15 मिनट धोइए, प्राथमिक उपचार बुलाइए", "ಐವಾಶ್ ಅಥವಾ ಶವರ್‌ನಲ್ಲಿ 15 ನಿಮಿಷ ತೊಳೆಯಿರಿ, ಪ್ರಥಮ ಚಿಕಿತ್ಸೆ ಕರೆಯಿರಿ"),
    "Customer wants an account": ("ग्राहक खाता चाहता है", "ಗ್ರಾಹಕರಿಗೆ ಖಾತೆ ಬೇಕು"),
    "In-person or video verification": ("आमने-सामने या वीडियो सत्यापन", "ಮುಖಾಮುಖಿ ಅಥವಾ ವೀಡಿಯೊ ಪರಿಶೀಲನೆ"),
    "Open the account": ("खाता खोलिए", "ಖಾತೆ ತೆರೆಯಿರಿ"),
    "Enhanced due diligence and approval": ("बढ़ी हुई जाँच और मंज़ूरी", "ಹೆಚ್ಚಿನ ಪರಿಶೀಲನೆ ಮತ್ತು ಅನುಮೋದನೆ"),
    "Ask for correct documents": ("सही दस्तावेज़ माँगिए", "ಸರಿಯಾದ ದಾಖಲೆಗಳನ್ನು ಕೇಳಿ"),
    "Collect ID, address proof and PAN": ("पहचान, पते का प्रमाण और PAN लीजिए", "ಗುರುತು, ವಿಳಾಸ ಪುರಾವೆ ಮತ್ತು PAN ಸಂಗ್ರಹಿಸಿ"),
    "High risk (PEP or large cash)?": ("ज़्यादा जोखिम (PEP या बड़ी नकदी)?", "ಹೆಚ್ಚಿನ ಅಪಾಯ (PEP ಅಥವಾ ದೊಡ್ಡ ನಗದು)?"),
    "Documents valid and match the person?": ("क्या दस्तावेज़ सही हैं और व्यक्ति से मेल खाते हैं?", "ದಾಖಲೆಗಳು ಮಾನ್ಯ ಮತ್ತು ವ್ಯಕ್ತಿಗೆ ಹೊಂದುತ್ತವೆಯೇ?"),
    "Customer database exposed": ("ग्राहक डेटाबेस खुल गया", "ಗ್ರಾಹಕ ಡೇಟಾಬೇಸ್ ಬಹಿರಂಗವಾಯಿತು"),
    "Log as a security incident": ("सुरक्षा घटना के रूप में दर्ज कीजिए", "ಭದ್ರತಾ ಘಟನೆಯಾಗಿ ದಾಖಲಿಸಿ"),
    "Inform the Data Protection Board": ("डेटा संरक्षण बोर्ड को सूचित कीजिए", "ಡೇಟಾ ಸಂರಕ್ಷಣಾ ಮಂಡಳಿಗೆ ತಿಳಿಸಿ"),
    "Fix the root cause, record lessons": ("असली कारण ठीक कीजिए, सबक दर्ज कीजिए", "ಮೂಲ ಕಾರಣ ಸರಿಪಡಿಸಿ, ಪಾಠಗಳನ್ನು ದಾಖಲಿಸಿ"),
    "Contain it: close access, rotate keys": ("रोकिए: एक्सेस बंद कीजिए, चाबियाँ बदलिए", "ತಡೆಯಿರಿ: ಪ್ರವೇಶ ಮುಚ್ಚಿ, ಕೀಗಳನ್ನು ಬದಲಿಸಿ"),
    "Inform each affected person in plain words": ("हर प्रभावित व्यक्ति को सरल शब्दों में बताइए", "ಪ್ರತಿ ಬಾಧಿತ ವ್ಯಕ್ತಿಗೆ ಸರಳ ಮಾತಿನಲ್ಲಿ ತಿಳಿಸಿ"),
    "Is personal data involved?": ("क्या निजी डेटा शामिल है?", "ವೈಯಕ್ತಿಕ ಡೇಟಾ ಒಳಗೊಂಡಿದೆಯೇ?"),
    "Edit the file": ("फ़ाइल बदलिए", "ಫೈಲ್ ಸಂಪಾದಿಸಿ"),
    "git status to see what changed": ("क्या बदला देखने के लिए git status", "ಏನು ಬದಲಾಗಿದೆ ಎಂದು ನೋಡಲು git status"),
    "git add the file": ("फ़ाइल को git add कीजिए", "ಫೈಲ್ ಅನ್ನು git add ಮಾಡಿ"),
    "git pull --rebase to get others' work": ("दूसरों का काम लेने के लिए git pull --rebase", "ಇತರರ ಕೆಲಸ ಪಡೆಯಲು git pull --rebase"),
    "Run the test": ("टेस्ट चलाइए", "ಟೆಸ್ಟ್ ಓಡಿಸಿ"),
    "Compare actual with expected": ("असली नतीजे को अपेक्षित से मिलाइए", "ನಿಜವಾದದ್ದನ್ನು ನಿರೀಕ್ಷಿತದೊಂದಿಗೆ ಹೋಲಿಸಿ"),
    "Retest after the fix": ("सुधार के बाद दोबारा टेस्ट कीजिए", "ಸರಿಪಡಿಸಿದ ನಂತರ ಮರುಪರೀಕ್ಷೆ"),
    "Read the requirement": ("आवश्यकता पढ़िए", "ಅಗತ್ಯವನ್ನು ಓದಿ"),
    "Log a bug with steps to reproduce": ("दोहराने के चरणों के साथ बग दर्ज कीजिए", "ಮರುಸೃಷ್ಟಿಸುವ ಹಂತಗಳೊಂದಿಗೆ ಬಗ್ ದಾಖಲಿಸಿ"),
    "Write the test case with the expected result": ("अपेक्षित नतीजे के साथ टेस्ट केस लिखिए", "ನಿರೀಕ್ಷಿತ ಫಲಿತಾಂಶದೊಂದಿಗೆ ಟೆಸ್ಟ್ ಕೇಸ್ ಬರೆಯಿರಿ"),
    "Assign it to the right team": ("सही टीम को सौंपिए", "ಸರಿಯಾದ ತಂಡಕ್ಕೆ ನಿಯೋಜಿಸಿ"),
    "Work on it and update the user": ("उस पर काम कीजिए और यूज़र को बताते रहिए", "ಅದರ ಮೇಲೆ ಕೆಲಸ ಮಾಡಿ, ಬಳಕೆದಾರರಿಗೆ ತಿಳಿಸುತ್ತಿರಿ"),
    "User confirms, close the ticket": ("यूज़र पुष्टि करे, टिकट बंद कीजिए", "ಬಳಕೆದಾರ ದೃಢಪಡಿಸಿದ ನಂತರ ಟಿಕೆಟ್ ಮುಚ್ಚಿ"),
    "Log the ticket with the user's details": ("यूज़र की जानकारी के साथ टिकट दर्ज कीजिए", "ಬಳಕೆದಾರರ ವಿವರಗಳೊಂದಿಗೆ ಟಿಕೆಟ್ ದಾಖಲಿಸಿ"),
    "Resolve and note the fix": ("हल कीजिए और सुधार लिखिए", "ಪರಿಹರಿಸಿ, ಪರಿಹಾರ ದಾಖಲಿಸಿ"),
    "Set priority by impact and urgency": ("असर और तात्कालिकता से प्राथमिकता तय कीजिए", "ಪರಿಣಾಮ ಮತ್ತು ತುರ್ತಿನಿಂದ ಆದ್ಯತೆ ನಿರ್ಧರಿಸಿ"),
    "Place components on the board": ("बोर्ड पर पुर्ज़े रखिए", "ಬೋರ್ಡ್‌ನಲ್ಲಿ ಭಾಗಗಳನ್ನು ಇರಿಸಿ"),
    "Generate Gerber files": ("Gerber फ़ाइलें बनाइए", "Gerber ಫೈಲ್‌ಗಳನ್ನು ರಚಿಸಿ"),
    "Run the design rules check (DRC)": ("डिज़ाइन नियम जाँच (DRC) चलाइए", "ವಿನ್ಯಾಸ ನಿಯಮ ಪರಿಶೀಲನೆ (DRC) ಓಡಿಸಿ"),
    "Assign footprints": ("फ़ुटप्रिंट तय कीजिए", "ಫುಟ್‌ಪ್ರಿಂಟ್ ನಿಯೋಜಿಸಿ"),
    "Draw the schematic": ("स्कीमैटिक बनाइए", "ಸ್ಕೀಮ್ಯಾಟಿಕ್ ಬಿಡಿಸಿ"),
    "Route the traces": ("ट्रेस रूट कीजिए", "ಟ್ರೇಸ್‌ಗಳನ್ನು ರೂಟ್ ಮಾಡಿ"),
    "Run the electrical rules check (ERC)": ("विद्युत नियम जाँच (ERC) चलाइए", "ವಿದ್ಯುತ್ ನಿಯಮ ಪರಿಶೀಲನೆ (ERC) ಓಡಿಸಿ"),
    "Set the dial to DC current": ("डायल को DC करंट पर रखिए", "ಡಯಲ್ ಅನ್ನು DC ಕರೆಂಟ್‌ಗೆ ಹೊಂದಿಸಿ"),
    "Break the circuit and put the meter in series": ("सर्किट तोड़िए और मीटर सीरीज़ में लगाइए", "ಸರ್ಕ್ಯೂಟ್ ತೆರೆದು ಮೀಟರ್ ಸರಣಿಯಲ್ಲಿ ಹಾಕಿ"),
    "Switch off and move the probe back to V": ("बंद कीजिए और प्रोब वापस V पर लगाइए", "ಆಫ್ ಮಾಡಿ, ಪ್ರೋಬ್ ಅನ್ನು ಮತ್ತೆ V ಗೆ ಹಾಕಿ"),
    "Switch off the circuit": ("सर्किट बंद कीजिए", "ಸರ್ಕ್ಯೂಟ್ ಆಫ್ ಮಾಡಿ"),
    "Switch on and read": ("चालू कीजिए और पढ़िए", "ಆನ್ ಮಾಡಿ ಓದಿ"),
    "Move the red probe to the mA jack": ("लाल प्रोब को mA जैक में लगाइए", "ಕೆಂಪು ಪ್ರೋಬ್ ಅನ್ನು mA ಜ್ಯಾಕ್‌ಗೆ ಹಾಕಿ"),
    "Fit your lock and tag": ("अपना ताला और टैग लगाइए", "ನಿಮ್ಮ ಬೀಗ ಮತ್ತು ಟ್ಯಾಗ್ ಹಾಕಿ"),
    "Start the work": ("काम शुरू कीजिए", "ಕೆಲಸ ಪ್ರಾರಂಭಿಸಿ"),
    "Prove dead with a tested voltage tester": ("जाँचे हुए टेस्टर से बिजली न होना साबित कीजिए", "ಪರೀಕ್ಷಿತ ಟೆಸ್ಟರ್‌ನಿಂದ ವಿದ್ಯುತ್ ಇಲ್ಲವೆಂದು ಖಚಿತಪಡಿಸಿ"),
    "Switch off at the isolator": ("आइसोलेटर से बंद कीजिए", "ಐಸೊಲೇಟರ್‌ನಲ್ಲಿ ಆಫ್ ಮಾಡಿ"),
    "Tell everyone affected": ("सभी प्रभावित लोगों को बताइए", "ಬಾಧಿತರೆಲ್ಲರಿಗೂ ತಿಳಿಸಿ"),
    "Release stored energy": ("जमा ऊर्जा निकालिए", "ಸಂಗ್ರಹಿತ ಶಕ್ತಿ ಬಿಡುಗಡೆ ಮಾಡಿ"),
    "Identify every energy source": ("हर ऊर्जा स्रोत पहचानिए", "ಪ್ರತಿ ಶಕ್ತಿ ಮೂಲ ಗುರುತಿಸಿ"),
    "Start the feed": ("फ़ीड शुरू कीजिए", "ಫೀಡ್ ಪ್ರಾರಂಭಿಸಿ"),
    "Heat the reboiler slowly": ("रीबॉयलर धीरे गरम कीजिए", "ರೀಬಾಯ್ಲರ್ ನಿಧಾನವಾಗಿ ಬಿಸಿ ಮಾಡಿ"),
    "Draw product at the set reflux ratio": ("तय रिफ़्लक्स अनुपात पर उत्पाद निकालिए", "ನಿಗದಿತ ರಿಫ್ಲಕ್ಸ್ ಅನುಪಾತದಲ್ಲಿ ಉತ್ಪನ್ನ ತೆಗೆಯಿರಿ"),
    "Check valves, levels and instruments": ("वाल्व, स्तर और उपकरण जाँचिए", "ವಾಲ್ವ್, ಮಟ್ಟ ಮತ್ತು ಉಪಕರಣಗಳನ್ನು ಪರಿಶೀಲಿಸಿ"),
    "Run on total reflux until temperatures settle": ("तापमान स्थिर होने तक पूरे रिफ़्लक्स पर चलाइए", "ತಾಪಮಾನ ಸ್ಥಿರವಾಗುವವರೆಗೆ ಪೂರ್ಣ ರಿಫ್ಲಕ್ಸ್‌ನಲ್ಲಿ ಓಡಿಸಿ"),
    "Start cooling water to the condenser": ("कंडेंसर में ठंडा पानी शुरू कीजिए", "ಕಂಡೆನ್ಸರ್‌ಗೆ ತಂಪು ನೀರು ಪ್ರಾರಂಭಿಸಿ"),
    "Add titrant slowly while swirling": ("घुमाते हुए टाइट्रेंट धीरे डालिए", "ಕಲಕುತ್ತಾ ಟೈಟ್ರೆಂಟ್ ನಿಧಾನವಾಗಿ ಸೇರಿಸಿ"),
    "Repeat until two titres agree within 0.1 mL": ("दो टाइटर 0.1 mL के भीतर मिलने तक दोहराइए", "ಎರಡು ಟೈಟರ್ 0.1 mL ಒಳಗೆ ಹೊಂದುವವರೆಗೆ ಪುನರಾವರ್ತಿಸಿ"),
    "Note the final reading": ("अंतिम रीडिंग लिखिए", "ಅಂತಿಮ ರೀಡಿಂಗ್ ಬರೆಯಿರಿ"),
    "Note the initial reading": ("शुरुआती रीडिंग लिखिए", "ಆರಂಭಿಕ ರೀಡಿಂಗ್ ಬರೆಯಿರಿ"),
    "Rinse the burette with the titrant": ("ब्यूरेट को टाइट्रेंट से धोइए", "ಬ್ಯೂರೆಟ್ ಅನ್ನು ಟೈಟ್ರೆಂಟ್‌ನಿಂದ ತೊಳೆಯಿರಿ"),
    "Stop at the first lasting colour change": ("पहले टिकाऊ रंग बदलाव पर रुकिए", "ಮೊದಲ ಸ್ಥಿರ ಬಣ್ಣ ಬದಲಾವಣೆಯಲ್ಲಿ ನಿಲ್ಲಿಸಿ"),
    "Fill it and clear air bubbles from the tip": ("भरिए और नोक से हवा के बुलबुले हटाइए", "ತುಂಬಿಸಿ, ತುದಿಯಿಂದ ಗಾಳಿ ಗುಳ್ಳೆ ತೆಗೆಯಿರಿ"),
    "Work out b\u00b2 - 4ac": ("b\u00b2 - 4ac निकालिए", "b\u00b2 - 4ac ಲೆಕ್ಕ ಹಾಕಿ"),
    "Take its square root": ("उसका वर्गमूल लीजिए", "ಅದರ ವರ್ಗಮೂಲ ತೆಗೆಯಿರಿ"),
    "Put both answers back to check": ("दोनों उत्तर वापस रखकर जाँचिए", "ಎರಡೂ ಉತ್ತರಗಳನ್ನು ಮತ್ತೆ ಹಾಕಿ ಪರಿಶೀಲಿಸಿ"),
    "Rewrite as a x\u00b2 + b x + c = 0": ("a x\u00b2 + b x + c = 0 के रूप में लिखिए", "a x\u00b2 + b x + c = 0 ರೂಪದಲ್ಲಿ ಬರೆಯಿರಿ"),
    "Use x = (-b \u00b1 root) / 2a": ("x = (-b \u00b1 मूल) / 2a लगाइए", "x = (-b \u00b1 ಮೂಲ) / 2a ಬಳಸಿ"),
    "Read off a, b and c": ("a, b और c पढ़िए", "a, b ಮತ್ತು c ಓದಿ"),
    "Fit scaling on the train set only": ("स्केलिंग सिर्फ़ ट्रेन सेट पर फ़िट कीजिए", "ಸ್ಕೇಲಿಂಗ್ ಅನ್ನು ಟ್ರೇನ್ ಸೆಟ್‌ನಲ್ಲಿ ಮಾತ್ರ ಫಿಟ್ ಮಾಡಿ"),
    "Deploy and monitor for drift": ("डिप्लॉय कीजिए और बदलाव पर नज़र रखिए", "ಡಿಪ್ಲಾಯ್ ಮಾಡಿ, ಡ್ರಿಫ್ಟ್ ಗಮನಿಸಿ"),
    "Evaluate on the test set": ("टेस्ट सेट पर मूल्यांकन कीजिए", "ಟೆಸ್ಟ್ ಸೆಟ್‌ನಲ್ಲಿ ಮೌಲ್ಯಮಾಪನ ಮಾಡಿ"),
    "Split into train and test sets": ("ट्रेन और टेस्ट सेट में बाँटिए", "ಟ್ರೇನ್ ಮತ್ತು ಟೆಸ್ಟ್ ಸೆಟ್‌ಗಳಾಗಿ ವಿಭಜಿಸಿ"),
    "Collect the data": ("डेटा इकट्ठा कीजिए", "ಡೇಟಾ ಸಂಗ್ರಹಿಸಿ"),
    "Train the model": ("मॉडल ट्रेन कीजिए", "ಮಾದರಿ ತರಬೇತಿ ನೀಡಿ"),
    "Clean it and handle missing values": ("साफ़ कीजिए और ख़ाली मान संभालिए", "ಸ್ವಚ್ಛಗೊಳಿಸಿ, ಕಾಣೆಯಾದ ಮೌಲ್ಯ ನಿಭಾಯಿಸಿ"),
    "Embed the user's question": ("यूज़र के सवाल का एम्बेडिंग बनाइए", "ಬಳಕೆದಾರರ ಪ್ರಶ್ನೆಯ ಎಂಬೆಡಿಂಗ್ ಮಾಡಿ"),
    "Generate the answer with sources": ("स्रोतों के साथ उत्तर बनाइए", "ಮೂಲಗಳೊಂದಿಗೆ ಉತ್ತರ ರಚಿಸಿ"),
    "Put chunks and question in the prompt": ("टुकड़े और सवाल प्रॉम्प्ट में डालिए", "ತುಣುಕುಗಳು ಮತ್ತು ಪ್ರಶ್ನೆಯನ್ನು ಪ್ರಾಂಪ್ಟ್‌ಗೆ ಹಾಕಿ"),
    "Store embeddings in a vector index": ("एम्बेडिंग को वेक्टर इंडेक्स में रखिए", "ಎಂಬೆಡಿಂಗ್‌ಗಳನ್ನು ವೆಕ್ಟರ್ ಇಂಡೆಕ್ಸ್‌ನಲ್ಲಿ ಇರಿಸಿ"),
    "Split documents into chunks": ("दस्तावेज़ों को टुकड़ों में बाँटिए", "ದಾಖಲೆಗಳನ್ನು ತುಣುಕುಗಳಾಗಿ ವಿಭಜಿಸಿ"),
    "Retrieve the closest chunks": ("सबसे मिलते टुकड़े निकालिए", "ಹತ್ತಿರದ ತುಣುಕುಗಳನ್ನು ಹಿಂಪಡೆಯಿರಿ"),
    "Embed each chunk": ("हर टुकड़े का एम्बेडिंग बनाइए", "ಪ್ರತಿ ತುಣುಕಿನ ಎಂಬೆಡಿಂಗ್ ಮಾಡಿ"),
    "Clean and remove duplicates": ("साफ़ कीजिए और दोहराव हटाइए", "ಸ್ವಚ್ಛಗೊಳಿಸಿ, ನಕಲುಗಳನ್ನು ತೆಗೆಯಿರಿ"),
    "Create features": ("फ़ीचर बनाइए", "ಫೀಚರ್‌ಗಳನ್ನು ರಚಿಸಿ"),
    "Save versioned features for training": ("ट्रेनिंग के लिए वर्ज़न वाले फ़ीचर सेव कीजिए", "ತರಬೇತಿಗಾಗಿ ಆವೃತ್ತಿಯ ಫೀಚರ್ ಉಳಿಸಿ"),
    "Extract raw data from sources": ("स्रोतों से कच्चा डेटा निकालिए", "ಮೂಲಗಳಿಂದ ಕಚ್ಚಾ ಡೇಟಾ ತೆಗೆಯಿರಿ"),
    "Validate schema and types": ("स्कीमा और टाइप जाँचिए", "ಸ್ಕೀಮಾ ಮತ್ತು ಪ್ರಕಾರಗಳನ್ನು ಪರಿಶೀಲಿಸಿ"),
    "Post depreciation and accruals": ("मूल्यह्रास और उपार्जन दर्ज कीजिए", "ಸವಕಳಿ ಮತ್ತು ಬಾಕಿ ನಮೂದಿಸಿ"),
    "Prepare the trial balance": ("ट्रायल बैलेंस बनाइए", "ಟ್ರಯಲ್ ಬ್ಯಾಲೆನ್ಸ್ ತಯಾರಿಸಿ"),
    "Prepare the profit and loss and balance sheet": ("लाभ-हानि और बैलेंस शीट बनाइए", "ಲಾಭ-ನಷ್ಟ ಮತ್ತು ಬ್ಯಾಲೆನ್ಸ್ ಶೀಟ್ ತಯಾರಿಸಿ"),
    "Record all bills and invoices of the month": ("महीने के सारे बिल और इनवॉइस दर्ज कीजिए", "ತಿಂಗಳ ಎಲ್ಲಾ ಬಿಲ್ ಮತ್ತು ಇನ್‌ವಾಯ್ಸ್ ದಾಖಲಿಸಿ"),
    "Fix differences in the trial balance": ("ट्रायल बैलेंस के अंतर ठीक कीजिए", "ಟ್ರಯಲ್ ಬ್ಯಾಲೆನ್ಸ್ ವ್ಯತ್ಯಾಸ ಸರಿಪಡಿಸಿ"),
    "Reconcile the bank account": ("बैंक खाते का मिलान कीजिए", "ಬ್ಯಾಂಕ್ ಖಾತೆ ಹೊಂದಾಣಿಕೆ ಮಾಡಿ"),
    "Add a clear demand and time to comply": ("साफ़ माँग और पालन का समय जोड़िए", "ಸ್ಪಷ್ಟ ಬೇಡಿಕೆ ಮತ್ತು ಪಾಲನೆಯ ಸಮಯ ಸೇರಿಸಿ"),
    "Keep the receipt and AD card as proof": ("रसीद और AD कार्ड सबूत के रूप में रखिए", "ರಸೀದಿ ಮತ್ತು AD ಕಾರ್ಡ್ ಪುರಾವೆಯಾಗಿ ಇಡಿ"),
    "Sign, date, send by registered post AD": ("हस्ताक्षर, तारीख़, रजिस्टर्ड पोस्ट AD से भेजिए", "ಸಹಿ, ದಿನಾಂಕ, ನೋಂದಾಯಿತ ಅಂಚೆ AD ಮೂಲಕ ಕಳುಹಿಸಿ"),
    "Draft parties, facts and legal basis": ("पक्ष, तथ्य और क़ानूनी आधार लिखिए", "ಪಕ್ಷಗಳು, ಸಂಗತಿಗಳು, ಕಾನೂನು ಆಧಾರ ಕರಡು ಮಾಡಿ"),
    "Collect facts, dates and documents": ("तथ्य, तारीख़ें और दस्तावेज़ इकट्ठा कीजिए", "ಸಂಗತಿಗಳು, ದಿನಾಂಕಗಳು, ದಾಖಲೆಗಳನ್ನು ಸಂಗ್ರಹಿಸಿ"),
    "Client reviews and approves": ("मुवक्किल देखकर मंज़ूर करता है", "ಕಕ್ಷಿದಾರರು ಪರಿಶೀಲಿಸಿ ಅನುಮೋದಿಸುತ್ತಾರೆ"),
    "Check the limitation period": ("परिसीमा अवधि जाँचिए", "ಕಾಲಮಿತಿ ಅವಧಿ ಪರಿಶೀಲಿಸಿ"),
    "Police report (charge sheet) filed": ("पुलिस रिपोर्ट (चार्जशीट) दाख़िल", "ಪೊಲೀಸ್ ವರದಿ (ಚಾರ್ಜ್‌ಶೀಟ್) ಸಲ್ಲಿಕೆ"),
    "Trial: evidence and arguments": ("मुक़दमा: सबूत और बहस", "ವಿಚಾರಣೆ: ಸಾಕ್ಷ್ಯ ಮತ್ತು ವಾದ"),
    "FIR is registered": ("FIR दर्ज होती है", "FIR ದಾಖಲಾಗುತ್ತದೆ"),
    "Charges are framed": ("आरोप तय होते हैं", "ಆರೋಪಗಳನ್ನು ರೂಪಿಸಲಾಗುತ್ತದೆ"),
    "Judgment": ("फ़ैसला", "ತೀರ್ಪು"),
    "Information reaches the police": ("सूचना पुलिस तक पहुँचती है", "ಮಾಹಿತಿ ಪೊಲೀಸರಿಗೆ ತಲುಪುತ್ತದೆ"),
    "Magistrate takes cognizance": ("मजिस्ट्रेट संज्ञान लेते हैं", "ಮ್ಯಾಜಿಸ್ಟ್ರೇಟ್ ಸಂಜ್ಞೆ ತೆಗೆದುಕೊಳ್ಳುತ್ತಾರೆ"),
    "Investigation and evidence": ("जाँच और सबूत", "ತನಿಖೆ ಮತ್ತು ಸಾಕ್ಷ್ಯ"),
    "Search case law on the point": ("उस बिंदु पर केस लॉ खोजिए", "ಆ ವಿಷಯದ ಮೇಲೆ ಕೇಸ್ ಲಾ ಹುಡುಕಿ"),
    "Read full judgments, not just headnotes": ("पूरे फ़ैसले पढ़िए, सिर्फ़ हेडनोट नहीं", "ಪೂರ್ಣ ತೀರ್ಪು ಓದಿ, ಹೆಡ್‌ನೋಟ್ ಮಾತ್ರವಲ್ಲ"),
    "Cite them correctly in your note": ("अपने नोट में सही हवाला दीजिए", "ನಿಮ್ಮ ಟಿಪ್ಪಣಿಯಲ್ಲಿ ಸರಿಯಾಗಿ ಉಲ್ಲೇಖಿಸಿ"),
    "Frame the legal question": ("क़ानूनी सवाल तय कीजिए", "ಕಾನೂನು ಪ್ರಶ್ನೆ ರೂಪಿಸಿ"),
    "Check the cases are not overruled": ("जाँचिए कि केस पलटे नहीं गए", "ಪ್ರಕರಣಗಳು ರದ್ದಾಗಿಲ್ಲ ಎಂದು ಪರಿಶೀಲಿಸಿ"),
    "Find the governing statute and section": ("लागू क़ानून और धारा खोजिए", "ಅನ್ವಯಿಸುವ ಕಾಯ್ದೆ ಮತ್ತು ಸೆಕ್ಷನ್ ಹುಡುಕಿ"),
}
