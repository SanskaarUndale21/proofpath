"""Notifications: one outbox for every channel (in-app, email, WhatsApp, SMS) in en, hi and kn.

How it works
  - Every learner message the hiring pipeline stores (core.notify_learner) passes through core.ON_MESSAGE. When its
    template key maps to an event below (interview invite, slot booked, offer, rejection with feedback, application
    received, ...), one outbox row is written per channel the learner turned on.
  - Other modules call notify(event, user, data) directly, for example the technical round:
        from app.notify import notify
        notify("technical_invite", learner_id, {"title": ..., "body": ..., "link": "/l/...", "org_id": ..., "app_id": ...})
    title and body are optional: built-in text in the learner's language is used when they are missing.
  - Providers switch on only when their env keys exist. Without keys a row is stored as 'skipped (no provider)' and the
    learner still has the in-app message. NOTIFY_DRY_RUN=1 keeps keys configured but never calls the provider.
      email     RESEND_API_KEY, or SMTP_HOST (+ SMTP_PORT, SMTP_USER, SMTP_PASSWORD); sender EMAIL_FROM
      whatsapp  WHATSAPP_TOKEN + WHATSAPP_PHONE_ID (Meta Cloud API), or MSG91_AUTH_KEY + MSG91_WHATSAPP_NUMBER;
                approved template WHATSAPP_TEMPLATE (default proofpath_update) with two body params: title, link
      sms       MSG91_AUTH_KEY + MSG91_SMS_TEMPLATE_ID (DLT approved flow with variables title and link)
  - Failed sends retry with backoff (process_due, also run by /api/ops/cron). Secrets are never returned or logged.
"""
import html
import json
import logging
import os
import re
import smtplib
import threading
import uuid
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage

import httpx
from fastapi import APIRouter, Depends, Header, HTTPException
from pydantic import BaseModel, Field

from . import auth, config, db

log = logging.getLogger("notify")
router = APIRouter(prefix="/api/notify")

LANGS = ("en", "hi", "kn")
CHANNELS = ("inapp", "email", "whatsapp", "sms")
MAX_ATTEMPTS = 5
BACKOFF_MIN = [1, 5, 30, 120, 720]
SYNC = os.getenv("NOTIFY_SYNC", "") == "1"     # send in the request thread (tests); default: a background thread

# event: (template keys that raise it, default external channels)
EVENTS = {
    "application_received": (["stage.applied"], ["email"]),
    "interview_invite": (["ai_interview_invite", "stage.interview"], ["email", "whatsapp"]),
    "technical_invite": (["technical_invite", "tech_invite", "stage.technical"], ["email", "whatsapp"]),
    "slot_offer": (["slot_offer"], ["email", "whatsapp"]),
    "slot_booked": (["slot_confirmed"], ["email", "whatsapp"]),
    "shortlisted": (["shortlisted", "stage.shortlisted"], ["email"]),
    "offer": (["offer", "stage.offer"], ["email", "whatsapp", "sms"]),
    "rejection": (["reject_with_feedback", "stage.not_now"], ["email"]),
    "invite_to_apply": (["invite_to_apply"], ["email"]),
}
KEY_EVENT = {k: ev for ev, (keys, _) in EVENTS.items() for k in keys}
# messages stored without a template key are matched by their action button
ACTION_EVENT = {"start_technical": "technical_invite", "start_interview": "interview_invite", "answer_offer": "offer", "pick_slot": "slot_offer"}

# built-in text for notify() callers that send no title or body (en, hi, kn). {org}, {job_title}, {link}
TEXT = {
    "technical_invite": {
        "en": ("Technical round for {job_title}", "{org} invites you to a short technical round for {job_title}. Open it here: {link}"),
        "hi": ("{job_title} के लिए तकनीकी राउंड", "{org} आपको {job_title} के लिए एक छोटे तकनीकी राउंड में बुला रहा है। यहाँ खोलें: {link}"),
        "kn": ("{job_title} ಗಾಗಿ ತಾಂತ್ರಿಕ ಸುತ್ತು", "{job_title} ಗಾಗಿ ಒಂದು ಸಣ್ಣ ತಾಂತ್ರಿಕ ಸುತ್ತಿಗೆ {org} ನಿಮ್ಮನ್ನು ಆಹ್ವಾನಿಸುತ್ತಿದೆ. ಇಲ್ಲಿ ತೆರೆಯಿರಿ: {link}"),
    },
    "ready_for_job": {
        "en": ("You are ready for {job_title}", "You have proven every skill {job_title} at {org} asks for. Apply now: {link}"),
        "hi": ("आप {job_title} के लिए तैयार हैं", "आपने {org} की {job_title} नौकरी के सभी ज़रूरी कौशल साबित कर दिए हैं। अभी आवेदन करें: {link}"),
        "kn": ("ನೀವು {job_title} ಗೆ ಸಿದ್ಧರಿದ್ದೀರಿ", "{org} ನ {job_title} ಕೆಲಸಕ್ಕೆ ಬೇಕಾದ ಎಲ್ಲಾ ಕೌಶಲ್ಯಗಳನ್ನು ನೀವು ಸಾಬೀತುಪಡಿಸಿದ್ದೀರಿ. ಈಗ ಅರ್ಜಿ ಹಾಕಿ: {link}"),
    },
    "league_result": {
        "en": ("Your weekly league has finished", "Last week's league is over and your new division is ready. See where you landed: {link}"),
        "hi": ("आपकी साप्ताहिक लीग खत्म हुई", "पिछले हफ्ते की लीग खत्म हो गई है और आपका नया डिवीजन तैयार है। देखें आप कहाँ पहुँचे: {link}"),
        "kn": ("ನಿಮ್ಮ ವಾರದ ಲೀಗ್ ಮುಗಿದಿದೆ", "ಕಳೆದ ವಾರದ ಲೀಗ್ ಮುಗಿದಿದೆ, ನಿಮ್ಮ ಹೊಸ ವಿಭಾಗ ಸಿದ್ಧವಾಗಿದೆ. ನೀವು ಎಲ್ಲಿ ತಲುಪಿದ್ದೀರಿ ನೋಡಿ: {link}"),
    },
    "_default": {
        "en": ("Update from ProofPath", "You have a new update. Open it here: {link}"),
        "hi": ("ProofPath से नई सूचना", "आपके लिए एक नई सूचना है। यहाँ खोलें: {link}"),
        "kn": ("ProofPath ಇಂದ ಹೊಸ ಸೂಚನೆ", "ನಿಮಗೆ ಒಂದು ಹೊಸ ಸೂಚನೆ ಇದೆ. ಇಲ್ಲಿ ತೆರೆಯಿರಿ: {link}"),
    },
}
FOOTER = {
    "en": "You get this because you turned on {ch} updates in ProofPath. Change it any time: {prefs}",
    "hi": "आपको यह इसलिए मिला क्योंकि आपने ProofPath में {ch} सूचनाएँ चालू की हैं। कभी भी बदलें: {prefs}",
    "kn": "ProofPath ನಲ್ಲಿ ನೀವು {ch} ಸೂಚನೆಗಳನ್ನು ಆನ್ ಮಾಡಿರುವುದರಿಂದ ಇದು ಬಂದಿದೆ. ಯಾವಾಗ ಬೇಕಾದರೂ ಬದಲಿಸಿ: {prefs}",
}


def _public():
    return (os.getenv("PUBLIC_URL") or config.PUBLIC_URL or "http://localhost:5173").rstrip("/")


# ---------------------------------------------------------------- storage
_ready = set()


def ensure():
    key = (db.is_pg(), str(config.DATABASE_URL or config.DB_PATH))
    if key in _ready:
        return
    auto = "SERIAL PRIMARY KEY" if db.is_pg() else "INTEGER PRIMARY KEY AUTOINCREMENT"
    with db.conn() as c:
        c.execute(f"CREATE TABLE IF NOT EXISTS notify_outbox(id {auto}, user_id TEXT, learner_id TEXT, org_id TEXT, app_id TEXT, "
                  "event TEXT, channel TEXT, template_id TEXT, lang TEXT, to_addr TEXT, payload_json TEXT, status TEXT, provider TEXT, "
                  "attempts INT DEFAULT 0, last_error TEXT, ref TEXT, next_at TEXT, created_at TEXT, sent_at TEXT)")
        c.execute("CREATE INDEX IF NOT EXISTS nx_out_learner ON notify_outbox(learner_id, created_at)")
        c.execute("CREATE INDEX IF NOT EXISTS nx_out_org ON notify_outbox(org_id, created_at)")
        c.execute("CREATE INDEX IF NOT EXISTS nx_out_status ON notify_outbox(status, next_at)")
        c.execute("CREATE TABLE IF NOT EXISTS notify_prefs(user_id TEXT PRIMARY KEY, learner_id TEXT, channels_json TEXT, "
                  "events_json TEXT, lang TEXT, email TEXT, phone TEXT, updated_at TEXT)")
    _ready.add(key)


def _now():
    return db.now()


def _later(minutes):
    return (datetime.now(timezone.utc) + timedelta(minutes=minutes)).strftime("%Y-%m-%dT%H:%M:%S.000Z")


# ---------------------------------------------------------------- providers (no secrets leave this module)
def _env(k):
    return (os.getenv(k) or "").strip()


def dry_run():
    return _env("NOTIFY_DRY_RUN") == "1"


def provider(channel):
    """Name of the provider that would send on this channel, or None when no key is set (channel off)."""
    if channel == "inapp":
        return "inapp"
    if channel == "email":
        return "resend" if _env("RESEND_API_KEY") else "smtp" if _env("SMTP_HOST") else None
    if channel == "whatsapp":
        if _env("WHATSAPP_TOKEN") and _env("WHATSAPP_PHONE_ID"):
            return "meta"
        return "msg91" if _env("MSG91_AUTH_KEY") and _env("MSG91_WHATSAPP_NUMBER") else None
    if channel == "sms":
        return "msg91" if _env("MSG91_AUTH_KEY") and _env("MSG91_SMS_TEMPLATE_ID") else None
    return None


def providers():
    out = {}
    for ch in CHANNELS:
        p = provider(ch)
        out[ch] = {"provider": p, "mode": "live" if p and (ch == "inapp" or not dry_run()) else "dry_run" if p else "off"}
    return out


def _email_from():
    return _env("EMAIL_FROM") or "ProofPath <no-reply@proofpath.local>"


def _send_email(to, p, lang):
    text = p["body"] + ("\n\n" + p["link"] if p.get("link") and p["link"] not in p["body"] else "") + "\n\n" + p.get("footer", "")
    page = ("<div style='font-family:Arial,sans-serif;font-size:15px;line-height:1.5;color:#1b1d22;max-width:560px'>"
            f"<h2 style='font-size:18px;margin:0 0 12px'>{html.escape(p['title'])}</h2>"
            + "".join(f"<p style='margin:0 0 10px'>{html.escape(x)}</p>" for x in p["body"].split("\n") if x.strip())
            + (f"<p><a href='{html.escape(p['link'])}' style='color:#1f5f8b'>{html.escape(p['link'])}</a></p>" if p.get("link") else "")
            + f"<p style='color:#666;font-size:12px;margin-top:18px'>{html.escape(p.get('footer', ''))}</p></div>")
    if provider("email") == "resend":
        r = httpx.post("https://api.resend.com/emails", timeout=15,
                       headers={"Authorization": "Bearer " + _env("RESEND_API_KEY")},
                       json={"from": _email_from(), "to": [to], "subject": p["title"], "text": text, "html": page})
        if r.status_code >= 300:
            raise RuntimeError(f"resend {r.status_code}: {r.text[:200]}")
        return (r.json() or {}).get("id", "")
    m = EmailMessage()
    m["From"], m["To"], m["Subject"] = _email_from(), to, p["title"]
    m.set_content(text)
    m.add_alternative(page, subtype="html")
    port = int(_env("SMTP_PORT") or 587)
    with (smtplib.SMTP_SSL if port == 465 else smtplib.SMTP)(_env("SMTP_HOST"), port, timeout=20) as s:
        if port != 465:
            s.starttls()
        if _env("SMTP_USER"):
            s.login(_env("SMTP_USER"), _env("SMTP_PASSWORD"))
        s.send_message(m)
    return "smtp"


def _wa_lang(lang):
    return {"en": "en", "hi": "hi", "kn": "kn"}.get(lang, "en")


def _send_whatsapp(to, p, lang):
    tpl = _env("WHATSAPP_TEMPLATE") or "proofpath_update"
    params = [p["title"][:200], (p.get("link") or _public())[:500]]
    if provider("whatsapp") == "meta":
        ver = _env("WHATSAPP_API_VERSION") or "v21.0"
        r = httpx.post(f"https://graph.facebook.com/{ver}/{_env('WHATSAPP_PHONE_ID')}/messages", timeout=15,
                       headers={"Authorization": "Bearer " + _env("WHATSAPP_TOKEN")},
                       json={"messaging_product": "whatsapp", "to": to, "type": "template",
                             "template": {"name": tpl, "language": {"code": _wa_lang(lang)},
                                          "components": [{"type": "body", "parameters": [{"type": "text", "text": x} for x in params]}]}})
        if r.status_code >= 300:
            raise RuntimeError(f"whatsapp {r.status_code}: {r.text[:200]}")
        return ((r.json() or {}).get("messages") or [{}])[0].get("id", "")
    r = httpx.post("https://api.msg91.com/api/v5/whatsapp/whatsapp-outbound-message/bulk/", timeout=15,
                   headers={"authkey": _env("MSG91_AUTH_KEY")},
                   json={"integrated_number": _env("MSG91_WHATSAPP_NUMBER"), "content_type": "template",
                         "payload": {"messaging_product": "whatsapp", "type": "template",
                                     "template": {"name": tpl, "language": {"code": _wa_lang(lang), "policy": "deterministic"},
                                                  "namespace": _env("MSG91_WHATSAPP_NAMESPACE") or None,
                                                  "to_and_components": [{"to": [to], "components": {
                                                      "body_1": {"type": "text", "value": params[0]},
                                                      "body_2": {"type": "text", "value": params[1]}}}]}}})
    if r.status_code >= 300:
        raise RuntimeError(f"msg91 whatsapp {r.status_code}: {r.text[:200]}")
    return "msg91"


def _send_sms(to, p, lang):
    r = httpx.post("https://control.msg91.com/api/v5/flow", timeout=15, headers={"authkey": _env("MSG91_AUTH_KEY")},
                   json={"template_id": _env("MSG91_SMS_TEMPLATE_ID"), "short_url": "1",
                         "recipients": [{"mobiles": to, "title": p["title"][:60], "link": p.get("link") or _public()}]})
    if r.status_code >= 300:
        raise RuntimeError(f"msg91 sms {r.status_code}: {r.text[:200]}")
    return "msg91"


SENDERS = {"email": _send_email, "whatsapp": _send_whatsapp, "sms": _send_sms}


# ---------------------------------------------------------------- preferences
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def norm_phone(s):
    d = re.sub(r"\D", "", s or "")
    if len(d) == 10 and d[0] in "6789":
        d = "91" + d
    if len(d) == 12 and d.startswith("91") and d[2] in "6789":
        return d
    return None


def _user_row(user):
    """user: a learner id, a user id, or a dict with id / learner_id. Returns (user_id, learner_id)."""
    if isinstance(user, dict):
        uid, lid = user.get("id") if str(user.get("id", "")).startswith("usr_") else None, user.get("learner_id")
    else:
        uid, lid = (user, None) if str(user).startswith("usr_") else (None, user)
    with db.conn() as c:
        if uid and not lid:
            r = c.execute("SELECT learner_id FROM users WHERE id=?", (uid,)).fetchone()
            lid = r["learner_id"] if r else None
        if lid and not uid:
            r = c.execute("SELECT id FROM users WHERE learner_id=? ORDER BY created_at", (lid,)).fetchone()
            uid = r["id"] if r else None
    return uid, lid


def default_prefs(lang="en"):
    return {"channels": {"inapp": True, "email": False, "whatsapp": False, "sms": False}, "lang": lang, "email": "", "phone": "",
            "events": {ev: True for ev in EVENTS}}


def get_prefs(user):
    ensure()
    uid, lid = _user_row(user)
    lang = "en"
    with db.conn() as c:
        r = c.execute("SELECT * FROM notify_prefs WHERE user_id=?", (uid or lid or "",)).fetchone()
        if lid:
            lr = c.execute("SELECT lang FROM learners WHERE id=?", (lid,)).fetchone()
            lang = (lr["lang"] if lr else None) or "en"
    p = default_prefs(lang)
    if r:
        p["channels"].update(db.loads(r["channels_json"]) or {})
        p["events"].update(db.loads(r["events_json"]) or {})
        p.update({"lang": r["lang"] or lang, "email": r["email"] or "", "phone": r["phone"] or ""})
    p["channels"]["inapp"] = True
    return p


def set_prefs(user, b):
    ensure()
    uid, lid = _user_row(user)
    cur = get_prefs(user)
    ch = {**cur["channels"], **{k: bool(v) for k, v in (b.get("channels") or {}).items() if k in CHANNELS}}
    ch["inapp"] = True
    ev = {**cur["events"], **{k: bool(v) for k, v in (b.get("events") or {}).items() if k in EVENTS}}
    lang = b.get("lang") or cur["lang"]
    if lang not in LANGS:
        raise ValueError("language must be en, hi or kn")
    email = (b.get("email") if "email" in b else cur["email"]) or ""
    email = email.strip()[:120]
    if email and not EMAIL_RE.match(email):
        raise ValueError("That email address does not look right")
    phone_in = (b.get("phone") if "phone" in b else cur["phone"]) or ""
    phone = norm_phone(phone_in) if phone_in.strip() else ""
    if phone is None:
        raise ValueError("Enter a 10 digit Indian mobile number")
    if ch["email"] and not email:
        raise ValueError("Add an email address to get email updates")
    if (ch["whatsapp"] or ch["sms"]) and not phone:
        raise ValueError("Add a mobile number to get WhatsApp or SMS updates")
    key = uid or lid
    with db.conn() as c:
        c.execute("DELETE FROM notify_prefs WHERE user_id=?", (key,))
        c.execute("INSERT INTO notify_prefs(user_id,learner_id,channels_json,events_json,lang,email,phone,updated_at) VALUES(?,?,?,?,?,?,?,?)",
                  (key, lid, json.dumps(ch), json.dumps(ev), lang, email, phone, _now()))
    return get_prefs(user)


# ---------------------------------------------------------------- outbox
def mask(addr, channel):
    if not addr:
        return ""
    if channel == "email":
        name, _, dom = addr.partition("@")
        return (name[:1] + "***@" + dom) if dom else "***"
    return "******" + addr[-4:]


def _muted(at):
    """Seeded history (batch load, or events dated in the past) is never sent anywhere."""
    if getattr(db._batch, "c", None) is not None:
        return True
    if at:
        try:
            t = datetime.fromisoformat(str(at).replace("Z", "+00:00"))
            return (datetime.now(timezone.utc) - t).total_seconds() > 3600
        except Exception:
            return False
    return False


def _link_for(msg):
    a = msg.get("action") or {}
    if isinstance(a.get("href"), str) and a["href"].startswith("/"):
        return _public() + a["href"]
    if a.get("type") in ("pick_slot",) and a.get("ref"):
        return _public() + "/l/applications"
    return _public() + "/l/inbox"


def enqueue(user, event, payload, *, lang=None, org_id=None, app_id=None, ref=None, template_id=None):
    """One outbox row per channel: in-app always, external ones the user turned on for this event. Returns the row ids."""
    ensure()
    uid, lid = _user_row(user)
    prefs = get_prefs({"id": uid, "learner_id": lid})
    lang = prefs["lang"] or lang or "en"
    ts = _now()
    rows = [("inapp", "", "sent", "inapp", ts)]
    if prefs["events"].get(event, True):
        for ch in ("email", "whatsapp", "sms"):
            if not prefs["channels"].get(ch):
                continue
            addr = prefs["email"] if ch == "email" else prefs["phone"]
            prov = provider(ch)
            if not addr:
                rows.append((ch, "", "skipped (no address)", prov, None))
            elif not prov:
                rows.append((ch, addr, "skipped (no provider)", None, None))
            else:
                rows.append((ch, addr, "queued", prov, None))
    ids = []
    with db.conn() as c:
        for ch, addr, st, prov, sent in rows:
            p = dict(payload)
            if ch in ("email", "whatsapp", "sms"):
                p["footer"] = FOOTER.get(lang, FOOTER["en"]).format(ch={"email": "email", "whatsapp": "WhatsApp", "sms": "SMS"}[ch],
                                                                    prefs=_public() + "/l/me/notifications")
            cur = c.execute("INSERT INTO notify_outbox(user_id,learner_id,org_id,app_id,event,channel,template_id,lang,to_addr,payload_json,status,"
                            "provider,attempts,last_error,ref,next_at,created_at,sent_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)"
                            + (" RETURNING id" if db.is_pg() else ""),
                            (uid, lid, org_id, app_id, event, ch, template_id or event, lang, addr, json.dumps(p, ensure_ascii=False), st, prov,
                             0, None, str(ref) if ref is not None else None, ts if st == "queued" else None, ts, sent))
            rid = cur.fetchone()["id"] if db.is_pg() else cur.lastrowid
            if st == "queued":
                ids.append(rid)
    if ids:
        if SYNC:
            deliver(ids)
        else:
            threading.Thread(target=deliver, args=(ids,), daemon=True).start()
    return ids


def deliver(ids):
    """Send these queued rows now. Each failure is stored with a retry time; after MAX_ATTEMPTS it stays failed."""
    ensure()
    done = []
    for rid in ids:
        with db.conn() as c:
            r = c.execute("SELECT * FROM notify_outbox WHERE id=?", (rid,)).fetchone()
        if not r or r["status"] not in ("queued", "retry"):
            continue
        r = dict(r)
        att = (r["attempts"] or 0) + 1
        prov = provider(r["channel"])
        if not prov:
            st, err, sent, nxt = "skipped (no provider)", None, None, None
        elif dry_run():
            st, err, sent, nxt = "sent (dry run)", None, _now(), None
        else:
            try:
                SENDERS[r["channel"]](r["to_addr"], json.loads(r["payload_json"]), r["lang"] or "en")
                st, err, sent, nxt = "sent", None, _now(), None
            except Exception as e:   # provider text only, never the key
                msg = re.sub(r"(?i)(key|token|authorization)[^\s,]*", "[hidden]", str(e))[:300]
                log.warning("notify %s via %s failed: %s", r["channel"], prov, msg)
                last = att >= MAX_ATTEMPTS
                st, err, sent = ("failed" if last else "retry"), msg, None
                nxt = None if last else _later(BACKOFF_MIN[min(att - 1, len(BACKOFF_MIN) - 1)])
        with db.conn() as c:
            c.execute("UPDATE notify_outbox SET status=?, provider=?, attempts=?, last_error=?, sent_at=?, next_at=? WHERE id=?",
                      (st, prov, att, err, sent, nxt, rid))
        done.append({"id": rid, "status": st})
    return done


def process_due(limit=100):
    ensure()
    with db.conn() as c:
        ids = [r["id"] for r in c.execute("SELECT id FROM notify_outbox WHERE status IN ('queued','retry') AND (next_at IS NULL OR next_at<=?) "
                                          "ORDER BY id LIMIT ?", (_now(), limit))]
    return deliver(ids)


# ---------------------------------------------------------------- public API for other modules
def _fmt(s, v):
    try:
        return s.format(**v)
    except (KeyError, IndexError, ValueError):
        return s


def notify(event, user, data=None):
    """Send one notification. event: a key of EVENTS (or any short name). user: learner id, user id or user dict.
    data: optional title, body, link (path or URL), org_id, app_id, job_id, org, job_title, lang.
    Learners get an in-app message (their inbox) plus the channels they turned on. Other users get a bell notification.
    Returns {"message_id", "outbox": [ids]}."""
    ensure()
    d = dict(data or {})
    uid, lid = _user_row(user)
    link = d.get("link") or ("/l/inbox" if lid else "/r")
    full = link if link.startswith("http") else _public() + link
    prefs = get_prefs({"id": uid, "learner_id": lid})
    lang = d.get("lang") or prefs["lang"] or "en"
    v = {"org": d.get("org") or "", "job_title": d.get("job_title") or "", "link": full}
    tpl = (TEXT.get(event) or TEXT["_default"]).get(lang) or TEXT["_default"]["en"]
    title, body = d.get("title") or _fmt(tpl[0], v), d.get("body") or _fmt(tpl[1], v)
    if lid:
        from .hire import core
        mid = core.notify_learner(lid, org_id=d.get("org_id"), app_id=d.get("app_id"), job_id=d.get("job_id"), kind=d.get("kind") or "notify",
                                  title=title, body=body, action={"type": "open_link", "ref": link}, template_key=None, lang=lang,
                                  event_key="__direct__")
        ids = enqueue({"id": uid, "learner_id": lid}, event, {"event": event, "title": title, "body": body, "link": full},
                      lang=lang, org_id=d.get("org_id"), app_id=d.get("app_id"), ref=mid)
        return {"message_id": mid, "outbox": ids}
    if uid:
        with db.conn() as c:
            c.execute("INSERT INTO notifications(user_id,kind,text,link,read,at) VALUES(?,?,?,?,?,?)", (uid, event, title[:300], link, 0, _now()))
        ids = enqueue({"id": uid}, event, {"event": event, "title": title, "body": body, "link": full}, lang=lang, org_id=d.get("org_id"))
        return {"message_id": None, "outbox": ids}
    raise KeyError("user not found")


def _on_message(msg):
    """core.ON_MESSAGE: mirror pipeline messages that matter to the learner's chosen channels."""
    if msg.get("key") == "__direct__":
        return
    ev = KEY_EVENT.get(msg.get("key") or "") or ACTION_EVENT.get((msg.get("action") or {}).get("type") or "")
    if not ev or not msg.get("learner_id") or _muted(msg.get("at")):
        return
    title, body = msg["title"], msg["body"]
    prefs = get_prefs(msg["learner_id"])
    want = prefs["lang"]
    if want and want != msg.get("lang") and msg.get("key"):
        from .hire import core
        try:
            vv = dict((msg.get("action") or {}).get("vars") or {})
            got = core.RENDER(msg["key"], want, {**vv, "org_id": msg.get("org_id"), "app_id": msg.get("app_id")}) if core.RENDER else None
            if got:
                title, body = got
        except Exception:
            pass
    enqueue(msg["learner_id"], ev, {"event": ev, "title": title, "body": body, "link": _link_for(msg)}, lang=want,
            org_id=msg.get("org_id"), app_id=msg.get("app_id"), ref=msg.get("id"), template_id=msg.get("key"))


def install():
    from .hire import core
    if _on_message not in core.ON_MESSAGE:
        core.ON_MESSAGE.append(_on_message)


install()


# ---------------------------------------------------------------- routes
def _row_out(r, for_owner=True):
    p = db.loads(r["payload_json"]) or {}
    out = {"id": r["id"], "event": r["event"], "channel": r["channel"], "lang": r["lang"], "status": r["status"], "provider": r["provider"],
           "attempts": r["attempts"], "error": r["last_error"], "to": mask(r["to_addr"], r["channel"]), "created_at": r["created_at"],
           "sent_at": r["sent_at"]}
    if for_owner:
        out["title"] = p.get("title")
    return out


class PrefsIn(BaseModel):
    channels: dict[str, bool] = {}
    events: dict[str, bool] = {}
    lang: str | None = None
    email: str | None = Field(default=None, max_length=120)
    phone: str | None = Field(default=None, max_length=20)


@router.get("/prefs")
def prefs_get(u=Depends(auth.current_user)):
    return {**get_prefs(u), "providers": providers(), "event_list": list(EVENTS)}


@router.put("/prefs")
def prefs_put(b: PrefsIn, u=Depends(auth.current_user)):
    try:
        p = set_prefs(u, b.model_dump(exclude_none=True))
    except ValueError as e:
        raise HTTPException(400, str(e))
    return {**p, "providers": providers(), "event_list": list(EVENTS)}


@router.get("/outbox/mine")
def outbox_mine(u=Depends(auth.current_user)):
    ensure()
    uid, lid = _user_row(u)
    with db.conn() as c:
        rows = c.execute("SELECT * FROM notify_outbox WHERE user_id=? OR (learner_id IS NOT NULL AND learner_id=?) ORDER BY id DESC LIMIT 50",
                         (uid or "", lid or "")).fetchall()
    return {"items": [_row_out(dict(r)) for r in rows], "providers": providers()}


@router.get("/outbox")
def outbox_org(status: str = "", channel: str = "", authorization: str = Header(default="")):
    """Org view (recruiter or placement cell): who was told what, by code name only, addresses masked, no message text."""
    from .hire import core
    cx = core.member(authorization)
    ensure()
    q, prm = "SELECT * FROM notify_outbox WHERE org_id=?", [cx["org_id"]]
    if status:
        q += " AND status LIKE ?"
        prm.append(status + "%")
    if channel in CHANNELS:
        q += " AND channel=?"
        prm.append(channel)
    with db.conn() as c:
        rows = [dict(r) for r in c.execute(q + " ORDER BY id DESC LIMIT 200", tuple(prm))]
        counts = {r["status"]: r["n"] for r in c.execute("SELECT status, COUNT(*) AS n FROM notify_outbox WHERE org_id=? GROUP BY status",
                                                          (cx["org_id"],))}
    als = core.aliases(cx["org_id"], list({r["learner_id"] for r in rows if r["learner_id"]})) if rows else {}
    items = []
    for r in rows:
        o = _row_out(r, for_owner=False)
        o["candidate"] = als.get(r["learner_id"]) if r["learner_id"] else None
        o["to"] = "" if r["learner_id"] else o["to"]
        items.append(o)
    return {"items": items, "counts": counts, "providers": providers(), "events": list(EVENTS), "can_process": core.is_admin(cx)}


@router.post("/outbox/process")
def outbox_process(authorization: str = Header(default=""), x_admin_key: str = Header(default="")):
    if not (_env("ADMIN_KEY") and x_admin_key == _env("ADMIN_KEY")):
        from .hire import core
        if not core.is_admin(core.member(authorization)):
            raise HTTPException(403, "Only an admin can run the outbox")
    return {"done": process_due()}


@router.get("/providers")
def providers_get():
    return providers()
