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
