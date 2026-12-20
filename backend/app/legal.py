"""Legal and trust (India, DPDP Act 2023): grievance officer contact form, public retention list, retention run and a
single cron entry for background jobs (notification retries, webhook retries, retention).

Env
  GRIEVANCE_OFFICER_NAME, GRIEVANCE_EMAIL, GRIEVANCE_PHONE, GRIEVANCE_ADDRESS   shown on /grievance and /privacy
  ADMIN_KEY     header X-Admin-Key for the grievance list and manual runs
  CRON_SECRET   Authorization: Bearer <secret> for /api/legal/cron (Vercel cron style)
"""
import os
import re
import secrets
import time

from fastapi import APIRouter, Header, HTTPException, Request
from pydantic import BaseModel, Field

from . import auth, config, db, retention

router = APIRouter(prefix="/api/legal")

CATEGORIES = ["privacy", "data_correction", "data_erasure", "consent", "assessment", "hiring", "account", "other"]
RESOLVE_DAYS = 30   # we reply within 30 days (DPDP Rules: the grievance window published by the fiduciary)
_rate = {}

_ready = set()


def ensure():
    key = (db.is_pg(), str(config.DATABASE_URL or config.DB_PATH))
    if key in _ready:
        return
    auto = "SERIAL PRIMARY KEY" if db.is_pg() else "INTEGER PRIMARY KEY AUTOINCREMENT"
    with db.conn() as c:
        c.execute(f"CREATE TABLE IF NOT EXISTS grievances(id {auto}, ticket TEXT UNIQUE, user_id TEXT, name TEXT, contact TEXT, category TEXT, "
                  "message TEXT, lang TEXT, status TEXT, note TEXT, created_at TEXT, resolved_at TEXT)")
    _ready.add(key)


def _env(k, d=""):
    return (os.getenv(k) or d).strip()


def officer():
    return {"name": _env("GRIEVANCE_OFFICER_NAME", "Grievance Officer, ProofPath"),
            "email": _env("GRIEVANCE_EMAIL", "grievance@proofpath.example"),
            "phone": _env("GRIEVANCE_PHONE", ""), "address": _env("GRIEVANCE_ADDRESS", "Bengaluru, Karnataka, India"),
            "reply_days": RESOLVE_DAYS, "draft": True}


def _admin(x_admin_key="", authorization=""):
    k = _env("ADMIN_KEY")
    if k and secrets.compare_digest(x_admin_key or "", k):
        return True
    cs = _env("CRON_SECRET")
    if cs and secrets.compare_digest((authorization or "").removeprefix("Bearer ").strip(), cs):
        return True
    raise HTTPException(403, "admin key required")


class GrievanceIn(BaseModel):
    name: str = Field(min_length=2, max_length=80)
    contact: str = Field(min_length=5, max_length=120)
    category: str = "other"
    message: str = Field(min_length=10, max_length=3000)
    lang: str = "en"
    website: str = ""          # honeypot: people never fill it


@router.get("/info")
def info():
    return {"officer": officer(), "categories": CATEGORIES, "retention": retention.public_policies(), "updated": "2026-12-20"}


@router.get("/retention")
def retention_list():
    return {"policies": retention.public_policies()}


@router.post("/grievance")
def grievance(b: GrievanceIn, request: Request, authorization: str = Header(default="")):
    ensure()
    if b.website:
        raise HTTPException(400, "Could not send")
    ip = (request.client.host if request.client else "x")
    now = time.time()
    hits = [t for t in _rate.get(ip, []) if now - t < 3600]
    if len(hits) >= 5:
        raise HTTPException(429, "Too many requests. Try again in an hour or write to the grievance email.")
    _rate[ip] = hits + [now]
    contact = b.contact.strip()
    if not (re.match(r"^[^@\s]+@[^@\s]+\.[^@\s]+$", contact) or len(re.sub(r"\D", "", contact)) >= 10):
        raise HTTPException(400, "Give an email or a 10 digit phone number so we can reply")
    tok = authorization.removeprefix("Bearer ").strip()
    u = auth.user_from_token(tok) if tok else None
    ticket = "GRV-" + time.strftime("%y%m") + "-" + secrets.token_hex(3).upper()
    with db.conn() as c:
        c.execute("INSERT INTO grievances(ticket,user_id,name,contact,category,message,lang,status,note,created_at,resolved_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)",
                  (ticket, u["id"] if u else None, b.name.strip(), contact, b.category if b.category in CATEGORIES else "other", b.message.strip(),
                   b.lang if b.lang in ("en", "hi", "kn") else "en", "open", "", db.now(), None))
    return {"ticket": ticket, "status": "open", "reply_days": RESOLVE_DAYS}


@router.get("/grievance/{ticket}")
def grievance_status(ticket: str, contact: str = ""):
    """Status by ticket number; the contact given on the form must match (so tickets cannot be browsed)."""
    ensure()
    with db.conn() as c:
        r = c.execute("SELECT ticket, contact, category, status, created_at, resolved_at, note FROM grievances WHERE ticket=?",
                      (ticket.strip().upper(),)).fetchone()
    if not r or r["contact"].strip().lower() != contact.strip().lower():
        raise HTTPException(404, "No ticket with this number and contact")
    out = dict(r)
    out.pop("contact")
    return out


@router.get("/grievances")
def grievances(x_admin_key: str = Header(default=""), authorization: str = Header(default="")):
    _admin(x_admin_key, authorization)
    ensure()
    with db.conn() as c:
        return {"items": [dict(r) for r in c.execute("SELECT * FROM grievances ORDER BY id DESC LIMIT 200")]}


class GrievanceAct(BaseModel):
    status: str = Field(pattern="^(open|in_progress|closed)$")
    note: str = Field(default="", max_length=1000)


@router.post("/grievances/{ticket}")
def grievance_act(ticket: str, b: GrievanceAct, x_admin_key: str = Header(default=""), authorization: str = Header(default="")):
    _admin(x_admin_key, authorization)
    ensure()
    with db.conn() as c:
        n = c.execute("UPDATE grievances SET status=?, note=?, resolved_at=? WHERE ticket=?",
                      (b.status, b.note, db.now() if b.status == "closed" else None, ticket)).rowcount
    if not n:
        raise HTTPException(404, "ticket not found")
    return {"ticket": ticket, "status": b.status}


@router.post("/retention/run")
def retention_run(dry_run: bool = True, x_admin_key: str = Header(default=""), authorization: str = Header(default="")):
    _admin(x_admin_key, authorization)
    return {"dry_run": dry_run, "results": retention.purge(dry_run=dry_run)}


@router.api_route("/cron", methods=["GET", "POST"])
def cron(x_admin_key: str = Header(default=""), authorization: str = Header(default="")):
    """Background work in one call: notification retries, webhook retries, retention purge, weekly league reset."""
    _admin(x_admin_key, authorization)
    from . import ats, compete, notify
    return {"notify": len(notify.process_due()), "webhooks": len(ats.process_due()),
            "retention": [r for r in retention.purge() if r["changed"]], "leagues": compete.weekly_reset()}
