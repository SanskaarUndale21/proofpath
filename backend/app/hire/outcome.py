"""Package C: outcomes. Reject with feedback (3.11) and offers (3.12).

Reject: reason required; integrity only after a flag was Confirmed with a note (5.18); drafted feedback from the stored
report: strengths, each unmet skill with proven and needed level, a learning path from gap.roadmap restricted to the
job's unmet skills, and the re-apply rule. The skills go into the learner's own path as priority (legacy feedback table,
read by journey.priority_skills), so the next thing they learn is what this job asked for.
Offer: needs a reveal (core.transition refuses before). The learner accepts or declines; a decline moves the
application to Not now with reason offer_declined. Hire only after the learner accepted (core state machine).
"""
from datetime import datetime, timezone

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from .. import data, db, feedback, gap, jobs
from . import comms, core

router = APIRouter(prefix="/api/hire")

REJECT_CODES = [r for r in core.REJECT_REASONS if r != "offer_declined"]
LEVEL_WORD = {"en": "level", "hi": "स्तर", "kn": "ಹಂತ"}


def _learner(lid):
    with db.conn() as c:
        r = c.execute("SELECT lang, weekly_hours, connectivity FROM learners WHERE id=?", (lid,)).fetchone()
    return dict(r) if r else {"lang": "en", "weekly_hours": 6, "connectivity": "patchy"}


def gaps_of(row):
    rep = core.effective_report(row)
    rows = (rep.get("skills") or {}).get("rows") or []
    met = [{"skill_id": x["skill_id"], "name": x.get("name") or core.skill_name(x["skill_id"]), "level": x.get("proven_level") or 0,
            "need": x.get("min_level") or 0} for x in rows if x.get("status") == "met"]
    gaps = [{"skill_id": x["skill_id"], "name": x.get("name") or core.skill_name(x["skill_id"]), "have": x.get("proven_level") or 0,
             "need": x.get("min_level") or 0, "must": bool(x.get("must")), "proven": x.get("proven_level") is not None,
             "claimed": x.get("claimed")} for x in rows if x.get("status") != "met"]
    gaps.sort(key=lambda g: (not g["must"], -(g["need"] - g["have"])))
    return rep, met, gaps


def path_for(lid, role_id, gaps, lang=None, limit=10):
    """A short learning path for exactly these gaps (gap.roadmap, the learner's language and data budget)."""
    if not gaps:
        return []
    L = _learner(lid)
    g = {"role_id": role_id, "rows": [{"skill_id": x["skill_id"], "skill": x["name"], "have": x["have"], "need": x["need"],
                                       "status": "gap" if x.get("proven") else "unassessed", "prereq_of": []}
                                      for x in gaps if x["skill_id"] in data.skills()]}
    rm = gap.roadmap(g, lang or L["lang"] or "en", L["weekly_hours"] or 6, L["connectivity"] or "patchy")
    out = []
    for w in rm["weeks"]:
        for it in w["items"]:
            out.append({"resource_id": it["resource_id"], "title": it["title"], "skill_id": it["skill_id"],
                        "skill": core.skill_name(it["skill_id"]), "minutes": it["minutes"], "week": w["week"], "why": it.get("why"),
                        "language": it.get("language"), "data_use": it.get("data_use")})
    return out[:limit]


def strengths_of(rep, met):
    iv = rep.get("interview") or {}
    items = (rep.get("projects") or {}).get("items") or []
    best = max(items, key=lambda x: x.get("score") or 0) if items else None
    certs = [x for x in ((rep.get("certificates") or {}).get("items") or []) if x.get("band") == "verified"]
    return {"skills": met[:5], "interview": iv.get("score") if iv.get("done") else None,
            "project": {"band": best.get("band"), "score": best.get("score")} if best and (best.get("score") or 0) >= 50 else None,
            "certificates": len(certs)}


def gap_text(gaps, lang="en"):
    w = LEVEL_WORD.get(lang, "level")
    return ", ".join(f"{g['name']} {w} {g['need']}" for g in gaps[:3])


def draft(row, reason_code, lang=None):
    rep, met, gaps = gaps_of(row)
    job = jobs.get_job(row["job_id"])
    path = path_for(row["learner_id"], job["role_id"], gaps, lang)
    reapply = [{"skill_id": g["skill_id"], "name": g["name"], "level": g["need"]} for g in (gaps[:2] if gaps else [])]
    body = {}
    for l in comms.LANGS:
        v = comms.variables(row["id"], {"skill_gap": gap_text(gaps, l) or "-"}, l)
        v.update({"org_id": row["org_id"], "app_id": row["id"]})
        body[l] = comms.render("reject_with_feedback", l, v)[1]
    return {"reason_code": reason_code, "strengths": strengths_of(rep, met), "gaps": gaps, "path": path, "reapply_when": reapply,
            "body": body, "lang": comms.learner_lang(row["learner_id"])}


def _integrity_ok(app_id):
    with db.conn() as c:
        return bool(c.execute("SELECT 1 FROM flag_reviews WHERE app_id=? AND status='confirmed' AND LENGTH(COALESCE(note,''))>=5",
                              (app_id,)).fetchone())


def reject(cx, app_id, reason_code, note="", gap_ids=None, reapply=True, lang=None, at=None):
    row = core.can_app(cx, app_id)
    if not core.can_move(cx):
        raise core.Forbidden("Your team role cannot reject applicants")
    if reason_code not in REJECT_CODES:
        raise core.Bad("Pick a reason", reasons=REJECT_CODES)
    if reason_code == "integrity" and not _integrity_ok(app_id):
        raise core.Bad("Integrity can be a reason only after a flag was reviewed and marked Confirmed with a note. Flags never reject on their own.")
    if reason_code == "other" and len((note or "").strip()) < 5:
        raise core.Bad("Say why in a few words")
    if row["stage"] not in core.ACTIVE:
        raise core.Conflict(f"Cannot reject from {core.LABELS[row['stage']]['recruiter']}", allowed=[])
    d = draft(row, reason_code, lang)
    gaps = [g for g in d["gaps"] if not gap_ids or g["skill_id"] in gap_ids]
    ts = at or core.now()
    core.transition(cx, app_id, "not_now", reason_code, note, at=ts, notify=False)
    path = d["path"] if not gap_ids else [p for p in d["path"] if p["skill_id"] in {g["skill_id"] for g in gaps}]
    with db.conn() as c:
        c.execute("INSERT INTO rejections(app_id,cycle,reason_code,strengths_json,gaps_json,path_json,note,reapply_when_json,by_user,at)"
                  " VALUES(?,?,?,?,?,?,?,?,?,?)",
                  (app_id, row["cycle"], reason_code, db.dumps(d["strengths"]), db.dumps(gaps), db.dumps(path), (note or "")[:300],
                   db.dumps(d["reapply_when"] if reapply else []), cx["user_id"], ts))
    if gaps:   # pin these skills at the top of the learner's own path
        feedback.from_application(row["learner_id"], cx, [g["skill_id"] for g in gaps], note, at=ts)
    l = comms.learner_lang(row["learner_id"])
    t_, b_ = comms.render("reject_with_feedback", l, {**comms.variables(app_id, {"skill_gap": gap_text(gaps, l) or "-"}, l),
                                                     "org_id": row["org_id"], "app_id": app_id})
    if (note or "").strip():
        b_ += "\n\n" + cx["org_name"] + ": " + note.strip()[:300]
    comms.send(cx, row["learner_id"], app_id=app_id, job_id=row["job_id"], key="reject_with_feedback", title=t_, body=b_,
               vars={"skill_gap": gap_text(gaps, l)}, at=ts)
    core.audit(cx, "app.reject", job_id=row["job_id"], app_id=app_id, detail={"reason_code": reason_code, "gaps": len(gaps), "reapply": bool(reapply)}, at=ts)
    with db.conn() as c:   # a pending offer or open interview times go with the decision
        c.execute("UPDATE offers SET status='withdrawn' WHERE app_id=? AND status='sent'", (app_id,))
        for s in c.execute("SELECT id FROM schedules WHERE app_id=? AND status IN ('offered','booked','reschedule')", (app_id,)).fetchall():
            c.execute("UPDATE schedules SET status='cancelled' WHERE id=?", (s["id"],))
            c.execute("UPDATE slots SET status='released' WHERE schedule_id=? AND status IN ('open','booked')", (s["id"],))
    return core.app_row(app_id)


def feedback_for(row):
    """Learner-facing feedback for a Not now application: the stored rejection of this cycle, or (when the move came
    through the plain stage endpoint or the seed) a fresh draft from the stored report, so every rejection explains itself."""
    with db.conn() as c:
        r = c.execute("SELECT * FROM rejections WHERE app_id=? ORDER BY cycle DESC, id DESC", (row["id"],)).fetchone()
        ev = c.execute("SELECT reason_code, note, at FROM app_events WHERE app_id=? AND to_stage='not_now' ORDER BY at DESC, id DESC",
                       (row["id"],)).fetchone()
    if r and r["cycle"] == row["cycle"]:
        return {"reason_code": r["reason_code"], "strengths": db.loads(r["strengths_json"]) or {}, "gaps": db.loads(r["gaps_json"]) or [],
                "path": db.loads(r["path_json"]) or [], "reapply_when": db.loads(r["reapply_when_json"]) or [], "note": r["note"] or "",
                "at": r["at"]}
    d = draft(row, ev["reason_code"] if ev else "other")
    return {"reason_code": d["reason_code"], "strengths": d["strengths"], "gaps": d["gaps"], "path": d["path"],
            "reapply_when": d["reapply_when"], "note": "", "at": ev["at"] if ev else row.get("updated_at"), "drafted": True}


# ---------------------------------------------------------------- offers
def offer_row(app_id):
    with db.conn() as c:
        r = c.execute("SELECT * FROM offers WHERE app_id=? ORDER BY at DESC", (app_id,)).fetchone()
    return dict(r) if r else None


def offer_view(o, viewer="learner"):
    if not o:
        return None
    out = {k: o[k] for k in ("id", "pay", "start_date", "location", "reply_by", "note", "status", "decline_reason", "at", "answered_at")}
    out["expired"] = o["status"] == "sent" and bool(o["reply_by"]) and o["reply_by"][:10] < datetime.now(timezone.utc).strftime("%Y-%m-%d")
    return out


def _date(s, what):
    try:
        return datetime.strptime((s or "")[:10], "%Y-%m-%d").date()
    except ValueError:
        raise core.Bad(f"Pick a valid {what}")


def make_offer(cx, app_id, b, at=None):
    row = core.can_app(cx, app_id)
    if not core.can_move(cx):
        raise core.Forbidden("Your team role cannot make offers")
    if row["stage"] == "offer":
        raise core.Conflict("An offer is already out for this application")
    if not b.pay.strip():
        raise core.Bad("Add the pay or stipend")
    start, reply = _date(b.start_date, "start date"), _date(b.reply_by, "reply-by date")
    today = datetime.now(timezone.utc).date()
    if reply < today:
        raise core.Bad("The reply-by date has to be today or later")
    if start < reply:
        raise core.Bad("The start date comes after the reply-by date")
    ts = at or core.now()
    core.transition(cx, app_id, "offer", None, b.reason, b.override, at=ts, notify=False)
    oid = core.new_id("off")
    with db.conn() as c:
        c.execute("INSERT INTO offers(id,app_id,pay,start_date,location,reply_by,note,status,decline_reason,by_user,at,answered_at)"
                  " VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",
                  (oid, app_id, b.pay.strip()[:80], str(start), b.location.strip()[:120], str(reply), b.note.strip()[:300], "sent", None,
                   cx["user_id"], ts, None))
    comms.send(cx, row["learner_id"], app_id=app_id, job_id=row["job_id"], key="offer", vars={"reply_by": str(reply)},
               action={"type": "answer_offer", "ref": oid}, at=ts)
    core.audit(cx, "app.offer", job_id=row["job_id"], app_id=app_id, detail={"offer": oid, "reply_by": str(reply)}, at=ts)
    core.emit("offer.created", app_id=app_id, org_id=row["org_id"], job_id=row["job_id"], learner_id=row["learner_id"], offer_id=oid,
              pay=b.pay.strip()[:80], start_date=str(start), reply_by=str(reply), at=ts)
    return offer_row(app_id)


def answer(learner_id, offer_id, accept, reason="", at=None):
    with db.conn() as c:
        o = c.execute("SELECT * FROM offers WHERE id=?", (offer_id,)).fetchone()
    if not o:
        raise core.NotFound("offer not found")
    row = core.app_row(o["app_id"])
    if row["learner_id"] != learner_id:
        raise core.Forbidden("This is not your offer")
    if o["status"] != "sent" or row["stage"] != "offer":
        raise core.Conflict("This offer was already answered or withdrawn")
    if offer_view(dict(o))["expired"]:
        raise core.Conflict("The reply-by date has passed. Reply to the employer to ask for more time.")
    ts = at or core.now()
    job = core._job_brief(row["job_id"])
    who = core.alias(row["org_id"], learner_id)
    if accept:
        with db.conn() as c:
            c.execute("UPDATE offers SET status='accepted', answered_at=? WHERE id=?", (ts, offer_id))
        comms.send(None, learner_id, app_id=row["id"], job_id=row["job_id"], key="offer_accepted", at=ts)
        txt = f"{who} accepted the offer for {job['title']}: confirm the hire"
    else:
        with db.conn() as c:
            c.execute("UPDATE offers SET status='declined', decline_reason=?, answered_at=? WHERE id=?", ((reason or "")[:300], ts, offer_id))
        core.transition("system", row["id"], "not_now", "offer_declined", reason or "Declined by the candidate", at=ts, notify=False)
        comms.send(None, learner_id, app_id=row["id"], job_id=row["job_id"], key="offer_declined", at=ts)
        txt = f"{who} declined the offer for {job['title']}"
    for u in dict.fromkeys([o["by_user"], job.get("recruiter_id")]):
        if u:
            core.notify_user(u, "offer", txt, f"/r/applicant?id={row['id']}", at=ts)
    core.audit(None, "app.offer_answer", job_id=row["job_id"], app_id=row["id"], org_id=row["org_id"],
               detail={"offer": offer_id, "accept": bool(accept)}, at=ts)
    return offer_row(row["id"])


def withdraw_offer(cx, offer_id, reason):
    with db.conn() as c:
        o = c.execute("SELECT * FROM offers WHERE id=?", (offer_id,)).fetchone()
    if not o:
        raise core.NotFound("offer not found")
    row = core.can_app(cx, o["app_id"])
    if not core.can_move(cx):
        raise core.Forbidden("Your team role cannot withdraw offers")
    if o["status"] not in ("sent", "accepted") or row["stage"] != "offer":
        raise core.Conflict("This offer is not open")
    if len((reason or "").strip()) < 5:
        raise core.Bad("Say why the offer is withdrawn")
    ts = core.now()
    with db.conn() as c:
        c.execute("UPDATE offers SET status='withdrawn', decline_reason=?, answered_at=? WHERE id=?", (reason.strip()[:300], ts, offer_id))
    core.transition(cx, row["id"], "not_now", "other", "Offer withdrawn: " + reason.strip()[:200], at=ts, notify=False)
    comms.send(cx, row["learner_id"], app_id=row["id"], job_id=row["job_id"], key="offer_withdrawn", vars={"note": reason.strip()[:200]}, at=ts)
    core.audit(cx, "app.offer_withdraw", job_id=row["job_id"], app_id=row["id"], detail={"offer": offer_id, "reason": reason[:200]}, at=ts)
    return offer_row(row["id"])


# ---------------------------------------------------------------- routes
class DraftIn(BaseModel):
    reason_code: str = "skill_level"
    lang: str | None = None


@router.post("/apps/{aid}/reject/draft")
def reject_draft(aid: str, b: DraftIn, cx=Depends(core.member)):
    row = core.can_app(cx, aid)
    d = draft(row, b.reason_code, b.lang)
    d["integrity_ok"] = _integrity_ok(aid)
    d["alias"] = core.alias(row["org_id"], row["learner_id"])
    return d


class RejectIn(BaseModel):
    reason_code: str
    note: str = Field(default="", max_length=300)
    gaps: list[str] | None = None
    reapply: bool = True
    lang: str | None = None


@router.post("/apps/{aid}/reject")
def post_reject(aid: str, b: RejectIn, cx=Depends(core.member)):
    return core.recruiter_view(reject(cx, aid, b.reason_code, b.note, b.gaps, b.reapply, b.lang), cx)


class BulkRejectIn(BaseModel):
    app_ids: list[str]
    reason_code: str
    note: str = Field(default="", max_length=300)
    reapply: bool = True


@router.post("/reject")
def bulk_reject(b: BulkRejectIn, cx=Depends(core.member)):
    """Same reason for all; feedback drafted per person. Per item results (5.15)."""
    if not b.app_ids or len(b.app_ids) > 100:
        raise core.Bad("Pick 1 to 100 applications")
    out = []
    for aid in dict.fromkeys(b.app_ids):
        try:
            reject(cx, aid, b.reason_code, b.note, None, b.reapply)
            out.append({"id": aid, "ok": True})
        except core.HireError as e:
            out.append({"id": aid, "ok": False, "detail": e.detail})
    return {"results": out, "done": sum(1 for r in out if r["ok"])}


class OfferIn(BaseModel):
    pay: str = Field(default="", max_length=80)
    start_date: str = ""
    location: str = Field(default="", max_length=120)
    reply_by: str = ""
    note: str = Field(default="", max_length=300)
    override: bool = False
    reason: str = Field(default="", max_length=300)


@router.post("/apps/{aid}/offer")
def post_offer(aid: str, b: OfferIn, cx=Depends(core.member)):
    make_offer(cx, aid, b)
    return {"offer": offer_view(offer_row(aid), "recruiter"), "app": core.recruiter_view(core.app_row(aid), cx)}


@router.get("/apps/{aid}/offer")
def get_offer(aid: str, cx=Depends(core.member)):
    core.can_app(cx, aid)
    return {"offer": offer_view(offer_row(aid), "recruiter")}


class WithdrawIn(BaseModel):
    reason: str = Field(default="", max_length=300)


@router.post("/offers/{oid}/withdraw")
def post_withdraw(oid: str, b: WithdrawIn, cx=Depends(core.member)):
    o = withdraw_offer(cx, oid, b.reason)
    return {"offer": offer_view(o, "recruiter")}


# ---------------------------------------------------------------- seed
def seed_demo(ctx):
    """4 rejections with learning paths (Asha's J06 one first) and offer details for the 2 waiting offers. The base seed
    already wrote offers rows and the not_now moves; this adds the feedback rows without moving anything again."""
    apps = ctx.get("apps") or {}
    by = ctx.get("by_stage") or {}
    cx = (ctx.get("cx") or {}).get("rao")
    if not cx:
        return
    ids = [apps.get("asha_rejected")] + list((by.get("J01") or {}).get("not_now", []))[:3]
    for aid in [x for x in dict.fromkeys(ids) if x]:
        row = core.app_row(aid)
        if row["stage"] != "not_now":
            continue
        with db.conn() as c:
            if c.execute("SELECT 1 FROM rejections WHERE app_id=?", (aid,)).fetchone():
                continue
            ev = c.execute("SELECT reason_code, at FROM app_events WHERE app_id=? AND to_stage='not_now' ORDER BY at DESC", (aid,)).fetchone()
        d = draft(row, ev["reason_code"] if ev else "skill_level")
        with db.conn() as c:
            c.execute("INSERT INTO rejections(app_id,cycle,reason_code,strengths_json,gaps_json,path_json,note,reapply_when_json,by_user,at)"
                      " VALUES(?,?,?,?,?,?,?,?,?,?)",
                      (aid, row["cycle"], d["reason_code"], db.dumps(d["strengths"]), db.dumps(d["gaps"]), db.dumps(d["path"]),
                       "Your support answers were clear. Prove the gaps and apply again." if aid == apps.get("asha_rejected") else "",
                       db.dumps(d["reapply_when"]), cx["user_id"], ev["at"] if ev else core.now()))
        if d["gaps"]:
            feedback.from_application(row["learner_id"], cx, [g["skill_id"] for g in d["gaps"]], "", at=ev["at"] if ev else None)
    for k in ("asha_offer", "offer_waiting"):
        aid = apps.get(k)
        if aid:
            with db.conn() as c:
                c.execute("UPDATE offers SET pay=COALESCE(NULLIF(pay,'As posted'),'Rs 12,000 a month stipend'), "
                          "note='Laptop provided. 6 month internship with a chance to convert.' WHERE app_id=? AND status='sent'", (aid,))
