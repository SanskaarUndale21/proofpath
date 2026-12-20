"""Printable interview report (learner or the recruiter who owns the linked application).

Learner version adds the coach report (strengths, patterns, next actions). Recruiter version is blind (code, no name)
and adds the application's proof score and trust breakdown when the interview belongs to one of their applications.
"""
from . import data, db, interview, jobs
from .coach import CRIT

CRIT_NAME = {"example": "Real example", "reasoning": "Explains why", "tradeoff_or_check": "Checks and trade-offs", "specific": "Specific detail"}


def _access(iid, user):
    with db.conn() as c:
        r = c.execute("SELECT learner_id, role_id, created_at FROM interviews WHERE id=?", (iid,)).fetchone()
        if not r:
            raise KeyError("interview not found")
        apps = [x["app_id"] for x in c.execute("SELECT app_id FROM app_interviews WHERE interview_id=?", (iid,))]
    r = dict(r)
    if user["role"] == "learner":
        if user.get("learner_id") != r["learner_id"]:
            raise PermissionError("not your interview")
        return r, None
    for aid in apps:
        try:
            jobs.check_access(aid, user)
            return r, aid
        except (PermissionError, KeyError):
            continue
    raise PermissionError("this interview is not part of your job's applications")


def interview_report(iid, user, lang=None):
    row, aid = _access(iid, user)
    t = interview.transcript(iid)
    turns = t.get("turns") or []
    answers, rates = [], {}
    for i, x in enumerate(turns, 1):
        crit = x.get("criteria") or {}
        for k in CRIT:
            if k in crit:
                rates.setdefault(k, [0, 0])
                rates[k][0] += bool(crit[k])
                rates[k][1] += 1
        miss = [k for k in CRIT if crit.get(k) is False]
        answers.append({"n": i, "cat": x.get("cat"), "kind": x.get("kind"), "question": x.get("question"), "answer": x.get("answer"),
                        "score": x.get("score"), "mode": x.get("mode"),
                        "rubric": [{"name": CRIT_NAME[k], "ok": bool(crit[k])} for k in CRIT if k in crit],
                        "reason": x.get("reason", ""), "tip": CRIT[miss[0]][2] if miss else ("Keep this structure." if (x.get("score") or 0) >= 3 else ""),
                        "move": x.get("move"), "why": x.get("why")})
    cats = t.get("categories") or []
    scores = [c["score"] for c in cats] or [x["score"] for x in answers if x["score"] is not None]
    overall = round(sum(scores) / len(scores) / 4 * 100) if scores else None
    integ = interview.proctor_grade(t.get("integrity") or {}) if t.get("integrity") else None
    role = data.roles().get(row["role_id"], {}).get("title", row["role_id"])
    out = {"interview_id": iid, "viewer": user["role"], "date": row["created_at"], "status": t.get("status"), "lang": t.get("lang"),
           "role": role, "job": t.get("job"), "agent": t.get("agent"), "overall": overall, "categories": cats,
           "criteria": [{"key": k, "name": CRIT_NAME[k], "met": v[0], "of": v[1]} for k, v in rates.items()],
           "answers": answers,
           "integrity": {"risk": integ["risk"], "points": integ["points"],
                         "signals": {k: v for k, v in integ.items() if k not in ("risk", "points") and v}} if integ else None,
           "integrity_note": "Integrity signals are for a person to review. They never fail anyone automatically.",
           "scoring_note": "Rubric 0 to 4 per answer: understanding, reasoning, a real example, checks and trade-offs. Accent, grammar and speed are never scored."}
    if user["role"] == "learner":
        from . import coach
        f = coach.feedback(row["learner_id"], lang=lang)
        out.update({"who": f.get("learner_id"), "headline": f["headline"], "strengths": f["strengths"], "patterns": f["patterns"],
                    "actions": f["actions"], "ready_pct": f["ready_pct"], "target": f["role"]["title"]})
    else:
        from .hire import core
        out["who"] = core.alias(core.context(user)["org_id"], row["learner_id"])
        if aid:
            a = jobs.get_application(aid)
            rep = a["report"] or {}
            out["application"] = {"id": aid, "job": a["job"], "stage": a["stage"], "proof_score": rep.get("proof_score"),
                                  "recommendation": rep.get("recommendation"), "why": rep.get("why", []), "trust": rep.get("trust")}
    return out
