"""Parametrised items: questions whose numbers, names, data, code and scenario details are generated per attempt.

Why: a learner who photographs a question and asks a chatbot, or shares it with a friend, gets a question nobody
else sees. Two learners never share an answer key, and the exact text cannot be searched.

Template format (content/templates.json), one object per template:
  id        item id. With "from": the id of an existing MCQ this template replaces (skill, difficulty b, why and,
            with "@", answer or wrong options are inherited). Without "from": a new bank item (give skill_id and b).
  kind      mcq (default) | numeric (typed number, tol) | fixline | livechart | livelog | hotspot
  vars      ordered: {"int": [lo, hi, step?]}, {"float": [lo, hi, dp]}, {"choice": [...]}, {"ints": [n, lo, hi]}
            (n distinct ints), {"pool": "person", "not": "other_var"}, {"words": n}, {"gen": "name"} (named
            generator below), {"expr": "..."}. lo and hi may be expressions over earlier vars.
  where     expression that must hold, else the vars are drawn again
  q, q_hi, q_kn   text with {expression} slots
  answer    text with slots ("@" = the original answer)
  wrong     list of texts with slots, or "=expression" giving a list ("@" = the original wrong options)
  visual    what the video stage animates: {"kind": "bars"|"line"|"table"|"log"|"code"|"bits"|"circuit", ...}
            values are expressions
  tol       numeric tolerance [abs, rel] for kind numeric
Expressions are evaluated by a small safe evaluator (no Python exec): arithmetic, comparisons, if-else, lists,
indexing and a fixed set of helper functions.

Seeding: generate(template, seed) uses random.Random(sha256(seed)), where the caller passes
"learner:session:item". Same learner and attempt: same question (a reload shows the same thing).
Different learner or attempt: different numbers and names.
"""
import ast
import hashlib
import json
import math
import random
import re
from functools import lru_cache
from pathlib import Path

CONTENT = Path(__file__).resolve().parent.parent / "content" / "templates.json"

POOLS = {
    "person": ["Asha", "Ravi", "Meena", "Imran", "Kiran", "Divya", "Arjun", "Farah", "Suresh", "Lakshmi", "Rahul", "Neha",
               "Joseph", "Priya", "Vikram", "Sana", "Gopal", "Anita", "Manoj", "Rekha"],
    "firm": ["Sharma Traders", "Gupta Steels", "Nair Agencies", "Patel Hardware", "Rao Electricals", "Khan Brothers",
             "Iyer and Co", "Singh Motors", "Das Textiles", "Reddy Supplies"],
    "city": ["Pune", "Mysuru", "Indore", "Kochi", "Nagpur", "Hubballi", "Surat", "Patna", "Madurai", "Guwahati", "Bhopal", "Mangaluru"],
    "state": ["Karnataka", "Maharashtra", "Kerala", "Tamil Nadu", "Gujarat", "Bihar", "Assam", "Punjab", "Odisha", "Telangana"],
    "table": ["orders", "students", "sales", "patients", "tickets", "invoices", "bookings", "deliveries"],
    "col": ["city", "course", "product", "ward", "status", "branch", "category", "region"],
    "word": ["invoice", "receipt", "label", "report", "ticket", "photo", "letter", "form", "bill", "slip"],
    "item": ["mobile phone", "scooter", "laptop", "sewing machine", "refrigerator", "tractor", "bicycle"],
    "place": ["workshop", "site office", "pump room", "store", "assembly line", "warehouse"],
}


# ---------------------------------------------------------------- safe evaluator
def fmt(x, dp=2):
    """Short number text: 12, 12.5, 0.75 (never 12.0)."""
    if isinstance(x, str):
        return x
    x = round(float(x), dp)
    return str(int(x)) if x == int(x) else ("%.*f" % (dp, x)).rstrip("0").rstrip(".")


def _median(xs):
    s = sorted(xs)
    n = len(s)
    return s[n // 2] if n % 2 else (s[n // 2 - 1] + s[n // 2]) / 2


def _near(x, lo, hi, n=3):
    """n distinct numbers in [lo, hi] closest to x (not x), as text, for wrong numeric options."""
    out, d = [], 1
    while len(out) < n and d < 10000:
        for c in (x - d, x + d):
            if lo <= c <= hi and len(out) < n:
                out.append(str(c))
        d += 1
    return out


FUNCS = {
    "round": round, "min": min, "max": max, "abs": abs, "sum": sum, "len": len, "sorted": sorted, "int": int, "str": str,
    "float": float, "ceil": math.ceil, "floor": math.floor, "log2": math.log2, "fmt": fmt, "median": _median,
    "mean": lambda xs: sum(xs) / len(xs), "count_gt": lambda xs, t: sum(1 for x in xs if x > t),
    "join": lambda xs, sep=", ": sep.join(fmt(x) if isinstance(x, (int, float)) else str(x) for x in xs),
    "scale": lambda xs, k: [x * k for x in xs], "addk": lambda xs, k: [x + k for x in xs],
    "bits": lambda n, w: format(int(n) & ((1 << w) - 1), "0%db" % w), "near": _near,
    "without": lambda xs, x: [y for y in xs if y != x], "prefix": lambda p, xs: [p + str(y) for y in xs],
    "put": lambda xs, i, v: xs[:i] + [v] + xs[i:], "upper": lambda s: str(s).upper(),
    "others": lambda xs, x, n=3: [str(y) for y in xs if y != x][:n], "index": lambda xs, x: xs.index(x),
}

_OPS = {ast.Add: lambda a, b: a + b, ast.Sub: lambda a, b: a - b, ast.Mult: lambda a, b: a * b, ast.Div: lambda a, b: a / b,
        ast.FloorDiv: lambda a, b: a // b, ast.Mod: lambda a, b: a % b, ast.Pow: lambda a, b: a ** b,
        ast.BitXor: lambda a, b: a ^ b, ast.BitAnd: lambda a, b: a & b, ast.BitOr: lambda a, b: a | b}
_CMP = {ast.Eq: lambda a, b: a == b, ast.NotEq: lambda a, b: a != b, ast.Lt: lambda a, b: a < b, ast.LtE: lambda a, b: a <= b,
        ast.Gt: lambda a, b: a > b, ast.GtE: lambda a, b: a >= b, ast.In: lambda a, b: a in b, ast.NotIn: lambda a, b: a not in b}


def ev(expr, env):
    """Evaluate a template expression. Only the node types below are allowed."""
    return _ev(ast.parse(str(expr).strip(), mode="eval").body, env)


def _ev(n, env):
    if isinstance(n, ast.Constant):
        return n.value
    if isinstance(n, ast.Name):
        if n.id in env:
            return env[n.id]
        if n.id in ("True", "False", "None"):
            return {"True": True, "False": False, "None": None}[n.id]
        raise NameError(n.id)
    if isinstance(n, (ast.List, ast.Tuple)):
        return [_ev(x, env) for x in n.elts]
    if isinstance(n, ast.BinOp) and type(n.op) in _OPS:
        a, b = _ev(n.left, env), _ev(n.right, env)
        if isinstance(n.op, ast.Pow) and abs(b) > 64:
            raise ValueError("power too large")
        return _OPS[type(n.op)](a, b)
    if isinstance(n, ast.UnaryOp):
        v = _ev(n.operand, env)
        if isinstance(n.op, ast.USub):
            return -v
        if isinstance(n.op, ast.Not):
            return not v
        if isinstance(n.op, ast.Invert):
            return ~v
        return v
    if isinstance(n, ast.BoolOp):
        vals = [_ev(x, env) for x in n.values]
        return all(vals) if isinstance(n.op, ast.And) else any(vals)
    if isinstance(n, ast.Compare):
        left = _ev(n.left, env)
        for op, c in zip(n.ops, n.comparators):
            right = _ev(c, env)
            if not _CMP[type(op)](left, right):
                return False
            left = right
        return True
    if isinstance(n, ast.IfExp):
        return _ev(n.body, env) if _ev(n.test, env) else _ev(n.orelse, env)
    if isinstance(n, ast.Subscript):
        v = _ev(n.value, env)
        if isinstance(n.slice, ast.Slice):
            lo = _ev(n.slice.lower, env) if n.slice.lower else None
            hi = _ev(n.slice.upper, env) if n.slice.upper else None
            return v[lo:hi]
        return v[_ev(n.slice, env)]
    if isinstance(n, ast.Call) and isinstance(n.func, ast.Name) and n.func.id in FUNCS and not n.keywords:
        return FUNCS[n.func.id](*[_ev(a, env) for a in n.args])
    raise ValueError("expression not allowed: " + ast.dump(n)[:60])


_SLOT = re.compile(r"\{([^{}]+)\}")


def fill(text, env):
    def rep(m):
        v = ev(m.group(1), env)
        return fmt(v) if isinstance(v, float) else str(v)
    return _SLOT.sub(rep, str(text))


# ---------------------------------------------------------------- named generators (things too fiddly for expressions)
def _g_pk_table(r):
    key = r.choice(["roll_no", "email", "phone"])
    names = r.sample(POOLS["person"], 5)
    cities = [r.choice(POOLS["city"][:4]) for _ in range(5)]
    marks = [r.choice([55, 60, 72, 72, 80]) for _ in range(5)]
    if key == "roll_no":
        k = [str(x) for x in r.sample(range(101, 160), 5)]
    elif key == "email":
        k = [n.lower() + "@mail.in" for n in names]
    else:
        k = [str(9000000000 + r.randrange(10 ** 8)) for _ in range(5)]
    names[r.randrange(1, 5)] = names[0]          # a repeated name: names are not unique
    cols = [key, "name", "city", "marks"]
    rows = [[k[i], names[i], cities[i], str(marks[i])] for i in range(5)]
    return {"cols": cols, "rows": rows, "key": key}


def _g_city_amounts(r):
    cities = r.sample(POOLS["city"], 3)
    rows = []
    for i in range(7):
        rows.append([cities[i % 3] if i < 6 else cities[0], r.randrange(2, 40) * 50])
    tgt = r.choice(cities)
    amts = [a for c, a in rows if c == tgt]
    total = sum(a for _, a in rows)
    return {"cols": ["city", "amount"], "rows": [[c, str(a)] for c, a in rows], "tgt": tgt, "ans": sum(amts),
            "wrong": [str(total), str(max(amts)), str(len(amts))]}


def _g_pan(r):
    L = "ABCDEFGHIJKLMNOPRSTUVWXYZ"
    a = "".join(r.choice(L) for _ in range(3)) + "P" + r.choice(L)
    d = "".join(str(r.randrange(10)) for _ in range(4))
    ok = a + d + r.choice(L)
    bad = [a[:4] + d + r.choice(L),                    # 9 characters
           a + d + str(r.randrange(10)),               # ends in a digit
           a[:3] + d[:2] + a[3:] + d[2:] + r.choice(L)]  # digits in the wrong place
    return {"ok": ok, "bad": bad}


def _g_ips(r):
    priv = r.choice([f"192.168.{r.randrange(0, 255)}.{r.randrange(2, 250)}", f"10.{r.randrange(0, 255)}.{r.randrange(0, 255)}.{r.randrange(2, 250)}",
                     f"172.{r.randrange(16, 32)}.{r.randrange(0, 255)}.{r.randrange(2, 250)}"])
    pub = [f"{r.choice([8, 49, 103, 117, 142, 157])}.{r.randrange(0, 255)}.{r.randrange(0, 255)}.{r.randrange(2, 250)}",
           f"172.{r.choice([12, 14, 33, 40])}.{r.randrange(0, 255)}.{r.randrange(2, 250)}",
           f"192.{r.choice([167, 169, 170])}.{r.randrange(0, 255)}.{r.randrange(2, 250)}"]
    return {"ok": priv, "bad": pub}


def _ip(r):
    return f"{r.choice([45, 77, 103, 185, 197])}.{r.randrange(0, 255)}.{r.randrange(0, 255)}.{r.randrange(2, 250)}"


def _g_loginlog(r):
    """A login log: background noise from several IPs, one IP guessing a password many times, then a success."""
    users = r.sample(["ravi", "meena", "admin", "asha", "kiran", "ops", "imran"], 3)
    ips = list(dict.fromkeys(_ip(r) for _ in range(6)))[:4]
    bad = ips[0]
    victim = users[0]
    h, m, s = r.randrange(1, 4), r.randrange(0, 50), r.randrange(0, 50)
    lines, t = [], h * 3600 + m * 60 + s

    def stamp():
        return "%02d:%02d:%02d" % (t // 3600, (t % 3600) // 60, t % 60)
    n_fail = r.randrange(7, 12)
    noise = r.randrange(3, 5)
    seq = ["noise"] * noise + ["fail"] * n_fail
    r.shuffle(seq)
    seq.append("success")
    seq += ["noise"] * 2
    succ_i = None
    for k in seq:
        t += r.randrange(2, 9)
        if k == "fail":
            lines.append(f"{stamp()} FAIL user={victim} ip={bad}")
        elif k == "success":
            succ_i = len(lines)
            lines.append(f"{stamp()} OK   user={victim} ip={bad}")
        else:
            ip = r.choice(ips[1:])
            u = r.choice(users[1:])
            lines.append(f"{stamp()} {'OK  ' if r.random() < .6 else 'FAIL'} user={u} ip={ip}")
    return {"lines": lines, "bad": bad, "other": ips[1:4], "success": succ_i, "victim": victim}


def _g_series(r):
    """Errors per minute with a spike: the first minute above the threshold is the answer."""
    th = r.choice([20, 25, 30, 40])
    n = 12
    start = r.randrange(4, 9)
    vals = []
    for i in range(n):
        if i < start:
            vals.append(r.randrange(2, th - 4))
        else:
            vals.append(r.randrange(th + 3, th * 3))
    # one early blip close to, but not above, the threshold so a glance is not enough
    j = r.randrange(1, start - 1)
    vals[j] = th
    labels = ["%02d:%02d" % (10 + (i // 60), i) for i in range(n)]
    return {"vals": vals, "th": th, "first": start, "labels": labels}


def _g_circuit(r):
    """Series circuit, four resistors, one open or shorted. Meter readings across each part."""
    V = r.choice([9, 12, 24])
    R = [r.choice([100, 220, 330, 470, 680, 1000]) for _ in range(4)]
    bad = r.randrange(4)
    mode = r.choice(["open", "short"])
    if mode == "open":
        drops = [0.0] * 4
        drops[bad] = float(V)
    else:
        tot = sum(R) - R[bad]
        drops = [round(V * x / tot, 2) for x in R]
        drops[bad] = 0.0
    return {"V": V, "R": R, "drops": drops, "bad": bad, "mode": mode}


def _g_pybug(r):
    """A short Python function with one wrong line. Names and numbers change; the learner fixes the line."""
    acc, it = r.choice(["s", "total", "acc", "result"]), r.choice(["i", "k", "x", "num"])
    fn = r.choice(["total_to", "add_up", "sum_upto"])
    v = r.choice(["range", "avg", "max"])
    if v == "range":
        n = r.randrange(5, 15)
        lines = [f"def {fn}(n):", f"    {acc} = 0", f"    for {it} in range(1, n):", f"        {acc} += {it}", f"    return {acc}", "", f"print({fn}({n}))"]
        return {"lines": lines, "bad": 2, "expected": str(n * (n + 1) // 2), "actual": str(n * (n - 1) // 2),
                "fixes": [f"for {it} in range(1, n + 1):", f"for {it} in range(n + 1):", f"for {it} in range(0, n + 1):", f"for {it} in range(1, n+1):"]}
    if v == "avg":
        marks = [r.randrange(40, 99) for _ in range(r.randrange(3, 6))]
        lines = ["def average(marks):", f"    {acc} = sum(marks)", f"    count = len(marks) - 1", f"    return {acc} / count", "",
                 f"print(average({marks}))"]
        good = sum(marks) / len(marks)
        badv = sum(marks) / (len(marks) - 1)
        return {"lines": lines, "bad": 2, "expected": fmt(good), "actual": fmt(badv),
                "fixes": ["count = len(marks)"]}
    nums = [-r.randrange(2, 30) for _ in range(r.randrange(3, 6))]
    lines = ["def biggest(nums):", "    best = 0", f"    for {it} in nums:", f"        if {it} > best:", f"            best = {it}", "    return best", "",
             f"print(biggest({nums}))"]
    return {"lines": lines, "bad": 1, "expected": str(max(nums)), "actual": "0",
            "fixes": ["best = nums[0]", "best = float('-inf')", 'best = float("-inf")', "best = -float('inf')", "best = min(nums)",
                      "best = max(nums)", "best = -math.inf", "best = None"]}


GENS = {"pk_table": _g_pk_table, "city_amounts": _g_city_amounts, "pan": _g_pan, "ips": _g_ips, "loginlog": _g_loginlog,
        "series": _g_series, "circuit": _g_circuit, "pybug": _g_pybug}


# ---------------------------------------------------------------- loading
@lru_cache
def templates():
    raw = json.loads(CONTENT.read_text(encoding="utf-8"))
    return {t["id"]: t for t in raw}


@lru_cache
def _originals():
    """Original MCQs (kit + content/mcq.json) a template may inherit from."""
    from . import data, items
    out = {}
    for m in data.content_mcq():
        out[m["id"]] = {"skill_id": m["skill_id"], "b": float(m["b"]), "answer": m["answer"], "wrong": list(m["wrong"]), "why": m.get("why")}
    kit = data.item_bank()
    for iid, meta in items.MCQ.items():
        if iid in kit:
            opts = meta.get("opts", [])
            out[iid] = {"skill_id": kit[iid]["skill_id"], "b": kit[iid]["b"], "answer": kit[iid]["answer"],
                        "wrong": [o for o in opts if o != kit[iid]["answer"]], "why": None}
    return out


def has(iid):
    return iid in templates()


def bank():
    """New bank items defined only by a template (no "from"): interactive kinds and new numeric items."""
    out = {}
    for t in templates().values():
        if t.get("from"):
            continue
        out[t["id"]] = {"id": t["id"], "skill_id": t["skill_id"], "type": t.get("kind", "mcq"), "b": float(t["b"]),
                        "prompt": t["q"], "answer": "", "source": "template"}
    return out


def converted():
    """Ids of existing MCQs that are now served from a template."""
    return [t["id"] for t in templates().values() if t.get("from")]


def meta(iid):
    t = templates()[iid]
    o = _originals().get(t.get("from") or "", {})
    return {"skill_id": t.get("skill_id") or o.get("skill_id"), "b": float(t.get("b", o.get("b", 0.0))),
            "why": t.get("why") or o.get("why"), "kind": t.get("kind", "mcq")}


def seed_rng(seed):
    return random.Random(int(hashlib.sha256(str(seed).encode()).hexdigest()[:16], 16))


def _draw(t, r):
    env = dict(FUNCS)
    for name, spec in (t.get("vars") or {}).items():
        if "int" in spec:
            a = spec["int"]
            lo, hi = int(ev(a[0], env)), int(ev(a[1], env))
            step = int(a[2]) if len(a) > 2 else 1
            env[name] = r.randrange(lo, hi + 1, step)
        elif "float" in spec:
            lo, hi, dp = spec["float"]
            env[name] = round(r.uniform(float(ev(lo, env)), float(ev(hi, env))), int(dp))
        elif "choice" in spec:
            env[name] = r.choice(spec["choice"])
        elif "ints" in spec:
            n, lo, hi = spec["ints"]
            env[name] = r.sample(range(int(ev(lo, env)), int(ev(hi, env)) + 1), int(n))
        elif "pool" in spec:
            pool = [p for p in POOLS[spec["pool"]] if p != env.get(spec.get("not", ""), None)]
            env[name] = r.choice(pool)
        elif "words" in spec:
            env[name] = r.sample(POOLS["word"], int(spec["words"]))
        elif "gen" in spec:
            env[name] = GENS[spec["gen"]](r)
        elif "expr" in spec:
            env[name] = ev(spec["expr"], env)
    return env


def generate(iid, seed, lang="en"):
    """One concrete question from a template. Returns dict: head, options (mcq, shuffled), answer (secret), params,
    visual, kind and the extra fields of interactive kinds. Deterministic per seed."""
    t = templates()[iid]
    o = _originals().get(t.get("from") or "", {})
    r = seed_rng(f"{seed}|{iid}")
    kind = t.get("kind", "mcq")
    for _attempt in range(80):
        env = _draw(t, r)
        if t.get("where") and not ev(t["where"], env):
            continue
        head = fill(t.get("q_" + lang) or t["q"], env) if lang != "en" else fill(t["q"], env)
        out = {"kind": kind, "head": head, "params": {k: v for k, v in env.items() if k not in FUNCS and _plain(v)}}
        if t.get("visual"):
            out["visual"] = {k: (v if k == "kind" else _vis(v, env)) for k, v in t["visual"].items()}
        if kind in ("mcq",):
            ans = o.get("answer") if t.get("answer") == "@" else fill(t["answer"], env)
            w = t.get("wrong")
            if w == "@":
                wrong = list(o.get("wrong") or [])
            elif isinstance(w, str) and w.startswith("="):
                wrong = [fmt(x) if isinstance(x, float) else str(x) for x in ev(w[1:], env)]
            else:
                wrong = [fill(x, env) for x in w]
            wrong = wrong[:3]
            opts = [ans, *wrong]
            if len(set(_norm(x) for x in opts)) != len(opts) or len(opts) < 3:
                continue
            r.shuffle(opts)
            out.update(options=opts, answer=ans)
        elif kind == "numeric":
            out.update(answer=fill(t["answer"], env), tol=t.get("tol", [0.01, 0.0]))
        elif kind == "fixline":
            g = env[t["src"]]
            out.update(lines=g["lines"], expected=g["expected"], actual=g["actual"], answer=f"{g['bad']}|{g['fixes'][0]}",
                       fix={"line": g["bad"], "accept": g["fixes"]})
        elif kind in ("livechart", "livelog", "hotspot"):
            out.update(answer=str(ev(t["answer"], env)))
        else:
            raise ValueError("unknown template kind " + kind)
        out["variant"] = hashlib.sha256(json.dumps(out["params"], sort_keys=True, default=str).encode()).hexdigest()[:8]
        return out
    raise RuntimeError(f"template {iid} could not make distinct options")


def _plain(v):
    return isinstance(v, (int, float, str, list, dict, bool))


def _vis(v, env):
    if isinstance(v, str) and v.startswith("="):
        return ev(v[1:], env)
    if isinstance(v, str):
        return fill(v, env)
    if isinstance(v, list):
        return [_vis(x, env) for x in v]
    return v


def _norm(s):
    return re.sub(r"\s+", "", str(s).lower())


def check_fix(given, fix):
    """Fix-the-line answers: "line|new text". The line must be the broken one and the new text one of the accepted
    fixes (spaces and quotes ignored)."""
    if "|" not in str(given):
        return False
    i, txt = str(given).split("|", 1)
    if not i.strip().isdigit() or int(i) != int(fix["line"]):
        return False
    t = _norm(txt).replace('"', "'")
    return any(t == _norm(a).replace('"', "'") for a in fix["accept"])


def present(item, lang, seed):
    """(public payload, secret answer, extra) for a template item. extra holds tol or fix for the checker."""
    g = generate(item["id"], seed, lang)
    m = meta(item["id"])
    pub = {"item_id": item["id"], "skill_id": m["skill_id"], "kind": g["kind"] if g["kind"] != "numeric" else "predict_output",
           "head": g["head"], "variant": g["variant"], "param": True}
    for k in ("options", "lines", "expected", "actual", "visual"):
        if k in g:
            pub[k] = g[k]
    if g["kind"] == "numeric":
        pub["code"] = ""
    extra = {}
    if g["kind"] == "numeric":
        extra["tol"] = g["tol"]
    if g["kind"] == "fixline":
        extra["fix"] = g["fix"]
    return pub, g["answer"], extra


# ---------------------------------------------------------------- time budget and timing flags
LISTEN_WPS = 2.4          # spoken question: about 145 words a minute
READ_WPS = 3.5            # reading on screen
KIND_EXTRA = {"mcq": 6, "predict_output": 20, "parsons": 25, "spot": 15, "bugline": 18, "sort": 25, "slider": 15,
              "fixline": 35, "livechart": 18, "livelog": 22, "hotspot": 18}


def budget_s(public, b, delivery="video", extra_time=False, hearing=False):
    """Seconds a careful person needs once the question is fully delivered: reading or listening to the options and
    any code, plus thinking time that grows with difficulty b. Extra time and captions settings widen it."""
    words = len(str(public.get("head", "")).split()) + sum(len(str(o).split()) for o in public.get("options") or [])
    words += sum(len(str(x).split()) for x in public.get("lines") or []) + len(str(public.get("code") or "").split())
    per = READ_WPS if delivery == "text" else LISTEN_WPS
    base = 6 + words / per * (0.6 if delivery != "text" else 1.0)   # spoken text was already heard once before the clock starts
    think = KIND_EXTRA.get(public.get("kind"), 10) + max(0.0, float(b) + 1.5) * 7
    s = base + think
    if hearing:
        s *= 1.3
    if extra_time:
        s *= 1.5
    return round(s, 1)


IDLE_GAP_MS = 15000       # the photo, upload, read loop takes about 20 to 60 s; 15 s of nothing on screen comes first
AWAY_GAP_MS = 8000        # or the tab or window was left for 8 s
QUICK_AFTER_MS = 6000     # then the answer came within 6 s of coming back
HARD_B = 0.3


def timing_flags(correct, b, ms, budget, idle_ms=0, away_ms=0, resume_ms=None, extra_time=False):
    """Pattern flags for one answer, for a person to review. Never used for the score.
    ms is measured from when the item actually rendered (or finished playing), so a slow network is not counted.
    Returns a list of {type, why} (empty when nothing stands out)."""
    out = []
    b = float(b or 0)
    idle_ms, away_ms = int(idle_ms or 0), int(away_ms or 0)
    if resume_ms is None:
        resume_ms = ms
    gap = idle_ms >= IDLE_GAP_MS or away_ms >= AWAY_GAP_MS
    if correct and b >= HARD_B and gap and 0 <= resume_ms <= QUICK_AFTER_MS:
        out.append({"type": "idle_then_fast", "why": "screen idle or away, then a quick correct answer to a hard item",
                    "idle_s": round(max(idle_ms, away_ms) / 1000), "resume_s": round(resume_ms / 1000, 1)})
    if correct and b >= 0.8 and budget and 0 < ms < max(2500, budget * 1000 * 0.12):
        out.append({"type": "very_fast_hard", "why": "a hard item answered much faster than its time budget",
                    "secs": round(ms / 1000, 1), "budget": budget})
    return out
