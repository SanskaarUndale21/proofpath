"""Observability: health checks with a request id, and the friendly rate limit error."""
from fastapi.testclient import TestClient

from app import db, main, seed
from app.ops import observe

client = TestClient(main.app)


def setup_module():
    db.init_db()
    seed.run()


def test_health_checks_and_request_id():
    r = client.get("/api/health", headers={"X-Request-ID": "abc123def"})
    assert r.status_code == 200 and r.headers["X-Request-ID"] == "abc123def"
    c = r.json()["checks"]
    for k in ("db", "llm", "tts", "stt", "sentry"):
        assert k in c
    assert c["db"]["ok"] is True and "payments" not in c
    assert client.get("/api/health").headers["X-Request-ID"]


def test_removed_ops_routes_are_gone():
    for path in ("/api/billing/plans", "/api/admin/overview", "/api/impact", "/api/orgs/verified"):
        assert client.get(path).status_code in (404, 405), path
    assert client.post("/api/events", json={"name": "page_view", "path": "/"}).status_code in (404, 405)
    assert client.post("/api/content/report", json={"item_id": "x", "reason": "wrong"}).status_code in (404, 405)


def test_friendly_rate_limit(monkeypatch):
    monkeypatch.setenv("RATE_LIMIT", "1")
    monkeypatch.setenv("RATE_LIMIT_PER_MIN", "3")
    observe.limiter.hits.clear()
    from app import config
    monkeypatch.setattr(config, "RATE_LIMIT", True, raising=False)
    h = {"Authorization": "Bearer ratelimit-test-token"}
    codes = [client.get("/api/meta", headers=h).status_code for _ in range(4)]
    assert codes[:3] == [200, 200, 200] and codes[3] == 429
    r = client.get("/api/meta", headers=h)
    assert r.json()["code"] == "rate_limited" and "Please wait" in r.json()["detail"] and int(r.headers["Retry-After"]) >= 1
    observe.limiter.hits.clear()
