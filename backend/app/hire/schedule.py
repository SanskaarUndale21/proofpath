"""Package C: panel interview scheduling (section 3.9).

Recruiter offers 3 to 6 times (stage Shortlisted or Panel). The learner picks one in the app (or on the no-login
/slot page with the token). Booking: the slot is booked, the others are released, both sides are told, and a
Shortlisted application moves to Panel (system move through core.transition). The learner can ask for other times
at most twice. The recruiter marks the interview Done or No-show, or cancels it.
"""
import secrets
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from .. import db
from . import comms, core

router = APIRouter(prefix="/api/hire")

MODES = ("video", "phone", "in_person")
MINUTES = (20, 30, 45, 60)
MAX_RESCHEDULE = 2
IST = timezone(timedelta(hours=5, minutes=30))


def _dt(s):
    try:
        d = datetime.fromisoformat(str(s).replace("Z", "+00:00"))
    except Exception:
        raise core.Bad(f"Not a date and time: {s}")
    return d if d.tzinfo else d.replace(tzinfo=IST)


def _iso(d):
    return d.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z")


def slot_text(start_at, lang="en"):
    """'Tue 23 Dec, 3:30 pm IST' style text for messages (the app shows times in the viewer's locale)."""
    d = _dt(start_at).astimezone(IST)
    months = {"en": "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split()}
    h = d.hour % 12 or 12
    return f"{d.day} {months['en'][d.month - 1]} {d.year}, {h}:{d.minute:02d} {'am' if d.hour < 12 else 'pm'} IST"


def _sched(sid):
    with db.conn() as c:
        r = c.execute("SELECT * FROM schedules WHERE id=?", (sid,)).fetchone()
        if not r:
            raise core.NotFound("schedule not found")
        slots = [dict(x) for x in c.execute("SELECT id, start_at, status FROM slots WHERE schedule_id=? ORDER BY start_at", (sid,))]
    d = dict(r)
    d["interviewers"] = db.loads(d.pop("interviewers_json")) or []
    d["slots"] = slots
    d["booked"] = next((s for s in slots if s["id"] == d["slot_id"]), None)
    return d


def view(s, viewer="recruiter", cx=None):
    """Schedule for either side. The learner never gets interviewer ids, only how many people join."""
    out = {"id": s["id"], "app_id": s["app_id"], "status": s["status"], "minutes": s["minutes"], "mode": s["mode"], "place": s["place"],
           "note": s["note"], "slots": s["slots"], "booked": s["booked"], "reschedules": s["reschedules"] or 0,
           "reschedules_left": max(0, MAX_RESCHEDULE - (s["reschedules"] or 0)), "at": s["at"], "panel_size": len(s["interviewers"])}
    if viewer == "recruiter":
        who = {m["user_id"]: m["name"] for m in core.members(cx["org_id"])} if cx else {}
        out["interviewers"] = [{"user_id": u, "name": who.get(u, "")} for u in s["interviewers"]]
        out["token"] = s["token"]
        out["reminders"] = _reminders(s)
    return out


def _reminders(s):
    """Mock reminder plan shown to the recruiter: T-24h and T-1h before the booked time."""
    if not s.get("booked"):
        return []
    t = _dt(s["booked"]["start_at"])
    now = datetime.now(timezone.utc)
    return [{"key": k, "at": _iso(t - dt), "due": (t - dt) <= now} for k, dt in (("t24h", timedelta(hours=24)), ("t1h", timedelta(hours=1)))]


def current(app_id):
    """Latest schedule of an application that is not cancelled (offered, booked, reschedule, done, no_show)."""
    with db.conn() as c:
        r = c.execute("SELECT id FROM schedules WHERE app_id=? AND status<>'cancelled' ORDER BY at DESC, id DESC", (app_id,)).fetchone()
    return _sched(r["id"]) if r else None


def _release(c, sid, keep=None):
    c.execute("UPDATE slots SET status='released' WHERE schedule_id=? AND status='open'" + (" AND id<>?" if keep else ""),
              (sid, keep) if keep else (sid,))


class ScheduleIn(BaseModel):
    interviewers: list[str] = []
    minutes: int = 30
    mode: str = "video"
    place: str = Field(default="", max_length=200)
    note: str = Field(default="", max_length=300)
    slots: list[str] = []


def offer(cx, app_id, b: ScheduleIn, at=None):
    row = core.can_app(cx, app_id)
    if not core.can_move(cx):
        raise core.Forbidden("Your team role cannot schedule interviews")
    if row["stage"] not in ("shortlisted", "panel"):
        raise core.Conflict("Schedule a team interview from Shortlisted or Panel interview", stage=row["stage"])
    if core.job_spec(row["job_id"])["status"] != "open":
        raise core.Conflict("This job is closed")
    if b.mode not in MODES:
        raise core.Bad("Pick video, phone or in person")
    if b.minutes not in MINUTES:
        raise core.Bad("Pick 20, 30, 45 or 60 minutes")
    if b.mode == "in_person" and len(b.place.strip()) < 5:
        raise core.Bad("Add the address for an in-person interview")
    team = {m["user_id"] for m in core.members(cx["org_id"])}
    ivs = [u for u in dict.fromkeys(b.interviewers) if u]
    if not ivs:
        raise core.Bad("Pick at least one interviewer")
    if any(u not in team for u in ivs):
        raise core.Forbidden("Interviewers must be members of your team")
    times = sorted({_iso(_dt(s)) for s in b.slots if s})
    if not 3 <= len(times) <= 6:
        raise core.Bad("Offer 3 to 6 times")
    now = _dt(at) if at else datetime.now(timezone.utc)
    if any(_dt(s) <= now for s in times):
        raise core.Bad("All times must be in the future")
    prev = current(app_id)
    carried = 0
    ts = at or core.now()
    with db.conn() as c:
        if prev and prev["status"] in ("offered", "booked", "reschedule"):
            carried = prev["reschedules"] or 0
            c.execute("UPDATE schedules SET status='cancelled' WHERE id=?", (prev["id"],))
            c.execute("UPDATE slots SET status='released' WHERE schedule_id=? AND status IN ('open','booked')", (prev["id"],))
        sid = core.new_id("sch")
        c.execute("INSERT INTO schedules(id,app_id,job_id,token,interviewers_json,minutes,mode,place,note,status,slot_id,reschedules,by_user,at)"
                  " VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                  (sid, app_id, row["job_id"], secrets.token_urlsafe(12), db.dumps(ivs), b.minutes, b.mode, b.place.strip(), b.note.strip(),
                   "offered", None, carried, cx["user_id"], ts))
        for s in times:
            c.execute("INSERT INTO slots(schedule_id,start_at,status) VALUES(?,?,?)", (sid, s, "open"))
    core.audit(cx, "schedule.offer", job_id=row["job_id"], app_id=app_id, detail={"slots": len(times), "minutes": b.minutes, "mode": b.mode}, at=ts)
    comms.send(cx, row["learner_id"], app_id=app_id, job_id=row["job_id"], key="slot_offer", action={"type": "pick_slot", "ref": sid}, at=ts)
    for u in ivs:
        if u != cx["user_id"]:
            core.notify_user(u, "schedule", f"You are on a panel for {core.alias(row['org_id'], row['learner_id'])}: times sent",
                             f"/r/applicant?id={app_id}", at=ts)
    return _sched(sid)


def _mode_note(s, lang):
    m = {"video": {"en": "Video call, link shared before the time", "hi": "वीडियो कॉल, लिंक समय से पहले भेजा जाएगा", "kn": "ವೀಡಿಯೊ ಕರೆ, ಲಿಂಕ್ ಸಮಯಕ್ಕೆ ಮೊದಲು ಕಳುಹಿಸಲಾಗುತ್ತದೆ"},
         "phone": {"en": "Phone call to your number", "hi": "आपके नंबर पर फ़ोन कॉल", "kn": "ನಿಮ್ಮ ಸಂಖ್ಯೆಗೆ ಫೋನ್ ಕರೆ"},
         "in_person": {"en": "In person at: ", "hi": "यहाँ आकर: ", "kn": "ಇಲ್ಲಿ ಖುದ್ದಾಗಿ: "}}[s["mode"]]
    return (m.get(lang) or m["en"]) + (s["place"] if s["mode"] == "in_person" else "")


def book(learner_id, sid, slot_id, at=None):
    """The learner books one open slot. Second booking of the same slot is 409; the others are released."""
    s = _sched(sid)
    row = core.app_row(s["app_id"])
    if learner_id and row["learner_id"] != learner_id:
        raise core.Forbidden("This is not your interview")
    if s["status"] not in ("offered",):
        raise core.Conflict("These times are no longer open" if s["status"] != "booked" else "You already booked a time")
    if row["stage"] not in ("shortlisted", "panel"):
        raise core.Conflict("This application is no longer at the interview step")
    slot = next((x for x in s["slots"] if x["id"] == slot_id), None)
    if not slot:
        raise core.NotFound("time not found")
    if slot["status"] != "open":
        raise core.Conflict("This time was already taken")
    if _dt(slot["start_at"]) <= datetime.now(timezone.utc):
        raise core.Conflict("This time has passed: ask for other times")
    ts = at or core.now()
    with db.conn() as c:
        n = c.execute("UPDATE slots SET status='booked' WHERE id=? AND status='open'", (slot_id,)).rowcount
        if not n:
            raise core.Conflict("This time was already taken")
        c.execute("UPDATE schedules SET status='booked', slot_id=? WHERE id=?", (slot_id, sid))
        _release(c, sid, keep=slot_id)
    if row["stage"] == "shortlisted":
        core.transition("system", row["id"], "panel", reason_code=None, note="Interview time booked", at=ts, notify=False)
    lang = comms.learner_lang(row["learner_id"])
    comms.send(None, row["learner_id"], app_id=row["id"], job_id=row["job_id"], key="slot_confirmed",
               vars={"slot_time": slot_text(slot["start_at"], lang), "note": _mode_note(s, lang)}, at=ts)
    who = core.alias(row["org_id"], row["learner_id"])
    for u in dict.fromkeys(s["interviewers"] + [s["by_user"]]):
        core.notify_user(u, "slot", f"{who} booked {slot_text(slot['start_at'])}", f"/r/applicant?id={row['id']}", at=ts)
    core.audit(None, "schedule.book", job_id=row["job_id"], app_id=row["id"], org_id=row["org_id"], detail={"slot": slot["start_at"]}, at=ts)
    return _sched(sid)


def reschedule(learner_id, sid, note="", at=None):
    s = _sched(sid)
    row = core.app_row(s["app_id"])
    if row["learner_id"] != learner_id:
        raise core.Forbidden("This is not your interview")
    if s["status"] not in ("offered", "booked"):
        raise core.Conflict("Nothing to reschedule")
    if (s["reschedules"] or 0) >= MAX_RESCHEDULE:
        raise core.Conflict(f"You can ask for other times at most {MAX_RESCHEDULE} times. Reply to the employer instead.")
    ts = at or core.now()
    with db.conn() as c:
        c.execute("UPDATE schedules SET status='reschedule', reschedules=reschedules+1 WHERE id=?", (sid,))
        c.execute("UPDATE slots SET status='released' WHERE schedule_id=? AND status IN ('open','booked')", (sid,))
        if note.strip():
            c.execute("INSERT INTO messages(org_id,job_id,app_id,learner_id,sender_kind,sender_id,channel,template_key,kind,title,body,lang,"
                      "action_json,status,at,read_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                      (row["org_id"], row["job_id"], row["id"], learner_id, "learner", learner_id, "in_app", None, "reply",
                       "Asked for other interview times", note.strip()[:500], comms.learner_lang(learner_id), None, "sent", ts, None))
    who = core.alias(row["org_id"], row["learner_id"])
    for u in dict.fromkeys(s["interviewers"] + [s["by_user"]]):
        core.notify_user(u, "slot", f"{who} asked for other interview times", f"/r/applicant?id={row['id']}", at=ts)
    core.audit(None, "schedule.reschedule", job_id=row["job_id"], app_id=row["id"], org_id=row["org_id"], detail={"n": (s["reschedules"] or 0) + 1}, at=ts)
    return _sched(sid)


# ---------------------------------------------------------------- recruiter routes
@router.post("/apps/{aid}/schedule")
def post_schedule(aid: str, b: ScheduleIn, cx=Depends(core.member)):
    return view(offer(cx, aid, b), "recruiter", cx)


@router.get("/apps/{aid}/schedule")
def get_schedule(aid: str, cx=Depends(core.member)):
    core.can_app(cx, aid)
    s = current(aid)
    return {"schedule": view(s, "recruiter", cx) if s else None, "team": core.members(cx["org_id"])}


class OutcomeIn(BaseModel):
    status: str
    note: str = Field(default="", max_length=300)


@router.post("/schedules/{sid}/outcome")
def outcome(sid: str, b: OutcomeIn, cx=Depends(core.member)):
    s = _sched(sid)
    row = core.can_app(cx, s["app_id"])
    if not core.can_move(cx) and cx["user_id"] not in s["interviewers"]:
        raise core.Forbidden("Only the team or the panel can update this interview")
    if b.status not in ("done", "no_show", "cancelled"):
        raise core.Bad("Pick done, no_show or cancelled")
    if b.status in ("done", "no_show") and s["status"] != "booked":
        raise core.Conflict("Only a booked interview can be marked done or no-show")
    if b.status == "cancelled" and s["status"] not in ("offered", "booked", "reschedule"):
        raise core.Conflict("This interview cannot be cancelled now")
    ts = core.now()
    with db.conn() as c:
        c.execute("UPDATE schedules SET status=? WHERE id=?", (b.status, sid))
        if b.status == "cancelled":
            c.execute("UPDATE slots SET status='released' WHERE schedule_id=? AND status IN ('open','booked')", (sid,))
    key = {"done": "interview_done", "no_show": "no_show_rebook", "cancelled": "schedule_cancelled"}[b.status]
    comms.send(cx, row["learner_id"], app_id=row["id"], job_id=row["job_id"], key=key, at=ts)
    core.audit(cx, "schedule.outcome", job_id=row["job_id"], app_id=row["id"], detail={"status": b.status, "note": b.note[:300]}, at=ts)
    return view(_sched(sid), "recruiter", cx)


@router.post("/schedules/{sid}/remind")
def remind(sid: str, cx=Depends(core.member)):
    s = _sched(sid)
    row = core.can_app(cx, s["app_id"])
    if not core.can_move(cx):
        raise core.Forbidden("Your team role cannot message candidates")
    if s["status"] not in ("offered", "booked"):
        raise core.Conflict("Nothing to remind about")
    lang = comms.learner_lang(row["learner_id"])
    if s["status"] == "booked":
        comms.send(cx, row["learner_id"], app_id=row["id"], job_id=row["job_id"], key="slot_confirmed",
                   vars={"slot_time": slot_text(s["booked"]["start_at"], lang), "note": _mode_note(s, lang)})
    else:
        comms.send(cx, row["learner_id"], app_id=row["id"], job_id=row["job_id"], key="slot_offer", action={"type": "pick_slot", "ref": sid})
    core.audit(cx, "message.send", job_id=row["job_id"], app_id=row["id"], detail={"template": "reminder", "schedule": sid})
    return {"ok": True}


@router.get("/schedule")
def my_schedule(frm: str | None = None, to: str | None = None, cx=Depends(core.member)):
    """Interviews of the org (booked or waiting for a pick). Interviewers see only theirs."""
    with db.conn() as c:
        rows = [dict(r) for r in c.execute("SELECT s.id FROM schedules s JOIN job_specs j ON j.job_id=s.job_id WHERE j.org_id=? "
                                           "AND s.status IN ('offered','booked','reschedule') ORDER BY s.at DESC", (cx["org_id"],))]
    items = []
    for r in rows:
        s = _sched(r["id"])
        if cx["team_role"] == "interviewer" and cx["user_id"] not in s["interviewers"]:
            continue
        when = s["booked"]["start_at"] if s["booked"] else None
        if when and frm and when < frm:
            continue
        if when and to and when > to:
            continue
        app = core.app_row(s["app_id"])
        lite = core.recruiter_view(app, cx)
        items.append({**view(s, "recruiter", cx), "app": {k: lite[k] for k in ("id", "alias", "revealed", "name", "stage", "job_id")},
                      "job_title": core._job_brief(app["job_id"])["title"], "when": when})
    items.sort(key=lambda x: (x["when"] is None, x["when"] or ""))
    return {"items": items}


# ---------------------------------------------------------------- public no-login slot page (P1): token only
@router.get("/slot/{token}")
def public_slot(token: str):
    with db.conn() as c:
        r = c.execute("SELECT id FROM schedules WHERE token=?", (token,)).fetchone()
    if not r:
        raise core.NotFound("This link is not valid")
    s = _sched(r["id"])
    row = core.app_row(s["app_id"])
    job = core._job_brief(row["job_id"])
    return {"org": core.org(row["org_id"])["name"] if row["org_id"] else job["org"], "job_title": job["title"], "status": s["status"],
            "minutes": s["minutes"], "mode": s["mode"], "place": s["place"] if s["mode"] == "in_person" else "",
            "slots": [x for x in s["slots"] if x["status"] in ("open", "booked")], "booked": s["booked"]}


class BookIn(BaseModel):
    slot_id: int


@router.post("/slot/{token}/book")
def public_book(token: str, b: BookIn):
    with db.conn() as c:
        r = c.execute("SELECT id FROM schedules WHERE token=?", (token,)).fetchone()
    if not r:
        raise core.NotFound("This link is not valid")
    book(None, r["id"], b.slot_id)
    return public_slot(token)


# ---------------------------------------------------------------- seed
def seed_demo(ctx):
    """3 schedules: Priya (shortlisted, revealed, cell job) gets times to pick; one J01 panel applicant booked for today;
    one J01 panel applicant waiting for a pick."""
    apps = ctx.get("apps") or {}
    cxs = ctx.get("cx") or {}
    users = ctx.get("users") or {}
    now = datetime.now(timezone.utc)

    def times(days, hours):
        base = (now + timedelta(days=days)).astimezone(IST).replace(minute=0, second=0, microsecond=0)
        return [_iso(base.replace(hour=h)) for h in hours]

    def mk(cx, aid, slots, ivs, mode="video", place=""):
        try:
            return offer(cx, aid, ScheduleIn(interviewers=ivs, minutes=30, mode=mode, place=place, slots=slots,
                                             note="Bring one project you can talk about."), at=ctx["ago"](0, hours=20))
        except core.HireError:
            return None

    if apps.get("priya_slot") and cxs.get("menon"):
        mk(cxs["menon"], apps["priya_slot"], times(2, [10, 14, 16]) + times(3, [11]), [users.get("menon"), users.get("shetty")],
           "in_person", "Placement cell, KLE Tech campus, Hubballi")
    panel = apps.get("panel") or []
    rao = cxs.get("rao")
    if rao and panel:
        s = mk(rao, panel[0], [_iso(now + timedelta(hours=h)) for h in (3, 26, 50)], [users.get("rao"), users.get("joseph")])
        if s:
            with db.conn() as c:   # booked for today: move the first slot close and book it as the learner did
                lid = core.app_row(panel[0])["learner_id"]
            book(lid, s["id"], s["slots"][0]["id"], at=ctx["ago"](0, hours=6))
        if len(panel) > 1:
            mk(rao, panel[1], times(1, [11, 15]) + times(2, [10]), [users.get("rao"), users.get("divya")])
