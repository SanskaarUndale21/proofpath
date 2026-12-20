"""Package F: hiring insights, fairness (adverse impact), keyword ATS vs proof, audit log viewer, privacy and retention.

Rules this module keeps
  - Demographics (tier, gender, language, device, connectivity) come only from core.demographics and leave this
    module only as group aggregates. A group with fewer than 5 people shows "<5" and no rate (5.13).
  - Four-fifths check: impact ratio = group selection rate / highest group rate. Pass at 0.8 or more, Review under
    0.8, Not enough data when the group has fewer than 30 people or is under 2% of the people at that step.
    The thresholds travel in the response (guard) so the page always shows them.
  - Keyword vs proof lists people by alias only; never a learner id, name or per person attribute.
  - Everything is computed from stored rows (applications, app_events, app_snapshots, offers, score_votes,
    score_overrides, audit_log). Nothing here re-screens anyone.

Pure helpers (_stage_times, _impact, _wilson, _band) take plain data so the tests can check them on hand fixtures.
"""
import csv
import io
import math
from collections import Counter, defaultdict

from fastapi import APIRouter, Depends, Query
from fastapi.responses import Response
from pydantic import BaseModel, Field

from .. import auth, db
from . import core

router = APIRouter(prefix="/api/hire")

MAIN = ["applied", "review", "interview", "shortlisted", "panel", "offer", "hired"]
IDX = {s: i for i, s in enumerate(MAIN)}
GUARD = {"min_n": 30, "min_share": 0.02, "min_cell": 5, "threshold": 0.8}
RETENTION_DAYS = 90
REQUEST_SLA_DAYS = 30
DIMS = ["tier", "gender", "lang", "device", "connectivity"]
INTERVIEW_PASS = 60
NOT_GIVEN = "Not given"


def device_class(d):
    d = (d or "").lower()
    if not d or d == "not given":
        return NOT_GIVEN
    if "basic" in d:
        return "basic_phone"
    if "phone" in d:
        return "smartphone"
    if "shared" in d:
        return "shared_laptop"
    if "laptop" in d or "desktop" in d:
        return "laptop"
    return "other"


def _group_of(demo, dim):
    v = demo.get(dim) or NOT_GIVEN
    if dim == "device":
        return device_class(v)
    if dim == "gender":
        return {"f": "F", "m": "M"}.get(str(v).lower(), v if v in ("F", "M") else NOT_GIVEN if v == NOT_GIVEN else "other")
    return v


# ---------------------------------------------------------------- pure helpers
def _pct(xs, p):
    """Nearest-rank percentile of a list of numbers (p in 0..100)."""
    if not xs:
        return None
    s = sorted(xs)
    k = max(1, math.ceil(p / 100 * len(s)))
    return s[k - 1]


def _median(xs):
    if not xs:
        return None
    s, n = sorted(xs), len(xs)
    return s[n // 2] if n % 2 else (s[n // 2 - 1] + s[n // 2]) / 2


def _days(a, b):
    x, y = core._dt(a), core._dt(b)
    if not x or not y:
        return None
    return max(0.0, (y - x).total_seconds() / 86400)


def _stage_times(events_by_app, now):
    """events_by_app: {app_id: [(to_stage, at), ...]} sorted by time. A stay in a stage ends at the next event.
    Returns {stage: {"done": [days...], "open": [days...]}} plus first arrival times per app."""
    out = defaultdict(lambda: {"done": [], "open": []})
    firsts = {}
    for aid, evs in events_by_app.items():
        f = {}
        for i, (st, at) in enumerate(evs):
            f.setdefault(st, at)
            if i + 1 < len(evs):
                d = _days(at, evs[i + 1][1])
                if d is not None:
                    out[st]["done"].append(d)
            else:
                d = _days(at, now)
                if d is not None and st in MAIN[:-1]:
                    out[st]["open"].append(d)
        firsts[aid] = f
    return out, firsts


def _wilson(k, n, z=1.96):
    """95% Wilson interval for a rate k/n (honest with small n)."""
    if not n:
        return None, None
    p = k / n
    d = 1 + z * z / n
    c = (p + z * z / (2 * n)) / d
    h = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d
    return round(max(0.0, c - h), 3), round(min(1.0, c + h), 3)


def _impact(counts, guard=GUARD):
    """counts: {group: (n, selected)}. Four-fifths check with the small-sample guard.
    Returns rows sorted by n desc: {g, n, selected, rate, lo, hi, ratio, status, reason, ref, share}."""
    total = sum(n for n, _ in counts.values()) or 0
    rows = []
    for g, (n, k) in counts.items():
        share = n / total if total else 0
        r = {"g": g, "share": round(share, 3)}
        if n < guard["min_cell"]:
            r.update({"n": "<5", "selected": None, "rate": None, "lo": None, "hi": None, "ratio": None,
                      "status": "insufficient", "reason": "small_cell", "ref": False, "_n": n})
        else:
            lo, hi = _wilson(k, n)
            enough = n >= guard["min_n"] and share >= guard["min_share"]
            r.update({"n": n, "selected": k, "rate": round(k / n, 3), "lo": lo, "hi": hi, "ratio": None,
                      "status": None if enough else "insufficient",
                      "reason": None if enough else ("small_n" if n < guard["min_n"] else "small_share"), "ref": False, "_n": n,
                      "_enough": enough})
        rows.append(r)
    # reference: the highest rate among groups with enough data (a "Not given" bucket never sets the bar)
    cand = [r for r in rows if r.get("_enough") and r["g"] != NOT_GIVEN] or [r for r in rows if r.get("rate") is not None and r["g"] != NOT_GIVEN]
    top = max((r["rate"] for r in cand), default=None)
    if top:
        ref = next(r for r in cand if r["rate"] == top)
        ref["ref"] = True
    for r in rows:
        if r.get("rate") is None:
            continue
        if not top:
            r["ratio"] = None
            if r["status"] is None:
                r["status"], r["reason"] = "insufficient", "no_selections"
            continue
        r["ratio"] = round(r["rate"] / top, 2)
        if r["status"] is None:
            r["status"] = "pass" if r["ratio"] >= guard["threshold"] else "review"
    rows.sort(key=lambda r: (-r["_n"], str(r["g"])))
    for r in rows:
        r.pop("_n", None)
        r.pop("_enough", None)
    return rows


def _band(rep, weights=None):
    """Confidence band for a proof score: wider when less of the score rests on evidence.
    Each component (skills, projects, certificates, interview) counts by its job weight when it has evidence.
    Half width = 4 points with full evidence, up to 20 with none. Returns (lo, hi, half, covered_weight_pct)."""
    w = weights or core.DEFAULT_WEIGHTS
    rows = (rep.get("skills") or {}).get("rows") or []
    have = {
        "skills": (sum(1 for x in rows if x.get("proven_level") is not None) / len(rows)) if rows else 0,
        "projects": 1 if (rep.get("projects") or {}).get("items") else 0,
        "certificates": 1 if (rep.get("certificates") or {}).get("items") else 0,
        "interview": 1 if (rep.get("interview") or {}).get("done") else 0,
    }
    tot = sum(w.values()) or 100
    cov = sum(w[k] * have.get(k, 0) for k in w) / tot
    half = round(4 + 16 * (1 - cov))
    p = rep.get("proof_score") or 0
    return max(0, p - half), min(100, p + half), half, round(cov * 100)


# ---------------------------------------------------------------- loading
def _member_reader(cx):
    if cx.get("team_role") not in ("admin", "recruiter", "tpo"):
        raise core.Forbidden("Only admins and recruiters can open the audit log and privacy settings")


def _org_jobs(org_id):
    with db.conn() as c:
        rows = c.execute("SELECT j.id, j.title, j.status, j.created_at FROM jobs j JOIN job_specs s ON s.job_id=j.id WHERE s.org_id=? "
                         "ORDER BY j.created_at DESC", (org_id,)).fetchall()
        n = Counter(r["job_id"] for r in c.execute("SELECT a.job_id FROM applications a JOIN job_specs s ON s.job_id=a.job_id WHERE s.org_id=?",
                                                    (org_id,)))
    return [{"id": r["id"], "title": r["title"], "status": r["status"], "applicants": n.get(r["id"], 0)} for r in rows]


def _in(ids):
    return "(" + ",".join("?" * len(ids)) + ")"


def _apps(cx, job_id=None, frm=None, to=None):
    if job_id:
        core.can_job(cx, job_id)
        ids = [job_id]
    else:
        ids = [j["id"] for j in _org_jobs(cx["org_id"])]
    if not ids:
        return []
    rows = core.app_rows("WHERE job_id IN " + _in(ids) + " ORDER BY created_at", tuple(ids))
    if frm:
        rows = [r for r in rows if (r["created_at"] or "") >= frm]
    if to:
        rows = [r for r in rows if (r["created_at"] or "")[:10] <= to[:10]]
    return rows


def _events(app_ids):
    out = defaultdict(list)
    if not app_ids:
        return out
    with db.conn() as c:
        for r in c.execute("SELECT app_id, from_stage, to_stage, at, actor_kind, override FROM app_events WHERE app_id IN " + _in(app_ids) +
                           " ORDER BY at, id", tuple(app_ids)):
            out[r["app_id"]].append(dict(r))
    return out


def _sources(app_ids):
    out = {}
    if not app_ids:
        return out
    with db.conn() as c:
        for r in c.execute("SELECT app_id, source FROM app_snapshots WHERE app_id IN " + _in(app_ids) + " ORDER BY cycle, id", tuple(app_ids)):
            s = (r["source"] or "feed").split(":")[0]
            out[r["app_id"]] = s if s in core.SOURCES else "other"
    return out


def _furthest(row, evs):
    """Index on the main path of the furthest stage this application ever reached (any cycle)."""
    best = 0
    for e in evs:
        best = max(best, IDX.get(e["to_stage"], 0))
    return max(best, IDX.get(row["stage"], 0))


def _ctx(cx, job_id=None, frm=None, to=None):
    rows = _apps(cx, job_id, frm, to)
    ids = [r["id"] for r in rows]
    evs = _events(ids)
    far = {r["id"]: _furthest(r, evs.get(r["id"], [])) for r in rows}
    return rows, evs, far


# ---------------------------------------------------------------- funnel
@router.get("/insights/funnel")
def funnel(job_id: str | None = None, frm: str | None = Query(default=None, alias="from"), to: str | None = None, cx=Depends(core.member)):
    rows, evs, far = _ctx(cx, job_id, frm, to)
    n = len(rows)
    stages, prev = [], None
    for i, s in enumerate(MAIN):
        k = sum(1 for r in rows if far[r["id"]] >= i)
        stages.append({"stage": s, "n": k, "conv": (round(k / prev, 3) if prev else None) if i else None,
                       "now": sum(1 for r in rows if r["stage"] == s)})
        prev = k
    exits = {s: sum(1 for r in rows if r["stage"] == s) for s in ("not_now", "withdrawn")}

    # time in stage from the event log
    now = core.now()
    seq = {aid: [(e["to_stage"], e["at"]) for e in es] for aid, es in evs.items()}
    times, firsts = _stage_times(seq, now)
    tis = []
    for s in MAIN[:-1]:
        d = times.get(s, {"done": [], "open": []})
        tis.append({"stage": s, "n": len(d["done"]), "median_days": _r1(_median(d["done"])), "p90_days": _r1(_pct(d["done"], 90)),
                    "waiting": len(d["open"]), "waiting_median_days": _r1(_median(d["open"]))})

    def time_to(target):
        xs = [_days(f.get("applied"), f[target]) for f in firsts.values() if f.get("applied") and f.get(target)]
        xs = [x for x in xs if x is not None]
        return {"n": len(xs), "median_days": _r1(_median(xs)), "p90_days": _r1(_pct(xs, 90))}

    # sources
    src = _sources([r["id"] for r in rows])
    by = defaultdict(list)
    for r in rows:
        by[src.get(r["id"], "feed")].append(r)
    sources = []
    for s in core.SOURCES + ["other"]:
        rs = by.get(s, [])
        if not rs and s == "other":
            continue
        m = len(rs)
        sources.append({"source": s, "applicants": m,
                        "shortlist_rate": round(sum(far[r["id"]] >= IDX["shortlisted"] for r in rs) / m, 3) if m else None,
                        "offer_rate": round(sum(far[r["id"]] >= IDX["offer"] for r in rs) / m, 3) if m else None,
                        "median_proof": _median([(r["report"] or {}).get("proof_score") or 0 for r in rs]) if m else None})

    # proof completion
    def rate(fn):
        return round(sum(1 for r in rows if fn(r["report"] or {})) / n, 3) if n else None
    proof = {"resume": rate(lambda p: p.get("has_resume")),
             "skill_proven": rate(lambda p: any(x.get("status") == "met" for x in (p.get("skills") or {}).get("rows") or [])),
             "all_skills": rate(lambda p: bool((p.get("skills") or {}).get("rows")) and all(x.get("status") == "met" for x in p["skills"]["rows"])),
             "project": rate(lambda p: bool((p.get("projects") or {}).get("items"))),
             "interview": rate(lambda p: bool((p.get("interview") or {}).get("done"))),
             "certificate": rate(lambda p: bool((p.get("certificates") or {}).get("items")))}

    # offers
    ids = [r["id"] for r in rows]
    oc = Counter()
    if ids:
        with db.conn() as c:
            for o in c.execute("SELECT status FROM offers WHERE app_id IN " + _in(ids), tuple(ids)):
                oc[o["status"]] += 1
    answered = oc["accepted"] + oc["declined"]
    offers = {"sent": sum(oc.values()), "accepted": oc["accepted"], "declined": oc["declined"], "waiting": oc["sent"],
              "withdrawn": oc["withdrawn"], "accept_rate": round(oc["accepted"] / answered, 3) if answered else None}

    # device and language mix (aggregates, small cells hidden)
    demo = _demos(rows)
    mix = {}
    for dim in ("device", "lang"):
        cnt = Counter(_group_of(demo[r["learner_id"]], dim) for r in rows)
        mix[dim] = [{"g": g, "n": k if k >= GUARD["min_cell"] else "<5", "share": round(k / n, 3) if k >= GUARD["min_cell"] else None}
                    for g, k in cnt.most_common()]
    return {"job_id": job_id, "from": frm, "to": to, "total": n, "stages": stages, "exits": exits, "time_in_stage": tis,
            "time_to": {"shortlist": time_to("shortlisted"), "offer": time_to("offer"), "hire": time_to("hired")},
            "sources": sources, "proof_completion": proof, "offers": offers, "mix": mix, "guard": GUARD,
            "jobs": _org_jobs(cx["org_id"])}


def _r1(x):
    return None if x is None else round(x, 1)


def _demos(rows):
    d = {}
    for r in rows:
        if r["learner_id"] not in d:
            d[r["learner_id"]] = core.demographics(r["learner_id"])
    return d


# ---------------------------------------------------------------- fairness
TRANSITIONS = [
    # key, from, to, driver, who is counted, who counts as selected
    ("proof", "applied", "proof_ok", "ai"),
    ("ai_interview", "interview", "interview_ok", "ai"),
    ("shortlist", "applied", "shortlisted", "human"),
    ("offer", "shortlisted", "offer", "human"),
]


def _transition_sets(rows, far):
    """For each transition: list of (app_row, selected) pairs."""
    out = {}
    active = [r for r in rows if r["stage"] != "withdrawn"]
    out["proof"] = [(r, (r["report"] or {}).get("recommendation") in ("shortlist", "review")) for r in active]
    out["ai_interview"] = [(r, ((r["report"] or {}).get("interview") or {}).get("score", 0) >= INTERVIEW_PASS)
                           for r in active if ((r["report"] or {}).get("interview") or {}).get("done")]
    out["shortlist"] = [(r, far[r["id"]] >= IDX["shortlisted"]) for r in active]
    out["offer"] = [(r, far[r["id"]] >= IDX["offer"]) for r in active if far[r["id"]] >= IDX["shortlisted"]]
    return out


@router.get("/insights/fairness")
def fairness(job_id: str | None = None, cx=Depends(core.member)):
    rows, evs, far = _ctx(cx, job_id)
    demo = _demos(rows)
    sets = _transition_sets(rows, far)
    dims = []
    for dim in DIMS:
        trs = []
        for key, f, t, driver in TRANSITIONS:
            pairs = sets[key]
            cnt = defaultdict(lambda: [0, 0])
            for r, sel in pairs:
                g = _group_of(demo[r["learner_id"]], dim)
                cnt[g][0] += 1
                cnt[g][1] += 1 if sel else 0
            groups = _impact({g: tuple(v) for g, v in cnt.items()})
            sts = [g["status"] for g in groups]
            worst = min((g["ratio"] for g in groups if g["status"] in ("pass", "review")), default=None)
            trs.append({"key": key, "from": f, "to": t, "driver": driver, "n": len(pairs),
                        "selected": sum(1 for _, s in pairs if s), "groups": groups, "worst_ratio": worst,
                        "status": "review" if "review" in sts else "pass" if "pass" in sts else "insufficient"})
        dims.append({"key": dim, "transitions": trs})

    # reveal analytics: shortlisted people, advance rate (panel or later) blind vs after reveal, by tier and gender
    short = [r for r in rows if far[r["id"]] >= IDX["shortlisted"] and r["stage"] != "withdrawn"]
    rev = core.revealed_ids([r["id"] for r in short])
    with db.conn() as c:
        rat = {}
        if rev:
            for x in c.execute("SELECT app_id, MIN(at) AS at FROM reveals WHERE app_id IN " + _in(list(rev)) + " GROUP BY app_id", tuple(rev)):
                rat[x["app_id"]] = x["at"]

    def adv_after(r):
        at = rat.get(r["id"])
        return any(IDX.get(e["to_stage"], 0) > IDX["shortlisted"] and e["at"] >= at for e in evs.get(r["id"], []))

    def adv_blind(r):
        at = rat.get(r["id"])
        return any(IDX.get(e["to_stage"], 0) > IDX["shortlisted"] and (not at or e["at"] < at) for e in evs.get(r["id"], []))

    def stat(rs, fn):
        m = len(rs)
        if m < GUARD["min_cell"]:
            return {"n": "<5" if m else 0, "advanced": None, "rate": None}
        k = sum(1 for r in rs if fn(r))
        return {"n": m, "advanced": k, "rate": round(k / m, 3)}
    blind_rs = short
    rev_rs = [r for r in short if r["id"] in rev]
    reveal = {"shortlisted": len(short), "revealed": len(rev_rs),
              "before": stat(blind_rs, adv_blind), "after": stat(rev_rs, adv_after), "by": []}
    for dim in ("tier", "gender"):
        gs = defaultdict(lambda: ([], []))
        for r in short:
            g = _group_of(demo[r["learner_id"]], dim)
            gs[g][0].append(r)
            if r["id"] in rev:
                gs[g][1].append(r)
        reveal["by"].append({"dim": dim, "groups": [{"g": g, "before": stat(b, adv_blind), "after": stat(a, adv_after)}
                                                     for g, (b, a) in sorted(gs.items(), key=lambda kv: str(kv[0]))]})

    # human and AI agreement
    ids = [r["id"] for r in rows]
    agg = defaultdict(lambda: {"agree": 0, "disagree": 0, "adjusted": 0})
    if ids:
        with db.conn() as c:
            for v in c.execute("SELECT target, vote FROM score_votes WHERE app_id IN " + _in(ids), tuple(ids)):
                k = _target_bucket(v["target"])
                if v["vote"] in ("agree", "disagree"):
                    agg[k][v["vote"]] += 1
            for o in c.execute("SELECT target FROM score_overrides WHERE active=1 AND app_id IN " + _in(ids), tuple(ids)):
                agg[_target_bucket(o["target"])]["adjusted"] += 1
    agreement = []
    for k, v in sorted(agg.items(), key=lambda kv: -sum(kv[1].values())):
        tot = v["agree"] + v["disagree"] + v["adjusted"]
        agreement.append({"target": k, "label": _target_label(k), **v, "rate": round(v["agree"] / tot, 3) if tot else None})

    # proxy filters in use (job builder warnings acknowledged with a reason)
    proxies = []
    for j in _org_jobs(cx["org_id"]):
        if job_id and j["id"] != job_id:
            continue
        for p in core.job_spec(j["id"]).get("proxies") or []:
            proxies.append({"job_id": j["id"], "job": j["title"], "key": p.get("key"), "value": p.get("value"),
                            "reason": p.get("reason") or "", "ack_by": p.get("ack_by"), "ack_at": p.get("ack_at"),
                            "impact": p.get("impact") or None})
    return {"job_id": job_id, "total": len(rows), "guard": GUARD, "interview_pass": INTERVIEW_PASS, "dimensions": dims,
            "reveal": reveal, "agreement": agreement, "proxies": proxies, "jobs": _org_jobs(cx["org_id"]), "mock": True}


def _target_bucket(t):
    t = t or ""
    if t.startswith("interview:"):
        return "interview"
    if t.startswith("component:"):
        return t[10:]
    return t   # skill:S05 stays per skill


def _target_label(k):
    return core.skill_name(k[6:]) if k.startswith("skill:") else k


# ---------------------------------------------------------------- keyword ATS vs proof
@router.get("/insights/keyword-vs-proof")
def keyword_vs_proof(job_id: str, top: int = Query(default=10, ge=3, le=50), cx=Depends(core.member)):
    job = core.can_job(cx, job_id)
    rows = [r for r in core.app_rows("WHERE job_id=?", (job_id,)) if r["stage"] != "withdrawn" and (r["report"] or {}).get("skills")]
    if not rows:
        return {"job_id": job_id, "job_title": job["title"], "top": top, "n": 0, "keyword": None, "proof": None, "overlap": 0,
                "dropped_by_keywords": [], "kept_by_keywords_only": [], "points": [], "weights": job["weights"], "cut": None}
    top = min(top, len(rows))
    als = core.aliases(cx["org_id"], [r["learner_id"] for r in rows])
    kw = lambda r: ((r["report"].get("keyword") or {}).get("score") or 0)
    pf = lambda r: (r["report"].get("proof_score") or 0)
    by_kw = sorted(rows, key=lambda r: (-kw(r), -pf(r), r["id"]))
    by_pf = sorted(rows, key=lambda r: (-pf(r), -kw(r), r["id"]))
    k_set, p_set = {r["id"] for r in by_kw[:top]}, {r["id"] for r in by_pf[:top]}
    krank = {r["id"]: i + 1 for i, r in enumerate(by_kw)}
    prank = {r["id"]: i + 1 for i, r in enumerate(by_pf)}
    demo = _demos(rows)
    cut = pf(by_pf[top - 1])

    def shares(ids):
        rs = [r for r in rows if r["id"] in ids]
        m = len(rs)
        if m < GUARD["min_cell"]:
            return {"n": m, "tier23_share": None, "basic_phone_share": None, "non_english_share": None}
        d = [demo[r["learner_id"]] for r in rs]
        return {"n": m,
                "tier23_share": round(sum(1 for x in d if x.get("tier") in ("Tier 2", "Tier 3")) / m, 3),
                "basic_phone_share": round(sum(1 for x in d if device_class(x.get("device")) == "basic_phone") / m, 3),
                "non_english_share": round(sum(1 for x in d if (x.get("lang") or "en") != "en") / m, 3)}

    def person(r):
        rep = r["report"]
        lo, hi, half, cov = _band(rep, job["weights"])
        from .. import jobs as jobs_mod
        try:
            a = jobs_mod._ats(job, rep)
            said, proven = a["said_not_proven"], a["proven_not_said"]
        except Exception:
            said, proven = [], []
        return {"id": r["id"], "alias": als[r["learner_id"]], "proof": pf(r), "keyword": kw(r), "lo": lo, "hi": hi, "half": half,
                "evidence_pct": cov, "proof_rank": prank[r["id"]], "keyword_rank": krank[r["id"]], "stage": r["stage"],
                "proven_not_said": proven[:5], "said_not_proven": said[:5], "near_cut": lo <= cut <= hi}

    dropped = sorted([person(r) for r in rows if r["id"] in p_set and r["id"] not in k_set], key=lambda x: x["proof_rank"])
    kept = sorted([person(r) for r in rows if r["id"] in k_set and r["id"] not in p_set], key=lambda x: x["keyword_rank"])
    points, near = [], 0
    for r in rows:
        lo, hi, _h, _c = _band(r["report"], job["weights"])
        near += 1 if lo <= cut <= hi else 0
        points.append({"alias": als[r["learner_id"]], "proof": pf(r), "keyword": kw(r), "lo": lo, "hi": hi,
                       "in_keyword": r["id"] in k_set, "in_proof": r["id"] in p_set})
    return {"job_id": job_id, "job_title": job["title"], "n": len(rows), "top": top, "cut": cut,
            "keyword": shares(k_set), "proof": shares(p_set), "overlap": len(k_set & p_set),
            "dropped_by_keywords": dropped, "kept_by_keywords_only": kept, "points": points,
            "near_cut": near,
            "weights": job["weights"], "guard": GUARD}


# ---------------------------------------------------------------- audit log
KINDS = {"stage": ("app.stage",), "reveal": ("app.reveal",), "override": ("app.override",), "data": ("data.delete", "data.access", "data.request"),
         "team": ("scorecard.assign", "scorecard.submit", "scorecard.close", "comment.add"),
         "job": ("job.create", "job.edit", "job.criteria_change", "job.proxy_ack", "job.close", "job.reopen", "weights.change")}


def _audit_where(cx, job_id, action, kind, actor, app, q, frm, to):
    w, p = ["org_id=?"], [cx["org_id"]]
    if job_id:
        w.append("job_id=?")
        p.append(job_id)
    if action:
        w.append("action=?")
        p.append(action)
    if kind == "override":
        w.append("(action='app.override' OR (action='app.stage' AND detail_json LIKE ?))")
        p.append('%"override": true%')
    elif kind in KINDS:
        w.append("action IN " + _in(KINDS[kind]))
        p += list(KINDS[kind])
    if actor:
        w.append("actor_id=?")
        p.append(actor)
    if app:
        if app.upper().startswith("K-"):
            w.append("UPPER(subject)=?")
            p.append(app.upper())
        else:
            w.append("app_id=?")
            p.append(app)
    if q:
        w.append("(LOWER(subject) LIKE ? OR LOWER(detail_json) LIKE ? OR LOWER(actor_name) LIKE ? OR LOWER(action) LIKE ?)")
        p += ["%" + q.lower() + "%"] * 4
    if frm:
        w.append("at>=?")
        p.append(frm)
    if to:
        w.append("at<=?")
        p.append(to[:10] + "T23:59:59.999Z")
    return " WHERE " + " AND ".join(w), p


def _audit_item(r, titles):
    d = db.loads(r["detail_json"]) or {}
    return {"id": r["id"], "at": r["at"], "actor_id": r["actor_id"], "actor": r["actor_name"], "action": r["action"],
            "job_id": r["job_id"], "job_title": titles.get(r["job_id"]), "app_id": r["app_id"], "subject": r["subject"], "detail": d,
            "override": bool(d.get("override")) or r["action"] == "app.override"}


@router.get("/audit")
def audit_list(job_id: str | None = None, action: str | None = None, kind: str | None = None, actor: str | None = None,
               app: str | None = None, q: str | None = None, frm: str | None = Query(default=None, alias="from"), to: str | None = None,
               page: int = Query(default=1, ge=1), size: int = Query(default=50, ge=1, le=200), cx=Depends(core.member)):
    _member_reader(cx)
    if job_id:
        core.can_job(cx, job_id)
    where, p = _audit_where(cx, job_id, action, kind, actor, app, q, frm, to)
    jobs_ = _org_jobs(cx["org_id"])
    titles = {j["id"]: j["title"] for j in jobs_}
    with db.conn() as c:
        total = c.execute("SELECT COUNT(*) AS n FROM audit_log" + where, tuple(p)).fetchone()["n"]
        rows = c.execute("SELECT * FROM audit_log" + where + " ORDER BY at DESC, id DESC LIMIT ? OFFSET ?",
                         tuple(p) + (size, (page - 1) * size)).fetchall()
        acts = c.execute("SELECT action, COUNT(*) AS n FROM audit_log WHERE org_id=? GROUP BY action ORDER BY n DESC", (cx["org_id"],)).fetchall()
        actors = c.execute("SELECT actor_id, MAX(actor_name) AS name, COUNT(*) AS n FROM audit_log WHERE org_id=? GROUP BY actor_id ORDER BY n DESC",
                           (cx["org_id"],)).fetchall()
    return {"items": [_audit_item(r, titles) for r in rows], "total": total, "page": page, "size": size,
            "facets": {"actions": [{"action": a["action"], "n": a["n"]} for a in acts],
                       "actors": [{"id": a["actor_id"], "name": a["name"], "n": a["n"]} for a in actors],
                       "jobs": [{"id": j["id"], "title": j["title"]} for j in jobs_], "kinds": list(KINDS)}}


@router.get("/audit.csv")
def audit_csv(job_id: str | None = None, action: str | None = None, kind: str | None = None, actor: str | None = None,
              app: str | None = None, q: str | None = None, frm: str | None = Query(default=None, alias="from"), to: str | None = None,
              cx=Depends(core.member)):
    _member_reader(cx)
    if job_id:
        core.can_job(cx, job_id)
    where, p = _audit_where(cx, job_id, action, kind, actor, app, q, frm, to)
    titles = {j["id"]: j["title"] for j in _org_jobs(cx["org_id"])}
    with db.conn() as c:
        rows = c.execute("SELECT * FROM audit_log" + where + " ORDER BY at DESC, id DESC LIMIT 10000", tuple(p)).fetchall()
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(["time", "actor", "action", "job", "candidate", "application", "override", "detail"])
    for r in rows:
        it = _audit_item(r, titles)
        w.writerow([it["at"], it["actor"], it["action"], it["job_title"] or it["job_id"] or "", it["subject"] or "", it["app_id"] or "",
                    "yes" if it["override"] else "", db.dumps(it["detail"])])
    return Response(buf.getvalue(), media_type="text/csv", headers={"Content-Disposition": "attachment; filename=audit_log.csv"})


# ---------------------------------------------------------------- privacy and retention (DPDP)
def _purged_jobs(org_id):
    with db.conn() as c:
        return {r["job_id"] for r in c.execute("SELECT DISTINCT job_id FROM audit_log WHERE org_id=? AND action='data.delete' AND job_id IS NOT NULL",
                                                (org_id,))}


def _subject(org_id, lid):
    return core.alias(org_id, lid)


@router.get("/privacy")
def privacy(cx=Depends(core.member)):
    _member_reader(cx)
    purged = _purged_jobs(cx["org_id"])
    ret = []
    for j in _org_jobs(cx["org_id"]):
        if j["status"] != "closed":
            continue
        sp = core.job_spec(j["id"])
        closed = sp.get("closed_at") or sp.get("updated_at")
        age = core.days_between(closed) if closed else 0
        ret.append({"job_id": j["id"], "title": j["title"], "closed_at": closed, "applicants": j["applicants"],
                    "days_left": max(0, RETENTION_DAYS - age), "overdue": age >= RETENTION_DAYS, "deleted": j["id"] in purged})
    ret.sort(key=lambda r: (r["deleted"], r["days_left"]))
    with db.conn() as c:
        reqs = [dict(r) for r in c.execute("SELECT * FROM data_requests WHERE org_id=? ORDER BY CASE status WHEN 'open' THEN 0 ELSE 1 END, at DESC",
                                           (cx["org_id"],))]
        lids = [r["learner_id"] for r in c.execute("SELECT DISTINCT a.learner_id FROM applications a JOIN job_specs s ON s.job_id=a.job_id "
                                                    "WHERE s.org_id=?", (cx["org_id"],))]
    als = core.aliases(cx["org_id"], [r["learner_id"] for r in reqs]) if reqs else {}
    requests = [{"id": r["id"], "kind": r["kind"], "status": r["status"], "subject": als.get(r["learner_id"]), "at": r["at"],
                 "done_at": r["done_at"], "due_in_days": max(0, REQUEST_SLA_DAYS - core.days_between(r["at"])) if r["status"] == "open" else None}
                for r in reqs]
    cons = {p: sum(1 for l in lids if core.consented(l, p)) for p in ("discover", "share_institution", "contact_whatsapp")}
    return {"note_key": "ri.pv.note", "retention_days": RETENTION_DAYS, "sla_days": REQUEST_SLA_DAYS, "retention": ret,
            "requests": requests, "consent": {"people": len(lids), **cons}, "can_act": core.is_admin(cx)}


class DeleteIn(BaseModel):
    job_id: str


def _purge_apps(app_ids, keep_stage=True):
    """Remove personal data of these applications: resume snapshots, messages, rejection notes, comments, report detail.
    Stage and timestamps stay so aggregate counts (funnel, fairness) keep working; free text notes on events are blanked."""
    if not app_ids:
        return {"apps": 0, "snapshots": 0, "messages": 0}
    q = _in(app_ids)
    t = tuple(app_ids)
    with db.conn() as c:
        snaps = c.execute("SELECT COUNT(*) AS n FROM app_snapshots WHERE app_id IN " + q, t).fetchone()["n"]
        msgs = c.execute("SELECT COUNT(*) AS n FROM messages WHERE app_id IN " + q, t).fetchone()["n"]
        c.execute("DELETE FROM app_snapshots WHERE app_id IN " + q, t)
        c.execute("DELETE FROM messages WHERE app_id IN " + q, t)
        c.execute("DELETE FROM comments WHERE app_id IN " + q, t)
        c.execute("DELETE FROM rejections WHERE app_id IN " + q, t)
        c.execute("UPDATE scorecards SET notes='', ratings_json='[]' WHERE app_id IN " + q, t)
        c.execute("UPDATE app_events SET note='' WHERE app_id IN " + q, t)
        c.execute("UPDATE applications SET note='', report_json=? WHERE id IN " + q, (db.dumps({"purged": True, "at": core.now()}),) + t)
    return {"apps": len(app_ids), "snapshots": snaps, "messages": msgs}


@router.post("/privacy/delete")
def privacy_delete(b: DeleteIn, cx=Depends(core.member)):
    if not core.is_admin(cx):
        raise core.Forbidden("Only an admin can delete data")
    job = core.can_job(cx, b.job_id)
    if job["status"] != "closed":
        raise core.Conflict("Close the job first. Data of open jobs is still in use.")
    with db.conn() as c:
        ids = [r["id"] for r in c.execute("SELECT id FROM applications WHERE job_id=?", (b.job_id,))]
    n = _purge_apps(ids)
    core.audit(cx, "data.delete", job_id=b.job_id, subject=b.job_id, detail={"scope": "closed_job", **n})
    return {"ok": True, "job_id": b.job_id, **n}


class RequestAct(BaseModel):
    action: str            # done | decline
    note: str = Field(default="", max_length=300)


def _learner_bundle(org_id, lid):
    """What this org holds about one learner (for an access request). No other learner's data."""
    with db.conn() as c:
        apps = [dict(r) for r in c.execute("SELECT a.id, a.job_id, a.stage, a.created_at, j.title FROM applications a JOIN jobs j ON j.id=a.job_id "
                                           "JOIN job_specs s ON s.job_id=a.job_id WHERE s.org_id=? AND a.learner_id=?", (org_id, lid))]
        ids = [a["id"] for a in apps]
        msgs = c.execute("SELECT COUNT(*) AS n FROM messages WHERE learner_id=? AND org_id=?", (lid, org_id)).fetchone()["n"]
        snaps = c.execute("SELECT COUNT(*) AS n FROM app_snapshots WHERE app_id IN " + _in(ids), tuple(ids)).fetchone()["n"] if ids else 0
        revs = c.execute("SELECT COUNT(*) AS n FROM reveals WHERE app_id IN " + _in(ids), tuple(ids)).fetchone()["n"] if ids else 0
    return {"applications": [{"job": a["title"], "stage": a["stage"], "applied_at": a["created_at"]} for a in apps],
            "messages": msgs, "resume_copies": snaps, "identity_reveals": revs}


@router.post("/privacy/requests/{rid}")
def privacy_request_act(rid: int, b: RequestAct, cx=Depends(core.member)):
    if not core.is_admin(cx):
        raise core.Forbidden("Only an admin can answer data requests")
    if b.action not in ("done", "decline"):
        raise core.Bad("action is done or decline")
    with db.conn() as c:
        r = c.execute("SELECT * FROM data_requests WHERE id=? AND org_id=?", (rid, cx["org_id"])).fetchone()
    if not r:
        raise core.NotFound("request not found")
    if r["status"] != "open":
        raise core.Conflict("This request is already answered")
    lid, kind = r["learner_id"], r["kind"]
    subj = _subject(cx["org_id"], lid)
    out = {"id": rid, "kind": kind}
    if b.action == "decline":
        if len(b.note.strip()) < 3:
            raise core.Bad("Say why the request is declined")
        title, body = "Your data request was declined", f"{cx['org_name']}: {b.note.strip()}"
    elif kind == "erasure":
        with db.conn() as c:
            apps = [x for x in c.execute("SELECT a.id, a.stage FROM applications a JOIN job_specs s ON s.job_id=a.job_id "
                                         "WHERE s.org_id=? AND a.learner_id=?", (cx["org_id"], lid))]
        if any(x["stage"] in core.ACTIVE for x in apps):
            raise core.Conflict("The candidate has an active application here. It must be withdrawn or closed before erasure.")
        out.update(_purge_apps([x["id"] for x in apps]))
        with db.conn() as c:
            c.execute("DELETE FROM messages WHERE learner_id=? AND org_id=?", (lid, cx["org_id"]))
            c.execute("DELETE FROM pool_members WHERE learner_id=? AND pool_id IN (SELECT id FROM pools WHERE org_id=?)", (lid, cx["org_id"]))
        core.audit(cx, "data.delete", subject=subj, detail={"scope": "erasure_request", "request_id": rid, "apps": out.get("apps", 0)})
        title, body = "Your data was deleted", f"{cx['org_name']} deleted your application data as you asked."
    elif kind == "access":
        out["bundle"] = _learner_bundle(cx["org_id"], lid)
        core.audit(cx, "data.access", subject=subj, detail={"request_id": rid})
        bd = out["bundle"]
        title = "Your data copy is ready"
        body = (f"{cx['org_name']} holds: {len(bd['applications'])} application(s), {bd['messages']} message(s), "
                f"{bd['resume_copies']} resume copy(ies). Open Settings, Privacy to download it.")
    else:
        core.audit(cx, "data.request", subject=subj, detail={"request_id": rid, "kind": kind, "note": b.note[:200]})
        title, body = "Your correction request was done", f"{cx['org_name']}: {b.note.strip() or 'corrected'}"
    with db.conn() as c:
        c.execute("UPDATE data_requests SET status=?, done_at=? WHERE id=?", ("done" if b.action == "done" else "declined", core.now(), rid))
    core.notify_learner(lid, org_id=cx["org_id"], kind="note", title=title, body=body, template_key="privacy." + kind,
                        action={"type": "open_privacy"})
    out["status"] = "done" if b.action == "done" else "declined"
    return out


# learner side: file a request, see own requests, download own data
class MyRequestIn(BaseModel):
    org_id: str
    kind: str


@router.get("/privacy/my")
def my_privacy(u=Depends(auth.require("learner"))):
    lid = u["learner_id"]
    with db.conn() as c:
        reqs = [dict(r) for r in c.execute("SELECT r.id, r.kind, r.status, r.at, r.done_at, o.name AS org FROM data_requests r "
                                           "LEFT JOIN orgs o ON o.id=r.org_id WHERE r.learner_id=? ORDER BY r.at DESC", (lid,))]
        orgs = [dict(r) for r in c.execute("SELECT DISTINCT o.id, o.name FROM applications a JOIN job_specs s ON s.job_id=a.job_id "
                                           "JOIN orgs o ON o.id=s.org_id WHERE a.learner_id=?", (lid,))]
    return {"requests": reqs, "orgs": orgs, "data": {o["id"]: _learner_bundle(o["id"], lid) for o in orgs},
            "consents": {p: core.consented(lid, p) for p in ("discover", "share_institution", "contact_whatsapp")}}


@router.post("/privacy/my")
def my_request(b: MyRequestIn, u=Depends(auth.require("learner"))):
    lid = u["learner_id"]
    if b.kind not in ("access", "correction", "erasure"):
        raise core.Bad("kind is access, correction or erasure")
    if not core.has_application(b.org_id, lid):
        raise core.Forbidden("You have no application with this organisation")
    with db.conn() as c:
        if c.execute("SELECT 1 FROM data_requests WHERE learner_id=? AND org_id=? AND kind=? AND status='open'", (lid, b.org_id, b.kind)).fetchone():
            raise core.Conflict("You already have an open request of this kind")
        c.execute("INSERT INTO data_requests(learner_id,org_id,kind,status,at,done_at) VALUES(?,?,?,?,?,?)",
                  (lid, b.org_id, b.kind, "open", core.now(), None))
    return {"ok": True}


# ---------------------------------------------------------------- seed
def seed_demo(ctx):
    """Mock DPDP data requests so the privacy queue is not empty. Idempotent."""
    ago = ctx.get("ago") or (lambda d=0, **k: core.now())
    with db.conn() as c:
        if c.execute("SELECT 1 FROM data_requests LIMIT 1").fetchone():
            return
        rao = [r["learner_id"] for r in c.execute("SELECT a.learner_id, a.stage FROM applications a JOIN job_specs s ON s.job_id=a.job_id "
                                                   "WHERE s.org_id='org_rao' ORDER BY a.created_at")]
        closed = [r["learner_id"] for r in c.execute("SELECT a.learner_id FROM applications a JOIN job_specs s ON s.job_id=a.job_id "
                                                      "WHERE s.org_id='org_rao' AND s.status='closed' ORDER BY a.id")]
        cell = [r["learner_id"] for r in c.execute("SELECT a.learner_id FROM applications a JOIN job_specs s ON s.job_id=a.job_id "
                                                    "WHERE s.org_id='org_cell' ORDER BY a.created_at")]
        rows = []
        if len(rao) > 3:
            rows += [(rao[3], "org_rao", "access", "open", ago(3), None),
                     (rao[-2], "org_rao", "correction", "done", ago(20), ago(15))]
        if closed:
            rows.append((closed[0], "org_rao", "erasure", "open", ago(12), None))
        if cell:
            rows.append((cell[0], "org_cell", "access", "open", ago(5), None))
        for r in rows:
            c.execute("INSERT INTO data_requests(learner_id,org_id,kind,status,at,done_at) VALUES(?,?,?,?,?,?)", r)
