"""Accounts: Supabase JWT verification (mocked JWKS), onboarding, org invite codes, demo-only PIN login, interview
ownership, rank hidden from learners, consents, export and delete, rate limits, CORS."""
import base64
import json
import time

import pytest
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.asymmetric import ec, utils
from fastapi.testclient import TestClient

from app import config, db, main, security, seed, supa

client = TestClient(main.app)
URL = "https://proj-test.supabase.co"
KEY = ec.generate_private_key(ec.SECP256R1())
OTHER = ec.generate_private_key(ec.SECP256R1())


def _b64(b):
    return base64.urlsafe_b64encode(b).rstrip(b"=").decode()


def _jwk(key, kid):
    n = key.public_key().public_numbers()
    return {"kty": "EC", "crv": "P-256", "kid": kid, "alg": "ES256",
            "x": _b64(n.x.to_bytes(32, "big")), "y": _b64(n.y.to_bytes(32, "big"))}


def jwt(sub, email="a@example.com", key=KEY, kid="k1", exp=3600, iss=None, aud="authenticated", name="Test Person"):
    head = {"alg": "ES256", "kid": kid, "typ": "JWT"}
    body = {"sub": sub, "email": email, "aud": aud, "role": "authenticated", "iss": iss or f"{URL}/auth/v1",
            "exp": int(time.time()) + exp, "iat": int(time.time()), "user_metadata": {"full_name": name},
            "app_metadata": {"provider": "google"}}
    si = _b64(json.dumps(head).encode()) + "." + _b64(json.dumps(body).encode())
    r, s = utils.decode_dss_signature(key.sign(si.encode(), ec.ECDSA(hashes.SHA256())))
    return si + "." + _b64(r.to_bytes(32, "big") + s.to_bytes(32, "big"))


def H(tok):
    return {"Authorization": "Bearer " + tok}


@pytest.fixture(autouse=True)
def supabase_on(monkeypatch):
    monkeypatch.setattr(config, "SUPABASE_URL", URL)
    monkeypatch.setattr(config, "SUPABASE_ANON_KEY", "anon-test")
    calls = []

    def fake():
        calls.append(1)
        return {"keys": [_jwk(KEY, "k1")]}
    monkeypatch.setattr(supa, "_fetch_jwks", fake)
    monkeypatch.setattr(supa, "_via_user_endpoint", lambda tok: None)   # never call the network
    supa._jwks.update(keys={}, at=0.0, tried=0.0)
    yield calls


def setup_module():
    db.init_db()
    seed.run()


def _onboard(sub, **kw):
    tok = jwt(sub, email=f"{sub}@example.com")
    body = {"role": "learner", "display_name": "Neha", "lang": "hi", "target_role": "J01", "accept_terms": True, **kw}
    return tok, client.post("/api/auth/onboard", json=body, headers=H(tok))


def test_jwt_verification_and_jwks_cache(supabase_on):
    ok = jwt("sub-verify")
    assert supa.verify(ok)["sub"] == "sub-verify"
    assert supa.verify(jwt("sub-verify"))   # cached keys: one fetch only
    assert len(supabase_on) == 1
    assert supa.verify(jwt("x", key=OTHER)) is None                    # wrong key
    assert supa.verify(jwt("x", exp=-3600)) is None                    # expired
    assert supa.verify(jwt("x", iss="https://evil.supabase.co/auth/v1")) is None
    assert supa.verify(jwt("x", aud="anon")) is None
    t = ok.split(".")
    tampered = t[0] + "." + _b64(json.dumps({**json.loads(supa._b64d(t[1])), "sub": "admin"}).encode()) + "." + t[2]
    assert supa.verify(tampered) is None
    assert supa.verify("not-a-jwt") is None


def test_onboarding_learner_then_me():
    tok = jwt("sub-l1", email="neha@example.com")
    s = client.get("/api/auth/session", headers=H(tok)).json()
    assert s["needs_onboarding"] and s["identity"]["email"] == "neha@example.com"
    assert client.get("/api/auth/me", headers=H(tok)).status_code == 401
    assert client.post("/api/auth/onboard", headers=H(tok), json={"role": "learner", "display_name": "N"}).status_code == 400  # terms
    r = client.post("/api/auth/onboard", headers=H(tok), json={"role": "learner", "display_name": "Neha", "lang": "kn",
                                                               "target_role": "J04", "accept_terms": True})
    assert r.status_code == 200, r.text
    u = r.json()["user"]
    assert u["role"] == "learner" and u["learner_id"] and u["handle"].startswith("neha")
    me = client.get("/api/auth/me", headers=H(tok)).json()
    assert me["learner"]["lang"] == "kn" and me["learner"]["target_role"] == "J04"
    assert client.post("/api/auth/onboard", headers=H(tok), json={"role": "learner", "display_name": "x", "accept_terms": True}).status_code == 409
    c = client.get("/api/me/consents", headers=H(tok)).json()
    assert c["latest"]["terms"]["granted"] and c["latest"]["privacy"]["version"]
    assert client.post("/api/auth/onboard", json={"role": "learner", "display_name": "x"}).status_code == 401


def test_recruiter_org_and_invite_code():
    tok, r = _onboard("sub-r1", role="recruiter", display_name="Kiran", org_name="Kiran Labs")
    assert r.status_code == 200, r.text
    assert r.json()["user"]["role"] == "recruiter"
    team = client.get("/api/hire/team/summary", headers=H(tok)).json()
    assert team["org"]["name"] == "Kiran Labs" and team["can_admin"]
    inv = client.post("/api/org/invites", headers=H(tok), json={"team_role": "interviewer", "max_uses": 1}).json()
    code = inv["code"]
    assert client.get(f"/api/auth/invite/{code}").json()["org_name"] == "Kiran Labs"
    tok2, r2 = _onboard("sub-r2", role="recruiter", display_name="Anu", invite_code=code.lower())
    assert r2.status_code == 200, r2.text
    t2 = client.get("/api/hire/team/summary", headers=H(tok2)).json()
    assert t2["org"]["name"] == "Kiran Labs" and not t2["can_admin"]
    assert any(m["team_role"] == "interviewer" and m["me"] for m in t2["items"])
    assert client.get(f"/api/auth/invite/{code}").status_code == 410    # one use only
    _, r3 = _onboard("sub-r3", role="recruiter", display_name="Late", invite_code=code)
    assert r3.status_code == 410
    assert client.post("/api/org/invites", headers=H(tok2), json={}).status_code == 403   # not an admin
    _, r4 = _onboard("sub-r4", role="recruiter", display_name="No org")
    assert r4.status_code == 400


def test_institution_onboarding():
    tok, r = _onboard("sub-i1", role="institution", display_name="Dr Rao", org_name="City College placement cell")
    assert r.status_code == 200, r.text
    team = client.get("/api/hire/team/summary", headers=H(tok)).json()
    assert team["org"]["kind"] == "institution"
    assert client.get("/api/recruiter/cohort", headers=H(tok)).status_code == 200


def test_pin_login_only_for_demo(monkeypatch):
    client.post("/api/auth/register", json={"role": "learner", "handle": "pinuser1", "pin": "4321", "target_role": "J01"})
    assert client.post("/api/auth/login", json={"handle": "pinuser1", "pin": "4321"}).status_code == 200
    monkeypatch.setattr(config, "PIN_SIGNUP", False)
    assert client.post("/api/auth/login", json={"handle": "pinuser1", "pin": "4321"}).status_code == 401
    assert client.post("/api/auth/register", json={"role": "learner", "handle": "pinuser2", "pin": "4321"}).status_code == 403
    assert client.post("/api/auth/login", json={"handle": "asha", "pin": "1234"}).status_code == 200
    monkeypatch.setattr(config, "DEMO_LOGIN", False)
    assert client.post("/api/auth/login", json={"handle": "asha", "pin": "1234"}).status_code == 401
    assert client.get("/api/auth/config").json()["demo_login"] is False


def _demo(h):
    return H(client.post("/api/auth/login", json={"handle": h, "pin": "1234"}).json()["token"])


def test_interview_needs_owner():
    tok, r = _onboard("sub-iv")
    lid = r.json()["user"]["learner_id"]
    assert client.post("/api/interview/start", json={"learner_id": lid}).status_code == 401
    assert client.post("/api/interview/start", json={"learner_id": lid}, headers=_demo("asha")).status_code == 403
    assert client.post("/api/interview/start", json={"learner_id": lid}, headers=_demo("rao")).status_code == 403
    assert client.post("/api/interview/start", json={"learner_id": lid, "role_id": "NOPE"}, headers=H(tok)).status_code == 400
    assert client.post("/api/interview/start", json={"learner_id": lid, "app_id": "app_missing"}, headers=H(tok)).status_code in (400, 404)
    iv = client.post("/api/interview/start", json={"learner_id": lid, "length": "short"}, headers=H(tok))
    assert iv.status_code == 200
    iid = iv.json()["interview_id"]
    assert client.post(f"/api/interview/{iid}/answer", json={"text": "hi"}).status_code == 401
    assert client.post(f"/api/interview/{iid}/answer", json={"text": "hi"}, headers=_demo("imran")).status_code == 403
    assert client.get(f"/api/interview/{iid}", headers=_demo("imran")).status_code == 403
    assert client.get(f"/api/interview/{iid}", headers=H(tok)).status_code == 200
    assert client.post(f"/api/interview/{iid}/finish", headers=_demo("imran")).status_code == 403
    # assessments and credentials of an account: owner only
    assert client.post("/api/assess/start", json={"learner_id": lid, "role_id": "J01"}).status_code == 401
    assert client.post(f"/api/learners/{lid}/credential", headers=_demo("asha")).status_code == 403
    assert client.post("/api/tts", json={"text": "hello"}).status_code == 401
    assert client.post("/api/stt", json={"audio_b64": "AAAAAAAAAAAA"}).status_code == 401


def test_application_hides_rank_from_learner():
    tok, r = _onboard("sub-app")
    lid = r.json()["user"]["learner_id"]
    client.post(f"/api/learners/{lid}/resume", headers=H(tok), json={"text": "Python and SQL. Built a small inventory app."})
    jobs = client.get("/api/jobs").json()
    jid = next(j["id"] for j in jobs if j.get("status", "open") == "open")
    a = client.post(f"/api/jobs/{jid}/apply", json={"note": ""}, headers=H(tok))
    assert a.status_code == 200, a.text
    d = client.get(f"/api/applications/{a.json()['id']}", headers=H(tok))
    assert d.status_code == 200, d.text
    assert "rank" not in d.json()


def test_export_and_delete_learner():
    tok, r = _onboard("sub-del", display_name="Delete Me")
    lid = r.json()["user"]["learner_id"]
    client.post("/api/me/consents", headers=H(tok), json={"purpose": "interview_camera", "version": "1", "granted": True})
    assert client.post("/api/me/consents", headers=H(tok), json={"purpose": "selling_data"}).status_code == 400
    ex = client.get("/api/me/export", headers=H(tok)).json()
    assert ex["learners"][0]["display_name"] == "Delete Me" and "pin_hash" not in ex["account"]
    assert any(c["purpose"] == "interview_camera" for c in ex["consent_records"])
    assert ex["sign_in"][0]["email"] == "sub-del@example.com"
    assert client.post("/api/me/delete", headers=H(tok), json={"confirm": "nope"}).status_code == 400
    assert client.post("/api/me/delete", headers=H(tok), json={"confirm": "DELETE"}).json()["ok"]
    with db.conn() as c:
        assert not c.execute("SELECT 1 FROM learners WHERE id=?", (lid,)).fetchone()
        assert not c.execute("SELECT 1 FROM auth_identities WHERE subject=?", ("sub-del",)).fetchone()
        assert not c.execute("SELECT 1 FROM consent_records WHERE learner_id=?", (lid,)).fetchone()
    s = client.get("/api/auth/session", headers=H(tok)).json()
    assert s["needs_onboarding"]   # same Google account can start fresh
    assert client.post("/api/me/delete", headers=_demo("asha"), json={"confirm": "DELETE"}).status_code == 403


def test_delete_recruiter_keeps_anonymised_audit():
    tok, r = _onboard("sub-rdel", role="recruiter", display_name="Temp", org_name="Temp Org")
    uid = r.json()["user"]["id"]
    client.post("/api/org/invites", headers=H(tok), json={"team_role": "recruiter"})
    assert client.post("/api/me/delete", headers=H(tok), json={"confirm": "delete"}).status_code == 200
    with db.conn() as c:
        assert not c.execute("SELECT 1 FROM audit_log WHERE actor_id=?", (uid,)).fetchone()
        assert c.execute("SELECT 1 FROM audit_log WHERE actor_id='deleted' AND action='team.invite_code'").fetchone()


def test_rate_limit_and_cors(monkeypatch):
    monkeypatch.setattr(config, "RATE_LIMIT", True)
    monkeypatch.setattr(security.time, "monotonic", lambda: 1000.0)   # frozen clock: no refill while the test runs
    security.reset()
    codes = [client.post("/api/auth/login", json={"handle": "nobody", "pin": "0000"}).status_code for _ in range(12)]
    assert codes[0] == 401 and codes[-1] == 429
    security.reset()
    bad = client.options("/api/health", headers={"Origin": "https://evil.example", "Access-Control-Request-Method": "GET"})
    assert bad.headers.get("access-control-allow-origin") is None
    good = client.options("/api/health", headers={"Origin": "http://localhost:5173", "Access-Control-Request-Method": "GET"})
    assert good.headers.get("access-control-allow-origin") == "http://localhost:5173"
    assert client.get("/api/health").headers["x-content-type-options"] == "nosniff"
