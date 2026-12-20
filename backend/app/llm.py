"""Thin LLM client: Gemini or OpenAI over REST, JSON output. Owner: P2.

Never send learner identity (name, gender, college, marks). Only task + answer text.
Returns parsed dict, or None on any failure (caller falls back to offline scorer).
"""
import json

import httpx

from . import config

TIMEOUT = 8   # no demo step waits longer than this on the model; callers fall back to their rule-based path

# circuit breaker: after a timeout or a connection or server error the model is skipped for a short while, so a
# page that makes several model calls falls back at once instead of waiting TIMEOUT on each one
COOLDOWN = 45
_down_until = 0.0


def _is_down() -> bool:
    import time
    return time.time() < _down_until


def _trip(e: Exception):
    """Open the breaker on network trouble, quota or a server error. Bad JSON from a healthy model does not trip it."""
    global _down_until
    import time
    code = getattr(getattr(e, "response", None), "status_code", None)
    if isinstance(e, (httpx.TimeoutException, httpx.TransportError)) or code == 429 or (code or 0) >= 500:
        _down_until = time.time() + COOLDOWN


def available() -> bool:
    """A model is configured and not cooling down after a failure."""
    return config.llm_ready() and not _is_down()


def complete_json(system: str, user: str) -> dict | None:
    if not available():
        return None
    try:
        if config.LLM_PROVIDER == "openai":
            return _openai(system, user)
        return _gemini(system, user)
    except Exception as e:
        _trip(e)
        return None


def _gemini(system, user):
    url = (f"https://generativelanguage.googleapis.com/v1beta/models/"
           f"{config.GEMINI_MODEL}:generateContent")
    body = {
        "systemInstruction": {"parts": [{"text": system}]},
        "contents": [{"role": "user", "parts": [{"text": user}]}],
        "generationConfig": {"temperature": 0, "responseMimeType": "application/json"},
    }
    r = httpx.post(url, params={"key": config.GEMINI_API_KEY}, json=body, timeout=TIMEOUT)
    r.raise_for_status()
    text = r.json()["candidates"][0]["content"]["parts"][0]["text"]
    return json.loads(text)


def _openai(system, user):
    r = httpx.post(
        "https://api.openai.com/v1/chat/completions",
        headers={"Authorization": f"Bearer {config.OPENAI_API_KEY}"},
        json={"model": config.OPENAI_MODEL, "temperature": 0,
              "response_format": {"type": "json_object"},
              "messages": [{"role": "system", "content": system},
                           {"role": "user", "content": user}]},
        timeout=TIMEOUT,
    )
    r.raise_for_status()
    return json.loads(r.json()["choices"][0]["message"]["content"])


# ---------------- text to speech (avatar voice) ----------------
import base64
import struct

# Voice per interviewer persona: (OpenAI voice, Gemini voice)
VOICE = {"meera": ("nova", "Kore"), "kavya": ("shimmer", "Aoede"), "arjun": ("onyx", "Charon")}


_tts_off_until = 0.0
_neural_off_until = 0.0


NEURAL = {  # (female, male) natural voices per language
    "en": ("en-IN-NeerjaNeural", "en-IN-PrabhatNeural"),
    "hi": ("hi-IN-SwaraNeural", "hi-IN-MadhurNeural"),
    "kn": ("kn-IN-SapnaNeural", "kn-IN-GaganNeural"),
}


# English: one US voice per interviewer, matching the face. Hindi and Kannada: the Indian voice of the same gender.
PERSONA_EN = {"meera": "en-US-AvaNeural", "kavya": "en-US-EmmaNeural", "arjun": "en-US-AndrewNeural"}


def persona_voice(lang: str, persona: str) -> str:
    if lang == "en" and persona in PERSONA_EN:
        return PERSONA_EN[persona]
    return NEURAL.get(lang, NEURAL["en"])[1 if persona == "arjun" else 0]


def _neural(text: str, lang: str, persona: str) -> tuple[bytes, str] | None:
    """Microsoft neural voices through edge-tts: no key, real Hindi and Kannada voices, about 1 to 2 s.
    Returns mp3 or None (then Gemini or OpenAI voice, then the device voice)."""
    global _neural_off_until
    import time
    if not config.NEURAL_TTS or time.time() < _neural_off_until:
        return None
    try:
        import asyncio
        import edge_tts
        voice = persona_voice(lang, persona)

        async def go():
            buf = b""
            com = edge_tts.Communicate(text[:1500], voice, rate="-4%")
            async for ch in com.stream():
                if ch["type"] == "audio":
                    buf += ch["data"]
            return buf
        audio = asyncio.run(asyncio.wait_for(go(), 6))
        return (audio, "audio/mpeg") if len(audio) > 500 else None
    except Exception:
        _neural_off_until = time.time() + 60   # voice service down: the device voice speaks at once for a minute
        return None


def tts(text: str, lang: str, persona: str = "meera") -> tuple[bytes, str] | None:
    """Returns (audio bytes, mime) or None (frontend then uses the device's own voice).
    After a quota or server error the cloud voice is skipped for a while so the room never waits on it."""
    global _tts_off_until
    import time
    out = _neural(text, lang, persona)          # free natural Indian voices, fast; first choice
    if out:
        return out
    if time.time() < _tts_off_until or config.LLM_PROVIDER == "offline" or _is_down():
        return None
    try:
        if config.OPENAI_API_KEY and config.LLM_PROVIDER == "openai":
            r = httpx.post("https://api.openai.com/v1/audio/speech",
                           headers={"Authorization": f"Bearer {config.OPENAI_API_KEY}"},
                           json={"model": config.OPENAI_TTS_MODEL, "voice": VOICE.get(persona, VOICE["meera"])[0], "input": text[:1500],
                                 "instructions": "Warm, calm, encouraging Indian interviewer. Speak clearly and a little slowly."},
                           timeout=TIMEOUT)
            r.raise_for_status()
            return r.content, "audio/mpeg"
        if config.GEMINI_API_KEY:
            url = f"https://generativelanguage.googleapis.com/v1beta/models/{config.GEMINI_TTS_MODEL}:generateContent"
            body = {"contents": [{"parts": [{"text": "Say warmly and clearly, like a friendly interviewer: " + text[:1500]}]}],
                    "generationConfig": {"responseModalities": ["AUDIO"], "speechConfig": {
                        "voiceConfig": {"prebuiltVoiceConfig": {"voiceName": VOICE.get(persona, VOICE["meera"])[1] if persona != "meera" else config.GEMINI_VOICE}}}}}
            r = httpx.post(url, params={"key": config.GEMINI_API_KEY}, json=body, timeout=8)
            if r.status_code == 429 or r.status_code >= 500:
                _tts_off_until = time.time() + 60
            r.raise_for_status()
            pcm = base64.b64decode(r.json()["candidates"][0]["content"]["parts"][0]["inlineData"]["data"])
            return _wav(pcm), "audio/wav"
    except Exception:
        return None
    return None


def stt(audio_b64: str, mime: str, lang: str) -> str | None:
    """Transcribe a short answer clip with Gemini. Returns None when no key or on failure."""
    if not config.GEMINI_API_KEY or config.LLM_PROVIDER == "offline" or _is_down():
        return None
    name = {"en": "English with an Indian accent", "hi": "Hindi, often mixed with English", "kn": "Kannada, often mixed with English"}.get(lang, "English or an Indian language")
    body = {"contents": [{"parts": [
        {"text": f"You are a speech-to-text engine. The clip is a candidate answering a job interview question, most likely in {name}. "
                 "Write down exactly the words spoken, verbatim, in the language actually spoken: English words in English (Latin script), "
                 "Hindi in Devanagari, Kannada in Kannada script. Never translate, never summarise, never answer or add words. "
                 "Technical terms (SQL, Python, API, GitHub) stay as spoken. If the audio is silence, noise or unclear, return an empty string. "
                 "Output only the transcript."},
        {"inlineData": {"mimeType": mime.split(";")[0], "data": audio_b64}}]}],
        "generationConfig": {"temperature": 0}}
    try:
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{config.GEMINI_MODEL}:generateContent"
        r = httpx.post(url, params={"key": config.GEMINI_API_KEY}, json=body, timeout=TIMEOUT)
        r.raise_for_status()
        parts = r.json()["candidates"][0]["content"].get("parts", [])
        return " ".join(p.get("text", "") for p in parts).strip().strip('"')
    except Exception as e:
        _trip(e)
        return None


def _wav(pcm: bytes, rate=24000) -> bytes:
    hdr = b"RIFF" + struct.pack("<I", 36 + len(pcm)) + b"WAVEfmt " + struct.pack("<IHHIIHH", 16, 1, 1, rate, rate * 2, 2, 16)
    return hdr + b"data" + struct.pack("<I", len(pcm)) + pcm


def read_document(b64: str, mime: str, prompt: str) -> dict | None:
    """Gemini reads a PDF or image (certificate, offer letter, marksheet) and returns JSON. None without a key."""
    if not config.GEMINI_API_KEY or config.LLM_PROVIDER in ("openai", "offline") or _is_down():
        return None
    body = {"contents": [{"parts": [{"text": prompt}, {"inlineData": {"mimeType": mime.split(";")[0], "data": b64}}]}],
            "generationConfig": {"temperature": 0, "responseMimeType": "application/json"}}
    try:
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{config.GEMINI_MODEL}:generateContent"
        r = httpx.post(url, params={"key": config.GEMINI_API_KEY}, json=body, timeout=12)
        r.raise_for_status()
        return json.loads(r.json()["candidates"][0]["content"]["parts"][0]["text"])
    except Exception as e:
        _trip(e)
        return None


def complete_json_timed(system: str, user: str, timeout: float = 6.0, temperature: float = 0.4) -> dict | None:
    """Like complete_json but with a hard time cap and some variety, for the live interviewer agent.
    None on no key, timeout or bad JSON (the caller then uses its rule-based fallback)."""
    if not available():
        return None
    try:
        if config.LLM_PROVIDER == "openai":
            r = httpx.post("https://api.openai.com/v1/chat/completions",
                           headers={"Authorization": f"Bearer {config.OPENAI_API_KEY}"},
                           json={"model": config.OPENAI_MODEL, "temperature": temperature,
                                 "response_format": {"type": "json_object"},
                                 "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}]},
                           timeout=timeout)
            r.raise_for_status()
            return json.loads(r.json()["choices"][0]["message"]["content"])
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{config.GEMINI_MODEL}:generateContent"
        body = {"systemInstruction": {"parts": [{"text": system}]},
                "contents": [{"role": "user", "parts": [{"text": user}]}],
                "generationConfig": {"temperature": temperature, "responseMimeType": "application/json"}}
        r = httpx.post(url, params={"key": config.GEMINI_API_KEY}, json=body, timeout=timeout)
        r.raise_for_status()
        out = json.loads(r.json()["candidates"][0]["content"]["parts"][0]["text"])
        return out if isinstance(out, dict) else None
    except Exception as e:
        _trip(e)
        return None
