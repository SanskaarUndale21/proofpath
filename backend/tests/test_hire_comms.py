"""Package C, recruiter side: templates, messages (relationship rule, blind channels), reject with feedback, drafts."""
import json

from fastapi.testclient import TestClient

from app import db, main, seed
from app.hire import comms, core

from blind_util import assert_blind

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


def _apps(stage, org="org_rao", revealed=None):
    with db.conn() as c:
        rows = [dict(r) for r in c.execute("SELECT a.id, a.learner_id, a.job_id FROM applications a JOIN job_specs s ON s.job_id=a.job_id "
                                           "WHERE s.org_id=? AND a.stage=? AND s.status='open' ORDER BY a.id", (org, stage))]
    rows = [r for r in rows if r["learner_id"] not in ("L031", "F001")]
    if revealed is not None:
        rows = [r for r in rows if core.is_revealed(r["id"]) == revealed]
    return rows


def _msgs(aid):
    with db.conn() as c:
        return [dict(r) for r in c.execute("SELECT * FROM messages WHERE app_id=? AND channel='in_app' AND sender_kind<>'learner' ORDER BY id", (aid,))]


def test_templates_render_in_three_languages():
    v = {"org": "Rao Softworks", "job_title": "Junior developer", "slot_time": "23 Dec 2026, 3:00 pm IST", "link": "/l/x", "name": "Asha"}
    for key in ("slot_offer", "slot_confirmed", "reject_with_feedback", "offer", "ai_interview_invite"):
        for lang in ("en", "hi", "kn"):
            t, b = comms.render(key, lang, v)
            assert "{" not in t + b, (key, lang)
            assert "Rao Softworks" in t + b or "Junior developer" in t + b
            if key == "slot_confirmed":
                assert "23 Dec 2026" in t + b
    assert comms.render("slot_offer", "hi", v)[0] != comms.render("slot_offer", "en", v)[0]
    assert comms.render("slot_offer", "kn", v)[0] != comms.render("slot_offer", "en", v)[0]
    # hidden name: no dangling comma
    assert comms.render("reminder", "en", {**v, "name": ""})[1].startswith("Hello,")
    h = _tok("rao")
    items = client.get("/api/hire/templates", headers=h).json()["items"]
    assert {"invite_to_apply", "reject_with_feedback", "offer", "no_show_rebook", "integrity_explain"} <= {x["key"] for x in items}
    # an org copy wins, and can be reset
    r = client.put("/api/hire/templates/reminder", json={"lang": "en", "title": "Ping from {org}", "body": "Hello {first_name_or_alias}, please check {job_title}."}, headers=h)
    assert r.status_code == 200 and r.json()["langs"]["en"]["custom"]
    aid = _apps("review")[0]["id"]
    p = client.post("/api/hire/messages/preview", json={"template_key": "reminder", "lang": "en", "app_id": aid}, headers=h).json()
    assert p["title"] == "Ping from Rao Softworks (demo)" and "{" not in p["body"]
    assert_blind(p, _apps("review")[0]["learner_id"])
    ph = client.post("/api/hire/messages/preview", json={"template_key": "slot_offer", "lang": "hi", "app_id": aid}, headers=h).json()
    assert "समय" in ph["title"]
    client.put("/api/hire/templates/reminder", json={"lang": "en", "reset": True}, headers=h)
    assert client.put("/api/hire/templates/reminder", json={"lang": "en", "body": "x"}, headers=_tok("joseph")).status_code == 403


def test_messages_relationship_and_channels():
    h = _tok("rao")
    a = _apps("review")[0]
    before = len(_msgs(a["id"]))
    r = client.post("/api/hire/messages", json={"app_ids": [a["id"]], "template_key": "note", "body": "Please add your project link."}, headers=h)
    assert r.status_code == 200 and r.json()["sent"] == 1
    assert len(_msgs(a["id"])) == before + 1
    # no relationship: a learner who never applied, is in no pool, drive or invite of rao
    from app import data
    loner = next(l for l in sorted(data.learners()) if not comms.related("org_rao", l))
    al = core.alias("org_rao", loner)
    r = client.post("/api/hire/messages", json={"learner_aliases": [al], "template_key": "note", "body": "Hi"}, headers=h)
    assert r.status_code == 403
    # pool style: by alias within rao's org works for a related person; aliases are per org, so an alias issued
    # by the placement cell does not resolve for rao
    rel = core.alias("org_rao", a["learner_id"])
    r = client.post("/api/hire/messages", json={"learner_aliases": [rel], "template_key": "note", "body": "A new role fits you"}, headers=h)
    assert r.status_code == 200 and r.json()["sent"] == 1
    cell_only = core.alias("org_cell", loner)
    if cell_only != al:
        r = client.post("/api/hire/messages", json={"learner_aliases": [cell_only], "template_key": "note", "body": "Hi"}, headers=h)
        assert r.status_code in (403, 404)
    # another org's application
    other = _apps("applied", org="org_cell")[0]["id"]
    assert client.post("/api/hire/messages", json={"app_ids": [other], "template_key": "note", "body": "Hi"}, headers=h).status_code == 403
    # WhatsApp before reveal: 400; after reveal with opt in: deep link
    blind = _apps("review")[1]
    r = client.post("/api/hire/messages", json={"app_ids": [blind["id"]], "template_key": "reminder", "channel": "whatsapp"}, headers=h)
    assert r.status_code == 400
    rv = _apps("shortlisted", revealed=True)[0]
    core.set_consent(rv["learner_id"], "contact_whatsapp", True)
    r = client.post("/api/hire/messages", json={"app_ids": [rv["id"]], "template_key": "reminder", "channel": "whatsapp"}, headers=h)
    assert r.status_code == 200, r.text
    link = r.json()["results"][0]["deeplink"]
    assert link.startswith("https://wa.me/9190000") and "text=" in link
    with db.conn() as c:
        assert c.execute("SELECT status FROM messages WHERE app_id=? AND channel='whatsapp' ORDER BY id DESC", (rv["id"],)).fetchone()["status"] == "handed_off"
    # interviewers and hiring managers cannot message
    assert client.post("/api/hire/messages", json={"app_ids": [a["id"]], "template_key": "note", "body": "x y"}, headers=_tok("divya")).status_code == 403
    # thread for the recruiter is blind
    th = client.get(f"/api/hire/apps/{a['id']}/messages", headers=h).json()
    assert_blind(th, a["learner_id"])


def test_reject_draft_lists_gaps_and_path():
    h = _tok("rao")
    a = _apps("review")[2]
    d = client.post(f"/api/hire/apps/{a['id']}/reject/draft", json={"reason_code": "skill_level"}, headers=h).json()
    assert d["gaps"], "a review applicant has at least one unmet skill"
    for g in d["gaps"]:
        assert {"name", "have", "need"} <= set(g) and g["have"] < g["need"]
    assert d["path"] and all(p["minutes"] > 0 and p["title"] for p in d["path"])
    assert set(d["body"]) == {"en", "hi", "kn"} and all("{" not in b for b in d["body"].values())
    assert_blind(d, a["learner_id"])


def test_reject_rules_and_one_message():
    h = _tok("rao")
    a = _apps("review")[3]
    assert client.post(f"/api/hire/apps/{a['id']}/reject", json={"reason_code": ""}, headers=h).status_code == 400
    assert client.post(f"/api/hire/apps/{a['id']}/reject", json={"reason_code": "integrity"}, headers=h).status_code == 400
    assert client.post(f"/api/hire/apps/{a['id']}/reject", json={"reason_code": "other", "note": "no"}, headers=h).status_code == 400
    before = _msgs(a["id"])
    r = client.post(f"/api/hire/apps/{a['id']}/reject", json={"reason_code": "skill_level", "note": "Good effort", "reapply": True}, headers=h)
    assert r.status_code == 200, r.text
    assert r.json()["stage"] == "not_now"
    after = _msgs(a["id"])
    assert len(after) == len(before) + 1
    m = after[-1]
    assert m["template_key"] == "reject_with_feedback" and json.loads(m["action_json"])["type"] == "open_path"
    with db.conn() as c:
        rj = c.execute("SELECT * FROM rejections WHERE app_id=?", (a["id"],)).fetchone()
        fb = c.execute("SELECT * FROM feedback WHERE learner_id=? ORDER BY id DESC", (a["learner_id"],)).fetchone()
        au = c.execute("SELECT * FROM audit_log WHERE app_id=? AND action='app.reject'", (a["id"],)).fetchone()
    assert rj and json.loads(rj["path_json"]) and fb and fb["decision"] == "not_now" and au
    # already rejected: 409
    assert client.post(f"/api/hire/apps/{a['id']}/reject", json={"reason_code": "skill_level"}, headers=h).status_code == 409
    # integrity allowed once a flag is confirmed with a note
    b = _apps("review")[4]
    with db.conn() as c:
        c.execute("INSERT INTO flag_reviews(app_id,flag_key,status,note,by_user,at) VALUES(?,?,?,?,?,?)",
                  (b["id"], "iv:risk", "confirmed", "Answers read from another screen, checked twice", "u", core.now()))
    assert client.post(f"/api/hire/apps/{b['id']}/reject", json={"reason_code": "integrity"}, headers=h).status_code == 200
    # hiring manager cannot reject
    c_ = _apps("applied")[0]
    assert client.post(f"/api/hire/apps/{c_['id']}/reject", json={"reason_code": "skill_level"}, headers=_tok("divya")).status_code == 403


def test_every_recruiter_move_sends_exactly_one_message():
    h = _tok("rao")
    a = _apps("applied")[1]
    for to, act in (("review", None), ("interview", "start_interview")):
        n = len(_msgs(a["id"]))
        assert client.post(f"/api/hire/apps/{a['id']}/stage", json={"to": to}, headers=h).status_code == 200
        ms = _msgs(a["id"])
        assert len(ms) == n + 1 and ms[-1]["template_key"] == "stage." + to
        assert (json.loads(ms[-1]["action_json"] or "{}").get("type")) == act
    # bulk reject: per item results
    xs = [x["id"] for x in _apps("applied")[2:4]] + [a["id"]]
    r = client.post("/api/hire/reject", json={"app_ids": xs + ["app_missing"], "reason_code": "stronger"}, headers=h).json()
    assert r["done"] == 3 and any(not x["ok"] for x in r["results"])
    for aid in xs:
        assert sum(1 for m in _msgs(aid) if m["template_key"] == "reject_with_feedback") == 1


def test_learner_sees_rejection_with_feedback_in_own_language():
    with db.conn() as c:
        rid = c.execute("SELECT r.app_id FROM rejections r JOIN applications a ON a.id=r.app_id WHERE a.learner_id='L031'").fetchone()
    assert rid, "seed wrote asha's rejection with feedback"
    h = _tok("asha")
    d = client.get(f"/api/hire/my/applications/{rid['app_id']}", headers=h).json()
    assert d["feedback"]["gaps"] and d["feedback"]["path"] and d["feedback"]["note"]
    assert "by_user" not in json.dumps(d)
