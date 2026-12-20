"""Shared bits for the ops package: admin dependency, admin audit log, salted subject hashes."""
import hashlib
import hmac
import secrets

from fastapi import Header, HTTPException

from .. import auth, db
from . import schema

ADMIN_HANDLE = "admin"   # demo admin, PIN 1234, marked demo in the console


def require_admin(authorization: str = Header(default="")):
    """FastAPI dependency: only users with role 'admin'. 401 logged out, 403 anyone else."""
    u = auth.current_user(authorization)
    if u["role"] != "admin":
        raise HTTPException(403, "Only a ProofPath admin can do this")
    schema.ensure()
    return u


def maybe_user(authorization: str):
    tok = (authorization or "").removeprefix("Bearer ").strip()
    return auth.user_from_token(tok) if tok else None


def audit(admin, action, target_kind="", target_id="", detail=None):
    schema.ensure()
    with db.conn() as c:
        c.execute("INSERT INTO admin_audit(admin_id,admin_handle,action,target_kind,target_id,detail_json,at) VALUES(?,?,?,?,?,?,?)",
                  (admin["id"], admin.get("handle"), action, target_kind, str(target_id or ""), db.dumps(detail or {}), db.now()))


def meta_get(key, default=None):
    schema.ensure()
    with db.conn() as c:
        r = c.execute("SELECT value FROM ops_meta WHERE key=?", (key,)).fetchone()
    return r["value"] if r else default


def meta_set(key, value):
    schema.ensure()
    with db.conn() as c:
        c.execute("DELETE FROM ops_meta WHERE key=?", (key,))
        c.execute("INSERT INTO ops_meta(key,value) VALUES(?,?)", (key, value))


_SALT = {}


def _salt():
    k = schema._key()
    if k not in _SALT:
        s = meta_get("analytics_salt")
        if not s:
            s = secrets.token_hex(16)
            meta_set("analytics_salt", s)
        _SALT[k] = s.encode()
    return _SALT[k]


def subject(raw):
    """Stable pseudonymous id for analytics and reports. The raw user or learner id never lands in the event table."""
    if not raw:
        return ""
    return hmac.new(_salt(), str(raw).encode(), hashlib.sha256).hexdigest()[:16]


def ensure_admin_user():
    """Seed the one demo admin (handle admin, PIN 1234). Idempotent; keeps an existing admin as is."""
    with db.conn() as c:
        r = c.execute("SELECT role FROM users WHERE handle=?", (ADMIN_HANDLE,)).fetchone()
    if r:
        return False
    auth.create_user("admin", ADMIN_HANDLE, "1234", None, "ProofPath operations (demo)")
    return True
