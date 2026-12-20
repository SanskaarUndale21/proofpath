"""Package D: team, scorecards, comments with mentions, notifications.

Rules (plan 3.8, 5.17)
- Scorecards are independent: a person sees other people's scorecards only after submitting their own. The roundup
  (skill x interviewer, "mixed" and "missing" marks) appears only when every assigned scorecard is in, or after a job
  admin closes scorecards (logged). Before that the response carries counts and the names still pending, never content.
- Submitting locks the scorecard. Every rating needs an evidence note of at least 15 characters.
- Comments are internal to the org, never part of any learner response. @handle mentions resolve to members of the
  caller's org only; a handle from another org is ignored. A mention creates a notification for that person.
- Notifications belong to one user; only that user can list or mark them.
Text stored in notifications is fixed English built by the patterns below; the frontend translates it with t.p.
"""
import re

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from .. import db
from . import core

router = APIRouter(prefix="/api/hire")

RECS = ["strong_no", "no", "yes", "strong_yes"]
NOTE_MIN = 15
MENTION = re.compile(r"(?<![\w.])@([A-Za-z0-9_.\-]{2,32})")

# rubric anchors and suggested questions for the interview kit; keys match rt.kit.* in lib/i18n/r_team.js
ANCHORS = {1: "No working knowledge shown", 2: "Basic: needs help on simple tasks",
           3: "Solid: does the job's tasks alone and explains choices", 4: "Strong: handles edge cases and can teach it"}
QUESTIONS = {
    "must": [("q_walk", "Walk me through the last thing you built with {skill}. What would you change now?"),
             ("q_task", "Here is a small {skill} task from this job. Talk me through how you would do it.")],
    "gap": [("q_level", "The role needs {skill} at level {need}. Show me something you did that is close to that."),
            ("q_learn", "How are you learning {skill} right now? What did you get stuck on last?")],
    "border": [("q_check", "Solve a small {skill} problem and tell me how you know your answer is right."),
               ("q_trade", "Name one trade-off you made with {skill} and why you chose it.")],
    "claim": [("q_claim", "Your resume says {skill}. Tell me about one time you used it, step by step."),
              ("q_proof", "What would you show me to prove your {skill} level?")],
    "core": [("q_walk", "Walk me through the last thing you built with {skill}. What would you change now?"),
             ("q_check", "Solve a small {skill} problem and tell me how you know your answer is right.")],
}


def _who(org_id):
    return {m["user_id"]: m for m in core.members(org_id)}


def _subject(row, cx):
    """Alias, or the name once revealed. Used in notification text (never a learner id)."""
    if core.is_revealed(row["id"]):
        nm = core.names([row["learner_id"]]).get(row["learner_id"])
        if nm:
            return nm
    return core.alias(row["org_id"], row["learner_id"])


def _app_link(aid, tab="team"):
    return f"/r/applicant?id={aid}&tab={tab}"


# ---------------------------------------------------------------- notifications
@router.get("/notifications")
def notifications(unread: int = 0, kind: str = "", limit: int = 30, cx=Depends(core.member)):
    limit = max(1, min(limit, 200))
    q, p = "SELECT id, kind, text, link, read, at FROM notifications WHERE user_id=?", [cx["user_id"]]
    if unread:
        q += " AND read=0"
    if kind:
        q += " AND kind=?"
        p.append(kind)
    with db.conn() as c:
        items = [dict(r) for r in c.execute(q + " ORDER BY at DESC, id DESC LIMIT ?", (*p, limit))]
        n = c.execute("SELECT COUNT(*) AS n FROM notifications WHERE user_id=? AND read=0", (cx["user_id"],)).fetchone()["n"]
        kinds = {r["kind"]: r["n"] for r in c.execute(
            "SELECT kind, COUNT(*) AS n FROM notifications WHERE user_id=? AND read=0 GROUP BY kind", (cx["user_id"],))}
    for it in items:
        it["read"] = bool(it["read"])
    return {"items": items, "unread": n, "unread_by_kind": kinds}


class ReadIn(BaseModel):
    ids: list[int] | None = None


@router.post("/notifications/read")
def notifications_read(b: ReadIn, cx=Depends(core.member)):
    with db.conn() as c:
        if b.ids:
            ids = [int(i) for i in b.ids][:500]
            c.execute(f"UPDATE notifications SET read=1 WHERE user_id=? AND id IN ({','.join('?' * len(ids))})", (cx["user_id"], *ids))
        else:
            c.execute("UPDATE notifications SET read=1 WHERE user_id=?", (cx["user_id"],))
        n = c.execute("SELECT COUNT(*) AS n FROM notifications WHERE user_id=? AND read=0", (cx["user_id"],)).fetchone()["n"]
    return {"ok": True, "unread": n}


# ---------------------------------------------------------------- team
class MemberIn(BaseModel):
    handle: str = Field(min_length=2, max_length=40)
    team_role: str


class RoleIn(BaseModel):
    team_role: str


def _roles_for(cx):
    return ["tpo", "recruiter"] if cx["org_kind"] == "institution" else ["admin", "recruiter", "hiring_manager", "interviewer"]


def _need_admin(cx):
    if not core.is_admin(cx):
        raise core.Forbidden("Only an admin can change the team")


@router.post("/team")
def team_add(b: MemberIn, cx=Depends(core.member)):
    """Mock invite: links an existing recruiter account to this org with a team role."""
    _need_admin(cx)
    if b.team_role not in _roles_for(cx):
        raise core.Bad("Pick a role", allowed=_roles_for(cx))
    h = b.handle.strip().lstrip("@").lower()
    with db.conn() as c:
        u = c.execute("SELECT id, handle, role FROM users WHERE LOWER(handle)=?", (h,)).fetchone()
    if not u:
        raise core.NotFound("No account with that handle. Ask them to sign up as a recruiter first.")
    if u["role"] != "recruiter":
        raise core.Bad("That account is a learner account")
    with db.conn() as c:
        m = c.execute("SELECT org_id FROM org_members WHERE user_id=?", (u["id"],)).fetchone()
        others = c.execute("SELECT COUNT(*) AS n FROM org_members WHERE org_id=? AND user_id<>?",
                           (m["org_id"], u["id"])).fetchone()["n"] if m else 0
    if m and m["org_id"] == cx["org_id"]:
        raise core.Conflict("Already in your team")
    if m and others:
        raise core.Conflict("This person is in another organisation's team")
    core.add_member(u["id"], cx["org_id"], b.team_role, u["handle"].capitalize())
    with db.conn() as c:
        c.execute("UPDATE users SET org=? WHERE id=?", (cx["org_name"], u["id"]))
    core.audit(cx, "team.add", subject=u["handle"], detail={"team_role": b.team_role})
    core.notify_user(u["id"], "team", f"{cx['name']} added you to {cx['org_name']}", "/r")
    return next(x for x in core.members(cx["org_id"]) if x["user_id"] == u["id"])


@router.patch("/team/{user_id}")
def team_role(user_id: str, b: RoleIn, cx=Depends(core.member)):
    _need_admin(cx)
    if b.team_role not in _roles_for(cx):
        raise core.Bad("Pick a role", allowed=_roles_for(cx))
    who = _who(cx["org_id"])
    if user_id not in who:
        raise core.NotFound("Not a member of your team")
    admins = [u for u, m in who.items() if m["team_role"] in core.ADMINS]
    if who[user_id]["team_role"] in core.ADMINS and b.team_role not in core.ADMINS and admins == [user_id]:
        raise core.Conflict("The team needs at least one admin")
    with db.conn() as c:
        c.execute("UPDATE org_members SET team_role=? WHERE user_id=?", (b.team_role, user_id))
    core.audit(cx, "team.role", subject=who[user_id]["handle"], detail={"from": who[user_id]["team_role"], "to": b.team_role})
    return {**who[user_id], "team_role": b.team_role}


@router.get("/team/summary")
def team_summary(cx=Depends(core.member)):
    """Team list with open work per person (scorecards owed, submitted in 30 days, comments in 30 days)."""
    since = _ago_days(30)
    out = []
    with db.conn() as c:
        for m in core.members(cx["org_id"]):
            owe = c.execute("SELECT COUNT(*) AS n FROM scorecards WHERE interviewer_id=? AND status<>'submitted'", (m["user_id"],)).fetchone()["n"]
            sub = c.execute("SELECT COUNT(*) AS n FROM scorecards WHERE interviewer_id=? AND status='submitted' AND submitted_at>=?",
                            (m["user_id"], since)).fetchone()["n"]
            com = c.execute("SELECT COUNT(*) AS n FROM comments WHERE author_id=? AND org_id=? AND at>=?",
                            (m["user_id"], cx["org_id"], since)).fetchone()["n"]
            out.append({**m, "owe": owe, "submitted_30d": sub, "comments_30d": com, "me": m["user_id"] == cx["user_id"]})
    return {"items": out, "roles": _roles_for(cx), "can_admin": core.is_admin(cx), "org": {"name": cx["org_name"], "kind": cx["org_kind"]}}


def _ago_days(n):
    from datetime import datetime, timedelta, timezone
    return (datetime.now(timezone.utc) - timedelta(days=n)).strftime("%Y-%m-%dT%H:%M:%S.000Z")


# ---------------------------------------------------------------- interview kit
def kit_for(row):
    """Focus skills for the team interview: must-haves, then gaps, then skills met only at the minimum, then resume
    claims not proven; at most 4. Two suggested questions per skill and the 1 to 4 rubric anchors."""
    rows = ((row.get("report") or {}).get("skills") or {}).get("rows") or []
    picked, seen = [], set()

    def add(x, why):
        if x["skill_id"] in seen or len(picked) >= 4:
            return
        seen.add(x["skill_id"])
        picked.append((x, why))
    for x in rows:
        if x.get("must"):
            add(x, "must")
    for x in sorted(rows, key=lambda x: -(x.get("weight") or 3)):
        if x.get("status") != "met":
            add(x, "gap")
    for x in rows:
        if x.get("status") == "met" and (x.get("proven_level") or 0) <= (x.get("min_level") or 0):
            add(x, "border")
    for x in rows:
        if x.get("claimed") and x.get("status") != "met":
            add(x, "claim")
    for x in sorted(rows, key=lambda x: -(x.get("weight") or 3)):
        add(x, "core")
    out = []
    for x, why in picked:
        nm = x.get("name") or core.skill_name(x["skill_id"])
        qs = QUESTIONS[why]
        out.append({"skill_id": x["skill_id"], "name": nm, "why": why, "level": x.get("proven_level") or 0, "need": x.get("min_level") or 0,
                    "must": bool(x.get("must")), "question_keys": [k for k, _ in qs],
                    "questions": [q.format(skill=nm, need=x.get("min_level") or 0) for _, q in qs]})
    return {"focus": out, "anchors": ANCHORS}


@router.get("/apps/{aid}/kit")
def kit(aid: str, cx=Depends(core.member)):
    return kit_for(core.can_app(cx, aid))


# ---------------------------------------------------------------- scorecards
def _card(r, who):
    m = who.get(r["interviewer_id"]) or {}
    return {"id": r["id"], "user_id": r["interviewer_id"], "name": m.get("name") or "Former member", "handle": m.get("handle"),
            "team_role": m.get("team_role"), "status": r["status"],
            "ratings": [{**x, "name": core.skill_name(x.get("skill_id"))} for x in (db.loads(r["ratings_json"]) or [])],
            "recommendation": r["recommendation"], "notes": r["notes"] or "", "submitted_at": r["submitted_at"], "created_at": r["created_at"]}


def _closed(aid):
    with db.conn() as c:
        r = c.execute("SELECT actor_name, at FROM audit_log WHERE app_id=? AND action='scorecard.close' ORDER BY at DESC", (aid,)).fetchone()
    return {"by": r["actor_name"], "at": r["at"]} if r else None


def roundup(cards, row):
    """Skill x interviewer table. mixed = ratings for one skill differ by 2 or more; missing = an interviewer gave none."""
    sub = [c for c in cards if c["status"] == "submitted"]
    names = {}
    for x in ((row.get("report") or {}).get("skills") or {}).get("rows") or []:
        names[x["skill_id"]] = x.get("name")
    order = []
    for c in sub:
        for r in c["ratings"]:
            if r.get("skill_id") and r["skill_id"] not in order:
                order.append(r["skill_id"])
    rows = []
    for sid in order:
        cells, missing = [], []
        for c in sub:
            r = next((r for r in c["ratings"] if r.get("skill_id") == sid), None)
            cells.append({"user_id": c["user_id"], "rating": r.get("rating") if r else None})
            if not r or not r.get("rating"):
                missing.append(c["name"])
        vals = [x["rating"] for x in cells if x["rating"]]
        rows.append({"skill_id": sid, "name": names.get(sid) or core.skill_name(sid), "cells": cells,
                     "avg": round(sum(vals) / len(vals), 1) if vals else None,
                     "mixed": bool(vals) and max(vals) - min(vals) >= 2, "missing": missing})
    recs = {k: 0 for k in RECS}
    for c in sub:
        if c["recommendation"] in recs:
            recs[c["recommendation"]] += 1
    return {"people": [{"user_id": c["user_id"], "name": c["name"], "recommendation": c["recommendation"]} for c in sub],
            "rows": rows, "recs": recs, "mixed": sum(1 for r in rows if r["mixed"]),
            "split": recs["strong_no"] + recs["no"] > 0 and recs["yes"] + recs["strong_yes"] > 0}


def scorecards_for(cx, aid):
    row = core.can_app(cx, aid)
    who = _who(cx["org_id"])
    with db.conn() as c:
        cards = [_card(r, who) for r in c.execute("SELECT * FROM scorecards WHERE app_id=? ORDER BY created_at, id", (aid,))]
    mine = next((x for x in cards if x["user_id"] == cx["user_id"]), None)
    sub = [x for x in cards if x["status"] == "submitted"]
    closed = _closed(aid)
    all_in = bool(cards) and len(sub) == len(cards)
    admin = core._job_admin(cx, row)
    mine_sub = bool(mine and mine["status"] == "submitted")
    see = mine_sub or bool(closed) or (admin and all_in)
    others = [x for x in sub if x["user_id"] != cx["user_id"]] if see else None
    return {"app_id": aid, "mine": mine, "others": others, "can_see_others": see,
            "submitted_count": len(sub), "assigned_count": len(cards),
            "pending": [x["name"] for x in cards if x["status"] != "submitted"],
            "people": [{"user_id": x["user_id"], "name": x["name"], "status": x["status"], "me": x["user_id"] == cx["user_id"]} for x in cards],
            "roundup": roundup(cards, row) if see and (all_in or closed) and sub else None,
            "closed": closed, "all_in": all_in, "can_assign": core.can_move(cx), "can_close": admin and not closed and bool(cards) and not all_in,
            "hidden_reason": None if see else ("submit_first" if mine else "not_assigned" if cards else "none_yet"),
            "recs": RECS, "note_min": NOTE_MIN}


@router.get("/apps/{aid}/scorecards")
def scorecards(aid: str, cx=Depends(core.member)):
    return scorecards_for(cx, aid)


class AssignIn(BaseModel):
    user_ids: list[str] = Field(min_length=1, max_length=10)


def assign(cx, aid, user_ids, at=None, notify=True):
    row = core.can_app(cx, aid)
    if not core.can_move(cx):
        raise core.Forbidden("Only an admin or recruiter can ask for scorecards")
    who = _who(cx["org_id"])
    bad = [u for u in user_ids if u not in who]
    if bad:
        raise core.Bad("Pick people from your team", unknown=bad)
    ts = at or core.now()
    made = []
    with db.conn() as c:
        have = {r["interviewer_id"] for r in c.execute("SELECT interviewer_id FROM scorecards WHERE app_id=?", (aid,))}
        for u in dict.fromkeys(user_ids):
            if u in have:
                continue
            c.execute("INSERT INTO scorecards(id,app_id,interviewer_id,ratings_json,recommendation,notes,status,assigned_by,created_at,submitted_at)"
                      " VALUES(?,?,?,?,?,?,?,?,?,?)", (core.new_id("sc"), aid, u, "[]", None, "", "assigned", cx["user_id"], ts, None))
            made.append(u)
    if made:
        core.audit(cx, "scorecard.assign", job_id=row["job_id"], app_id=aid, detail={"to": [who[u]["handle"] for u in made]}, at=ts)
        if notify:
            subj = _subject(row, cx)
            for u in made:
                if u != cx["user_id"]:
                    core.notify_user(u, "scorecard_request", f"{cx['name']} asked you for a scorecard on {subj}", _app_link(aid), at=ts)
    return scorecards_for(cx, aid)


@router.post("/apps/{aid}/scorecards/assign")
def scorecards_assign(aid: str, b: AssignIn, cx=Depends(core.member)):
    return assign(cx, aid, b.user_ids)


class Rating(BaseModel):
    skill_id: str
    rating: int | None = Field(default=None, ge=1, le=4)
    note: str = Field(default="", max_length=600)


class MineIn(BaseModel):
    ratings: list[Rating] = Field(default_factory=list, max_length=12)
    recommendation: str | None = None
    notes: str = Field(default="", max_length=2000)
    submit: bool = False


def save_mine(cx, aid, b: MineIn, at=None):
    row = core.can_app(cx, aid)
    job_skills = {x["skill_id"] for x in ((row.get("report") or {}).get("skills") or {}).get("rows") or []}
    for r in b.ratings:
        if job_skills and r.skill_id not in job_skills:
            raise core.Bad("Rate the job's skills only", skill_id=r.skill_id)
    if b.recommendation is not None and b.recommendation not in RECS:
        raise core.Bad("Pick a recommendation", allowed=RECS)
    ratings = [{"skill_id": r.skill_id, "rating": r.rating, "note": r.note.strip()} for r in b.ratings]
    if b.submit:
        rated = [r for r in ratings if r["rating"]]
        if not rated:
            raise core.Bad("Rate at least one skill before you submit")
        short = [r["skill_id"] for r in rated if len(r["note"]) < NOTE_MIN]
        if short:
            raise core.Bad(f"Each rating needs evidence: write at least {NOTE_MIN} characters on what you saw", skills=short)
        if not b.recommendation:
            raise core.Bad("Pick an overall recommendation")
    ts = at or core.now()
    with db.conn() as c:
        cur = c.execute("SELECT id, status FROM scorecards WHERE app_id=? AND interviewer_id=?", (aid, cx["user_id"])).fetchone()
        if cur and cur["status"] == "submitted":
            raise core.Conflict("You already submitted this scorecard. It is locked.")
        status = "submitted" if b.submit else "draft"
        if cur:
            c.execute("UPDATE scorecards SET ratings_json=?, recommendation=?, notes=?, status=?, submitted_at=? WHERE id=?",
                      (db.dumps(ratings), b.recommendation, b.notes.strip(), status, ts if b.submit else None, cur["id"]))
        else:
            c.execute("INSERT INTO scorecards(id,app_id,interviewer_id,ratings_json,recommendation,notes,status,assigned_by,created_at,submitted_at)"
                      " VALUES(?,?,?,?,?,?,?,?,?,?)", (core.new_id("sc"), aid, cx["user_id"], db.dumps(ratings), b.recommendation,
                                                       b.notes.strip(), status, cx["user_id"], ts, ts if b.submit else None))
    if b.submit:
        core.audit(cx, "scorecard.submit", job_id=row["job_id"], app_id=aid, detail={}, at=ts)   # no content in the audit
        with db.conn() as c:
            st = [r["status"] for r in c.execute("SELECT status FROM scorecards WHERE app_id=?", (aid,))]
        subj = _subject(row, cx)
        if st and all(s == "submitted" for s in st):
            for m in core.members(cx["org_id"]):
                if m["team_role"] in core.ADMINS and m["user_id"] != cx["user_id"]:
                    core.notify_user(m["user_id"], "scorecards_complete", f"All scorecards are in for {subj}", _app_link(aid), at=ts)
        else:
            with db.conn() as c:
                ab = c.execute("SELECT assigned_by FROM scorecards WHERE app_id=? AND interviewer_id=?", (aid, cx["user_id"])).fetchone()
            if ab and ab["assigned_by"] and ab["assigned_by"] != cx["user_id"]:
                core.notify_user(ab["assigned_by"], "scorecard_submitted", f"{cx['name']} submitted a scorecard for {subj}", _app_link(aid), at=ts)
    return scorecards_for(cx, aid)


@router.put("/apps/{aid}/scorecards/mine")
def scorecards_mine(aid: str, b: MineIn, cx=Depends(core.member)):
    return save_mine(cx, aid, b)


@router.post("/apps/{aid}/scorecards/close")
def scorecards_close(aid: str, cx=Depends(core.member)):
    """Job admin opens the roundup before everyone is in (logged). Pending people can still submit."""
    row = core.can_app(cx, aid)
    if not core._job_admin(cx, row):
        raise core.Forbidden("Only a job admin can close scorecards")
    if not _closed(aid):
        core.audit(cx, "scorecard.close", job_id=row["job_id"], app_id=aid, detail={})
    return scorecards_for(cx, aid)


# ---------------------------------------------------------------- comments
class CommentIn(BaseModel):
    body: str = Field(min_length=1, max_length=1000)


def _thread(cx, aid):
    who = _who(cx["org_id"])
    with db.conn() as c:
        rows = [dict(r) for r in c.execute("SELECT * FROM comments WHERE app_id=? AND org_id=? ORDER BY at, id", (aid, cx["org_id"]))]
    out = []
    for r in rows:
        m = who.get(r["author_id"]) or {}
        out.append({"id": r["id"], "author": {"user_id": r["author_id"], "name": m.get("name") or "Former member", "handle": m.get("handle"),
                                              "team_role": m.get("team_role")},
                    "body": r["body"], "mentions": db.loads(r["mentions_json"]) or [], "at": r["at"], "mine": r["author_id"] == cx["user_id"]})
    return out


def add_comment(cx, aid, body, at=None, notify=True):
    row = core.can_app(cx, aid)
    body = (body or "").strip()
    if not body:
        raise core.Bad("Write a comment")
    by_handle = {(m["handle"] or "").lower(): m for m in core.members(cx["org_id"])}
    mentioned = []
    for h in MENTION.findall(body):
        m = by_handle.get(h.lower().rstrip(".-"))
        if m and m["handle"] not in mentioned:   # handles from another org are ignored
            mentioned.append(m["handle"])
    ts = at or core.now()
    with db.conn() as c:
        c.execute("INSERT INTO comments(app_id,org_id,author_id,body,mentions_json,at) VALUES(?,?,?,?,?,?)",
                  (aid, cx["org_id"], cx["user_id"], body[:1000], db.dumps(mentioned), ts))
    core.audit(cx, "comment.add", job_id=row["job_id"], app_id=aid, detail={"mentions": mentioned}, at=ts)
    if notify and mentioned:
        subj = _subject(row, cx)
        for h in mentioned:
            m = by_handle[h.lower()]
            if m["user_id"] != cx["user_id"]:
                core.notify_user(m["user_id"], "mention", f"{cx['name']} mentioned you on {subj}", _app_link(aid), at=ts)
    return mentioned


@router.get("/apps/{aid}/comments")
def comments(aid: str, cx=Depends(core.member)):
    core.can_app(cx, aid)
    return {"items": _thread(cx, aid), "members": [{"handle": m["handle"], "name": m["name"], "team_role": m["team_role"]}
                                                   for m in core.members(cx["org_id"])]}


@router.post("/apps/{aid}/comments")
def comment_add(aid: str, b: CommentIn, cx=Depends(core.member)):
    add_comment(cx, aid, b.body)
    return {"items": _thread(cx, aid)}


# ---------------------------------------------------------------- demo seed (mock data only)
SEED_NOTES = {
    "S01": ["Wrote a working loop and explained the edge case for an empty list.", "Needed hints to read a file line by line."],
    "S02": ["Joined two tables correctly and explained why LEFT JOIN was needed.", "Struggled with GROUP BY and HAVING."],
}
GENERIC = ["Explained the approach clearly with a real example from the project.", "Answer was vague; could not show a concrete case.",
           "Handled the follow-up question and named a trade-off.", "Solid on the basics, slow on the harder part of the task."]


def _ratings(row, pattern):
    rows = (((row.get("report") or {}).get("skills") or {}).get("rows") or [])[:3]
    out = []
    for i, x in enumerate(rows):
        notes = SEED_NOTES.get(x["skill_id"]) or GENERIC
        r = pattern[i % len(pattern)]
        out.append({"skill_id": x["skill_id"], "rating": r, "note": notes[0 if r >= 3 else -1] if len(notes) > 1 else notes[0]})
    return out


def seed_demo(ctx=None):
    """Scorecards on the three panel applicants of J01 (one complete set with a mixed rating, one with only divya in and
    joseph and rao still owing, one just assigned), six comments with mentions, and a sane inbox for rao.
    Works with the seed ctx or alone on an already seeded DB (idempotent: does nothing if comments exist)."""
    with db.conn() as c:
        if c.execute("SELECT 1 FROM comments WHERE org_id='org_rao'").fetchone():
            return
        users = {r["handle"]: dict(r) for r in c.execute("SELECT * FROM users WHERE handle IN ('rao','divya','joseph')")}
    if len(users) < 3:
        return
    cx = {h: core.context(u) for h, u in users.items()}
    if ctx and (ctx.get("apps") or {}).get("panel"):
        panel = list(ctx["apps"]["panel"])
    else:
        panel = [r["id"] for r in core.app_rows("WHERE stage='panel' ORDER BY created_at")
                 if core.job_org(r["job_id"]) == "org_rao"]
    ago = (ctx or {}).get("ago") or _ago_fn()
    R, D, J = cx["rao"], cx["divya"], cx["joseph"]
    if panel:
        a0 = panel[0]
        assign(R, a0, [D["user_id"], J["user_id"]], at=ago(3), notify=False)
        row0 = core.app_row(a0)
        save_mine(D, a0, MineIn(ratings=[Rating(**r) for r in _ratings(row0, [3, 4, 3])], recommendation="yes",
                                notes="Good fit for the team. Would pair with a senior for the first month.", submit=True), at=ago(2))
        save_mine(J, a0, MineIn(ratings=[Rating(**r) for r in _ratings(row0, [1, 3, 3])], recommendation="no",
                                notes="Python basics were shaky under time pressure.", submit=True), at=ago(1, 20))
    if len(panel) > 1:
        a1 = panel[1]
        assign(R, a1, [D["user_id"], J["user_id"], R["user_id"]], at=ago(2), notify=False)
        row1 = core.app_row(a1)
        save_mine(D, a1, MineIn(ratings=[Rating(**r) for r in _ratings(row1, [3, 3, 2])], recommendation="yes",
                                notes="Clear thinker. SQL needs a little more practice.", submit=True), at=ago(1, 4))
        save_mine(J, a1, MineIn(ratings=[Rating(**r) for r in _ratings(row1, [3])[:1]], recommendation=None, notes="", submit=False), at=ago(0, 20))
        core.notify_user(J["user_id"], "scorecard_request", f"Rao asked you for a scorecard on {_subject(row1, R)}", _app_link(a1), at=ago(2))
    if len(panel) > 2:
        a2 = panel[2]
        assign(R, a2, [J["user_id"], D["user_id"]], at=ago(0, 6), notify=False)
        core.notify_user(J["user_id"], "scorecard_request", f"Rao asked you for a scorecard on {_subject(core.app_row(a2), R)}", _app_link(a2), at=ago(0, 6))
        core.notify_user(D["user_id"], "scorecard_request", f"Rao asked you for a scorecard on {_subject(core.app_row(a2), R)}", _app_link(a2), at=ago(0, 6))
    # comments: six, with mentions (notifications come from add_comment)
    top = (ctx or {}).get("apps", {}).get("top") if ctx else None
    talk = []
    if panel:
        talk += [(D, panel[0], "@joseph your Python rating is 1 and mine is 3. Can we talk before the offer call?", ago(1, 18)),
                 (J, panel[0], "@divya fair point. The loop question went fine, the file one did not. I will add detail to my notes.", ago(1, 15)),
                 (R, panel[0], "Thanks both. Mixed on Python, so I will ask for one more SQL and Python task before we decide.", ago(1, 10))]
    if len(panel) > 1:
        talk += [(D, panel[1], "@rao my scorecard is in. Waiting on @joseph before we compare.", ago(1, 3))]
    if top:
        talk += [(R, top, "Strong proof on SQL. @divya can you look at the project defense before we shortlist?", ago(0, 30)),
                 (D, top, "@rao looked at it. The defense answers match the code. Happy to move on.", ago(0, 8))]
    elif panel:
        talk += [(D, panel[-1], "@rao this one is ready for the panel. Please book a slot.", ago(0, 5))]
    for who_, aid, body, at in talk:
        add_comment(who_, aid, body, at=at)
    # older "new applicant" pings are already handled on Home; keep only the last two days unread so the bell means something
    with db.conn() as c:
        c.execute("UPDATE notifications SET read=1 WHERE kind='applicant' AND at<?", (ago(2),))


def _ago_fn():
    from datetime import datetime, timedelta, timezone

    def ago(days=0, hours=0, minutes=0):
        t = datetime.now(timezone.utc) - timedelta(days=days, hours=hours, minutes=minutes)
        return t.strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"
    return ago
