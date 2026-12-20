"""Leaderboard: learners ranked by PROOF toward a role, never by college, marks, gender or name.

Score out of 100 (explained on the page):
  skills 60     mean over the role's required skills of min(level, needed) / needed
  projects 25   best own project: verified 20 (+5 when defended), needs defense but defended 20, needs defense 10, else 0
  interview 15  best finished AI interview: mean rubric / 4
Others see blind codes only; a learner can opt out (hidden from others, still sees their own place).
Weekly movers: score now minus the score from evidence that existed 7 days ago.
"""
from datetime import datetime, timedelta, timezone

from . import data, db, profile
from .hire.core import aliases as _aliases

LB_NS = "leaderboard"   # leaderboard codes: an opaque alias namespace of their own, never equal to any employer's alias

W_SKILLS, W_PROJECTS, W_INTERVIEW = 60, 25, 15
FORMULA = [
    {"part": "Skills", "max": W_SKILLS, "how": "For each skill the role needs: your proven level up to the level needed, divided by the level needed. Averaged."},
    {"part": "Projects", "max": W_PROJECTS, "how": "Your best project: verified 20, plus 5 when you defended it. Needs defense but defended 20, not defended 10."},
    {"part": "Interview", "max": W_INTERVIEW, "how": "Your best finished AI interview: average rubric score out of 4."},
]
NEVER = "College, marks, gender, age and name are never used. Others see a code, not your name."
BADGES = {
    "first_project": "First verified project",
    "first_interview": "First interview",
    "three_skills": "3 skills proven",
    "streak7": "7 day streak",
    "defended": "Defended a project",
}


def _meta(lid):
    with db.conn() as c:
        r = c.execute("SELECT meta_json FROM learners WHERE id=?", (lid,)).fetchone()
    if not r:
        raise KeyError("learner not found")
    return db.loads(r["meta_json"]) or {}


def set_hidden(lid, hidden: bool):
    m = _meta(lid)
    m["rank_hidden"] = bool(hidden)
    with db.conn() as c:
        c.execute("UPDATE learners SET meta_json=? WHERE id=?", (db.dumps(m), lid))
    return {"hidden": bool(hidden)}


def _proj_points(rows):
    best = 0
    for p in rows:
        rep = db.loads(p["report_json"]) or {}
        d = db.loads(p["defense_json"]) or {}
        defended = p["status"] == "defended" or (d.get("score") or 0) >= 2.5
        band = rep.get("band")
        pts = (20 + 5 * defended) if band == "verified" else (20 if defended else 10) if band == "needs_defense" else 0
        best = max(best, pts)
    return best


def _iv_points(rows):
    best = None
    for r in rows:
        st = db.loads(r["state_json"]) or {}
        sc = [v["score"] for v in (st.get("task_scores") or {}).values()]
        if sc:
            best = max(best or 0, sum(sc) / len(sc))
    return best


def _score(role_id, evs, projs, ivs, cutoff=None):
    """evs/projs/ivs: rows for one learner. cutoff: ISO time, only records created before it count."""
    if cutoff:
        evs = [e for e in evs if (e["created_at"] or "") < cutoff]
        projs = [p for p in projs if (p["created_at"] or "") < cutoff]
        ivs = [i for i in ivs if (i["created_at"] or "") < cutoff]
    by = {}
    for e in evs:
        by.setdefault(e["skill_id"], []).append(e)
    levels = {s: profile._combine(sorted(lst, key=lambda e: -e["id"]))[0] for s, lst in by.items()}
    req = data.roles()[role_id]["required_skills"]
    sk = sum(min(levels.get(r["skill_id"], 0), r["min_level"]) / r["min_level"] for r in req if r["min_level"]) / max(1, len(req))
    pj = _proj_points(projs)
    iv = _iv_points(ivs)
    parts = {"skills": round(W_SKILLS * sk, 1), "projects": pj, "interview": round(W_INTERVIEW * (iv or 0) / 4, 1)}
    met = sum(1 for r in req if levels.get(r["skill_id"], 0) >= r["min_level"])
    return round(sum(parts.values())), parts, levels, met, len(req)


def _streak(days):
    today = datetime.now(timezone.utc).date()
    d = today if today.isoformat() in days else today - timedelta(days=1)
    n = 0
    while d.isoformat() in days:
        n += 1
        d -= timedelta(days=1)
    return n


def leaderboard(viewer, role=None, field=None, limit=50):
    with db.conn() as c:
        me = c.execute("SELECT * FROM learners WHERE id=?", (viewer,)).fetchone()
        if not me:
            raise KeyError("learner not found")
        me = dict(me)
        if field:
            f = next((x for x in data.fields() if x["id"] == field), None)
            if not f:
                raise ValueError("unknown field")
            roles = set(f["role_ids"])
            scope = {"kind": "field", "id": field, "title": f["name"]}
        else:
            role = role or me["target_role"]
            if role not in data.roles():
                raise ValueError("unknown role")
            roles = {role}
            scope = {"kind": "role", "id": role, "title": data.roles()[role]["title"]}
        ph = ",".join("?" * len(roles))
        ls = [dict(r) for r in c.execute(f"SELECT id, target_role, meta_json FROM learners WHERE target_role IN ({ph})", tuple(roles))]
        if not any(l["id"] == viewer for l in ls):
            ls.append({"id": viewer, "target_role": me["target_role"] if me["target_role"] in roles else next(iter(roles)),
                       "meta_json": me["meta_json"], "_outside": True})
        ids = [l["id"] for l in ls]
        ph = ",".join("?" * len(ids))
        evs = [dict(r) for r in c.execute(f"SELECT id, learner_id, skill_id, source, level, created_at FROM evidence WHERE learner_id IN ({ph})", tuple(ids))]
        prj = [dict(r) for r in c.execute(f"SELECT learner_id, report_json, defense_json, status, created_at FROM projects "
                                          f"WHERE owner<>'proof' AND learner_id IN ({ph})", tuple(ids))]
        ivs = [dict(r) for r in c.execute(f"SELECT learner_id, state_json, created_at FROM interviews WHERE status='done' AND learner_id IN ({ph})", tuple(ids))]
        prog = [dict(r) for r in c.execute(f"SELECT learner_id, created_at FROM progress WHERE learner_id IN ({ph})", tuple(ids))]
    group = lambda rows: {i: [r for r in rows if r["learner_id"] == i] for i in ids}
    E, P, I, G = group(evs), group(prj), group(ivs), group(prog)
    week_ago = (datetime.now(timezone.utc) - timedelta(days=7)).strftime("%Y-%m-%dT%H:%M:%S.000Z")
    rows = []
    for l in ls:
        lid = l["id"]
        score, parts, levels, met, req = _score(l["target_role"], E[lid], P[lid], I[lid])
        before = _score(l["target_role"], E[lid], P[lid], I[lid], cutoff=week_ago)[0]
        real = [e for e in E[lid] if e["source"] != "seed"]
        days = {(x["created_at"] or "")[:10] for x in real + G[lid]}
        earned = []
        if any((db.loads(p["report_json"]) or {}).get("band") == "verified" or p["status"] == "defended" for p in P[lid]):
            earned.append("first_project")
        if I[lid]:
            earned.append("first_interview")
        if sum(1 for v in levels.values() if v >= 2) >= 3:
            earned.append("three_skills")
        if _streak(days) >= 7:
            earned.append("streak7")
        if any(p["status"] == "defended" for p in P[lid]):
            earned.append("defended")
        hidden = bool((db.loads(l["meta_json"]) or {}).get("rank_hidden"))
        rows.append({"lid": lid, "score": score, "parts": parts, "gain": score - before, "met": met, "required": req,
                     "role": data.roles()[l["target_role"]]["title"], "badges": earned, "hidden": hidden})
    codes = _aliases(LB_NS, [r["lid"] for r in rows])
    code_of = codes.get
    rows.sort(key=lambda r: (-r["score"], -r["gain"], code_of(r["lid"])))
    visible = [r for r in rows if not r["hidden"] or r["lid"] == viewer]
    for i, r in enumerate(visible):   # standard competition rank: ties share a place
        r["rank"] = 1 + sum(1 for x in visible if x["score"] > r["score"])

    def pub(r):
        you = r["lid"] == viewer
        return {"code": "You" if you else code_of(r["lid"]), "you": you, "rank": r["rank"], "score": r["score"], "parts": r["parts"],
                "gain": r["gain"], "met": r["met"], "required": r["required"], "role": r["role"],
                "badges": [{"id": b, "name": BADGES[b]} for b in r["badges"]]}
    mine = next(r for r in visible if r["lid"] == viewer)
    n = len(visible)
    below = sum(1 for r in visible if r["score"] < mine["score"])
    movers = sorted((r for r in visible if r["gain"] > 0), key=lambda r: (-r["gain"], -r["score"]))[:5]
    nxt = next((r for r in reversed(visible) if r["score"] > mine["score"]), None)
    return {"scope": scope, "total": n, "rows": [pub(r) for r in visible[:limit]],
            "you": {**pub(mine), "percentile": round(100 * below / max(1, n - 1)) if n > 1 else 100,
                    "hidden": mine["hidden"], "outside_scope": any(l.get("_outside") for l in ls),
                    "to_next": (nxt["score"] - mine["score"]) if nxt else 0,
                    "all_badges": [{"id": k, "name": v, "earned": k in mine["badges"]} for k, v in BADGES.items()]},
            "movers": [pub(r) for r in movers], "formula": FORMULA, "never": NEVER,
            "fields": [{"id": f["id"], "name": f["name"]} for f in data.fields()]}
