"""Recruiter applicant review: trust breakdown, owner-only access, blind redaction, reveal at shortlist."""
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


def test_trust_has_factors_and_reasons():
    c = _client()
    h = _tok(c, "rao")
    job = _rao_job(c, h)
    rows = c.get(f"/api/jobs/{job['id']}/applicants", headers=h).json()["applicants"]
    assert len(rows) == 6
    for r in rows:
        t = r["report"]["trust"]
        assert {f["key"] for f in t["factors"]} == {"claims", "projects", "certificates", "integrity", "consistency"}
        assert all(f["reason"] for f in t["factors"])
        assert "never rejects" in t["note"]
        assert sum(f["max"] for f in t["factors"]) == 100
    # keyword-stuffed resumes lose trust on the claims factor
    stuffed = [r for r in rows if r["report"]["keyword"]["score"] >= 60]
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
    top = next(r for r in rows if r["report"]["trust"]["band"] == "high")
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
    assert job["stages"]["applied"] == 6 and len(job["applied_at"]) == 6


def test_discover_by_proven_level_is_blind_and_filtered():
    c = _client()
    h = _tok(c, "rao")
    r = c.post("/api/recruiter/discover", json={"skills": [{"skill_id": "S01", "min_level": 2}], "field": "software", "verified_only": True},
               headers=h).json()
    assert r["total"] > 0 and r["how"]
    for x in r["results"]:
        assert x["display_name"] is None and x["credential_id"] and x["code"].startswith("C-")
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
            assert "name" not in r and r["code"].startswith("C-")
    g = c.get("/api/recruiter/growth/L031", headers=h).json()
    assert g["points"] and g["how"] and all("total" in p for p in g["points"])


def test_applicants_and_dossier_are_owner_only():
    c = _client()
    rao, menon, asha = _tok(c, "rao"), _tok(c, "menon"), _tok(c, "asha")
    job = _rao_job(c, rao)
    assert c.get(f"/api/jobs/{job['id']}/applicants", headers=menon).status_code == 403
    assert c.get(f"/api/jobs/{job['id']}/applicants", headers=asha).status_code == 403
    aid = c.get(f"/api/jobs/{job['id']}/applicants", headers=rao).json()["applicants"][0]["id"]
    assert c.get(f"/api/applications/{aid}", headers=rao).status_code == 200
    assert c.get(f"/api/applications/{aid}", headers=menon).status_code == 403
    assert c.post(f"/api/applications/{aid}/stage", json={"stage": "shortlisted"}, headers=menon).status_code == 403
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


def test_redaction_while_blind_then_reveal_at_shortlist():
    c = _client()
    h = _tok(c, "rao")
    job = _rao_job(c, h)
    row = c.get(f"/api/jobs/{job['id']}/applicants", headers=h).json()["applicants"][0]
    lid, aid = row["learner_id"], row["id"]
    assert row["revealed"] is False and row["name"] is None
    with db.conn() as cx:
        name = cx.execute("SELECT display_name FROM learners WHERE id=?", (lid,)).fetchone()["display_name"]
    claims.save_resume(lid, f"Name: {name}\n{name} builds Python and SQL tools.\nMail {name.split()[0].lower()}@example.com, "
                            "phone +91 98450 12345, https://github.com/someone/stock-app\nWorked 2019 - 2023.", use_ai=False)
    d = c.get(f"/api/applications/{aid}", headers=h).json()
    t = d["resume"]["text"]
    assert d["blind"] is True and d["name"] is None and d["resume"]["redacted"]
    assert name.split()[0] not in t and "@example.com" not in t and "98450" not in t and "github.com" not in t
    assert "[email hidden]" in t and "[phone hidden]" in t and "[link hidden]" in t
    assert "2019 - 2023" in t   # years are not phone numbers
    assert any(m["skill"] == "Python" for m in d["resume"]["marks"])
    assert {"proof", "keyword", "of"} <= set(d["rank"]) and d["ats"]["notes"]
    assert any(x["what"] == "Applied" for x in d["timeline"])
    assert d["growth"] is None or d["growth"]["points"]

    r = c.post(f"/api/applications/{aid}/stage", json={"stage": "shortlisted"}, headers=h)
    assert r.status_code == 200
    d = c.get(f"/api/applications/{aid}", headers=h).json()
    assert d["revealed"] and d["name"] == name and name.split()[0] in d["resume"]["text"]
    assert any(x["what"] == "Moved to shortlisted" for x in d["timeline"])
    # stays revealed after a later move, and history survives a re-screen
    c.post(f"/api/applications/{aid}/stage", json={"stage": "not_now"}, headers=h)
    rows = c.get(f"/api/jobs/{job['id']}/applicants", headers=h).json()["applicants"]
    me = next(x for x in rows if x["id"] == aid)
    assert me["revealed"] and me["name"] == name and me["stage"] == "not_now"


def test_redact_function():
    t = jobs.redact("Asha Rao, asha.r@mail.in, 080-2345 6789 ext, www.asha.dev, CGPA 8.2, 2021-2024", {"Asha", "Rao"})
    assert "Asha" not in t and "Rao" not in t and "mail.in" not in t and "asha.dev" not in t
    assert "2021-2024" in t and "8.2" in t
