"""Observability: Sentry (no-op without SENTRY_DSN), one JSON log line per request with a request id, a friendly
JSON error for anything unhandled, per-user rate limits with a clear message, and provider status for /api/health.

Env
  SENTRY_DSN, SENTRY_ENV (default development), SENTRY_TRACES (0..1, default 0)
  RATE_LIMIT_PER_MIN   overall requests a minute per user (or per IP when logged out); 0 turns it off. Default 240.
                       Route specific limits (login, AI, voice) live in security.py; RATE_LIMIT=0 turns both off.
                       Any 429 that carries Retry-After is answered with the same friendly JSON:
                       {detail: "You are going a bit fast. Please wait N seconds and try again.", code: rate_limited, retry_after: N}
  LOG_JSON             1 (default) JSON lines on stdout, 0 off
"""
import contextvars
import hashlib
import json
import logging
import os
import re
import sys
import threading
import time
import traceback
import uuid
from collections import defaultdict, deque

from .. import config, db

request_id = contextvars.ContextVar("request_id", default="")
log = logging.getLogger("proofpath.request")
_RID_OK = re.compile(r"^[A-Za-z0-9._-]{6,64}$")
SKIP_LIMIT = re.compile(r"^/api/(health$|billing/webhook$|events$)")
_sentry = {"on": False}


class _JsonFormatter(logging.Formatter):
    def format(self, rec):
        out = {"ts": time.strftime("%Y-%m-%dT%H:%M:%S", time.gmtime(rec.created)) + f".{int(rec.msecs):03d}Z",
               "level": rec.levelname.lower(), "msg": rec.getMessage(), "rid": request_id.get() or None}
        out.update(getattr(rec, "extra_fields", {}) or {})
        if rec.exc_info:
            out["error"] = "".join(traceback.format_exception(*rec.exc_info))[-4000:]
        return json.dumps(out, ensure_ascii=False)


def setup_logging():
    if os.getenv("LOG_JSON", "1") == "0" or getattr(log, "_pp_ready", False):
        return
    h = logging.StreamHandler(sys.stdout)
    h.setFormatter(_JsonFormatter())
    log.addHandler(h)
    log.setLevel(logging.INFO)
    log.propagate = False
    log._pp_ready = True


def _scrub(event, _hint):
    req = event.get("request") or {}
    hdrs = req.get("headers") or {}
    for k in list(hdrs):
        if k.lower() in ("authorization", "cookie", "x-razorpay-signature"):
            hdrs[k] = "[removed]"
    if "data" in req:
        req["data"] = "[removed]"
    return event


def init_sentry():
    dsn = os.getenv("SENTRY_DSN", "")
    if not dsn or _sentry["on"]:
        return _sentry["on"]
    try:
        import sentry_sdk
        sentry_sdk.init(dsn=dsn, environment=os.getenv("SENTRY_ENV", "development"),
                        traces_sample_rate=float(os.getenv("SENTRY_TRACES", "0") or 0), send_default_pii=False, before_send=_scrub)
        _sentry["on"] = True
    except Exception:
        log.warning("sentry init failed", exc_info=True)
    return _sentry["on"]


def capture(exc):
    if not _sentry["on"]:
        return
    try:
        import sentry_sdk
        with sentry_sdk.new_scope() as scope:
            scope.set_tag("request_id", request_id.get())
            sentry_sdk.capture_exception(exc)
    except Exception:
        pass


# ---------------------------------------------------------------- rate limits
class Limiter:
    """Sliding one-minute window per key, in process. Good for one server; a shared store would be the next step."""

    def __init__(self):
        self.hits = defaultdict(deque)
        self.lock = threading.Lock()

    def hit(self, key, limit, window=60.0):
        """Returns 0 when allowed, else seconds to wait."""
        now = time.monotonic()
        with self.lock:
            q = self.hits[key]
            while q and now - q[0] >= window:
                q.popleft()
            if len(q) >= limit:
                return max(1, int(window - (now - q[0])) + 1)
            q.append(now)
            if len(self.hits) > 50_000:      # keep memory bounded
                for k in list(self.hits)[:10_000]:
                    if not self.hits[k]:
                        del self.hits[k]
        return 0


limiter = Limiter()


def _limit():
    if not getattr(config, "RATE_LIMIT", True) or os.getenv("RATE_LIMIT", "1") == "0":
        return 0
    return int(os.getenv("RATE_LIMIT_PER_MIN", "240") or 0)


def _who(request):
    tok = (request.headers.get("authorization") or "").removeprefix("Bearer ").strip()
    if tok:
        return "u:" + hashlib.sha256(tok.encode()).hexdigest()[:16], True
    fwd = (request.headers.get("x-forwarded-for") or "").split(",")[0].strip()
    return "ip:" + (fwd or (request.client.host if request.client else "?")), False


def friendly_429(wait):
    return {"detail": f"You are going a bit fast. Please wait {wait} seconds and try again.", "code": "rate_limited", "retry_after": wait}


def install(app):
    from fastapi import Request
    from fastapi.responses import JSONResponse

    setup_logging()
    init_sentry()

    @app.middleware("http")
    async def _observe(request: Request, call_next):
        rid = request.headers.get("x-request-id", "")
        rid = rid if _RID_OK.match(rid) else uuid.uuid4().hex[:16]
        token = request_id.set(rid)
        t0 = time.perf_counter()
        path = request.url.path
        who, logged_in = _who(request)
        status = 500
        try:
            per_min = _limit()
            if per_min and path.startswith("/api/") and not SKIP_LIMIT.match(path):
                wait = limiter.hit(who, per_min)
                if wait:
                    status = 429
                    return JSONResponse(friendly_429(wait), status_code=429, headers={"Retry-After": str(wait), "X-Request-ID": rid})
            try:
                resp = await call_next(request)
            except Exception as e:      # anything a route did not handle: log, report, friendly JSON
                capture(e)
                log.error("unhandled", exc_info=True, extra={"extra_fields": {"path": path, "method": request.method}})
                return JSONResponse({"detail": "Something went wrong on our side. Please try again.", "request_id": rid}, status_code=500,
                                    headers={"X-Request-ID": rid})
            status = resp.status_code
            if status == 429 and resp.headers.get("retry-after", "").isdigit():   # route limits (security.py): same friendly shape
                wait = int(resp.headers["retry-after"])
                return JSONResponse(friendly_429(wait), status_code=429, headers={"Retry-After": str(wait), "X-Request-ID": rid})
            resp.headers["X-Request-ID"] = rid
            return resp
        finally:
            ms = round((time.perf_counter() - t0) * 1000, 1)
            if path.startswith("/api/"):
                log.info("request", extra={"extra_fields": {"method": request.method, "path": path, "status": status, "ms": ms,
                                                            "auth": logged_in}})
            request_id.reset(token)


# ---------------------------------------------------------------- health
def health_extra():
    t0 = time.perf_counter()
    try:
        with db.conn() as c:
            c.execute("SELECT 1").fetchone()
        dbs = {"ok": True, "kind": "postgres" if db.is_pg() else "sqlite", "ms": round((time.perf_counter() - t0) * 1000, 1)}
    except Exception as e:
        dbs = {"ok": False, "kind": "postgres" if db.is_pg() else "sqlite", "error": type(e).__name__}
    try:
        import importlib.util
        edge = importlib.util.find_spec("edge_tts") is not None
    except Exception:
        edge = False
    cloud_tts = "openai" if (config.OPENAI_API_KEY and config.LLM_PROVIDER == "openai") else "gemini" if config.GEMINI_API_KEY else None
    tts_p = "edge-neural" if (config.NEURAL_TTS and edge) else cloud_tts or "device"
    from . import billing
    per_min = _limit()
    return {
        "checks": {
            "db": dbs,
            "llm": {"ok": config.llm_ready(), "provider": config.LLM_PROVIDER, "mode": "live" if config.llm_ready() else "offline rules"},
            "tts": {"ok": True, "provider": tts_p, "neural": bool(config.NEURAL_TTS and edge), "cloud": cloud_tts,
                    "fallback": "device voice"},
            "stt": {"ok": True, "provider": "gemini" if config.GEMINI_API_KEY else "browser",
                    "server": bool(config.GEMINI_API_KEY), "fallback": "browser speech"},
            "avatar": {"ok": True, "provider": "simli" if config.SIMLI_API_KEY else "off"},
            "payments": {"ok": True, "provider": "razorpay", "mode": billing.mode()},
            "sentry": {"ok": True, "on": _sentry["on"]},
        },
        "rate_limit": {"per_min": per_min},
        "request_id": request_id.get() or None,
    }
