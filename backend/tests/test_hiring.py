"""Recruiter applicant review: trust breakdown, org-only access, blind redaction, explicit logged reveal."""
from fastapi.testclient import TestClient

from app import claims, db, jobs, seed
from app.main import app


_seeded = []


def _client():
    if not _seeded:   # seed once for this module (slow); tests below run in file order, stage moves come last
        seed.run()
        _seeded.append(1)
    return TestClient(app)


def _tok(c, handle):
    return {"Authorization": "Bearer " + c.post("/api/auth/login", json={"handle": handle, "pin": "1234"}).json()["token"]}


def _rao_job(c, h):
    js = c.get("/api/jobs?mine=true", headers=h).json()
    return next(j for j in js if "Python" in j["title"])


STORY = 6   # the six story applicants on J01 (4 strong with plain resumes, 2 keyword stuffers); the rest is the bulk demo


def _story(rows):
    """The story applicants: the ones with seeded proof or a keyword-stuffed resume, by the seeded projects/keywords."""
    with db.conn() as cx:
        snaps = {r["app_id"] for r in cx.execute("SELECT app_id FROM app_snapshots WHERE resume_text LIKE '%Self taught developer%' "
                                                  "OR resume_text LIKE '%reputed organisation%' OR resume_text LIKE '%medical shop%'")}
    return [r for r in rows if r["id"] in snaps]


def _lid(aid):
    with db.conn() as cx:
        return cx.execute("SELECT learner_id FROM applications WHERE id=?", (aid,)).fetchone()["learner_id"]


def test_trust_has_factors_and_reasons():
    c = _client()
    h = _tok(c, "rao")
    job = _rao_job(c, h)
    rows = c.get(f"/api/jobs/{job['id']}/applicants", headers=h).json()["applicants"]
    assert len(rows) == 42 and len(_story(rows)) == STORY
    for r in rows:
        t = r["report"]["trust"]
        assert {f["key"] for f in t["factors"]} == {"claims", "projects", "certificates", "integrity", "consistency"}
        assert all(f["reason"] for f in t["factors"])
        assert "never rejects" in t["note"]
        assert sum(f["max"] for f in t["factors"]) == 100
    # keyword-stuffed resumes lose trust on the claims factor
    stuffed = [r for r in _story(rows) if r["report"]["keyword"]["score"] >= 60]
    assert stuffed
    for r in stuffed:
        f = next(f for f in r["report"]["trust"]["factors"] if f["key"] == "claims")
        assert f["points"] is not None and f["points"] < f["max"] / 2
        assert any("copy of the job post" in s for s in f["signals"])


def test_seeded_demo_spans_trust_bands_with_full_dossier():
    c = _client()
    h = _tok(c, "rao")
    job = _rao_job(c, h)
    rows = c.get(f"/api/jobs/{job['id']}/applicants", headers=h).json()["applicants"]
    bands = {r["report"]["trust"]["band"] for r in rows}
    assert {"high", "medium", "low"} <= bands
    top = next(r for r in rows if r["report"]["trust"]["band"] == "high" and r["report"]["projects"]["items"] and r["report"]["interview"].get("done")
               and not r["revealed"])
    d = c.get(f"/api/applications/{top['id']}", headers=h).json()
    assert d["interview"]["done"] and d["interview"]["for_this_job"] and len(d["interview"]["turns"]) >= 3
    assert all({"q", "a", "score", "move", "why"} <= set(t) for t in d["interview"]["turns"])
    p = d["projects"][0]
    assert p["name"] is None and p["url"] is None and p["numbers"]["lines_mine"] and p["defense"]["score"] >= 3
    assert all("dev-" not in ch["detail"] for g in p["groups"] for ch in g["checks"])   # account name hidden while blind
    assert d["certificates"] and d["certificates"][0]["title"] is None
    low = next(r for r in rows if r["report"]["trust"]["band"] == "low" and r["report"]["projects"]["items"])
    f = {x["key"]: x for x in low["report"]["trust"]["factors"]}
    assert f["certificates"]["points"] == 0 and any("another account" in x for x in f["certificates"]["signals"])
    assert low["report"]["interview"]["risk"] == "high"


def test_job_stage_counts_for_owner():
    c = _client()
    h = _tok(c, "rao")
    job = _rao_job(c, h)
    want = {"applied": 12, "review": 8, "interview": 6, "shortlisted": 5, "panel": 3, "offer": 2, "hired": 1, "not_now": 4, "withdrawn": 1}
    assert job["stages"] == want and len(job["applied_at"]) == 42
    # a teammate in the same org sees the same jobs (org-level access), the placement cell does not
    assert any(j["id"] == job["id"] for j in c.get("/api/jobs?mine=true", headers=_tok(c, "divya")).json())
    assert not any(j["id"] == job["id"] for j in c.get("/api/jobs?mine=true", headers=_tok(c, "menon")).json())


def test_discover_by_proven_level_is_blind_and_filtered():
    c = _client()
    h = _tok(c, "rao")
    r = c.post("/api/recruiter/discover", json={"skills": [{"skill_id": "S01", "min_level": 2}], "field": "software", "verified_only": True},
               headers=h).json()
    assert r["total"] > 0 and r["how"]
    for x in r["results"]:
        assert x["display_name"] is None and x["credential_id"] and x["code"].startswith("K-")
        assert x["target_role"] in ("J01", "J02", "J03") or x["target_role"].startswith("J")
    ms = [x["match"] for x in r["results"]]
    assert ms == sorted(ms, reverse=True)
    assert c.post("/api/recruiter/discover", json={"skills": []}, headers=_tok(c, "asha")).status_code == 403


def test_cohort_and_growth_explain_numbers():
    c = _client()
    h = _tok(c, "menon")
    co = c.get("/api/recruiter/cohort", headers=h).json()
    assert co["size"] > 0 and co["roles"] and co["missing"] and co["jobs"]
    assert set(co["how"]) >= {"readiness", "ready", "missing", "growth", "cohort"}
    assert len(co["growth"]["series"]) == 8
    for j in co["jobs"]:
        for r in j["ready"] + j["near"] + j.get("closest", []):
            assert "name" not in r and r["code"].startswith("K-")
    assert co["size"] < 60   # only the cell's own consenting students, not the whole platform
    g = c.get("/api/recruiter/growth/L031", headers=h).json()   # asha is a student of the cell
    assert g["points"] and g["how"] and all("total" in p for p in g["points"])
    assert c.get("/api/recruiter/cohort", headers=_tok(c, "rao")).status_code == 403   # employers have no cohort view
    rao = _tok(c, "rao")
    assert c.get("/api/recruiter/growth/L099", headers=rao).status_code == 404   # raw ids are not accepted from employers
    aid = c.get(f"/api/jobs/{_rao_job(c, rao)['id']}/applicants", headers=rao).json()["applicants"][0]["id"]
    assert c.get(f"/api/recruiter/growth/{aid}", headers=rao).json()["points"]


def test_applicants_and_dossier_are_owner_only():
    c = _client()
    rao, menon, asha = _tok(c, "rao"), _tok(c, "menon"), _tok(c, "asha")
    job = _rao_job(c, rao)
    assert c.get(f"/api/jobs/{job['id']}/applicants", headers=menon).status_code == 403
    assert c.get(f"/api/jobs/{job['id']}/applicants", headers=asha).status_code == 403
    aid = c.get(f"/api/jobs/{job['id']}/applicants", headers=rao).json()["applicants"][0]["id"]
    assert c.get(f"/api/applications/{aid}", headers=rao).status_code == 200
    assert c.get(f"/api/applications/{aid}", headers=_tok(c, "divya")).status_code == 200   # same org, hiring manager
    assert c.get(f"/api/applications/{aid}", headers=menon).status_code == 403
    assert c.post(f"/api/applications/{aid}/stage", json={"stage": "review"}, headers=menon).status_code == 403
    assert c.get(f"/api/applications/{aid}").status_code == 401


def test_learner_sees_own_application_only():
    c = _client()
    priya = _tok(c, "priya")
    with db.conn() as cx:
        mine = cx.execute("SELECT id FROM applications WHERE learner_id='F001'").fetchone()["id"]
        other = cx.execute("SELECT id FROM applications WHERE learner_id<>'F001'").fetchone()["id"]
    d = c.get(f"/api/applications/{mine}", headers=priya).json()
    assert d["blind"] is False and d["name"]
    assert c.get(f"/api/applications/{other}", headers=priya).status_code == 403


def test_redaction_while_blind_then_explicit_reveal():
    c = _client()
    h = _tok(c, "rao")
    job = _rao_job(c, h)
    rows = c.get(f"/api/jobs/{job['id']}/applicants", headers=h).json()["applicants"]
    row = next(r for r in rows if r["stage"] == "interview" and r["report"]["interview"].get("done") and not r["revealed"])
    aid = row["id"]
    lid = _lid(aid)
    assert row["revealed"] is False and row["name"] is None and "learner_id" not in row and row["code"].startswith("K-")
    with db.conn() as cx:
        name = cx.execute("SELECT display_name FROM learners WHERE id=?", (lid,)).fetchone()["display_name"]
    # the resume a recruiter sees is the copy the candidate applied with: replace that snapshot with one full of identity
    cv = (f"Name: {name}\n{name} builds Python and SQL tools.\nMail {name.split()[0].lower()}@example.com, "
          "phone +91 98450 12345, https://github.com/someone/stock-app\nWorked 2019 - 2023.")
    with db.conn() as cx:
        cx.execute("UPDATE app_snapshots SET resume_text=? WHERE app_id=?", (cv, aid))
    claims.save_resume(lid, "A newer resume uploaded after applying. Python, SQL.", use_ai=False)
    d = c.get(f"/api/applications/{aid}", headers=h).json()
    t = d["resume"]["text"]
    assert d["blind"] is True and d["name"] is None and d["resume"]["redacted"] and "learner_id" not in d
    assert d["resume"]["snapshot"] and len(d["resume"]["later_versions"]) == 1 and "newer resume" not in t
    assert name.split()[0] not in t and "@example.com" not in t and "98450" not in t and "github.com" not in t
    assert "[email hidden]" in t and "[phone hidden]" in t and "[link hidden]" in t
    assert "2019 - 2023" in t   # years are not phone numbers
    assert any(m["skill"] == "Python" for m in d["resume"]["marks"])
    assert {"proof", "keyword", "of"} <= set(d["rank"]) and d["ats"]["notes"]
    assert any(x["what"] == "Applied" for x in d["timeline"])
    assert d["growth"] is None or d["growth"]["points"]

    # an illegal jump is refused with the legal moves listed
    r = c.post(f"/api/applications/{aid}/stage", json={"stage": "hired"}, headers=h)
    assert r.status_code == 409 and "shortlisted" in r.json()["allowed"]
    # reveal before shortlist: refused
    assert c.post(f"/api/hire/apps/{aid}/reveal", json={"reason_code": "panel"}, headers=h).status_code == 409
    r = c.post(f"/api/applications/{aid}/stage", json={"stage": "shortlisted"}, headers=h)
    assert r.status_code == 200
    d = c.get(f"/api/applications/{aid}", headers=h).json()
    assert d["blind"] and d["name"] is None   # shortlisting alone no longer reveals (5.5)
    assert any(x["what"] == "Moved to shortlisted" for x in d["timeline"])
    assert c.post(f"/api/hire/apps/{aid}/reveal", json={"reason_code": "panel"}, headers=_tok(c, "joseph")).status_code == 403
    r = c.post(f"/api/hire/apps/{aid}/reveal", json={"reason_code": "panel", "note": "Schedule the team interview"}, headers=h)
    assert r.status_code == 200 and r.json()["name"] == name
    d = c.get(f"/api/applications/{aid}", headers=h).json()
    assert d["revealed"] and d["name"] == name and name.split()[0] in d["resume"]["text"] and d["learner_id"] == lid
    assert any(x["what"] == "Name revealed" for x in d["timeline"])
    with db.conn() as cx:
        assert cx.execute("SELECT COUNT(*) AS n FROM audit_log WHERE app_id=? AND action='app.reveal'", (aid,)).fetchone()["n"] == 1
        assert cx.execute("SELECT COUNT(*) AS n FROM messages WHERE app_id=? AND template_key='reveal'", (aid,)).fetchone()["n"] == 1
    # stays revealed after a later move (reject needs a reason code)
    assert c.post(f"/api/applications/{aid}/stage", json={"stage": "not_now"}, headers=h).status_code == 400
    assert c.post(f"/api/applications/{aid}/stage", json={"stage": "not_now", "reason_code": "stronger"}, headers=h).status_code == 200
    rows = c.get(f"/api/jobs/{job['id']}/applicants", headers=h).json()["applicants"]
    me = next(x for x in rows if x["id"] == aid)
    assert me["revealed"] and me["name"] == name and me["stage"] == "not_now"


def test_redact_function():
    t = jobs.redact("Asha Rao, asha.r@mail.in, 080-2345 6789 ext, www.asha.dev, CGPA 8.2, 2021-2024", {"Asha", "Rao"})
    assert "Asha" not in t and "Rao" not in t and "mail.in" not in t and "asha.dev" not in t
    assert "2021-2024" in t and "8.2" in t
