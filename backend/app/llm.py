"""Thin LLM client: Gemini or OpenAI over REST, JSON output. Owner: P2.

Never send learner identity (name, gender, college, marks). Only task + answer text.
Returns parsed dict, or None on any failure (caller falls back to offline scorer).
"""
import json

import httpx

from . import config

TIMEOUT = 20


def complete_json(system: str, user: str) -> dict | None:
    if not config.llm_ready():
        return None
    try:
        if config.LLM_PROVIDER == "openai":
            return _openai(system, user)
        return _gemini(system, user)
    except Exception:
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


def tts(text: str, lang: str, persona: str = "meera") -> tuple[bytes, str] | None:
    """Returns (audio bytes, mime) or None (frontend then uses the browser's own voice)."""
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
            r = httpx.post(url, params={"key": config.GEMINI_API_KEY}, json=body, timeout=TIMEOUT)
            r.raise_for_status()
            pcm = base64.b64decode(r.json()["candidates"][0]["content"]["parts"][0]["inlineData"]["data"])
            return _wav(pcm), "audio/wav"
    except Exception:
        return None
    return None


def _wav(pcm: bytes, rate=24000) -> bytes:
    hdr = b"RIFF" + struct.pack("<I", 36 + len(pcm)) + b"WAVEfmt " + struct.pack("<IHHIIHH", 16, 1, 1, rate, rate * 2, 2, 16)
    return hdr + b"data" + struct.pack("<I", len(pcm)) + pcm
