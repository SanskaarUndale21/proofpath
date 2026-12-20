"""Package C: the learner's mirror of the hiring pipeline (/api/hire/my/*).

Every recruiter action shows here with one next action. Built only from whitelisted fields (core.learner_view plus
this module): never rank, other applicants, internal comments, scorecards, trust signals, reviewer names or the
audit log (5.10). A learner can only read and act on their own applications.
"""
from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from .. import auth, claims, db, jobs
from . import comms, core, outcome, schedule

router = APIRouter(prefix="/api/hire/my")
learner = auth.require("learner")

PURPOSES = ("discover", "share_institution", "contact_whatsapp")
REPLY_LIMIT = 10   # learner messages per application per day


def _own(u, app_id):
    row = core.app_row(app_id)
    if row["learner_id"] != u["learner_id"]:
        raise core.Forbidden("This is not your application")
    return row


def _events(row):
    with db.conn() as c:
        return [dict(r) for r in c.execute("SELECT to_stage, reason_code, actor_kind, at FROM app_events WHERE app_id=? AND cycle=? "
                                           "ORDER BY at, id", (row["id"], row["cycle"]))]


def steps(row, spec, evs):
    """Status tracker: the path through the pipeline with dates. done / now / next; Not now and Withdrawn end it."""
    keys = ["applied", "review"] + (["interview"] if spec["proof"].get("ai_interview", True) else []) + ["shortlisted", "panel", "offer", "hired"]
    at = {}
    for e in evs:
        at[e["to_stage"]] = e["at"]
    at.setdefault("applied", row.get("created_at"))
    st = row["stage"]
    out = []
    if st in ("not_now", "withdrawn"):
        reached = [k for k in keys if k in at and k not in ("not_now", "withdrawn")]
        for k in reached:
            out.append({"key": k, "state": "done", "at": at.get(k)})
        out.append({"key": st, "state": "end", "at": at.get(st)})
        return out
    cur = keys.index(st) if st in keys else 0
    for i, k in enumerate(keys):
        out.append({"key": k, "state": "done" if i < cur else "now" if i == cur else "next", "at": at.get(k) if i <= cur else None})
    return out


def _requests(app_id):
    with db.conn() as c:
        rows = [dict(r) for r in c.execute("SELECT id, skill_id, kind, status, at, done_at FROM proof_requests WHERE app_id=? ORDER BY at DESC", (app_id,))]
    return [{**r, "skill": core.skill_name(r["skill_id"]) if r["skill_id"] else None} for r in rows]


def _iv(row):
    """AI interview for THIS application: invited, done (an interview taken for this application), score.
    An older practice interview counts in the proof score but does not answer this job's invite."""
    with db.conn() as c:
        r = c.execute("SELECT a.interview_id, i.status FROM app_interviews a LEFT JOIN interviews i ON i.id=a.interview_id WHERE a.app_id=? "
                      "ORDER BY (i.status='done') DESC, a.created_at DESC", (row["id"],)).fetchone()
    iv = (row.get("report") or {}).get("interview") or {}
    done = bool(r and r["status"] == "done")
    return {"invited": row["stage"] in ("interview", "shortlisted", "panel", "offer", "hired") or bool(r), "done": done,
            "score": iv.get("score") if done and iv.get("done") else None, "report_id": r["interview_id"] if done else None,
            "practice_done": bool(iv.get("done")) and not done}


def _tech(row):
    from . import techround   # late import: techround imports core
    p = techround.pending_for_app(row["id"])
    return {"round_id": p["id"], "status": p["status"]} if p else None


def next_action(row, spec, iv, sch, off, reqs, reapply, tech=None):
    """One thing to do now, or None. Order: answer an offer, pick a time, take the AI interview, a requested proof,
    read the feedback, re-apply, prove a missing skill."""
    st, aid = row["stage"], row["id"]
    if spec["status"] != "open" and st in core.ACTIVE:
        return None
    if st == "offer" and off and off["status"] == "sent" and not off["expired"]:
        return {"type": "answer_offer", "ref": off["id"], "href": f"/l/applications?id={aid}#offer"}
    if st in ("shortlisted", "panel") and sch and sch["status"] == "offered":
        return {"type": "pick_slot", "ref": sch["id"], "href": f"/l/applications?id={aid}#schedule"}
    if tech and st in core.ACTIVE:
        return {"type": "start_technical", "ref": tech["round_id"], "href": f"/l/technical?round={tech['round_id']}"}
    if st == "interview" and not iv["done"]:
        return {"type": "start_interview", "ref": aid, "href": f"/l/interview?app={aid}"}
    p = next((r for r in reqs if r["status"] in (None, "", "open", "sent", "pending")), None)
    if p and st in core.ACTIVE and p.get("skill_id"):
        return {"type": "prove", "ref": p["skill_id"], "skill": p["skill"], "href": f"/l/challenge?skill={p['skill_id']}"}
    if st == "not_now":
        return {"type": "open_path", "ref": aid, "href": f"/l/applications?id={aid}#feedback"}
    if st in ("withdrawn", "not_now") and reapply and reapply["ok"]:
        return {"type": "reapply", "ref": aid, "href": f"/l/applications?id={aid}"}
    if st == "applied":
        rows = ((row.get("report") or {}).get("skills") or {}).get("rows") or []
        gap = next((x for x in sorted(rows, key=lambda x: (not x.get("must"), x.get("name") or "")) if x.get("status") != "met"), None)
        if gap:
            return {"type": "prove", "ref": gap["skill_id"], "skill": gap.get("name"), "href": f"/l/challenge?skill={gap['skill_id']}"}
    return None


def _reapply(row, spec):
    if row["stage"] not in ("withdrawn", "not_now"):
        return None
    if spec["status"] != "open":
        return {"ok": False, "why": "closed"}
    ok, why = core.reapply_ok(row)
    return {"ok": ok, "why": None if ok else "wait", "days": core.REAPPLY_DAYS}


def _unread(app_ids, lid):
    if not app_ids:
        return {}
    ph = ",".join("?" * len(app_ids))
    with db.conn() as c:
        return {r["app_id"]: r["n"] for r in c.execute(
            f"SELECT app_id, COUNT(*) AS n FROM messages WHERE learner_id=? AND app_id IN ({ph}) AND channel='in_app' "
            "AND sender_kind<>'learner' AND read_at IS NULL GROUP BY app_id", (lid, *app_ids))}


def _org_name(row):
    return core.org(row["org_id"])["name"] if row["org_id"] else core._job_brief(row["job_id"])["org"]


def summary(row, unread=0):
    spec = core.job_spec(row["job_id"])
    iv = _iv(row)
    s = schedule.current(row["id"])
    sch = schedule.view(s, "learner") if s else None
    off = outcome.offer_view(outcome.offer_row(row["id"]))
    reqs = _requests(row["id"])
    rp = _reapply(row, spec)
    tech = _tech(row)
    job = core._job_brief(row["job_id"])
    return {"id": row["id"], "job": {"id": job["id"], "title": job["title"], "org": _org_name(row), "location": job["location"],
                                     "kind": spec["kind"], "status": spec["status"]},
            "stage": row["stage"], "cycle": row["cycle"], "applied_at": row.get("created_at"), "updated_at": row.get("updated_at"),
            "proof_score": (row.get("report") or {}).get("proof_score"), "revealed": core.is_revealed(row["id"]),
            "offer": {"status": off["status"], "expired": off["expired"]} if off else None,
            "schedule": {"status": sch["status"], "booked": sch["booked"]} if sch else None,
            "interview": {"done": iv["done"]}, "unread": unread, "technical": tech,
            "next_action": next_action(row, spec, iv, sch, off, reqs, rp, tech)}


def detail(row):
    spec = core.job_spec(row["job_id"])
    lv = core.learner_view(row)
    evs = _events(row)
    iv = _iv(row)
    s = schedule.current(row["id"])
    sch = schedule.view(s, "learner") if s else None
    off = outcome.offer_view(outcome.offer_row(row["id"]))
    reqs = _requests(row["id"])
    rp = _reapply(row, spec)
    job = jobs.get_job(row["job_id"])
    with db.conn() as c:
        rv = c.execute("SELECT at FROM reveals WHERE app_id=? ORDER BY at", (row["id"],)).fetchone()
    fb = outcome.feedback_for(row) if row["stage"] == "not_now" else None
    if fb:   # the learner reads plain reasons, never who decided
        fb = {k: fb[k] for k in ("reason_code", "strengths", "gaps", "path", "reapply_when", "note", "at") if k in fb}
    return {"app": {"id": row["id"], "stage": row["stage"], "label": lv["label"], "cycle": row["cycle"], "applied_at": row.get("created_at"),
                    "updated_at": row.get("updated_at"),
                    "job": {"id": job["id"], "title": job["title"], "org": _org_name(row), "location": job["location"], "kind": spec["kind"],
                            "pay": spec["pay"], "deadline": spec["deadline"], "status": spec["status"],
                            "skills": [{"skill_id": x["skill_id"], "name": x["name"], "min_level": x["min_level"]} for x in job["skills"]]}},
            "steps": steps(row, spec, evs), "next_action": next_action(row, spec, iv, sch, off, reqs, rp, _tech(row)), "technical": _tech(row),
            "report": lv["report"], "interview": {**iv, "ai_on": bool(spec["proof"].get("ai_interview", True))},
            "schedule": sch, "offer": off, "feedback": fb, "requests": reqs, "reapply": rp,
            "messages": comms.thread(row["id"], "learner")["items"],
            "revealed": bool(rv), "revealed_at": rv["at"] if rv else None,
            "can_withdraw": row["stage"] in core.ACTIVE, "reply_ok": True}


def my_rows(lid):
    with db.conn() as c:
        ids = [r["id"] for r in c.execute("SELECT id FROM applications WHERE learner_id=? ORDER BY updated_at DESC", (lid,))]
    return [core.app_row(i) for i in ids]


def invites_of(lid):
    with db.conn() as c:
        rows = [dict(r) for r in c.execute("SELECT * FROM invites WHERE learner_id=? AND status='sent' ORDER BY at DESC", (lid,))]
    out = []
    for r in rows:
        try:
            job = core._job_brief(r["job_id"])
            spec = core.job_spec(r["job_id"])
        except core.HireError:
            continue
        if spec["status"] != "open":
            continue
        out.append({"id": r["id"], "job": {"id": job["id"], "title": job["title"], "location": job["location"]},
                    "org": core.org(r["org_id"])["name"], "note": r["note"], "at": r["at"]})
    return out


def next_actions(lid):
    """Cards for the top of the learner's Jobs feed: applications that need the learner now (feed.invites uses it)."""
    rows = my_rows(lid)
    un = _unread([r["id"] for r in rows], lid)
    out = []
    for r in rows:
        s = summary(r, un.get(r["id"], 0))
        if s["next_action"] and s["next_action"]["type"] != "prove":
            out.append(s)
    return out


# ---------------------------------------------------------------- routes
@router.get("/applications")
def applications(u=Depends(learner)):
    rows = my_rows(u["learner_id"])
    un = _unread([r["id"] for r in rows], u["learner_id"])
    items = [summary(r, un.get(r["id"], 0)) for r in rows]
    return {"items": items, "total": len(items), "invites": invites_of(u["learner_id"]),
            "needs_you": sum(1 for x in items if x["next_action"] and x["next_action"]["type"] != "prove")}


@router.get("/applications/{aid}")
def application(aid: str, u=Depends(learner)):
    row = _own(u, aid)
    if jobs._stale((row.get("report") or {}).get("at")) and row["stage"] in core.ACTIVE:
        jobs.get_application(aid, refresh=True)   # proof changes over time: the learner sees their latest
        row = core.app_row(aid)
    return detail(row)


class NoteIn(BaseModel):
    note: str = Field(default="", max_length=300)


@router.post("/applications/{aid}/withdraw")
def withdraw(aid: str, b: NoteIn, u=Depends(learner)):
    row = _own(u, aid)
    if row["stage"] not in core.ACTIVE:
        raise core.Conflict("This application is not active")
    core.transition({"learner_id": u["learner_id"]}, aid, "withdrawn", reason_code="withdrew", note=b.note)
    with db.conn() as c:   # open times and a pending offer go with it
        c.execute("UPDATE offers SET status='declined', decline_reason='withdrew', answered_at=? WHERE app_id=? AND status IN ('sent','accepted')",
                  (core.now(), aid))
        for s in c.execute("SELECT id FROM schedules WHERE app_id=? AND status IN ('offered','booked','reschedule')", (aid,)).fetchall():
            c.execute("UPDATE schedules SET status='cancelled' WHERE id=?", (s["id"],))
            c.execute("UPDATE slots SET status='released' WHERE schedule_id=? AND status IN ('open','booked')", (s["id"],))
    return detail(core.app_row(aid))


@router.post("/applications/{aid}/reapply")
def reapply(aid: str, b: NoteIn, u=Depends(learner)):
    row = _own(u, aid)
    if row["stage"] not in ("withdrawn", "not_now"):
        raise core.Conflict("You can re-apply after a decision or a withdrawal")
    try:
        jobs.apply(row["job_id"], u["learner_id"], note=b.note)
    except ValueError as e:
        raise core.Conflict(str(e))
    row = core.app_row(aid)
    job = core._job_brief(row["job_id"])
    if job.get("recruiter_id"):   # re-surface alert for the team
        core.notify_user(job["recruiter_id"], "applicant", f"{core.alias(row['org_id'], row['learner_id'])} re-applied (cycle {row['cycle']}): "
                         f"{job['title']}", f"/r/applicant?id={aid}")
    return detail(row)


class BookIn(BaseModel):
    slot_id: int


@router.post("/schedules/{sid}/book")
def book(sid: str, b: BookIn, u=Depends(learner)):
    s = schedule.book(u["learner_id"], sid, b.slot_id)
    return schedule.view(s, "learner")


@router.post("/schedules/{sid}/reschedule")
def reschedule(sid: str, b: NoteIn, u=Depends(learner)):
    return schedule.view(schedule.reschedule(u["learner_id"], sid, b.note), "learner")


class AnswerIn(BaseModel):
    accept: bool
    reason: str = Field(default="", max_length=300)


@router.post("/offers/{oid}/answer")
def answer(oid: str, b: AnswerIn, u=Depends(learner)):
    return outcome.offer_view(outcome.answer(u["learner_id"], oid, b.accept, b.reason))


@router.get("/inbox")
def inbox(u=Depends(learner)):
    lid = u["learner_id"]
    with db.conn() as c:
        rows = [dict(r) for r in c.execute("SELECT m.*, j.title AS job_title FROM messages m LEFT JOIN jobs j ON j.id=m.job_id "
                                           "WHERE m.learner_id=? AND m.channel='in_app' ORDER BY m.at DESC, m.id DESC LIMIT 200", (lid,))]
    orgs = {}
    items = []
    for r in rows:
        if r["org_id"] and r["org_id"] not in orgs:
            try:
                orgs[r["org_id"]] = core.org(r["org_id"])["name"]
            except core.HireError:
                orgs[r["org_id"]] = ""
        act = db.loads(r["action_json"]) or {}
        items.append({"id": r["id"], "app_id": r["app_id"], "job_title": r["job_title"], "org": orgs.get(r["org_id"], ""),
                      "from": r["sender_kind"], "kind": r["kind"], "title": r["title"], "body": r["body"], "lang": r["lang"],
                      "action": {"type": act.get("type"), "ref": act.get("ref")} if act.get("type") else None,
                      "at": r["at"], "read": bool(r["read_at"]) or r["sender_kind"] == "learner"})
    return {"items": items, "unread": sum(1 for x in items if not x["read"])}


@router.post("/messages/{mid}/read")
def read_one(mid: int, u=Depends(learner)):
    with db.conn() as c:
        r = c.execute("SELECT learner_id FROM messages WHERE id=?", (mid,)).fetchone()
        if not r:
            raise core.NotFound("message not found")
        if r["learner_id"] != u["learner_id"]:
            raise core.Forbidden("This is not your message")
        c.execute("UPDATE messages SET read_at=COALESCE(read_at, ?), status=CASE WHEN status='sent' THEN 'read' ELSE status END "
                  "WHERE id=? AND sender_kind<>'learner'", (core.now(), mid))
    return {"ok": True}


class ReadIn(BaseModel):
    app_id: str | None = None


@router.post("/messages/read")
def read_all(b: ReadIn, u=Depends(learner)):
    if b.app_id:
        _own(u, b.app_id)
    with db.conn() as c:
        c.execute("UPDATE messages SET read_at=?, status=CASE WHEN status='sent' THEN 'read' ELSE status END WHERE learner_id=? "
                  "AND sender_kind<>'learner' AND read_at IS NULL" + (" AND app_id=?" if b.app_id else ""),
                  (core.now(), u["learner_id"], b.app_id) if b.app_id else (core.now(), u["learner_id"]))
    return {"ok": True}


class ReplyIn(BaseModel):
    body: str = Field(min_length=1, max_length=1000)


@router.post("/applications/{aid}/reply")
def reply(aid: str, b: ReplyIn, u=Depends(learner)):
    row = _own(u, aid)
    text = b.body.strip()
    if len(text) < 2:
        raise core.Bad("Write a message")
    with db.conn() as c:
        n = sum(1 for r in c.execute("SELECT at FROM messages WHERE app_id=? AND sender_kind='learner'", (aid,))
                if core.days_between(r["at"]) < 1)
    if n >= REPLY_LIMIT:
        raise core.TooMany(f"You can send {REPLY_LIMIT} messages a day for one application")
    ts = core.now()
    with db.conn() as c:
        c.execute("INSERT INTO messages(org_id,job_id,app_id,learner_id,sender_kind,sender_id,channel,template_key,kind,title,body,lang,"
                  "action_json,status,at,read_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                  (row["org_id"], row["job_id"], aid, u["learner_id"], "learner", u["learner_id"], "in_app", None, "reply",
                   "Reply from the candidate", text, comms.learner_lang(u["learner_id"]), None, "sent", ts, None))
        senders = [r["sender_id"] for r in c.execute("SELECT DISTINCT sender_id FROM messages WHERE app_id=? AND sender_kind='recruiter'", (aid,))]
    job = core._job_brief(row["job_id"])
    who = core.alias(row["org_id"], row["learner_id"])
    for uid in dict.fromkeys(senders + [job.get("recruiter_id")]):
        if uid:
            core.notify_user(uid, "message", f"{who} replied: {job['title']}", f"/r/applicant?id={aid}", at=ts)
    return {"items": comms.thread(aid, "learner")["items"]}


@router.get("/consents")
def consents(u=Depends(learner)):
    lid = u["learner_id"]
    inst = core.institution_of(lid)
    with db.conn() as c:
        last = {}
        for r in c.execute("SELECT purpose, granted, at FROM consents WHERE learner_id=? ORDER BY id", (lid,)):
            last[r["purpose"]] = {"granted": bool(r["granted"]), "at": r["at"]}
    items = [{"purpose": p, "granted": (last.get(p) or {}).get("granted", False), "at": (last.get(p) or {}).get("at")}
             for p in PURPOSES if p != "share_institution" or inst]
    return {"items": items, "institution": core.org(inst)["name"] if inst else None}


class ConsentIn(BaseModel):
    purpose: str
    granted: bool


@router.post("/consents")
def set_consent(b: ConsentIn, u=Depends(learner)):
    if b.purpose not in PURPOSES:
        raise core.Bad("Unknown purpose")
    if b.purpose == "share_institution" and not core.institution_of(u["learner_id"]):
        raise core.Bad("You are not linked to a placement cell")
    core.set_consent(u["learner_id"], b.purpose, b.granted)
    if b.purpose == "discover" and not b.granted:   # 5.14: out of talent pools at once
        with db.conn() as c:
            c.execute("DELETE FROM pool_members WHERE learner_id=?", (u["learner_id"],))
    return consents(u)


@router.get("/invites")
def invites(u=Depends(learner)):
    return {"items": invites_of(u["learner_id"])}


class InviteIn(BaseModel):
    accept: bool


@router.post("/invites/{iid}/answer")
def answer_invite(iid: str, b: InviteIn, u=Depends(learner)):
    with db.conn() as c:
        r = c.execute("SELECT * FROM invites WHERE id=?", (iid,)).fetchone()
    if not r:
        raise core.NotFound("invite not found")
    if r["learner_id"] != u["learner_id"]:
        raise core.Forbidden("This is not your invite")
    if r["status"] != "sent":
        raise core.Conflict("You already answered this invite")
    ts = core.now()
    out = {"id": iid, "status": "accepted" if b.accept else "declined", "application": None}
    if b.accept:
        if not claims.latest_resume(u["learner_id"]):
            raise core.Bad("Add your resume first, then accept the invite")
        try:
            a = jobs.apply(r["job_id"], u["learner_id"], note="Invited", source="invite")
        except ValueError as e:
            raise core.Conflict(str(e))
        out["application"] = a["id"]
    with db.conn() as c:
        c.execute("UPDATE invites SET status=?, answered_at=? WHERE id=?", (out["status"], ts, iid))
    if r["by_user"]:
        core.notify_user(r["by_user"], "invite", f"{core.alias(r['org_id'], u['learner_id'])} {out['status']} your invite",
                         f"/r/applicant?id={out['application']}" if out["application"] else "/r/talent", at=ts)
    core.audit(None, "invite.answer", job_id=r["job_id"], app_id=out["application"], org_id=r["org_id"],
               subject=core.alias(r["org_id"], u["learner_id"]), detail={"accept": b.accept}, at=ts)
    return out
