"""Social feed: posts, comments with one level of replies, reactions, follows, saves, opt-in proof posts, report and hide,
the moderation flag, ranking and pagination, job posts kept in step with jobs, privacy of the author card."""
from fastapi.testclient import TestClient

from app import db, main, seed, social

client = TestClient(main.app)


def setup_module():
    db.init_db()
    seed.run()


def _login(handle, pin="1234"):
    r = client.post("/api/auth/login", json={"handle": handle, "pin": pin}).json()
    return {"Authorization": "Bearer " + r["token"]}, r["user"]


def _new(handle, role="J06"):
    r = client.post("/api/auth/register", json={"role": "learner", "handle": handle, "pin": "4321", "display_name": "Test Person",
                                                 "lang": "en", "target_role": role}).json()
    return {"Authorization": "Bearer " + r["token"]}, r["user"]


def _post(h, body, **kw):
    r = client.post("/api/social/posts", json={"body": body, **kw}, headers=h)
    assert r.status_code == 200, r.text
    return r.json()


def test_seeded_feed_is_alive_and_mixed():
    h, _ = _login("asha")
    seen, cur = [], 0
    while cur is not None and len(seen) < 80:
        r = client.get(f"/api/social/feed?cursor={cur}&limit=8", headers=h).json()
        assert len(r["items"]) <= 8
        seen += r["items"]
        cur = r["next"]
    kinds = {p["kind"] for p in seen}
    assert {"post", "proof", "company", "institution", "job", "tip"} <= kinds | {"internship"}
    assert len(seen) >= 35
    assert len({p["id"] for p in seen}) == len(seen)          # pages never repeat a post
    job = next(p for p in seen if p["kind"] in ("job", "internship"))
    assert "readiness" in job["job"] and 0 <= job["job"]["readiness"]["pct"] <= 100
    proof = next(p for p in seen if p["kind"] == "proof")
    assert proof["proof"]["code"] and proof["proof"]["event"]
    assert any(p["comments"] > 0 for p in seen) and any(p["reaction_total"] > 0 for p in seen)


def test_post_comment_reply_and_react():
    h, _ = _new("soc_poster")
    p = _post(h, "Built my first API today with @asha's tip", tags=["S08", "S01", "BAD"])
    assert p["kind"] == "post" and [t["skill_id"] for t in p["tags"]] == ["S08", "S01"]
    assert "asha" in p["mentions"]
    h2, _ = _new("soc_friend")
    c = client.post(f"/api/social/posts/{p['id']}/comments", json={"body": "Nice"}, headers=h2).json()
    top = c["items"][0]
    r = client.post(f"/api/social/posts/{p['id']}/comments", json={"body": "Thanks", "parent_id": top["id"]}, headers=h).json()
    reply = r["items"][0]["replies"][0]
    # a reply to a reply joins the same thread (one level only)
    r = client.post(f"/api/social/posts/{p['id']}/comments", json={"body": "Again", "parent_id": reply["id"]}, headers=h2).json()
    assert len(r["items"]) == 1 and len(r["items"][0]["replies"]) == 2 and r["total"] == 3
    x = client.post(f"/api/social/posts/{p['id']}/react", json={"kind": "celebrate"}, headers=h2).json()
    assert x["reactions"] == {"celebrate": 1} and x["reacted"] == "celebrate"
    x = client.post(f"/api/social/posts/{p['id']}/react", json={"kind": "insightful"}, headers=h2).json()
    assert x["reactions"] == {"insightful": 1}                # one reaction per person: switching replaces it
    x = client.post(f"/api/social/posts/{p['id']}/react", json={"kind": "insightful"}, headers=h2).json()
    assert x["reactions"] == {} and x["reacted"] is None       # same kind again takes it back
    assert client.post(f"/api/social/posts/{p['id']}/react", json={"kind": "angry"}, headers=h2).status_code == 400
    assert client.delete(f"/api/social/posts/{p['id']}", headers=h2).status_code == 403
    assert client.delete(f"/api/social/posts/{p['id']}", headers=h).json()["ok"]
    assert client.get(f"/api/social/posts/{p['id']}", headers=h).status_code == 404


def test_post_needs_content_and_link_preview():
    h, _ = _new("soc_links")
    assert client.post("/api/social/posts", json={"body": "  "}, headers=h).status_code == 400
    p = _post(h, "My repo", link="github.com/someone/shop-billing")
    assert p["link"]["kind"] == "github" and p["link"]["repo"] == "shop-billing"
    assert p["verify_project"] == {"state": None}               # the author is offered "Verify this project"
    d = client.post("/api/social/preview", json={"url": "https://my-demo.vercel.app/app"}, headers=h).json()
    assert d["kind"] == "demo" and d["host"] == "my-demo.vercel.app"
    assert client.post("/api/social/preview", json={"url": "not a link"}, headers=h).status_code == 400
    assert client.post("/api/social/posts", json={"body": "x"}).status_code == 401


def test_follow_people_and_orgs_and_ranking():
    h, u = _new("soc_ranker")
    other, _ = _new("soc_author")
    old = _post(other, "Followed author post")
    with db.conn() as c:   # make it a day old: a fresh unfollowed post would otherwise win on recency
        c.execute("UPDATE social_posts SET created_at=? WHERE id=?", (social._shift(db.now(), -1), old["id"]))
    def pos():
        items, cur = [], 0
        while cur is not None:
            r = client.get(f"/api/social/feed?cursor={cur}&limit=20", headers=h).json()
            items += r["items"]
            cur = r["next"]
        return [p["id"] for p in items].index(old["id"])
    before = pos()
    assert client.post("/api/social/follow", json={"handle": "soc_author"}, headers=h).json()["following"]
    after = pos()
    assert after < before                                         # following lifts a post
    me = client.get("/api/social/me", headers=h).json()
    assert me["following"] == 1
    assert client.post("/api/social/follow", json={"handle": "soc_ranker"}, headers=h).status_code == 400
    assert client.post("/api/social/follow", json={"handle": "nobody_here_x"}, headers=h).status_code == 404
    assert client.post("/api/social/follow", json={"org_id": "org_rao"}, headers=h).json()["kind"] == "org"
    f = client.get("/api/social/feed?limit=20", headers=h).json()["items"]
    assert all(p["following"] for p in f if p["org"] and p["org"]["org_id"] == "org_rao")
    # latest is newest first
    lt = client.get("/api/social/feed?mode=latest&limit=20", headers=h).json()["items"]
    assert [p["created_at"] for p in lt] == sorted((p["created_at"] for p in lt), reverse=True)
    # skill relevance: a post tagged with the viewer's role skills ranks above the same post untagged
    a = _post(other, "Tagged", tags=["S24", "S23"])
    b = _post(other, "Untagged")
    with db.conn() as c:
        c.execute("UPDATE social_posts SET created_at=? WHERE id IN (?,?)", (social._shift(db.now(), -2), a["id"], b["id"]))
    client.post("/api/social/follow", json={"handle": "soc_author", "on": False}, headers=h)
    items, cur = [], 0
    while cur is not None:
        r = client.get(f"/api/social/feed?cursor={cur}&limit=20", headers=h).json()
        items += [p["id"] for p in r["items"]]
        cur = r["next"]
    assert items.index(a["id"]) < items.index(b["id"])


def test_save_hide_and_author_filter():
    h, _ = _new("soc_saver")
    p = _post(h, "Save me")
    assert client.post(f"/api/social/posts/{p['id']}/save", headers=h).json()["saved"]
    s = client.get("/api/social/feed?saved=1", headers=h).json()["items"]
    assert [x["id"] for x in s] == [p["id"]]
    assert client.get("/api/social/feed?saved=1").status_code == 401
    mine = client.get("/api/social/feed?author=soc_saver", headers=h).json()["items"]
    assert [x["id"] for x in mine] == [p["id"]]
    h2, _ = _new("soc_hider")
    client.post(f"/api/social/posts/{p['id']}/hide", headers=h2)
    ids = [x["id"] for x in client.get("/api/social/feed?author=soc_saver", headers=h2).json()["items"]]
    assert p["id"] not in ids


def test_report_holds_post_and_operator_decides():
    h, _ = _new("soc_spammer")
    p = _post(h, "Buy followers cheap")
    for i in range(social.HOLD_AT):
        hr, _ = _new(f"soc_rep{i}")
        r = client.post("/api/social/report", json={"post_id": p["id"], "reason": "spam"}, headers=hr).json()
        assert r["ok"]
        assert p["id"] not in [x["id"] for x in client.get("/api/social/feed?author=soc_spammer", headers=hr).json()["items"]]
    assert client.post("/api/social/report", json={"post_id": p["id"], "reason": "nope"}, headers=hr).status_code == 400
    # held: gone for everyone else, still visible to the author (marked held)
    hv, _ = _new("soc_viewer")
    assert client.get(f"/api/social/posts/{p['id']}", headers=hv).status_code == 404
    assert client.get(f"/api/social/posts/{p['id']}", headers=h).json()["held"]
    # moderation is a backend flag: the open report queue lists it, an operator decision removes it
    g = next(x for x in social.report_queue()["items"] if x["post_id"] == p["id"])
    assert g["count"] == social.HOLD_AT and g["held"]
    assert social.resolve(g["id"], "remove", "ops")["ok"]
    assert client.get(f"/api/social/posts/{p['id']}", headers=h).status_code == 404
    assert all(x["post_id"] != p["id"] for x in social.report_queue()["items"])
    assert client.get("/api/admin/social/reports", headers=hv).status_code == 404   # no admin UI or route


def test_report_comment_and_keep():
    h, _ = _new("soc_c_author")
    p = _post(h, "Hello")
    h2, _ = _new("soc_c_rude")
    c = client.post(f"/api/social/posts/{p['id']}/comments", json={"body": "rude words"}, headers=h2).json()["items"][0]
    client.post("/api/social/report", json={"comment_id": c["id"], "reason": "abuse"}, headers=h)
    g = next(x for x in social.report_queue()["items"] if x["comment_id"] == c["id"])
    assert g["target"] == "comment"
    social.resolve(g["id"], "remove", "ops")
    assert client.get(f"/api/social/posts/{p['id']}/comments", headers=h).json()["total"] == 0


def test_proof_posts_only_with_opt_in_and_never_marks():
    h, u = _new("soc_prover")
    lid = u["learner_id"]
    with db.conn() as c:
        c.execute("INSERT INTO evidence(learner_id,skill_id,source,level,detail_json,created_at) VALUES(?,?,?,?,?,?)",
                  (lid, "S24", "task", 2, db.dumps({"text": "task"}), db.now()))
        c.execute("INSERT INTO evidence(learner_id,skill_id,source,level,detail_json,created_at) VALUES(?,?,?,?,?,?)",
                  (lid, "S23", "items", 3, db.dumps({"text": "x", "proctor": {"risk": "high"}}), db.now()))   # flagged: never shared
    mine = lambda: [p for p in client.get("/api/social/feed?author=soc_prover", headers=h).json()["items"] if p["kind"] == "proof"]
    assert mine() == []                                             # off by default
    s = client.put("/api/social/me", json={"auto_proof": True, "auto_kinds": {"credential": False}}, headers=h).json()
    assert s["auto_proof"] and not s["auto_kinds"]["credential"]
    got = mine()
    assert len(got) == 1 and got[0]["proof"]["skill_id"] == "S24" and got[0]["proof"]["level"] == 2
    blob = str(got[0]).lower()
    assert "marks" not in blob and "college" not in blob and "tier" not in blob and lid.lower() not in blob
    # idempotent, and a deleted proof post is never made again
    assert social.sync_proof(u["id"], lid) == []
    client.delete(f"/api/social/posts/{got[0]['id']}", headers=h)
    assert social.sync_proof(u["id"], lid) == [] and mine() == []
    # a new higher level is a new event; turning it off stops new posts
    with db.conn() as c:
        c.execute("INSERT INTO evidence(learner_id,skill_id,source,level,detail_json,created_at) VALUES(?,?,?,?,?,?)",
                  (lid, "S24", "interview", 3, db.dumps({"text": "iv"}), db.now()))
    client.put("/api/social/me", json={"auto_proof": False}, headers=h)
    assert social.sync_proof(u["id"], lid) == []
    client.put("/api/social/me", json={"auto_proof": True}, headers=h)
    assert [p["proof"]["level"] for p in mine()] == [3]


def test_identity_handle_by_default_name_by_choice():
    h, u = _new("soc_named")
    p = _post(h, "Hi")
    assert p["author"]["label"] == "@soc_named" and "learner_id" not in p["author"]
    client.put("/api/social/me", json={"show_name": True, "headline": "Support learner"}, headers=h)
    p = client.get(f"/api/social/posts/{p['id']}", headers=h).json()
    assert p["author"]["label"] == "Test Person" and p["author"]["headline"] == "Support learner"


def test_recruiter_posts_as_company_and_jobs_follow_the_jobs_table():
    h, _ = _login("rao")
    p = _post(h, "We are hiring testers next month")
    assert p["kind"] == "company" and p["org"]["org_id"] == "org_rao"
    hm, _ = _login("menon")
    assert _post(hm, "Drive on Friday")["kind"] == "institution"
    side = client.get("/api/social/side", headers=h).json()
    assert side["me"]["org"]["org_id"] == "org_rao" and side["leaderboard"] is None
    # a new job shows up as a job post; closing it takes it out
    from app import jobs
    with db.conn() as c:
        rao = dict(c.execute("SELECT * FROM users WHERE handle='rao'").fetchone())
    j = jobs.create_job(rao, "Feed test job", "J04")
    social.sync_jobs(force=True)
    jp = client.get("/api/social/feed?kind=job&mode=latest&limit=20", headers=h).json()["items"]
    mine = next(x for x in jp if x["job"] and x["job"]["id"] == j["id"])
    assert mine["job"]["own"]
    with db.conn() as c:
        c.execute("UPDATE jobs SET status='closed' WHERE id=?", (j["id"],))
    social.sync_jobs(force=True)
    jp = client.get("/api/social/feed?kind=job&mode=latest&limit=20", headers=h).json()["items"]
    assert all(x["job"]["id"] != j["id"] for x in jp if x["job"])


def test_side_panels_for_learner():
    h, _ = _login("asha")
    s = client.get("/api/social/side", headers=h).json()
    assert s["me"]["author"]["handle"] == "asha" and s["me"]["proof_score"] >= 0
    assert s["me"]["verify_code"] and len(s["me"]["verify_code"]) == 9
    assert len(s["jobs"]) <= 3 and all(0 <= j["pct"] <= 100 for j in s["jobs"])
    assert s["leaderboard"] is None or len(s["leaderboard"]["rows"]) <= 5
    assert s["suggestions"]["people"] or s["suggestions"]["orgs"]
    assert all(x.get("handle") != "asha" for x in s["suggestions"]["people"])
    assert isinstance(s["attention"], list)
    anon = client.get("/api/social/side").json()
    assert "me" not in anon and "suggestions" in anon
