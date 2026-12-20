"""ATS interop: outbound webhooks (HMAC-SHA256 signed JSON, retries, delivery log) and an ATS-shaped CSV export.

Webhooks: one endpoint per org (url + secret). Events: application.created, application.stage_changed, offer.created,
ping. Blind rule: the candidate is the org's code name (alias) until the org revealed the name; only then the payload
carries the name. Payload format and signature check: docs/ATS.md.

Signature: header X-ProofPath-Signature: t=<unix seconds>,v1=<hex HMAC-SHA256(secret, "<t>.<raw body>")>.
Retries: up to 6 attempts (1 m, 5 m, 30 m, 2 h, 12 h). process_due() also runs from /api/ops/cron.
"""
import csv
import hashlib
import hmac
import io
import json
import logging
import os
import re
import secrets
import threading
import time
import uuid
from datetime import datetime, timedelta, timezone
from urllib.parse import urlparse

import httpx
from fastapi import APIRouter, Depends, Header, HTTPException
from fastapi.responses import Response
from pydantic import BaseModel, Field

from . import config, db
from .hire import core

log = logging.getLogger("ats")
router = APIRouter(prefix="/api/hire")

EVENTS = ["application.created", "application.stage_changed", "offer.created"]
MAX_ATTEMPTS = 6
BACKOFF_MIN = [1, 5, 30, 120, 720]
API_VERSION = "2026-12-01"
SYNC = os.getenv("WEBHOOKS_SYNC", "") == "1"


def _public():
    return (os.getenv("PUBLIC_URL") or config.PUBLIC_URL or "http://localhost:5173").rstrip("/")


_ready = set()


def ensure():
    key = (db.is_pg(), str(config.DATABASE_URL or config.DB_PATH))
    if key in _ready:
        return
    auto = "SERIAL PRIMARY KEY" if db.is_pg() else "INTEGER PRIMARY KEY AUTOINCREMENT"
    with db.conn() as c:
        c.execute("CREATE TABLE IF NOT EXISTS org_webhooks(org_id TEXT PRIMARY KEY, url TEXT, secret TEXT, events_json TEXT, active INT DEFAULT 1, "
                  "by_user TEXT, created_at TEXT, updated_at TEXT)")
        c.execute(f"CREATE TABLE IF NOT EXISTS webhook_deliveries(id {auto}, org_id TEXT, event TEXT, event_id TEXT, url TEXT, payload_json TEXT, "
                  "status TEXT, attempts INT DEFAULT 0, response_code INT, response_snippet TEXT, error TEXT, next_at TEXT, created_at TEXT, "
                  "delivered_at TEXT)")
        c.execute("CREATE INDEX IF NOT EXISTS wh_del_org ON webhook_deliveries(org_id, id)")
        c.execute("CREATE INDEX IF NOT EXISTS wh_del_status ON webhook_deliveries(status, next_at)")
    _ready.add(key)


def _later(minutes):
    return (datetime.now(timezone.utc) + timedelta(minutes=minutes)).strftime("%Y-%m-%dT%H:%M:%S.000Z")


# ---------------------------------------------------------------- signing
def sign(secret, body: bytes, ts=None):
    """Header value for X-ProofPath-Signature."""
    ts = int(ts if ts is not None else time.time())
    mac = hmac.new(secret.encode(), str(ts).encode() + b"." + body, hashlib.sha256).hexdigest()
    return f"t={ts},v1={mac}"


def verify_signature(secret, body: bytes, header: str, tolerance=300, now=None):
    """Receiver side helper (also used by tests and docs): True when the header matches and is fresh."""
    parts = dict(p.split("=", 1) for p in (header or "").split(",") if "=" in p)
    try:
        ts = int(parts.get("t", ""))
    except ValueError:
        return False
    if abs((now or time.time()) - ts) > tolerance:
        return False
    want = hmac.new(secret.encode(), str(ts).encode() + b"." + body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(want, parts.get("v1", ""))


# ---------------------------------------------------------------- config
def get_hook(org_id):
    ensure()
    with db.conn() as c:
        r = c.execute("SELECT * FROM org_webhooks WHERE org_id=?", (org_id,)).fetchone()
    if not r:
        return None
    r = dict(r)
    r["events"] = db.loads(r["events_json"]) or []
    return r


def _check_url(url):
    u = urlparse(url or "")
    if u.scheme == "https" and u.netloc:
        return url
    if u.scheme == "http" and (u.hostname in ("localhost", "127.0.0.1") or os.getenv("WEBHOOKS_ALLOW_HTTP") == "1"):
        return url
    raise core.Bad("Use an https URL for the webhook (http only for localhost while testing)")


def _hook_out(h, secret_once=None):
    if not h:
        return {"configured": False, "events": EVENTS, "all_events": EVENTS}
    out = {"configured": True, "url": h["url"], "active": bool(h["active"]), "events": h["events"], "all_events": EVENTS,
           "secret_hint": "whsec_..." + h["secret"][-4:], "updated_at": h["updated_at"]}
    if secret_once:
        out["secret"] = secret_once   # shown once, right after it is made
    return out


def save_hook(cx, url, events, active=True):
    if not core.is_admin(cx):
        raise core.Forbidden("Only an admin can change integrations")
    url = _check_url(url.strip())
    ev = [e for e in (events or EVENTS) if e in EVENTS] or EVENTS
    cur = get_hook(cx["org_id"])
    ts = db.now()
    new_secret = None
    with db.conn() as c:
        if cur:
            c.execute("UPDATE org_webhooks SET url=?, events_json=?, active=?, by_user=?, updated_at=? WHERE org_id=?",
                      (url, json.dumps(ev), 1 if active else 0, cx["user_id"], ts, cx["org_id"]))
        else:
            new_secret = "whsec_" + secrets.token_urlsafe(32)
            c.execute("INSERT INTO org_webhooks(org_id,url,secret,events_json,active,by_user,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)",
                      (cx["org_id"], url, new_secret, json.dumps(ev), 1 if active else 0, cx["user_id"], ts, ts))
    core.audit(cx, "integration.webhook", subject="webhook", detail={"url_host": urlparse(url).hostname, "events": ev, "active": bool(active)})
    return _hook_out(get_hook(cx["org_id"]), new_secret)


def rotate(cx):
    if not core.is_admin(cx):
        raise core.Forbidden("Only an admin can change integrations")
    if not get_hook(cx["org_id"]):
        raise core.NotFound("No webhook yet")
    s = "whsec_" + secrets.token_urlsafe(32)
    with db.conn() as c:
        c.execute("UPDATE org_webhooks SET secret=?, updated_at=? WHERE org_id=?", (s, db.now(), cx["org_id"]))
    core.audit(cx, "integration.webhook_rotate", subject="webhook")
    return _hook_out(get_hook(cx["org_id"]), s)


# ---------------------------------------------------------------- payloads (blind safe)
def _candidate(org_id, app_id, learner_id):
    revealed = core.is_revealed(app_id)
    out = {"ref": core.alias(org_id, learner_id), "revealed": revealed, "name": None}
    if revealed:
        out["name"] = core.names([learner_id]).get(learner_id)
    return out


def build_payload(event, d):
    org_id = d.get("org_id")
    o = core.org(org_id) if org_id else {"id": None, "name": ""}
    data = {}
    if d.get("app_id"):
        row = core.app_row(d["app_id"])
        rep = row.get("report") or {}
        job = core._job_brief(row["job_id"])
        snap = core.snapshot(row["id"]) or {}
        data = {
            "application": {"id": row["id"], "stage": row["stage"], "stage_label": core.LABELS.get(row["stage"], {}).get("recruiter"),
                            "previous_stage": d.get("from_stage"), "reason_code": d.get("reason_code"), "cycle": row.get("cycle"),
                            "source": (snap.get("source") or d.get("source") or "feed"), "applied_at": row.get("created_at"),
                            "url": f"{_public()}/r/applicant?id={row['id']}"},
            "job": {"id": job["id"], "title": job["title"], "location": job.get("location")},
            "candidate": _candidate(org_id, row["id"], row["learner_id"]),
            "scores": {"proof": rep.get("proof_score"), "trust_band": (rep.get("trust") or {}).get("band"),
                       "keyword": (rep.get("keyword") or {}).get("score")},
        }
    if event == "offer.created":
        data["offer"] = {"id": d.get("offer_id"), "pay": d.get("pay"), "start_date": d.get("start_date"), "reply_by": d.get("reply_by")}
    if event == "ping":
        data = {"message": "Test delivery from ProofPath"}
    return {"id": "evt_" + uuid.uuid4().hex[:16], "type": event, "api_version": API_VERSION, "created_at": d.get("at") or db.now(),
            "org": {"id": o["id"], "name": o["name"]}, "data": data}


# ---------------------------------------------------------------- delivery
def _post(url, body, headers):
    """One HTTP call. Tests replace this function."""
    r = httpx.post(url, content=body, headers=headers, timeout=10)
    return r.status_code, r.text[:300]


def queue(org_id, event, d, force=False):
    h = get_hook(org_id)
    if not h or (not h["active"] and not force) or (event not in h["events"] and event != "ping"):
        return None
    p = build_payload(event, {**d, "org_id": org_id})
    with db.conn() as c:
        cur = c.execute("INSERT INTO webhook_deliveries(org_id,event,event_id,url,payload_json,status,attempts,next_at,created_at) VALUES(?,?,?,?,?,?,?,?,?)"
                        + (" RETURNING id" if db.is_pg() else ""),
                        (org_id, event, p["id"], h["url"], json.dumps(p, ensure_ascii=False), "queued", 0, db.now(), db.now()))
        did = cur.fetchone()["id"] if db.is_pg() else cur.lastrowid
    return did


def deliver(did):
    ensure()
    with db.conn() as c:
        r = c.execute("SELECT * FROM webhook_deliveries WHERE id=?", (did,)).fetchone()
    if not r:
        return None
    r = dict(r)
    h = get_hook(r["org_id"])
    if not h:
        return None
    body = r["payload_json"].encode()
    att = (r["attempts"] or 0) + 1
    headers = {"Content-Type": "application/json", "User-Agent": "ProofPath-Webhooks/1", "X-ProofPath-Event": r["event"],
               "X-ProofPath-Delivery": str(did), "X-ProofPath-Signature": sign(h["secret"], body)}
    code, snippet, err = None, None, None
    try:
        code, snippet = _post(h["url"], body, headers)
    except Exception as e:
        err = str(e)[:300]
    ok = code is not None and 200 <= code < 300
    last = att >= MAX_ATTEMPTS
    st = "delivered" if ok else ("failed" if last else "retry")
    nxt = None if ok or last else _later(BACKOFF_MIN[min(att - 1, len(BACKOFF_MIN) - 1)])
    with db.conn() as c:
        c.execute("UPDATE webhook_deliveries SET status=?, attempts=?, response_code=?, response_snippet=?, error=?, next_at=?, delivered_at=? WHERE id=?",
                  (st, att, code, (snippet or "")[:300] or None, err or (None if ok else f"HTTP {code}"), nxt, db.now() if ok else None, did))
    return st


def _deliver_many(ids):
    for i in ids:
        try:
            deliver(i)
        except Exception:
            log.exception("webhook delivery %s", i)


def _dispatch(ids):
    if not ids:
        return
    if SYNC:
        _deliver_many(ids)
    else:
        threading.Thread(target=_deliver_many, args=(ids,), daemon=True).start()


def process_due(limit=100):
    ensure()
    with db.conn() as c:
        ids = [r["id"] for r in c.execute("SELECT id FROM webhook_deliveries WHERE status IN ('queued','retry') AND (next_at IS NULL OR next_at<=?) "
                                          "ORDER BY id LIMIT ?", (db.now(), limit))]
    return [{"id": i, "status": deliver(i)} for i in ids]


def _muted(at):
    if getattr(db._batch, "c", None) is not None:
        return True
    try:
        t = datetime.fromisoformat(str(at).replace("Z", "+00:00")) if at else None
    except Exception:
        t = None
    return bool(t and (datetime.now(timezone.utc) - t).total_seconds() > 3600)


def _listener(event, d):
    if event not in EVENTS or not d.get("org_id") or _muted(d.get("at")):
        return
    ensure()
    did = queue(d["org_id"], event, d)
    if did:
        _dispatch([did])


if _listener not in core.LISTENERS:
    core.LISTENERS.append(_listener)


# ---------------------------------------------------------------- routes
class HookIn(BaseModel):
    url: str = Field(min_length=8, max_length=500)
    events: list[str] = []
    active: bool = True


def _deliveries(org_id, limit=50):
    ensure()
    with db.conn() as c:
        rows = [dict(r) for r in c.execute("SELECT id, event, event_id, status, attempts, response_code, error, created_at, delivered_at, next_at "
                                           "FROM webhook_deliveries WHERE org_id=? ORDER BY id DESC LIMIT ?", (org_id, limit))]
    return rows


@router.get("/integrations/webhook")
def hook_get(cx=Depends(core.member)):
    return {**_hook_out(get_hook(cx["org_id"])), "deliveries": _deliveries(cx["org_id"]), "can_edit": core.is_admin(cx),
            "signature_header": "X-ProofPath-Signature", "api_version": API_VERSION}


@router.put("/integrations/webhook")
def hook_put(b: HookIn, cx=Depends(core.member)):
    return {**save_hook(cx, b.url, b.events, b.active), "deliveries": _deliveries(cx["org_id"]), "can_edit": True}


@router.post("/integrations/webhook/rotate")
def hook_rotate(cx=Depends(core.member)):
    return rotate(cx)


@router.post("/integrations/webhook/test")
def hook_test(cx=Depends(core.member)):
    if not core.is_admin(cx):
        raise core.Forbidden("Only an admin can send a test")
    did = queue(cx["org_id"], "ping", {"at": db.now()}, force=True)
    if not did:
        raise core.NotFound("Add a webhook URL first")
    st = deliver(did)
    return {"id": did, "status": st, "deliveries": _deliveries(cx["org_id"])}


@router.post("/integrations/webhook/deliveries/{did}/retry")
def hook_retry(did: int, cx=Depends(core.member)):
    if not core.is_admin(cx):
        raise core.Forbidden("Only an admin can retry deliveries")
    with db.conn() as c:
        r = c.execute("SELECT org_id FROM webhook_deliveries WHERE id=?", (did,)).fetchone()
        if not r or r["org_id"] != cx["org_id"]:
            raise core.NotFound("delivery not found")
        c.execute("UPDATE webhook_deliveries SET status='queued', attempts=0, next_at=? WHERE id=?", (db.now(), did))
    return {"id": did, "status": deliver(did)}


@router.get("/integrations/webhook/deliveries/{did}")
def hook_delivery(did: int, cx=Depends(core.member)):
    ensure()
    with db.conn() as c:
        r = c.execute("SELECT * FROM webhook_deliveries WHERE id=? AND org_id=?", (did, cx["org_id"])).fetchone()
    if not r:
        raise core.NotFound("delivery not found")
    r = dict(r)
    r["payload"] = db.loads(r.pop("payload_json"))
    return r


# ---------------------------------------------------------------- ATS CSV
# Column names follow each ATS's bulk import sheet closely enough for a column-mapping step. Names and emails only for
# revealed candidates; blind rows carry the code name in the reference column and nothing that identifies the person.
ATS_COLS = {
    "generic": ["Candidate reference", "Name", "Revealed", "Job ID", "Job title", "Stage", "Stage code", "Applied on", "Source",
                "Proof score", "Trust band", "Recommendation", "Profile URL"],
    "greenhouse": ["First Name", "Last Name", "Job ID", "Job Name", "Stage", "Source", "Application Date", "Notes", "Candidate ID"],
    "lever": ["Name", "Posting ID", "Posting", "Stage", "Origin", "Created At", "Tags", "Notes", "External ID"],
    "zoho": ["First Name", "Last Name", "Job Opening ID", "Posting Title", "Candidate Status", "Source", "Created Time", "Skill Set", "Candidate ID"],
}
STAGE_MAP = {   # ProofPath stage -> typical ATS stage names
    "greenhouse": {"applied": "Application Review", "review": "Application Review", "interview": "Preliminary Screen", "shortlisted": "Phone Interview",
                   "panel": "Face to Face", "offer": "Offer", "hired": "Hired", "not_now": "Rejected", "withdrawn": "Withdrawn"},
    "lever": {"applied": "New applicant", "review": "Reached out", "interview": "Phone screen", "shortlisted": "Phone screen", "panel": "On-site interview",
              "offer": "Offer", "hired": "Hired", "not_now": "Archived (rejected)", "withdrawn": "Archived (withdrew)"},
    "zoho": {"applied": "New", "review": "In Review", "interview": "Interview-to-be-Scheduled", "shortlisted": "Qualified", "panel": "Interview-Scheduled",
             "offer": "Offer-Made", "hired": "Hired", "not_now": "Rejected", "withdrawn": "Withdrawn"},
}


def _split(name):
    parts = (name or "").split()
    return (parts[0], " ".join(parts[1:])) if parts else ("", "")


def ats_rows(cx, jid, fmt="generic"):
    from .hire import pipeline
    job, _ = pipeline._job_brief(cx, jid)
    items = pipeline.filtered(cx, jid)
    fmt = fmt if fmt in ATS_COLS else "generic"
    out = [ATS_COLS[fmt]]
    for a in items:
        rev = bool(a.get("revealed"))
        name = a.get("name") if rev else ""
        ref = a.get("alias")
        st = a["stage"]
        label = STAGE_MAP.get(fmt, {}).get(st) or core.LABELS[st]["recruiter"]
        applied = (a.get("applied_at") or "")[:10]
        src = "ProofPath (" + (a.get("source") or "feed").split(":")[0] + ")"
        note = f"Proof {a.get('proof')}; trust {((a.get('trust') or {}).get('band') or '')}; {ref}"
        url = f"{_public()}/r/applicant?id={a['id']}"
        if fmt == "generic":
            out.append([ref, name, "yes" if rev else "no", jid, job["title"], core.LABELS[st]["recruiter"], st, applied, src, a.get("proof"),
                        (a.get("trust") or {}).get("band") or "", a.get("recommendation") or "", url])
        elif fmt == "greenhouse":
            f, l = _split(name) if rev else (ref, "(blind)")
            out.append([f, l, jid, job["title"], label, src, applied, note, ref])
        elif fmt == "lever":
            out.append([name if rev else ref, jid, job["title"], label, src, applied, "proofpath", note, ref])
        else:
            f, l = _split(name) if rev else (ref, "(blind)")
            out.append([f, l, jid, job["title"], label, src, applied, f"{a.get('skills_met')}/{a.get('skills_total')} skills proven", ref])
    return job, out, sum(1 for a in items if a.get("revealed"))


@router.get("/jobs/{jid}/export.ats.csv")
def ats_csv(jid: str, ats: str = "generic", cx=Depends(core.member)):
    job, rows, rev = ats_rows(cx, jid, ats)
    buf = io.StringIO()
    csv.writer(buf).writerows(rows)
    core.audit(cx, "app.export", job_id=jid, subject=jid, detail={"format": ats, "rows": len(rows) - 1, "revealed_rows": rev})
    name = re.sub(r"[^a-z0-9]+", "-", job["title"].lower()).strip("-")[:40] or "applicants"
    return Response(buf.getvalue(), media_type="text/csv; charset=utf-8",
                    headers={"Content-Disposition": f'attachment; filename="{name}-{ats if ats in ATS_COLS else "generic"}.csv"'})
