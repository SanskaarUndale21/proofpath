"""Simple recruiter flow: five plain tabs, job suggestions from a title or a pasted job description."""
from fastapi.testclient import TestClient

from app import db, main, seed, data
from app.hire import assist

client = TestClient(main.app)


def setup_module():
    db.init_db()
    seed.run()


def _tok(h):
    r = client.post("/api/auth/login", json={"handle": h, "pin": "1234"}).json()
    return {"Authorization": "Bearer " + r["token"]}


def test_employer_tabs_are_five_plain_ones():
    me = client.get("/api/hire/me", headers=_tok("rao")).json()
    assert [t["key"] for t in me["tabs"]] == ["home", "jobs", "candidates", "messages", "settings"]
    assert [t["href"] for t in me["tabs"]] == ["/r", "/r/jobs", "/r/talent", "/r/inbox", "/r/me"]
    cell = client.get("/api/hire/me", headers=_tok("menon")).json()
    keys = [t["key"] for t in cell["tabs"]]
    assert "students" in keys and "messages" in keys and "settings" in keys and "insights" not in keys


def test_suggest_from_title_picks_role_and_skills():
    r = client.post("/api/hire/jobs/suggest", json={"title": "Junior software developer"}, headers=_tok("rao"))
    assert r.status_code == 200
    d = r.json()
    assert d["role_id"] in data.roles()
    assert "software" in d["role_title"].lower() or "developer" in d["role_title"].lower()
    assert 1 <= len(d["skills"]) <= assist.MAX_SKILLS
    assert all(s["skill_id"] in data.skills() and 1 <= s["min_level"] <= 4 for s in d["skills"])


def test_suggest_from_pasted_description_puts_named_skills_first():
    jd = "We need someone who writes Python and SQL every day, uses Git, and can explain things in Kannada."
    d = client.post("/api/hire/jobs/suggest", json={"title": "Backend trainee", "description": jd}, headers=_tok("rao")).json()
    names = [s["name"].lower() for s in d["skills"]]
    froms = [s["from"] for s in d["skills"]]
    assert "python" in names and "sql" in names
    assert froms[:2] == ["text", "text"]
    assert froms == sorted(froms, key=lambda f: f != "text")   # text first, then the role's own skills
    assert len({s["skill_id"] for s in d["skills"]}) == len(d["skills"])
    assert "Python" in d["found"]


def test_suggest_empty_still_returns_a_role_and_needs_sign_in():
    d = client.post("/api/hire/jobs/suggest", json={}, headers=_tok("rao")).json()
    assert d["role_id"] in data.roles() and d["skills"]
    assert client.post("/api/hire/jobs/suggest", json={"title": "x"}).status_code == 401


def test_suggested_skills_create_a_job():
    h = _tok("rao")
    d = client.post("/api/hire/jobs/suggest", json={"title": "Technical support", "description": "Excel and customer support"}, headers=h).json()
    body = {"title": "Support executive", "kind": "job", "role_id": d["role_id"], "location": "Hubballi", "work_mode": "onsite", "openings": 1,
            "pay": "", "deadline": "", "description": "Excel and customer support",
            "skills": [{"skill_id": s["skill_id"], "min_level": s["min_level"], "weight": 3, "must": False} for s in d["skills"]],
            "weights": {"skills": 50, "projects": 25, "certificates": 10, "interview": 15}, "knockouts": [], "proxies": [],
            "proof": {"ai_interview": True, "langs": ["en", "hi", "kn"], "project": "optional", "certificate": "optional"}, "publish": True}
    r = client.post("/api/hire/jobs", json=body, headers=h)
    assert r.status_code == 200, r.text
    assert r.json()["status"] == "open"
