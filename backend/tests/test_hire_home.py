"""Package D: recruiter Home. Counts match SQL, links go to real routes, blind cards, role and org variants."""
import re

from fastapi.testclient import TestClient

from app import db, main, seed
from app.hire import core

from blind_util import assert_blind

client = TestClient(main.app)
T = {}
ROUTES = re.compile(r"^/r(/job\?id=job_\w+(&(stage=\w+|sort=waiting))?|/applicant\?id=app_\w+(&tab=\w+)?|/inbox(\?kind=\w+)?|/talent(/profile\?id=K-\w+)?"
                    r"|/me/privacy|/me/team|/jobs(/new|\?status=draft)?|/campus(/drives(\?id=\w+)?)?)$")


def setup_module():
    db.init_db()
    seed.run()


def _tok(h):
    if h not in T:
        r = client.post("/api/auth/login", json={"handle": h, "pin": "1234"}).json()
        T[h] = {"Authorization": "Bearer " + r["token"]}
    return T[h]


def _home(h):
    r = client.get("/api/hire/home", headers=_tok(h))
    assert r.status_code == 200, r.text
    return r.json()


def _org_rows(org_id):
    with db.conn() as c:
        rows = [dict(r) for r in c.execute("SELECT a.id, a.stage, a.job_id, j.status FROM applications a JOIN jobs j ON j.id=a.job_id "
                                           "JOIN job_specs s ON s.job_id=j.id WHERE s.org_id=?", (org_id,))]
    return rows


def test_access():
    assert client.get("/api/hire/home").status_code == 401
    assert client.get("/api/hire/home", headers=_tok("asha")).status_code == 403


def test_counts_match_sql():
    d = _home("rao")
    rows = _org_rows("org_rao")
    open_rows = [r for r in rows if r["status"] == "open"]
    today = {x["kind"]: x for x in d["today"]}
    assert len(today) >= 5, list(today)
    assert today["new_applicants"]["n"] == sum(1 for r in open_rows if r["stage"] == "applied")
    assert sum(j["n"] for j in today["new_applicants"]["params"]["jobs"]) == today["new_applicants"]["n"]
    for j in d["jobs"]:
        mine = [r for r in rows if r["job_id"] == j["id"]]
        assert j["total"] == len(mine)
        for st in core.STAGES:
            assert j["counts"][st] == sum(1 for r in mine if r["stage"] == st), (j["title"], st)
    assert {j["id"] for j in d["jobs"]} == {r["job_id"] for r in open_rows}
    assert d["totals"]["offers"] == sum(1 for r in open_rows if r["stage"] == "offer")
    # rao owes one scorecard in the seed and was mentioned
    assert today["scorecards_due"]["n"] >= 1 and "mentions" in today
    with db.conn() as c:
        owe = c.execute("SELECT COUNT(*) AS n FROM scorecards s JOIN users u ON u.id=s.interviewer_id WHERE u.handle='rao' AND s.status<>'submitted'"
                        ).fetchone()["n"]
    assert today["scorecards_due"]["n"] == owe


def test_links_are_real_routes():
    for h in ("rao", "menon", "joseph", "divya"):
        d = _home(h)
        links = [x["link"] for x in d["today"]] + [a["link"] for a in d["alerts"]] + [j["link"] for j in d["jobs"]] + \
                [x["link"] for x in d["hits"]] + [s["link"] for s in (d.get("steps") or [])]
        if d["campus"]:
            links += [x["link"] for x in d["campus"]["drives"]]
        for l in links:
            assert ROUTES.match(l), (h, l)
        for l in links:
            m = re.search(r"app_\w+", l)
            if m:
                assert core.app_row(m.group(0))["org_id"] == d["org"]["id"]


def test_matches_are_blind_and_alerts():
    d = _home("rao")
    assert d["matches"], "seed should give rao at least one strong new applicant"
    for m in d["matches"]:
        assert m["stage"] in ("applied", "review") and m["alias"].startswith("K-")
        if not m["revealed"]:
            with db.conn() as c:
                lid = c.execute("SELECT learner_id FROM applications WHERE id=?", (m["id"],)).fetchone()["learner_id"]
            assert_blind(m, lid)
    kinds = {a["kind"] for a in d["alerts"]}
    assert "retention" in kinds and "drafts" in kinds
    ret = next(a for a in d["alerts"] if a["kind"] == "retention")
    assert 0 <= ret["params"]["days"] <= 10 and ret["link"] == "/r/me/privacy"


def test_roles_and_orgs():
    j = _home("joseph")
    kinds = {x["kind"] for x in j["today"]}
    assert not kinds & {"new_applicants", "iv_done", "offers_waiting", "to_schedule", "waiting", "confirm_hire"}
    assert "scorecards_due" in kinds and j["matches"] == [] and j["alerts"] == []
    with db.conn() as c:
        mine = {r["app_id"] for r in c.execute("SELECT app_id FROM scorecards s JOIN users u ON u.id=s.interviewer_id WHERE u.handle='joseph'")}
    assert sum(x["total"] for x in j["jobs"]) == len(mine)
    rao, menon = _home("rao"), _home("menon")
    assert rao["campus"] is None and menon["org"]["kind"] == "institution"
    c = menon["campus"]
    assert c["students"] == len(core.institution_students("org_cell")) and c["stuck"] >= 0 and c["ready"] <= c["students"]
    assert not {j["id"] for j in rao["jobs"]} & {j["id"] for j in menon["jobs"]}


def test_empty_org_starter():
    client.post("/api/auth/register", json={"role": "recruiter", "handle": "fresh_org_d", "pin": "1234", "display_name": "Fresh"})
    d = _home("fresh_org_d")
    assert d["starter"] is True and d["today"] == [] and d["jobs"] == [] and d["matches"] == []
    assert [s["key"] for s in d["steps"]] == ["post", "talent", "team"] and not any(s["done"] for s in d["steps"])
