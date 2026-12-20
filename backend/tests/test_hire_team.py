"""Package D: scorecards (independent, locked on submit, roundup rules), comments with mentions, notifications, team."""
from fastapi.testclient import TestClient

from app import db, main, seed

client = TestClient(main.app)
T = {}


def setup_module():
    db.init_db()
    seed.run()


def _tok(h):
    if h not in T:
        r = client.post("/api/auth/login", json={"handle": h, "pin": "1234"}).json()
        T[h] = {"Authorization": "Bearer " + r["token"]}
    return T[h]


def _panel():
    """The three seeded panel applications of rao's J01, oldest first (seed order)."""
    with db.conn() as c:
        rows = [r["app_id"] for r in c.execute("SELECT app_id, MIN(created_at) AS t FROM scorecards "
                                                "GROUP BY app_id ORDER BY t")]
    out = []
    for aid in rows:
        with db.conn() as c:
            st = c.execute("SELECT stage FROM applications WHERE id=?", (aid,)).fetchone()["stage"]
            n = c.execute("SELECT COUNT(*) AS n FROM scorecards WHERE app_id=?", (aid,)).fetchone()["n"]
        if st == "panel" and n >= 2:
            out.append(aid)
    return out


def _uid(h):
    with db.conn() as c:
        return c.execute("SELECT id FROM users WHERE handle=?", (h,)).fetchone()["id"]


def _sc(aid, h):
    return client.get(f"/api/hire/apps/{aid}/scorecards", headers=_tok(h))


def _rate(aid, h, notes=True, rec="yes"):
    kit = client.get(f"/api/hire/apps/{aid}/kit", headers=_tok(h)).json()
    ratings = [{"skill_id": f["skill_id"], "rating": 3, "note": "Explained the task step by step with a real case." if notes else "ok"}
               for f in kit["focus"][:2]]
    return client.put(f"/api/hire/apps/{aid}/scorecards/mine", headers=_tok(h),
                      json={"ratings": ratings, "recommendation": rec, "notes": "", "submit": True})


def test_seed_shapes():
    p = _panel()
    assert len(p) == 3
    full = _sc(p[0], "rao").json()   # admin, all assigned are in -> roundup with a mixed skill
    assert full["all_in"] and full["roundup"] and full["roundup"]["mixed"] >= 1
    assert any(r["mixed"] for r in full["roundup"]["rows"])
    assert full["roundup"]["split"] is True


def test_independent_until_own_submit():
    p = _panel()
    aid = p[1]   # divya submitted; joseph has a draft; rao owes one
    before = _sc(aid, "joseph").json()
    assert before["others"] is None and before["roundup"] is None and before["can_see_others"] is False
    assert before["submitted_count"] == 1 and "Joseph" in before["pending"] and before["hidden_reason"] == "submit_first"
    assert "ratings" not in str(before["people"])   # names and status only, no content
    # evidence note is required on submit
    r = _rate(aid, "joseph", notes=False)
    assert r.status_code == 400
    assert _rate(aid, "joseph", rec="bad").status_code in (400, 422)
    r = _rate(aid, "joseph")
    assert r.status_code == 200
    after = r.json()
    assert after["mine"]["status"] == "submitted"
    assert [o["name"] for o in after["others"]] == ["Divya"]
    assert after["roundup"] is None            # rao still owes his, scorecards not closed
    # locked
    assert _rate(aid, "joseph").status_code == 409
    # rao (assigned, not submitted) still cannot see content until he submits or closes
    assert _sc(aid, "rao").json()["others"] is None
    r = client.post(f"/api/hire/apps/{aid}/scorecards/close", headers=_tok("rao"))
    assert r.status_code == 200 and r.json()["roundup"] and r.json()["closed"]
    with db.conn() as c:
        assert c.execute("SELECT 1 FROM audit_log WHERE app_id=? AND action='scorecard.close'", (aid,)).fetchone()
        assert not c.execute("SELECT 1 FROM audit_log WHERE app_id=? AND action='scorecard.submit' AND detail_json LIKE '%Explained%'",
                             (aid,)).fetchone()


def test_roundup_hidden_until_all_in():
    p = _panel()
    aid = p[2]   # joseph and divya assigned, nobody submitted
    assert _rate(aid, "divya").status_code == 200
    d = _sc(aid, "divya").json()
    assert d["others"] == [] and d["roundup"] is None and d["pending"] == ["Joseph"]
    rao = _sc(aid, "rao").json()   # admin, not assigned, not all in
    assert rao["others"] is None and rao["roundup"] is None and rao["can_close"] is True
    assert _rate(aid, "joseph").status_code == 200
    rao = _sc(aid, "rao").json()
    assert rao["all_in"] and rao["roundup"] and len(rao["others"]) == 2
    # admins were told everything is in
    with db.conn() as c:
        assert c.execute("SELECT 1 FROM notifications WHERE user_id=? AND kind='scorecards_complete' AND link LIKE ?",
                         (_uid("rao"), f"%{aid}%")).fetchone()


def test_assign_rules():
    p = _panel()
    j = client.post(f"/api/hire/apps/{p[0]}/scorecards/assign", headers=_tok("joseph"), json={"user_ids": [_uid("divya")]})
    assert j.status_code == 403
    bad = client.post(f"/api/hire/apps/{p[0]}/scorecards/assign", headers=_tok("rao"), json={"user_ids": [_uid("menon")]})
    assert bad.status_code == 400
    # an interviewer cannot open an application he is not on
    with db.conn() as c:
        other = c.execute("SELECT a.id FROM applications a WHERE a.stage='applied' AND a.id NOT IN (SELECT app_id FROM scorecards) "
                          "AND a.job_id IN (SELECT job_id FROM job_specs WHERE org_id='org_rao')").fetchone()["id"]
    assert client.get(f"/api/hire/apps/{other}/scorecards", headers=_tok("joseph")).status_code == 403
    assert client.get(f"/api/hire/apps/{other}/comments", headers=_tok("joseph")).status_code == 403
    r = client.post(f"/api/hire/apps/{other}/scorecards/assign", headers=_tok("rao"), json={"user_ids": [_uid("joseph")]})
    assert r.status_code == 200 and r.json()["assigned_count"] == 1
    assert client.get(f"/api/hire/apps/{other}/scorecards", headers=_tok("joseph")).status_code == 200
    with db.conn() as c:
        assert c.execute("SELECT 1 FROM notifications WHERE user_id=? AND kind='scorecard_request' AND link LIKE ?",
                         (_uid("joseph"), f"%{other}%")).fetchone()
    kit = client.get(f"/api/hire/apps/{other}/kit", headers=_tok("joseph")).json()
    assert 1 <= len(kit["focus"]) <= 4 and all(len(f["questions"]) == 2 for f in kit["focus"]) and set(kit["anchors"]) == {"1", "2", "3", "4"}


def test_comments_mentions_and_access():
    aid = _panel()[0]
    with db.conn() as c:
        before = {h: c.execute("SELECT COUNT(*) AS n FROM notifications WHERE user_id=? AND kind='mention'", (_uid(h),)).fetchone()["n"]
                  for h in ("divya", "joseph", "rao", "menon")}
    r = client.post(f"/api/hire/apps/{aid}/comments", headers=_tok("rao"), json={"body": "@divya please check the SQL answer. cc @menon"})
    assert r.status_code == 200
    last = r.json()["items"][-1]
    assert last["mentions"] == ["divya"] and last["mine"] is True
    with db.conn() as c:
        after = {h: c.execute("SELECT COUNT(*) AS n FROM notifications WHERE user_id=? AND kind='mention'", (_uid(h),)).fetchone()["n"]
                 for h in ("divya", "joseph", "rao", "menon")}
    assert after["divya"] == before["divya"] + 1
    assert after["joseph"] == before["joseph"] and after["rao"] == before["rao"] and after["menon"] == before["menon"]
    # learners and other orgs never read internal comments or scorecards
    assert client.get(f"/api/hire/apps/{aid}/comments", headers=_tok("asha")).status_code == 403
    assert client.get(f"/api/hire/apps/{aid}/comments", headers=_tok("menon")).status_code == 403
    assert client.get(f"/api/hire/apps/{aid}/scorecards", headers=_tok("menon")).status_code == 403
    assert client.get(f"/api/hire/apps/{aid}/comments").status_code == 401
    assert client.post(f"/api/hire/apps/{aid}/comments", headers=_tok("rao"), json={"body": ""}).status_code == 422
    # the learner's own application view carries none of it
    with db.conn() as c:
        lid = c.execute("SELECT learner_id FROM applications WHERE id=?", (aid,)).fetchone()["learner_id"]
        h = c.execute("SELECT handle FROM users WHERE learner_id=?", (lid,)).fetchone()
    if h:
        r = client.get(f"/api/applications/{aid}", headers=_tok(h["handle"]))
        assert "please check the SQL" not in r.text and "scorecard" not in r.text.lower()


def test_notifications_read():
    h = _tok("divya")
    d = client.get("/api/hire/notifications", headers=h).json()
    assert d["unread"] >= 1 and d["items"]
    first = next(x for x in d["items"] if not x["read"])
    # rao cannot mark divya's
    client.post("/api/hire/notifications/read", headers=_tok("rao"), json={"ids": [first["id"]]})
    assert client.get("/api/hire/notifications", headers=h).json()["unread"] == d["unread"]
    r = client.post("/api/hire/notifications/read", headers=h, json={"ids": [first["id"]]}).json()
    assert r["unread"] == d["unread"] - 1
    assert client.get("/api/hire/notifications?unread=1", headers=h).json()["items"][0]["id"] != first["id"]
    assert client.post("/api/hire/notifications/read", headers=h, json={}).json()["unread"] == 0
    assert client.get("/api/hire/me", headers=h).json()["counts"]["unread"] == 0


def test_team_admin_only():
    rao, divya = _tok("rao"), _tok("divya")
    s = client.get("/api/hire/team/summary", headers=rao).json()
    assert s["can_admin"] and {m["handle"] for m in s["items"]} >= {"rao", "divya", "joseph"}
    assert client.patch(f"/api/hire/team/{_uid('joseph')}", headers=divya, json={"team_role": "admin"}).status_code == 403
    assert client.patch(f"/api/hire/team/{_uid('rao')}", headers=rao, json={"team_role": "recruiter"}).status_code == 409
    assert client.patch(f"/api/hire/team/{_uid('joseph')}", headers=rao, json={"team_role": "boss"}).status_code == 400
    assert client.post("/api/hire/team", headers=rao, json={"handle": "shetty", "team_role": "recruiter"}).status_code == 409
    assert client.post("/api/hire/team", headers=rao, json={"handle": "nobody_here", "team_role": "recruiter"}).status_code == 404
    client.post("/api/auth/register", json={"role": "recruiter", "handle": "newhire_d", "pin": "1234", "display_name": "New"})
    r = client.post("/api/hire/team", headers=rao, json={"handle": "newhire_d", "team_role": "interviewer"})
    assert r.status_code == 200 and r.json()["team_role"] == "interviewer"
    me = client.get("/api/hire/me", headers=_tok("newhire_d")).json()
    assert me["org_id"] == "org_rao" and me["team_role"] == "interviewer"
    assert client.patch(f"/api/hire/team/{_uid('newhire_d')}", headers=rao, json={"team_role": "hiring_manager"}).json()["team_role"] == "hiring_manager"
