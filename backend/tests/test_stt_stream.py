"""Realtime STT proxy (/api/stt/stream) against a fake Sarvam realtime server on localhost: no network, no key."""
import asyncio
import base64
import json
import threading
import time

import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from app import config, db, main, seed, stt_stream

client = TestClient(main.app)
FAKE = {"seen": [], "headers": [], "urls": [], "close_after": None}


def _fake_server():
    """Speaks Sarvam's realtime protocol: session.begin, a partial per audio frame, a final on 'end', then session.end."""
    from websockets.asyncio.server import serve

    async def handler(ws):
        FAKE["headers"].append(ws.request.headers.get("api-subscription-key"))
        FAKE["urls"].append(ws.request.path)
        await ws.send(json.dumps({"event": "session.begin", "request_id": "r1"}))
        words, n = [], 0
        async for raw in ws:
            m = json.loads(raw)
            FAKE["seen"].append(m.get("event"))
            if m["event"] == "audio_input":
                pcm = base64.b64decode(m["audio"]); n += 1
                words.append(f"w{len(pcm)}")
                if n == 1:
                    await ws.send(json.dumps({"event": "vad.speech_start"}))
                await ws.send(json.dumps({"event": "transcript.partial", "utterance_idx": 0, "text": " ".join(words)}))
                if FAKE["close_after"] and n >= FAKE["close_after"]:
                    FAKE["close_after"] = None
                    await ws.send(json.dumps({"event": "error", "code": "inactivity_timeout", "is_fatal": True, "message": "idle"}))
                    await ws.close(1008); return
            elif m["event"] == "end":
                await ws.send(json.dumps({"event": "transcript.final", "utterance_idx": 0, "text": " ".join(words) + "."}))
                await ws.send(json.dumps({"event": "session.end", "audio_duration_s": 1.0}))

    async def run(ready):
        async with serve(handler, "127.0.0.1", 0) as srv:
            FAKE["port"] = srv.sockets[0].getsockname()[1]
            ready.set()
            await asyncio.Future()

    ready = threading.Event()
    threading.Thread(target=lambda: asyncio.run(run(ready)), daemon=True).start()
    ready.wait(5)


def setup_module():
    db.init_db()
    seed.run()
    _fake_server()


@pytest.fixture(autouse=True)
def _on(monkeypatch):
    monkeypatch.setattr(config, "SARVAM_API_KEY", "test-key")
    monkeypatch.setattr(config, "STT_STREAM", True)
    monkeypatch.setattr(config, "SARVAM_STT_WS_URL", f"ws://127.0.0.1:{FAKE['port']}/speech-to-text-realtime/ws")
    stt_stream.reset_limits()
    FAKE.update(seen=[], headers=[], urls=[], close_after=None)


def _token(h="asha"):
    return client.post("/api/auth/login", json={"handle": h, "pin": "1234"}).json()["token"]


def _until(ws, kind):
    out = []
    while True:
        m = ws.receive_json(); out.append(m)
        if m["type"] == kind:
            return out


def test_health_reports_capability(monkeypatch):
    assert client.get("/api/health").json()["stt_stream"] is True
    monkeypatch.setattr(config, "SARVAM_API_KEY", "")
    h = client.get("/api/health").json()
    assert h["stt_stream"] is False and h["stt_stream_path"] is None


def test_partials_and_final_relay():
    with client.websocket_connect("/api/stt/stream") as ws:
        ws.send_text(json.dumps({"type": "start", "token": _token(), "lang": "hi"}))
        assert ws.receive_json()["type"] == "ready"
        ws.send_bytes(b"\x00\x01" * 1600)          # 100 ms of 16 kHz s16le
        ws.send_bytes(b"\x00\x01" * 1600)
        got = _until(ws, "partial")
        assert any(m == {"type": "vad", "speech": True} for m in got)
        assert got[-1] == {"type": "partial", "text": "w3200"}
        assert _until(ws, "partial")[-1]["text"] == "w3200 w3200"
        ws.send_text(json.dumps({"type": "stop"}))
        msgs = _until(ws, "end")
        assert {"type": "final", "text": "w3200 w3200."} in msgs
    # key went upstream as a header only; language mapped to BCP-47; audio sent as base64 JSON
    assert FAKE["headers"] == ["test-key"]
    assert "language_code=hi-IN" in FAKE["urls"][0] and "sample_rate=16000" in FAKE["urls"][0] and "model=saaras" in FAKE["urls"][0]
    assert FAKE["seen"][:2] == ["audio_input", "audio_input"] and FAKE["seen"][-1] == "end"


def test_key_never_reaches_browser():
    with client.websocket_connect("/api/stt/stream") as ws:
        ws.send_text(json.dumps({"type": "start", "token": _token()}))
        ready = ws.receive_json()
        assert "test-key" not in json.dumps(ready)
    assert "test-key" not in client.get("/api/health").text


def test_large_frame_split_and_odd_bytes_dropped():
    with client.websocket_connect("/api/stt/stream") as ws:
        ws.send_text(json.dumps({"type": "start", "token": _token()}))
        ws.receive_json()
        ws.send_bytes(b"\x01")                      # odd length: not PCM s16le, ignored
        ws.send_bytes(b"\x00" * 40000)              # 1.25 s in one frame: split into <=16000 byte chunks
        texts = [m["text"] for m in _until(ws, "partial") + _until(ws, "partial") + _until(ws, "partial") if m["type"] == "partial"]
        assert texts[-1] == "w16000 w16000 w8000"


def test_auth_required():
    with client.websocket_connect("/api/stt/stream") as ws:
        ws.send_text(json.dumps({"type": "start", "token": "nope"}))
        m = ws.receive_json()
        assert m["code"] == "login_required" and m["fatal"]
        with pytest.raises(WebSocketDisconnect) as e:
            ws.receive_json()
        assert e.value.code == 4401


def test_token_in_query_works():
    with client.websocket_connect(f"/api/stt/stream?token={_token()}&lang=kn") as ws:
        assert ws.receive_json() == {"type": "ready", "lang": "kn-IN"}


def test_unavailable_without_key(monkeypatch):
    monkeypatch.setattr(config, "SARVAM_API_KEY", "")
    with client.websocket_connect("/api/stt/stream") as ws:
        assert ws.receive_json()["code"] == "unavailable"


def test_rate_limit_per_user(monkeypatch):
    monkeypatch.setattr(config, "STT_SESSIONS_PER_MIN", 2)
    tok = _token()
    for _ in range(2):
        with client.websocket_connect("/api/stt/stream") as ws:
            ws.send_text(json.dumps({"type": "start", "token": tok}))
            assert ws.receive_json()["type"] == "ready"
    with client.websocket_connect("/api/stt/stream") as ws:
        ws.send_text(json.dumps({"type": "start", "token": tok}))
        assert ws.receive_json()["code"] == "rate_limited"


def test_daily_audio_cap(monkeypatch):
    monkeypatch.setattr(config, "STT_DAILY_SECONDS", 1)
    tok = _token()
    with client.websocket_connect("/api/stt/stream") as ws:
        ws.send_text(json.dumps({"type": "start", "token": tok}))
        ws.receive_json()
        ws.send_bytes(b"\x00" * 32000 * 2)           # 2 s of audio
        _until(ws, "partial")
    time.sleep(0.2)
    with client.websocket_connect("/api/stt/stream") as ws:
        ws.send_text(json.dumps({"type": "start", "token": tok}))
        assert ws.receive_json()["code"] == "daily_limit"


def test_upstream_idle_close_reconnects_on_next_audio():
    FAKE["close_after"] = 1
    with client.websocket_connect("/api/stt/stream") as ws:
        ws.send_text(json.dumps({"type": "start", "token": _token()}))
        ws.receive_json()
        ws.send_bytes(b"\x00" * 3200)
        _until(ws, "partial")
        time.sleep(0.3)                              # upstream said inactivity_timeout and closed
        ws.send_bytes(b"\x00" * 6400)
        assert _until(ws, "partial")[-1]["text"] == "w6400"   # a fresh upstream session
    assert len(FAKE["headers"]) == 2


def test_idle_client_closed(monkeypatch):
    monkeypatch.setattr(config, "STT_IDLE_S", 1)
    with client.websocket_connect("/api/stt/stream") as ws:
        ws.send_text(json.dumps({"type": "start", "token": _token()}))
        ws.receive_json()
        assert ws.receive_json()["code"] == "idle"


def test_ping_pong_and_max_session(monkeypatch):
    monkeypatch.setattr(config, "STT_MAX_SESSION_S", 1)
    with client.websocket_connect("/api/stt/stream") as ws:
        ws.send_text(json.dumps({"type": "start", "token": _token()}))
        ws.receive_json()
        ws.send_text(json.dumps({"type": "ping"}))
        assert ws.receive_json() == {"type": "pong"}
        assert _until(ws, "error")[-1]["code"] == "max_session"


def test_upstream_down(monkeypatch):
    monkeypatch.setattr(config, "SARVAM_STT_WS_URL", "ws://127.0.0.1:9/nothing")
    with client.websocket_connect("/api/stt/stream") as ws:
        ws.send_text(json.dumps({"type": "start", "token": _token()}))
        m = ws.receive_json()
        assert m["code"] == "upstream_unavailable" and m["fatal"]
