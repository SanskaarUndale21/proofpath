"""Identity check: consent + liveness gate, template only (no photo), server-side pass/flag, owner-only, delete."""
import base64

from fastapi.testclient import TestClient

from app import db, identity, main

client = TestClient(main.app)


def setup_module():
    db.init_db()


def _new(handle):
    r = client.post("/api/auth/register", json={"role": "learner", "handle": handle, "pin": "4321",
                                                 "display_name": "Tester", "lang": "en", "target_role": "J01"}).json()
    return {"Authorization": "Bearer " + r["token"]}, r["user"]["learner_id"]


def _template(seed=1, app=True):
    g = base64.b64encode(bytes((seed + i) % 256 for i in range(342))).decode()
    a = base64.b64encode(bytes((seed * 7 + i) % 256 for i in range(1024))).decode() if app else ""
    return f"{identity.VERSION}|{g}|{a}"


LIVE = {"blink": True, "turn_left": True, "turn_right": True}


def test_enroll_needs_consent_and_liveness():
    h, lid = _new("idt_gate")
    assert client.post("/api/identity/enroll", json={"template": _template(), "liveness": LIVE, "consent": False}, headers=h).status_code == 400
    r = client.post("/api/identity/enroll", json={"template": _template(), "liveness": {"blink": True}, "consent": True}, headers=h)
    assert r.status_code == 400 and "liveness" in r.json()["detail"]
    bad = client.post("/api/identity/enroll", json={"template": "geo1+mnv3s|AAAA|", "liveness": LIVE, "consent": True}, headers=h)
    assert bad.status_code == 400
    photo = "data:image/jpeg;base64," + "A" * 2000   # a photo is refused, only the numeric template fits
    assert client.post("/api/identity/enroll", json={"template": photo, "liveness": LIVE, "consent": True}, headers=h).status_code == 400
    assert client.get(f"/api/identity/status/{lid}").status_code == 401
    assert client.get(f"/api/identity/status/{lid}", headers=h).json()["identity_checked"] is False


def test_enroll_check_and_summary():
    h, lid = _new("idt_flow")
    t = _template(3)
    r = client.post("/api/identity/enroll", json={"template": t, "liveness": LIVE, "consent": True}, headers=h)
    assert r.status_code == 200 and r.json()["identity_checked"] is True
    me = client.get("/api/identity/me", headers=h).json()
    assert me["template"] == t and len(me["digest"]) == 64 and "never a photo" in me["consent_text"]
    dg = me["digest"]
    # the server decides pass/flag from the score
    ok = client.post("/api/identity/check", json={"context": "interview", "ref": "iv_1", "similarity": 0.91, "digest": dg}, headers=h).json()
    fl = client.post("/api/identity/check", json={"context": "interview", "ref": "iv_1", "similarity": 0.2, "digest": dg}, headers=h).json()
    nf = client.post("/api/identity/check", json={"context": "assess", "ref": "s_1", "similarity": None, "digest": dg}, headers=h).json()
    assert (ok["result"], fl["result"], nf["result"]) == ("pass", "flag", "no_face")
    # stale or foreign template digest is refused
    assert client.post("/api/identity/check", json={"context": "interview", "similarity": 0.9, "digest": "0" * 64}, headers=h).status_code == 400
    s = client.get(f"/api/identity/status/{lid}", headers=h).json()
    assert s["identity_checked"] and s["checks"] == 2 and s["flags"] == 1 and s["no_face"] == 1 and s["last_check_at"]
    assert "template" not in s and "digest" not in s
    assert identity.session_summary(lid, "iv_1") == {"checks": 2, "flags": 1, "min_similarity": 0.2}


def test_owner_only_and_recruiter_blocked():
    h, lid = _new("idt_owner")
    client.post("/api/identity/enroll", json={"template": _template(5), "liveness": LIVE, "consent": True}, headers=h)
    h2, _ = _new("idt_other")
    assert client.get("/api/identity/me", headers=h2).json()["template"] is None   # other learner sees only their own
    assert client.get("/api/identity/me").status_code == 401
    rec = client.post("/api/auth/register", json={"role": "recruiter", "handle": "idt_rec", "pin": "4321", "org": "X"}).json()
    hr = {"Authorization": "Bearer " + rec["token"]}
    assert client.get("/api/identity/me", headers=hr).status_code == 403


def test_delete_removes_everything():
    h, lid = _new("idt_del")
    client.post("/api/identity/enroll", json={"template": _template(9, app=False), "liveness": LIVE, "consent": True}, headers=h)
    dg = client.get("/api/identity/me", headers=h).json()["digest"]
    client.post("/api/identity/check", json={"context": "challenge", "similarity": 0.8, "digest": dg}, headers=h)
    assert client.delete("/api/identity/me", headers=h).json()["identity_checked"] is False
    s = client.get(f"/api/identity/status/{lid}", headers=h).json()
    assert s == {**s, "identity_checked": False, "checks": 0, "enrolled_at": None}
    with db.conn() as c:
        assert c.execute("SELECT COUNT(*) FROM identity_checks WHERE learner_id=?", (lid,)).fetchone()[0] == 0
    assert client.post("/api/identity/check", json={"context": "challenge", "similarity": 0.8, "digest": dg}, headers=h).status_code == 404


def test_credential_has_no_identity_fields():
    h, lid = _new("idt_cred")
    client.post("/api/identity/enroll", json={"template": _template(11), "liveness": LIVE, "consent": True}, headers=h)
    cred = client.post(f"/api/learners/{lid}/credential").json()
    blob = str(cred).lower()
    assert "identity" not in blob and identity.VERSION not in blob and "template" not in blob
