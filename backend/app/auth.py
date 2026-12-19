"""Simple demo auth: handle + 4 to 8 digit PIN (low-end phone friendly, no email needed).
Two roles: learner, recruiter. PINs stored as salted PBKDF2. Token = random bearer.
Demo accounts (mock data, test values): see seed.DEMO_ACCOUNTS.
"""
import hashlib
import hmac
import os
import secrets
import uuid

from fastapi import Header, HTTPException

from . import db


def _hash(pin: str, salt: bytes | None = None) -> str:
    salt = salt or os.urandom(16)
    h = hashlib.pbkdf2_hmac("sha256", pin.encode(), salt, 120_000)
    return salt.hex() + "$" + h.hex()


def _check(pin: str, stored: str) -> bool:
    salt, h = stored.split("$")
    return hmac.compare_digest(_hash(pin, bytes.fromhex(salt)).split("$")[1], h)


def create_user(role, handle, pin, learner_id=None, org=None):
    handle = handle.strip().lower()
    with db.conn() as c:
        if c.execute("SELECT 1 FROM users WHERE handle=?", (handle,)).fetchone():
            raise ValueError("handle taken")
        uid = "usr_" + uuid.uuid4().hex[:10]
        c.execute("INSERT INTO users(id,role,handle,pin_hash,learner_id,org,created_at) VALUES(?,?,?,?,?,?,?)",
                  (uid, role, handle, _hash(pin), learner_id, org, db.now()))
    return uid


def login(handle, pin):
    with db.conn() as c:
        u = c.execute("SELECT * FROM users WHERE handle=?", (handle.strip().lower(),)).fetchone()
        if not u or not _check(pin, u["pin_hash"]):
            raise PermissionError("wrong handle or PIN")
        tok = secrets.token_urlsafe(24)
        c.execute("INSERT INTO tokens(token,user_id,created_at) VALUES(?,?,?)", (tok, u["id"], db.now()))
    return tok, public(dict(u))


def public(u):
    return {"id": u["id"], "role": u["role"], "handle": u["handle"],
            "learner_id": u.get("learner_id"), "org": u.get("org")}


def user_from_token(tok):
    with db.conn() as c:
        r = c.execute("SELECT u.* FROM tokens t JOIN users u ON u.id=t.user_id WHERE t.token=?", (tok,)).fetchone()
    return public(dict(r)) if r else None


def current_user(authorization: str = Header(default="")):
    """FastAPI dependency. Header: Authorization: Bearer <token>"""
    tok = authorization.removeprefix("Bearer ").strip()
    u = user_from_token(tok) if tok else None
    if not u:
        raise HTTPException(401, "login required")
    return u


def require(role):
    def dep(authorization: str = Header(default="")):
        u = current_user(authorization)
        if u["role"] != role:
            raise HTTPException(403, f"{role} only")
        return u
    return dep
