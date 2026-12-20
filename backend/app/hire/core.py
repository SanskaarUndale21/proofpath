"""Shared hiring contract (Foundation). Every hiring package imports this; none edits it.

What lives here
  member            FastAPI dependency: a logged-in recruiter plus their org context (cx)
  alias / learner_of opaque per-org alias "K-XXXXX" for a learner, and the reverse lookup
  can_job / can_app org-level access (5.9): a job belongs to an org; interviewers see only what they are assigned
  is_revealed / reveal explicit, logged reveal (5.5)
  recruiter_view    the ONLY applicant serializer for recruiters (blind rules inside, 5.12)
  learner_view      whitelist serializer for the learner (5.10)
  STAGES, ACTIVE, LABELS, moves, allowed, transition   the state machine and its single writer (5.4)
  audit, notify_user, notify_learner                    audit log and messages (5.11)
  effective_report  report with score overrides applied (5.19)
  demographics      aggregates only: import allowed in insights.py and jobspec.py (5.13)
  can_see_learner   who may read a learner's raw profile by id (5.3)

Errors: raise Bad / Forbidden / NotFound / Conflict / Gone / TooMany. main.py turns them into
{detail, ...extra} with the right status. Forbidden is also a PermissionError, NotFound a KeyError, Bad a ValueError,
so the older _404 helpers in main.py map them too.
"""
import base64
import hashlib
import hmac
import os
import secrets
import uuid
from datetime import datetime, timezone

from fastapi import Header

from .. import auth, config, data, db


# ---------------------------------------------------------------- errors
class HireError(Exception):
    status = 400

    def __init__(self, detail, **extra):
        super().__init__(detail)
        self.detail = detail
        self.extra = extra

    def __str__(self):
        return str(self.detail)


class Bad(HireError, ValueError):
    status = 400


class Forbidden(HireError, PermissionError):
    status = 403


class NotFound(HireError, KeyError):
    status = 404


class Conflict(HireError):
    status = 409


class Gone(HireError):
    status = 410


class TooMany(HireError):
    status = 429


def install(app):
    """Register the error handler on the FastAPI app (main.py calls this once)."""
    from fastapi.responses import JSONResponse

    @app.exception_handler(HireError)
    async def _hire_error(_req, exc: HireError):
        return JSONResponse({"detail": exc.detail, **exc.extra}, status_code=exc.status)


def guard(fn, *a, **kw):
    """Call fn and turn builtin KeyError / PermissionError / ValueError into hire errors (for package routes)."""
    try:
        return fn(*a, **kw)
    except HireError:
        raise
    except KeyError as e:
        raise NotFound(str(e).strip("'\""))
    except PermissionError as e:
        raise Forbidden(str(e))
    except ValueError as e:
        raise Bad(str(e))


# ---------------------------------------------------------------- stages
STAGES = ["applied", "review", "interview", "shortlisted", "panel", "offer", "hired", "not_now", "withdrawn"]
ACTIVE = ["applied", "review", "interview", "shortlisted", "panel", "offer"]
TERMINAL = ["hired", "withdrawn"]
REVEAL_FROM = ["shortlisted", "panel", "offer", "hired"]
LABELS = {
    "applied": {"recruiter": "Applied", "learner": "Applied, checks done"},
    "review": {"recruiter": "Proof review", "learner": "Being reviewed"},
    "interview": {"recruiter": "AI interview", "learner": "Invited to AI interview"},
    "shortlisted": {"recruiter": "Shortlisted", "learner": "Shortlisted"},
    "panel": {"recruiter": "Panel interview", "learner": "Interview with the team"},
    "offer": {"recruiter": "Offer", "learner": "Offer received"},
    "hired": {"recruiter": "Hired", "learner": "Hired"},
    "not_now": {"recruiter": "Not now", "learner": "Not selected this time, feedback ready"},
    "withdrawn": {"recruiter": "Withdrawn", "learner": "You withdrew"},
}
TEAM_ROLES = ["admin", "recruiter", "hiring_manager", "interviewer", "tpo"]
MOVERS = {"admin", "recruiter", "tpo"}            # roles that may move applicants between stages
ADMINS = {"admin", "tpo"}                          # job admin rights (tpo is the admin of a placement cell)
REJECT_REASONS = ["skill_level", "must_have", "stronger", "knockout", "role_closed", "integrity", "withdrew", "offer_declined", "other"]
REVEAL_REASONS = ["panel", "offer", "background", "other"]
SOURCES = ["feed", "invite", "pool", "drive"]
DEFAULT_WEIGHTS = {"skills": 50, "projects": 25, "certificates": 10, "interview": 15}
DEFAULT_PROOF = {"ai_interview": True, "langs": ["en", "hi", "kn"], "project": "optional", "certificate": "optional", "blind": True}
REAPPLY_DAYS = 7


def now():
    return db.now()


def _dt(s):
    try:
        return datetime.fromisoformat(str(s).replace("Z", "+00:00"))
    except Exception:
        return None


def days_between(a, b=None):
    x, y = _dt(a), _dt(b) if b else datetime.now(timezone.utc)
    return max(0, (y - x).days) if x and y else 0


# ---------------------------------------------------------------- org context
def _org_id_for(name):
    return "org_" + hashlib.sha1((name or "org").encode()).hexdigest()[:8]


def org(org_id):
    with db.conn() as c:
        r = c.execute("SELECT * FROM orgs WHERE id=?", (org_id,)).fetchone()
    if not r:
        raise NotFound("organisation not found")
    return {"id": r["id"], "name": r["name"], "kind": r["kind"], "meta": db.loads(r["meta_json"])}


def ensure_org(org_id, name, kind="employer", meta=None):
    with db.conn() as c:
        if not c.execute("SELECT 1 FROM orgs WHERE id=?", (org_id,)).fetchone():
            c.execute("INSERT INTO orgs(id,name,kind,meta_json,created_at) VALUES(?,?,?,?,?)",
                      (org_id, name, kind, db.dumps(meta or {}), now()))
    return org_id


def add_member(user_id, org_id, team_role="recruiter", display_name=""):
    if team_role not in TEAM_ROLES:
        raise Bad("unknown team role")
    with db.conn() as c:
        c.execute("DELETE FROM org_members WHERE user_id=?", (user_id,))
        c.execute("INSERT INTO org_members(user_id,org_id,team_role,display_name,created_at) VALUES(?,?,?,?,?)",
                  (user_id, org_id, team_role, display_name, now()))


def context(u):
    """Org context for a recruiter user. A recruiter who registered without being placed in an org gets one made
    from their org text (employer, admin), so old accounts keep working."""
    with db.conn() as c:
        m = c.execute("SELECT m.*, o.name AS org_name, o.kind AS org_kind FROM org_members m JOIN orgs o ON o.id=m.org_id "
                      "WHERE m.user_id=?", (u["id"],)).fetchone()
    if not m:
        name = u.get("org") or (u.get("handle", "") + " (recruiter)")
        oid = ensure_org(_org_id_for(name), name, "employer")
        add_member(u["id"], oid, "admin", u.get("handle", ""))
        return context(u)
    return {"user_id": u["id"], "id": u["id"], "role": "recruiter", "handle": u.get("handle"),
            "name": m["display_name"] or u.get("handle"), "org_id": m["org_id"], "org_name": m["org_name"],
            "org_kind": m["org_kind"], "team_role": m["team_role"], "org": m["org_name"]}


def member(authorization: str = Header(default="")):
    """FastAPI dependency for every recruiter route: cx = Depends(core.member)."""
    u = auth.require("recruiter")(authorization)
    return context(u)


def members(org_id):
    with db.conn() as c:
        rows = c.execute("SELECT m.user_id, m.team_role, m.display_name, u.handle FROM org_members m JOIN users u ON u.id=m.user_id "
                         "WHERE m.org_id=? ORDER BY m.created_at", (org_id,)).fetchall()
    return [{"user_id": r["user_id"], "handle": r["handle"], "name": r["display_name"] or r["handle"], "team_role": r["team_role"]}
            for r in rows]


def is_admin(cx):
    return bool(cx) and cx.get("team_role") in ADMINS


def can_move(cx):
    return bool(cx) and cx.get("team_role") in MOVERS


# ---------------------------------------------------------------- aliases (5.2)
_SECRET = []


def _secret():
    if _SECRET:
        return _SECRET[0]
    s = os.getenv("HIRE_ALIAS_SECRET", "")
    if not s:
        p = config.KEYS_DIR / "alias.key"
        try:
            if p.exists():
                s = p.read_text().strip()
            else:
                p.parent.mkdir(parents=True, exist_ok=True)
                s = secrets.token_hex(32)
                p.write_text(s)
        except OSError:
            s = secrets.token_hex(32)
    _SECRET.append(s.encode())
    return _SECRET[0]


def _make_alias(org_id, lid, n):
    mac = hmac.new(_secret(), f"{org_id}:{lid}".encode(), hashlib.sha256).digest()
    return "K-" + base64.b32encode(mac).decode()[:n]


def aliases(org_id, lids):
    """Batch alias lookup: {learner_id: alias}. Creates the missing ones (stored for reverse lookup)."""
    lids = [x for x in dict.fromkeys(lids) if x]
    if not lids:
        return {}
    out = {}
    with db.conn() as c:
        for i in range(0, len(lids), 400):
            part = lids[i:i + 400]
            q = "SELECT learner_id, alias FROM aliases WHERE org_id=? AND learner_id IN (" + ",".join("?" * len(part)) + ")"
            out.update({r["learner_id"]: r["alias"] for r in c.execute(q, (org_id, *part))})
        for lid in lids:
            if lid in out:
                continue
            for n in (5, 6, 7, 8, 10):
                a = _make_alias(org_id, lid, n)
                if not c.execute("SELECT 1 FROM aliases WHERE org_id=? AND alias=?", (org_id, a)).fetchone():
                    break
            c.execute("INSERT INTO aliases(org_id,learner_id,alias,created_at) VALUES(?,?,?,?)", (org_id, lid, a, now()))
            out[lid] = a
    return out


def alias(org_id, learner_id):
    return aliases(org_id, [learner_id])[learner_id]


def learner_of(org_id, alias_):
    with db.conn() as c:
        r = c.execute("SELECT learner_id FROM aliases WHERE org_id=? AND alias=?", (org_id, (alias_ or "").strip().upper())).fetchone()
    if not r:
        raise NotFound("unknown candidate")
    return r["learner_id"]


def names(lids):
    lids = [x for x in dict.fromkeys(lids) if x]
    if not lids:
        return {}
    with db.conn() as c:
        q = "SELECT id, display_name FROM learners WHERE id IN (" + ",".join("?" * len(lids)) + ")"
        return {r["id"]: r["display_name"] for r in c.execute(q, tuple(lids))}


# ---------------------------------------------------------------- jobs and applications
def job_spec(job_id):
    """job_specs row with JSON parsed and defaults filled. Missing row = defaults (org from the poster)."""
    with db.conn() as c:
        r = c.execute("SELECT * FROM job_specs WHERE job_id=?", (job_id,)).fetchone()
        j = c.execute("SELECT recruiter_id, status FROM jobs WHERE id=?", (job_id,)).fetchone()
        p = c.execute("SELECT id, kind, pay, deadline FROM posts WHERE job_id=?", (job_id,)).fetchone()
    if not j:
        raise NotFound("job not found")
    r = dict(r) if r else {}
    org_id = r.get("org_id")
    if not org_id:
        with db.conn() as c:
            m = c.execute("SELECT org_id FROM org_members WHERE user_id=?", (j["recruiter_id"],)).fetchone()
        org_id = m["org_id"] if m else None
    w = db.loads(r.get("weights_json")) or {}
    return {"job_id": job_id, "org_id": org_id, "kind": r.get("kind") or (p["kind"] if p else "job"),
            "work_mode": r.get("work_mode") or "", "openings": r.get("openings") or 1,
            "pay": r.get("pay") or (p["pay"] if p else ""), "deadline": r.get("deadline") or (p["deadline"] if p else ""),
            "weights": {**DEFAULT_WEIGHTS, **w} if w else dict(DEFAULT_WEIGHTS),
            "knockouts": db.loads(r.get("knockouts_json")) or [], "proxies": db.loads(r.get("proxies_json")) or [],
            "proof": {**DEFAULT_PROOF, **(db.loads(r.get("proof_json")) or {})}, "team": db.loads(r.get("team_json")) or [],
            "sla": db.loads(r.get("sla_json")) or {}, "status": j["status"], "close_reason": r.get("close_reason"),
            "closed_at": r.get("closed_at"), "post_id": r.get("post_id") or (p["id"] if p else None), "updated_at": r.get("updated_at")}


def job_org(job_id):
    return job_spec(job_id)["org_id"]


def can_job(cx, job_id):
    """The job (jobs.get_job shape, spec included) when the caller's org owns it."""
    from .. import jobs
    try:
        job = jobs.get_job(job_id)
    except KeyError:
        raise NotFound("job not found")
    if job.get("org_id") != cx["org_id"]:
        raise Forbidden("This job belongs to another organisation")
    return job


def cycle_of(app_id):
    with db.conn() as c:
        r = c.execute("SELECT MAX(cycle) AS n FROM app_snapshots WHERE app_id=?", (app_id,)).fetchone()
    return (r["n"] if r and r["n"] else 1)


def snapshot(app_id, cycle=None):
    """The resume the candidate applied with (this cycle, else the latest)."""
    with db.conn() as c:
        if cycle:
            r = c.execute("SELECT * FROM app_snapshots WHERE app_id=? AND cycle=? ORDER BY id DESC", (app_id, cycle)).fetchone()
        else:
            r = c.execute("SELECT * FROM app_snapshots WHERE app_id=? ORDER BY cycle DESC, id DESC", (app_id,)).fetchone()
    if not r:
        return None
    return {"id": r["id"], "app_id": app_id, "cycle": r["cycle"], "resume_id": r["resume_id"], "text": r["resume_text"] or "",
            "claims": db.loads(r["claims_json"]).get("claims", []) if r["claims_json"] else [],
            "github_user": db.loads(r["claims_json"]).get("github_user") if r["claims_json"] else None,
            "knockouts": db.loads(r["knockout_json"]) or {}, "source": r["source"] or "feed", "at": r["at"]}


def app_row(app_id):
    """Raw application row as a dict, report parsed, plus job_id, org_id and cycle."""
    with db.conn() as c:
        r = c.execute("SELECT * FROM applications WHERE id=?", (app_id,)).fetchone()
    if not r:
        raise NotFound("application not found")
    d = dict(r)
    d["report"] = db.loads(d.pop("report_json", None)) or {}
    d["cycle"] = cycle_of(app_id)
    d["org_id"] = job_org(d["job_id"])
    return d


def app_rows(where="", params=()):
    """Batch load application rows (no per-row cycle / org lookups: recruiter_list fills those)."""
    with db.conn() as c:
        rows = [dict(r) for r in c.execute("SELECT * FROM applications " + where, params)]
    for d in rows:
        d["report"] = db.loads(d.pop("report_json", None)) or {}
    return rows


def _assigned(cx, app_id):
    with db.conn() as c:
        if c.execute("SELECT 1 FROM scorecards WHERE app_id=? AND interviewer_id=?", (app_id, cx["user_id"])).fetchone():
            return True
        for r in c.execute("SELECT interviewers_json FROM schedules WHERE app_id=?", (app_id,)):
            if cx["user_id"] in (db.loads(r["interviewers_json"]) or []):
                return True
    return False


def can_app(cx, app_id):
    row = app_row(app_id)
    if row["org_id"] != cx["org_id"]:
        raise Forbidden("This application belongs to another organisation")
    if cx.get("team_role") == "interviewer" and not _assigned(cx, app_id):
        raise Forbidden("Interviewers see only the applications they are assigned to")
    return row


# ---------------------------------------------------------------- reveal (5.5)
def is_revealed(app_id):
    with db.conn() as c:
        return bool(c.execute("SELECT 1 FROM reveals WHERE app_id=?", (app_id,)).fetchone())


def revealed_ids(app_ids):
    ids = list(app_ids)
    if not ids:
        return set()
    with db.conn() as c:
        q = "SELECT DISTINCT app_id FROM reveals WHERE app_id IN (" + ",".join("?" * len(ids)) + ")"
        return {r["app_id"] for r in c.execute(q, tuple(ids))}


def reveal(cx, app_id, reason_code, note="", at=None):
    row = can_app(cx, app_id)
    if cx.get("team_role") == "interviewer":
        raise Forbidden("Interviewers cannot reveal identity")
    if row["stage"] not in REVEAL_FROM:
        raise Conflict("Identity can be revealed from Shortlisted on", stage=row["stage"], allowed_from=REVEAL_FROM)
    if reason_code not in REVEAL_REASONS:
        raise Bad("Pick a reason for revealing")
    if reason_code == "other" and len((note or "").strip()) < 5:
        raise Bad("Say why you need the name")
    nm = names([row["learner_id"]]).get(row["learner_id"])
    if is_revealed(app_id):
        return {"revealed": True, "name": nm, "already": True}
    ts = at or now()
    with db.conn() as c:
        c.execute("INSERT INTO reveals(app_id,org_id,by_user,reason_code,note,at) VALUES(?,?,?,?,?,?)",
                  (app_id, cx["org_id"], cx["user_id"], reason_code, (note or "")[:300], ts))
    audit(cx, "app.reveal", job_id=row["job_id"], app_id=app_id, detail={"reason_code": reason_code, "note": (note or "")[:300]}, at=ts)
    job = _job_brief(row["job_id"])
    notify_learner(row["learner_id"], org_id=cx["org_id"], app_id=app_id, job_id=row["job_id"], kind="stage",
                   template_key="reveal", title=f"{cx['org_name']} can now see your name",
                   body=f"{cx['org_name']} can now see your name and contact details for {job['title']}.",
                   vars={"org": cx["org_name"], "job_title": job["title"]}, at=ts)
    return {"revealed": True, "name": nm}


# ---------------------------------------------------------------- flags (shared keys for dossier and flag_reviews)
def _flag_list(rep):
    out = []
    iv = rep.get("interview") or {}
    if iv.get("done") and iv.get("risk") in ("review", "high"):
        out.append({"key": "iv:risk", "label": "AI interview proctoring signals", "value": iv.get("risk"),
                    "severity": "high" if iv.get("risk") == "high" else "medium"})
    for it in (rep.get("certificates") or {}).get("items", []):
        if any(c.get("name") == "Not reused by another account" and c.get("ok") is False for c in it.get("checks", [])):
            out.append({"key": "cert:reused", "label": "Certificate file also uploaded by another account", "value": 1, "severity": "high"})
            break
    tf = {f["key"]: f for f in ((rep.get("trust") or {}).get("factors") or [])}
    ch = [s for s in (tf.get("integrity") or {}).get("signals", []) if s.startswith("Challenges:")]
    if ch:
        out.append({"key": "ch:signals", "label": "Challenge answer signals", "value": len(ch), "severity": "low", "signals": ch})
    return out


def flags(app_row_):
    """Integrity flags from the stored report, each with its review status. Keys are stable so flag_reviews can point
    at them: iv:risk, cert:reused, ch:signals. Flags never change a stage or a score: a person reviews them."""
    out = _flag_list(app_row_.get("report") or {})
    if out:
        with db.conn() as c:
            st = {}
            for r in c.execute("SELECT flag_key, status, note, at FROM flag_reviews WHERE app_id=? ORDER BY id", (app_row_["id"],)):
                st[r["flag_key"]] = r
        for f in out:
            r = st.get(f["key"])
            f["status"] = r["status"] if r else "unreviewed"
            f["note"] = r["note"] if r else None
    return out


def _open_flags(rep, reviewed):
    keys = [f["key"] for f in _flag_list(rep)] if rep else []
    return sum(1 for k in keys if reviewed.get(k) not in ("cleared", "confirmed"))


# ---------------------------------------------------------------- state machine (section 4)
def _offer_status(app_id):
    with db.conn() as c:
        r = c.execute("SELECT status FROM offers WHERE app_id=? ORDER BY at DESC", (app_id,)).fetchone()
    return r["status"] if r else None


def _scorecards_submitted(app_id):
    with db.conn() as c:
        return c.execute("SELECT COUNT(*) AS n FROM scorecards WHERE app_id=? AND status='submitted'", (app_id,)).fetchone()["n"]


def _job_admin(cx, row, spec=None):
    if not cx:
        return False
    if is_admin(cx):
        return True
    spec = spec or job_spec(row["job_id"])
    return any(t.get("user_id") == cx.get("user_id") and t.get("role") == "admin" for t in spec.get("team") or [])


def moves(row, actor_kind="recruiter", cx=None, spec=None, g=None):
    """Every move the table in section 4 knows from this row's stage, with its guard state:
    [{to, ok, why, reason, override, admin_only}]. ok=False with override=True can be forced by the right person
    with a reason. Callers that only need the legal list use allowed()."""
    st = row["stage"]
    spec = spec or job_spec(row["job_id"])
    rep = row.get("report") or {}
    g = g or {}
    out = []

    def add(to, ok=True, why=None, reason=False, override=False, admin_only=False):
        out.append({"to": to, "ok": bool(ok), "why": why if not ok or admin_only else None, "reason": reason,
                    "override": override, "admin_only": admin_only})

    if actor_kind == "learner":
        if st in ACTIVE:
            add("withdrawn")
        return out
    closed = spec["status"] != "open"
    if closed:
        if st in ACTIVE:
            add("not_now", reason=True)
        if actor_kind == "system" and st in ACTIVE:
            add("withdrawn")
        return out
    ai = bool(spec["proof"].get("ai_interview", True))
    iv_done = bool((rep.get("interview") or {}).get("done"))
    revealed = g["revealed"] if "revealed" in g else is_revealed(row["id"])
    if st == "applied":
        add("review")
        add("interview", ok=ai, why="AI interview is off for this job")
    elif st == "review":
        add("interview", ok=ai, why="AI interview is off for this job")
        add("shortlisted", ok=not ai, why="AI interview is on for this job: invite first, or a job admin can waive it",
            reason=ai, override=ai, admin_only=ai)
    elif st == "interview":
        add("shortlisted", ok=iv_done, why="AI interview not finished: waiting for the candidate",
            reason=not iv_done, override=not iv_done, admin_only=not iv_done)
        add("review", reason=True, admin_only=True, why="Moving back needs a job admin")
    elif st == "shortlisted":
        add("panel")
        add("offer", ok=False, why="Skips the panel interview: a job admin can do it with a reason" if revealed else
            "Reveal identity before making an offer", reason=True, override=revealed, admin_only=True)
        add("interview", reason=True, admin_only=True, why="Moving back needs a job admin")
    elif st == "panel":
        n = g["scorecards"] if "scorecards" in g else _scorecards_submitted(row["id"])
        if not revealed:
            add("offer", ok=False, why="Reveal identity before making an offer")
        else:
            add("offer", ok=n > 0, why="No submitted scorecard yet", reason=n == 0, override=n == 0)
        add("shortlisted", reason=True, admin_only=True, why="Moving back needs a job admin")
    elif st == "offer":
        acc = (g["offer"] if "offer" in g else _offer_status(row["id"])) == "accepted"
        add("hired", ok=acc, why="The candidate has not accepted the offer yet")
    elif st == "not_now":
        add("review", reason=True)
    if st in ACTIVE:
        add("not_now", reason=True)
    if actor_kind == "system":
        if st == "applied":
            add("shortlisted", ok=False, override=True, reason=True, why="Seed only")
        if st in ACTIVE:
            add("withdrawn")
        if st in ("withdrawn", "not_now"):
            add("applied", reason=False)
    return out


def allowed(row, actor_kind="recruiter", cx=None, spec=None, g=None):
    """Stages this actor can move the application to right now, without an override."""
    if actor_kind == "recruiter" and not can_move(cx):
        return []
    adm = actor_kind == "system" or _job_admin(cx, row, spec)
    return [m["to"] for m in moves(row, actor_kind, cx, spec, g) if m["ok"] and (adm or not m["admin_only"])]


def blocked(row, cx=None, spec=None, g=None):
    """{stage: why} for moves the recruiter sees but cannot make now (for greyed targets with a tooltip)."""
    if not can_move(cx):
        return {}
    adm = _job_admin(cx, row, spec)
    return {m["to"]: m["why"] for m in moves(row, "recruiter", cx, spec, g) if not m["ok"] or (m["admin_only"] and not adm)}


def _actor(actor):
    if actor == "system" or actor is None:
        return "system", "system", None
    if isinstance(actor, dict) and actor.get("org_id"):
        return "recruiter", actor["user_id"], actor
    if isinstance(actor, dict) and actor.get("learner_id"):
        return "learner", actor["learner_id"], actor
    raise Bad("unknown actor")


STAGE_MSG = {
    "applied": ("Applied to {job_title}", "Your application is in and 5 checks are done: resume, skills, projects, certificates and interview. "
                "Open it to see your proof report and what raises your score.", "prove"),
    "review": ("{org} is reviewing your proof", "A person at {org} is looking at your proof for {job_title}.", None),
    "interview": ("You are invited to an AI interview", "{org} invites you to an 8 minute AI interview for {job_title}. Take it when you are ready.",
                  "start_interview"),
    "shortlisted": ("You are shortlisted", "{org} shortlisted you for {job_title}.", None),
    "panel": ("Next: an interview with the team", "{org} wants to talk to you about {job_title}. You will get times to pick.", None),
    "offer": ("You have an offer", "{org} sent you an offer for {job_title}. Open it to accept or decline.", "answer_offer"),
    "hired": ("You are hired", "Congratulations. {org} confirmed your hire for {job_title}.", None),
    "not_now": ("Not selected this time", "{org} did not select you for {job_title} this time. Your feedback and a learning path are ready.",
                "open_path"),
    "withdrawn": ("You withdrew", "You withdrew your application for {job_title}.", None),
}
RENDER = None   # optional hook set by the comms package: fn(template_key, lang, vars) -> (title, body) or None
ON_MESSAGE = []  # fns(msg) after a learner message is stored (notify.py mirrors it to email / WhatsApp / SMS)
LISTENERS = []   # fns(event, data) for hiring events (ats.py webhooks): application.created, application.stage_changed, offer.created


def emit(event, **data):
    """Tell listeners about a hiring event. A failing listener never breaks the request."""
    for fn in list(LISTENERS):
        try:
            fn(event, data)
        except Exception:
            import logging
            logging.getLogger("hire").exception("listener failed for %s", event)


def _job_brief(job_id):
    with db.conn() as c:
        r = c.execute("SELECT id, title, org, location, recruiter_id FROM jobs WHERE id=?", (job_id,)).fetchone()
    return dict(r) if r else {"id": job_id, "title": "this job", "org": "", "location": "", "recruiter_id": None}


def transition(actor, app_id, to, reason_code=None, note="", override=False, at=None, notify=True):
    """The only writer of applications.stage. actor = cx (recruiter), {"learner_id": ...} or "system".
    Checks the table in section 4; 409 Conflict {detail, allowed} on an illegal move. Writes app_events, the legacy
    report.history, audit_log and one learner message. Returns the fresh app row."""
    kind, actor_id, cx = _actor(actor)
    row = can_app(cx, app_id) if kind == "recruiter" else app_row(app_id)
    if kind == "learner" and row["learner_id"] != actor_id:
        raise Forbidden("This is not your application")
    if to not in STAGES:
        raise Bad("unknown stage")
    st = row["stage"]
    spec = job_spec(row["job_id"])
    legal = allowed(row, kind, cx, spec)
    if to == st:
        raise Conflict(f"Already in {LABELS[st]['recruiter']}", allowed=legal)
    if kind == "recruiter" and not can_move(cx):
        raise Forbidden("Your team role cannot move applicants")
    ms = {m["to"]: m for m in moves(row, kind, cx, spec)}
    m = ms.get(to)
    if not m:
        raise Conflict(f"Cannot move from {LABELS[st]['recruiter']} to {LABELS[to]['recruiter']}", allowed=legal)
    adm = kind == "system" or _job_admin(cx, row, spec)
    if m["admin_only"] and not adm:
        raise Conflict(m["why"] or "Only a job admin can make this move", allowed=legal)
    if not m["ok"]:
        if not (override and m["override"]):
            raise Conflict(m["why"] or "Not allowed now", allowed=legal, can_override=bool(m["override"]))
    needs_reason = m["reason"] or (override and not m["ok"])
    reason_code = (reason_code or "").strip() or None
    if to == "not_now" and kind != "learner" and reason_code not in REJECT_REASONS:
        raise Bad("Pick a reason code", reasons=REJECT_REASONS)
    if needs_reason and not reason_code and len((note or "").strip()) < 3:
        raise Bad("A reason is needed for this move")
    ts = at or now()
    rep = row["report"]
    rep.setdefault("history", []).append({"at": ts, "from": st, "stage": to, "by": "candidate" if kind == "learner" else actor_id, "reason": reason_code})
    with db.conn() as c:
        c.execute("UPDATE applications SET stage=?, report_json=?, updated_at=? WHERE id=?", (to, db.dumps(rep), ts, app_id))
        c.execute("INSERT INTO app_events(app_id,job_id,org_id,cycle,from_stage,to_stage,reason_code,note,actor_kind,actor_id,override,at)"
                  " VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",
                  (app_id, row["job_id"], row["org_id"], row["cycle"], st, to, reason_code, (note or "")[:500], kind, actor_id,
                   1 if (override and not m["ok"]) else 0, ts))
    audit(cx if kind == "recruiter" else None, "app.stage", job_id=row["job_id"], app_id=app_id, org_id=row["org_id"],
          detail={"from": st, "to": to, "reason_code": reason_code, "override": bool(override and not m["ok"]), "by": kind}, at=ts)
    emit("application.stage_changed", app_id=app_id, org_id=row["org_id"], job_id=row["job_id"], learner_id=row["learner_id"],
         from_stage=st, to_stage=to, reason_code=reason_code, actor_kind=kind, at=ts)
    job = _job_brief(row["job_id"])
    o = org(row["org_id"]) if row["org_id"] else {"name": job.get("org") or ""}
    if notify:
        title, body, act = STAGE_MSG[to]
        v = {"org": o["name"], "job_title": job["title"]}
        notify_learner(row["learner_id"], org_id=row["org_id"], app_id=app_id, job_id=row["job_id"], kind="stage",
                       template_key="stage." + to, title=title.format(**v), body=body.format(**v),
                       action={"type": act, "ref": app_id} if act else None, vars=v, at=ts)
    if kind == "learner" and job.get("recruiter_id"):
        notify_user(job["recruiter_id"], "stage", f"{alias(row['org_id'], row['learner_id'])} {LABELS[to]['recruiter'].lower()}: "
                    f"{job['title']}", f"/r/applicant?id={app_id}", at=ts)
    return app_row(app_id)


def reapply_ok(row, at=None):
    """Re-apply after withdrawn / not_now: at least 7 days since the last decision, or new proof since then."""
    with db.conn() as c:
        e = c.execute("SELECT at FROM app_events WHERE app_id=? AND to_stage IN ('not_now','withdrawn') ORDER BY at DESC", (row["id"],)).fetchone()
        last = e["at"] if e else row.get("updated_at")
        newp = c.execute("SELECT 1 FROM evidence WHERE learner_id=? AND created_at>?", (row["learner_id"], last)).fetchone()
    if newp or days_between(last, at) >= REAPPLY_DAYS:
        return True, None
    return False, f"You can apply again {REAPPLY_DAYS} days after the decision, or sooner once you prove a skill again."


# ---------------------------------------------------------------- audit and notifications
def audit(cx, action, *, job_id=None, app_id=None, subject=None, detail=None, org_id=None, at=None):
    if not org_id:
        if cx:
            org_id = cx["org_id"]
        elif job_id:
            org_id = job_org(job_id)
    if subject is None and app_id:
        with db.conn() as c:
            r = c.execute("SELECT learner_id FROM applications WHERE id=?", (app_id,)).fetchone()
        subject = alias(org_id, r["learner_id"]) if r and org_id else app_id
    with db.conn() as c:
        c.execute("INSERT INTO audit_log(org_id,actor_id,actor_name,action,job_id,app_id,subject,detail_json,at) VALUES(?,?,?,?,?,?,?,?,?)",
                  (org_id, cx["user_id"] if cx else "system", (cx.get("name") or cx.get("handle")) if cx else "System", action, job_id,
                   app_id, subject, db.dumps(detail or {}), at or now()))


def notify_user(user_id, kind, text, link, at=None):
    with db.conn() as c:
        c.execute("INSERT INTO notifications(user_id,kind,text,link,read,at) VALUES(?,?,?,?,?,?)", (user_id, kind, text[:300], link, 0, at or now()))


def notify_learner(learner_id, *, org_id, app_id=None, kind, title, body, action=None, template_key=None, lang=None,
                   job_id=None, sender_kind="system", sender_id=None, channel="in_app", vars=None, at=None, event_key=None):
    """One in-app message to the learner. Returns the message id. If the comms package set RENDER, the template
    text in the learner's language replaces the default English title and body."""
    if not lang:
        with db.conn() as c:
            r = c.execute("SELECT lang FROM learners WHERE id=?", (learner_id,)).fetchone()
        lang = (r["lang"] if r else None) or "en"
    if RENDER and template_key:
        try:
            got = RENDER(template_key, lang, {**(vars or {}), "org_id": org_id, "app_id": app_id})
            if got:
                title, body = got
        except Exception:
            pass
    if job_id is None and app_id:
        with db.conn() as c:
            r = c.execute("SELECT job_id FROM applications WHERE id=?", (app_id,)).fetchone()
        job_id = r["job_id"] if r else None
    act = dict(action or {})
    if vars:
        act["vars"] = vars
    with db.conn() as c:
        cur = c.execute("INSERT INTO messages(org_id,job_id,app_id,learner_id,sender_kind,sender_id,channel,template_key,kind,title,body,lang,"
                        "action_json,status,at,read_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)" + (" RETURNING id" if db.is_pg() else ""),
                        (org_id, job_id, app_id, learner_id, sender_kind, sender_id, channel, template_key, kind, title[:200], body[:4000],
                         lang, db.dumps(act) if act else None, "sent", at or now(), None))
        mid = cur.fetchone()["id"] if db.is_pg() else cur.lastrowid
    for fn in list(ON_MESSAGE):
        try:
            fn({"id": mid, "learner_id": learner_id, "org_id": org_id, "app_id": app_id, "job_id": job_id, "kind": kind, "title": title,
                "body": body, "lang": lang, "key": event_key or template_key, "action": act, "channel": channel, "at": at})
        except Exception:
            import logging
            logging.getLogger("hire").exception("message hook failed")
    return mid


# ---------------------------------------------------------------- serializers
def _lite_trust(t):
    if not t:
        return {"score": None, "band": None, "coverage": 0, "of": 5}
    return {"score": t.get("score"), "band": t.get("band"), "coverage": t.get("coverage"), "of": t.get("of")}


def recruiter_list(rows, cx, full=False, job_title=False):
    """Serialize many applications for a recruiter with a fixed number of queries (board, list, home).
    Blind: unrevealed rows carry the alias only, never learner_id, display name, handle or links."""
    if not rows:
        return []
    ids = [r["id"] for r in rows]
    ph = ",".join("?" * len(ids))
    job_ids = list(dict.fromkeys(r["job_id"] for r in rows))
    jph = ",".join("?" * len(job_ids))
    with db.conn() as c:
        rev = {r["app_id"] for r in c.execute(f"SELECT DISTINCT app_id FROM reveals WHERE app_id IN ({ph})", ids)}
        since = {}
        for r in c.execute(f"SELECT app_id, MAX(at) AS at FROM app_events WHERE app_id IN ({ph}) GROUP BY app_id", ids):
            since[r["app_id"]] = r["at"]
        snaps = {}
        for r in c.execute(f"SELECT app_id, cycle, source FROM app_snapshots WHERE app_id IN ({ph}) ORDER BY cycle, id", ids):
            snaps[r["app_id"]] = (r["cycle"], r["source"])
        unread = {r["app_id"]: r["n"] for r in c.execute(
            f"SELECT app_id, COUNT(*) AS n FROM messages WHERE app_id IN ({ph}) AND sender_kind='learner' AND status='sent' GROUP BY app_id", ids)}
        sc = {}
        for r in c.execute(f"SELECT app_id, status, COUNT(*) AS n FROM scorecards WHERE app_id IN ({ph}) GROUP BY app_id, status", ids):
            d = sc.setdefault(r["app_id"], {"submitted": 0, "assigned": 0})
            d["assigned"] += r["n"]
            if r["status"] == "submitted":
                d["submitted"] += r["n"]
        adj = {r["app_id"] for r in c.execute(f"SELECT DISTINCT app_id FROM score_overrides WHERE active=1 AND app_id IN ({ph})", ids)}
        frev = {}
        for r in c.execute(f"SELECT app_id, flag_key, status FROM flag_reviews WHERE app_id IN ({ph}) ORDER BY id", ids):
            frev.setdefault(r["app_id"], {})[r["flag_key"]] = r["status"]
        ivl = {r["app_id"] for r in c.execute(f"SELECT DISTINCT app_id FROM app_interviews WHERE app_id IN ({ph})", ids)}
        offers = {}
        for r in c.execute(f"SELECT app_id, status FROM offers WHERE app_id IN ({ph}) ORDER BY at", ids):
            offers[r["app_id"]] = r["status"]
        allrep = {}   # every application of these jobs, for ranks (stored reports, no re-screen)
        for r in c.execute(f"SELECT id, job_id, report_json FROM applications WHERE job_id IN ({jph})", job_ids):
            rep = db.loads(r["report_json"]) or {}
            allrep.setdefault(r["job_id"], []).append((r["id"], rep.get("proof_score") or 0, (rep.get("keyword") or {}).get("score") or 0))
        titles = {r["id"]: r["title"] for r in c.execute(f"SELECT id, title FROM jobs WHERE id IN ({jph})", job_ids)}
    ranks = {}
    for jid, xs in allrep.items():
        for i, (aid, _, _) in enumerate(sorted(xs, key=lambda x: (-x[1], x[0]))):
            ranks.setdefault(aid, {})["proof"] = i + 1
        for i, (aid, _, _) in enumerate(sorted(xs, key=lambda x: (-x[2], x[0]))):
            ranks.setdefault(aid, {})["keyword"] = i + 1
    specs = {j: job_spec(j) for j in job_ids}
    org_ids = {r.get("org_id") or specs[r["job_id"]]["org_id"] for r in rows}
    al = {}
    for o in org_ids:
        al[o] = aliases(o, [r["learner_id"] for r in rows if (r.get("org_id") or specs[r["job_id"]]["org_id"]) == o])
    nm = names([r["learner_id"] for r in rows if r["id"] in rev])
    out = []
    for r in rows:
        spec = specs[r["job_id"]]
        oid = r.get("org_id") or spec["org_id"]
        rep = r.get("report") or {}
        rows_ = (rep.get("skills") or {}).get("rows") or []
        must = [x for x in rows_ if x.get("must")]
        iv = rep.get("interview") or {}
        items = (rep.get("projects") or {}).get("items") or []
        best = max(items, key=lambda x: x.get("score") or 0) if items else None
        certs = (rep.get("certificates") or {}).get("items") or []
        cyc, src = snaps.get(r["id"], (1, "feed"))
        st_since = since.get(r["id"]) or r.get("created_at")
        g = {"revealed": r["id"] in rev, "scorecards": (sc.get(r["id"]) or {}).get("submitted", 0), "offer": offers.get(r["id"])}
        r2 = {**r, "cycle": cyc, "org_id": oid}
        lite = {"id": r["id"], "job_id": r["job_id"], "alias": al[oid].get(r["learner_id"]), "revealed": r["id"] in rev,
                "name": nm.get(r["learner_id"]) if r["id"] in rev else None, "stage": r["stage"], "cycle": cyc,
                "applied_at": r.get("created_at"), "stage_since": st_since, "days_in_stage": days_between(st_since), "source": src or "feed",
                "proof": rep.get("proof_score"), "trust": _lite_trust(rep.get("trust")), "keyword": (rep.get("keyword") or {}).get("score"),
                "recommendation": rep.get("recommendation"),
                "skills_met": sum(1 for x in rows_ if x.get("status") == "met"), "skills_total": len(rows_),
                "must_met": sum(1 for x in must if x.get("status") == "met"), "must_total": len(must),
                "top_skills": [{"skill_id": x["skill_id"], "name": x.get("name"), "level": x.get("proven_level"), "need": x.get("min_level")}
                               for x in sorted([x for x in rows_ if x.get("status") == "met"], key=lambda x: -(x.get("proven_level") or 0))[:3]],
                "interview": {"invited": r["stage"] in ("interview", "shortlisted", "panel", "offer", "hired") or r["id"] in ivl,
                              "done": bool(iv.get("done")), "score": iv.get("score") if iv.get("done") else None,
                              "risk": iv.get("risk") if iv.get("done") else None},
                "project_band": best.get("band") if best else None,
                "certs_ok": sum(1 for x in certs if x.get("band") == "verified"), "certs": len(certs),
                "flags_open": _open_flags(rep, frev.get(r["id"], {})), "unread": unread.get(r["id"], 0),
                "scorecards": sc.get(r["id"], {"submitted": 0, "assigned": 0}),
                "proof_rank": (ranks.get(r["id"]) or {}).get("proof"), "keyword_rank": (ranks.get(r["id"]) or {}).get("keyword"),
                "adjusted": r["id"] in adj, "offer": offers.get(r["id"]),
                "allowed": allowed(r2, "recruiter", cx, spec, g), "blocked": blocked(r2, cx, spec, g),
                "read_only": spec["status"] != "open" or r["stage"] in TERMINAL}
        if job_title:
            lite["job_title"] = titles.get(r["job_id"])
        if full:
            lite.update({"job_title": titles.get(r["job_id"]), "why": rep.get("why", []), "next_steps": rep.get("next_steps", []),
                         "steps": rep.get("steps", []), "must": rep.get("must"),
                         "skills": [{k: x.get(k) for k in ("skill_id", "name", "min_level", "proven_level", "status", "weight", "must")} for x in rows_],
                         "keyword_detail": {"matched": (rep.get("keyword") or {}).get("matched", []),
                                            "missing": (rep.get("keyword") or {}).get("missing", [])},
                         "flags": flags(r), "screened_at": rep.get("at")})
        out.append(lite)
    return out


def recruiter_view(app_row_, cx, full=False):
    """The only applicant serializer for recruiters (lite shape, section 6.3). full=True adds report detail."""
    return recruiter_list([app_row_], cx, full=full)[0]


def _learner_trust(t):
    if not t:
        return None
    return {"score": t.get("score"), "band": t.get("band"), "coverage": t.get("coverage"), "of": t.get("of"),
            "factors": [{k: f.get(k) for k in ("key", "name", "points", "max", "reason")} for f in t.get("factors") or []],
            "note": t.get("note"), "formula": t.get("formula")}


def learner_view(app_row_):
    """Whitelist for the learner: their own application, no rank, no internal notes, scores or signals of others."""
    r = app_row_
    rep = r.get("report") or {}
    job = _job_brief(r["job_id"])
    sk = rep.get("skills") or {}
    pr = rep.get("projects") or {}
    ce = rep.get("certificates") or {}
    iv = rep.get("interview") or {}
    kw = rep.get("keyword") or {}
    return {"id": r["id"], "job": {"id": job["id"], "title": job["title"], "org": job["org"], "location": job["location"]},
            "stage": r["stage"], "label": LABELS.get(r["stage"], {}).get("learner", r["stage"]), "cycle": r.get("cycle") or cycle_of(r["id"]),
            "applied_at": r.get("created_at"), "updated_at": r.get("updated_at"), "revealed": is_revealed(r["id"]),
            "report": {"proof_score": rep.get("proof_score"), "recommendation": rep.get("recommendation"), "why": rep.get("why", []),
                       "next_steps": rep.get("next_steps", []), "steps": rep.get("steps", []), "has_resume": rep.get("has_resume"),
                       "keyword": {"score": kw.get("score"), "matched": kw.get("matched", []), "missing": kw.get("missing", [])},
                       "skills": {"score": sk.get("score"), "rows": [{k: x.get(k) for k in ("skill_id", "name", "min_level", "proven_level",
                                                                                         "status", "fix", "must", "claimed")} for x in sk.get("rows", [])]},
                       "projects": {"score": pr.get("score"), "fix": pr.get("fix"),
                                    "items": [{k: x.get(k) for k in ("kind", "band", "score", "defense", "status", "relevant",
                                                                                                  "checks")} for x in pr.get("items", [])]},
                       "certificates": {"score": ce.get("score"), "fix": ce.get("fix"),
                                        "items": [{k: x.get(k) for k in ("kind", "title", "band", "score", "issuer", "checks")} for x in ce.get("items", [])]},
                       "interview": {"done": iv.get("done"), "score": iv.get("score"), "risk": iv.get("risk"), "fix": iv.get("fix")},
                       "trust": _learner_trust(rep.get("trust")), "at": rep.get("at")}}


# ---------------------------------------------------------------- overrides (5.19)
def effective_report(app_row_):
    """The stored report with active overrides applied. Originals stay: each change is listed in `adjusted`.
    Targets: "skill:S05" (proven level), "component:projects|skills|certificates|interview" (0..100), "interview:turn:N" (listed only)."""
    import copy
    rep = copy.deepcopy(app_row_.get("report") or {})
    with db.conn() as c:
        ov = [dict(r) for r in c.execute("SELECT o.*, m.display_name, u.handle FROM score_overrides o LEFT JOIN org_members m ON m.user_id=o.by_user "
                                         "LEFT JOIN users u ON u.id=o.by_user WHERE o.app_id=? AND o.active=1 ORDER BY o.id", (app_row_["id"],))]
    adjusted = []
    if not ov:
        rep["adjusted"] = []
        return rep
    rows = (rep.get("skills") or {}).get("rows") or []
    for o in ov:
        t = o["target"] or ""
        adjusted.append({"id": o["id"], "target": t, "from": o["from_value"], "to": o["to_value"], "reason": o["reason"],
                         "by": o["display_name"] or o["handle"], "at": o["at"]})
        if t.startswith("skill:"):
            for x in rows:
                if x["skill_id"] == t[6:]:
                    x["original_level"] = x.get("proven_level")
                    x["proven_level"] = int(o["to_value"]) if o["to_value"] is not None else None
                    have, need = x["proven_level"], x.get("min_level") or 0
                    x["status"] = "met" if have is not None and have >= need else "below" if have is not None else "unproven"
                    x["adjusted"] = True
        elif t.startswith("component:"):
            comp = t[10:]
            if isinstance(rep.get(comp), dict):
                rep[comp]["original_score"] = rep[comp].get("score")
                rep[comp]["score"] = round(o["to_value"])
                rep[comp]["adjusted"] = True
    if rows and not (rep.get("skills") or {}).get("adjusted"):
        wsum = sum(x.get("weight") or 3 for x in rows) or 1
        pts = sum((x.get("weight") or 3) * (1 if x["status"] == "met" else ((x.get("proven_level") or 0) / max(1, x.get("min_level") or 1) * .7))
                  for x in rows)
        rep["skills"]["original_score"] = rep["skills"].get("score")
        rep["skills"]["score"] = round(100 * pts / wsum)
    w = job_spec(app_row_["job_id"])["weights"]
    rep["original_proof_score"] = rep.get("proof_score")
    rep["proof_score"] = round(sum((rep.get(k) or {}).get("score", 0) * w[k] for k in w) / 100)
    rep["adjusted"] = adjusted
    return rep


# ---------------------------------------------------------------- learners: who may see what (5.3, 5.13, 5.14)
def demographics(learner_id):
    """Group attributes for aggregates only. Import allowed only in hire/insights.py and hire/jobspec.py."""
    with db.conn() as c:
        r = c.execute("SELECT lang, device, connectivity, meta_json FROM learners WHERE id=?", (learner_id,)).fetchone()
    if not r:
        return {}
    m = db.loads(r["meta_json"]) or {}
    return {"tier": m.get("college_tier") or "Not given", "gender": m.get("gender") or "Not given", "lang": r["lang"] or "en",
            "device": r["device"] or "Not given", "connectivity": r["connectivity"] or "Not given"}


def consented(learner_id, purpose):
    with db.conn() as c:
        r = c.execute("SELECT granted FROM consents WHERE learner_id=? AND purpose=? ORDER BY id DESC", (learner_id, purpose)).fetchone()
    return bool(r and r["granted"])


def set_consent(learner_id, purpose, granted, at=None):
    with db.conn() as c:
        c.execute("INSERT INTO consents(learner_id,purpose,granted,at) VALUES(?,?,?,?)", (learner_id, purpose, 1 if granted else 0, at or now()))


def institution_of(learner_id):
    with db.conn() as c:
        r = c.execute("SELECT org_id FROM learner_institution WHERE learner_id=?", (learner_id,)).fetchone()
    return r["org_id"] if r else None


def institution_students(org_id, consent=True):
    with db.conn() as c:
        lids = [r["learner_id"] for r in c.execute("SELECT learner_id FROM learner_institution WHERE org_id=? ORDER BY learner_id", (org_id,))]
    return [x for x in lids if consented(x, "share_institution")] if consent else lids


def has_application(org_id, learner_id, revealed_only=False):
    with db.conn() as c:
        ids = [r["id"] for r in c.execute("SELECT a.id, a.job_id FROM applications a WHERE a.learner_id=?", (learner_id,))
               if job_org(r["job_id"]) == org_id]
    if not ids:
        return False
    return bool(revealed_ids(ids)) if revealed_only else True


def in_pool(org_id, learner_id):
    with db.conn() as c:
        return bool(c.execute("SELECT 1 FROM pool_members p JOIN pools o ON o.id=p.pool_id WHERE o.org_id=? AND p.learner_id=?",
                              (org_id, learner_id)).fetchone())


def can_see_learner(user, learner_id):
    """5.3: raw learner data by id. The learner themself; a recruiter whose org has a REVEALED application from them;
    their own institution when they consented (share_institution). Anonymous practice learners (no account, not mock
    data) have no identity to protect and stay open. Everyone else: no."""
    with db.conn() as c:
        L = c.execute("SELECT is_mock FROM learners WHERE id=?", (learner_id,)).fetchone()
        acct = c.execute("SELECT 1 FROM users WHERE learner_id=?", (learner_id,)).fetchone()
    if not L:
        return True   # let the route answer 404
    if not L["is_mock"] and not acct:
        return True
    if not user:
        return False
    if user.get("role") == "learner":
        return user.get("learner_id") == learner_id
    if user.get("role") == "recruiter":
        cx = context(user)
        if cx["org_kind"] == "institution" and institution_of(learner_id) == cx["org_id"] and consented(learner_id, "share_institution"):
            return True
        return has_application(cx["org_id"], learner_id, revealed_only=True)
    return False


def resolve_learner(cx, ref):
    """Recruiter routes accept an alias (K-...) or an application id; raw learner ids only for the cell's own students."""
    ref = (ref or "").strip()
    if ref.upper().startswith("K-"):
        return learner_of(cx["org_id"], ref)
    if ref.startswith("app_"):
        return can_app(cx, ref)["learner_id"]
    if cx.get("org_kind") == "institution" and institution_of(ref) == cx["org_id"]:
        return ref
    raise NotFound("unknown candidate: use the alias")


def new_id(prefix):
    return prefix + "_" + uuid.uuid4().hex[:10]


def skill_name(sid):
    return data.skills().get(sid, {}).get("name", sid)
