"""HTTP hardening for the API: CORS to configured origins, rate limits, security headers.

Rate limits are an in-memory token bucket per (rule, client). Client = bearer token hash when present, else IP
(first X-Forwarded-For hop, set by the hosting proxy). One process keeps its own buckets: enough for one server or
a serverless instance; a shared limit would need Redis or a DB table. RATE_LIMIT=0 turns limits off (tests).
"""
import hashlib
import re
import threading
import time

from fastapi.middleware.cors import CORSMiddleware
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.responses import JSONResponse

from . import config

# (name, method, path regex, capacity, refill per minute)
RULES = [
    ("login", "POST", r"^/api/auth/(login|register)$", 10, 10),
    ("onboard", "POST", r"^/api/auth/(onboard|session)$", 10, 10),
    ("invite", "GET", r"^/api/auth/invite/", 20, 10),
    ("delete", "POST", r"^/api/me/delete$", 3, 1),
    ("export", "GET", r"^/api/me/export$", 6, 2),
    ("stt_sarvam", "POST", r"^/api/stt/sarvam$", 90, 90),   # short live caption windows: ~1 a second while talking
    ("stt", "POST", r"^/api/stt", 40, 40),
    ("tts", "POST", r"^/api/tts$", 90, 90),
    ("avatar", "POST", r"^/api/avatar/session$", 6, 3),
    ("interview", "POST", r"^/api/interview/", 60, 30),
    ("llm", "POST", r"^/api/(learners/[^/]+/(resume|projects|proofs)|projects/\d+/defense/|assess/[^/]+/task$|canvas/run$)", 20, 10),
    ("coach", "GET", r"^/api/learners/[^/]+/coach", 12, 6),
    ("anon_learner", "POST", r"^/api/learners$", 10, 5),
]
_COMPILED = [(n, m, re.compile(p), cap, per) for n, m, p, cap, per in RULES]
_buckets: dict = {}
_lock = threading.Lock()


def reset():
    with _lock:
        _buckets.clear()


def _client(request):
    auth = request.headers.get("authorization", "")
    if len(auth) > 12:
        return "t:" + hashlib.sha256(auth.encode()).hexdigest()[:20]
    fwd = request.headers.get("x-forwarded-for", "")
    ip = fwd.split(",")[0].strip() if fwd else (request.client.host if request.client else "?")
    return "ip:" + ip


def take(name, client, cap, per_min):
    """True when the call may go ahead."""
    now = time.monotonic()
    key = (name, client)
    with _lock:
        tokens, at = _buckets.get(key, (cap, now))
        tokens = min(cap, tokens + (now - at) * per_min / 60.0)
        if tokens < 1:
            _buckets[key] = (tokens, now)
            return False, int((1 - tokens) * 60 / per_min) + 1
        _buckets[key] = (tokens - 1, now)
        if len(_buckets) > 50000:
            _buckets.clear()
    return True, 0


class _Limits(BaseHTTPMiddleware):
    async def dispatch(self, request, call_next):
        if config.RATE_LIMIT:
            path, method = request.url.path, request.method
            for name, m, rx, cap, per in _COMPILED:
                if m == method and rx.search(path):
                    ok, wait = take(name, _client(request), cap, per)
                    if not ok:
                        return JSONResponse({"detail": "Too many requests. Please wait a moment and try again."},
                                            status_code=429, headers={"Retry-After": str(wait)})
                    # login also limited per IP, so rotating fake tokens does not help
                    if name in ("login", "onboard"):
                        ok, wait = take(name + "_ip", "ip:" + (request.client.host if request.client else "?"), cap * 3, per * 3)
                        if not ok:
                            return JSONResponse({"detail": "Too many requests. Please wait a moment and try again."},
                                                status_code=429, headers={"Retry-After": str(wait)})
                    break
        resp = await call_next(request)
        resp.headers.setdefault("X-Content-Type-Options", "nosniff")
        resp.headers.setdefault("X-Frame-Options", "DENY")
        resp.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        if request.url.path.startswith(("/api/auth", "/api/me")):
            resp.headers.setdefault("Cache-Control", "no-store")
        return resp


def install(app):
    app.add_middleware(_Limits)
    app.add_middleware(CORSMiddleware, allow_origins=config.CORS_ORIGINS, allow_credentials=False,
                       allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
                       allow_headers=["Authorization", "Content-Type"], max_age=600)
