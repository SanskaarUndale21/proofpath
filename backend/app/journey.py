"""The learner journey: one call for Home, one for the Skill sheet, progress + streaks.
Ties profile, gap, roadmap, feedback and credential into a single next-best-step.
Rules are explicit and ordered (see docs/PRODUCT_PLAN.md), so "why this step" is always explainable."""
from datetime import datetime, timedelta, timezone

from . import credential, data, db, feedback, gap, items, labs, profile

READY_CREDENTIAL = 60  # ready % at which we suggest signing a credential
READY_INTERVIEW = 40
LESSON_MIN = 15


def _learner(lid):
    with db.conn() as c:
        r = c.execute("SELECT * FROM learners WHERE id=?", (lid,)).fetchone()
    if not r:
        raise KeyError("learner not found")
    return dict(r)


def _day(ts):
    return (ts or "")[:10]


def _progress(lid):
    with db.conn() as c:
        return [dict(r) for r in c.execute("SELECT * FROM progress WHERE learner_id=? ORDER BY created_at", (lid,))]


def _evidence(lid):
    with db.conn() as c:
        return [dict(r) for r in c.execute(
            "SELECT skill_id, source, level, created_at FROM evidence WHERE learner_id=? ORDER BY created_at", (lid,))]


def _signals(lid):
    with db.conn() as c:
        rows = [dict(r) for r in c.execute("SELECT * FROM feedback WHERE learner_id=? ORDER BY created_at DESC", (lid,))]
    return [{"org": r["org"], "decision": r["decision"], "reasons": db.loads(r["reasons_json"]) or [],
             "note": r["note"], "at": r["created_at"]} for r in rows]


def priority_skills(lid):
    """Skills recruiters asked for: {skill_id: org}, newest ask wins."""
    out = {}
    for s in _signals(lid):  # newest first, so the latest ask leads the plan
        for r in s["reasons"]:
            out.setdefault(r["skill_id"], s["org"])
    return out


def plan(lid, L=None, levels=None):
    """Roadmap with recruiter asks pinned first and finished lessons ticked."""
    L = L or _learner(lid)
    levels = profile.levels(lid) if levels is None else levels
    g = gap.compute(levels, L["target_role"])
    done = {p["ref"] for p in _progress(lid) if p["kind"] == "lesson"}
    return g, gap.roadmap(g, L["lang"], L["weekly_hours"] or 6, L["connectivity"] or "patchy",
                          priority=priority_skills(lid), done=done)


def streak(lid):
    days = {_day(p["created_at"]) for p in _progress(lid)}
    days |= {_day(e["created_at"]) for e in _evidence(lid) if e["source"] != "seed"}
    today = datetime.now(timezone.utc).date()
    n, d = 0, today
    if d.isoformat() not in days:
        d -= timedelta(days=1)  # streak survives until the end of today
    while d.isoformat() in days:
        n += 1
        d -= timedelta(days=1)
    week = [(today - timedelta(days=i)).isoformat() for i in range(6, -1, -1)]
    since = week[0]
    minutes = sum(p["minutes"] or 0 for p in _progress(lid) if _day(p["created_at"]) >= since)
    return {"days": n, "week_minutes": minutes, "active_days": [w in days for w in week]}


def _lesson_for(sid, rm):
    for w in rm["weeks"]:
        for it in w["items"]:
            if it["skill_id"] == sid and not it.get("done") and not it["resource_id"].startswith("check:"):
                return {"ref": it["resource_id"], "title": it["title"], "minutes": min(it["minutes"], 60),
                        "week": w["week"], "language": it["language"]}
    return {"ref": "practice", "title": f"Practice: {data.skills()[sid]['name']}", "minutes": LESSON_MIN, "week": None}


def next_step(lid, L, prof, g, rm, prog, ev, cred):
    """Ordered rules, first match wins. Returns {kind, skill_id, reason, ...}."""
    sk = data.skills()
    levels = {s["skill_id"]: s["level"] for s in prof["skills"]}
    need = {r["skill_id"]: r["need"] for r in g["rows"]}
    real = [e for e in ev if e["source"] != "seed"]
    if not real:
        return {"kind": "challenge", "minutes": 10, "reason": "first_proof"}

    last_lesson = {}
    for p in prog:
        if p["kind"] in ("lesson", "lab") and p["skill_id"]:
            last_lesson[p["skill_id"]] = p["created_at"]
    last_proof = {}
    for e in real:
        last_proof[e["skill_id"]] = e["created_at"]

    for s in _signals(lid):  # recruiter asked for something below its bar
        for r in s["reasons"]:
            sid = r["skill_id"]
            if levels.get(sid, 0) < max(need.get(sid, 1), 1) + (0 if sid in need else 1) and last_lesson.get(sid, "") < s["at"]:
                return {"kind": "lesson", "skill_id": sid, "org": s["org"], "reason": "recruiter_ask", **_lesson_for(sid, rm)}

    pending = [sid for sid, at in last_lesson.items() if last_proof.get(sid, "") < at]  # learned, not re-proved
    w = rm["weeks"][0] if rm["weeks"] else None
    if w and w["items"] and all(i.get("done") for i in w["items"]):  # week finished: one checkpoint for its skills
        skills = sorted({i["skill_id"] for i in w["items"]} & set(pending))
        if skills:
            return {"kind": "checkpoint", "skill_id": skills[0], "skills": skills, "week": w["week"],
                    "minutes": 3 * len(skills), "reason": "week_done"}
    if pending:
        return {"kind": "reprove", "skill_id": pending[-1], "minutes": 3, "reason": "after_lesson"}

    newest = max((e["created_at"] for e in real), default="")
    if g["ready_pct"] >= READY_CREDENTIAL and (not cred or cred["issued_at"] < newest):
        return {"kind": "credential", "minutes": 1, "reason": "ready" if not cred else "stale"}

    if not any(e["source"] == "interview" for e in real) and g["ready_pct"] >= READY_INTERVIEW:
        return {"kind": "interview", "minutes": 8, "reason": "no_interview"}

    path = gap.graph(levels, L["target_role"])["path"]
    gaps = [r["skill_id"] for r in g["rows"] if r["status"] != "met"]
    order = [s for s in path if s in gaps] + [s for s in gaps if s not in path]
    if order:
        sid = order[0]
        return {"kind": "lesson", "skill_id": sid, "reason": "top_gap", **_lesson_for(sid, rm)}

    if cred and g["ready_pct"] >= 100:
        return {"kind": "share", "minutes": 1, "reason": "job_ready"}

    oldest = min(last_proof, key=last_proof.get) if last_proof else next(iter(need), "S01")
    return {"kind": "reprove", "skill_id": oldest, "minutes": 3, "reason": "keep_fresh",
            "skill": sk.get(oldest, {}).get("name")}


def _cred(lid, levels, ev):
    cid = credential.latest_id(lid)
    if not cid:
        return None
    c = credential.get(cid)
    lv = {s["skill_id"]: s["level"] for s in c["credentialSubject"]["skills"]}
    improved = [s for s, v in levels.items() if v > lv.get(s, 0)]
    return {"id": cid, "issued_at": c["validFrom"], "skills": len(lv), "improved": improved,
            "stale": bool(improved)}


def home(lid):
    L = _learner(lid)
    prof = profile.build(lid)
    levels = {s["skill_id"]: s["level"] for s in prof["skills"]}
    g, rm = plan(lid, L, levels)
    prog, ev = _progress(lid), _evidence(lid)
    cred = _cred(lid, levels, ev)
    nxt = next_step(lid, L, prof, g, rm, prog, ev, cred)
    if nxt.get("skill_id"):
        nxt["skill"] = data.skills()[nxt["skill_id"]]["name"]
    req = [r for r in g["rows"] if not r["prereq_of"]]
    pri = priority_skills(lid)
    rows = {}
    for r in g["rows"]:  # a skill can appear as a prerequisite and as required: keep the required row
        if r["skill_id"] not in rows or not r["prereq_of"]:
            rows[r["skill_id"]] = r
    skills = sorted(({"skill_id": r["skill_id"], "skill": r["skill"], "level": r["have"], "need": r["need"],
                      "status": r["status"], "priority": r["skill_id"] in pri} for r in rows.values()),
                    key=lambda x: (x["status"] == "met", not x["priority"], x["skill"]))
    sk = data.skills()
    recent = [{"skill_id": e["skill_id"], "skill": sk[e["skill_id"]]["name"], "source": e["source"],
               "level": e["level"], "at": e["created_at"]} for e in reversed(ev) if e["source"] != "seed"][:4]
    w = rm["weeks"][0] if rm["weeks"] else None
    st = streak(lid)
    st["goal_minutes"] = (L["weekly_hours"] or 6) * 60
    return {"learner": {"id": lid, "name": L["display_name"], "lang": L["lang"], "role_id": L["target_role"],
                        "role": data.roles()[L["target_role"]]["title"]},
            "next": nxt, "ready_pct": g["ready_pct"], "met": sum(r["status"] == "met" for r in req), "total": len(req),
            "streak": st, "skills": skills, "recent": recent, "signals": _signals(lid)[:3], "credential": cred,
            "week": {"week": w["week"], "done": sum(i.get("done", False) for i in w["items"]), "total": len(w["items"])} if w else None}


def reprove_kind(sid):
    if any(it["skill_id"] == sid for it in items.all_items().values()):
        return {"kind": "items"}
    task = next((t for t, v in items.TASKS.items() if sid in v["skills"]), None)
    return {"kind": "task", "task_id": task} if task else {"kind": "none"}


def skill(lid, sid):
    if sid not in data.skills():
        raise KeyError("unknown skill")
    L = _learner(lid)
    prof = profile.build(lid)
    levels = {s["skill_id"]: s["level"] for s in prof["skills"]}
    g, rm = plan(lid, L, levels)
    row = next((r for r in g["rows"] if r["skill_id"] == sid), None)
    s = next((x for x in prof["skills"] if x["skill_id"] == sid), None)
    sk = data.skills()[sid]
    done = {p["ref"] for p in _progress(lid) if p["kind"] == "lesson"}
    pref = gap.LANG_NAME.get(L["lang"], "English")
    res = sorted((r for r in data.resources() if r["skill_id"] == sid),
                 key=lambda x: (x["language"] != pref, x["language"] != "English", x["data_use"] != "low", x["minutes"]))
    lessons = [{"ref": r["resource_id"], "title": r["title"], "minutes": r["minutes"], "language": r["language"],
                "data_use": r["data_use"], "type": r["type"], "up_to": r["teaches_up_to_level"], "done": r["resource_id"] in done}
               for r in res[:5]]
    week = next((w["week"] for w in rm["weeks"] for it in w["items"] if it["skill_id"] == sid), None)
    tips = [feedback.TIP[s["level"] if s else 0]]
    crit = next((w.get("criteria") for w in (s or {}).get("why", []) if w.get("criteria")), None) if s else None
    if crit:
        tips += [m for k, m in feedback.CRIT_TIP.items() if crit.get(k) is False]
    return {"skill_id": sid, "skill": sk["name"], "category": sk["category"],
            "level": s["level"] if s else 0, "confidence": s["confidence"] if s else None,
            "need": row["need"] if row else None, "status": row["status"] if row else ("met" if s else "unassessed"),
            "why": (s or {}).get("why", [])[:3], "tips": tips,
            "prereqs": [{"skill_id": p, "skill": data.skills()[p]["name"], "level": levels.get(p, 0)} for p in sk["prereqs"]],
            "lessons": lessons, "lab": labs.LAB_FOR.get(sid), "week": week, "reprove": reprove_kind(sid),
            "asked_by": priority_skills(lid).get(sid)}


def record(lid, kind, ref, skill_id, minutes):
    if kind not in ("lesson", "lab", "reprove", "challenge", "interview", "read", "video", "sandbox"):
        raise ValueError("bad kind")
    _learner(lid)
    with db.conn() as c:
        c.execute("INSERT INTO progress(learner_id,kind,ref,skill_id,minutes,created_at) VALUES(?,?,?,?,?,?)",
                  (lid, kind, (ref or "")[:40], skill_id, max(0, min(int(minutes or 0), 240)), db.now()))
    h = home(lid)
    return {"ok": True, "streak": h["streak"], "next": h["next"]}


def snapshot(lid):
    L = _learner(lid)
    lv = profile.levels(lid)
    return {"levels": lv, "ready": gap.compute(lv, L["target_role"])["ready_pct"]}


def delta(lid, before):
    """What changed after a challenge, re-prove or interview, plus the next step."""
    after = snapshot(lid)
    sk = data.skills()
    changed = [{"skill_id": s, "skill": sk[s]["name"], "from": before["levels"].get(s, 0), "to": v}
               for s, v in after["levels"].items() if v != before["levels"].get(s, 0)]
    changed.sort(key=lambda x: x["from"] - x["to"])
    h = home(lid)
    return {"changed": changed, "ready_pct": {"from": before["ready"], "to": after["ready"]}, "next": h["next"]}
