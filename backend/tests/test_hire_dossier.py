"""Package B: applicant dossier, overrides, votes, flag reviews, proof requests, credential code check, compare."""
from fastapi.testclient import TestClient

from app import claims, credential, data, db, jobs, main, seed
from app.hire import core, dossier

from blind_util import assert_blind

client = TestClient(main.app)
S = {}


def setup_module():
    db.init_db()
    seed.run()


def _tok(h):
    if h not in S:
        S[h] = {"Authorization": "Bearer " + client.post("/api/auth/login", json={"handle": h, "pin": "1234"}).json()["token"]}
    return S[h]


def _j01():
    with db.conn() as c:
        return c.execute("SELECT id FROM jobs WHERE org='Rao Softworks (demo)' AND title LIKE '%Python%'").fetchone()["id"]


def _apps(job_id=None, stage=None):
    rows = core.app_rows("WHERE job_id=?", (job_id or _j01(),))
    return [r for r in rows if stage is None or r["stage"] == stage]


def _get(aid, who="rao"):
    r = client.get(f"/api/hire/apps/{aid}", headers=_tok(who))
    assert r.status_code == 200, r.text
    return r.json()


def _fresh_applicant(text):
    """A mock learner with no application to J01 applies with the given resume."""
    jid = _j01()
    taken = {r["learner_id"] for r in _apps(jid)}
    with db.conn() as c:
        accounts = {r["learner_id"] for r in c.execute("SELECT learner_id FROM users WHERE learner_id IS NOT NULL")}
    lid = next(l for l in sorted(data.learners()) if l not in taken and l not in accounts)
    claims.save_resume(lid, text, use_ai=False)
    return jobs.apply(jid, lid)["id"], lid


RESUME = """Ravi Kumar
Email: ravi.k@example.com
Phone: 9876543210

EDUCATION
BCA, Karnatak University Dharwad, 2025

SKILLS
Python, SQL, Git

PROJECTS
Stock tracker in Python with SQL tables. Code: https://github.com/ravik-demo/stock-tracker
Certificate: https://www.example.org/verify/ABC123
"""


def test_sections_parser_splits_headings():
    s = dossier.sections("Asha R\nphone hidden\n\nEducation:\nBSc 2024\nSKILLS\nPython, SQL\nProjects\nShop app\nmore lines")
    assert [x["title"] for x in s] == [None, "Education", "SKILLS", "Projects"]
    assert [l["text"] for l in s[3]["lines"]] == ["Shop app", "more lines"]
    txt = "A\nSKILLS\nPython"
    one = dossier.sections(txt)[1]
    assert txt[one["lines"][0]["start"]:].startswith("Python")


def test_blind_dossier_hides_identity_everywhere_and_reveal_shows_it():
    aid, lid = _fresh_applicant(RESUME)
    d = _get(aid)
    assert d["blind"] and d["name"] is None and "name" in d["hidden_fields"]
    assert_blind(d, lid, extra=("Ravi", "Kumar", "ravik-demo", "ravi.k@example.com", "9876543210", "Karnatak University"))
    assert all(x["label"] is None for x in d["resume"]["links"]) and len(d["resume"]["links"]) >= 2
    assert "[link hidden]" in d["resume"]["text"] or "[hidden]" in d["resume"]["text"]
    assert "credential_id" not in str(d) and "displayName" not in str(d)
    # first open by a recruiter moved it to review, once
    assert d["app"]["stage"] == "review" and d["moved_to_review"]
    assert not _get(aid)["moved_to_review"]
    # every claim carries a status
    assert d["resume"]["claims"] and all(c["status"] in ("proven", "below_claim", "unproven") for c in d["resume"]["claims"])
    assert d["resume"]["summary"]["total"] == len(d["resume"]["claims"])
    # get to shortlisted (job admin waives the AI interview) and reveal
    h = _tok("rao")
    assert client.post(f"/api/hire/apps/{aid}/stage", json={"to": "interview"}, headers=h).status_code == 200
    r = client.post(f"/api/hire/apps/{aid}/stage", json={"to": "shortlisted", "override": True, "reason_code": "other", "note": "waived for test"}, headers=h)
    assert r.status_code == 200, r.text
    assert client.post(f"/api/hire/apps/{aid}/reveal", json={"reason_code": "panel"}, headers=h).status_code == 200
    d2 = _get(aid)
    assert not d2["blind"] and d2["name"]
    assert any(x["label"] and "ravik-demo" in x["label"] for x in d2["resume"]["links"])
    assert "ravi.k@example.com" in d2["resume"]["text"]


def test_resume_comes_from_snapshot_and_lists_later_uploads():
    aid, lid = _fresh_applicant(RESUME.replace("Ravi Kumar", "Sita Devi"))
    before = _get(aid)["resume"]
    claims.save_resume(lid, "Totally new resume\nSKILLS\nJava, Kubernetes, Docker, AWS", use_ai=False)
    after = _get(aid)["resume"]
    assert after["text"] == before["text"] and "Kubernetes" not in after["text"]
    assert len(after["later_versions"]) == 1 and after["snapshot"]
    later = client.get(f"/api/hire/apps/{aid}/resume/{after['later_versions'][0]['id']}", headers=_tok("rao")).json()
    assert "Kubernetes" in later["text"]
    txt = client.get(f"/api/hire/apps/{aid}/resume.txt", headers=_tok("rao"))
    assert txt.status_code == 200 and "Sita" not in txt.text and "Python" in txt.text


def test_override_needs_reason_keeps_original_audits_and_can_be_removed():
    h = _tok("rao")
    top = max(_apps(stage="interview"), key=lambda r: r["report"].get("proof_score") or 0)
    aid = top["id"]
    d = _get(aid)
    sk = d["proof"]["skills"][0]
    t = "skill:" + sk["skill_id"]
    assert client.post(f"/api/hire/apps/{aid}/override", json={"target": t, "to_value": 4, "reason": "short"}, headers=h).status_code == 400
    assert client.post(f"/api/hire/apps/{aid}/override", json={"target": t, "to_value": 9, "reason": "a long enough reason"}, headers=h).status_code == 400
    assert client.post(f"/api/hire/apps/{aid}/override", json={"target": "skill:S99999", "to_value": 2, "reason": "a long enough reason"},
                       headers=h).status_code == 400
    r = client.post(f"/api/hire/apps/{aid}/override", json={"target": t, "to_value": 4, "reason": "Showed it live in the phone screen"}, headers=h)
    assert r.status_code == 200, r.text
    p = r.json()
    assert p["levels"][sk["skill_id"]]["level"] == 4 and p["levels"][sk["skill_id"]]["original"] == sk["level"]
    ov = next(o for o in p["overrides"] if o["target"] == t and o["active"])
    assert ov["from"] == sk["level"] and ov["by"] and ov["reason"].startswith("Showed")
    eff = core.effective_report(core.app_row(aid))
    assert any(a["target"] == t for a in eff["adjusted"])
    with db.conn() as c:
        assert c.execute("SELECT 1 FROM audit_log WHERE app_id=? AND action='app.override'", (aid,)).fetchone()
    d2 = _get(aid)
    s2 = next(x for x in d2["proof"]["skills"] if x["skill_id"] == sk["skill_id"])
    assert s2["level"] == 4 and s2["original_level"] == sk["level"] and s2["adjusted"]
    # the stored report is never overwritten
    assert next(x for x in core.app_row(aid)["report"]["skills"]["rows"] if x["skill_id"] == sk["skill_id"])["proven_level"] == sk["level"]
    r = client.delete(f"/api/hire/apps/{aid}/override/{ov['id']}", headers=h)
    assert r.status_code == 200 and r.json()["levels"][sk["skill_id"]]["level"] == sk["level"]
    assert not any(a["target"] == t for a in core.effective_report(core.app_row(aid))["adjusted"])
    # component and interview answer targets
    assert client.post(f"/api/hire/apps/{aid}/override", json={"target": "component:projects", "to_value": 50, "reason": "Team repo, own part is small"},
                       headers=h).status_code == 200
    if d["interview"]["done"]:
        assert client.post(f"/api/hire/apps/{aid}/override", json={"target": "interview:turn:0", "to_value": 3, "reason": "Clear cause and a check"},
                           headers=h).status_code == 200


def test_vote_is_stored_per_user():
    aid = _apps(stage="interview")[0]["id"]
    for who, v in (("rao", "agree"), ("divya", "disagree"), ("rao", "disagree")):
        r = client.post(f"/api/hire/apps/{aid}/vote", json={"target": "component:skills", "vote": v}, headers=_tok(who))
        assert r.status_code == 200, r.text
    assert r.json()["votes"] == {"agree": 0, "disagree": 2, "mine": "disagree"}
    assert client.post(f"/api/hire/apps/{aid}/vote", json={"target": "component:skills", "vote": "maybe"}, headers=_tok("rao")).status_code == 400
    assert _get(aid)["proof"]["votes"]["component:skills"]["disagree"] == 2


def test_flags_need_a_person_and_never_block_an_advance():
    h = _tok("rao")
    flagged = [r for r in _apps() if core.flags(r)]
    assert flagged, "seed has a flagged applicant"
    high = next((r for r in flagged if (r["report"].get("interview") or {}).get("risk") == "high"), flagged[0])
    aid = high["id"]
    key = core.flags(high)[0]["key"]
    assert client.post(f"/api/hire/apps/{aid}/flags/{key}", json={"status": "confirmed", "note": ""}, headers=h).status_code == 400
    assert client.post(f"/api/hire/apps/{aid}/flags/nope", json={"status": "cleared"}, headers=h).status_code == 404
    with db.conn() as c:
        n0 = c.execute("SELECT COUNT(*) AS n FROM messages WHERE app_id=?", (aid,)).fetchone()["n"]
    r = client.post(f"/api/hire/apps/{aid}/flags/{key}", json={"status": "asked", "note": "Please explain"}, headers=h)
    assert r.status_code == 200 and next(f for f in r.json()["flags"] if f["key"] == key)["status"] == "asked"
    with db.conn() as c:
        assert c.execute("SELECT COUNT(*) AS n FROM messages WHERE app_id=?", (aid,)).fetchone()["n"] == n0 + 1
    d = _get(aid)
    assert d["proof"]["recommendation"] in ("shortlist", "review", "not_yet")
    advance = set(d["app"]["allowed"]) - {"not_now"}
    assert advance, "a flagged applicant can still be advanced"
    assert client.post(f"/api/hire/apps/{aid}/flags/{key}", json={"status": "confirmed", "note": "Watched the notes, it is real"},
                       headers=h).status_code == 200


def test_proof_request_messages_the_learner():
    aid = _apps(stage="review")[0]["id"]
    sk = _get(aid)["proof"]["skills"][0]["skill_id"]
    with db.conn() as c:
        n0 = c.execute("SELECT COUNT(*) AS n FROM messages WHERE app_id=?", (aid,)).fetchone()["n"]
    r = client.post(f"/api/hire/apps/{aid}/proof-request", json={"skill_id": sk, "kind": "challenge"}, headers=_tok("rao"))
    assert r.status_code == 200 and r.json()["status"] == "open"
    again = client.post(f"/api/hire/apps/{aid}/proof-request", json={"skill_id": sk, "kind": "challenge"}, headers=_tok("rao")).json()
    assert again.get("already")
    with db.conn() as c:
        assert c.execute("SELECT COUNT(*) AS n FROM messages WHERE app_id=?", (aid,)).fetchone()["n"] == n0 + 1
    assert _get(aid)["proof"]["requests"][0]["skill_id"] == sk


def test_check_code_matches_only_this_applicant():
    rows = [r for r in _apps() if credential.latest_id(r["learner_id"])]
    assert len(rows) >= 1
    a = rows[0]
    code = credential.code_for(credential.latest_id(a["learner_id"]))
    r = client.post(f"/api/hire/apps/{a['id']}/check-code", json={"code": code}, headers=_tok("rao")).json()
    assert r["found"] and r["match"] and r["valid"]
    assert_blind(r, a["learner_id"])
    other = next((l for l in sorted(data.learners()) if l != a["learner_id"] and credential.latest_id(l)), None)
    if other:
        oc = credential.code_for(credential.latest_id(other))
        r2 = client.post(f"/api/hire/apps/{a['id']}/check-code", json={"code": oc}, headers=_tok("rao")).json()
        assert r2["found"] and not r2["match"] and r2["checks"] == []
    assert not client.post(f"/api/hire/apps/{a['id']}/check-code", json={"code": "000000001"}, headers=_tok("rao")).json()["found"]
    # the dossier verifies on the server and returns only the verdict
    cr = _get(a["id"])["credential"]
    assert cr["present"] and "id" not in cr and "displayName" not in str(cr)


def test_compare_rules():
    h = _tok("rao")
    j1 = _apps()
    with db.conn() as c:
        other_job = c.execute("SELECT id FROM jobs WHERE org='Rao Softworks (demo)' AND id<>? AND status='open'", (_j01(),)).fetchone()["id"]
    o = _apps(other_job)
    assert client.get(f"/api/hire/compare?ids={j1[0]['id']},{o[0]['id']}", headers=h).status_code == 400
    assert client.get(f"/api/hire/compare?ids={j1[0]['id']}", headers=h).status_code == 400
    by = {}
    for r in j1:
        by.setdefault(r["report"].get("proof_score") or 0, []).append(r)
    tie = next(v for v in by.values() if len(v) >= 2)
    r = client.get(f"/api/hire/compare?ids={tie[0]['id']},{tie[1]['id']}", headers=h)
    assert r.status_code == 200, r.text
    d = r.json()
    assert d["banner"] and d["banner"]["kind"] == "proof_tie"
    assert next(m for m in d["rows_meta"] if m["key"] == "proof")["no_diff"]
    for c in d["columns"]:
        if not c["revealed"]:
            assert_blind(c, next(x for x in j1 if x["id"] == c["id"])["learner_id"])
    # overlapping skill bands never get a best mark
    for m in d["rows_meta"]:
        if m["key"].startswith("skill:") and m["no_diff"]:
            assert m["best"] == []
    lo, hi = sorted(j1, key=lambda r: r["report"].get("proof_score") or 0)[0], sorted(j1, key=lambda r: -(r["report"].get("proof_score") or 0))[0]
    d2 = client.get(f"/api/hire/compare?ids={hi['id']},{lo['id']}", headers=h).json()
    assert d2["banner"] is None and next(m for m in d2["rows_meta"] if m["key"] == "proof")["best"] == [hi["id"]]


def test_access_rules():
    aid = _apps(stage="interview")[0]["id"]
    assert client.get(f"/api/hire/apps/{aid}").status_code == 401
    assert client.get(f"/api/hire/apps/{aid}", headers=_tok("asha")).status_code == 403
    assert client.get(f"/api/hire/apps/{aid}", headers=_tok("menon")).status_code == 403
    assert client.post(f"/api/hire/apps/{aid}/override", json={"target": "component:skills", "to_value": 50, "reason": "a long enough reason"},
                       headers=_tok("joseph")).status_code == 403
    assert client.post(f"/api/hire/apps/{aid}/reveal", json={"reason_code": "panel"}, headers=_tok("joseph")).status_code == 403
    assert client.get(f"/api/hire/compare?ids={aid},{aid}x", headers=_tok("menon")).status_code in (403, 404)


def test_seeded_overrides_votes_and_flag_reviews():
    with db.conn() as c:
        assert c.execute("SELECT COUNT(*) AS n FROM score_overrides").fetchone()["n"] >= 3
        assert c.execute("SELECT COUNT(*) AS n FROM score_votes").fetchone()["n"] >= 8
        st = {r["status"] for r in c.execute("SELECT status FROM flag_reviews")}
    assert {"asked", "cleared"} <= st or "asked" in st
