"""The learner journey: one call for Home, one for the Skill sheet, progress + streaks.
Ties profile, gap, roadmap, feedback and credential into a single next-best-step.
Rules are explicit and ordered (see docs/PRODUCT_PLAN.md), so "why this step" is always explainable."""
import re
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
    required = {r["skill_id"] for r in g["rows"] if not r["prereq_of"]}
    # a skill that is both a prerequisite and required is planned once, at the required level
    g["rows"] = [r for r in g["rows"] if not r["prereq_of"] or r["skill_id"] not in required]
    prog = _progress(lid)
    done = {p["ref"] for p in prog if p["kind"] == "lesson"}
    done |= {f"notes:{p['skill_id']}" for p in prog if p["kind"] == "read" and p.get("skill_id")}  # read the notes page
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
                        "week": w["week"], "language": it["language"], "url": it.get("url", ""),
                        "provider": it.get("provider", ""), "res_kind": it.get("kind", "")}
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
            "plan": {"weeks": len(rm["weeks"]), "hours": L["weekly_hours"] or 6,
                     "gaps": _learn_order(g, rm)[:3], "untested": sum(r["status"] == "unassessed" for r in req)},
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
                "data_use": r["data_use"], "type": r["type"], "up_to": r["teaches_up_to_level"], "done": r["resource_id"] in done,
                "url": r.get("url", ""), "provider": r.get("provider", ""), "kind": r.get("kind", ""), "why": r.get("why", "")}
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
    if changed:   # a newly proven skill can make a matched job ready: tell the learner once ("You are ready for X")
        try:
            from . import stages
            stages.check_ready(lid)
        except Exception:
            pass
    return {"changed": changed, "ready_pct": {"from": before["ready"], "to": after["ready"]}, "next": h["next"]}


# ---------- Path tab: "your road to the job" in one call ----------
_RE_ITEMS = re.compile(r"(\d+) of (\d+) (?:adaptive )?items correct")
_RE_RUBRIC = re.compile(r"^(Interview task|Task) [A-Z]?\d+: rubric (\d)/4[^.]*\.\s*")


def plain_why(text):
    """Evidence detail -> one plain line a learner understands (no theta, no task codes)."""
    t = (text or "").strip()
    if not t:
        return ""
    m = _RE_ITEMS.search(t)
    if m:
        extra = t.split(")", 1)[1].strip() if ")" in t else ""
        line = f"{m.group(1)} of {m.group(2)} questions right"
        if "field practice" in t or "simulated" in t:
            line += " in earlier practice"
        return line + (f". {extra}" if extra and "simulated" not in extra else "")
    m = _RE_RUBRIC.match(t)
    if m:
        who = "Interview answer" if m.group(1).startswith("Interview") else "Work task"
        rest = t[m.end():].strip()
        rest = rest.replace("Shows: ", "")
        return f"{who} scored {m.group(2)} of 4" + (f": {rest[0].lower() + rest[1:]}" if rest else "")
    if t.startswith("level ") and "simulated" in t:
        return "Earlier practice checks put you at " + t.split(" from")[0]
    return t.replace(", simulated history", "")


CAN_DO = {1: "follow a guided example with help",
          2: "finish a normal task alone, with a few slips",
          3: "handle new variations, explain your choices and fix your own mistakes",
          4: "design, teach others and handle hard cases"}


def _status(have, need, tested):
    if not tested:
        return "untested"
    if have >= need:
        return "ready"
    return "almost" if have == need - 1 and have > 0 else "gap"


def _learn_order(g, rm):
    """Skill names still to learn, in the order the plan teaches them (prerequisites first)."""
    sk = data.skills()
    seen = []
    for w in rm["weeks"]:
        for it in w["items"]:
            if it["skill_id"] not in seen:
                seen.append(it["skill_id"])
    rest = [r["skill_id"] for r in g["rows"] if r["status"] != "met" and r["skill_id"] not in seen]
    return [sk[s]["name"] for s in seen + list(dict.fromkeys(rest))]


def road(lid):
    """Everything the Path tab needs: where I am vs the job, the one next thing, and the weekly plan."""
    L = _learner(lid)
    prof = profile.build(lid)
    levels = {s["skill_id"]: s["level"] for s in prof["skills"]}
    why = {s["skill_id"]: s["why"] for s in prof["skills"]}
    g, rm = plan(lid, L, levels)
    sk = data.skills()
    role = data.roles()[L["target_role"]]
    fld = data.field_of_role(L["target_role"])
    pri = priority_skills(lid)

    rows = {}
    for r in g["rows"]:  # keep the required row when a skill is both prerequisite and required
        if r["skill_id"] not in rows or not r["prereq_of"]:
            rows[r["skill_id"]] = r
    order = {}
    week_of, last_week = {}, {}
    for w in rm["weeks"]:
        for it in w["items"]:
            order.setdefault(it["skill_id"], len(order))
            week_of.setdefault(it["skill_id"], w["week"])
            last_week[it["skill_id"]] = w["week"]
    skills = []
    for sid, r in rows.items():
        ev = [x for x in why.get(sid, [])]
        real = [x for x in ev if x["source"] != "seed"]
        line = plain_why((real or ev)[0]["detail"]) if ev else ""
        st = _status(r["have"], r["need"], sid in levels)
        skills.append({"skill_id": sid, "skill": r["skill"], "have": r["have"], "need": r["need"], "status": st,
                       "why": line, "sources": len(ev), "required": not r["prereq_of"],
                       "prereq_of": [sk[p]["name"] for p in r["prereq_of"]],
                       "week": week_of.get(sid), "asked_by": pri.get(sid)})
    skills.sort(key=lambda x: (x["status"] == "ready", order.get(x["skill_id"], 99), x["skill"]))
    req = [x for x in skills if x["required"]]
    ready = sum(x["status"] == "ready" for x in req)

    # weeks: mark past / current, add checkpoints where a skill's last lesson sits
    cur = next((w["week"] for w in rm["weeks"] if not all(i.get("done") for i in w["items"])), None)
    weeks = []
    for w in rm["weeks"]:
        ends = [s for s in dict.fromkeys(i["skill_id"] for i in w["items"]) if last_week.get(s) == w["week"]]
        top = {}
        for i in w["items"]:
            top[i["skill_id"]] = max(top.get(i["skill_id"], 0), i.get("level") or 1)
        weeks.append({"week": w["week"], "minutes": w["minutes"],
                      "after": [{"skill_id": s, "skill": sk[s]["name"], "level": lv, "can": CAN_DO.get(lv, "")} for s, lv in top.items()],
                      "state": "done" if cur is None or w["week"] < cur else ("now" if w["week"] == cur else "later"),
                      "skills": [{"skill_id": s, "skill": sk[s]["name"]} for s in dict.fromkeys(i["skill_id"] for i in w["items"])],
                      "items": w["items"],
                      "checkpoints": [{"skill_id": s, "skill": sk[s]["name"]} for s in ends]})

    nxt = None
    item = next((i for w in rm["weeks"] for i in w["items"] if not i.get("done")), None)
    if item:
        sid = item["skill_id"]
        row = rows.get(sid) or {"have": levels.get(sid, 0), "need": 1, "prereq_of": []}
        deps = [x["skill"] for x in skills if x["status"] != "ready" and sid in [p for p in sk[x["skill_id"]]["prereqs"]]]
        if pri.get(sid):
            reason = f"{pri[sid]} asked for this skill when they reviewed your proof."
        elif deps:
            reason = f"Learn this first: {', '.join(deps[:2])} builds on it."
        elif sid not in levels:
            reason = f"Not tested yet and the job needs level {row['need']}. Learn it, or take the 3 minute check if you already know it."
        else:
            reason = f"You are at level {row['have']}, the job needs {row['need']}. It is the first gap in your learning order."
        others = [{k: r.get(k) for k in ("resource_id", "title", "url", "provider", "kind", "minutes", "language", "data_use", "why")}
                  for r in data.resources() if r["skill_id"] == sid and r["resource_id"] != item["resource_id"] and r.get("url")][:2]
        nxt = {"skill_id": sid, "skill": sk[sid]["name"], "have": row["have"], "need": row["need"],
               "tested": sid in levels, "reason": reason, "week": week_of.get(sid), "resource": item, "more": others,
               "after": CAN_DO.get(item.get("level") or 1, "")}

    hrs = L["weekly_hours"] or 6
    return {"learner": {"id": lid, "name": L["display_name"], "role_id": L["target_role"], "role": role["title"],
                        "field": fld["id"] if fld else None, "field_name": fld["name"] if fld else None,
                        "weekly_hours": hrs, "lang": L["lang"]},
            "summary": {"ready": ready, "total": len(req), "to_go": len(req) - ready,
                        "untested": sum(x["status"] == "untested" for x in req),
                        "weeks": len(rm["weeks"]), "hours": hrs,
                        "minutes": sum(w["minutes"] for w in rm["weeks"]),
                        "done_items": sum(i.get("done", False) for w in rm["weeks"] for i in w["items"]),
                        "items": sum(len(w["items"]) for w in rm["weeks"])},
            "skills": skills, "next": nxt, "weeks": weeks, "current_week": cur}
