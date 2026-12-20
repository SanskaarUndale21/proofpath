"""Who is calling. One dependency for every route: current_user (Authorization: Bearer <token>).

Two kinds of token, same user rows:
  - Supabase Auth access token (JWT, email + password). Verified in supa.py, then mapped to an app user
    through auth_identities (provider 'supabase', subject = Supabase user id). First sign-in has no app user yet:
    the web app runs onboarding (accounts.py) which creates it.
  - Opaque demo token from handle + PIN login. Only for the seeded demo accounts (DEMO_LOGIN, default on), plus PIN
    sign-ups when PIN_SIGNUP is on (offline / local runs without Supabase keys). Expires after 30 days.
PINs are stored as salted PBKDF2. Roles: learner, recruiter (an institution is a recruiter in an org of kind institution).
"""
import hashlib
import hmac
import logging
import os
import secrets
import uuid
from datetime import datetime, timedelta, timezone

from fastapi import Header, HTTPException

from . import config, db, supa

log = logging.getLogger("proofpath.auth")
TOKEN_DAYS = 30


def _hash(pin: str, salt: bytes | None = None) -> str:
    salt = salt or os.urandom(16)
    h = hashlib.pbkdf2_hmac("sha256", pin.encode(), salt, 120_000)
    return salt.hex() + "$" + h.hex()


def _check(pin: str, stored: str | None) -> bool:
    if not stored or "$" not in stored:
        return False
    salt, h = stored.split("$")
    return hmac.compare_digest(_hash(pin, bytes.fromhex(salt)).split("$")[1], h)


def demo_handles():
    from .seed import DEMO_ACCOUNTS, FIELD_DEMOS
    return {a["handle"] for a in DEMO_ACCOUNTS} | {d["handle"] for d in FIELD_DEMOS}


def create_user(role, handle, pin, learner_id=None, org=None):
    handle = handle.strip().lower()
    with db.conn() as c:
        if c.execute("SELECT 1 FROM users WHERE handle=?", (handle,)).fetchone():
            raise ValueError("handle taken")
        uid = "usr_" + uuid.uuid4().hex[:10]
        c.execute("INSERT INTO users(id,role,handle,pin_hash,learner_id,org,created_at) VALUES(?,?,?,?,?,?,?)",
                  (uid, role, handle, _hash(pin) if pin else None, learner_id, org, db.now()))
    return uid


def login(handle, pin):
    handle = handle.strip().lower()
    demo = handle in demo_handles()
    if not ((demo and config.DEMO_LOGIN) or (not demo and config.PIN_SIGNUP)):
        raise PermissionError("PIN login is only for the demo accounts. Sign in with your email.")
    with db.conn() as c:
        u = c.execute("SELECT * FROM users WHERE handle=?", (handle,)).fetchone()
        if not u or not _check(pin, u["pin_hash"]):
            raise PermissionError("wrong handle or PIN")
        tok = _signed(handle) if demo else secrets.token_urlsafe(24)
        if not demo:
            c.execute("INSERT INTO tokens(token,user_id,created_at) VALUES(?,?,?)", (tok, u["id"], db.now()))
    return tok, public(dict(u))


def _secret():
    import hashlib
    return hashlib.sha256(("pp-demo-token|" + (config.ISSUER_KEY_PEM or "local-dev")).encode()).digest()


def _signed(handle):
    """Stateless demo token: works on every server instance, even when each has its own database."""
    import hmac, hashlib, time
    body = f"d1.{handle}.{int(time.time())}"
    return body + "." + hmac.new(_secret(), body.encode(), hashlib.sha256).hexdigest()[:32]


def _from_signed(tok):
    import hmac, hashlib, time
    try:
        body, sig = tok.rsplit(".", 1)
        _, handle, ts = body.split(".", 2)
    except ValueError:
        return None
    good = hmac.new(_secret(), body.encode(), hashlib.sha256).hexdigest()[:32]
    if not hmac.compare_digest(sig, good) or time.time() - int(ts) > TOKEN_DAYS * 86400:
        return None
    with db.conn() as c:
        r = c.execute("SELECT * FROM users WHERE handle=?", (handle,)).fetchone()
    return public(dict(r)) if r else None


def logout(tok):
    if tok and not supa.looks_like_jwt(tok) and not tok.startswith("d1."):
        with db.conn() as c:
            c.execute("DELETE FROM tokens WHERE token=?", (tok,))


def public(u):
    return {"id": u["id"], "role": u["role"], "handle": u["handle"],
            "learner_id": u.get("learner_id"), "org": u.get("org")}


def _cutoff():
    return (datetime.now(timezone.utc) - timedelta(days=TOKEN_DAYS)).strftime("%Y-%m-%dT%H:%M:%S.000Z")


def identity_from_token(tok):
    """Verified Supabase identity for a JWT bearer, else None."""
    return supa.verify(tok) if tok and supa.looks_like_jwt(tok) else None


def user_for_identity(ident):
    with db.conn() as c:
        r = c.execute("SELECT u.* FROM auth_identities i JOIN users u ON u.id=i.user_id WHERE i.id=?",
                      ("supabase:" + ident["sub"],)).fetchone()
    return public(dict(r)) if r else None


def user_from_token(tok):
    if not tok:
        return None
    if supa.looks_like_jwt(tok):
        ident = identity_from_token(tok)
        return user_for_identity(ident) if ident else None
    if tok.startswith("d1."):
        return _from_signed(tok)
    with db.conn() as c:
        r = c.execute("SELECT u.*, t.created_at AS tok_at FROM tokens t JOIN users u ON u.id=t.user_id WHERE t.token=?",
                      (tok,)).fetchone()
    if not r:
        return None
    r = dict(r)
    if (r.get("tok_at") or "") < _cutoff():
        logout(tok)
        return None
    return public(r)


def bearer(authorization):
    return (authorization or "").removeprefix("Bearer ").strip()


def current_user(authorization: str = Header(default="")):
    """FastAPI dependency. Header: Authorization: Bearer <token> (Supabase JWT or demo token)."""
    tok = bearer(authorization)
    u = user_from_token(tok) if tok else None
    if not u:
        if tok and supa.looks_like_jwt(tok) and identity_from_token(tok):
            raise HTTPException(401, "finish sign-up first")
        raise HTTPException(401, "login required")
    return u


def maybe_user(authorization):
    tok = bearer(authorization)
    return user_from_token(tok) if tok else None


def require(role):
    def dep(authorization: str = Header(default="")):
        u = current_user(authorization)
        if u["role"] != role:
            raise HTTPException(403, f"{role} only")
        return u
    return dep


def startup_check():
    if not supa.enabled():
        log.warning("Supabase sign-in is OFF (SUPABASE_URL or SUPABASE_ANON_KEY missing). Only demo login works%s.",
                    " and PIN sign-up" if config.PIN_SIGNUP else "")
