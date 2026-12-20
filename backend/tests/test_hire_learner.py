"""Package C, learner mirror: own applications only, whitelist JSON, next actions, withdraw, slots, offers, invites."""
import json
from datetime import datetime, timedelta, timezone

from fastapi.testclient import TestClient

from app import auth, db, main, seed
from app.hire import core

client = TestClient(main.app)
_TOK = {}


def setup_module():
    db.init_db()
    seed.run()


def _tok(h):
    if h not in _TOK:
        r = client.post("/api/auth/login", json={"handle": h, "pin": "1234"}).json()
        _TOK[h] = {"Authorization": "Bearer " + r["token"]}
    return _TOK[h]


def _account(lid):
    """A login for a mock learner (handle = lid lower case)."""
    h = "t_" + lid.lower()
    with db.conn() as c:
        if not c.execute("SELECT 1 FROM users WHERE handle=?", (h,)).fetchone():
            auth.create_user("learner", h, "1234", lid)
    return _tok(h)


def _app(job_key_title, stage, exclude=()):
    with db.conn() as c:
        rows = c.execute("SELECT a.id, a.learner_id FROM applications a JOIN jobs j ON j.id=a.job_id WHERE j.title LIKE ? AND a.stage=? "
                         "ORDER BY a.id", (f"%{job_key_title}%", stage)).fetchall()
    for r in rows:
        if r["id"] not in exclude and r["learner_id"] not in ("L031", "F001", "F002"):
            return r["id"], r["learner_id"]
    raise AssertionError(f"no {stage} application on {job_key_title}")


def _j01_title():
    with db.conn() as c:
        return c.execute("SELECT j.title FROM jobs j JOIN applications a ON a.job_id=j.id WHERE a.learner_id='L031' AND a.stage='interview'").fetchone()["title"]


def _msgs(aid):
    with db.conn() as c:
        return [dict(r) for r in c.execute("SELECT * FROM messages WHERE app_id=? AND channel='in_app' AND sender_kind<>'learner' ORDER BY id", (aid,))]


FORBIDDEN_KEYS = {"rank", "proof_rank", "keyword_rank", "comments", "scorecards", "signals", "audit", "by_user", "interviewers", "alias", "learner_id"}


def _walk_keys(o, out):
    if isinstance(o, dict):
        for k, v in o.items():
            out.add(k)
            _walk_keys(v, out)
    elif isinstance(o, list):
        for v in o:
            _walk_keys(v, out)
    return out


def test_my_applications_whitelist_and_next_actions():
    h = _tok("asha")
    r = client.get("/api/hire/my/applications", headers=h)
    assert r.status_code == 200
    d = r.json()
    stages = {x["stage"] for x in d["items"]}
    assert {"interview", "not_now"} <= stages   # mid journey: an interview invite and a "not now" with feedback, no offer yet
    acts = {x["stage"]: (x["next_action"] or {}).get("type") for x in d["items"]}
    assert acts["interview"] == "start_interview" and acts["not_now"] == "open_path"
    assert d["needs_you"] >= 2
    # every item is asha's; no recruiter-only fields anywhere, in the list or the details
    with db.conn() as c:
        mine = {r_["id"] for r_ in c.execute("SELECT id FROM applications WHERE learner_id='L031'")}
    assert {x["id"] for x in d["items"]} == mine
    for x in d["items"]:
        det = client.get(f"/api/hire/my/applications/{x['id']}", headers=h).json()
        keys = _walk_keys(det, set()) | _walk_keys(d, set())
        assert not keys & FORBIDDEN_KEYS, keys & FORBIDDEN_KEYS
        text = json.dumps(det)
        assert "K-" not in text   # no aliases (own or others)
        for handle in ("rao", "divya", "joseph", "Rao\"", "Divya", "Joseph"):
            assert handle not in text.replace("Rao Softworks", ""), handle
    # interview step has a start link for this application
    iv = next(x for x in d["items"] if x["stage"] == "interview")
    assert iv["next_action"]["href"] == f"/l/interview?app={iv['id']}"
    # the not_now application explains itself: gaps with levels and a path
    nn = next(x for x in d["items"] if x["stage"] == "not_now")
    det = client.get(f"/api/hire/my/applications/{nn['id']}", headers=h).json()
    fb = det["feedback"]
    assert fb and fb["reason_code"] and fb["gaps"] and all("have" in g and "need" in g for g in fb["gaps"]) and fb["path"]
    assert det["steps"][-1] == {**det["steps"][-1], "key": "not_now", "state": "end"}


def test_other_learner_is_refused():
    with db.conn() as c:
        other = c.execute("SELECT id FROM applications WHERE learner_id<>'L031' LIMIT 1").fetchone()["id"]
    h = _tok("asha")
    assert client.get(f"/api/hire/my/applications/{other}", headers=h).status_code == 403
    assert client.post(f"/api/hire/my/applications/{other}/withdraw", json={}, headers=h).status_code == 403
    assert client.post(f"/api/hire/my/applications/{other}/reply", json={"body": "hi"}, headers=h).status_code == 403
    assert client.get("/api/hire/my/applications").status_code == 401
    assert client.get("/api/hire/my/applications", headers=_tok("rao")).status_code == 403


def test_withdraw_from_each_active_stage_blocks_recruiter_moves():
    title = _j01_title()
    rao = _tok("rao")
    used = []
    for st in ("applied", "review", "interview", "shortlisted", "panel", "offer"):
        aid, lid = _app(title, st, used)
        used.append(aid)
        h = _account(lid)
        r = client.post(f"/api/hire/my/applications/{aid}/withdraw", json={"note": "Took another job"}, headers=h)
        assert r.status_code == 200, (st, r.text)
        assert r.json()["app"]["stage"] == "withdrawn" and r.json()["steps"][-1]["key"] == "withdrawn"
        r = client.post(f"/api/hire/apps/{aid}/stage", json={"to": "review"}, headers=rao)
        assert r.status_code == 409, (st, r.text)
        # withdrawing twice is refused
        assert client.post(f"/api/hire/my/applications/{aid}/withdraw", json={}, headers=h).status_code == 409


def _future(days, hour):
    d = datetime.now(timezone.utc) + timedelta(days=days)
    return d.replace(hour=hour, minute=0, second=0, microsecond=0).isoformat()


def test_book_slot_releases_others_moves_to_panel_and_reschedule_limit():
    rao = _tok("rao")
    title = _j01_title()
    aid, lid = _app(title, "shortlisted")
    me = client.get("/api/hire/team", headers=rao).json()["items"]
    ivs = [m["user_id"] for m in me if m["handle"] in ("rao", "joseph")]
    before = len(_msgs(aid))
    r = client.post(f"/api/hire/apps/{aid}/schedule", json={"interviewers": ivs, "minutes": 30, "mode": "video",
                                                             "slots": [_future(2, 5), _future(2, 8), _future(3, 6)]}, headers=rao)
    assert r.status_code == 200, r.text
    s = r.json()
    ms = _msgs(aid)
    assert len(ms) == before + 1 and json.loads(ms[-1]["action_json"])["type"] == "pick_slot"
    h = _account(lid)
    det = client.get(f"/api/hire/my/applications/{aid}", headers=h).json()
    assert det["next_action"]["type"] == "pick_slot" and det["schedule"]["status"] == "offered"
    assert "interviewers" not in det["schedule"] and "token" not in det["schedule"]
    slots = s["slots"]
    r = client.post(f"/api/hire/my/schedules/{s['id']}/book", json={"slot_id": slots[0]["id"]}, headers=h)
    assert r.status_code == 200, r.text
    assert r.json()["booked"]["id"] == slots[0]["id"]
    assert {x["status"] for x in r.json()["slots"] if x["id"] != slots[0]["id"]} == {"released"}
    # the same slot again, or another one, is refused
    assert client.post(f"/api/hire/my/schedules/{s['id']}/book", json={"slot_id": slots[0]["id"]}, headers=h).status_code == 409
    assert client.post(f"/api/hire/my/schedules/{s['id']}/book", json={"slot_id": slots[1]["id"]}, headers=h).status_code == 409
    assert core.app_row(aid)["stage"] == "panel"
    with db.conn() as c:
        n = c.execute("SELECT COUNT(*) AS n FROM notifications WHERE link=? AND kind='slot'", (f"/r/applicant?id={aid}",)).fetchone()["n"]
    assert n >= 1
    # reschedule: twice allowed (the recruiter sends new times in between), the third time is 409
    sid = s["id"]
    for i in range(2):
        r = client.post(f"/api/hire/my/schedules/{sid}/reschedule", json={"note": "Exam that day"}, headers=h)
        assert r.status_code == 200, r.text
        r = client.post(f"/api/hire/apps/{aid}/schedule", json={"interviewers": ivs, "minutes": 30, "mode": "phone",
                                                                 "slots": [_future(4 + i, 5), _future(4 + i, 7), _future(5 + i, 6)]}, headers=rao)
        assert r.status_code == 200, r.text
        sid = r.json()["id"]
        assert r.json()["reschedules"] == i + 1
    assert client.post(f"/api/hire/my/schedules/{sid}/reschedule", json={}, headers=h).status_code == 409
    # the public slot page works with the token only and books once
    tok = client.get(f"/api/hire/apps/{aid}/schedule", headers=rao).json()["schedule"]["token"]
    pub = client.get(f"/api/hire/slot/{tok}").json()
    assert pub["job_title"] and pub["status"] == "offered" and "learner" not in json.dumps(pub).lower()
    r = client.post(f"/api/hire/slot/{tok}/book", json={"slot_id": pub["slots"][1]["id"]})
    assert r.status_code == 200 and r.json()["status"] == "booked"
    # mark done
    r = client.post(f"/api/hire/schedules/{sid}/outcome", json={"status": "done"}, headers=rao)
    assert r.status_code == 200 and r.json()["status"] == "done"


def test_schedule_guards():
    rao = _tok("rao")
    title = _j01_title()
    aid, _ = _app(title, "review")
    ivs = [m["user_id"] for m in client.get("/api/hire/team", headers=rao).json()["items"]][:1]
    body = {"interviewers": ivs, "minutes": 30, "mode": "video", "slots": [_future(2, 5), _future(2, 8), _future(3, 6)]}
    assert client.post(f"/api/hire/apps/{aid}/schedule", json=body, headers=rao).status_code == 409
    aid, _ = _app(title, "shortlisted")
    assert client.post(f"/api/hire/apps/{aid}/schedule", json={**body, "slots": body["slots"][:2]}, headers=rao).status_code == 400
    past = (datetime.now(timezone.utc) - timedelta(days=1)).isoformat()
    assert client.post(f"/api/hire/apps/{aid}/schedule", json={**body, "slots": body["slots"][:2] + [past]}, headers=rao).status_code == 400
    assert client.post(f"/api/hire/apps/{aid}/schedule", json={**body, "interviewers": ["nobody"]}, headers=rao).status_code == 403
    assert client.post(f"/api/hire/apps/{aid}/schedule", json=body, headers=_tok("divya")).status_code == 403


def test_offer_accept_then_hire_and_decline():
    rao = _tok("rao")
    title = _j01_title()
    # panel applicant that is revealed and has a scorecard: offer, learner accepts, recruiter hires
    with db.conn() as c:
        rows = c.execute("SELECT a.id, a.learner_id FROM applications a JOIN jobs j ON j.id=a.job_id WHERE j.title=? AND a.stage='panel'",
                         (title,)).fetchall()
    aid, lid = rows[-1]["id"], rows[-1]["learner_id"]
    if not core.is_revealed(aid):
        assert client.post(f"/api/hire/apps/{aid}/reveal", json={"reason_code": "offer"}, headers=rao).status_code == 200
    ob = {"pay": "Rs 20,000 a month", "start_date": _future(30, 4)[:10], "location": "Hubballi", "reply_by": _future(5, 4)[:10], "note": "Welcome"}
    r = client.post(f"/api/hire/apps/{aid}/offer", json={**ob, "override": True, "reason": "Panel went well, scorecard pending"}, headers=rao)
    assert r.status_code == 200, r.text
    off = r.json()["offer"]
    assert r.json()["app"]["stage"] == "offer"
    ms = _msgs(aid)
    assert ms[-1]["template_key"] == "offer" and json.loads(ms[-1]["action_json"]) ["type"] == "answer_offer"
    assert sum(1 for m in ms if m["template_key"] in ("offer", "stage.offer") and m["at"] >= off["at"]) == 1
    # hire before accept: 409
    assert client.post(f"/api/hire/apps/{aid}/stage", json={"to": "hired"}, headers=rao).status_code == 409
    h = _account(lid)
    det = client.get(f"/api/hire/my/applications/{aid}", headers=h).json()
    assert det["next_action"]["type"] == "answer_offer" and det["offer"]["pay"] == "Rs 20,000 a month"
    r = client.post(f"/api/hire/my/offers/{off['id']}/answer", json={"accept": True}, headers=h)
    assert r.status_code == 200 and r.json()["status"] == "accepted"
    assert client.post(f"/api/hire/my/offers/{off['id']}/answer", json={"accept": False}, headers=h).status_code == 409
    r = client.post(f"/api/hire/apps/{aid}/stage", json={"to": "hired"}, headers=rao)
    assert r.status_code == 200 and r.json()["stage"] == "hired"
    # decline: a waiting offer of another applicant (make one when the seed has none left)
    with db.conn() as c:
        o = c.execute("SELECT o.id, a.id AS aid, a.learner_id FROM offers o JOIN applications a ON a.id=o.app_id "
                      "WHERE o.status='sent' AND a.stage='offer' AND a.learner_id<>'L031'").fetchone()
        cand = c.execute("SELECT a.id FROM applications a JOIN jobs j ON j.id=a.job_id WHERE j.title=? AND a.stage IN ('panel','shortlisted') "
                         "AND a.learner_id<>'L031' AND a.id<>? ORDER BY a.stage='panel' DESC", (title, aid)).fetchone()
    if o is None:
        a2 = cand["id"]
        if not core.is_revealed(a2):
            assert client.post(f"/api/hire/apps/{a2}/reveal", json={"reason_code": "offer"}, headers=rao).status_code == 200
        r = client.post(f"/api/hire/apps/{a2}/offer", json={**ob, "override": True, "reason": "Strong proof, panel waived"}, headers=rao)
        assert r.status_code == 200, r.text
        o = {"id": r.json()["offer"]["id"], "aid": a2, "learner_id": core.app_row(a2)["learner_id"]}
    h2 = _account(o["learner_id"])
    r = client.post(f"/api/hire/my/offers/{o['id']}/answer", json={"accept": False, "reason": "Too far from home"}, headers=h2)
    assert r.status_code == 200 and r.json()["status"] == "declined"
    assert core.app_row(o["aid"])["stage"] == "not_now"
    with db.conn() as c:
        ev = c.execute("SELECT reason_code FROM app_events WHERE app_id=? ORDER BY id DESC", (o["aid"],)).fetchone()
    assert ev["reason_code"] == "offer_declined"
    # another learner cannot answer someone else's offer
    with db.conn() as c:
        ao = c.execute("SELECT o.id FROM offers o JOIN applications a ON a.id=o.app_id WHERE a.learner_id<>'L032' ORDER BY o.status='sent' DESC").fetchone()
    assert client.post(f"/api/hire/my/offers/{ao['id']}/answer", json={"accept": True}, headers=_tok("imran")).status_code == 403


def test_offer_requires_reveal():
    rao = _tok("rao")
    title = _j01_title()
    with db.conn() as c:
        rows = c.execute("SELECT a.id FROM applications a JOIN jobs j ON j.id=a.job_id WHERE j.title=? AND a.stage='shortlisted'", (title,)).fetchall()
    blind = next(r["id"] for r in rows if not core.is_revealed(r["id"]))
    client.post(f"/api/hire/apps/{blind}/stage", json={"to": "panel"}, headers=rao)
    ob = {"pay": "Rs 20,000", "start_date": _future(30, 4)[:10], "reply_by": _future(5, 4)[:10]}
    r = client.post(f"/api/hire/apps/{blind}/offer", json={**ob, "override": True, "reason": "fast"}, headers=rao)
    assert r.status_code == 409


def test_invite_accept_creates_application_with_source_invite():
    with db.conn() as c:
        job = c.execute("SELECT id, title FROM jobs WHERE status='open' AND id NOT IN (SELECT job_id FROM applications WHERE learner_id='F003') "
                        "AND id IN (SELECT job_id FROM job_specs WHERE org_id='org_rao') LIMIT 1").fetchone()
        rao = c.execute("SELECT id FROM users WHERE handle='rao'").fetchone()["id"]
        c.execute("INSERT INTO invites(id,org_id,job_id,learner_id,by_user,note,status,at,answered_at) VALUES(?,?,?,?,?,?,?,?,?)",
                  ("inv_t1", "org_rao", job["id"], "F003", rao, "Your SQL proof fits", "sent", core.now(), None))
    from app import claims
    if not claims.latest_resume("F003"):
        claims.save_resume("F003", "Neha\nSKILLS\nExcel, SQL, data cleaning\nPROJECTS\nSales sheet clean up", use_ai=False)
    h = _tok("neha")
    lst = client.get("/api/hire/my/applications", headers=h).json()
    assert any(i["id"] == "inv_t1" for i in lst["invites"])
    r = client.post("/api/hire/my/invites/inv_t1/answer", json={"accept": True}, headers=h)
    assert r.status_code == 200, r.text
    aid = r.json()["application"]
    assert core.snapshot(aid)["source"] == "invite"
    assert client.post("/api/hire/my/invites/inv_t1/answer", json={"accept": True}, headers=h).status_code == 409
    assert client.post("/api/hire/my/invites/inv_t1/answer", json={"accept": True}, headers=_tok("asha")).status_code == 403


def test_inbox_read_reply_and_consents():
    h = _tok("asha")
    ib = client.get("/api/hire/my/inbox", headers=h).json()
    assert ib["items"] and ib["unread"] >= 1
    m = next(x for x in ib["items"] if not x["read"])
    assert client.post(f"/api/hire/my/messages/{m['id']}/read", headers=h).status_code == 200
    assert client.get("/api/hire/my/inbox", headers=h).json()["unread"] == ib["unread"] - 1
    with db.conn() as c:
        other = c.execute("SELECT id FROM messages WHERE learner_id<>'L031' LIMIT 1").fetchone()["id"]
    assert client.post(f"/api/hire/my/messages/{other}/read", headers=h).status_code == 403
    aid = next(x["app_id"] for x in ib["items"] if x["app_id"])
    r = client.post(f"/api/hire/my/applications/{aid}/reply", json={"body": "My number is 98450 12345, mail asha.k@example.in"}, headers=h)
    assert r.status_code == 200 and r.json()["items"][-1]["from"] == "learner"
    # while blind, the recruiter sees the reply with contact details hidden
    row = core.app_row(aid)
    th = client.get(f"/api/hire/apps/{aid}/messages", headers=_tok("rao")).json()
    last = [x for x in th["items"] if x["from"] == "learner"][-1]["body"]
    if not core.is_revealed(aid):
        assert "98450" not in last and "example.in" not in last
    assert row["learner_id"] not in json.dumps(th)
    c0 = client.get("/api/hire/my/consents", headers=h).json()
    assert {x["purpose"] for x in c0["items"]} >= {"discover", "contact_whatsapp"}
    r = client.post("/api/hire/my/consents", json={"purpose": "contact_whatsapp", "granted": False}, headers=h).json()
    assert next(x for x in r["items"] if x["purpose"] == "contact_whatsapp")["granted"] is False
    assert client.post("/api/hire/my/consents", json={"purpose": "sell_my_data", "granted": True}, headers=h).status_code == 400


def test_feed_next_action_cards():
    h = _tok("asha")
    d = client.get("/api/feed", headers=h).json()
    types = {(x.get("next_action") or {}).get("type") for x in d["invites"]}
    assert {"start_interview", "open_path"} <= types   # the interview invite and the "not now" with a path
