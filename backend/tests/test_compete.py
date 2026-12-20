"""Journey stepper gating, weekly leagues, XP anti-gaming, proven-skill rank (flagged evidence excluded), privacy."""
from datetime import datetime, timedelta, timezone

from fastapi.testclient import TestClient

from app import compete, db, main, seed, stages, xp

client = TestClient(main.app)
_H = {}


def setup_module():
    db.init_db()
    seed.run()


def teardown_module():
    """Leave no trace on boards other test modules read: synthetic league learners go, test users hide."""
    with db.conn() as c:
        c.execute("DELETE FROM learners WHERE id LIKE 'LG%' OR id LIKE 'SG%'")
        c.execute("DELETE FROM league_members WHERE learner_id LIKE 'LG%' OR learner_id LIKE 'SG%'")
    for lid in _H:
        compete.set_settings(lid, {"hidden": True})


def _new(handle, role="J06"):
    r = client.post("/api/auth/register", json={"role": "learner", "handle": handle, "pin": "4321",
                                                 "display_name": "Test Person", "lang": "en", "target_role": role}).json()
    lid = r["user"]["learner_id"]
    _H[lid] = {"Authorization": "Bearer " + r["token"]}
    return _H[lid], lid


def _ev(lid, sid, level, source="items", detail=None, at=None):
    with db.conn() as c:
        c.execute("INSERT INTO evidence(learner_id,skill_id,source,level,detail_json,created_at) VALUES(?,?,?,?,?,?)",
                  (lid, sid, source, level, db.dumps(detail or {"text": "test"}), at or db.now()))


def _xp(lid, n, at):
    with db.conn() as c:
        c.execute("INSERT INTO xp_events(learner_id,kind,ref,xp,created_at) VALUES(?,?,?,?,?)", (lid, "lesson", f"t:{at}:{n}", n, at))


# ---------------------------------------------------------------- journey
def test_journey_gating_checkpoint_and_ready_job():
    h, lid = _new("jr_gate")
    j = client.get("/api/journey", headers=h).json()
    ids = [s["id"] for s in j["stages"]]
    assert ids == ["learn", "prove", "interview", "apply", "hired"]
    st = {s["id"]: s for s in j["stages"]}
    assert st["interview"]["status"] == "locked"          # nothing proven: checkpoint not passed
    assert st["hired"]["status"] == "locked"
    assert j["next"]["href"].startswith("/l/")
    # prove every required skill of the role: interview unlocks, matched jobs become ready, one notification each
    from app import data
    for r in data.roles()["J06"]["required_skills"]:
        _ev(lid, r["skill_id"], r["min_level"], source="task")
    j = client.get("/api/journey", headers=h).json()
    st = {s["id"]: s for s in j["stages"]}
    assert st["prove"]["pct"] == 100 and st["prove"]["status"] == "done"
    assert st["interview"]["status"] != "locked"
    if j["ready_jobs"]:
        assert j["notified"]                                 # "You are ready for X" sent once
        again = stages.journey(lid)
        assert again["notified"] == []                       # never twice for the same job


def test_journey_flagged_evidence_does_not_pass_gate():
    h, lid = _new("jr_flag")
    from app import data
    for r in data.roles()["J06"]["required_skills"]:
        _ev(lid, r["skill_id"], r["min_level"], source="interview", detail={"text": "x", "proctor": {"risk": "high"}})
    st = {s["id"]: s for s in client.get("/api/journey", headers=h).json()["stages"]}
    assert st["prove"]["pct"] == 0 and st["interview"]["status"] == "locked"


def test_recruiter_invite_skips_interview_gate():
    h, lid = _new("jr_invite")
    with db.conn() as c:
        c.execute("INSERT INTO invites(id,org_id,job_id,learner_id,by_user,note,status,at) VALUES(?,?,?,?,?,?,?,?)",
                  ("inv_test1", "org_x", "job_x", lid, "u", "", "sent", db.now()))
    j = stages.journey(lid, notify_ready=False)
    st = {s["id"]: s for s in j["stages"]}
    assert st["interview"]["status"] != "locked"
    assert j["next"]["kind"] == "apply_invite"


# ---------------------------------------------------------------- leagues
def test_league_promotion_and_demotion():
    week = "2026-11-02"
    s, _ = compete._week_bounds(week)
    ids = [f"LG{i:02d}" for i in range(20)]
    with db.conn() as c:
        for i, k in enumerate(ids):
            c.execute("INSERT INTO learners(id,display_name,lang,target_role,is_mock,meta_json,created_at) VALUES(?,?,?,?,?,?,?)",
                      (k, f"League {i}", "en", "J06", 1, "{}", db.now()))
            compete._set_division(c, k, 2)
            c.execute("INSERT INTO league_members(week, learner_id, division, grp) VALUES(?,?,?,?)", (week, k, 2, "g-test"))
        c.execute("INSERT INTO league_weeks(week, assigned_at) VALUES(?,?)", (week, db.now()))
    for i, k in enumerate(ids):
        _xp(k, 500 - i * 20, s.replace("00:00:00.000", "10:00:00.000"))
    out = compete.finalize(week, notify_users=False)
    assert out["promoted"] == 5 and out["demoted"] == 5
    with db.conn() as c:
        res = {r["learner_id"]: dict(r) for r in c.execute("SELECT * FROM league_members WHERE week=?", (week,))}
        div = {r["learner_id"]: r["division"] for r in c.execute("SELECT learner_id, division FROM league_state")}
    assert [res[k]["result"] for k in ids[:5]] == ["promoted"] * 5
    assert [res[k]["result"] for k in ids[-5:]] == ["demoted"] * 5
    assert div[ids[0]] == 3 and div[ids[-1]] == 1 and div[ids[10]] == 2
    assert compete.finalize(week)["skipped"]                 # idempotent
    assert any(b["kind"] == "first" for b in compete._badges(ids[0]))


def test_small_group_never_demotes_and_zero_xp_never_promotes():
    week = "2026-11-09"
    ids = [f"SG{i}" for i in range(6)]
    with db.conn() as c:
        for k in ids:
            c.execute("INSERT INTO learners(id,display_name,lang,target_role,is_mock,meta_json,created_at) VALUES(?,?,?,?,?,?,?)",
                      (k, "Small", "en", "J06", 1, "{}", db.now()))
            compete._set_division(c, k, 1)
            c.execute("INSERT INTO league_members(week, learner_id, division, grp) VALUES(?,?,?,?)", (week, k, 1, "g-small"))
    out = compete.finalize(week, notify_users=False)
    assert out["promoted"] == 0 and out["demoted"] == 0


def test_weekly_reset_endpoint_needs_admin_and_cron_runs_it(monkeypatch):
    assert client.post("/api/rank/weekly-reset").status_code == 403
    monkeypatch.setenv("ADMIN_KEY", "k1")
    r = client.post("/api/rank/weekly-reset", headers={"x-admin-key": "k1"})
    assert r.status_code == 200 and r.json()["week"] == compete.week_key()
    r = client.post("/api/legal/cron", headers={"x-admin-key": "k1"})
    assert r.status_code == 200 and "leagues" in r.json()


def test_league_view_for_demo_learner():
    h = {"Authorization": "Bearer " + client.post("/api/auth/login", json={"handle": "asha", "pin": "1234"}).json()["token"]}
    lg = client.get("/api/rank/league", headers=h).json()
    assert lg["division_name"] in compete.DIVISIONS and lg["rows"]
    assert sum(1 for r in lg["rows"] if r["you"]) == 1
    assert len(lg["rows"]) <= compete.GROUP_SIZE + 5
    assert all("lid" not in r and "name" not in r for r in lg["rows"])


# ---------------------------------------------------------------- XP anti-gaming
def test_daily_cap_per_activity_type():
    _, lid = _new("xp_cap")
    got = sum(xp.award(lid, "read", f"r{i}", 10) for i in range(20))
    assert got - (xp.GOAL_BONUS if got > xp.DAILY_CAP["read"] else 0) <= xp.DAILY_CAP["read"]
    assert xp.award(lid, "read", "r-more", 10) == 0


def test_repeated_and_easy_items_diminish():
    _, lid = _new("xp_easy")
    first = xp.award(lid, "item", "s1:I001#0", 20)
    again = xp.award(lid, "item", "s2:I001#0", 20)          # same item again in another session today
    assert first == 20 or first == 20 + xp.GOAL_BONUS
    assert again < 20
    _, lid2 = _new("xp_easy2")
    pays = [xp.award(lid2, "item", f"s:E{i}#0", 10) for i in range(xp.EASY_FREE + 12)]
    plain = [p if p <= 10 else p - xp.GOAL_BONUS for p in pays]
    assert plain[0] == 10 and plain[-1] < 10                # easy items past the free number pay less


def test_rate_limit():
    _, lid = _new("xp_rate")
    with db.conn() as c:
        c.executemany("INSERT INTO xp_events(learner_id,kind,ref,xp,created_at) VALUES(?,?,?,?,?)",
                      [(lid, "video", f"v{i}", 1, db.now()) for i in range(xp.RATE_PER_MIN)])
    assert xp.award(lid, "lesson", "after-burst", 10) == 0


# ---------------------------------------------------------------- proven skill rank
def test_skill_rank_excludes_flagged_until_reviewed_and_ignores_xp():
    h, lid = _new("sk_flag")
    base = client.get("/api/rank/board?board=global&period=all&metric=proof", headers=h).json()["you"]["score"]
    _ev(lid, "S24", 3, source="interview", detail={"text": "x", "proctor": {"risk": "high"}})
    assert client.get("/api/rank/board?board=global&period=all&metric=proof", headers=h).json()["you"]["score"] == base
    _ev(lid, "S16", 3, source="technical", detail={"text": "x", "proctor": {"risk": "review"}, "review": "cleared"})
    after = client.get("/api/rank/board?board=global&period=all&metric=proof", headers=h).json()["you"]["score"]
    assert after == base + compete.LEVEL_PTS[3] + compete.TECH_PTS
    for i in range(5):                                         # lots of XP does not move the skill rank
        xp.award(lid, "lesson", f"x{i}", 10)
    assert client.get("/api/rank/board?board=global&period=all&metric=proof", headers=h).json()["you"]["score"] == after
    eff = client.get("/api/rank/board?board=global&period=all&metric=effort", headers=h).json()["you"]["score"]
    assert eff > 0


# ---------------------------------------------------------------- privacy
def test_hidden_learner_is_on_no_board_and_no_league():
    h, lid = _new("pv_hide")
    _ev(lid, "S24", 4, source="task")
    client.put("/api/rank/settings", json={"hidden": True, "city": "Hubballi"}, headers=h)
    h2, lid2 = _new("pv_view")
    client.put("/api/rank/settings", json={"city": "Hubballi"}, headers=h2)
    b = client.get("/api/rank/board?board=global&period=all&metric=proof&limit=500", headers=h2).json()
    assert not any(r["label"] in ("@pv_hide",) for r in b["rows"])
    own = client.get("/api/rank/board?board=global&period=all&metric=proof", headers=h).json()
    assert own["you"]["hidden"] and own["you"]["score"] > 0     # they still see their own number
    lg = client.get("/api/rank/league", headers=h).json()
    assert lg["hidden"] and lg["rows"] == []
    with db.conn() as c:
        assert not c.execute("SELECT 1 FROM league_members WHERE learner_id=? AND week=?", (lid, compete.week_key())).fetchone()


def test_min_group_size_and_needs_setting():
    h, lid = _new("pv_small")
    b = client.get("/api/rank/board?board=college&period=all&metric=proof", headers=h).json()
    assert b["need"] == "college" and b["rows"] == []
    client.put("/api/rank/settings", json={"institution": "Tiny Unique Institute"}, headers=h)
    b = client.get("/api/rank/board?board=college&period=all&metric=effort", headers=h).json()
    assert b["too_small"] and b["rows"] == [] and b["total"] is None
    b = client.get("/api/rank/board?board=friends&period=all&metric=effort", headers=h).json()
    assert b["need"] == "follow"


def test_names_default_to_handle_or_initials_and_follow():
    h, lid = _new("pv_names")
    b = client.get("/api/rank/board?board=global&period=all&metric=effort&limit=200", headers=h).json()
    for r in b["rows"]:
        assert r["label"] == "You" or r["label"].startswith("@") or "." in r["label"]
    assert client.post("/api/rank/follow", json={"handle": "nobody_here_x"}, headers=h).status_code == 404
    assert client.post("/api/rank/follow", json={"handle": "pv_names"}, headers=h).status_code == 400
    f = client.post("/api/rank/follow", json={"handle": "asha"}, headers=h).json()
    assert any(x["handle"] == "asha" for x in f["following"])
    assert client.put("/api/rank/settings", json={"name_mode": "bad"}, headers=h).status_code == 400


def test_recruiter_top_proven_filter_is_opt_in_and_blind():
    rh = {"Authorization": "Bearer " + client.post("/api/auth/login", json={"handle": "rao", "pin": "1234"}).json()["token"]}
    top = compete.top_proven("S01")
    ps = compete.people()
    assert all(ps[t["lid"]]["spotlight"] for t in top)
    r = client.get("/api/hire/talent/spotlight", headers=rh)
    assert r.status_code == 200
    body = r.text
    assert all(t["lid"] not in body for t in top)              # blind: no learner ids
    s = client.post("/api/hire/talent/search", json={"top_skill": "S01"}, headers=rh)
    assert s.status_code == 200
    assert len(s.json()["items"]) <= max(1, len(top))
    assert client.get("/api/hire/talent/spotlight?skill=S01", headers=rh).status_code == 200


def test_period_boards_and_arrows():
    h, lid = _new("pd_arrows")
    old = (datetime.now(timezone.utc) - timedelta(days=40)).strftime("%Y-%m-%dT%H:%M:%S.000Z")
    _ev(lid, "S24", 2, source="task", at=old)
    allb = client.get("/api/rank/board?board=global&period=all&metric=proof", headers=h).json()["you"]["score"]
    month = client.get("/api/rank/board?board=global&period=month&metric=proof", headers=h).json()["you"]["score"]
    assert allb >= compete.LEVEL_PTS[2] and month == 0           # old proof is not this month's proof
    for p in ("week", "month", "all"):
        b = client.get(f"/api/rank/board?board=track&period={p}&metric=effort", headers=h).json()
        assert all("move" in r for r in b["rows"])
    assert client.get("/api/rank/board?board=nope", headers=h).status_code == 400
