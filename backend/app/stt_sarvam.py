"""Near realtime speech to text over plain HTTP: POST /api/stt/sarvam (Sarvam REST, saaras:v4).

Works on serverless hosts without WebSockets (Vercel). The browser records 16 kHz mono PCM, skips silence, and posts
short windows of the current phrase (a partial at ~1 s, then every ~1.3 s while speaking, then the whole phrase once more as
final on a pause). Each call is one Sarvam REST request, ~0.2 to 0.6 s.

Body: {"audio_b64": 16 kHz mono s16le PCM (raw) or a WAV file, "lang": "en"|"hi"|"kn"|..., "final": bool, "warm": bool}
Reply: {"text": "...", "ms": upstream milliseconds}  (text "" for silence)
The key (SARVAM_API_KEY) stays on the server. Limits: the "stt_sarvam" rate rule in security.py (per token) and a
per user daily audio budget here (STT_DAILY_SECONDS, shared idea with the streaming proxy, per process).
"""
import base64
import binascii
import io
import logging
import struct
import time
from array import array
from collections import defaultdict

import httpx
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from . import auth, config

log = logging.getLogger("proofpath.stt")
router = APIRouter()

URL = "https://api.sarvam.ai/speech-to-text"
LANGS = {"en": "en-IN", "hi": "hi-IN", "kn": "kn-IN", "ta": "ta-IN", "te": "te-IN", "mr": "mr-IN", "bn": "bn-IN",
         "gu": "gu-IN", "ml": "ml-IN", "pa": "pa-IN", "or": "od-IN"}
# verbatim keeps the words as said; codemix keeps English words in Latin script inside Hindi / Kannada speech.
# Neither ever translates.
MODES = {"en": "verbatim"}
RATE = 16000
MAX_SECONDS = 30        # Sarvam REST is meant for clips under 30 s
MIN_RMS = 120           # int16 RMS below this is silence (~ -48 dBFS): not sent upstream, costs nothing

_usage: dict[tuple, float] = defaultdict(float)   # (user, utc day) -> audio seconds sent upstream
_client = None


def _http() -> httpx.Client:
    """One kept alive client: a warm instance skips the TLS handshake on every window (saves ~0.2 to 1 s)."""
    global _client
    if _client is None:
        _client = httpx.Client(timeout=10, limits=httpx.Limits(max_keepalive_connections=4, keepalive_expiry=60))
    return _client


def available() -> bool:
    return bool(config.SARVAM_API_KEY)


def reset_limits():
    _usage.clear()


class Clip(BaseModel):
    audio_b64: str = Field(min_length=8, max_length=1_400_000)   # 30 s of 16 kHz PCM is 960 KB, 1.28 MB as base64
    lang: str = "en"
    final: bool = False
    warm: bool = False      # sent once when the mic opens: opens the kept alive connection, no audio is transcribed


def _pcm(raw: bytes) -> bytes:
    """Raw s16le PCM from a 16 kHz mono WAV or raw PCM. Anything else is rejected (400)."""
    if raw[:4] == b"RIFF" and raw[8:12] == b"WAVE":
        i, fmt = 12, None
        while i + 8 <= len(raw):
            cid, size = raw[i:i + 4], struct.unpack("<I", raw[i + 4:i + 8])[0]
            if cid == b"fmt ":
                fmt = struct.unpack("<HHIIHH", raw[i + 8:i + 24])
            elif cid == b"data":
                if not fmt or fmt[0] != 1 or fmt[1] != 1 or fmt[2] != RATE or fmt[5] != 16:
                    raise HTTPException(400, "audio must be 16 kHz mono 16 bit PCM")
                return raw[i + 8:i + 8 + size]
            i += 8 + size + (size & 1)
        raise HTTPException(400, "bad WAV")
    return raw


def _rms(pcm: bytes) -> float:
    a = array("h"); a.frombytes(pcm[: len(pcm) & ~1])
    if not a:
        return 0.0
    step = max(1, len(a) // 4000)              # a sample of ~4000 points is plenty
    s = a[::step]
    return (sum(v * v for v in s) / len(s)) ** 0.5


def _wav(pcm: bytes) -> bytes:
    return (b"RIFF" + struct.pack("<I", 36 + len(pcm)) + b"WAVEfmt " + struct.pack("<IHHIIHH", 16, 1, 1, RATE, RATE * 2, 2, 16)
            + b"data" + struct.pack("<I", len(pcm)) + pcm)


def transcribe(pcm: bytes, lang: str) -> tuple[str, int]:
    """One Sarvam REST call. Returns (text, ms). Raises HTTPException with a status the client can act on."""
    code = LANGS.get(lang, "en-IN")
    data = {"model": config.SARVAM_STT_MODEL, "language_code": code, "mode": MODES.get(lang, "codemix")}
    t = time.monotonic()
    try:
        r = _http().post(URL, headers={"api-subscription-key": config.SARVAM_API_KEY},
                       files={"file": ("a.wav", io.BytesIO(_wav(pcm)), "audio/wav")}, data=data)
    except httpx.HTTPError as e:
        log.warning("sarvam stt unreachable (%s)", type(e).__name__)
        raise HTTPException(502, "speech service unreachable")
    ms = int((time.monotonic() - t) * 1000)
    if r.status_code == 429:
        raise HTTPException(429, "speech service busy, slow down")
    if r.status_code >= 400:
        log.warning("sarvam stt said %s: %s", r.status_code, r.text[:160])
        raise HTTPException(503 if r.status_code in (401, 402, 403) else 502, "speech service unavailable")
    try:
        text = str(r.json().get("transcript") or "").strip()
    except ValueError:
        raise HTTPException(502, "speech service sent a bad reply")
    return text, ms


@router.post("/api/stt/sarvam")
def stt_sarvam(b: Clip, u=Depends(auth.current_user)):
    if not available():
        raise HTTPException(503, "speech service unavailable")
    if b.warm:
        try:
            _http().head(URL, timeout=3)
        except httpx.HTTPError:
            pass
        return {"text": "", "ms": 0, "skipped": "warm"}
    try:
        raw = base64.b64decode(b.audio_b64, validate=False)
    except (binascii.Error, ValueError):
        raise HTTPException(400, "audio_b64 is not base64")
    pcm = _pcm(raw)
    secs = len(pcm) / (RATE * 2)
    if secs < 0.2:
        return {"text": "", "ms": 0, "skipped": "short"}
    if secs > MAX_SECONDS:
        raise HTTPException(413, f"clip longer than {MAX_SECONDS} s")
    if _rms(pcm) < MIN_RMS:
        return {"text": "", "ms": 0, "skipped": "silence"}
    day = (u["id"], time.strftime("%Y-%m-%d", time.gmtime()))
    if _usage[day] >= config.STT_DAILY_SECONDS:
        raise HTTPException(429, "daily voice limit reached, please type")
    _usage[day] += secs
    text, ms = transcribe(pcm, b.lang if b.lang in LANGS else "en")
    return {"text": text, "ms": ms}
