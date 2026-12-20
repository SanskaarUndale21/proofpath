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
    {"role": "recruiter", "handle": "divya", "pin": "1234", "org": "Rao Softworks (demo)"},
    {"role": "recruiter", "handle": "joseph", "pin": "1234", "org": "Rao Softworks (demo)"},
    {"role": "recruiter", "handle": "menon", "pin": "1234", "org": "KLE Tech placement cell (demo)"},
    {"role": "recruiter", "handle": "shetty", "pin": "1234", "org": "KLE Tech placement cell (demo)"},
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
    with db.batch():   # one SQLite connection for the whole seed (thousands of small writes)
        return _run(reset)


def _run(reset=True):
    if reset:
        with db.conn() as c:
            mock = [r["id"] for r in c.execute("SELECT id FROM learners WHERE is_mock=1")]
            # resumes and projects too: left behind they point at learners that no longer exist
            for t, col in [("evidence", "learner_id"), ("credentials", "learner_id"), ("resumes", "learner_id"),
                           ("projects", "learner_id"), ("learners", "id")]:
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
    from . import demo
    demo.story()   # Asha and Imran mid journey: proof rows, a practice interview, lessons, a new credential version
    from . import auth
    accounts = DEMO_ACCOUNTS + [{"role": "learner", "handle": d["handle"], "pin": "1234", "learner_id": d["id"]}
                                for d in FIELD_DEMOS]
    with db.conn() as c:
        c.executemany("DELETE FROM users WHERE handle=?", [(a["handle"],) for a in accounts])
    for a in accounts:
        auth.create_user(a["role"], a["handle"], a["pin"], a.get("learner_id"), a.get("org"))
    seed_hiring()
    from . import compete
    compete.seed_demo()   # leagues and boards look alive (mock learners only)
    from . import social_seed
    social_seed.seed_demo()   # social feed demo posts, comments, reactions, follows (mock people only)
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
     "Git. Freshers welcome. We do not filter on degree, college or marks: we look at what you have proven on HireUp."),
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
     "Two hours, hands on, in Kannada and English. Bring a laptop or just your phone. After it, prove the GST skill on HireUp "
     "and it shows up for our partner firms."),
]
STUFFED = ("Python, Python 3, SQL, MySQL, databases, Git, GitHub, version control, data structures, algorithms, debugging, "
           "testing, unit testing, problem solving, OOP, REST APIs, Django, Flask, JavaScript, HTML, CSS, agile, teamwork.")


def seed_hiring():
    from . import auth, claims, feed, jobs
    from .hire import seed_hire
    with db.conn() as c:
        for t in ("posts", "post_likes", "applications", "jobs", "app_interviews"):
            c.execute(f"DELETE FROM {t}")
        c.execute("DELETE FROM resumes WHERE learner_id IN (SELECT id FROM learners WHERE is_mock=1)")
    users = seed_hire.setup()   # orgs, team roles, clean hiring tables (before jobs exist, so each job lands in its org)
    with db.conn() as c:
        recs = {r["handle"]: dict(r) for r in c.execute("SELECT * FROM users WHERE role='recruiter'")}
    _clear_seed_proof()   # so a re-seed picks the same applicants from the same evidence
    made = {}
    for i, (h, kind, role, title, loc, pay, dl, body) in enumerate(POSTS):
        p = feed.create(recs[h], kind, title, body, role, loc, pay, dl)
        at = seed_hire.ago(24 - i, hours=i)
        with db.conn() as c:   # spread posting times so the feed reads naturally
            c.execute("UPDATE posts SET created_at=? WHERE id=?", (at, p["id"]))
            if p["job_id"]:
                c.execute("UPDATE jobs SET created_at=? WHERE id=?", (at, p["job_id"]))
                c.execute("UPDATE job_specs SET post_id=?, pay=?, deadline=?, kind=? WHERE job_id=?", (p["id"], pay, dl, kind, p["job_id"]))
        made[role] = p["job_id"]
    # support job: the best proven support learners with plain resumes, and two weak ones with keyword-stuffed resumes
    job = jobs.get_job(made["J01"])
    need = {s["skill_id"]: s["min_level"] for s in job["skills"]}
    scored = []
    for lid in data.learners():
        if lid in ("L031", "L032"):   # the demo learners' applications are written by hire.seed_hire, not picked here
            continue
        lv = profile.levels(lid)
        scored.append((sum(min(lv.get(k, 0), v) for k, v in need.items()), lid))
    scored.sort(reverse=True)
    strong, weak = [l for _, l in scored[:4]], [l for _, l in scored[-2:]]
    with db.conn() as c:
        nm = {r["id"]: r["display_name"] for r in c.execute("SELECT id, display_name FROM learners")}
    # a Tier 3, basic smartphone applicant whose resume barely uses the job's words (strong proof, low keyword rank)
    quiet = next((l for l in strong[1:] if (data.learners().get(l) or {}).get("college_tier") == "Tier 3"), strong[1] if len(strong) > 1 else None)
    for i, lid in enumerate(strong):
        text = _quiet_resume(nm.get(lid) or lid, i) if lid == quiet else _mock_resume(nm.get(lid) or lid, i, strong=True)
        claims.save_resume(lid, text, use_ai=False)
        jobs.apply(made["J01"], lid, at=seed_hire.ago(19 - i))
    for i, lid in enumerate(weak):
        claims.save_resume(lid, _mock_resume(nm.get(lid) or lid, i, strong=False), use_ai=False)
        jobs.apply(made["J01"], lid, at=seed_hire.ago(15 - i))
    for lid, role, text in [("F001", "J17", "B.Com. Skills: Tally, GST returns, bookkeeping, journal entries, Excel."),
                            ("F002", "J09", "Diploma in electronics. Built a temperature logger on an Arduino. Embedded C, circuits.")]:
        claims.save_resume(lid, text, use_ai=False)
        jobs.apply(made[role], lid, at=seed_hire.ago(12))
    with db.conn() as c:   # the resumes predate the applications (the snapshot is what they applied with)
        c.executemany("UPDATE resumes SET created_at=? WHERE learner_id=?", [(seed_hire.ago(30), l) for l in strong + weak + ["F001", "F002"]])
    seed_hiring_proof(made["J01"], strong[:2], weak[:1])
    seed_hire.run({"made": made, "story": {"strong": strong, "weak": weak, "quiet": quiet}, "users": {h: r["id"] for h, r in recs.items()}})


# mock resumes for the hiring demo (fake people, fake contact details)
_TOWNS = ["Hubballi", "Dharwad", "Belagavi", "Gadag"]
_COLLEGES = ["Government Polytechnic Hubballi", "KLE Institute of Technology", "Sri Siddeshwara College", "Karnatak University"]


def _quiet_resume(name, i):
    """Plain words, no tool names: a keyword ATS ranks it low even though the proof is strong."""
    first = (name.split() or ["candidate"])[0].lower()
    return (f"{name}\nEmail: {first}{60 + i}@example.in\nPhone: +91 98450 {13000 + i * 1111}\nAddress: {_TOWNS[(i + 1) % 4]}, Karnataka\n\n"
            "ABOUT ME\nI fix things for the shops on my street. I learned on my phone, mostly at night.\n\n"
            "WHAT I HAVE DONE\nMade a small program that keeps the stock list of a medical shop and tells the owner what to reorder.\n"
            "Moved the shop's paper register into tables and wrote the reports the owner asks for every month.\n\n"
            f"EDUCATION\nClass 12, 2022. Diploma (evening), {_COLLEGES[(i + 1) % 4]}, 2025\n")


def _mock_resume(name, i, strong=True):
    first = (name.split() or ["candidate"])[0].lower()
    head = (f"{name}\nEmail: {first}{40 + i}@example.in\nPhone: +91 98450 {12000 + i * 1111}\n"
            f"Address: {_TOWNS[i % 4]}, Karnataka\n\n")
    if strong:
        return head + (
            "SUMMARY\nSelf taught developer. Class 12 pass, then a diploma. I like small tools that save shop owners time.\n\n"
            f"EDUCATION\nDiploma in Computer Science, {_COLLEGES[i % 4]}, 2024\nClass 12 (PCMB), 2021\n\n"
            "PROJECTS\nShop stock tracker: wrote small programs in Python for my uncle's shop to track stock and print a daily report. "
            "Stores items in SQL tables, finds low stock with a query.\n"
            "Billing helper: a small web page in HTML and JavaScript that adds GST and prints a bill.\n\n"
            "EXPERIENCE\nPart time helper, family shop, 2021 to now: kept the stock sheet, fixed bugs in my own scripts, used Git to keep versions.\n\n"
            "SKILLS\nPython, SQL, Git, debugging, Excel\n\n"
            "LANGUAGES\nKannada, Hindi, English\n")
    return head + (
        "OBJECTIVE\nTo obtain a challenging position in a reputed organisation.\n\n"
        f"EDUCATION\nB.Sc., {_COLLEGES[(i + 2) % 4]}, 2024\n\n"
        "SKILLS\n" + STUFFED + "\n\n"
        "PROJECTS\nStudent management system (college mini project).\n\n"
        "HOBBIES\nCricket, music\n")


# ---------- precomputed proof for the hiring demo (no network: rows look exactly like the live pipeline writes them) ----------
SEED_TAG = "seedproof"


def _gh_checks(user, total, mine, days, span, lines_mine, lines_all, uploads=0, bulk=False, fork=False, template=False,
               readme=1840, live=None, tests=True, acct_days=420, langs="Python 78%, HTML 14%, CSS 8%", msgs=(30, 34)):
    share = mine / max(1, total)
    return [
        {"name": "Owned by the candidate", "ok": True, "detail": f"Repository owner is {user}"},
        {"name": "Original, not a fork", "ok": not fork, "detail": "Forked from another repo" if fork else "Created in this account"},
        {"name": "Candidate wrote most of it", "ok": share >= .6, "detail": f"{mine} of {total} commits ({round(share * 100)}%) by {user}"},
        {"name": "Built over time", "ok": days >= 3, "detail": f"Commits on {days} different day(s), {span}" + (". One-day uploads can mean copied code." if days < 2 else "")},
        {"name": "Explained in a README", "ok": readme > 300, "detail": "Default template README" if readme <= 300 else f"{readme} characters"},
        {"name": "Live demo works", "ok": live, "detail": live and f"https://{user}.github.io" or "No demo link"},
        {"name": "Matches claimed skills", "ok": True, "detail": langs},
        {"name": "Not a common tutorial project", "ok": not template, "detail": "Name matches a common tutorial or clone project" if template else "Unique project name"},
        {"name": "Lines written by the candidate", "ok": lines_mine / lines_all >= .5, "detail": f"{lines_mine} of {lines_all} added lines ({round(lines_mine * 100 / lines_all)}%)"},
        {"name": "Not a one-shot upload", "ok": not (bulk or uploads >= max(1, mine / 2)),
         "detail": f"{uploads} commit(s) uploaded through the browser" if uploads else "Over 90% of the code landed in one week" if bulk else "Code grew commit by commit"},
        {"name": "Meaningful commit messages", "ok": msgs[0] / max(1, msgs[1]) >= .5, "detail": f"{msgs[0]} of {msgs[1]} messages describe the change"},
        {"name": "Has tests", "ok": tests, "detail": "Test files found" if tests else "No test files"},
        {"name": "Account history", "ok": acct_days >= 90, "detail": f"GitHub account {acct_days} days old, {max(1, acct_days // 70)} public repos"},
    ]


def _gh_report(checks, score, commits, days, desc, skills=("S01", "S05"), created="2026-07-02"):
    for c in checks:
        c["by"] = "GitHub"
    band = "verified" if score >= 70 else "needs_defense" if score >= 40 else "unverified"
    return {"exists": True, "score": score, "band": band, "checks": checks, "languages": {"Python": 7800, "HTML": 1400, "CSS": 800},
            "skills": list(skills), "commits": commits, "days": days, "stars": 1, "created": created, "default_branch": "main",
            "description": desc, "method": "github"}


def _cert_report(title, issuer, score, dup=False, issuer_ok=True, edited=False):
    band = "verified" if score >= 70 else "needs_defense" if score >= 40 else "unverified"
    return {"exists": True, "kind": "Course certificate", "score": score, "band": band, "title": title, "issuer": issuer,
            "digest": SEED_TAG + title.replace(" ", "")[:20], "checks": [
                {"name": "Readable document", "ok": True, "by": "Text extraction", "detail": "2 pages, text layer present"},
                {"name": "Issued to the candidate", "ok": True, "by": "Text match", "detail": "Candidate's name found on the certificate"},
                {"name": "Known issuer", "ok": True, "by": "Text match", "detail": issuer},
                {"name": "Confirmed on the issuer's site", "ok": issuer_ok, "by": "Issuer site",
                 "detail": "Roll number found on the issuer's verify page" if issuer_ok else "Verify page did not list this roll number"},
                {"name": "No signs of editing", "ok": not edited, "by": "Rule check", "detail": "Font changes inside the name field" if edited else "None seen"},
                {"name": "Not reused by another account", "ok": not dup, "by": "Duplicate scan",
                 "detail": "Same file uploaded by another account" if dup else "Unique file"}]}


def _turn(tid, kind, q, a, score, move, why, crit, reason):
    return {"task_id": tid, "kind": kind, "question": q, "answer": a, "mode": "voice", "ms": 42000, "score": score,
            "criteria": crit, "quotes": [a[:120]] if score >= 2 else [], "reason": reason, "scorer": "rubric", "move": move, "why": why}


def _interview_row(iid, lid, aid, name, job, turns, integrity, skills_of):
    from .interview import proctor_grade
    tasks = list(dict.fromkeys(t["task_id"] for t in turns))
    scores = {}
    for tid in tasks:
        tt = [t for t in turns if t["task_id"] == tid]
        last = tt[-1]
        scores[tid] = {"score": max(t["score"] for t in tt), "reason": last["reason"], "quotes": last["quotes"], "criteria": last["criteria"], "scorer": "rubric"}
    dyn = {tid: {"en": next(t["question"] for t in turns if t["task_id"] == tid), "skills": skills_of[tid], "keys": [],
                 "why": "built from the resume and project for this job"} for tid in tasks}
    st = {"lang": "en", "name": name, "tasks": tasks, "ti": len(tasks) - 1, "turns": turns, "current": None, "dyn": dyn, "app_id": aid,
          "job": {"title": job["title"], "org": job["org"]}, "used": {}, "persona": "meera", "max_turns": 8, "style": "standard",
          "task_scores": scores, "integrity": proctor_grade(integrity)}
    return st, scores


def _clear_seed_proof():
    with db.conn() as c:
        c.execute("DELETE FROM app_interviews WHERE interview_id LIKE ?", (f"iv_{SEED_TAG}%",))
        c.execute("DELETE FROM interviews WHERE id LIKE ?", (f"iv_{SEED_TAG}%",))
        c.execute("DELETE FROM evidence WHERE detail_json LIKE ?", (f"%iv_{SEED_TAG}%",))
        c.execute("DELETE FROM projects WHERE repo LIKE ? OR url LIKE ?", (f"%{SEED_TAG}%", f"%{SEED_TAG}%"))


def seed_hiring_proof(job_id, strong, weak):
    """Two proven applicants get a verified GitHub project, a certificate and a finished interview for this job; one
    keyword stuffer gets a browser-upload tutorial clone, a reused certificate and a flagged interview. Idempotent."""
    from . import jobs
    job = jobs.get_job(job_id)
    who = strong + weak
    _clear_seed_proof()
    with db.conn() as c:
        names = {r["id"]: r["display_name"] for r in c.execute("SELECT id, display_name FROM learners")}
        apps = {r["learner_id"]: r["id"] for r in c.execute("SELECT id, learner_id FROM applications WHERE job_id=?", (job_id,))}

    def project(lid, user, repo, rep, defense=None, status=None):
        with db.conn() as c:
            c.execute("INSERT INTO projects(learner_id,url,owner,repo,report_json,defense_json,status,created_at) VALUES(?,?,?,?,?,?,?,?)",
                      (lid, f"https://github.com/{user}/{repo}", user, repo, db.dumps(rep), db.dumps(defense), status or rep["band"], "2026-12-08T09:30:00.000Z"))

    def cert(lid, rep):
        with db.conn() as c:
            c.execute("INSERT INTO projects(learner_id,url,owner,repo,report_json,defense_json,status,created_at) VALUES(?,?,?,?,?,?,?,?)",
                      (lid, "sha256:" + rep["digest"], "proof", rep["title"], db.dumps(rep), db.dumps(None), rep["band"], "2026-12-09T10:00:00.000Z"))

    def interview(lid, n, turns, integrity, skills_of):
        aid = apps.get(lid)
        if not aid:
            return
        iid = f"iv_{SEED_TAG}_" + __import__("hashlib").md5(lid.encode()).hexdigest()[:10]
        st, scores = _interview_row(iid, lid, aid, names.get(lid, ""), job, turns, integrity, skills_of)
        with db.conn() as c:
            c.execute("INSERT INTO interviews(id,learner_id,role_id,lang,state_json,status,created_at) VALUES(?,?,?,?,?,?,?)",
                      (iid, lid, job["role_id"], "en", db.dumps(st), "done", f"2026-12-1{n}T11:00:00.000Z"))
            c.execute("INSERT INTO app_interviews(app_id,interview_id,created_at) VALUES(?,?,?)", (aid, iid, f"2026-12-1{n}T11:20:00.000Z"))
            for tid, sc in scores.items():   # the same evidence rows interview.finish writes
                for sid in skills_of[tid]:
                    c.execute("INSERT INTO evidence(learner_id,skill_id,source,level,detail_json,created_at) VALUES(?,?,?,?,?,?)",
                              (lid, sid, "interview", sc["score"], db.dumps({
                                  "text": f"Interview task {tid}: rubric {sc['score']}/4. {sc['reason']}", "quotes": sc["quotes"],
                                  "scorer": "rubric", "interview_id": iid, "criteria": sc["criteria"], "proctor": st["integrity"]}),
                               f"2026-12-1{n}T11:20:00.000Z"))

    C = lambda e, r, t, s: {"example": e, "reasoning": r, "tradeoff or check": t, "specific": s}
    # strong 1: verified, defended project, confirmed certificate, clear interview that agrees with challenges
    if len(strong) > 0:
        lid = strong[0]
        lv = profile.levels(lid)
        u = "dev-" + __import__("hashlib").md5(lid.encode()).hexdigest()[:6]
        rep = _gh_report(_gh_checks(u, 44, 41, 17, "2026-07-02 to 2026-11-20", 3120, 3290, live=True), 84, 41, 17,
                         "Stock and billing tracker for a small shop, Python with a SQLite database.")
        project(lid, u, f"shop-stock-{SEED_TAG}", rep, {
            "questions": [{"q": "In stock.py, why do you check the quantity before saving a sale?", "file": "stock.py", "key": ["quantity"]},
                          {"q": "What does the LEFT JOIN in report.sql give you that a plain JOIN would not?", "file": "report.sql", "key": ["left join"]},
                          {"q": "Two counters sell the last packet at the same time. What happens and how would you stop it?", "file": "stock.py", "key": ["transaction"]}],
            "answers": ["Because if the quantity is less than what is sold the stock goes negative, so I raise an error and the cashier sees a message.",
                        "LEFT JOIN keeps items that had no sales, they show with zero. A plain JOIN would drop them and the report would look complete when it is not.",
                        "Both could read 1 and both save, so stock becomes -1. I would wrap the read and update in one transaction."],
            "grades": [{"score": 4, "reason": "Names the exact check and why it matters."},
                       {"score": 3, "reason": "Correct about LEFT JOIN and its effect on the report."},
                       {"score": 3, "reason": "Spots the race and gives a working fix, no detail on locking."}],
            "files": [], "score": 3.3, "at": "2026-12-10T10:40:00.000Z"}, "defended")
        cert(lid, _cert_report("Programming in Python, NPTEL", "NPTEL (IIT Madras)", 86))
        s1, s2 = ("S01", "S05")
        l1, l2 = max(2, lv.get(s1, 2)), max(2, lv.get(s2, 2))
        interview(lid, 4, [
            _turn("D1", "main", "Your resume says you wrote small programs for your uncle's shop to track stock. Walk me through one bug you fixed in it.",
                  "The daily total was wrong when a sale was returned. I printed each row, saw returns were added not subtracted, fixed the sign and added a test for a return.",
                  l1, "next", "enough evidence for this task", C(True, True, True, True), "Specific bug, clear cause, checked the fix with a test."),
            _turn("D2", "main", "Write a query to find the five items that sold the most this month.",
                  "SELECT item_id, SUM(qty) AS sold FROM sales WHERE sale_date >= date('now','start of month') GROUP BY item_id ORDER BY sold DESC LIMIT 5",
                  min(4, l2 + 1), "harder", "scored well, so raise the difficulty", C(True, True, False, True), "Correct grouping, filter and order."),
            _turn("D2", "harder", "Now some items have no sales this month. The owner wants them listed too, with zero.",
                  "Start from items and LEFT JOIN the month's sales, then COALESCE the sum to 0, because otherwise items without sales disappear.",
                  l2, "next", "enough evidence for this task", C(True, True, True, True), "Uses LEFT JOIN and COALESCE with the reason."),
            _turn("D3", "main", "A teammate pushed code that broke the billing page an hour before closing. What do you do?",
                  "Revert that commit first so billing works, tell the teammate, then fix it properly next morning with them and add a check so it does not happen again.",
                  3, "next", "enough evidence for this task", C(True, True, True, True), "Restores service first, communicates, prevents repeat."),
        ], {"tab_hidden": 0, "paste_blocked": 0}, {"D1": [s1], "D2": [s2], "D3": ["S18"]})
    # strong 2: verified project not defended yet, certificate not confirmed on the issuer site, interview with review flags
    if len(strong) > 1:
        lid = strong[1]
        lv = profile.levels(lid)
        u = "dev-" + __import__("hashlib").md5(lid.encode()).hexdigest()[:6]
        rep = _gh_report(_gh_checks(u, 30, 24, 9, "2026-09-11 to 2026-12-02", 1840, 2400, tests=False, acct_days=160), 76, 24, 9,
                         "Attendance tracker for a coaching class, Flask and SQLite.")
        project(lid, u, f"attendance-{SEED_TAG}", rep)
        cert(lid, _cert_report("Python for Everybody, Coursera", "Coursera", 64, issuer_ok=None))
        interview(lid, 5, [
            _turn("D1", "main", "Your project tracks attendance. How do you stop the same student being marked twice on one day?",
                  "I check in the code if there is already a row for that student and date before inserting.",
                  2, "probe:tradeoff", "scored 2/4 without a trade-off, so ask for one", C(False, True, False, True), "Works, but a race could still insert two rows."),
            _turn("D1", "probe", "What if two teachers mark the same student at the same moment?",
                  "Then both could insert. A unique constraint on student and date in the table would stop it.",
                  3, "next", "enough evidence for this task", C(True, True, True, True), "Moves the rule into the database, correct."),
            _turn("D2", "main", "Find students who missed more than three classes this month.",
                  "SELECT student_id FROM attendance WHERE present = 0 GROUP BY student_id HAVING COUNT(*) > 3",
                  max(0, lv.get("S05", 2) - 2), "next", "enough evidence for this task", C(False, False, False, True), "Missing the month filter; no reasoning given."),
        ], {"tab_hidden": 2, "hidden_s": 25, "blur": 1, "paste_blocked": 1}, {"D1": ["S01"], "D2": ["S05"]})
    # keyword stuffer: tutorial clone pushed in one browser upload, reused certificate file, flagged interview
    if weak:
        lid = weak[0]
        u = "dev-" + __import__("hashlib").md5(lid.encode()).hexdigest()[:6]
        rep = _gh_report(_gh_checks(u, 3, 3, 1, "2026-12-01 to 2026-12-01", 5200, 5200, uploads=3, bulk=True, template=True, readme=120,
                                    tests=False, acct_days=9, msgs=(0, 3)), 34, 3, 1, "", skills=("S01",), created="2026-12-01")
        project(lid, u, f"todo-app-{SEED_TAG}", rep)
        cert(lid, _cert_report("Full stack web development, Udemy", "Udemy", 22, dup=True, issuer_ok=False, edited=True))
        interview(lid, 6, [
            _turn("D1", "main", "Your resume lists Python, SQL, Django, Flask and REST APIs. Tell me about one thing you built with any of them.",
                  "I have built many projects using Python, Django and REST APIs following best practices for scalable applications.",
                  0, "easier", "scored 0/4, so rephrase more simply with a hint", C(False, False, False, False), "Generic, names no project or decision."),
            _turn("D1", "easier", "Pick your todo app. What happens in the code when a user ticks a task as done?",
                  "It updates the task. The status changes to done in the database.",
                  1, "next", "enough evidence for this task", C(False, False, False, False), "Vague; no function, field or check named."),
            _turn("D2", "main", "Write a query for the five most sold items this month.",
                  "SELECT TOP 5 * FROM items ORDER BY sales DESC",
                  1, "next", "enough evidence for this task", C(False, False, False, False), "Ignores the month and the sales table."),
        ], {"tab_hidden": 4, "hidden_s": 70, "paste_blocked": 3, "bulk_insert": 2, "multi_face": 1, "look_away_s": 40},
            {"D1": ["S01"], "D2": ["S05"]})
    for lid in who:   # re-screen with the new evidence
        if apps.get(lid):
            jobs.get_application(apps[lid], refresh=True)


def bank_type(bank, sid):
    kinds = {it["type"] for it in bank.values() if it["skill_id"] == sid}
    return "mcq" if kinds == {"mcq"} else "mixed"


if __name__ == "__main__":
    print("seeded", run(), "learners")
