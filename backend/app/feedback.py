"""Feedback closes the loop (handbook: "rejected candidates never learn why").
1. learner_feedback: per skill, what went well + next step, built from evidence and rubric gaps.
2. recruiter decisions: structured reasons (skills) + note, visible to the learner.
"""
from . import data, db, gap, profile

TIP = {
    0: "Not shown yet. Try the challenge or interview question for this skill.",
    1: "You can follow a guided example. Next: do one small task fully on your own.",
    2: "You can do normal tasks alone. Next: explain WHY your answer works, with an example.",
    3: "Strong. Next: handle a harder variation and teach it to someone.",
    4: "Advanced. Keep a project that shows it and help others.",
}
CRIT_TIP = {
    "example": "Add a real example from something you built or saw.",
    "reasoning": "Say why: use 'because' and explain your steps in order.",
    "tradeoff_or_check": "Mention what could go wrong (cost, risk) and how you checked your work.",
}


def learner_feedback(lid):
    prof = profile.build(lid)
    with db.conn() as c:
        L = dict(c.execute("SELECT * FROM learners WHERE id=?", (lid,)).fetchone())
        recs = [dict(r) for r in c.execute("SELECT * FROM feedback WHERE learner_id=? ORDER BY id DESC", (lid,))]
    g = gap.compute(profile.levels(lid), L["target_role"])
    need = {r["skill_id"]: r for r in g["rows"]}
    out = []
    for s in prof["skills"]:
        tips = [TIP[s["level"]]]
        # criteria tips from latest task/interview evidence
        with db.conn() as c:
            ev = c.execute("SELECT detail_json FROM evidence WHERE learner_id=? AND skill_id=? AND source IN ('task','interview') "
                           "ORDER BY id DESC LIMIT 1", (lid, s["skill_id"])).fetchone()
        if ev:
            d = db.loads(ev["detail_json"])
            for k, msg in CRIT_TIP.items():
                if d.get("criteria", {}).get(k) is False:
                    tips.append(msg)
        r = need.get(s["skill_id"])
        out.append({"skill_id": s["skill_id"], "skill": s["skill"], "level": s["level"],
                    "need": r["need"] if r else None, "status": r["status"] if r else "extra",
                    "went_well": s["why"][0]["quotes"][:1] if s["why"] and s["why"][0]["quotes"] else [],
                    "tips": tips})
    missing = [r for r in g["rows"] if r["status"] != "met"]
    headline = (f"You meet {sum(r['status'] == 'met' for r in g['rows'] if not r['prereq_of'])} of "
                f"{sum(1 for r in g['rows'] if not r['prereq_of'])} skills for {data.roles()[L['target_role']]['title']}. "
                + (f"Focus next on {', '.join(r['skill'] for r in missing[:2])}." if missing else "You are job ready for this role."))
    return {"headline": headline, "ready_pct": g["ready_pct"], "skills": out,
            "from_recruiters": [{"org": r["org"], "decision": r["decision"], "reasons": db.loads(r["reasons_json"]) or [],
                                 "note": r["note"], "at": r["created_at"]} for r in recs],
            "coach": "/l/feedback"}


def give(learner_id, user, decision, reasons, note):
    if decision not in ("shortlisted", "not_now", "interview", "hired"):
        raise ValueError("bad decision")
    reasons = [{"skill_id": r, "skill": data.skills()[r]["name"]} for r in reasons if r in data.skills()]
    with db.conn() as c:
        c.execute("INSERT INTO feedback(learner_id,from_user,org,decision,reasons_json,note,created_at) VALUES(?,?,?,?,?,?,?)",
                  (learner_id, user["id"], user.get("org") or "Recruiter", decision, db.dumps(reasons), note[:500], db.now()))
    return {"ok": True}


def from_application(learner_id, cx, skill_ids, note="", at=None):
    """A rejection with feedback from the hiring pipeline (hire/outcome.py). Stored in the same table as the old
    recruiter decisions, so journey.priority_skills pins these skills at the top of the learner's own path."""
    reasons = [{"skill_id": s, "skill": data.skills()[s]["name"]} for s in dict.fromkeys(skill_ids) if s in data.skills()]
    if not reasons:
        return {"ok": False}
    with db.conn() as c:
        c.execute("INSERT INTO feedback(learner_id,from_user,org,decision,reasons_json,note,created_at) VALUES(?,?,?,?,?,?,?)",
                  (learner_id, cx["user_id"], cx.get("org_name") or cx.get("org") or "Recruiter", "not_now", db.dumps(reasons),
                   (note or "")[:500], at or db.now()))
    return {"ok": True}


def coach_summary(lid, lang=None):
    """Compact AI coach summary (headline + top action) for Home. Full report: coach.feedback / GET /api/learners/{lid}/coach."""
    from . import coach
    return coach.feedback(lid, lang=lang)["summary"]
