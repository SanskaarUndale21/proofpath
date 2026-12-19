"""Identity check, privacy first. Owner: identity.

The face work happens on the learner's device (MediaPipe in the browser). The server never sees a photo
or video. It stores only:
  - a compact quantized face descriptor ("template", about 1.8 KB of numbers, a face cannot be rebuilt from it)
    plus its sha256 digest, after explicit consent and a passed liveness check (blink, head turn);
  - per-session check results: a similarity score (0..1) and pass / flag / no_face.
The learner can delete the template and all check results at any time.
A flag is a signal for a human to review. It never fails, blocks or rejects anyone on its own.
The template and checks are never put in a credential (credentials carry no identity data by design).
"""
import base64
import hashlib
import re

from . import db

VERSION = "geo1+mnv3s"
THRESHOLD = 0.62           # same value as THRESHOLD in frontend/src/components/identity/face.js
CONTEXTS = ("interview", "assess", "challenge", "enroll")
CONSENT_TEXT = ("I agree that ProofPath measures my face on this device to check that the same person takes my "
                "interviews and challenges. Only a numeric face template is saved, never a photo or video. "
                "I can delete it at any time.")
_G_BYTES = (171 * 2,)      # 19 rigid points -> 171 pairwise ratios, int16
_A_BYTES = (0, 1024)       # optional appearance vector, int8 (MobileNet v3 small)
_B64 = re.compile(r"^[A-Za-z0-9+/]*={0,2}$")

_ready = set()


def _ensure():
    key = (db.is_pg(), str(db.config.DATABASE_URL or db.config.DB_PATH))
    if key in _ready:
        return
    auto = "SERIAL PRIMARY KEY" if db.is_pg() else "INTEGER PRIMARY KEY AUTOINCREMENT"
    with db.conn() as c:
        c.execute("CREATE TABLE IF NOT EXISTS identity_templates(learner_id TEXT PRIMARY KEY, template TEXT, digest TEXT, "
                  "version TEXT, liveness_json TEXT, consent_text TEXT, consent_at TEXT, updated_at TEXT)")
        c.execute(f"CREATE TABLE IF NOT EXISTS identity_checks(id {auto}, learner_id TEXT, context TEXT, session_ref TEXT, "
                  "similarity REAL, result TEXT, digest TEXT, created_at TEXT)")
        c.execute("CREATE INDEX IF NOT EXISTS idc_learner ON identity_checks(learner_id)")
    _ready.add(key)


def _valid_template(t):
    parts = (t or "").split("|")
    if len(parts) != 3 or parts[0] != VERSION:
        raise ValueError("unknown template format")
    try:
        g = base64.b64decode(parts[1], validate=True) if _B64.match(parts[1]) else None
        a = base64.b64decode(parts[2], validate=True) if _B64.match(parts[2]) else None
    except ValueError:
        g = a = None
    if g is None or a is None or len(g) not in _G_BYTES or len(a) not in _A_BYTES:
        raise ValueError("template has the wrong size")


def digest(t):
    return hashlib.sha256(t.encode()).hexdigest()


def enroll(lid, template, liveness, consent):
    """Save the template after consent and a passed liveness check. Replaces any earlier one."""
    if not consent:
        raise ValueError("consent is required")
    live = {k: bool((liveness or {}).get(k)) for k in ("blink", "turn_left", "turn_right")}
    if not all(live.values()):
        raise ValueError("liveness check not complete: blink and turn both ways")
    _valid_template(template)
    _ensure()
    dg, now = digest(template), db.now()
    with db.conn() as c:
        c.execute("DELETE FROM identity_templates WHERE learner_id=?", (lid,))
        c.execute("INSERT INTO identity_templates(learner_id,template,digest,version,liveness_json,consent_text,consent_at,updated_at)"
                  " VALUES(?,?,?,?,?,?,?,?)", (lid, template, dg, VERSION, db.dumps(live), CONSENT_TEXT, now, now))
        c.execute("INSERT INTO identity_checks(learner_id,context,session_ref,similarity,result,digest,created_at) VALUES(?,?,?,?,?,?,?)",
                  (lid, "enroll", None, 1.0, "pass", dg, now))
    return status(lid)


def template(lid):
    """Owner only (checked in the route): the template the device compares against."""
    _ensure()
    with db.conn() as c:
        r = c.execute("SELECT template, digest, version, consent_at FROM identity_templates WHERE learner_id=?", (lid,)).fetchone()
    return dict(r) if r else None


def check(lid, context, similarity, digest_, ref=None):
    """Record one on-device comparison. The server re-derives pass/flag from the score, so a client
    cannot send 'pass' with a low score. no_face when the device saw no usable face (similarity None)."""
    if context not in CONTEXTS or context == "enroll":
        raise ValueError("unknown context")
    t = template(lid)
    if not t:
        raise KeyError("no identity template: verify it's you first")
    if digest_ != t["digest"]:
        raise ValueError("template changed: reload and check again")
    if similarity is None:
        result, sim = "no_face", None
    else:
        sim = round(min(1.0, max(0.0, float(similarity))), 3)
        result = "pass" if sim >= THRESHOLD else "flag"
    with db.conn() as c:
        c.execute("INSERT INTO identity_checks(learner_id,context,session_ref,similarity,result,digest,created_at) VALUES(?,?,?,?,?,?,?)",
                  (lid, context, (ref or "")[:64] or None, sim, result, digest_, db.now()))
    return {"result": result, "similarity": sim, "threshold": THRESHOLD}


def delete(lid):
    _ensure()
    with db.conn() as c:
        c.execute("DELETE FROM identity_templates WHERE learner_id=?", (lid,))
        c.execute("DELETE FROM identity_checks WHERE learner_id=?", (lid,))
    return {"ok": True, "identity_checked": False}


def summary(lid):
    """Integrity signal for recruiters and the profile. No template, no scores per frame, just counts."""
    _ensure()
    with db.conn() as c:
        t = c.execute("SELECT consent_at, updated_at FROM identity_templates WHERE learner_id=?", (lid,)).fetchone()
        rows = c.execute("SELECT context, result, created_at FROM identity_checks WHERE learner_id=? AND context<>'enroll' "
                         "ORDER BY created_at DESC LIMIT 200", (lid,)).fetchall()
    rows = [dict(r) for r in rows]
    return {
        "identity_checked": bool(t),
        "enrolled_at": t["updated_at"] if t else None,
        "last_check_at": rows[0]["created_at"] if rows else (t["updated_at"] if t else None),
        "checks": sum(r["result"] != "no_face" for r in rows),
        "flags": sum(r["result"] == "flag" for r in rows),
        "no_face": sum(r["result"] == "no_face" for r in rows),
        "note": "Checked on the learner's device. A flag means review the recording or ask again; it never decides.",
    }


def session_summary(lid, ref):
    """Checks for one interview or challenge session."""
    _ensure()
    with db.conn() as c:
        rows = [dict(r) for r in c.execute("SELECT similarity, result, created_at FROM identity_checks WHERE learner_id=? AND session_ref=? "
                                           "ORDER BY created_at", (lid, ref))]
    return {"checks": len(rows), "flags": sum(r["result"] == "flag" for r in rows),
            "min_similarity": min((r["similarity"] for r in rows if r["similarity"] is not None), default=None)}


def status(lid):
    s = summary(lid)
    t = template(lid)
    return {**s, "digest": t["digest"] if t else None, "version": VERSION, "threshold": THRESHOLD, "consent_text": CONSENT_TEXT}
