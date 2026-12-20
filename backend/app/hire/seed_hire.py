"""Rich hiring demo (mock data only): orgs, team, a placement cell with students and consents, about 100 applications
with back-dated stage events, then each package's seed_demo(ctx) in a fixed order.

Called from seed.seed_hiring(): setup() before the demo jobs are posted (so jobs land in the right org), run() at the
end. Everything here goes through jobs.apply and core.transition / core.reveal, so the rows look exactly like live ones.
"""
import hashlib
import logging
import random
from datetime import datetime, timedelta, timezone

from .. import claims, data, db, profile
from . import core, schema

log = logging.getLogger("hire.seed")

ORGS = [("org_rao", "Rao Softworks (demo)", "employer", {"city": "Hubballi"}),
        ("org_cell", "KLE Tech placement cell (demo)", "institution", {"city": "Hubballi", "college_tier": "mock"})]
TEAM = [("rao", "org_rao", "admin", "Rao"), ("divya", "org_rao", "hiring_manager", "Divya"), ("joseph", "org_rao", "interviewer", "Joseph"),
        ("menon", "org_cell", "tpo", "Menon"), ("shetty", "org_cell", "recruiter", "Shetty")]
KEEP_OUT = {"L032"}   # imran: a clean demo learner with no applications


def ago(days=0, hours=0, minutes=0):
    t = datetime.now(timezone.utc) - timedelta(days=days, hours=hours, minutes=minutes)
    return t.strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"


def clear():
    """Every hiring table, so a re-seed starts clean (orgs and members are rebuilt by setup)."""
    with db.conn() as c:
        for t in schema.ALL:
            c.execute(f"DELETE FROM {t}")


def setup():
    clear()
    for oid, name, kind, meta in ORGS:
        core.ensure_org(oid, name, kind, meta)
    with db.conn() as c:
        users = {r["handle"]: r["id"] for r in c.execute("SELECT id, handle FROM users WHERE role='recruiter'")}
        for h, oid, role, nm in TEAM:
            if h in users:
                c.execute("UPDATE users SET org=? WHERE id=?", (dict((o[0], o[1]) for o in ORGS)[oid], users[h]))
    for h, oid, role, nm in TEAM:
        if h in users:
            core.add_member(users[h], oid, role, nm)
    return users


# ---------------------------------------------------------------- mock resumes (fake people, fake contact details)
TOWNS = ["Hubballi", "Dharwad", "Belagavi", "Gadag", "Haveri", "Karwar"]
COLLEGES = ["Government Polytechnic Hubballi", "KLE Institute of Technology", "Sri Siddeshwara College", "Karnatak University",
            "JSS College Dharwad", "Basaveshwar Engineering College"]


def resume(name, i, lid, kind, job_keywords=()):
    first = (name.split() or ["candidate"])[0].lower()
    h = int(hashlib.md5(lid.encode()).hexdigest()[:6], 16)
    head = (f"{name}\nEmail: {first}.{h % 900 + 100}@example.in\nPhone: +91 9{h % 9}845 {10000 + h % 89999}\n"
            f"Address: {TOWNS[h % len(TOWNS)]}, Karnataka\n\n")
    col = COLLEGES[h % len(COLLEGES)]
    t = kind % 10
    if t == 0:
        body = ("SUMMARY\nSelf taught. I like small tools that save shop owners time.\n\n"
                f"EDUCATION\nDiploma in Computer Science, {col}, 2024\n\n"
                "PROJECTS\nShop stock tracker in Python with a SQL table for items and a daily report.\n\n"
                "SKILLS\nPython, SQL, Git, debugging, Excel\n")
    elif t == 1:
        body = ("OBJECTIVE\nSeeking a role in a growing company where I can use my skills.\n\n"
                f"EDUCATION\nB.Sc., {col}, 2024\n\nSKILLS\n" + ", ".join(job_keywords or ["Python", "SQL", "Java", "HTML", "CSS"]) +
                ", teamwork, communication, MS Office\n\nPROJECTS\nCollege mini project.\n")
    elif t == 2:
        body = ("WORK\nSales helper at a mobile shop, 2 years. Talked to customers in Kannada and Hindi, solved phone set up problems.\n\n"
                f"EDUCATION\nPUC, 2022. B.Com (pursuing), {col}\n\nSKILLS\nExcel, typing, customer handling\n")
    elif t == 3:
        body = ("EXPERIENCE\nHelp desk volunteer at college. Reset passwords, fixed printer and Wi-Fi issues, wrote short notes for each ticket.\n\n"
                f"EDUCATION\nBCA, {col}, 2025\n\nSKILLS\nTroubleshooting, networking basics, customer support, written English\n")
    elif t == 4:
        body = ("PROJECTS\nPortfolio page in HTML, CSS and JavaScript. A small React to-do list with local storage.\n\n"
                f"EDUCATION\nB.E. (CSE), {col}, 2025\n\nSKILLS\nHTML, CSS, JavaScript, React, Git\n")
    elif t == 5:
        body = ("PROJECTS\nCleaned the college canteen sales sheet in Excel and made a pivot table of the best selling items. "
                "Wrote SQL queries on a sample database.\n\n"
                f"EDUCATION\nB.Sc. Statistics, {col}, 2025\n\nSKILLS\nExcel, SQL, statistics, charts\n")
    elif t == 6:
        body = ("EXPERIENCE\nArticle trainee at a CA office for 6 months: journal entries, bank reconciliation, GST returns in Tally.\n\n"
                f"EDUCATION\nB.Com, {col}, 2025\n\nSKILLS\nTally, GST, bookkeeping, Excel\n")
    elif t == 7:
        body = ("PROJECTS\nTemperature logger on an Arduino with an LCD. Repaired a fan regulator circuit.\n\n"
                f"EDUCATION\nDiploma in Electronics, {col}, 2024\n\nSKILLS\nEmbedded C, circuits, soldering, multimeter\n")
    elif t == 8:
        body = (f"OBJECTIVE\nFresher looking for a first job. Ready to learn.\n\nEDUCATION\nB.A., {col}, 2025\n\n"
                "SKILLS\nMS Office, internet, communication\n\nHOBBIES\nCricket, reading\n")
    else:
        body = ("SKILLS\n" + ", ".join(job_keywords or []) + ", " + ", ".join(job_keywords or []) + "\n\n"
                f"EDUCATION\nB.Tech, {col}, 2025\n\nPROJECTS\nE-commerce website (team of 5).\n")
    return head + body + "\nLANGUAGES\nKannada, Hindi, English\n"


# ---------------------------------------------------------------- mock interviews for later stages
def interview(app_id, lid, job, at, integrity=None):
    from ..seed import SEED_TAG, _interview_row, _turn
    lv = profile.levels(lid)
    need = job["skills"][:3]
    turns, skills_of = [], {}
    for k, s in enumerate(need):
        tid = f"D{k + 1}"
        sc = max(1, min(4, lv.get(s["skill_id"], 1)))
        crit = {"example": sc >= 2, "reasoning": sc >= 2, "tradeoff or check": sc >= 3, "specific": sc >= 2}
        turns.append(_turn(tid, "main", f"Tell me about a time you used {s['name']} on real work. What did you do and why?",
                           f"I used {s['name']} on a small task for a shop. First I checked the input, then I tried a fix and tested it with a few cases "
                           f"because a wrong total costs money.", sc, "next", "enough evidence for this task", crit,
                           "Specific example with a reason and a check." if sc >= 3 else "Some detail, reasoning could go further."))
        skills_of[tid] = [s["skill_id"]]
    iid = f"iv_{SEED_TAG}_" + hashlib.md5(app_id.encode()).hexdigest()[:10]
    st, scores = _interview_row(iid, lid, app_id, "", job, turns, integrity or {"tab_hidden": 0}, skills_of)
    with db.conn() as c:
        c.execute("INSERT INTO interviews(id,learner_id,role_id,lang,state_json,status,created_at) VALUES(?,?,?,?,?,?,?)",
                  (iid, lid, job["role_id"], "en", db.dumps(st), "done", at))
        c.execute("INSERT INTO app_interviews(app_id,interview_id,created_at) VALUES(?,?,?)", (app_id, iid, at))
        for tid, sc in scores.items():
            for sid in skills_of[tid]:
                c.execute("INSERT INTO evidence(learner_id,skill_id,source,level,detail_json,created_at) VALUES(?,?,?,?,?,?)",
                          (lid, sid, "interview", sc["score"], db.dumps({
                              "text": f"Interview task {tid}: rubric {sc['score']}/4. {sc['reason']}", "quotes": sc["quotes"],
                              "scorer": "rubric", "interview_id": iid, "criteria": sc["criteria"]}), at))


# ---------------------------------------------------------------- helpers
_LV = {}


def fit(lid, job):
    lv = _LV.get(lid)
    if lv is None:
        lv = _LV[lid] = profile.levels(lid)
    return sum(min(lv.get(s["skill_id"], 0), s["min_level"]) for s in job["skills"])


def pick(job, n, exclude, rng):
    """n learners for a job: mostly good fits, some random, so the list has a spread."""
    from .. import data as d
    pool = [l for l in d.learners() if l not in exclude and l not in KEEP_OUT]
    pool.sort(key=lambda l: (-fit(l, job), l))
    top = pool[:max(1, int(n * .55))]
    rest = [l for l in pool[len(top):]]
    rng.shuffle(rest)
    return top + rest[:n - len(top)]


def resume_for_job(lid, i, job, name):
    kinds = {"J01": [0, 0, 1, 5, 4, 8, 0, 9, 5, 0], "J06": [3, 3, 2, 3, 8, 1, 3, 2, 9, 3], "J02": [4, 4, 0, 1, 4, 8, 4, 9, 4, 0],
             "J17": [6, 6, 2, 6, 5, 8, 6, 1, 6, 6], "J09": [7, 7, 7, 8, 7, 1, 7, 7, 9, 7]}.get(job["role_id"], list(range(10)))
    return resume(name, i, lid, kinds[i % len(kinds)], job.get("keywords") or [])


class Spread:
    """Walks one application through the stages with back-dated events. who = cx for recruiter moves."""

    def __init__(self, cx, job):
        self.cx, self.job = cx, job

    def go(self, aid, lid, path, start_days, done_iv=False, reveal_reason=None, reason=None, integrity=None):
        backdate(aid, start_days + .5)
        t = start_days
        step = max(.6, start_days / (len(path) + 2))
        for to in path:
            t = max(0.05, t - step)
            at = ago(t)
            if to == "withdrawn":
                core.transition({"learner_id": lid}, aid, "withdrawn", note="Took another offer", at=at)
                continue
            if to == "not_now":
                core.transition(self.cx, aid, "not_now", reason or "skill_level", "Skill level below what this role needs", at=at)
                continue
            if to == "offer":
                if not core.is_revealed(aid):
                    core.reveal(self.cx, aid, "offer", at=at)
                with db.conn() as c:
                    c.execute("INSERT INTO scorecards(id,app_id,interviewer_id,ratings_json,recommendation,notes,status,assigned_by,created_at,submitted_at)"
                              " VALUES(?,?,?,?,?,?,?,?,?,?)",
                              (core.new_id("sc"), aid, self.team.get("divya") or self.cx["user_id"], db.dumps([]), "yes",
                               "Clear explanations in the panel.", "submitted", self.cx["user_id"], at, at))
            if to == "hired":
                with db.conn() as c:
                    c.execute("UPDATE offers SET status='accepted', answered_at=? WHERE app_id=?", (at, aid))
            core.transition(self.cx, aid, to, None, "", at=at)
            if to == "interview" and done_iv:
                interview(aid, lid, self.job, ago(max(0.02, t - step / 2)), integrity)
                from .. import jobs
                jobs.get_application(aid, refresh=True)
            if to == "shortlisted" and reveal_reason:
                core.reveal(self.cx, aid, reveal_reason, at=ago(max(0.02, t - step / 3)))
            if to == "offer":
                with db.conn() as c:
                    c.execute("INSERT INTO offers(id,app_id,pay,start_date,location,reply_by,note,status,decline_reason,by_user,at,answered_at)"
                              " VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",
                              (core.new_id("off"), aid, self.job.get("pay") or "As posted", "2027-01-15", self.job.get("location") or "",
                               ago(-5)[:10], "Mock offer for the demo.", "sent", None, self.cx["user_id"], at, None))


def backdate(aid, days):
    """Make an application at least `days` old (its first event, snapshot and applied message move with it)."""
    with db.conn() as c:
        r = c.execute("SELECT created_at FROM applications WHERE id=?", (aid,)).fetchone()
        if not r or core.days_between(r["created_at"]) >= days:
            return
        at = ago(days)
        c.execute("UPDATE applications SET created_at=?, updated_at=? WHERE id=?", (at, at, aid))
        c.execute("UPDATE app_snapshots SET at=? WHERE app_id=? AND cycle=1", (at, aid))
        c.execute("UPDATE app_events SET at=? WHERE app_id=? AND from_stage IS NULL", (at, aid))
        c.execute("UPDATE messages SET at=? WHERE app_id=? AND template_key='stage.applied'", (at, aid))


def run(ctx):
    """ctx from seed.seed_hiring: {"made": {role_id: job_id}, "story": {...}, "users": {handle: user_id}}."""
    from .. import jobs
    _LV.clear()
    rng = random.Random(7)
    users = ctx["users"]
    with db.conn() as c:
        urows = {r["handle"]: dict(r) for r in c.execute("SELECT * FROM users")}
        names = {r["id"]: r["display_name"] for r in c.execute("SELECT id, display_name FROM learners")}
    cx = {h: core.context(urows[h]) for h in ("rao", "divya", "joseph", "menon", "shetty") if h in urows}
    made = ctx["made"]
    J = {k: jobs.get_job(v) for k, v in made.items() if v}

    # placement cell: 45 kit learners + the two field demos, consents
    lids = sorted(data.learners())
    cell = [l for l in lids if int(l[1:]) % 8 in (0, 3, 5)][:44] + ["L031", "F001", "F002"]
    cell = list(dict.fromkeys(cell))
    for i, l in enumerate(cell):
        with db.conn() as c:
            c.execute("INSERT INTO learner_institution(learner_id,org_id,batch,branch,created_at) VALUES(?,?,?,?,?)",
                      (l, "org_cell", "2026" if i % 2 else "2027", ["CSE", "ECE", "BCom"][i % 3], ago(120)))
    no_share = set(cell[5:8])
    every = lids + [d for d in ("F001", "F002", "F003", "F004", "F005")]
    for i, l in enumerate(every):
        core.set_consent(l, "discover", i % 7 != 3, at=ago(60))   # about 85% discoverable
        if l in cell:
            core.set_consent(l, "share_institution", l not in no_share, at=ago(60))

    # extra rao jobs: one closed long ago (retention alert), one draft
    rao_u = urows["rao"]
    closed = jobs.create_job(rao_u, "Data entry operator", "J03", "Hubballi", "Enter and check billing data for clinics.",
                             kind="job", pay="Rs 14,000 a month", deadline=ago(95)[:10], at=ago(110))
    draft = jobs.create_job(rao_u, "Backend trainee (draft)", "J08", "Hubballi, hybrid", "", status="draft", at=ago(2))
    made_all = {**made, "closed": closed["id"], "draft": draft["id"]}

    # resumes: back-dated so the application snapshot is the latest upload at apply time
    applicants_of = {k: set() for k in made_all}
    with db.conn() as c:
        for r in c.execute("SELECT job_id, learner_id FROM applications"):
            for k, v in made_all.items():
                if v == r["job_id"]:
                    applicants_of[k].add(r["learner_id"])
    has_resume = set()
    with db.conn() as c:
        has_resume = {r["learner_id"] for r in c.execute("SELECT DISTINCT learner_id FROM resumes")}

    def ensure_resume(lid, i, job):
        if lid in has_resume:
            return
        claims.save_resume(lid, resume_for_job(lid, i, job, names.get(lid) or lid), use_ai=False)
        with db.conn() as c:
            c.execute("UPDATE resumes SET created_at=? WHERE learner_id=?", (ago(130), lid))
        has_resume.add(lid)

    def bulk(key, n, start=(3, 21)):
        job = J[key] if key in J else jobs.get_job(made_all[key])
        out = []
        for i, lid in enumerate(pick(job, n, applicants_of[key], rng)):
            ensure_resume(lid, i, job)
            a = jobs.apply(job["id"], lid, at=ago(rng.uniform(*start)))
            applicants_of[key].add(lid)
            out.append((a["id"], lid))
        return out

    named = dict(ctx.get("story_apps") or {})
    by_stage = {}

    def put(key, aid, st):
        by_stage.setdefault(key, {}).setdefault(st, []).append(aid)

    # closed job: 4 applicants, closed out 80 days ago
    with db.conn() as c:
        c.execute("UPDATE jobs SET status='open' WHERE id=?", (closed["id"],))
    J["closed"] = jobs.get_job(closed["id"])
    cl = bulk("closed", 4, (100, 108))
    for aid, lid in cl:
        core.transition(cx["rao"], aid, "not_now", "role_closed", "Role filled", at=ago(80))
        put("closed", aid, "not_now")
    with db.conn() as c:
        c.execute("UPDATE jobs SET status='closed' WHERE id=?", (closed["id"],))
        c.execute("UPDATE job_specs SET status='closed', close_reason='filled', closed_at=? WHERE job_id=?", (ago(80), closed["id"]))

    # ----- J01: 42 applicants, full spread
    j01 = J["J01"]
    sp = Spread(cx["rao"], j01)
    sp.team = users
    story = ctx.get("story") or {}
    strong, weak = story.get("strong", []), story.get("weak", [])
    with db.conn() as c:
        app_of = {r["learner_id"]: r["id"] for r in c.execute("SELECT id, learner_id FROM applications WHERE job_id=?", (j01["id"],))}
    fixed = {}
    if strong:
        fixed[strong[0]] = ("interview", [], "top")
    if len(strong) > 1:
        fixed[strong[1]] = ("interview", [], "second")
    if weak:
        fixed[weak[0]] = ("review", [], "stuffer")
    if len(weak) > 1:
        fixed[weak[1]] = ("applied", [], "stuffer2")
    # asha on J01 at "invited to AI interview"
    ensure_resume("L031", 0, j01)
    if "L031" not in app_of:
        a = jobs.apply(j01["id"], "L031", at=ago(9))
        app_of["L031"] = a["id"]
        applicants_of["J01"].add("L031")
    fixed.setdefault("L031", ("interview_invite", [], "asha_interview"))
    rest = bulk("J01", 42 - len(app_of))
    for aid, lid in rest:
        app_of[lid] = aid
    # re-applied, cycle 2: the lowest fit bulk applicant
    rows = {lid: core.app_row(aid) for lid, aid in app_of.items()}
    order = sorted([l for l in app_of if l not in fixed], key=lambda l: -(rows[l]["report"].get("proof_score") or 0))
    reap = order[-1]
    # advanced set: top 11 by proof, offer and hired go to non Tier 3 first (a small human-stage skew for the fairness demo)
    adv = order[:11]
    t3 = lambda l: core.demographics(l).get("tier") == "Tier 3"
    adv_sorted = sorted(adv, key=lambda l: (t3(l), adv.index(l)))
    plan = {}
    plan[adv_sorted[0]] = "hired"
    for l in adv_sorted[1:3]:
        plan[l] = "offer"
    left = [l for l in adv if l not in plan]
    for l in left[:3]:
        plan[l] = "panel"
    for l in left[3:8]:
        plan[l] = "shortlisted"
    mid = [l for l in order[11:-1]]
    plan[mid[0]] = "interview_done"
    for l in mid[1:3]:
        plan[l] = "interview_invite"
    for l in mid[3:10]:
        plan[l] = "review"
    plan[mid[10]] = "withdrawn"
    for l in mid[-4:]:
        plan[l] = "not_now"
    for l in mid[11:-4]:
        plan[l] = "applied"
    plan[reap] = "reapplied"
    paths = {"applied": [], "review": ["review"], "interview_invite": ["review", "interview"], "interview_done": ["review", "interview"],
             "shortlisted": ["review", "interview", "shortlisted"], "panel": ["review", "interview", "shortlisted", "panel"],
             "offer": ["review", "interview", "shortlisted", "panel", "offer"], "hired": ["review", "interview", "shortlisted", "panel", "offer", "hired"],
             "not_now": ["review", "not_now"], "withdrawn": ["review", "withdrawn"]}
    n_short = 0
    for lid, st in plan.items():
        aid = app_of[lid]
        if st == "reapplied":
            backdate(aid, 20)
            core.transition(cx["rao"], aid, "not_now", "skill_level", "SQL below level 2", at=ago(16))
            with db.conn() as c:
                c.execute("INSERT INTO evidence(learner_id,skill_id,source,level,detail_json,created_at) VALUES(?,?,?,?,?,?)",
                          (lid, "S05", "items", 2, db.dumps({"text": "SQL check passed after practice, simulated (iv_seedproof re-prove)"}), ago(9)))
            jobs.apply(j01["id"], lid, note="Proved SQL at level 2 since the last decision", at=ago(6))
            named["reapplied"] = aid
            put("J01", aid, "applied")
            continue
        days = 20 if st in ("hired", "offer", "panel") else 16 if st in ("shortlisted",) else rng.uniform(4, 14)
        rr = None
        if st == "shortlisted":
            n_short += 1
            rr = "panel" if n_short <= 2 else None
        if st in ("panel", "offer", "hired"):
            rr = "panel"
        sp.go(aid, lid, paths[st], days, done_iv=st not in ("interview_invite", "review", "applied", "not_now", "withdrawn"),
              reveal_reason=rr, reason=["skill_level", "must_have", "stronger", "knockout"][len(by_stage.get("J01", {}).get("not_now", [])) % 4])
        put("J01", aid, "interview" if st.startswith("interview") else st)
        if st == "withdrawn":
            named["withdrawn"] = aid
        if st == "hired":
            named["hired"] = aid
        if st == "offer":
            named.setdefault("offer_waiting", aid)
            with db.conn() as c:   # one offer accepted, waiting for the recruiter to confirm the hire
                if not named.get("offer_accepted") and named["offer_waiting"] != aid:
                    c.execute("UPDATE offers SET status='accepted', answered_at=? WHERE app_id=?", (ago(1), aid))
                    named["offer_accepted"] = aid
        if st == "shortlisted" and rr:
            named.setdefault("shortlisted_revealed", aid)
        if st == "shortlisted" and not rr:
            named.setdefault("shortlisted_blind", aid)
        if st == "panel":
            named.setdefault("panel", []).append(aid)
    for lid, (st, _, nm) in fixed.items():
        aid = app_of.get(lid)
        if not aid:
            continue
        named[nm] = aid
        if st == "interview":
            sp.go(aid, lid, ["review", "interview"], 12, done_iv=False)
            put("J01", aid, "interview")
        elif st == "interview_invite":
            sp.go(aid, lid, ["review", "interview"], 7, done_iv=False)
            put("J01", aid, "interview")
        elif st == "review":
            sp.go(aid, lid, ["review"], 8)
            put("J01", aid, "review")
        else:
            put("J01", aid, "applied")

    # ----- J06 support: 24
    def spread(key, n, plan_counts, who="rao", reveal_short=1, extra=None):
        job = J[key]
        s = Spread(cx[who], job)
        s.team = users
        got = bulk(key, n - len(applicants_of[key]))
        with db.conn() as c:
            allapps = {r["learner_id"]: r["id"] for r in c.execute("SELECT id, learner_id FROM applications WHERE job_id=?", (job["id"],))}
        for l in (extra or {}):
            allapps.pop(l, None)
        order_ = sorted(allapps, key=lambda l: -(core.app_row(allapps[l])["report"].get("proof_score") or 0))
        i = 0
        nshort = 0
        for st, k in plan_counts:
            for _ in range(k):
                if i >= len(order_):
                    break
                lid = order_[i]
                i += 1
                aid = allapps[lid]
                p = {"applied": [], "review": ["review"], "interview_invite": ["review", "interview"], "interview_done": ["review", "interview"],
                     "shortlisted": ["review", "interview", "shortlisted"], "not_now": ["review", "not_now"]}[st]
                rr = None
                if st == "shortlisted":
                    nshort += 1
                    rr = "panel" if nshort <= reveal_short else None
                s.go(aid, lid, p, rng.uniform(5, 15), done_iv=st in ("interview_done", "shortlisted"), reveal_reason=rr,
                     reason=["skill_level", "stronger", "must_have"][i % 3])
                put(key, aid, "interview" if st.startswith("interview") else st)
        return s

    # asha: rejected with feedback on J06, an offer waiting on J02
    j06, j02 = J["J06"], J["J02"]
    ensure_resume("L031", 0, j06)
    a6 = jobs.apply(j06["id"], "L031", at=ago(15))
    applicants_of["J06"].add("L031")
    s6 = Spread(cx["rao"], j06)
    s6.team = users
    s6.go(a6["id"], "L031", ["review", "not_now"], 14, reason="skill_level")
    named["asha_rejected"] = a6["id"]
    put("J06", a6["id"], "not_now")
    spread("J06", 24, [("shortlisted", 2), ("interview_done", 2), ("interview_invite", 2), ("review", 5), ("applied", 10), ("not_now", 2)],
           extra={"L031": 1})
    a2 = jobs.apply(j02["id"], "L031", at=ago(18))
    applicants_of["J02"].add("L031")
    s2 = Spread(cx["rao"], j02)
    s2.team = users
    s2.go(a2["id"], "L031", ["review", "interview", "shortlisted", "panel", "offer"], 17, done_iv=True, reveal_reason="panel")
    named["asha_offer"] = a2["id"]
    put("J02", a2["id"], "offer")
    spread("J02", 14, [("shortlisted", 1), ("interview_done", 1), ("interview_invite", 1), ("review", 3), ("applied", 6), ("not_now", 1)],
           extra={"L031": 1})

    # ----- placement cell jobs: J17 accountant (priya shortlisted, revealed: she gets slots to pick), J09 embedded (karthik in review)
    j17, j09 = J["J17"], J["J09"]
    with db.conn() as c:
        pr = c.execute("SELECT id FROM applications WHERE job_id=? AND learner_id='F001'", (j17["id"],)).fetchone()
        ka = c.execute("SELECT id FROM applications WHERE job_id=? AND learner_id='F002'", (j09["id"],)).fetchone()
    if pr:
        s17 = Spread(cx["menon"], j17)
        s17.team = users
        s17.go(pr["id"], "F001", ["review", "interview", "shortlisted"], 10, done_iv=True, reveal_reason="panel")
        named["priya_slot"] = pr["id"]
        put("J17", pr["id"], "shortlisted")
    if ka:
        s9 = Spread(cx["menon"], j09)
        s9.team = users
        s9.go(ka["id"], "F002", ["review"], 6)
        named["karthik"] = ka["id"]
        put("J09", ka["id"], "review")
    spread("J17", 12, [("interview_done", 1), ("interview_invite", 1), ("review", 2), ("applied", 6), ("not_now", 1)], who="menon",
           extra={"F001": 1})
    spread("J09", 8, [("interview_invite", 1), ("review", 1), ("applied", 5)], who="menon", extra={"F002": 1})

    ctx.update({"orgs": {"rao": "org_rao", "cell": "org_cell"}, "users": users, "cx": cx, "jobs": made_all,
                "apps": named, "by_stage": by_stage, "cell": cell, "no_share": sorted(no_share), "ago": ago, "now": core.now()})
    seed_packages(ctx)
    return ctx


def seed_packages(ctx):
    from . import SEED_ORDER, loaded
    for m in SEED_ORDER:
        mod = loaded.get(m)
        fn = getattr(mod, "seed_demo", None) if mod else None
        if not fn:
            continue
        try:
            fn(ctx)
        except Exception:
            log.exception("seed_demo of hire.%s failed", m)
