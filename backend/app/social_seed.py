"""Demo content for the social feed (mock people and mock companies only, PINs random so nobody signs in as them).

About 40 posts across every kind, comments with replies, reactions and follows, so the feed looks alive for asha,
imran and rao. Idempotent: a re-seed removes its own users and every social row first. Job posts are not written
here: social.sync_jobs() turns each open job into a feed post."""
import secrets

from . import auth, db, social

# (handle, learner id) mock learners who post; show_name 1 = they chose their name, 0 = handle only
LEARNERS = [("kunal_codes", "L002", 1, "Python and SQL, building small tools for shops"), ("lakshmi_s", "L003", 1, ""),
            ("basavaraj_qa", "L013", 0, "Manual and API testing, learning Selenium"), ("zoya_it", "L016", 1, "IT support, Linux and networks"),
            ("shweta_dev", "L023", 1, "Junior developer, Flask and React"), ("manju_backend", "L015", 0, ""),
            ("kavya_data", "L030", 1, "Data analyst in the making: Excel, SQL, Pandas"), ("ritu_web", "L037", 1, "Web developer trainee"),
            ("farhan_api", "L036", 0, "Backend trainee, APIs and JSON"), ("meera_support", "L012", 1, "")]
MENTORS = [("mentor_kavitha", "Kavitha Rao", "Senior developer in Bengaluru, mentors freshers from North Karnataka"),
           ("mentor_farhan", "Farhan Sheikh", "Accounts lead at a CA firm, teaches GST and Tally on weekends"),
           ("mentor_deepa", "Deepa Kulkarni", "QA lead, 9 years in testing, likes clean bug reports")]
ORGS = [("org_demo_nimbus", "Nimbus Analytics (demo)", "employer", "nimbus_hr", "Anita from Nimbus"),
        ("org_demo_kaveri", "Kaveri Logistics (demo)", "employer", "kaveri_hr", "Raghav from Kaveri")]


def _ago(days=0, hours=0):
    from .hire import seed_hire
    return seed_hire.ago(days, hours)


def _clear():
    social.ensure()
    handles = [h for h, *_ in LEARNERS] + [h for h, *_ in MENTORS] + [o[3] for o in ORGS]
    with db.conn() as c:
        for t in ("social_posts", "social_comments", "social_reactions", "social_follows", "social_saves", "social_hidden",
                  "social_reports", "social_profiles"):
            c.execute(f"DELETE FROM {t}")
        ids = [r["id"] for r in c.execute(f"SELECT id FROM users WHERE handle IN ({social._ph(len(handles))})", tuple(handles))]
        for uid in ids:
            c.execute("DELETE FROM org_members WHERE user_id=?", (uid,))
            c.execute("DELETE FROM tokens WHERE user_id=?", (uid,))
        c.executemany("DELETE FROM users WHERE handle=?", [(h,) for h in handles])


def _profile(uid, show_name=0, headline="", auto=0):
    with db.conn() as c:
        c.execute("DELETE FROM social_profiles WHERE user_id=?", (uid,))
        c.execute("INSERT INTO social_profiles(user_id,show_name,headline,auto_proof,auto_kinds_json,show_institution,opted_at,updated_at) "
                  "VALUES(?,?,?,?,?,?,?,?)", (uid, show_name, headline, auto, db.dumps({}), 0, _ago(20) if auto else None, db.now()))


def _post(uid, kind, body, at, org_id=None, title="", link=None, tags=(), proof=None, ref=None, mentions=()):
    pid = social._id("sp")
    with db.conn() as c:
        c.execute("INSERT INTO social_posts(id,author_id,org_id,kind,title,body,link_json,tags_json,proof_json,ref,job_id,mentions_json,created_at) "
                  "VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)",
                  (pid, uid, org_id, kind, title, body, db.dumps(link) if link else None, db.dumps(list(tags)),
                   db.dumps(proof) if proof else None, ref, None, db.dumps(list(mentions)), at))
    return pid


def _gh(owner, repo, desc, lang, stars):
    return {"url": f"https://github.com/{owner}/{repo}", "host": "github.com", "kind": "github", "owner": owner, "repo": repo,
            "title": f"{owner}/{repo}", "desc": desc, "language": lang, "stars": stars}


# open jobs from the two partner companies, so the demo learners have matched jobs they have not applied to yet
# (handle, role, title, location, pay, deadline, days ago, description)
PARTNER_JOBS = [
    ("kaveri_hr", "J05", "IT support executive, fleet tracking", "Hubballi", "Rs 19,000 a month", "2027-02-05", 3,
     "Keep the truck tracking system and the depot computers running: Linux basics, networks, and calm help on the phone."),
    ("kaveri_hr", "J06", "Customer support executive, Kannada and Hindi", "Hubballi", "Rs 17,000 a month", "2027-02-15", 5,
     "Answer drivers and customers on calls and chat, log every issue as a ticket and follow it to the end."),
    ("nimbus_hr", "J04", "QA tester trainee", "Dharwad, hybrid", "Rs 16,000 a month", "2027-02-20", 4,
     "Test our dashboards before every release: write test cases, find bugs, report them so a developer can replay them."),
    ("nimbus_hr", "J03", "Junior data analyst, February batch", "Dharwad", "Rs 20,000 a month", "2027-02-28", 6,
     "Clean messy sales data, answer questions with SQL and Excel, and explain three charts to a shop owner."),
]


def _partner_jobs(U):
    from . import jobs
    with db.conn() as c:
        old = [r["job_id"] for r in c.execute("SELECT job_id FROM job_specs WHERE org_id IN ('org_demo_nimbus','org_demo_kaveri')")]
        for jid in old:
            c.execute("DELETE FROM applications WHERE job_id=?", (jid,))
            c.execute("DELETE FROM job_specs WHERE job_id=?", (jid,))
            c.execute("DELETE FROM jobs WHERE id=?", (jid,))
        recs = {r["handle"]: dict(r) for r in c.execute("SELECT * FROM users WHERE handle IN ('nimbus_hr','kaveri_hr')")}
    for h, role, title, loc, pay, dl, d, body in PARTNER_JOBS:
        if h in recs:
            jobs.create_job(recs[h], title, role, loc, body, kind="job", pay=pay, deadline=dl, at=_ago(d, 2))


def seed_demo():
    from .hire import core
    _clear()
    with db.conn() as c:
        users = {r["handle"]: dict(r) for r in c.execute("SELECT id, handle, role, learner_id FROM users")}
        have_l = {r["id"] for r in c.execute("SELECT id FROM learners")}
    U = {h: u["id"] for h, u in users.items()}
    for h, lid, show, head in LEARNERS:
        if lid not in have_l:
            continue
        U[h] = auth.create_user("learner", h, secrets.token_hex(8), lid)
        _profile(U[h], show, head, auto=1)
    for h, name, head in MENTORS:
        U[h] = auth.create_user("mentor", h, secrets.token_hex(8), None, name)
        _profile(U[h], 1, head)
    for oid, name, kind, h, person in ORGS:
        core.ensure_org(oid, name, kind, {"city": "Hubballi"})
        U[h] = auth.create_user("recruiter", h, secrets.token_hex(8), None, name)
        core.add_member(U[h], oid, "admin", person)
    _partner_jobs(U)
    for h in ("asha", "imran"):
        if h in U:
            _profile(U[h], 0, "", auto=1 if h == "asha" else 0)
    org = {"rao": "org_rao", "menon": "org_cell", "nimbus_hr": "org_demo_nimbus", "kaveri_hr": "org_demo_kaveri"}
    P = {}

    def post(key, h, kind, body, at, **kw):
        if h not in U:
            return None
        P[key] = _post(U[h], kind, body, at, org_id=org.get(h) if kind in ("company", "institution") else None, **kw)
        return P[key]

    # ---- company and placement cell updates
    post("rao1", "rao", "company", "We hired two support associates this month without asking a single person for their marks. Both showed us "
         "proven Troubleshooting and Customer handling on HireUp, then did a 20 minute call with our team. One of them learnt "
         "everything on a basic phone. If you are preparing, prove the skill, we will see it.", _ago(0, 5))
    post("rao2", "rao", "company", "Small tip from our hiring team: when you link a GitHub project, write a README that says what problem "
         "it solves and how to run it. We read the README before the code.", _ago(2, 3), tags=["S04", "S16"])
    post("rao3", "rao", "company", "Our web development interns finished their first month. They shipped the appointment page for 14 "
         "clinics. Proud of this batch. Applications for the next batch are open in Jobs.", _ago(4, 1), tags=["S29", "S03"])
    post("nim1", "nimbus_hr", "company", "Nimbus Analytics is opening a junior data analyst batch in Dharwad in February. We look at proven "
         "SQL, Excel and Data cleaning. No degree cut off. Follow us to see the job when it opens.", _ago(1, 2), tags=["S05", "S10", "S12"])
    post("nim2", "nimbus_hr", "company", "What a good take home looks like for us: a small messy dataset, cleaned, three clear charts, and "
         "five lines on what you would tell a shop owner. That is it.", _ago(5, 4), tags=["S12", "S13"])
    post("kav1", "kaveri_hr", "company", "Kaveri Logistics runs 40 trucks between Hubballi and Pune. We need people who can keep our "
         "tracking system running: Linux basics, networking and patience on the phone. Kannada and Hindi both help.",
         _ago(3, 6), tags=["S21", "S20", "S24"])
    post("cell1", "menon", "institution", "Placement drive on 15 January: four companies, support, testing and accounts roles. Students "
         "who have proven at least two skills for the role get a direct interview slot. Register from the Jobs tab.",
         _ago(0, 9), title="Campus placement drive, 15 January")
    post("cell2", "menon", "institution", "Mock interview day this Friday in the seminar hall. Try the AI interview on HireUp first, "
         "then sit with a faculty member for 10 minutes of feedback. Bring your phone and earphones.", _ago(2, 8),
         title="Mock interview day, Friday")
    post("cell3", "menon", "institution", "Congratulations to the 11 students who passed the technical round this week. Your proof posts "
         "are in the feed, and every one of them has a verify link a company can check.", _ago(1, 20))

    # ---- mentor tips
    post("tip1", "mentor_kavitha", "tip", "Before you ask for help with a bug, write down three things: what you expected, what happened, "
         "and the smallest input that shows it. Half the time you will find the bug while writing it.", _ago(0, 3), tags=["S07", "S32"])
    post("tip2", "mentor_farhan", "tip", "GST tip: learn the difference between CGST plus SGST and IGST with one example of a sale inside "
         "Karnataka and one to Maharashtra. Interviewers ask this in the first five minutes.", _ago(1, 7), tags=["S60", "S57"])
    post("tip3", "mentor_deepa", "tip", "A good bug report fits on a phone screen: title, steps, expected, actual, one screenshot. "
         "Testers who write like this get hired faster. @imran your last report was close, add the expected result.",
         _ago(0, 14), tags=["S09", "S30"], mentions=["imran"])
    post("tip4", "mentor_kavitha", "tip", "SQL practice that actually helps: take your own phone bill or a shop's sales book, put it in a "
         "table, and answer five real questions with GROUP BY. Then prove SQL on HireUp.", _ago(3, 2), tags=["S05"])
    post("tip5", "mentor_deepa", "tip", "Learning Selenium? First learn to write test cases by hand for a login page. Tools change, "
         "good test cases do not.", _ago(5, 1), tags=["S30", "S09"])

    # ---- learner posts
    post("k1", "kunal_codes", "post", "Built a billing tool for my uncle's medical shop in Gadag: Python and SQLite, prints a GST bill and "
         "tracks stock. It runs on a 6 year old laptop. Code and README below. Feedback welcome.", _ago(0, 7),
         link=_gh("kunal-demo", "medshop-billing", "Billing and stock for a small medical shop. Python, SQLite, prints GST bills.", "Python", 12),
         tags=["S01", "S05"])
    post("z1", "zoya_it", "post", "Three weeks ago I could not explain DNS. Today I fixed the Wi-Fi in our college lab by finding the "
         "wrong DNS server in the router. Small win, but it was real.", _ago(0, 11), tags=["S20", "S23"])
    post("s1", "shweta_dev", "post", "Question for developers here: for a first job, is it better to show one big project or three small "
         "ones? I have a Flask to-do app, a weather page and a half done chat app.", _ago(1, 1), tags=["S28", "S29"])
    post("b1", "basavaraj_qa", "post", "Wrote 42 test cases for a bus ticket booking page as practice. Found that the date picker lets you "
         "book a bus in the past. Sharing my sheet for anyone learning testing.", _ago(1, 5),
         link={"url": "https://docs.example.org/sheets/bus-booking-tests", "host": "docs.example.org", "kind": "web",
               "title": "Bus booking test cases (sheet)", "desc": ""}, tags=["S30", "S09"])
    post("kd1", "kavya_data", "post", "Cleaned the rainfall data for Dharwad district from 2015 to 2024 and made three charts. The June "
         "rains are getting later every year. Notebook on GitHub.", _ago(1, 13),
         link=_gh("kavya-demo", "dharwad-rainfall", "Rainfall in Dharwad district, cleaned and charted with Pandas.", "Jupyter Notebook", 7),
         tags=["S12", "S13", "S14"])
    post("r1", "ritu_web", "post", "Made a one page site for a tailoring shop near our house. She now gets orders on WhatsApp from the "
         "site. Live demo below. My first paying work: 1,500 rupees.", _ago(2, 2),
         link={"url": "https://ritu-tailor-demo.vercel.app", "host": "ritu-tailor-demo.vercel.app", "kind": "demo",
               "title": "Sri Durga Tailors", "desc": ""}, tags=["S03", "S29"])
    post("f1", "farhan_api", "post", "Today I learnt why my API returned 200 even when it failed. Always return the right status code. "
         "Rewrote my error handling and the tests finally make sense.", _ago(2, 9), tags=["S08", "S28"])
    post("m1", "meera_support", "post", "Handled my first angry customer call in the practice task. The trick that worked: repeat the "
         "problem back in their words before giving any solution.", _ago(3, 4), tags=["S24", "S17"])
    post("l1", "lakshmi_s", "post", "Is anyone else preparing for support roles in Kannada and English? Let us make a small practice "
         "group. I can help with ticketing tools, need help with networking basics.", _ago(3, 12), tags=["S25", "S20"])
    post("mb1", "manju_backend", "post", "Finished the backend trainee track. The hardest part was not code, it was explaining my "
         "design in the AI interview. Practise speaking about your project out loud.", _ago(4, 5), tags=["S28", "S17"])
    post("k2", "kunal_codes", "post", "Read every comment on my billing tool post. Added barcode search and a backup button. Thank you "
         "@shweta_dev for the idea about daily backups.", _ago(0, 1), tags=["S01"], mentions=["shweta_dev"])
    post("pr1", "priya", "post", "Passed my first GST return practice without a single mismatch. Two months ago I did not know what "
         "ITC was. Studying in Hindi helped a lot.", _ago(2, 15), tags=["S60"])
    post("ka1", "karthik", "post", "Temperature logger on an Arduino, logs to an SD card every minute, runs a week on a power bank. "
         "Schematic and code in the repo.", _ago(3, 18),
         link=_gh("karthik-demo", "temp-logger", "Arduino temperature logger with SD card and low power sleep.", "C++", 21), tags=["S35", "S33"])
    post("sa1", "sana", "post", "My model scored 0.91 accuracy, then I checked the confusion matrix and it was predicting the majority "
         "class for almost everything. Lesson learnt: look at precision and recall, not just accuracy.", _ago(4, 9), tags=["S53", "S15"])
    post("asha1", "asha", "post", "Started practising support calls in Kannada and English. Today I learnt to write a ticket that the "
         "next person can understand without calling me. Small steps.", _ago(1, 3), tags=["S25", "S16"])
    post("imran1", "imran", "post", "Practising API testing with a free weather API. Found that it returns a 500 for a city name with a "
         "space. Writing it up properly as a bug report.", _ago(2, 4), tags=["S09", "S08"])

    # ---- proof posts (made from verified events in a live system; here labelled demo refs)
    def proof(key, h, at, **pr):
        return post(key, h, "proof", "", at, proof=pr, tags=[pr["skill_id"]] if pr.get("skill_id") else [], ref=f"demo:{key}")
    proof("pf1", "kunal_codes", _ago(0, 6), event="skill", skill_id="S05", skill="SQL", level=3, source="items", code="482913507")
    proof("pf2", "zoya_it", _ago(0, 16), event="skill", skill_id="S21", skill="Linux basics", level=2, source="task", code="318204776")
    proof("pf3", "shweta_dev", _ago(1, 9), event="technical", skill_id="S28", skill="Backend development", level=3, source="technical",
          code="770215348")
    proof("pf4", "kavya_data", _ago(2, 0), event="credential", source="credential", code="905318442")
    proof("pf5", "karthik", _ago(2, 11), event="project", state="defended", url="https://github.com/karthik-demo/temp-logger",
          repo="karthik-demo/temp-logger", score=82, source="project", code="611470925")
    proof("pf6", "basavaraj_qa", _ago(3, 1), event="league", division="Gold", week="2026-W50", source="league", code="244918063")
    proof("pf7", "meera_support", _ago(3, 7), event="skill", skill_id="S24", skill="Customer handling", level=3, source="interview",
          code="530771294")
    proof("pf8", "priya", _ago(4, 2), event="skill", skill_id="S60", skill="GST and Indian taxation", level=2, source="task",
          code="187642093")
    proof("pf9", "ritu_web", _ago(5, 3), event="project", state="verified", url="https://github.com/ritu-demo/tailor-site",
          repo="ritu-demo/tailor-site", score=74, source="project", code="402886517")

    # ---- comments (some with replies)
    def cm(key, h, body, at, parent=None):
        if key not in P or h not in U:
            return None
        cid = social._id("sc")
        with db.conn() as c:
            c.execute("INSERT INTO social_comments(id,post_id,parent_id,author_id,body,created_at) VALUES(?,?,?,?,?,?)",
                      (cid, P[key], parent, U[h], body, at))
        return cid
    a = cm("k1", "shweta_dev", "Nice work. Add a daily backup to a pen drive, shop owners lose data when the laptop dies.", _ago(0, 6))
    cm("k1", "kunal_codes", "Good idea, adding it this week.", _ago(0, 5), a)
    cm("k1", "mentor_kavitha", "Clear README. Next step: write two tests for the GST calculation, that is where bugs cost money.", _ago(0, 4))
    cm("k1", "rao", "This is the kind of project we like to see. Would love to hear you explain the stock logic.", _ago(0, 3))
    b = cm("s1", "mentor_kavitha", "One finished project you can explain fully beats three half done ones. Finish the chat app or drop it.",
           _ago(0, 22))
    cm("s1", "shweta_dev", "That makes sense. Finishing the chat app first.", _ago(0, 20), b)
    cm("s1", "farhan_api", "Agree. In my interview they asked only about one project, for 15 minutes.", _ago(0, 19), b)
    cm("z1", "lakshmi_s", "This is a real win. DNS confused me for weeks.", _ago(0, 10))
    cm("z1", "kaveri_hr", "Exactly the kind of fix our depot staff need every week.", _ago(0, 8))
    c1 = cm("rao1", "asha", "Does the 20 minute call happen in Kannada too?", _ago(0, 4))
    cm("rao1", "rao", "Yes. Kannada, Hindi or English, your choice.", _ago(0, 3), c1)
    cm("rao1", "meera_support", "Thank you for not asking for marks. It matters to people like me.", _ago(0, 2))
    cm("cell1", "lakshmi_s", "Which companies are coming for support roles?", _ago(0, 8))
    cm("tip3", "imran", "Thank you, adding the expected result from now on.", _ago(0, 12))
    cm("tip3", "basavaraj_qa", "Saving this. Phone screen rule is a good one.", _ago(0, 10))
    cm("kd1", "nimbus_hr", "Lovely charts. The June shift is a good finding, write five lines on what a farmer should do with it.", _ago(1, 10))
    cm("kd1", "kavya_data", "Will do, thank you.", _ago(1, 9))
    cm("r1", "zoya_it", "Your first paying work, congratulations.", _ago(2, 0))
    cm("pf1", "mentor_kavitha", "Level 3 SQL is solid. Well done.", _ago(0, 5))
    cm("pf3", "rao", "Congratulations on clearing the technical round.", _ago(1, 6))
    cm("pf5", "menon", "Proud of you Karthik.", _ago(2, 9))
    cm("f1", "mentor_kavitha", "Good lesson. 200 with an error message inside is a common trap.", _ago(2, 7))
    cm("asha1", "mentor_deepa", "Clear tickets are underrated. Keep going.", _ago(1, 1))
    cm("asha1", "lakshmi_s", "Let us practise together, I am also preparing for support.", _ago(0, 23))
    cm("imran1", "basavaraj_qa", "Nice catch. Add the exact request in the report so they can replay it.", _ago(2, 2))
    cm("sa1", "kavya_data", "Same thing happened to me. Precision and recall saved me.", _ago(4, 6))
    cm("mb1", "shweta_dev", "So true, I practised explaining my Flask app to my sister first.", _ago(4, 2))
    cm("tip2", "priya", "This question came up in my practice interview.", _ago(1, 4))

    # ---- reactions: a deterministic spread so counts look natural
    people = [h for h in U if h in {x[0] for x in LEARNERS} | {"asha", "imran", "rao", "menon", "priya", "karthik", "sana",
                                                              "mentor_kavitha", "mentor_deepa", "mentor_farhan", "nimbus_hr", "kaveri_hr"}]
    kinds = ["like", "like", "celebrate", "insightful", "like", "celebrate"]
    rows = []
    for i, (key, pid) in enumerate(sorted(P.items())):
        n = 3 + (i * 7) % 11
        if key.startswith("pf"):
            n += 4
        for j, h in enumerate(people[(i * 3) % len(people):] + people[:(i * 3) % len(people)]):
            if j >= n or (h == "asha" and key in ("rao1",)):
                continue
            k = "celebrate" if key.startswith("pf") and j % 2 == 0 else "insightful" if key.startswith("tip") and j % 2 == 0 else kinds[(i + j) % 6]
            rows.append((pid, U[h], k, _ago(0, j)))
    with db.conn() as c:
        c.executemany("INSERT INTO social_reactions(post_id,user_id,kind,created_at) VALUES(?,?,?,?)", rows)

    # ---- follows
    def fol(h, target=None, org_id=None):
        if h not in U:
            return
        kind, tid = ("org", org_id) if org_id else ("user", U.get(target))
        if not tid:
            return
        with db.conn() as c:
            c.execute("INSERT INTO social_follows(follower_id,target_kind,target_id,created_at) VALUES(?,?,?,?)", (U[h], kind, tid, _ago(6)))
    for t in ("lakshmi_s", "meera_support", "mentor_deepa", "zoya_it"):
        fol("asha", t)
    fol("asha", org_id="org_rao")
    fol("asha", org_id="org_cell")
    for t in ("basavaraj_qa", "mentor_deepa", "farhan_api"):
        fol("imran", t)
    fol("imran", org_id="org_demo_nimbus")
    for t in ("kunal_codes", "shweta_dev", "meera_support"):
        fol("rao", t)
    for h, *_ in LEARNERS:
        fol(h, org_id="org_rao")
        fol(h, "mentor_kavitha")
    fol("lakshmi_s", "asha")
    fol("meera_support", "asha")
    fol("basavaraj_qa", "imran")
    social.sync_jobs(force=True)
    return {"posts": len(P), "comments": True}
