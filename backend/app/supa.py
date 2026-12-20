"""Supabase Auth: verify an access token (JWT) sent as 'Authorization: Bearer <jwt>'.

Order of checks:
  1. Asymmetric keys (ES256 / RS256, new Supabase projects): signature checked against the project JWKS at
     {SUPABASE_URL}/auth/v1/.well-known/jwks.json, cached for 10 minutes (refetched early when a new kid shows up).
  2. HS256 (legacy projects): checked locally when SUPABASE_JWT_SECRET is set.
  3. Otherwise: GET {SUPABASE_URL}/auth/v1/user with the anon key; the answer is cached per token for 60 s.
Claims checked: exp, iss ({SUPABASE_URL}/auth/v1), aud ('authenticated'), role, sub.
Returns a small identity dict or None. Never raises on a bad token.
"""
import base64
import hashlib
import hmac
import json
import logging
import threading
import time

import httpx

from . import config

log = logging.getLogger("proofpath.auth")

_lock = threading.Lock()
_jwks = {"keys": {}, "at": 0.0, "tried": 0.0}
_user_cache: dict = {}
JWKS_TTL = 600
USER_TTL = 60
LEEWAY = 30


def enabled():
    return bool(config.SUPABASE_URL and config.SUPABASE_ANON_KEY)


def looks_like_jwt(tok):
    return tok.count(".") == 2 and tok.startswith("ey")


def _b64d(s):
    return base64.urlsafe_b64decode(s + "=" * (-len(s) % 4))


def _int(s):
    return int.from_bytes(_b64d(s), "big")


def _fetch_jwks():
    """Network call, separate so tests can replace it."""
    r = httpx.get(f"{config.SUPABASE_URL}/auth/v1/.well-known/jwks.json", timeout=5,
                  headers={"apikey": config.SUPABASE_ANON_KEY} if config.SUPABASE_ANON_KEY else {})
    r.raise_for_status()
    return r.json()


def _keys(kid, force=False):
    now = time.time()
    with _lock:
        fresh = now - _jwks["at"] < JWKS_TTL
        if fresh and (kid in _jwks["keys"] or not force):
            return _jwks["keys"]
        if now - _jwks["tried"] < 30 and _jwks["at"]:   # do not hammer the JWKS endpoint on unknown kids
            return _jwks["keys"]
        _jwks["tried"] = now
    try:
        body = _fetch_jwks()
        keys = {k.get("kid"): k for k in body.get("keys", []) if k.get("kid")}
    except Exception as e:  # network down: keep old keys, fall back to /auth/v1/user
        log.warning("Supabase JWKS fetch failed: %s", type(e).__name__)
        return _jwks["keys"]
    with _lock:
        _jwks.update(keys=keys, at=now)
    return keys


def _verify_sig(alg, jwk, signing_input, sig):
    from cryptography.hazmat.primitives import hashes
    from cryptography.hazmat.primitives.asymmetric import ec, padding, rsa, utils
    from cryptography.exceptions import InvalidSignature
    try:
        if alg == "ES256" and jwk.get("kty") == "EC":
            pub = ec.EllipticCurvePublicNumbers(_int(jwk["x"]), _int(jwk["y"]), ec.SECP256R1()).public_key()
            if len(sig) != 64:
                return False
            der = utils.encode_dss_signature(int.from_bytes(sig[:32], "big"), int.from_bytes(sig[32:], "big"))
            pub.verify(der, signing_input, ec.ECDSA(hashes.SHA256()))
            return True
        if alg == "RS256" and jwk.get("kty") == "RSA":
            pub = rsa.RSAPublicNumbers(_int(jwk["e"]), _int(jwk["n"])).public_key()
            pub.verify(sig, signing_input, padding.PKCS1v15(), hashes.SHA256())
            return True
    except (InvalidSignature, ValueError, KeyError):
        return False
    return False


def _claims_ok(c):
    now = time.time()
    if not c.get("sub") or c.get("exp", 0) + LEEWAY < now:
        return False
    if c.get("nbf") and c["nbf"] - LEEWAY > now:
        return False
    if c.get("iss") and c["iss"].rstrip("/") != f"{config.SUPABASE_URL.rstrip('/')}/auth/v1":
        return False
    aud = c.get("aud")
    auds = aud if isinstance(aud, list) else [aud]
    if "authenticated" not in auds:
        return False
    return c.get("role", "authenticated") == "authenticated"


def _identity(c):
    meta = c.get("user_metadata") or {}
    app = c.get("app_metadata") or {}
    return {"sub": c["sub"], "email": (c.get("email") or "").lower(), "name": meta.get("full_name") or meta.get("name") or "",
            "provider": app.get("provider") or "email", "email_verified": bool(meta.get("email_verified", True)),
            "role": meta.get("role") or "", "lang": meta.get("lang") or "", "exp": c.get("exp")}


def _via_user_endpoint(tok):
    key = hashlib.sha256(tok.encode()).hexdigest()
    hit = _user_cache.get(key)
    if hit and hit[0] > time.time():
        return hit[1]
    if not config.SUPABASE_URL or not config.SUPABASE_ANON_KEY:
        return None
    try:
        r = httpx.get(f"{config.SUPABASE_URL}/auth/v1/user", timeout=6,
                      headers={"apikey": config.SUPABASE_ANON_KEY, "Authorization": "Bearer " + tok})
    except httpx.HTTPError:
        return None
    if r.status_code != 200:
        return None
    u = r.json()
    ident = {"sub": u["id"], "email": (u.get("email") or "").lower(),
             "name": (u.get("user_metadata") or {}).get("full_name") or (u.get("user_metadata") or {}).get("name") or "",
             "provider": (u.get("app_metadata") or {}).get("provider") or "email", "email_verified": bool(u.get("email_confirmed_at")),
             "role": (u.get("user_metadata") or {}).get("role") or "", "lang": (u.get("user_metadata") or {}).get("lang") or "",
             "exp": None}
    if len(_user_cache) > 2000:
        _user_cache.clear()
    _user_cache[key] = (time.time() + USER_TTL, ident)
    return ident


def verify(tok):
    """Identity dict for a valid Supabase access token, else None."""
    if not config.SUPABASE_URL or not looks_like_jwt(tok):
        return None
    try:
        h64, p64, s64 = tok.split(".")
        head = json.loads(_b64d(h64))
        claims = json.loads(_b64d(p64))
        sig = _b64d(s64)
    except (ValueError, json.JSONDecodeError):
        return None
    alg, signing_input = head.get("alg"), f"{h64}.{p64}".encode()
    if alg in ("ES256", "RS256"):
        kid = head.get("kid")
        jwk = _keys(kid).get(kid) or _keys(kid, force=True).get(kid)
        if jwk:
            return _identity(claims) if _verify_sig(alg, jwk, signing_input, sig) and _claims_ok(claims) else None
        return _via_user_endpoint(tok) if _claims_ok(claims) else None
    if alg == "HS256":
        if config.SUPABASE_JWT_SECRET:
            good = hmac.compare_digest(hmac.new(config.SUPABASE_JWT_SECRET.encode(), signing_input, hashlib.sha256).digest(), sig)
            return _identity(claims) if good and _claims_ok(claims) else None
        return _via_user_endpoint(tok) if _claims_ok(claims) else None
    return None


def delete_auth_user(sub):
    """Remove the Supabase Auth user too (needs SUPABASE_SERVICE_ROLE_KEY, server side only). True when done."""
    if not (config.SUPABASE_URL and config.SUPABASE_SERVICE_ROLE_KEY):
        return False
    try:
        r = httpx.delete(f"{config.SUPABASE_URL}/auth/v1/admin/users/{sub}", timeout=8,
                         headers={"apikey": config.SUPABASE_SERVICE_ROLE_KEY, "Authorization": "Bearer " + config.SUPABASE_SERVICE_ROLE_KEY})
        return r.status_code in (200, 204, 404)
    except httpx.HTTPError:
        return False
