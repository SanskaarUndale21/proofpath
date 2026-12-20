"""Trust and integrations: notification outbox, webhook signing and delivery, ATS CSV in blind mode, retention purge,
grievance form, public profile, campus overview."""
import csv
import io
import json
from datetime import datetime, timedelta, timezone

from fastapi.testclient import TestClient

from app import ats, db, identity, legal, main, notify, retention, seed, share
from app.hire import core

from blind_util import assert_blind

client = TestClient(main.app)
_TOK = {}


def setup_module():
    db.init_db()
    seed.run()
    notify.SYNC = True
    ats.SYNC = True


def _tok(h):
    if h not in _TOK:
        r = client.post("/api/auth/login", json={"handle": h, "pin": "1234"}).json()
        _TOK[h] = {"Authorization": "Bearer " + r["token"]}
    return _TOK[h]


def _j01(h):
    return next(j for j in client.get("/api/hire/jobs", headers=h).json()["items"] if "Junior software" in j["title"])


def _lid(aid):
    with db.conn() as c:
        return c.execute("SELECT learner_id FROM applications WHERE id=?", (aid,)).fetchone()["learner_id"]


def _cx(handle="rao"):
    with db.conn() as c:
        u = dict(c.execute("SELECT * FROM users WHERE handle=?", (handle,)).fetchone())
    return core.context(u)


def _blind_app(stage="applied"):
    h = _tok("rao")
    j = _j01(h)
    items = client.get(f"/api/hire/jobs/{j['id']}/apps?stage={stage}", headers=h).json()["items"]
    return next(x for x in items if not x["revealed"])


def _outbox(lid):
    with db.conn() as c:
        return [dict(r) for r in c.execute("SELECT * FROM notify_outbox WHERE learner_id=? ORDER BY id", (lid,))]


# ---------------------------------------------------------------- notifications
def test_prefs_validation_and_roundtrip():
    h = _tok("asha")
    p = client.get("/api/notify/prefs", headers=h).json()
    assert p["channels"]["inapp"] is True and p["channels"]["email"] is False
    assert set(p["providers"]) == {"inapp", "email", "whatsapp", "sms"}
    assert client.put("/api/notify/prefs", json={"channels": {"email": True}}, headers=h).status_code == 400   # no address
    assert client.put("/api/notify/prefs", json={"phone": "12345"}, headers=h).status_code == 400
    r = client.put("/api/notify/prefs", json={"channels": {"email": True, "whatsapp": True, "inapp": False}, "email": "asha@example.com",
                                             "phone": "98450 12345", "lang": "kn"}, headers=h).json()
    assert r["channels"] == {"inapp": True, "email": True, "whatsapp": True, "sms": False}
    assert r["phone"] == "919845012345" and r["lang"] == "kn"


def test_stage_change_writes_outbox_skipped_without_provider(monkeypatch):
    for k in ("RESEND_API_KEY", "SMTP_HOST", "WHATSAPP_TOKEN", "MSG91_AUTH_KEY"):
        monkeypatch.delenv(k, raising=False)
    a = _blind_app("applied")
    lid = _lid(a["id"])
    notify.set_prefs(lid, {"channels": {"email": True, "sms": True}, "email": "l@example.com", "phone": "9876543210"})
    core.transition(_cx(), a["id"], "interview")
    rows = [r for r in _outbox(lid) if r["app_id"] == a["id"] and r["event"] == "interview_invite"]
    by = {r["channel"]: r for r in rows}
    assert by["inapp"]["status"] == "sent"
    assert by["email"]["status"] == "skipped (no provider)" and by["sms"]["status"] == "skipped (no provider)"
    assert "whatsapp" not in by
    pay = json.loads(by["email"]["payload_json"])
    assert pay["title"] and pay["link"].endswith("/l/inbox") and "/l/me/notifications" in pay["footer"]
    # the org view: code name only, no address, no message text
    o = client.get("/api/notify/outbox", headers=_tok("rao")).json()
    mine = [x for x in o["items"] if x["candidate"] == a["alias"]]
    assert mine and all(x["to"] == "" and "title" not in x for x in mine)
    assert_blind(o, lid)
    assert client.get("/api/notify/outbox", headers=_tok("asha")).status_code in (401, 403)


def test_provider_send_retry_and_dry_run(monkeypatch):
    monkeypatch.setenv("RESEND_API_KEY", "test-key-not-real")
    monkeypatch.delenv("NOTIFY_DRY_RUN", raising=False)
    calls = []

    def boom(to, p, lang):
        calls.append(to)
        raise RuntimeError("resend 500: down")
    monkeypatch.setitem(notify.SENDERS, "email", boom)
    lid = "L002"
    notify.set_prefs(lid, {"channels": {"email": True}, "email": "x@example.com"})
    out = notify.notify("technical_invite", lid, {"org": "Acme", "job_title": "Data analyst", "link": "/l/technical?round=t1"})
    assert out["message_id"] and len(out["outbox"]) == 1
    rid = out["outbox"][0]
    with db.conn() as c:
        r = dict(c.execute("SELECT * FROM notify_outbox WHERE id=?", (rid,)).fetchone())
    assert r["status"] == "retry" and r["attempts"] == 1 and r["next_at"] and "test-key" not in (r["last_error"] or "")
    assert calls == ["x@example.com"]
    # the in-app message is in the learner's inbox, in their language, with the built-in text
    with db.conn() as c:
        m = c.execute("SELECT title, body FROM messages WHERE id=?", (out["message_id"],)).fetchone()
    assert "Data analyst" in m["title"] or "Data analyst" in m["body"]
    # retry succeeds
    monkeypatch.setitem(notify.SENDERS, "email", lambda to, p, lang: "id1")
    with db.conn() as c:
        c.execute("UPDATE notify_outbox SET next_at=? WHERE id=?", ("2000-01-01T00:00:00.000Z", rid))
    done = notify.process_due()
    assert {"id": rid, "status": "sent"} in done
    # dry run: configured but never calls the provider
    monkeypatch.setenv("NOTIFY_DRY_RUN", "1")
    monkeypatch.setitem(notify.SENDERS, "email", boom)
    out = notify.notify("offer", lid, {"title": "t", "body": "b"})
    with db.conn() as c:
        st = c.execute("SELECT status FROM notify_outbox WHERE id=?", (out["outbox"][0],)).fetchone()["status"]
    assert st == "sent (dry run)" and calls == ["x@example.com"]
    assert notify.providers()["email"] == {"provider": "resend", "mode": "dry_run"}


def test_seeded_history_is_not_sent():
    with db.conn() as c:
        n = c.execute("SELECT COUNT(*) AS n FROM notify_outbox WHERE created_at < ?", ("2026-01-01",)).fetchone()["n"]
    assert n == 0
    assert notify._muted("2001-01-01T00:00:00.000Z") and not notify._muted(db.now())


# ---------------------------------------------------------------- webhooks
def test_signature_roundtrip():
    body = b'{"a":1}'
    h = ats.sign("whsec_x", body, ts=1_700_000_000)
    assert ats.verify_signature("whsec_x", body, h, now=1_700_000_010)
    assert not ats.verify_signature("whsec_y", body, h, now=1_700_000_010)
    assert not ats.verify_signature("whsec_x", b'{"a":2}', h, now=1_700_000_010)
    assert not ats.verify_signature("whsec_x", body, h, now=1_700_009_999)   # stale


def test_webhook_config_and_signed_blind_delivery(monkeypatch):
    h = _tok("rao")
    assert client.put("/api/hire/integrations/webhook", json={"url": "http://example.com/x"}, headers=h).status_code == 400
    assert client.put("/api/hire/integrations/webhook", json={"url": "https://ats.example.com/hook"}, headers=_tok("divya")).status_code == 403
    r = client.put("/api/hire/integrations/webhook", json={"url": "https://ats.example.com/hook", "events": ats.EVENTS}, headers=h).json()
    secret = r["secret"]
    assert secret.startswith("whsec_") and r["secret_hint"].endswith(secret[-4:])
    assert "secret" not in client.get("/api/hire/integrations/webhook", headers=h).json()
    got = []

    def fake(url, body, headers):
        got.append((url, body, headers))
        return 200, "ok"
    monkeypatch.setattr(ats, "_post", fake)
    a = _blind_app("applied")
    lid = _lid(a["id"])
    core.transition(_cx(), a["id"], "review")
    assert got, "stage change should deliver"
    url, body, hd = got[-1]
    assert url == "https://ats.example.com/hook" and hd["X-ProofPath-Event"] == "application.stage_changed"
    assert ats.verify_signature(secret, body, hd["X-ProofPath-Signature"])
    p = json.loads(body)
    assert p["data"]["application"]["stage"] == "review" and p["data"]["application"]["previous_stage"] == "applied"
    assert p["data"]["candidate"] == {"ref": a["alias"], "revealed": False, "name": None}
    assert_blind(p, lid)
    log = client.get("/api/hire/integrations/webhook", headers=h).json()["deliveries"]
    assert log[0]["status"] == "delivered" and log[0]["response_code"] == 200


def test_webhook_retry_then_dead(monkeypatch):
    h = _tok("rao")
    client.put("/api/hire/integrations/webhook", json={"url": "https://ats.example.com/hook"}, headers=h)
    monkeypatch.setattr(ats, "_post", lambda u, b, hd: (500, "boom"))
    t = client.post("/api/hire/integrations/webhook/test", headers=h).json()
    assert t["status"] == "retry"
    for _ in range(ats.MAX_ATTEMPTS):
        with db.conn() as c:
            c.execute("UPDATE webhook_deliveries SET next_at=? WHERE id=?", ("2000-01-01T00:00:00.000Z", t["id"]))
        ats.process_due()
    with db.conn() as c:
        r = c.execute("SELECT status, attempts FROM webhook_deliveries WHERE id=?", (t["id"],)).fetchone()
    assert r["status"] == "failed" and r["attempts"] == ats.MAX_ATTEMPTS
    monkeypatch.setattr(ats, "_post", lambda u, b, hd: (204, ""))
    assert client.post(f"/api/hire/integrations/webhook/deliveries/{t['id']}/retry", headers=h).json()["status"] == "delivered"
    # another org cannot see or retry it
    assert client.post(f"/api/hire/integrations/webhook/deliveries/{t['id']}/retry", headers=_tok("menon")).status_code in (403, 404)


def test_new_application_and_offer_events(monkeypatch):
    got = []
    monkeypatch.setattr(ats, "_post", lambda u, b, hd: (got.append(json.loads(b)) or (200, "")))
    client.put("/api/hire/integrations/webhook", json={"url": "https://ats.example.com/hook"}, headers=_tok("rao"))
    core.emit("application.created", **{k: v for k, v in core.app_row(_blind_app()["id"]).items() if k in ("org_id", "job_id", "learner_id")},
              app_id=_blind_app()["id"], source="feed", at=db.now())
    assert got and got[-1]["type"] == "application.created"


# ---------------------------------------------------------------- ATS CSV
def test_ats_csv_blind_mode():
    h = _tok("rao")
    j = _j01(h)
    items = client.get(f"/api/hire/jobs/{j['id']}/apps", headers=h).json()["items"]
    for fmt in ("generic", "greenhouse", "lever", "zoho"):
        r = client.get(f"/api/hire/jobs/{j['id']}/export.ats.csv?ats={fmt}", headers=h)
        assert r.status_code == 200 and r.headers["content-type"].startswith("text/csv")
        rows = list(csv.reader(io.StringIO(r.text)))
        assert rows[0] == ats.ATS_COLS[fmt] and len(rows) == len(items) + 1
        for x in items:
            line = next(",".join(rw) for rw in rows[1:] if x["alias"] in rw)
            if x["revealed"]:
                assert x["name"].split()[0] in line
            else:
                assert_blind(line, _lid(x["id"]))
    assert client.get(f"/api/hire/jobs/{j['id']}/export.ats.csv", headers=_tok("menon")).status_code == 403


# ---------------------------------------------------------------- retention
def test_retention_purge():
    identity._ensure()
    old = (datetime.now(timezone.utc) - timedelta(days=400)).strftime("%Y-%m-%dT%H:%M:%S.000Z")
    new = db.now()
    with db.conn() as c:
        c.execute("DELETE FROM identity_templates WHERE learner_id IN ('RT1','RT2')")
        c.execute("INSERT INTO identity_templates(learner_id,template,digest,version,updated_at) VALUES('RT1','x','d','v',?)", (old,))
        c.execute("INSERT INTO identity_templates(learner_id,template,digest,version,updated_at) VALUES('RT2','x','d','v',?)", (new,))
        c.execute("INSERT INTO tech_snaps(round_id,t,screen,cam,surface,counts_json,at) VALUES('rt_old',1,'s','c','x','{}',?)", (old,))
        c.execute("INSERT INTO tech_snaps(round_id,t,screen,cam,surface,counts_json,at) VALUES('rt_new',1,'s','c','x','{}',?)", (new,))
        st = {"turns": [{"answer": "my private words", "quotes": ["words"], "score": 3}]}
        c.execute("INSERT INTO interviews(id,learner_id,role_id,lang,state_json,status,created_at) VALUES('iv_rt','L001','J01','en',?,'done',?)",
                  (json.dumps(st), old))
    dry = {r["key"]: r for r in retention.purge(dry_run=True)}
    assert dry["face_templates"]["matched"] >= 1 and dry["face_templates"]["changed"] == 0
    assert dry["interview_media"]["skipped"] == "table not present"
    res = {r["key"]: r for r in retention.purge()}
    assert res["tech_snapshots"]["changed"] >= 1 and res["interview_answers"]["changed"] >= 1
    with db.conn() as c:
        assert not c.execute("SELECT 1 FROM identity_templates WHERE learner_id='RT1'").fetchone()
        assert c.execute("SELECT 1 FROM identity_templates WHERE learner_id='RT2'").fetchone()
        assert not c.execute("SELECT 1 FROM tech_snaps WHERE round_id='rt_old'").fetchone()
        assert c.execute("SELECT 1 FROM tech_snaps WHERE round_id='rt_new'").fetchone()
        s = json.loads(c.execute("SELECT state_json FROM interviews WHERE id='iv_rt'").fetchone()["state_json"])
    assert s["turns"][0]["answer"] == "" and s["turns"][0]["quotes"] == [] and s["turns"][0]["score"] == 3
    assert retention.purge(only=["interview_answers"])[0]["matched"] == 0   # idempotent


def test_retention_endpoint_needs_key(monkeypatch):
    assert client.post("/api/legal/retention/run").status_code == 403
    monkeypatch.setenv("ADMIN_KEY", "k-test")
    r = client.post("/api/legal/retention/run?dry_run=true", headers={"X-Admin-Key": "k-test"})
    assert r.status_code == 200 and r.json()["dry_run"] is True
    pol = client.get("/api/legal/retention").json()["policies"]
    assert {"face_templates", "tech_snapshots", "interview_answers"} <= {p["key"] for p in pol}


# ---------------------------------------------------------------- grievance
def test_grievance_form(monkeypatch):
    legal._rate.clear()
    bad = client.post("/api/legal/grievance", json={"name": "Asha", "contact": "nope-nope", "message": "Please delete my data now."})
    assert bad.status_code == 400
    r = client.post("/api/legal/grievance", json={"name": "Asha", "contact": "asha@example.com", "category": "data_erasure",
                                                  "message": "Please delete my interview data."}).json()
    assert r["ticket"].startswith("GRV-") and r["status"] == "open"
    assert client.get(f"/api/legal/grievance/{r['ticket']}?contact=other@example.com").status_code == 404
    s = client.get(f"/api/legal/grievance/{r['ticket']}?contact=asha@example.com").json()
    assert s["status"] == "open" and "contact" not in s
    assert client.get("/api/legal/grievances").status_code == 403
    monkeypatch.setenv("ADMIN_KEY", "k-test")
    assert any(g["ticket"] == r["ticket"] for g in client.get("/api/legal/grievances", headers={"X-Admin-Key": "k-test"}).json()["items"])
    assert client.get("/api/legal/info").json()["officer"]["reply_days"] == 30


# ---------------------------------------------------------------- public profile
def test_public_profile_opt_in():
    h = _tok("asha")
    me = client.get("/api/auth/me", headers=h).json()
    lid = me.get("learner_id") or me["learner"]["id"]
    if not share.credential.latest_id(lid):
        from app import profile
        share.credential.issue(profile.build(lid))
    assert client.get("/api/public/p/asha").status_code == 404     # off by default
    s = client.get("/api/share/me", headers=h).json()
    assert s["settings"]["enabled"] is False and s["settings"]["show"]["name"] is False
    assert client.put("/api/share/me", json={"slug": "imran"}, headers=h).status_code == 400   # someone else's handle
    r = client.put("/api/share/me", json={"enabled": True, "slug": "asha-proof"}, headers=h).json()
    assert r["settings"]["url"].endswith("/p/asha-proof")
    p = client.get("/api/public/p/asha-proof").json()
    assert p["name"] is None and p["skills"] and p["credential"]["valid"] is True
    assert p["credential"]["verify_url"].endswith("/verify?code=" + p["credential"]["code"])
    assert p["linkedin"].startswith("https://www.linkedin.com/profile/add?startTask=CERTIFICATION_NAME")
    assert "certId=" + p["credential"]["code"] in p["linkedin"]
    assert all(e["label"] for s in p["skills"] for e in s["evidence"])
    txt = json.dumps(p)
    assert "@" not in txt.replace("@context", "") and lid not in txt
    client.put("/api/share/me", json={"show": {"name": True, "evidence": False}}, headers=h)
    p = client.get("/api/public/p/asha").json()        # handle works too
    assert p["name"] and all(s["evidence"] is None for s in p["skills"])
    client.put("/api/share/me", json={"enabled": False}, headers=h)
    assert client.get("/api/public/p/asha-proof").status_code == 404


# ---------------------------------------------------------------- campus overview
def test_campus_overview_and_exports():
    h = _tok("menon")
    o = client.get("/api/hire/campus/overview", headers=h).json()
    assert o["students"] == sum(b["students"] for b in o["batches"]) == sum(d["n"] for d in o["distribution"])
    assert o["ready"]["ready"] + o["ready"]["near"] + o["ready"]["far"] == o["students"]
    for b in o["batches"]:
        assert sum(b["dist"]) == b["students"]
        if b["small"]:
            assert b["readiness"] is None
    r = client.get("/api/hire/campus/batches.csv", headers=h)
    assert r.status_code == 200 and r.text.startswith("Batch,Students")
    assert client.get("/api/hire/campus/drives.csv", headers=h).status_code == 200
    assert client.get("/api/hire/campus/overview", headers=_tok("rao")).status_code == 403


def teardown_module():
    with db.conn() as c:
        c.execute("DELETE FROM org_webhooks")
        c.execute("DELETE FROM notify_prefs")
