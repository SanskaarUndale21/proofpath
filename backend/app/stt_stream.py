"""Realtime speech to text: a WebSocket proxy from the browser to Sarvam's realtime STT (saaras:v4).

Browser  -> /api/stt/stream
  1. text  {"type":"start","token":"<bearer>","lang":"en"|"hi"|"kn"}   (or ?token=&lang= on the URL)
  2. binary frames: 16 kHz mono PCM s16le, ~100 ms each (silence may be skipped by the client)
  3. text  {"type":"ping"} keepalive while silent, {"type":"stop"} to finish (pending speech is finalized first)
Proxy    -> browser (text JSON)
  {"type":"ready"} | {"type":"partial","text"} | {"type":"final","text"} | {"type":"vad","speech":bool}
  {"type":"pong"} | {"type":"error","code","message","fatal"} | {"type":"end"}
Close codes: 4401 login required, 4429 too many sessions, 4503 streaming off, 4502 upstream down, 4408 idle.

The key (SARVAM_API_KEY) stays on the server. The upstream socket opens lazily again after Sarvam's own idle close
(no audio for 60 s, common when the client skips silence), with a short backoff and a few tries.
"""
import asyncio
import base64
import json
import logging
import time
import urllib.parse
from collections import defaultdict, deque

from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from starlette.concurrency import run_in_threadpool

from . import auth, config

log = logging.getLogger("proofpath.stt")
router = APIRouter()

LANGS = {"en": "en-IN", "hi": "hi-IN", "kn": "kn-IN", "ta": "ta-IN", "te": "te-IN", "mr": "mr-IN", "bn": "bn-IN",
         "gu": "gu-IN", "ml": "ml-IN", "pa": "pa-IN", "or": "or-IN"}
FRAME_MAX = 16000          # bytes per audio frame upstream (500 ms; Sarvam's cap on stream_type fast)
BUFFER_MAX = 32000 * 3     # audio kept while the upstream socket (re)connects: 3 s
FATAL_UP = {"invalid_subscription_key", "invalid_request", "invalid_model"}


def available() -> bool:
    return bool(config.SARVAM_API_KEY) and config.STT_STREAM


def capability() -> dict:
    """For /api/health: lets the client pick the streaming mode."""
    return {"stt_stream": available(), "stt_stream_path": "/api/stt/stream" if available() else None}


def upstream_url(lang: str) -> str:
    q = {"language_code": LANGS.get(lang, lang if lang in LANGS.values() else "en-IN"), "model": config.SARVAM_STT_MODEL,
         "stream_type": config.SARVAM_STT_STREAM_TYPE, "encoding": "linear16", "sample_rate": "16000",
         "silence_duration_ms": str(config.SARVAM_STT_SILENCE_MS)}
    return config.SARVAM_STT_WS_URL + "?" + urllib.parse.urlencode(q)


async def _connect(url: str, headers: dict):
    """Open the upstream socket. Tests replace this or point SARVAM_STT_WS_URL at a local fake server."""
    from websockets.asyncio.client import connect
    return await connect(url, additional_headers=headers, open_timeout=6, ping_interval=20, ping_timeout=20,
                         max_size=2 ** 20, close_timeout=2)


# ---------- per-user limits (in memory, per process) ----------
_active: dict[str, int] = defaultdict(int)
_starts: dict[str, deque] = defaultdict(deque)
_usage: dict[tuple, float] = defaultdict(float)     # (user, utc day) -> audio seconds sent upstream


def _day():
    return time.strftime("%Y-%m-%d", time.gmtime())


def _admit(uid: str):
    """None if the user may open a session now, else a reason code."""
    now = time.time(); q = _starts[uid]
    while q and now - q[0] > 60:
        q.popleft()
    if _active[uid] >= config.STT_MAX_CONCURRENT:
        return "too_many_sessions"
    if len(q) >= config.STT_SESSIONS_PER_MIN:
        return "rate_limited"
    if _usage[(uid, _day())] >= config.STT_DAILY_SECONDS:
        return "daily_limit"
    q.append(now)
    return None


def reset_limits():
    _active.clear(); _starts.clear(); _usage.clear()


class _Session:
    def __init__(self, ws: WebSocket, uid: str, lang: str):
        self.ws, self.uid, self.lang = ws, uid, lang
        self.up = None                 # upstream socket
        self.reader = None             # task reading upstream
        self.lock = asyncio.Lock()     # one sender to the browser at a time
        self.uplock = asyncio.Lock()   # one upstream (re)connect at a time
        self.pending = deque(); self.pending_bytes = 0
        self.done = False; self.ending = False
        self.ended = asyncio.Event()
        self.fails = 0

    async def tell(self, **m):
        if self.done and m.get("type") not in ("end", "error"):
            return
        async with self.lock:
            try:
                await self.ws.send_text(json.dumps(m))
            except Exception:
                self.done = True

    async def ensure_up(self) -> bool:
        if self.up is not None:
            return True
        async with self.uplock:
            if self.up is not None:
                return True
            delay = 0.4
            for attempt in range(3):
                try:
                    self.up = await _connect(upstream_url(self.lang), {"api-subscription-key": config.SARVAM_API_KEY})
                    self.fails = 0
                    self.reader = asyncio.create_task(self.read_up(self.up))
                    log.info("stt upstream open user=%s lang=%s attempt=%d", self.uid, self.lang, attempt + 1)
                    return True
                except Exception as e:  # network, handshake 4xx (bad key), timeout
                    log.warning("stt upstream connect failed (%s)", type(e).__name__)
                    if "401" in str(e) or "403" in str(e):
                        break
                    await asyncio.sleep(delay); delay *= 2.5
            self.fails += 1
            return False

    async def read_up(self, up):
        try:
            async for raw in up:
                if isinstance(raw, bytes):
                    continue
                try:
                    m = json.loads(raw)
                except ValueError:
                    continue
                ev = m.get("event") or m.get("type")
                if ev == "transcript.partial":
                    await self.tell(type="partial", text=(m.get("text") or "").strip())
                elif ev == "transcript.final":
                    await self.tell(type="final", text=(m.get("text") or "").strip())
                elif ev in ("vad.speech_start", "vad.speech_end"):
                    await self.tell(type="vad", speech=ev == "vad.speech_start")
                elif ev == "error":
                    code = str(m.get("code") or "upstream")
                    if code == "inactivity_timeout":
                        break                                  # normal when silence is skipped: reopen on next audio
                    fatal = bool(m.get("is_fatal")) and code in FATAL_UP
                    log.warning("stt upstream error code=%s fatal=%s", code, m.get("is_fatal"))
                    await self.tell(type="error", code=code, message=str(m.get("message") or "")[:200], fatal=fatal)
                    if fatal:
                        self.done = True
                        break
                elif ev == "session.end":
                    break
        except Exception as e:
            log.info("stt upstream closed (%s)", type(e).__name__)
        finally:
            if self.up is up:
                self.up = None
            try:
                await up.close()
            except Exception:
                pass
            if self.ending or self.done:
                self.ended.set()

    async def audio(self, data: bytes):
        if not data or len(data) % 2:
            return
        self.pending.append(data); self.pending_bytes += len(data)
        while self.pending_bytes > BUFFER_MAX:
            self.pending_bytes -= len(self.pending.popleft())
        if not await self.ensure_up():
            if self.fails >= 2:
                await self.tell(type="error", code="upstream_unavailable", message="speech service unreachable", fatal=True)
                self.done = True
            return
        up = self.up
        while self.pending:
            chunk = self.pending.popleft(); self.pending_bytes -= len(chunk)
            for i in range(0, len(chunk), FRAME_MAX):
                part = chunk[i:i + FRAME_MAX]
                try:
                    await up.send(json.dumps({"event": "audio_input", "audio": base64.b64encode(part).decode()}))
                except Exception:
                    self.up = None if self.up is up else self.up
                    return
                _usage[(self.uid, _day())] += len(part) / 32000

    async def finish(self, wait=4.0):
        """Ask Sarvam to finalize what is pending, relay the last finals, then close upstream."""
        self.ending = True
        up = self.up
        if up is not None:
            try:
                await up.send(json.dumps({"event": "end"}))
                await asyncio.wait_for(self.ended.wait(), wait)
            except Exception:
                pass
        await self.close_up()

    async def close_up(self):
        up, self.up = self.up, None
        if up is not None:
            try:
                await up.close()
            except Exception:
                pass
        if self.reader and not self.reader.done():
            self.reader.cancel()


async def _first_message(ws: WebSocket, timeout: float):
    m = await asyncio.wait_for(ws.receive(), timeout)
    if m.get("type") == "websocket.disconnect":
        raise WebSocketDisconnect(m.get("code", 1000))
    try:
        return json.loads(m.get("text") or "{}")
    except ValueError:
        return {}


@router.websocket("/api/stt/stream")
async def stream(ws: WebSocket):
    await ws.accept()
    if not available():
        await ws.send_text(json.dumps({"type": "error", "code": "unavailable", "message": "streaming speech is off", "fatal": True}))
        await ws.close(4503); return
    tok = ws.query_params.get("token") or ""
    lang = ws.query_params.get("lang") or "en"
    try:
        if not tok:
            first = await _first_message(ws, 8)
            tok, lang = str(first.get("token") or ""), str(first.get("lang") or lang)
    except (asyncio.TimeoutError, WebSocketDisconnect):
        try:
            await ws.close(4401)
        except Exception:
            pass
        return
    u = await run_in_threadpool(auth.user_from_token, tok) if tok else None
    if not u:
        await ws.send_text(json.dumps({"type": "error", "code": "login_required", "message": "login required", "fatal": True}))
        await ws.close(4401); return
    uid = u["id"]
    why = _admit(uid)
    if why:
        await ws.send_text(json.dumps({"type": "error", "code": why, "message": "too many voice sessions, wait a moment", "fatal": True}))
        await ws.close(4429); return
    _active[uid] += 1
    s = _Session(ws, uid, lang if lang in LANGS or lang in LANGS.values() else "en")
    started = time.monotonic(); code = 1000
    try:
        if not await s.ensure_up():
            await s.tell(type="error", code="upstream_unavailable", message="speech service unreachable", fatal=True)
            code = 4502; return
        await s.tell(type="ready", lang=LANGS.get(s.lang, s.lang))
        while not s.done:
            left = config.STT_MAX_SESSION_S - (time.monotonic() - started)
            if left <= 0:
                await s.finish()
                await s.tell(type="error", code="max_session", message="voice session time limit, reconnecting", fatal=False)
                break
            try:
                m = await asyncio.wait_for(ws.receive(), min(config.STT_IDLE_S, left))
            except asyncio.TimeoutError:
                if time.monotonic() - started >= config.STT_MAX_SESSION_S:
                    continue
                await s.close_up(); code = 4408
                await s.tell(type="error", code="idle", message="no audio for a while", fatal=False)
                break
            if m.get("type") == "websocket.disconnect":
                s.done = True; break
            if m.get("bytes") is not None:
                await s.audio(m["bytes"])
                if s.done:
                    code = 4502
                continue
            try:
                c = json.loads(m.get("text") or "{}")
            except ValueError:
                continue
            t = c.get("type")
            if t == "ping":
                await s.tell(type="pong")
            elif t == "stop":
                await s.finish()
                await s.tell(type="end")
                break
    except WebSocketDisconnect:
        s.done = True
    except Exception:
        log.exception("stt stream failed")
        code = 1011
    finally:
        _active[uid] = max(0, _active[uid] - 1)
        await s.close_up()
        try:
            await ws.close(code)
        except Exception:
            pass
        log.info("stt session end user=%s secs=%.1f", uid, time.monotonic() - started)
