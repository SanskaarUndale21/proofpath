"""AI coach feedback: offline fallback text, citations on every claim, ranked actions, owner-only access, cache."""
from fastapi.testclient import TestClient

from app import coach, config, db, feedback, main, seed

client = TestClient(main.app)


def setup_module():
    db.init_db()
    seed.run()


_H = {}


def _new(handle, role="J06"):
    r = client.post("/api/auth/register", json={"role": "learner", "handle": handle, "pin": "4321",
                                                 "display_name": "Tester", "lang": "en", "target_role": role}).json()
    _H[r["user"]["learner_id"]] = {"Authorization": "Bearer " + r["token"]}
    return _H[r["user"]["learner_id"]], r["user"]["learner_id"]


def _interview(lid, answers):
    iv = client.post("/api/interview/start", json={"learner_id": lid, "lang": "en", "length": "short"}, headers=_H[lid]).json()
    for a in answers:
        r = client.post(f"/api/interview/{iv['interview_id']}/answer", json={"text": a}, headers=_H[lid]).json()
        if r["done"]:
            break
    client.post(f"/api/interview/{iv['interview_id']}/finish", headers=_H[lid])
    return iv["interview_id"]


def _cites(obj):
    """Every cite entry in the report, anywhere."""
    out = []
    if isinstance(obj, dict):
        for k, v in obj.items():
            if k == "cite":
                out += v if isinstance(v, list) else [v]
            else:
                out += _cites(v)
    elif isinstance(obj, list):
        for v in obj:
            out += _cites(v)
    return out


def test_owner_only():
    h, lid = _new("fb_owner")
    assert client.get(f"/api/learners/{lid}/coach").status_code == 401
    h2, _ = _new("fb_other")
    assert client.get(f"/api/learners/{lid}/coach", headers=h2).status_code == 403
    assert client.get(f"/api/learners/{lid}/coach", headers=h).status_code == 200


def test_empty_learner_gets_actions_not_made_up_claims():
    h, lid = _new("fb_empty")
    f = client.get(f"/api/learners/{lid}/coach", headers=h).json()
    assert f["ai"]["used"] is False and f["ai"]["provider"] == "rules"
    assert f["headline"] and "0 of" in f["headline"]
    assert f["strengths"] == [] and f["interviews"] == [] and f["applications"] == []
    assert len(f["actions"]) == 3
    assert [a["rank"] for a in f["actions"]] == [1, 2, 3]
    assert f["actions"][0]["link"].startswith("/l/challenge?skill=S")
    assert "->" in f["actions"][0]["effect"]
    assert f["summary"]["top_action"]["id"] == f["actions"][0]["id"]


def test_interview_feedback_cites_answers_and_patterns():
    h, lid = _new("fb_iv")
    weak = ["I would fix it.", "I would just do it.", "Fix it fast.", "Check it.", "Do it.", "Yes.", "OK."]
    _interview(lid, weak)
    f = coach.feedback(lid)
    assert f["interviews"], "finished interview must appear"
    iv = f["interviews"][0]
    assert iv["status"] == "done" and iv["best_answer"]["cite"][0]["label"].startswith("interview ")
    assert ", answer " in iv["best_answer"]["cite"][0]["label"]
    assert len(iv["next_time"]["outline"]) >= 2
    for a in iv["answers_list"]:
        assert a["cite"][0]["id"].startswith(iv["id"] + "#")
    # every pattern, strength and action cites a real record
    for sec in ("patterns", "strengths", "actions"):
        for x in f[sec]:
            assert x["cite"], f"{sec} item without citation: {x}"
    ids = {c["id"] for c in _cites(f)}
    assert any(i.startswith(iv["id"]) for i in ids)
    # after a finished interview the 'take the interview' action is replaced by practice or other work
    assert not any(a["id"] == "interview" for a in f["actions"])


def test_patterns_from_criteria_and_speech():
    h, lid = _new("fb_pat")
    ans = ["I would restart the router and check the cable because it is the usual cause",
           "I would check the router lights because they show the fault",
           "I would call the provider because the line may be down"]
    iid = _interview(lid, ans)
    with db.conn() as c:   # mark answers as spoken fast with fillers, as the voice mode stores them
        row = c.execute("SELECT state_json FROM interviews WHERE id=?", (iid,)).fetchone()
        st = db.loads(row["state_json"])
        for t in st["turns"]:
            t["mode"], t["ms"] = "voice", 3500
            t["answer"] = "um basically like " + t["answer"] + " um you know actually"
        c.execute("UPDATE interviews SET state_json=? WHERE id=?", (db.dumps(st), iid))
    f = coach.feedback(lid)
    ids = {p["id"] for p in f["patterns"]}
    assert {"fast", "fillers"} & ids
    assert all(p["cite"] for p in f["patterns"])


def test_projects_hackathons_certificates_and_applications():
    h, lid = _new("fb_proj")
    rep = {"band": "needs_defense", "score": 55, "kind": "Website", "title": "Smart India Hackathon 2026 entry", "skills": ["S01"],
           "checks": [{"name": "Built over time", "ok": False, "detail": "1 day"}, {"name": "Link opens", "ok": True}]}
    cert = {"band": "needs_defense", "score": 65, "kind": "Certificate", "issuer": "NPTEL", "title": "Python",
            "checks": [{"name": "Confirmed on the issuer's site", "ok": None, "by": "Issuer site", "detail": "No verification link"}]}
    with db.conn() as c:
        c.execute("INSERT INTO projects(learner_id,url,owner,repo,report_json,defense_json,status,created_at) VALUES(?,?,?,?,?,?,?,?)",
                  (lid, "https://unstop.com/x", "link", "unstop.com/x", db.dumps(rep), db.dumps(None), "needs_defense", db.now()))
        c.execute("INSERT INTO projects(learner_id,url,owner,repo,report_json,defense_json,status,created_at) VALUES(?,?,?,?,?,?,?,?)",
                  (lid, "sha256:abc", "proof", "Python", db.dumps(cert), db.dumps(None), "needs_defense", db.now()))
    f = coach.feedback(lid)
    assert len(f["hackathons"]) == 1 and not f["projects"]
    hk = f["hackathons"][0]
    assert any("Commit regularly" in x for x in hk["how_to_raise"]) and any("Defend" in x for x in hk["how_to_raise"])
    assert f["certificates"][0]["confirmed_at_issuer"] is False
    assert any("verify link" in x for x in f["certificates"][0]["how_to_raise"])
    acts = f["actions"] + f["more_actions"]
    assert any(a["kind"] == "defend" for a in acts)
    assert [a["impact"] for a in f["actions"]] == sorted((a["impact"] for a in f["actions"]), reverse=True)


def test_recruiter_reason_reaches_learner():
    from app import auth
    with db.conn() as c:
        lid = c.execute("SELECT learner_id FROM users WHERE handle='asha'").fetchone()["learner_id"]
        rec = dict(c.execute("SELECT * FROM users WHERE handle='rao'").fetchone())
    feedback.give(lid, rec, "not_now", ["S05"], "Show SQL first")
    f = coach.feedback(lid)
    all_dec = [a["recruiter"] for a in f["applications"] if a["recruiter"]] + f["decisions"]
    assert any(d["decision"] == "not_now" and "Show SQL first" in (d["note"] or "") for d in all_dec)
    assert any(p["id"] == "not_now" for p in f["patterns"])
    assert feedback.coach_summary(lid)["headline"]
    old = feedback.learner_feedback(lid)   # backward compatible keys
    assert {"headline", "ready_pct", "skills", "from_recruiters"} <= set(old)


def test_ai_words_are_checked_and_cached(monkeypatch):
    h, lid = _new("fb_ai")
    _interview(lid, ["I would fix it.", "Do it.", "OK.", "Yes.", "Fine.", "Sure.", "Done."])
    calls = []

    def fake(system, user):
        calls.append(user)
        return {"headline": "You are 999 percent ready.",   # invented number -> rejected
                "patterns": [{"id": "nope", "text": "made up"}],
                "samples": []}
    monkeypatch.setattr(config, "llm_ready", lambda: True)
    monkeypatch.setattr(coach.llm, "complete_json", fake)
    f = coach.feedback(lid)
    assert "999" not in f["headline"] and all(p["text"] != "made up" for p in f["patterns"])

    def good(system, user):
        calls.append(user)
        pid = f["patterns"][0]["id"] if f["patterns"] else None
        return {"headline": "Add an example to every answer.",
                "patterns": [{"id": pid, "text": "Rewritten pattern.", "tip": "Rewritten tip."}] if pid else [],
                "samples": [{"interview_id": f["interviews"][0]["id"], "outline": ["Say what.", "Say why.", "Say how you checked."]}]}
    monkeypatch.setattr(coach.llm, "complete_json", good)
    n = len(calls)
    f2 = coach.feedback(lid)
    assert f2["ai"]["used"] and f2["headline"] == "Add an example to every answer."
    assert f2["interviews"][0]["next_time"]["outline"] == ["Say what.", "Say why.", "Say how you checked."]
    f3 = coach.feedback(lid)           # same facts: served from cache, no new model call
    assert len(calls) == n + 1 and f3["ai"]["cached"] and f3["headline"] == f2["headline"]
    coach.feedback(lid, refresh=True)  # refresh forces a rewrite
    assert len(calls) == n + 2
