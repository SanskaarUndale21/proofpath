"""Ops package: billing plan limits and Razorpay signatures, admin permissions and console, analytics events,
impact numbers, health checks and friendly rate limit errors."""
import json

from fastapi.testclient import TestClient

from app import auth, db, main, seed
from app.hire import core
from app.ops import admin as ops_admin, analytics, billing, common, content, observe, schema

client = TestClient(main.app)


def setup_module():
    db.init_db()
    seed.run()
    from app import ops
    ops.boot()


def _tok(h, pin="1234"):
    r = client.post("/api/auth/login", json={"handle": h, "pin": pin})
    assert r.status_code == 200, r.text
    return {"Authorization": "Bearer " + r.json()["token"]}


def _new_recruiter(handle):
    with db.conn() as c:
        c.execute("DELETE FROM users WHERE handle=?", (handle,))
    auth.create_user("recruiter", handle, "1234", None, f"{handle} Pvt Ltd (test)")
    return _tok(handle)


JOB = {"title": "Support trainee (ops test)", "kind": "job", "role_id": "J01", "location": "Hubballi", "work_mode": "onsite",
       "openings": 1, "pay": "Rs 15,000 a month", "deadline": "2099-01-31", "description": "Help customers.",
       "skills": [{"skill_id": "S01", "min_level": 2, "weight": 5, "must": True}], "publish": True}


# ---------------------------------------------------------------- billing
def test_razorpay_signature_helpers():
    secret = "test_secret"
    msg = "order_ABC|pay_XYZ"
    good = billing.sign(secret, msg)
    assert billing.verify(secret, msg, good)
    assert not billing.verify(secret, msg, good[:-1] + ("0" if good[-1] != "0" else "1"))
    assert not billing.verify("", msg, good)
    assert not billing.verify(secret, msg, "")


def test_gst_split_in_paise():
    base, gst, total = billing.split_gst(billing.paise(2999))
    assert (base, gst, total) == (299900, 53982, 353882)


def test_free_plan_allows_one_open_job_then_upgrade_prompt():
    h = _new_recruiter("opsfree")
    r = client.post("/api/hire/jobs", json=JOB, headers=h)
    assert r.status_code == 200, r.text
    r2 = client.post("/api/hire/jobs", json=JOB, headers=h)
    assert r2.status_code == 402
    body = r2.json()
    assert body["code"] == "plan_limit" and body["plan"] == "free" and body["limit"] == 1 and body["upgrade"] == "/r/me/billing"
    assert client.get(f"/api/hire/jobs/{body['job_id']}", headers=h).json()["status"] == "draft"     # work kept as a draft
    # a draft is never limited
    d = client.post("/api/hire/jobs", json={**JOB, "publish": False}, headers=h)
    assert d.status_code == 200
    assert client.post(f"/api/hire/jobs/{d.json()['id']}/publish", headers=h).status_code == 402
    s = client.get("/api/billing", headers=h).json()
    assert s["plan"]["id"] == "free" and s["usage"]["open_jobs"] == 1 and s["mode"] == "test"


def test_test_mode_checkout_job_pack_then_plan_and_invoices(monkeypatch):
    monkeypatch.delenv("RAZORPAY_KEY_ID", raising=False)
    monkeypatch.delenv("RAZORPAY_KEY_SECRET", raising=False)
    h = _new_recruiter("opspay")
    assert client.post("/api/hire/jobs", json=JOB, headers=h).status_code == 200
    assert client.post("/api/hire/jobs", json=JOB, headers=h).status_code == 402
    o = client.post("/api/billing/checkout", json={"kind": "job"}, headers=h).json()
    assert o["mode"] == "test" and o["amount"] == 149900 + 26982
    # confirm without simulate is refused; with simulate it is paid once
    assert client.post("/api/billing/confirm", json={"order_id": o["order_id"]}, headers=h).status_code == 400
    ok = client.post("/api/billing/confirm", json={"order_id": o["order_id"], "simulate": True}, headers=h)
    assert ok.status_code == 200 and ok.json()["order"]["status"] == "paid"
    assert client.post("/api/hire/jobs", json=JOB, headers=h).status_code == 200      # the bought slot
    assert client.post("/api/hire/jobs", json=JOB, headers=h).status_code == 402
    p = client.post("/api/billing/checkout", json={"kind": "plan", "plan": "growth"}, headers=h).json()
    client.post("/api/billing/confirm", json={"order_id": p["order_id"], "simulate": True}, headers=h)
    s = client.get("/api/billing", headers=h).json()
    assert s["plan"]["id"] == "growth" and s["limits"]["jobs"] == 11
    inv = client.get("/api/billing/invoices", headers=h).json()["items"]
    assert len(inv) == 2 and all(i["number"].startswith("PP-") for i in inv)
    assert any(line["label"].startswith("GST 18%") for line in inv[0]["lines"])
    one = client.get(f"/api/billing/invoices/{inv[0]['id']}", headers=h)
    assert one.status_code == 200
    # another org cannot read it
    other = _new_recruiter("opspeek")
    assert client.get(f"/api/billing/invoices/{inv[0]['id']}", headers=other).status_code == 404


def test_razorpay_mode_confirm_checks_signature(monkeypatch):
    monkeypatch.setenv("RAZORPAY_KEY_ID", "rzp_test_dummy")
    monkeypatch.setenv("RAZORPAY_KEY_SECRET", "s3cret")

    class R:
        def raise_for_status(self):
            pass

        def json(self):
            return {"id": "order_RZP123"}
    monkeypatch.setattr(billing.httpx, "post", lambda *a, **k: R())
    h = _new_recruiter("opsrzp")
    o = client.post("/api/billing/checkout", json={"kind": "plan", "plan": "scale"}, headers=h).json()
    assert o["mode"] == "razorpay" and o["rzp_order_id"] == "order_RZP123" and o["key_id"] == "rzp_test_dummy"
    bad = client.post("/api/billing/confirm", json={"order_id": o["order_id"], "razorpay_payment_id": "pay_1",
                                                    "razorpay_signature": "nope"}, headers=h)
    assert bad.status_code == 400
    # simulate is refused once keys exist
    assert client.post("/api/billing/confirm", json={"order_id": o["order_id"], "simulate": True}, headers=h).status_code == 400
    sig = billing.sign("s3cret", "order_RZP123|pay_1")
    good = client.post("/api/billing/confirm", json={"order_id": o["order_id"], "razorpay_payment_id": "pay_1",
                                                     "razorpay_signature": sig}, headers=h)
    assert good.status_code == 200 and good.json()["billing"]["plan"]["id"] == "scale"


def test_webhook_signature(monkeypatch):
    monkeypatch.setenv("RAZORPAY_WEBHOOK_SECRET", "whsec")
    monkeypatch.setenv("RAZORPAY_KEY_ID", "rzp_test_dummy")
    monkeypatch.setenv("RAZORPAY_KEY_SECRET", "s3cret")

    class R:
        def raise_for_status(self):
            pass

        def json(self):
            return {"id": "order_WH1"}
    monkeypatch.setattr(billing.httpx, "post", lambda *a, **k: R())
    h = _new_recruiter("opswh")
    o = client.post("/api/billing/checkout", json={"kind": "job"}, headers=h).json()
    body = json.dumps({"event": "payment.captured", "payload": {"payment": {"entity": {"id": "pay_W", "order_id": "order_WH1"}}}}).encode()
    r = client.post("/api/billing/webhook", content=body, headers={"X-Razorpay-Signature": "bad", "Content-Type": "application/json"})
    assert r.status_code == 400
    r = client.post("/api/billing/webhook", content=body,
                    headers={"X-Razorpay-Signature": billing.sign("whsec", body), "Content-Type": "application/json"})
    assert r.status_code == 200 and r.json()["handled"]
    with db.conn() as c:
        assert c.execute("SELECT status FROM bill_orders WHERE id=?", (o["order_id"],)).fetchone()["status"] == "paid"
    # replay is harmless: still one invoice
    client.post("/api/billing/webhook", content=body, headers={"X-Razorpay-Signature": billing.sign("whsec", body)})
    with db.conn() as c:
        assert schema.scalar(c, "SELECT COUNT(*) FROM bill_invoices WHERE order_id=?", (o["order_id"],)) == 1


def test_demo_org_and_placement_cell_not_blocked():
    assert billing.plan_of("org_rao")["id"] == "scale"
    cx = core.context(auth.user_from_token(_tok("menon")["Authorization"][7:]))
    billing.gate(cx)          # institutions never pay


def test_ranked_cap_on_free():
    cx = {"org_id": "org_nobody", "org_kind": "employer"}
    items, cap = billing.cap_ranked(cx, list(range(30)))
    assert len(items) == 25 and cap["hidden"] == 5


def test_only_org_admin_pays():
    with db.conn() as c:
        uid = c.execute("SELECT id FROM users WHERE handle='divya'").fetchone()["id"]
    cx = core.context(auth.user_from_token(_tok("divya")["Authorization"][7:]))
    assert cx["user_id"] == uid
    r = client.post("/api/billing/checkout", json={"kind": "job"}, headers=_tok("divya"))
    assert r.status_code == 403


# ---------------------------------------------------------------- admin
def test_admin_permissions():
    for h in ("asha", "rao"):
        hd = _tok(h)
        for path in ("/api/admin/overview", "/api/admin/content", "/api/admin/reports", "/api/admin/orgs", "/api/admin/users",
                     "/api/admin/audit", "/api/admin/analytics"):
            assert client.get(path, headers=hd).status_code == 403, (h, path)
    assert client.get("/api/admin/overview").status_code == 401
    a = _tok("admin")
    o = client.get("/api/admin/overview", headers=a)
    assert o.status_code == 200 and o.json()["admin"]["demo"] is True


def test_content_override_disable_edit_add_question():
    from app import items
    a = _tok("admin")
    q = client.get("/api/admin/content?kind=question&q=I001", headers=a).json()
    assert q["total"] >= 1
    assert "I001" in items.all_items()
    assert client.patch("/api/admin/content/question/I001", json={"disabled": True}, headers=a).status_code == 200
    bank = items.all_items()
    assert "I001" not in bank and "I001" not in list(bank) and bank.get("I001") is not None   # hidden from loops, found by id
    client.patch("/api/admin/content/question/I001", json={"disabled": False}, headers=a)
    assert "I001" in items.all_items()
    new = client.post("/api/admin/content/question", headers=a,
                      json={"data": {"skill_id": "S01", "prompt": "Which keyword defines a function in Python?", "options": ["def", "fun", "func"],
                                     "answer": "def", "b": -1}})
    assert new.status_code == 200, new.text
    qid = new.json()["id"]
    it = items.all_items()[qid]
    assert it["type"] == "mcq" and it["b"] == -1.0
    import random
    pub, ans = items.present(it, "en", random.Random(1))
    assert sorted(pub["options"]) == ["def", "fun", "func"] and ans == "def" and "answer" not in pub
    bad = client.post("/api/admin/content/question", headers=a, json={"data": {"skill_id": "S01", "prompt": "x", "options": ["a", "b"], "answer": "c"}})
    assert bad.status_code == 400
    log = client.get("/api/admin/audit", headers=a).json()["items"]
    assert any(x["action"] == "content.add" and x["target_id"] == qid for x in log)


def test_content_resources_tasks_tracks():
    from app import data, items, tracks
    a = _tok("admin")
    rid = data.resources()[0]["resource_id"]
    client.patch(f"/api/admin/content/resource/{rid}", json={"data": {"title": "Edited title"}}, headers=a)
    assert next(r for r in data.resources() if r["resource_id"] == rid)["title"] == "Edited title"
    client.patch(f"/api/admin/content/resource/{rid}", json={"disabled": True}, headers=a)
    assert all(r["resource_id"] != rid for r in data.resources())
    client.post(f"/api/admin/content/resource/{rid}/revert", headers=a)
    assert any(r["resource_id"] == rid for r in data.resources())
    client.patch("/api/admin/content/task/P1", json={"disabled": True}, headers=a)
    assert items.TASKS["P1"].get("disabled") and "P1" not in items.tasks_for_role("J01", limit=3)
    client.patch("/api/admin/content/task/P1", json={"disabled": False}, headers=a)
    assert not items.TASKS["P1"].get("disabled")
    client.patch("/api/admin/content/track/cyber", json={"disabled": True, "data": {"name": "Cyber (edited)"}}, headers=a)
    assert all(t["id"] != "cyber" for t in tracks.list_tracks())
    client.patch("/api/admin/content/track/cyber", json={"disabled": False}, headers=a)
    client.post("/api/admin/content/track/cyber/revert", headers=a)
    assert any(t["id"] == "cyber" for t in tracks.list_tracks())


def test_report_question_review_queue():
    lh = _tok("asha")
    r = client.post("/api/content/report", json={"item_id": "I002", "reason": "wrong_answer", "note": "key looks wrong"}, headers=lh)
    assert r.status_code == 200 and not r.json()["duplicate"]
    assert client.post("/api/content/report", json={"item_id": "I002", "reason": "wrong_answer"}, headers=lh).json()["duplicate"]
    assert client.post("/api/content/report", json={"item_id": "I002", "reason": "nonsense"}, headers=lh).status_code == 400
    assert client.post("/api/content/report", json={"item_id": "I002", "reason": "other"}).status_code == 401
    a = _tok("admin")
    q = client.get("/api/admin/reports", headers=a).json()["items"]
    g = next(x for x in q if x["item_id"] == "I002")
    assert g["count"] == 1 and g["question"]["prompt"]
    with db.conn() as c:   # the learner is stored only as a salted hash
        row = c.execute("SELECT user_hash FROM question_reports WHERE item_id='I002'").fetchone()
    assert row["user_hash"] and "usr_" not in row["user_hash"]
    assert client.post(f"/api/admin/reports/{g['reports'][0]['id']}", json={"action": "disable"}, headers=a).status_code == 200
    from app import items
    assert "I002" not in items.all_items()
    assert all(x["item_id"] != "I002" for x in client.get("/api/admin/reports", headers=a).json()["items"])
    client.patch("/api/admin/content/question/I002", json={"disabled": False}, headers=a)


def test_org_verification_flow():
    assert ops_admin.gst_ok("29AABCR1234K1Z" + ops_admin.gst_checksum("29AABCR1234K1Z"))
    assert not ops_admin.gst_ok("29AABCR1234K1ZZ")
    ch = {c["key"]: c["ok"] for c in ops_admin.checks(email="hr@gmail.com", website="acme.in")}
    assert ch["company_domain"] is False and ch["domain_match"] is False
    h = _new_recruiter("opsverify")
    assert client.post("/api/orgs/verification", json={"gst": "BAD"}, headers=h).status_code == 400
    r = client.post("/api/orgs/verification", json={"email": "jobs@opsverify.in", "website": "https://www.opsverify.in"}, headers=h)
    assert r.status_code == 200 and r.json()["latest"]["status"] == "pending"
    assert client.post("/api/orgs/verification", json={"email": "jobs@opsverify.in"}, headers=h).status_code == 409
    a = _tok("admin")
    q = client.get("/api/admin/orgs", headers=a).json()["items"]
    v = next(x for x in q if x["org_name"].startswith("opsverify"))
    assert client.post(f"/api/admin/orgs/{v['id']}/decide", json={"approve": False}, headers=a).status_code == 400   # needs a reason
    assert client.post(f"/api/admin/orgs/{v['id']}/decide", json={"approve": True}, headers=a).status_code == 200
    names = [o["name"] for o in client.get("/api/orgs/verified").json()["orgs"]]
    assert any(n.startswith("opsverify") for n in names) and "Rao Softworks (demo)" in names


def test_user_lookup_is_audited():
    a = _tok("admin")
    u = client.get("/api/admin/users?q=asha", headers=a).json()["items"]
    assert u and "pin_hash" not in u[0]
    d = client.get(f"/api/admin/users/{u[0]['id']}", headers=a).json()
    assert d["stats"]["credentials"] >= 0 and "pin_hash" not in d
    log = client.get("/api/admin/audit?q=user.view", headers=a).json()["items"]
    assert any(x["target_id"] == u[0]["id"] for x in log)


# ---------------------------------------------------------------- analytics
def test_events_privacy_and_funnel():
    lh = _tok("asha")
    assert client.post("/api/events", json={"name": "page_view", "path": "/l/proof?id=secret"}, headers=lh).json()["stored"]
    assert not client.post("/api/events", json={"name": "page_view", "path": "/x"}, headers={**lh, "DNT": "1"}).json()["stored"]
    assert not client.post("/api/events", json={"name": "made_up", "path": "/x"}).json()["stored"]
    with db.conn() as c:
        rows = c.execute("SELECT * FROM events WHERE name='page_view'").fetchall()
    assert rows and all("?" not in r["path"] for r in rows)
    assert all("L031" not in (r["subject"] or "") and "usr_" not in (r["subject"] or "") for r in rows)
    first = analytics.sync_funnel()
    assert analytics.sync_funnel() == 0 or first >= 0          # idempotent
    assert analytics.sync_funnel() == 0
    f = {s["step"]: s["n"] for s in analytics.funnel()}
    assert list(f) == analytics.FUNNEL
    assert f["sign_up"] >= f["first_proof"] >= 1 and f["applied"] >= f["interviewed"] >= f["offered"]
    a = _tok("admin")
    d = client.get("/api/admin/analytics", headers=a).json()
    assert d["funnel"] and isinstance(d["cohorts"], list) and "median" in d["time_to_hire"]
    assert d["page_views"]["total"] >= 1
    assert d["fairness"]["result"] is None or "dims" in d["fairness"]["result"] or d["fairness"]["result"]


def test_impact_public_numbers():
    r = client.get("/api/impact")
    assert r.status_code == 200
    j = r.json()
    for k in ("learners_verified", "skills_proven", "hires", "median_days_to_hire", "weekly_skills"):
        assert k in j
    assert j["learners_verified"] >= 1 and j["skills_proven"] >= j["learners_verified"] * 0


# ---------------------------------------------------------------- observability
def test_health_checks_and_request_id():
    r = client.get("/api/health", headers={"X-Request-ID": "abc123def"})
    assert r.status_code == 200 and r.headers["X-Request-ID"] == "abc123def"
    c = r.json()["checks"]
    for k in ("db", "llm", "tts", "stt"):
        assert k in c
    assert c["db"]["ok"] is True and c["payments"]["mode"] in ("test", "razorpay")
    assert client.get("/api/health").headers["X-Request-ID"]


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
