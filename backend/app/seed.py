"""Seed the 120 mock learners with evidence + 2 chained credentials each (growth). Owner: P3.

Run: .venv/Scripts/python -m app.seed   (from backend/)
past_attempts.csv has 14 answers per learner and no dates: first 7 = snapshot 1
(2026-10-01), all 14 = snapshot 2 (2026-12-01). Labelled as simulated timeline.
"""
from collections import defaultdict

from . import credential, data, db, irt, profile

LANG = {"English": "en", "Hindi": "hi", "Kannada": "kn"}
# Demo accounts (mock data only; test PINs for the demo)
DEMO_ACCOUNTS = [
    {"role": "learner", "handle": "asha", "pin": "1234", "learner_id": "L031"},
    {"role": "learner", "handle": "imran", "pin": "1234", "learner_id": "L032"},
    {"role": "recruiter", "handle": "rao", "pin": "1234", "org": "Rao Softworks (demo)"},
    {"role": "recruiter", "handle": "menon", "pin": "1234", "org": "College placement cell (demo)"},
]
SNAPSHOTS = [(7, "2026-10-01T10:00:00Z"), (14, "2026-12-01T10:00:00Z")]

# Demo learners in the extra career fields (mock people, PIN 1234). Levels per snapshot are
# simulated proof (same "seed" source as the kit learners), so recruiter search across fields has results.
FIELD_DEMOS = [
    {"id": "F001", "handle": "priya", "name": "Priya", "lang": "hi", "role": "J17", "device": "basic smartphone",
     "connectivity": "patchy", "hours": 6,
     "levels": [{"S57": 2, "S58": 1, "S60": 1, "S10": 2, "S31": 2},
                {"S57": 3, "S58": 2, "S60": 2, "S10": 2, "S31": 3, "S59": 2}]},
    {"id": "F002", "handle": "karthik", "name": "Karthik", "lang": "kn", "role": "J09", "device": "laptop",
     "connectivity": "stable", "hours": 10,
     "levels": [{"S33": 2, "S34": 1, "S35": 1, "S38": 1},
                {"S33": 3, "S34": 2, "S35": 2, "S38": 2, "S36": 1}]},
    {"id": "F003", "handle": "neha", "name": "Neha", "lang": "en", "role": "J20", "device": "basic smartphone",
     "connectivity": "stable", "hours": 8,
     "levels": [{"S62": 2, "S63": 1, "S64": 1, "S16": 2},
                {"S62": 2, "S63": 2, "S64": 2, "S65": 1, "S16": 3, "S66": 1}]},
    {"id": "F004", "handle": "sana", "name": "Sana", "lang": "en", "role": "J16", "device": "laptop",
     "connectivity": "stable", "hours": 12,
     "levels": [{"S01": 2, "S15": 1, "S53": 1, "S14": 1},
                {"S01": 3, "S15": 2, "S53": 2, "S55": 2, "S54": 1, "S14": 2}]},
    {"id": "F005", "handle": "vikram", "name": "Vikram", "lang": "hi", "role": "J12", "device": "basic smartphone",
     "connectivity": "daily data limit", "hours": 5,
     "levels": [{"S39": 1, "S40": 2, "S41": 2},
                {"S39": 2, "S40": 2, "S41": 3, "S42": 2, "S33": 1}]},
]


def run(reset=True):
    db.init_db()
    if reset:
        with db.conn() as c:
            mock = [r["id"] for r in c.execute("SELECT id FROM learners WHERE is_mock=1")]
            for t, col in [("evidence", "learner_id"), ("credentials", "learner_id"), ("learners", "id")]:
                c.executemany(f"DELETE FROM {t} WHERE {col}=?", [(m,) for m in mock])
    by_l = defaultdict(list)
    for a in data.past_attempts():
        by_l[a["learner_id"]].append(a)
    bank = data.item_bank()
    with db.conn() as c:
        for lid, L in data.learners().items():
            meta = {k: L[k] for k in ("gender", "college_tier", "marks_percent", "claimed_skills", "artefacts",
                                      "preferred_language")}
            c.execute("INSERT INTO learners VALUES(?,?,?,?,?,?,?,?,?,?)",
                      (lid, L["first_name"], LANG.get(L["preferred_language"], "en"), L["target_role"],
                       L["weekly_hours_available"], L["connectivity"], L["device"], 1, db.dumps(meta), db.now()))
    for lid, atts in by_l.items():
        for n, at in SNAPSHOTS:
            per = defaultdict(list)
            for a in atts[:n]:
                it = bank[a["item_id"]]
                per[it["skill_id"]].append((it["b"], a["correct"]))
            with db.conn() as c:
                for sid, resp in per.items():
                    th, se = irt.eap(resp)
                    lvl = irt.theta_to_level(th, sum(x for _, x in resp))
                    if bank_type(bank, sid) == "mcq" and lvl > profile.RECALL_CAP:
                        lvl = profile.RECALL_CAP
                    c.execute("INSERT INTO evidence(learner_id,skill_id,source,level,detail_json,created_at)"
                              " VALUES(?,?,?,?,?,?)",
                              (lid, sid, "seed", lvl,
                               db.dumps({"text": f"{sum(x for _, x in resp)} of {len(resp)} items correct, "
                                                 f"ability {th:+.2f} (+/- {se:.2f}), simulated history"}), at))
            credential.issue(profile.build(lid), issued_at=at)
    seed_field_demos()
    from . import auth
    accounts = DEMO_ACCOUNTS + [{"role": "learner", "handle": d["handle"], "pin": "1234", "learner_id": d["id"]}
                                for d in FIELD_DEMOS]
    with db.conn() as c:
        c.executemany("DELETE FROM users WHERE handle=?", [(a["handle"],) for a in accounts])
    for a in accounts:
        auth.create_user(a["role"], a["handle"], a["pin"], a.get("learner_id"), a.get("org"))
    seed_hiring()
    return len(by_l)


def seed_field_demos():
    """Field demo learners: inserted as mock rows (so reset clears them), 2 snapshots each."""
    with db.conn() as c:
        for d in FIELD_DEMOS:
            for t, col in [("evidence", "learner_id"), ("credentials", "learner_id"), ("learners", "id")]:
                c.execute(f"DELETE FROM {t} WHERE {col}=?", (d["id"],))
            meta = {"claimed_skills": sorted(d["levels"][-1]), "artefacts": [], "preferred_language": d["lang"]}
            c.execute("INSERT INTO learners(id,display_name,lang,target_role,weekly_hours,connectivity,device,is_mock,meta_json,created_at)"
                      " VALUES(?,?,?,?,?,?,?,?,?,?)",
                      (d["id"], d["name"], d["lang"], d["role"], d["hours"], d["connectivity"], d["device"], 1,
                       db.dumps(meta), db.now()))
    for d in FIELD_DEMOS:
        for lv, (_, at) in zip(d["levels"], SNAPSHOTS):
            with db.conn() as c:
                for sid, lvl in lv.items():
                    c.execute("INSERT INTO evidence(learner_id,skill_id,source,level,detail_json,created_at)"
                              " VALUES(?,?,?,?,?,?)",
                              (d["id"], sid, "seed", lvl, db.dumps({"text": f"level {lvl} from field practice checks, simulated history"}), at))
            credential.issue(profile.build(d["id"]), issued_at=at)


# Demo hiring: posts in the feed and applications that show proof ranking vs keyword ranking.
POSTS = [
    ("rao", "job", "J01", "Junior software developer, Python and SQL", "Hubballi, hybrid", "Rs 22,000 to 28,000 a month", "2027-01-31",
     "We build billing software for small clinics and shops. You will write Python, query our database, fix bugs and work with "
     "Git. Freshers welcome. We do not filter on degree, college or marks: we look at what you have proven on ProofPath."),
    ("rao", "job", "J06", "Technical support associate, Kannada and English", "Hubballi", "Rs 18,000 a month", "2027-01-31",
     "Take calls and chats from clinic staff, calm upset customers and fix printer, Wi-Fi and login issues step by step."),
    ("rao", "internship", "J02", "Web development intern, 3 months", "Remote", "Rs 10,000 stipend", "2027-01-15",
     "Build small pages and fix bugs in our React front end with a mentor. Show us a project you can explain. Converts to a "
     "full-time role for strong interns."),
    ("menon", "job", "J17", "Junior accountant for a Hubballi CA firm (placement drive)", "Hubballi", "Rs 15,000 a month", "2027-02-10",
     "Our partner CA firm needs a junior accountant for bookkeeping, GST returns and reconciliations. Hindi or Kannada speakers "
     "welcome. Apply through the placement cell; shortlisted candidates take the AI interview."),
    ("menon", "internship", "J09", "Embedded systems internship, 6 months", "Dharwad", "Rs 8,000 stipend", "2027-02-01",
     "Work on sensor boards with microcontrollers: read sensors, debug circuits, write embedded C. Bring a project or a circuit you built."),
    ("menon", "opportunity", None, "Free GST and Tally workshop this Saturday", "College seminar hall and online", "", "2027-01-10",
     "Two hours, hands on, in Kannada and English. Bring a laptop or just your phone. After it, prove the GST skill on ProofPath "
     "and it shows up for our partner firms."),
]
STUFFED = ("Python, Python 3, SQL, MySQL, databases, Git, GitHub, version control, data structures, algorithms, debugging, "
           "testing, unit testing, problem solving, OOP, REST APIs, Django, Flask, JavaScript, HTML, CSS, agile, teamwork.")


def seed_hiring():
    from . import auth, claims, feed, jobs
    with db.conn() as c:
        for t in ("posts", "post_likes", "applications", "jobs"):
            c.execute(f"DELETE FROM {t}")
        recs = {r["handle"]: dict(r) for r in c.execute("SELECT * FROM users WHERE role='recruiter'")}
    made = {}
    for i, (h, kind, role, title, loc, pay, dl, body) in enumerate(POSTS):
        p = feed.create(recs[h], kind, title, body, role, loc, pay, dl)
        with db.conn() as c:   # spread posting times so the feed reads naturally
            c.execute("UPDATE posts SET created_at=? WHERE id=?", (f"2026-12-{18 - i:02d}T0{i}:30:00.000Z", p["id"]))
        made[role] = p["job_id"]
    # support job: the best proven support learners with plain resumes, and two weak ones with keyword-stuffed resumes
    job = jobs.get_job(made["J01"])
    need = {s["skill_id"]: s["min_level"] for s in job["skills"]}
    scored = []
    for lid in data.learners():
        lv = profile.levels(lid)
        scored.append((sum(min(lv.get(k, 0), v) for k, v in need.items()), lid))
    scored.sort(reverse=True)
    strong, weak = [l for _, l in scored[:4]], [l for _, l in scored[-2:]]
    for lid in strong:
        claims.save_resume(lid, "Class 12 pass, self taught. Wrote small programs for my uncle's shop to track stock. "
                                "Speak Kannada, Hindi and English.", use_ai=False)
        jobs.apply(made["J01"], lid)
    for lid in weak:
        claims.save_resume(lid, "Objective: customer support role. Skills: " + STUFFED, use_ai=False)
        jobs.apply(made["J01"], lid)
    for lid, role, text in [("F001", "J17", "B.Com. Skills: Tally, GST returns, bookkeeping, journal entries, Excel."),
                            ("F002", "J09", "Diploma in electronics. Built a temperature logger on an Arduino. Embedded C, circuits.")]:
        claims.save_resume(lid, text, use_ai=False)
        jobs.apply(made[role], lid)
    with db.conn() as c:
        first = c.execute("SELECT id FROM applications WHERE job_id=? AND learner_id=?", (made["J17"], "F001")).fetchone()
    if first:
        jobs.move(first["id"], "interview")   # priya sees an interview invite in her feed


def bank_type(bank, sid):
    kinds = {it["type"] for it in bank.values() if it["skill_id"] == sid}
    return "mcq" if kinds == {"mcq"} else "mixed"


if __name__ == "__main__":
    print("seeded", run(), "learners")
