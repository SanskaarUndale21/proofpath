"""Accounts: Supabase sign-in onboarding, org invite codes, consent records and DPDP data rights.

Routes (all under /api):
  GET  /auth/config               which sign-in methods are on (no secrets)
  GET  /auth/session              who the bearer is; for a new Supabase identity: needs_onboarding
  POST /auth/onboard              first sign-in: role, name, language, target job / organisation
  POST /auth/logout               ends a demo token (Supabase sessions end in the browser)
  GET  /auth/invite/{code}        preview of an organisation invite code
  GET/POST /org/invites, DELETE /org/invites/{code}   org admins manage invite codes
  GET/POST /me/consents           consent records (what, version, when)
  GET  /me/export                 every row stored about the caller, as JSON
  POST /me/delete                 delete the account (learner data deleted, org audit entries anonymised)
"""
import hashlib
import logging
import re
import secrets
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, Header, HTTPException
from pydantic import BaseModel, Field

from . import auth, config, data, db, items, supa

log = logging.getLogger("proofpath.accounts")
router = APIRouter(prefix="/api")

CONSENT_PURPOSES = ("terms", "privacy", "interview_camera", "interview_mic", "face_template", "proctoring")
TERMS_VERSION = "2026-12"
DELETED = "deleted"


# ---------------------------------------------------------------- sign-in state
@router.get("/auth/config")
def auth_config():
    return {"supabase": supa.enabled(), "demo_login": config.DEMO_LOGIN, "pin_signup": config.PIN_SIGNUP,
            "terms_version": TERMS_VERSION}


@router.get("/auth/session")
def session(authorization: str = Header(default="")):
    tok = auth.bearer(authorization)
    if not tok:
        raise HTTPException(401, "login required")
    if supa.looks_like_jwt(tok):
        ident = auth.identity_from_token(tok)
        if not ident:
            raise HTTPException(401, "login required")
        u = auth.user_for_identity(ident)
        if u:
            with db.conn() as c:
                c.execute("UPDATE auth_identities SET last_seen_at=? WHERE id=?", (db.now(), "supabase:" + ident["sub"]))
        return {"user": u, "needs_onboarding": not u, "method": ident["provider"],
                "identity": {"email": ident["email"], "name": ident["name"], "provider": ident["provider"],
                             "role": ident.get("role") if ident.get("role") in ("learner", "recruiter", "institution") else "",
                             "lang": ident.get("lang") if ident.get("lang") in items.LANGS else ""}}
    u = auth.user_from_token(tok)
    if not u:
        raise HTTPException(401, "login required")
    return {"user": u, "needs_onboarding": False, "method": "demo", "identity": None}


@router.post("/auth/logout")
def logout(authorization: str = Header(default="")):
    auth.logout(auth.bearer(authorization))
    return {"ok": True}


# ---------------------------------------------------------------- onboarding
class Onboard(BaseModel):
    role: str = Field(pattern="^(learner|recruiter|institution)$")
    display_name: str = Field(min_length=1, max_length=60)
    lang: str = "en"
    target_role: str | None = None
    weekly_hours: int = Field(default=6, ge=1, le=60)
    connectivity: str = "patchy"
    org_name: str | None = Field(default=None, max_length=80)
    invite_code: str | None = Field(default=None, max_length=24)
    accept_terms: bool = False


def _handle_for(email, name):
    base = re.sub(r"[^a-z0-9_.-]", "", (email.split("@")[0] if email else name or "").lower())[:20] or "user"
    if len(base) < 3:
        base = (base + "user")[:8]
    with db.conn() as c:
        for i in range(30):
            h = base if i == 0 else f"{base}{secrets.randbelow(9000) + 1000}"
            if h not in auth.demo_handles() and not c.execute("SELECT 1 FROM users WHERE handle=?", (h,)).fetchone():
                return h
    return "user" + secrets.token_hex(5)


def _invite(code):
    code = (code or "").strip().upper()
    with db.conn() as c:
        r = c.execute("SELECT i.*, o.name AS org_name, o.kind AS org_kind FROM org_invites i JOIN orgs o ON o.id=i.org_id "
                      "WHERE i.code=?", (code,)).fetchone()
    if not r:
        raise HTTPException(404, "invite code not found")
    r = dict(r)
    if r["revoked"] or (r["expires_at"] and r["expires_at"] < db.now()) or (r["max_uses"] and r["uses"] >= r["max_uses"]):
        raise HTTPException(410, "invite code has expired")
    return r


@router.get("/auth/invite/{code}")
def invite_preview(code: str):
    r = _invite(code)
    return {"org_name": r["org_name"], "org_kind": r["org_kind"], "team_role": r["team_role"]}


@router.post("/auth/onboard")
def onboard(b: Onboard, authorization: str = Header(default="")):
    from .hire import core
    ident = auth.identity_from_token(auth.bearer(authorization))
    if not ident:
        raise HTTPException(401, "sign in first")
    if auth.user_for_identity(ident):
        raise HTTPException(409, "account already set up")
    if not b.accept_terms:
        raise HTTPException(400, "please accept the terms and privacy notice")
    lang = b.lang if b.lang in items.LANGS else "en"
    name = b.display_name.strip()
    handle = _handle_for(ident["email"], name)
    learner_id, org_name, inv = None, None, None
    if b.role == "learner":
        role_id = b.target_role or "J01"
        if role_id not in data.roles():
            raise HTTPException(400, "unknown role")
        learner_id = "u_" + secrets.token_hex(5)
        conn_kind = b.connectivity if b.connectivity in ("stable", "patchy", "daily data limit") else "patchy"
        with db.conn() as c:
            c.execute("INSERT INTO learners(id,display_name,lang,target_role,weekly_hours,connectivity,device,is_mock,meta_json,created_at)"
                      " VALUES(?,?,?,?,?,?,?,?,?,?)",
                      (learner_id, name, lang, role_id, b.weekly_hours, conn_kind, "smartphone", 0, "{}", db.now()))
    else:
        if b.invite_code:
            inv = _invite(b.invite_code)
            org_name = inv["org_name"]
        elif b.org_name and len(b.org_name.strip()) >= 2:
            org_name = b.org_name.strip()
        else:
            raise HTTPException(400, "enter your organisation name or an invite code")
    uid = auth.create_user("learner" if b.role == "learner" else "recruiter", handle, None, learner_id, org_name)
    with db.conn() as c:
        c.execute("INSERT INTO auth_identities(id,provider,subject,user_id,email,created_at,last_seen_at) VALUES(?,?,?,?,?,?,?)",
                  ("supabase:" + ident["sub"], "supabase", ident["sub"], uid, ident["email"], db.now(), db.now()))
    if b.role != "learner":
        if inv:
            core.add_member(uid, inv["org_id"], inv["team_role"], name)
            with db.conn() as c:
                c.execute("UPDATE org_invites SET uses=uses+1 WHERE code=?", (inv["code"],))
        else:
            kind = "institution" if b.role == "institution" else "employer"
            oid = core.ensure_org(core.new_id("org"), org_name, kind)
            core.add_member(uid, oid, "tpo" if kind == "institution" else "admin", name)
    for p in ("terms", "privacy"):
        record_consent(uid, learner_id, p, TERMS_VERSION, True, {"via": "onboarding"})
    return {"user": auth.public({"id": uid, "role": "learner" if b.role == "learner" else "recruiter", "handle": handle,
                                 "learner_id": learner_id, "org": org_name})}


# ---------------------------------------------------------------- org invite codes
class InviteIn(BaseModel):
    team_role: str = "recruiter"
    max_uses: int = Field(default=10, ge=1, le=200)
    days: int = Field(default=14, ge=1, le=90)


def _admin_cx(authorization):
    from .hire import core
    cx = core.member(authorization)
    if not core.is_admin(cx):
        raise HTTPException(403, "Only an admin can manage invite codes")
    return cx


@router.get("/org/invites")
def invites(authorization: str = Header(default="")):
    cx = _admin_cx(authorization)
    with db.conn() as c:
        rows = [dict(r) for r in c.execute("SELECT code, team_role, max_uses, uses, expires_at, revoked, created_at FROM org_invites "
                                           "WHERE org_id=? ORDER BY created_at DESC", (cx["org_id"],))]
    from .hire.team import _roles_for
    return {"items": rows, "roles": _roles_for(cx), "org": {"name": cx["org_name"], "kind": cx["org_kind"]}}


@router.post("/org/invites")
def invite_create(b: InviteIn, authorization: str = Header(default="")):
    from .hire.team import _roles_for
    cx = _admin_cx(authorization)
    if b.team_role not in _roles_for(cx):
        raise HTTPException(400, "pick a role")
    alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
    code = "".join(secrets.choice(alphabet) for _ in range(4)) + "-" + "".join(secrets.choice(alphabet) for _ in range(4))
    exp = (datetime.now(timezone.utc) + timedelta(days=b.days)).strftime("%Y-%m-%dT%H:%M:%S.000Z")
    with db.conn() as c:
        c.execute("INSERT INTO org_invites(code,org_id,team_role,created_by,max_uses,uses,expires_at,revoked,created_at) "
                  "VALUES(?,?,?,?,?,?,?,?,?)", (code, cx["org_id"], b.team_role, cx["user_id"], b.max_uses, 0, exp, 0, db.now()))
    from .hire import core
    core.audit(cx, "team.invite_code", subject=code, detail={"team_role": b.team_role, "max_uses": b.max_uses})
    return {"code": code, "team_role": b.team_role, "max_uses": b.max_uses, "uses": 0, "expires_at": exp, "revoked": 0}


@router.delete("/org/invites/{code}")
def invite_revoke(code: str, authorization: str = Header(default="")):
    cx = _admin_cx(authorization)
    with db.conn() as c:
        c.execute("UPDATE org_invites SET revoked=1 WHERE code=? AND org_id=?", (code.upper(), cx["org_id"]))
    return {"ok": True}


# ---------------------------------------------------------------- consent records
def record_consent(user_id, learner_id, purpose, version, granted, meta=None, text=None):
    with db.conn() as c:
        c.execute("INSERT INTO consent_records(user_id,learner_id,purpose,version,granted,text_hash,meta_json,at) VALUES(?,?,?,?,?,?,?,?)",
                  (user_id, learner_id, purpose, version, 1 if granted else 0,
                   hashlib.sha256(text.encode()).hexdigest() if text else None, db.dumps(meta or {}), db.now()))


class ConsentIn(BaseModel):
    purpose: str
    version: str = Field(default="1", max_length=20)
    granted: bool = True
    text: str | None = Field(default=None, max_length=2000)
    context: str | None = Field(default=None, max_length=40)


@router.post("/me/consents")
def consent_add(b: ConsentIn, u=Depends(auth.current_user)):
    if b.purpose not in CONSENT_PURPOSES:
        raise HTTPException(400, "unknown purpose")
    record_consent(u["id"], u.get("learner_id"), b.purpose, b.version, b.granted, {"context": b.context} if b.context else None, b.text)
    return consents(u)


@router.get("/me/consents")
def consents(u=Depends(auth.current_user)):
    with db.conn() as c:
        rows = [dict(r) for r in c.execute("SELECT purpose, version, granted, meta_json, at FROM consent_records WHERE user_id=? "
                                           "ORDER BY id DESC", (u["id"],))]
    latest = {}
    for r in rows:
        latest.setdefault(r["purpose"], {"version": r["version"], "granted": bool(r["granted"]), "at": r["at"]})
    return {"latest": latest, "history": [{**{k: r[k] for k in ("purpose", "version", "at")}, "granted": bool(r["granted"]),
                                           "meta": db.loads(r["meta_json"])} for r in rows]}


# ---------------------------------------------------------------- export and delete
def _tables(c):
    if db.is_pg():
        return {r["table_name"] for r in c.execute("SELECT table_name FROM information_schema.tables WHERE table_schema='public'")}
    return {r[0] for r in c.execute("SELECT name FROM sqlite_master WHERE type='table'")}


def _sel(c, have, table, col, vals):
    vals = [v for v in vals if v is not None]
    if table not in have or not vals:
        return []
    q = ",".join("?" * len(vals))
    return [dict(r) for r in c.execute(f"SELECT * FROM {table} WHERE {col} IN ({q})", tuple(vals))]


def _del(c, have, table, col, vals):
    vals = [v for v in vals if v is not None]
    if table in have and vals:
        c.execute(f"DELETE FROM {table} WHERE {col} IN ({','.join('?' * len(vals))})", tuple(vals))


def _upd(c, have, table, sets, col, vals):
    vals = [v for v in vals if v is not None]
    if table in have and vals:
        s = ", ".join(f"{k}=?" for k in sets)
        c.execute(f"UPDATE {table} SET {s} WHERE {col} IN ({','.join('?' * len(vals))})", tuple(sets.values()) + tuple(vals))


# learner data: (table, column) keyed by learner id
LEARNER_TABLES = [("learners", "id"), ("sessions", "learner_id"), ("evidence", "learner_id"), ("credentials", "learner_id"),
                  ("interviews", "learner_id"), ("feedback", "learner_id"), ("shortlist", "learner_id"), ("progress", "learner_id"),
                  ("pipeline", "learner_id"), ("resumes", "learner_id"), ("projects", "learner_id"), ("applications", "learner_id"),
                  ("xp_events", "learner_id"), ("learner_tracks", "learner_id"), ("learner_focus", "learner_id"),
                  ("aliases", "learner_id"), ("learner_institution", "learner_id"), ("consents", "learner_id"),
                  ("messages", "learner_id"), ("invites", "learner_id"), ("pool_members", "learner_id"),
                  ("drive_students", "learner_id"), ("search_hits", "learner_id"), ("data_requests", "learner_id"),
                  ("identity_templates", "learner_id"), ("identity_checks", "learner_id"),
                  ("integrity_sessions", "learner_id"), ("integrity_events", "learner_id"), ("integrity_appeals", "learner_id")]
# rows hanging off one application
APP_TABLES = ["app_snapshots", "app_events", "reveals", "score_overrides", "score_votes", "flag_reviews", "proof_requests",
              "scorecards", "comments", "share_links", "schedules", "rejections", "offers", "app_interviews", "messages"]
# recruiter: rows they own (deleted) and rows they acted on (actor anonymised, entry kept)
RECRUITER_OWN = [("notifications", "user_id"), ("saved_searches", "recruiter_id"), ("searches", "user_id"),
                 ("shortlist", "recruiter_id"), ("pipeline", "recruiter_id"), ("org_members", "user_id")]
RECRUITER_ACTED = [("audit_log", "actor_id", {"actor_id": DELETED, "actor_name": "Former member"}),
                   ("app_events", "actor_id", {"actor_id": DELETED}), ("comments", "author_id", {"author_id": DELETED}),
                   ("scorecards", "interviewer_id", {"interviewer_id": DELETED}), ("jobs", "recruiter_id", {"recruiter_id": DELETED}),
                   ("posts", "author_id", {"author_id": DELETED}), ("reveals", "by_user", {"by_user": DELETED}),
                   ("offers", "by_user", {"by_user": DELETED}), ("invites", "by_user", {"by_user": DELETED}),
                   ("rejections", "by_user", {"by_user": DELETED}), ("schedules", "by_user", {"by_user": DELETED}),
                   ("pools", "by_user", {"by_user": DELETED}), ("pool_members", "by_user", {"by_user": DELETED}),
                   ("drives", "by_user", {"by_user": DELETED}), ("org_invites", "created_by", {"created_by": DELETED}),
                   ("score_overrides", "by_user", {"by_user": DELETED}), ("score_votes", "by_user", {"by_user": DELETED}),
                   ("flag_reviews", "by_user", {"by_user": DELETED}), ("proof_requests", "by_user", {"by_user": DELETED}),
                   ("share_links", "by_user", {"by_user": DELETED})]


def _user_row(c, uid):
    r = c.execute("SELECT * FROM users WHERE id=?", (uid,)).fetchone()
    out = dict(r) if r else {}
    out.pop("pin_hash", None)
    return out


@router.get("/me/export")
def export(u=Depends(auth.current_user)):
    """Everything stored about the caller (DPDP right to access). Secrets (PIN hash, tokens) are left out."""
    out = {"exported_at": db.now(), "format": "proofpath-export-1"}
    with db.conn() as c:
        have = _tables(c)
        out["account"] = _user_row(c, u["id"])
        out["sign_in"] = [{k: r[k] for k in ("provider", "email", "created_at", "last_seen_at")}
                          for r in _sel(c, have, "auth_identities", "user_id", [u["id"]])]
        out["consent_records"] = _sel(c, have, "consent_records", "user_id", [u["id"]])
        out["notifications"] = _sel(c, have, "notifications", "user_id", [u["id"]])
        lid = u.get("learner_id")
        if lid:
            for t, col in LEARNER_TABLES:
                out[t] = _sel(c, have, t, col, [lid])
            out["responses"] = _sel(c, have, "responses", "session_id", [s["id"] for s in out["sessions"]])
            app_ids = [a["id"] for a in out["applications"]]
            out["application_history"] = {t: _sel(c, have, t, "app_id", app_ids) for t in
                                          ("app_events", "rejections", "offers", "schedules", "app_snapshots")}
            out["coach_cache"] = [dict(r) for r in c.execute("SELECT * FROM coach_cache WHERE key LIKE ?", (lid + ":%",))] \
                if "coach_cache" in have else []
        else:
            out["organisation"] = _sel(c, have, "org_members", "user_id", [u["id"]])
            for t, col in RECRUITER_OWN[:-1]:
                out[t] = _sel(c, have, t, col, [u["id"]])
            out["jobs_created"] = _sel(c, have, "jobs", "recruiter_id", [u["id"]])
            out["posts"] = _sel(c, have, "posts", "author_id", [u["id"]])
            out["comments"] = _sel(c, have, "comments", "author_id", [u["id"]])
            out["scorecards"] = _sel(c, have, "scorecards", "interviewer_id", [u["id"]])
            out["audit_log"] = _sel(c, have, "audit_log", "actor_id", [u["id"]])
    return out


class DeleteIn(BaseModel):
    confirm: str


@router.post("/me/delete")
def delete_account(b: DeleteIn, authorization: str = Header(default="")):
    """Delete the caller's account (DPDP right to erasure). Learner: profile, evidence, credentials, resumes, interviews,
    applications, face template and checks are deleted; organisations' audit entries keep an anonymised line.
    Recruiter: own rows deleted, entries in the org's records kept with the actor anonymised."""
    u = auth.current_user(authorization)
    if b.confirm.strip().upper() != "DELETE":
        raise HTTPException(400, "type DELETE to confirm")
    if u["handle"] in auth.demo_handles():
        raise HTTPException(403, "Demo accounts cannot be deleted")
    from .hire import core
    if u["role"] == "recruiter":
        cx = core.context(u)
        others = [m for m in core.members(cx["org_id"]) if m["user_id"] != u["id"]]
        if core.is_admin(cx) and others and not any(m["team_role"] in core.ADMINS for m in others):
            raise HTTPException(409, "Make someone else an admin first, the team needs one")
    with db.conn() as c:
        have = _tables(c)
        subs = [r["subject"] for r in _sel(c, have, "auth_identities", "user_id", [u["id"]])]
        lid = u.get("learner_id")
        if lid:
            app_ids = [r["id"] for r in _sel(c, have, "applications", "learner_id", [lid])]
            sess = [r["id"] for r in _sel(c, have, "sessions", "learner_id", [lid])]
            creds = [r["id"] for r in _sel(c, have, "credentials", "learner_id", [lid])]
            aliases = [r["alias"] for r in _sel(c, have, "aliases", "learner_id", [lid])]
            _upd(c, have, "audit_log", {"subject": "deleted learner", "detail_json": "{}"}, "app_id", app_ids)
            _upd(c, have, "audit_log", {"subject": "deleted learner", "detail_json": "{}"}, "subject", aliases + [lid])
            for t in APP_TABLES:
                _del(c, have, t, "app_id", app_ids)
            _del(c, have, "slots", "schedule_id", [r["id"] for r in _sel(c, have, "schedules", "app_id", app_ids)])
            _del(c, have, "responses", "session_id", sess)
            _del(c, have, "cred_codes", "cred_id", creds)
            for t, col in LEARNER_TABLES:
                _del(c, have, t, col, [lid])
            if "coach_cache" in have:
                c.execute("DELETE FROM coach_cache WHERE key LIKE ?", (lid + ":%",))
        else:
            for t, col in RECRUITER_OWN:
                _del(c, have, t, col, [u["id"]])
            for t, col, sets in RECRUITER_ACTED:
                _upd(c, have, t, sets, col, [u["id"]])
        _del(c, have, "notifications", "user_id", [u["id"]])
        _del(c, have, "post_likes", "user_id", [u["id"]])
        _del(c, have, "tokens", "user_id", [u["id"]])
        _del(c, have, "auth_identities", "user_id", [u["id"]])
        _upd(c, have, "consent_records", {"user_id": DELETED, "learner_id": None, "meta_json": "{}"}, "user_id", [u["id"]])
        c.execute("DELETE FROM users WHERE id=?", (u["id"],))
    removed = all(supa.delete_auth_user(s) for s in subs) if subs else False
    log.info("account deleted (%s)", u["role"])
    return {"ok": True, "auth_user_removed": removed}
