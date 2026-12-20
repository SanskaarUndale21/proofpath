"""Teaching content integrity: every skill has original notes, a 10 minute practice and at least 2 verified free
resources; resource rows are well formed and not duplicated; core skills of each track have Hindi and Kannada notes.
No network here: backend/scripts/check_links.py re-verifies the URLs by hand."""
import csv
import re
from collections import Counter
from urllib.parse import urlsplit

from fastapi.testclient import TestClient

from app import data, gap, main, tracks

client = TestClient(main.app)


def setup_module():
    client.__enter__()

CURATED = data.CONTENT / "resources_curated.csv"
KINDS = {"video", "article", "course", "practice", "interactive"}
LANGS = {"English", "Hindi", "Kannada"}
DATA_USE = {"low", "medium", "high"}
EN_KEYS = ("what", "why", "concepts", "example", "mistakes", "practice", "tested")
# core skills per track: these must read in Hindi and Kannada too (machine drafted, marked for native review)
CORE = {
    "software": ["S01", "S05", "S10", "S16"], "ece": ["S33", "S34", "S38"], "electrical": ["S39", "S41", "S42"],
    "chemical": ["S43", "S44", "S46"], "math": ["S48", "S49", "S52"], "ai": ["S15", "S53", "S55"],
    "finance": ["S57", "S58", "S59", "S60"], "law": ["S62", "S63"], "cyber": ["S67", "S68"], "health": ["S72", "S73", "S75"],
}
# portal front pages that teach no particular skill: never a resource
PORTALS = {"swayam.gov.in", "nptel.ac.in", "bharatskills.gov.in", "www.vlab.co.in", "cea.nic.in", "ncfe.org.in",
           "www.youtube.com", "youtube.com", "www.cisa.gov", "www.who.int", "www.cert-in.org.in", "hi.prsindia.org"}
DASHES = re.compile("[\u2013\u2014]")


def _rows():
    with open(CURATED, encoding="utf-8", newline="") as f:
        return list(csv.DictReader(f))


def _verified(sid):
    return [r for r in data.resources() if r["skill_id"] == sid and r["url"].startswith("https://") and r.get("free")
            and r.get("checked")]


def test_every_skill_has_notes_practice_and_two_verified_resources():
    les = data.lessons()
    for sid in data.skills():
        assert sid in les, f"{sid} has no lesson notes"
        en = les[sid]["en"]
        for k in EN_KEYS:
            assert en.get(k), f"{sid} notes miss {k}"
        assert len(en["concepts"]) >= 3 and all(c.get("name") and c.get("text") for c in en["concepts"]), sid
        assert len(en["mistakes"]) >= 2, sid
        assert en["practice"].get("task") and en["practice"].get("check"), f"{sid} practice needs a task and a check"
        assert en["example"].get("title") and en["example"].get("steps"), sid
        assert all(n in data.skills() for n in les[sid].get("next", [])), f"{sid} next names an unknown skill"
        assert les[sid]["skill"] == data.skills()[sid]["name"], sid
        assert les[sid].get("sources"), f"{sid} notes cite no source"
        assert len(_verified(sid)) >= 2, f"{sid} has fewer than 2 verified free resources"


def test_core_skills_have_hindi_and_kannada():
    les = data.lessons()
    for track, sids in CORE.items():
        for sid in sids:
            for lang in ("hi", "kn"):
                body = les[sid].get(lang)
                assert body, f"{track}: {sid} has no {lang} notes"
                for k in EN_KEYS:
                    assert body.get(k), f"{sid} {lang} misses {k}"
                assert body.get("machine_drafted") is True, f"{sid} {lang} must be marked for native review"


def test_resource_rows_well_formed():
    rows = _rows()
    ids = Counter(r["resource_id"] for r in rows)
    assert not [k for k, n in ids.items() if n > 1], "duplicate resource ids"
    pairs = Counter((r["skill_id"], r["url"].rstrip("/")) for r in rows)
    assert not [k for k, n in pairs.items() if n > 1], "same URL twice for one skill"
    for r in rows:
        rid = r["resource_id"]
        assert r["skill_id"] in data.skills(), rid
        assert r["url"].startswith("https://"), rid
        assert 1 <= int(r["teaches_up_to_level"]) <= 4, rid
        assert r["kind"] in KINDS, f"{rid} kind {r['kind']}"
        assert set(r["language"].split(";")) <= LANGS, f"{rid} language {r['language']}"
        assert r["data_use"] in DATA_USE, rid
        assert r["cost"] == "free", rid
        assert int(r["minutes"]) > 0, rid
        assert r["provider"] and r["title"], rid
        assert re.search(r"checked \d{4}-\d{2}-\d{2}", r["note"]), f"{rid} has no check date"
        u = urlsplit(r["url"])
        assert not (u.netloc in PORTALS and u.path in ("", "/")), f"{rid} is a portal front page: {r['url']}"
        assert "/@" not in u.path or "/search" in u.path or "/playlist" in u.path, f"{rid} is a bare channel page"
        assert not DASHES.search(r["title"] + r["why"]), rid


def test_no_url_shared_across_unrelated_skills():
    by_url = {}
    for r in _rows():
        by_url.setdefault(r["url"].rstrip("/"), set()).add(r["skill_id"])
    shared = {u: s for u, s in by_url.items() if len(s) > 1}
    for u, sids in shared.items():  # a whole course page may serve a skill and its prerequisite, never more than 3 skills
        assert len(sids) <= 3, f"{u} reused for {sorted(sids)}"


def test_levels_spread_and_language_mix():
    for sid in data.skills():
        res = _verified(sid)
        assert any(r["teaches_up_to_level"] <= 2 for r in res), f"{sid} has no beginner resource"
        assert any(r["data_use"] == "low" for r in res), f"{sid} has no low data resource"


def test_notes_text_has_no_long_dashes():
    for sid, les in data.lessons().items():
        assert not DASHES.search(str(les)), f"{sid} notes contain a long dash"


def test_notes_endpoint_language_fallback():
    n = tracks.notes("S01", "hi")
    assert n["lesson"]["lang"] == "hi" and n["lesson"]["machine_drafted"]
    assert n["resources"] and all(r["free"] and r["url"] for r in n["resources"])
    assert n["resources"][0]["level"] == "beginner"
    plain = next(s for s in data.skills() if "hi" not in data.lessons()[s])
    n = tracks.notes(plain, "hi")
    assert n["lesson"]["lang"] == "en" and not n["lesson"]["translated"]


def test_roadmap_starts_with_notes_and_respects_language_and_data():
    g = {"role_id": "J01", "rows": [{"skill_id": "S01", "skill": "Python", "have": 0, "need": 2, "status": "gap", "prereq_of": []}]}
    weeks = gap.roadmap(g, "hi", weekly_hours=3, connectivity="patchy")["weeks"]
    items = [i for w in weeks for i in w["items"]]
    assert items[0]["resource_id"] == "notes:S01" and items[0]["language"] == "Hindi" and items[0]["data_use"] == "low"
    picked = [i for i in items if not i["resource_id"].startswith(("notes:", "practice:", "check:"))]
    assert picked and all(i["url"].startswith("https://") for i in picked)
    assert all(i["language"] in ("Hindi", "English") for i in picked)
    assert picked[0]["data_use"] == "low"


def test_report_broken_link():
    rid = _rows()[0]["resource_id"]
    r = client.post(f"/api/resources/{rid}/report", json={"reason": "dead"})
    assert r.status_code == 200 and r.json()["ok"]
    assert client.post("/api/resources/NOPE/report", json={"reason": "dead"}).status_code == 404
    assert client.post(f"/api/resources/{rid}/report", json={"reason": "nonsense"}).status_code == 400


def test_three_reports_hide_a_resource():
    from app import learn
    sid = "S03"
    rid = tracks.skill_resources(sid)[0]["resource_id"]
    for who in ("u1", "u2", "u2", "u3"):  # the same learner twice counts once
        learn.report(rid, "dead", "", who)
    assert learn.counts()[rid] == 3
    assert rid not in {r["resource_id"] for r in tracks.skill_resources(sid)}
    g = {"role_id": "J01", "rows": [{"skill_id": sid, "skill": "HTML and CSS", "have": 0, "need": 3, "status": "gap", "prereq_of": []}]}
    assert rid not in {i["resource_id"] for w in gap.roadmap(g, "en")["weeks"] for i in w["items"]}
    assert any(r["resource_id"] == rid and r["reports"] == 3 for r in learn.open_reports())
