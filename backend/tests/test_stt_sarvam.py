"""Near realtime STT over HTTP (/api/stt/sarvam). The Sarvam REST call is mocked: no network, no real key."""
import base64
import math
import struct

import httpx
import pytest
from fastapi.testclient import TestClient

from app import config, db, main, security, seed, stt_sarvam

client = TestClient(main.app)
CALLS = []


def setup_module():
    db.init_db()
    seed.run()


class _Resp:
    def __init__(self, status, body):
        self.status_code, self._b, self.text = status, body, str(body)

    def json(self):
        return self._b


@pytest.fixture(autouse=True)
def _on(monkeypatch):
    monkeypatch.setattr(config, "SARVAM_API_KEY", "test-key")
    stt_sarvam.reset_limits()
    CALLS.clear()
    reply = {"r": _Resp(200, {"request_id": "x", "transcript": "hello this is a test", "language_code": "en-IN"})}

    def fake_post(url, headers=None, files=None, data=None, timeout=None):
        if isinstance(reply["r"], Exception):
            raise reply["r"]
        wav = files["file"][1].read()
        CALLS.append({"url": url, "headers": headers, "data": data, "wav": wav})
        return reply["r"]
    monkeypatch.setattr(stt_sarvam, "_http", lambda: type("C", (), {"post": staticmethod(fake_post)})())
    return reply


def _tok(h="asha"):
    return {"Authorization": "Bearer " + client.post("/api/auth/login", json={"handle": h, "pin": "1234"}).json()["token"]}


def _tone(secs=1.0, amp=6000):
    n = int(16000 * secs)
    return b"".join(struct.pack("<h", int(amp * math.sin(2 * math.pi * 220 * i / 16000))) for i in range(n))


def _b64(b):
    return base64.b64encode(b).decode()


def test_transcribes_pcm_with_key_server_side():
    r = client.post("/api/stt/sarvam", json={"audio_b64": _b64(_tone()), "lang": "en"}, headers=_tok())
    assert r.status_code == 200 and r.json()["text"] == "hello this is a test"
    c = CALLS[0]
    assert c["url"] == "https://api.sarvam.ai/speech-to-text" and c["headers"] == {"api-subscription-key": "test-key"}
    assert c["data"]["language_code"] == "en-IN" and c["data"]["model"].startswith("saaras") and c["data"]["mode"] == "verbatim"
    assert c["wav"][:4] == b"RIFF" and len(c["wav"]) == 44 + 32000     # wrapped as a 16 kHz WAV
    assert "test-key" not in r.text


def test_language_follows_request_and_never_translates():
    for lang, code in (("hi", "hi-IN"), ("kn", "kn-IN"), ("xx", "en-IN")):
        CALLS.clear()
        assert client.post("/api/stt/sarvam", json={"audio_b64": _b64(_tone()), "lang": lang}, headers=_tok()).status_code == 200
        assert CALLS[0]["data"]["language_code"] == code and CALLS[0]["data"]["mode"] != "translate"


def test_wav_input_accepted_and_wrong_rate_rejected():
    wav = stt_sarvam._wav(_tone(0.5))
    assert client.post("/api/stt/sarvam", json={"audio_b64": _b64(wav)}, headers=_tok()).status_code == 200
    bad = wav[:24] + struct.pack("<I", 44100) + wav[28:]
    assert client.post("/api/stt/sarvam", json={"audio_b64": _b64(bad)}, headers=_tok()).status_code == 400


def test_silence_and_tiny_clips_never_reach_sarvam():
    r = client.post("/api/stt/sarvam", json={"audio_b64": _b64(b"\x00\x00" * 16000)}, headers=_tok())
    assert r.json() == {"text": "", "ms": 0, "skipped": "silence"}
    r = client.post("/api/stt/sarvam", json={"audio_b64": _b64(_tone(0.1))}, headers=_tok())
    assert r.json()["skipped"] == "short"
    assert CALLS == []


def test_login_required_and_off_without_key(monkeypatch):
    assert client.post("/api/stt/sarvam", json={"audio_b64": _b64(_tone())}).status_code == 401
    assert client.get("/api/health").json()["stt_sarvam"] is True
    monkeypatch.setattr(config, "SARVAM_API_KEY", "")
    assert client.post("/api/stt/sarvam", json={"audio_b64": _b64(_tone())}, headers=_tok()).status_code == 503
    assert client.get("/api/health").json()["stt_sarvam"] is False


def test_upstream_errors_map_to_client_statuses(_on):
    _on["r"] = _Resp(429, {"error": {"code": "rate_limited"}})
    assert client.post("/api/stt/sarvam", json={"audio_b64": _b64(_tone())}, headers=_tok()).status_code == 429
    _on["r"] = _Resp(403, {"error": {"code": "invalid_api_key"}})
    assert client.post("/api/stt/sarvam", json={"audio_b64": _b64(_tone())}, headers=_tok()).status_code == 503
    _on["r"] = httpx.ConnectError("down")
    assert client.post("/api/stt/sarvam", json={"audio_b64": _b64(_tone())}, headers=_tok()).status_code == 502


def test_long_clip_and_daily_budget(monkeypatch):
    assert client.post("/api/stt/sarvam", json={"audio_b64": _b64(b"\x01\x10" * 16000 * 31)}, headers=_tok()).status_code == 413
    monkeypatch.setattr(config, "STT_DAILY_SECONDS", 2)
    h = _tok()
    assert client.post("/api/stt/sarvam", json={"audio_b64": _b64(_tone(1.5))}, headers=h).status_code == 200
    assert client.post("/api/stt/sarvam", json={"audio_b64": _b64(_tone(1.5))}, headers=h).status_code == 200
    assert client.post("/api/stt/sarvam", json={"audio_b64": _b64(_tone(1.5))}, headers=h).status_code == 429
    assert client.post("/api/stt/sarvam", json={"audio_b64": _b64(_tone(1.5))}, headers=_tok("imran")).status_code == 200


def test_per_user_rate_limit(monkeypatch):
    monkeypatch.setattr(config, "RATE_LIMIT", True)
    security.reset()
    h, silent = _tok(), {"audio_b64": _b64(b"\x00\x00" * 8000)}
    codes = [client.post("/api/stt/sarvam", json=silent, headers=h).status_code for _ in range(95)]
    assert codes[0] == 200 and codes[-1] == 429
    assert client.post("/api/stt/sarvam", json=silent, headers=_tok("imran")).status_code == 200
    security.reset()


def test_warm_opens_connection_without_transcribing(monkeypatch):
    heads = []
    monkeypatch.setattr(stt_sarvam, "_http", lambda: type("C", (), {"head": staticmethod(lambda url, timeout=None: heads.append(url))})())
    r = client.post("/api/stt/sarvam", json={"audio_b64": "AAAAAAAAAAA=", "warm": True}, headers=_tok())
    assert r.json()["skipped"] == "warm" and heads == ["https://api.sarvam.ai/speech-to-text"] and CALLS == []
