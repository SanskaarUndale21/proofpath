"""The live demo (docs/DEMO.md) end to end with every outside service down: no AI key, then an AI key whose server is
unreachable, GitHub unreachable, no avatar or voice keys. Every step must answer, fall back to its rule-based path
and stay under the demo's time budget (about 8 s per step)."""
import time

import httpx
import pytest
from fastapi.testclient import TestClient

from app import claims, config, credential, db, demo, llm, main

client = TestClient(main.app)
BUDGET = 8.0


@pytest.fixture(scope="module", autouse=True)
def demo_state():
    db.init_db()
    credential.issuer()
    out = demo.reset()
    yield out
    demo.clear()   # other test modules share this database and pick learners from resumes


def timed(fn, *a, **kw):
    t = time.time()
    r = fn(*a, **kw)
    took = time.time() - t
    assert took < BUDGET, f"{a[0] if a else fn} took {took:.1f} s"
    return r


def login(handle):
    r = timed(client.post, "/api/auth/login", json={"handle": handle, "pin": "1234"})
    assert r.status_code == 200, r.text
    return {"Authorization": "Bearer " + r.json()["token"]}, r.json()["user"]


def test_reset_is_deterministic_and_idempotent(demo_state):
    assert demo_state["verify_code"] == demo.VERIFY_CODE
    bands = {c["id"]: [p["band"] for p in c["projects"]] for c in demo_state["candidates"]}
    again = demo.build()   # build twice on the same database: same rows, same answers
    assert {c["id"]: [p["band"] for p in c["projects"]] for c in again["candidates"]} == bands
    with db.conn() as c:
        n = c.execute("SELECT COUNT(*) AS n FROM applications WHERE learner_id IN ('D001','D002','D003','D004','D005')").fetchone()[0]
    assert n == 5
    good = [c for c in again["candidates"] if c["kind"] == "good"]
    bad = [c for c in again["candidates"] if c["kind"] != "good"]
    assert all(sum(p["band"] == "verified" for p in c["projects"]) >= 2 for c in good)
    assert all(sum(p["band"] == "verified" for p in c["projects"]) <= 1 for c in bad)


def test_learner_flow_offline(monkeypatch):
    monkeypatch.setattr(config, "LLM_PROVIDER", "offline")
    h, user = login("asha")
    lid = user["learner_id"]
    apps = timed(client.get, "/api/me/applications", headers=h).json()
    inv = next(a for a in apps if a.get("stage") == "interview")
    # interview for the invite: rule-based questions and scoring
    r = timed(client.post, "/api/interview/start", headers=h, json={"learner_id": lid, "app_id": inv["id"], "lang": "kn"})
    assert r.status_code == 200, r.text
    iv = r.json()
    assert iv["question"]["text"]
    for ans in ["ನಾನು ಕಾಲೇಜು ಕ್ಲಬ್‌ಗಾಗಿ ನೋಂದಣಿ ಫಾರ್ಮ್ ಮಾಡಿದೆ. ಡೇಟಾ ಉಳಿಸುವ ಭಾಗ ನನ್ನದು.",
                "I used Python and SQL. First I check the data, because wrong rows break the report, then I fix it and test again."]:
        r = timed(client.post, f"/api/interview/{iv['interview_id']}/answer", headers=h, json={"text": ans, "ms": 30000})
        assert r.status_code == 200, r.text
    r = timed(client.post, f"/api/interview/{iv['interview_id']}/finish", headers=h)
    assert r.status_code == 200, r.text
    assert r.json()["turns"]
    # adaptive challenge
    r = timed(client.post, "/api/assess/start", headers=h, json={"learner_id": lid, "role_id": "J01", "lang": "kn"})
    assert r.status_code == 200, r.text
    sid, item = r.json()["session_id"], r.json()["item"]
    for _ in range(3):
        if not item:
            break
        r = timed(client.post, f"/api/assess/{sid}/answer", headers=h, json={"item_id": item["item_id"], "answer": "0", "ms": 20000})
        item = r.json()["item"]
    assert timed(client.post, f"/api/assess/{sid}/finish", headers=h).status_code == 200
    # voice and avatar off: clear fallbacks, no waiting
    monkeypatch.setattr(config, "NEURAL_TTS", False)
    monkeypatch.setattr(config, "SIMLI_API_KEY", "")
    assert timed(client.post, "/api/tts", headers=h, json={"text": "Namaskara", "lang": "kn"}).status_code == 204
    assert timed(client.post, "/api/avatar/session", headers=h, json={"persona": "meera"}).status_code == 503
    assert timed(client.post, "/api/stt", headers=h, json={"audio_b64": "A" * 40, "lang": "kn"}).status_code == 503


def test_resume_upload_with_github_down(monkeypatch):
    monkeypatch.setattr(config, "LLM_PROVIDER", "offline")
    monkeypatch.setattr(claims, "_gh_down_until", time.time() + 600)
    h, user = login("imran")
    text = demo.resumes()["02_GOOD_Meera_Kulkarni_FullStack"]["text"].replace("SanskaarUndale21/", "imran-demo/")
    r = timed(client.post, f"/api/learners/{user['learner_id']}/resume", headers=h, json={"text": text})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["claims"], "regex parse still finds the claimed skills"
    assert body["errors"] and "later" in body["errors"][0]


def test_verify_code_works():
    r = timed(client.get, f"/api/verify/code/{demo.VERIFY_CODE}")
    assert r.status_code == 200, r.text
    v = timed(client.post, "/api/verify", json={"credential": r.json()}).json()
    assert v["valid"] is True


def test_recruiter_sees_proof_ranking(monkeypatch):
    monkeypatch.setattr(config, "LLM_PROVIDER", "offline")
    h, _ = login("rao")
    job = demo.demo_job_id()
    r = timed(client.get, f"/api/jobs/{job}/applicants?sort=proof", headers=h)
    assert r.status_code == 200, r.text
    with db.conn() as c:
        rep = {r["learner_id"]: db.loads(r["report_json"]) for r in c.execute("SELECT learner_id, report_json FROM applications WHERE job_id=?", (job,))}
    assert rep["D002"]["proof_score"] > rep["D004"]["proof_score"] > rep["D005"]["proof_score"]
    assert rep["D004"]["keyword"]["score"] >= rep["D002"]["keyword"]["score"]   # the stuffed resume wins on keywords only


def test_ai_unreachable_falls_back_fast(monkeypatch):
    """An AI key is set but the server never answers: the first call waits at most the timeout, then the breaker skips
    the model so the rest of the interview runs on rules at once."""
    monkeypatch.setattr(config, "LLM_PROVIDER", "gemini")
    monkeypatch.setattr(config, "GEMINI_API_KEY", "test-key")
    monkeypatch.setattr(llm, "_down_until", 0.0)
    calls = []

    def down(*a, **kw):
        calls.append(1)
        raise httpx.ConnectError("unreachable")
    monkeypatch.setattr(llm.httpx, "post", down)
    assert llm.complete_json("s", "u") is None
    assert not llm.available()          # breaker open after a connection error
    n = len(calls)
    assert llm.complete_json("s", "u") is None and len(calls) == n   # skipped, no second wait
    h, user = login("asha")
    r = timed(client.post, "/api/interview/start", headers=h, json={"learner_id": user["learner_id"], "role_id": "J01", "lang": "en"})
    assert r.status_code == 200, r.text
    r = timed(client.post, f"/api/interview/{r.json()['interview_id']}/answer", headers=h,
              json={"text": "I would add an index on the phone column because we search by phone, but writes get slower.", "ms": 20000})
    assert r.status_code == 200, r.text


def test_demo_reset_endpoint_guarded(monkeypatch):
    monkeypatch.setattr(config, "DEMO_RESET_TOKEN", "")
    assert client.post("/api/demo/reset").status_code == 404
    monkeypatch.setattr(config, "DEMO_RESET_TOKEN", "s3cret-token")
    assert client.post("/api/demo/reset", headers={"X-Demo-Token": "wrong"}).status_code == 403
    monkeypatch.setattr(config, "DEMO_LOGIN", False)
    assert client.post("/api/demo/reset", headers={"X-Demo-Token": "s3cret-token"}).status_code == 404
    assert client.get("/api/demo/info").status_code == 404
    monkeypatch.setattr(config, "DEMO_LOGIN", True)
    assert client.get("/api/demo/info").json()["verify_code"] == demo.VERIFY_CODE
    r = client.post("/api/demo/reset", headers={"X-Demo-Token": "s3cret-token"})
    assert r.status_code == 200, r.text
    assert r.json()["ok"] and len(r.json()["candidates"]) == 5
