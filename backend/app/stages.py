"""The one journey: Learn > Prove > Interview > Apply > Hired. One call returns each stage's status, % and the single
next action with a deep link, so Home and Path show the same thing.

Gating rules (explicit, in order):
  Learn      % of the learning plan's items done. Done when every item is done or every required skill is proven.
  Prove      % of the target role's required skills proven at the needed level, from VERIFIED evidence only
             (compete.flagged evidence does not count until reviewed). Done at 100%.
  Interview  unlocks after the track checkpoint: at least CHECKPOINT_PCT of required skills proven. A recruiter invite
             (interview stage, technical round or invite to apply) skips the gate. AI interview 50%, technical round 50%.
  Apply      always open. A matched job is "ready to apply" when every skill it asks for is proven at its level.
             50% while an application is in progress (applied, review, interview), done (100%) once one passes
             screening (shortlisted or later).
  Hired      offer 50%, hired 100%.
Current stage: the first stage not done and not locked. Next action: an invite first (it skips the gate), else the
current stage's action. When a newly proven skill makes a matched job ready, the learner gets one "You are ready" note.
"""
from . import compete, data, db

STAGES = ["learn", "prove", "interview", "apply", "hired"]
CHECKPOINT_PCT = 40
MATCH_MIN = 50          # a job is "matched" when it is for your role or track, or you meet at least half its skills
NOTIFY_MAX = 3


def _learner(lid):
    with db.conn() as c:
        r = c.execute("SELECT * FROM learners WHERE id=?", (lid,)).fetchone()
    if not r:
        raise KeyError("learner not found")
    return dict(r)


def _verified(lid):
    E, _, _ = compete._load({lid})
    return compete.verified_levels(E.get(lid, []))


def _jobs(lid, L, levels):
    """Open jobs matched to the learner, ready ones first."""
    from . import jobs
    fld = data.field_of_role(L["target_role"])
    roles = set(fld["role_ids"]) if fld else {L["target_role"]}
    out, seen = [], set()
    for j in jobs.list_jobs():
        if (j["title"], j["org"]) in seen:   # the same job posted twice shows once
            continue
        seen.add((j["title"], j["org"]))
        sk = j["skills"]
        if not sk:
            continue
        met = [s for s in sk if levels.get(s["skill_id"], 0) >= s["min_level"]]
        pct = round(100 * len(met) / len(sk))
        if j["role_id"] not in roles and pct < MATCH_MIN:
            continue
        miss = [{"skill_id": s["skill_id"], "skill": s["name"], "need": s["min_level"], "have": levels.get(s["skill_id"], 0)}
                for s in sk if levels.get(s["skill_id"], 0) < s["min_level"]]
        out.append({"id": j["id"], "title": j["title"], "org": j["org"], "location": j["location"], "kind": j.get("kind"),
                    "match": pct, "ready": not miss, "missing": miss[:3], "missing_n": len(miss)})
    out.sort(key=lambda x: (not x["ready"], -x["match"], x["title"]))
    return out


def _apps(lid):
    with db.conn() as c:
        apps = [dict(r) for r in c.execute("SELECT a.id, a.job_id, a.stage, j.title FROM applications a LEFT JOIN jobs j ON j.id=a.job_id "
                                           "WHERE a.learner_id=? ORDER BY a.updated_at DESC", (lid,))]
        offers = {r["app_id"]: r["status"] for r in c.execute(
            "SELECT o.app_id, o.status FROM offers o JOIN applications a ON a.id=o.app_id WHERE a.learner_id=?", (lid,))}
        ivs = c.execute("SELECT COUNT(*) AS n FROM interviews WHERE learner_id=? AND status='done'", (lid,)).fetchone()["n"]
        tech = [dict(r) for r in c.execute("SELECT id, app_id, status FROM tech_rounds WHERE learner_id=? ORDER BY created_at DESC", (lid,))]
        inv = [dict(r) for r in c.execute("SELECT i.id, i.job_id, j.title FROM invites i LEFT JOIN jobs j ON j.id=i.job_id "
                                          "WHERE i.learner_id=? AND i.status='sent' ORDER BY i.at DESC", (lid,))]
    return apps, offers, ivs, tech, inv


def check_ready(lid, matched=None):
    """Notify once per job: "You are ready for X" when the last missing skill is proven. Returns the jobs notified."""
    L = _learner(lid)
    matched = matched if matched is not None else _jobs(lid, L, _verified(lid))
    m = db.loads(L["meta_json"]) or {}
    told = set(m.get("ready_told") or [])
    with db.conn() as c:
        applied = {r["job_id"] for r in c.execute("SELECT job_id FROM applications WHERE learner_id=?", (lid,))}
    new = [j for j in matched if j["ready"] and j["id"] not in told and j["id"] not in applied][:NOTIFY_MAX]
    if not new:
        return []
    from . import notify
    for j in new:
        try:
            notify.notify("ready_for_job", lid, {"job_title": j["title"], "org": j["org"], "job_id": j["id"], "kind": "ready",
                                                 "link": f"/l/jobs?job={j['id']}"})
        except Exception:
            pass
    m["ready_told"] = sorted(told | {j["id"] for j in new})[-200:]
    with db.conn() as c:
        c.execute("UPDATE learners SET meta_json=? WHERE id=?", (db.dumps(m), lid))
    return [j["id"] for j in new]


def journey(lid, notify_ready=True):
    from . import journey as J
    L = _learner(lid)
    role = data.roles()[L["target_role"]]
    levels = _verified(lid)
    req = role["required_skills"]
    proven = [r for r in req if levels.get(r["skill_id"], 0) >= r["min_level"]]
    prove_pct = round(100 * len(proven) / max(1, len(req)))
    g, rm = J.plan(lid, L)
    items = [i for w in rm["weeks"] for i in w["items"]]
    done_items = sum(1 for i in items if i.get("done"))
    learn_pct = 100 if not items else round(100 * done_items / len(items))
    apps, offers, ivs, tech, inv = _apps(lid)
    tech_done = any(t["status"] == "done" for t in tech)
    iv_invite = next((a for a in apps if a["stage"] == "interview"), None)
    tech_invite = next((t for t in tech if t["status"] in ("invited", "active", "followup")), None)
    invited = bool(iv_invite or tech_invite or inv)
    checkpoint = prove_pct >= CHECKPOINT_PCT
    matched = _jobs(lid, L, levels)
    ready = [j for j in matched if j["ready"]]
    active = [a for a in apps if a["stage"] not in ("withdrawn", "not_now")]
    advanced = [a for a in active if a["stage"] in ("shortlisted", "panel", "offer", "hired")]
    offer = next((a for a in apps if a["stage"] == "offer" or offers.get(a["id"]) in ("sent", "accepted")), None)
    hired = next((a for a in apps if a["stage"] == "hired"), None)
    iv_pct = 50 * (ivs > 0) + 50 * tech_done

    st = {
        "learn": {"pct": learn_pct, "done": learn_pct >= 100 or prove_pct >= 100, "locked": False,
                  "detail": {"done": done_items, "total": len(items)}},
        "prove": {"pct": prove_pct, "done": prove_pct >= 100, "locked": False, "detail": {"done": len(proven), "total": len(req)}},
        "interview": {"pct": iv_pct, "done": iv_pct >= 100, "locked": not (checkpoint or invited or ivs > 0),
                      "detail": {"ai": ivs > 0, "technical": tech_done, "invited": invited, "checkpoint": CHECKPOINT_PCT}},
        "apply": {"pct": 100 if advanced else 50 if active else 0, "done": bool(advanced), "locked": False,
                  "detail": {"ready": len(ready), "matched": len(matched), "applied": len(active)}},
        "hired": {"pct": 100 if hired else 50 if offer else 0, "done": bool(hired), "locked": not (offer or hired), "detail": {}},
    }
    cur = next((k for k in STAGES if not st[k]["done"] and not st[k]["locked"]), None)
    stages = [{"id": k, "pct": st[k]["pct"], "detail": st[k]["detail"],
               "status": "done" if st[k]["done"] else "locked" if st[k]["locked"] else "current" if k == cur else "open"} for k in STAGES]

    sk = data.skills()
    nxt = None
    if offer and not hired:
        nxt = {"stage": "hired", "kind": "offer", "href": f"/l/applications?id={offer['id']}", "job": offer["title"]}
    elif iv_invite:
        nxt = {"stage": "interview", "kind": "interview_invite", "href": f"/l/interview?app={iv_invite['id']}", "job": iv_invite["title"]}
    elif tech_invite:
        nxt = {"stage": "interview", "kind": "technical_invite", "href": f"/l/technical?round={tech_invite['id']}"}
    elif inv:
        nxt = {"stage": "apply", "kind": "apply_invite", "href": f"/l/jobs?job={inv[0]['job_id']}", "job": inv[0]["title"]}
    elif cur == "learn" and not checkpoint:
        it = next((i for i in items if not i.get("done")), None)
        if it and it["resource_id"].startswith("check:"):
            nxt = {"stage": "prove", "kind": "check", "href": f"/l/challenge?skill={it['skill_id']}", "skill": sk[it["skill_id"]]["name"]}
        elif it:
            nxt = {"stage": "learn", "kind": "lesson", "href": f"/l/lesson?ref={it['resource_id']}&skill={it['skill_id']}",
                   "skill": sk[it["skill_id"]]["name"], "minutes": it.get("minutes")}
    if not nxt and cur in ("learn", "prove"):
        gap = next((r for r in req if levels.get(r["skill_id"], 0) < r["min_level"]), None)
        if gap:
            tested = gap["skill_id"] in levels
            nxt = {"stage": "prove", "kind": "sandbox" if tested else "check", "skill": sk[gap["skill_id"]]["name"],
                   "href": f"/l/challenge?skill={gap['skill_id']}" + ("&sim=1" if tested else "")}
    if not nxt and cur == "interview":
        nxt = ({"stage": "interview", "kind": "ai_interview", "href": "/l/interview"} if ivs == 0 else
               {"stage": "interview", "kind": "technical", "href": "/l/technical"})
    if not nxt and cur in ("apply", "interview", "prove", "learn"):
        if ready:
            nxt = {"stage": "apply", "kind": "apply_ready", "href": f"/l/jobs?job={ready[0]['id']}", "job": ready[0]["title"]}
        elif cur == "apply":
            nxt = {"stage": "apply", "kind": "jobs", "href": "/l/jobs"}
    if not nxt and active and not offer:
        nxt = {"stage": "apply", "kind": "track_apps", "href": "/l/applications"}
    if not nxt:
        nxt = {"stage": cur or "hired", "kind": "rank", "href": "/l/rank"}

    told = check_ready(lid, matched) if notify_ready else []
    return {"stages": stages, "current": cur, "next": nxt, "role": role["title"], "checkpoint": CHECKPOINT_PCT,
            "ready_jobs": ready[:5], "matched_jobs": matched[:6], "notified": told}
