"""Foundation routes: who am I (org, team role, tabs), team list, stage moves, explicit reveal, activity timeline."""
from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from .. import db
from . import core

router = APIRouter(prefix="/api/hire")

TABS = {
    # five plain tabs; insights, feed, campus drives, templates and integrations live under Settings ("More")
    "employer": [{"key": "home", "href": "/r", "icon": "home"}, {"key": "jobs", "href": "/r/jobs", "icon": "brief"},
                 {"key": "candidates", "href": "/r/talent", "icon": "search"}, {"key": "messages", "href": "/r/inbox", "icon": "send"},
                 {"key": "settings", "href": "/r/me", "icon": "user"}],
    "institution": [{"key": "home", "href": "/r", "icon": "home"}, {"key": "students", "href": "/r/campus", "icon": "people"},
                    {"key": "drives", "href": "/r/campus/drives", "icon": "list"}, {"key": "jobs", "href": "/r/jobs", "icon": "brief"},
                    {"key": "messages", "href": "/r/inbox", "icon": "send"}, {"key": "settings", "href": "/r/me", "icon": "user"}],
}


@router.get("/me")
def me(cx=Depends(core.member)):
    with db.conn() as c:
        n = c.execute("SELECT COUNT(*) AS n FROM notifications WHERE user_id=? AND read=0", (cx["user_id"],)).fetchone()["n"]
    return {**cx, "tabs": TABS.get(cx["org_kind"], TABS["employer"]), "counts": {"unread": n},
            "can": {"move": core.can_move(cx), "admin": core.is_admin(cx), "reveal": cx["team_role"] != "interviewer"}}


@router.get("/team")
def team(cx=Depends(core.member)):
    return {"items": core.members(cx["org_id"])}


class StageIn(BaseModel):
    to: str
    reason_code: str | None = None
    note: str = Field(default="", max_length=500)
    override: bool = False


@router.post("/apps/{aid}/stage")
def stage(aid: str, b: StageIn, cx=Depends(core.member)):
    row = core.transition(cx, aid, b.to, b.reason_code, b.note, b.override)
    return core.recruiter_view(row, cx)


class RevealIn(BaseModel):
    reason_code: str
    note: str = Field(default="", max_length=300)


@router.post("/apps/{aid}/reveal")
def reveal(aid: str, b: RevealIn, cx=Depends(core.member)):
    return core.reveal(cx, aid, b.reason_code, b.note)


@router.get("/apps/{aid}/lite")
def lite(aid: str, cx=Depends(core.member)):
    """The lite applicant shape for one application (DecisionBar refresh after an action)."""
    return core.recruiter_view(core.can_app(cx, aid), cx)


@router.get("/apps/{aid}/events")
def events(aid: str, cx=Depends(core.member)):
    """Activity timeline for one application: stage moves, reveals, overrides, flag reviews, messages (titles only),
    schedules, scorecards (no content), offers and audit entries. Newest first."""
    core.can_app(cx, aid)
    who = {m["user_id"]: m["name"] for m in core.members(cx["org_id"])}
    name = lambda uid: who.get(uid) or ("System" if uid in (None, "system") else "Candidate")
    out = []
    with db.conn() as c:
        for r in c.execute("SELECT * FROM app_events WHERE app_id=?", (aid,)):
            out.append({"at": r["at"], "kind": "stage", "actor": name(r["actor_id"]) if r["actor_kind"] == "recruiter" else
                        ("Candidate" if r["actor_kind"] == "learner" else "System"),
                        "text": f"{core.LABELS.get(r['from_stage'], {}).get('recruiter', 'New')} to {core.LABELS[r['to_stage']]['recruiter']}"
                        if r["from_stage"] else "Applied",
                        "detail": {"from": r["from_stage"], "to": r["to_stage"], "reason_code": r["reason_code"], "note": r["note"],
                                   "override": bool(r["override"]), "cycle": r["cycle"]}})
        for r in c.execute("SELECT * FROM reveals WHERE app_id=?", (aid,)):
            out.append({"at": r["at"], "kind": "reveal", "actor": name(r["by_user"]), "text": "Identity revealed",
                        "detail": {"reason_code": r["reason_code"], "note": r["note"]}})
        for r in c.execute("SELECT * FROM score_overrides WHERE app_id=?", (aid,)):
            out.append({"at": r["at"], "kind": "override", "actor": name(r["by_user"]), "text": f"Score adjusted: {r['target']}",
                        "detail": {"from": r["from_value"], "to": r["to_value"], "reason": r["reason"], "active": bool(r["active"])}})
        for r in c.execute("SELECT * FROM flag_reviews WHERE app_id=?", (aid,)):
            out.append({"at": r["at"], "kind": "flag", "actor": name(r["by_user"]), "text": f"Flag {r['flag_key']}: {r['status']}",
                        "detail": {"key": r["flag_key"], "status": r["status"], "note": r["note"]}})
        for r in c.execute("SELECT id, sender_kind, sender_id, channel, kind, title, status, at, read_at FROM messages WHERE app_id=?", (aid,)):
            out.append({"at": r["at"], "kind": "message", "actor": name(r["sender_id"]) if r["sender_kind"] == "recruiter" else
                        ("Candidate" if r["sender_kind"] == "learner" else "System"), "text": r["title"],
                        "detail": {"id": r["id"], "channel": r["channel"], "kind": r["kind"], "status": r["status"], "read_at": r["read_at"]}})
        for r in c.execute("SELECT id, status, minutes, mode, at, by_user FROM schedules WHERE app_id=?", (aid,)):
            out.append({"at": r["at"], "kind": "schedule", "actor": name(r["by_user"]), "text": f"Interview times sent ({r['status']})",
                        "detail": {"id": r["id"], "status": r["status"], "minutes": r["minutes"], "mode": r["mode"]}})
        for r in c.execute("SELECT interviewer_id, status, created_at, submitted_at FROM scorecards WHERE app_id=?", (aid,)):
            out.append({"at": r["submitted_at"] or r["created_at"], "kind": "scorecard", "actor": name(r["interviewer_id"]),
                        "text": "Scorecard submitted" if r["status"] == "submitted" else "Scorecard assigned", "detail": {"status": r["status"]}})
        for r in c.execute("SELECT id, status, at, answered_at, by_user FROM offers WHERE app_id=?", (aid,)):
            out.append({"at": r["answered_at"] or r["at"], "kind": "offer", "actor": name(r["by_user"]), "text": f"Offer {r['status']}",
                        "detail": {"id": r["id"], "status": r["status"]}})
        for r in c.execute("SELECT * FROM audit_log WHERE app_id=? AND action NOT IN ('app.stage','app.reveal','app.override')", (aid,)):
            out.append({"at": r["at"], "kind": "audit", "actor": r["actor_name"], "text": r["action"], "detail": db.loads(r["detail_json"])})
    out.sort(key=lambda x: x["at"] or "", reverse=True)
    return {"items": out}
