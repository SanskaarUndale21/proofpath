"""Field and skill extraction accuracy on the resume corpus (backend/tests/fixtures/resumes, truth.json).

    DATABASE_URL= .venv/Scripts/python backend/tests/resume_accuracy.py         offline rules only
    DATABASE_URL= .venv/Scripts/python backend/tests/resume_accuracy.py --ai    with Gemini (vision for scans and photos)
Prints precision and recall per field, per input kind.
"""
import json
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
FIX = HERE / "fixtures" / "resumes"
sys.path.insert(0, str(HERE.parent))

FIELDS = ["skills", "name", "email", "phone", "education", "experience", "projects", "certifications", "cert_issuer", "cert_id", "links", "languages", "levels"]


def _toks(s):
    return set(re.findall(r"[a-z0-9\u0900-\u0dff]+", (s or "").lower()))


def _fuzzy(a, b, k=.6):
    ta, tb = _toks(a), _toks(b)
    return bool(tb) and len(ta & tb) / len(tb) >= k


def _url(u):
    return re.sub(r"^(https?://)?(www\.)?", "", (u or "").lower()).rstrip("/")


def _pr(pred, truth, match):
    """(tp, n_pred, n_truth) with one-to-one matching."""
    left = list(truth)
    tp = 0
    for p in pred:
        hit = next((t for t in left if match(p, t)), None)
        if hit is not None:
            left.remove(hit)
            tp += 1
    return tp, len(pred), len(truth)


def score_case(out, t):
    r = {}
    r["skills"] = _pr([s["skill_id"] for s in out["skills"]], t["skills"], lambda a, b: a == b)
    c = out["contact"]
    r["name"] = (int(c["name"].lower() == t["name"].lower()), int(bool(c["name"])), 1)
    r["email"] = (int(c["email"].lower() == t["email"].lower()), int(bool(c["email"])), 1)
    digits = re.sub(r"\D", "", c["phone"])[-10:]
    r["phone"] = (int(digits == t["phone"][-10:]), int(bool(c["phone"])), 1)
    r["education"] = _pr([e["degree"] or e["institution"] for e in out["education"]], t["education"], lambda a, b: _fuzzy(a, b, .5))
    r["experience"] = _pr([f"{e['role']} {e['org']}" for e in out["experience"]], [x["org"] for x in t["experience"]], lambda a, b: _fuzzy(a, b, .6))
    r["projects"] = _pr([p["title"] for p in out["projects"]], t["projects"], lambda a, b: _fuzzy(a, b, .6) and _fuzzy(b, a, .5))
    tc = t.get("certifications", [])
    r["certifications"] = _pr([x["name"] for x in out["certifications"]], [x["name"] for x in tc], lambda a, b: _fuzzy(a, b, .6))
    r["cert_issuer"] = _pr([x["issuer"] for x in out["certifications"] if x["issuer"]], [x["issuer"] for x in tc if x["issuer"]], lambda a, b: _fuzzy(a, b, .5))
    r["cert_id"] = _pr([x["id"] for x in out["certifications"] if x["id"]], [x["id"] for x in tc if x["id"]], lambda a, b: a.lower() == b.lower())
    r["links"] = _pr([_url(l["url"]) for l in out["links"]], [_url(u) for u in t["links"]], lambda a, b: a == b)
    r["languages"] = _pr(out["languages"], t["languages"], lambda a, b: a.lower() == b.lower())
    lv = {s["skill_id"]: s["claimed_level"] for s in out["skills"]}
    tl = t.get("levels", {})
    r["levels"] = (sum(1 for k, v in tl.items() if lv.get(k) == v), sum(1 for k in tl if k in lv), len(tl))
    return r


def run(use_ai=False, verbose=False):
    from app import resume_parse as rp
    truth = json.loads((FIX / "truth.json").read_text(encoding="utf-8"))
    per_kind, cases = {}, {}
    for f, t in truth.items():
        path = (ROOT / f) if f.startswith("dist/") else (FIX / f)
        if not path.exists():
            continue
        out = rp.parse_file(path.read_bytes(), path.name, use_ai=use_ai)
        sc = score_case(out, t)
        cases[f] = {"kind": t["kind"], "method": out["meta"]["method"], "warnings": out["meta"]["warnings"], "score": sc, "out": out, "truth": t}
        agg = per_kind.setdefault(t["kind"], {k: [0, 0, 0] for k in FIELDS})
        for k, (tp, n_p, n_t) in sc.items():
            for i, v in enumerate((tp, n_p, n_t)):
                agg[k][i] += v
        if verbose:
            miss = sorted(set(t["skills"]) - {s["skill_id"] for s in out["skills"]})
            extra = sorted({s["skill_id"] for s in out["skills"]} - set(t["skills"]))
            print(f"{f:48s} {out['meta']['method']:11s} skills {sc['skills'][0]}/{sc['skills'][2]} miss {miss} extra {extra}")
    return per_kind, cases


def table(per_kind):
    rows = []
    for kind, agg in per_kind.items():
        for k, (tp, n_p, n_t) in agg.items():
            if n_t == 0 and n_p == 0:
                continue
            p = tp / n_p if n_p else None
            r = tp / n_t if n_t else None
            rows.append((kind, k, p, r, tp, n_p, n_t))
    return rows


if __name__ == "__main__":
    import os
    os.environ.setdefault("DATABASE_URL", "")
    ai = "--ai" in sys.argv
    if not ai:
        os.environ["GEMINI_API_KEY"] = ""
        os.environ["OPENAI_API_KEY"] = ""
    else:
        from dotenv import load_dotenv
        load_dotenv(ROOT / ".env")
    pk, _ = run(ai, verbose=True)
    print(f"\n{'kind':12s} {'field':15s} {'precision':>9s} {'recall':>7s}   tp/pred/truth")
    for kind, k, p, r, tp, n_p, n_t in table(pk):
        print(f"{kind:12s} {k:15s} {'-' if p is None else f'{p:.0%}':>9s} {'-' if r is None else f'{r:.0%}':>7s}   {tp}/{n_p}/{n_t}")
