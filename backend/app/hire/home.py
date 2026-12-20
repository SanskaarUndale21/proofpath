"""Package D: recruiter Home. One call answers "what do I do now".

GET /api/hire/home ->
  {org, me, today:[{kind, n, link, params}], matches:[lite + reasons], hits:[talent cards from saved searches],
   jobs:[{id, title, status, counts:{stage:n}, total, new, waiting, deadline, days_left, link}], alerts:[{kind, level, n, params, link}],
   totals:{...}, campus:{...} | null, starter: bool}
Every item carries a stable `kind` and numbers in `params`; the frontend builds the sentence in the viewer's language
(rt.today.<kind>, rt.alert.<kind>). Links point at real routes: /r/job?id=&stage=, /r/applicant?id=&tab=, /r/inbox,
/r/talent, /r/me/privacy, /r/campus, /r/campus/drives.
Read only. Counts come straight from SQL on stored rows (no re-screening), so the page stays fast as data grows.
Role aware: an interviewer's Home covers only the applications they are assigned to and has no stage counts to act on.
"""
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends

from .. import db
from . import core

router = APIRouter(prefix="/api/hire")

IST = timezone(timedelta(hours=5, minutes=30))
WAIT_DAYS = 5          # "waiting more than 5 days in a stage"
DEADLINE_DAYS = 3      # "jobs with a deadline in 3 days"
RETENTION_DAYS = 90    # data of a closed job is deleted after 90 days
RETENTION_WARN = 80    # warn from day 80
STUCK_DAYS = 14        # placement cell: no learning activity for 14 days
TODAY_MAX = 8


def _iso(dt):
    return dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z")


def _parse(s):
    if not s:
        return None
    try:
        s = s.replace("Z", "+00:00")
        d = datetime.fromisoformat(s if "T" in s else s + "T00:00:00+00:00")
        return d if d.tzinfo else d.replace(tzinfo=timezone.utc)
    except ValueError:
        return None


def org_jobs(org_id):
    """Every job of the org (spec org, else the poster's org)."""
    with db.conn() as c:
        rows = [dict(r) for r in c.execute(
            "SELECT j.id, j.title, j.status, j.created_at, j.role_id, s.org_id AS spec_org, s.deadline, s.closed_at, s.kind, m.org_id AS poster_org "
            "FROM jobs j LEFT JOIN job_specs s ON s.job_id=j.id LEFT JOIN org_members m ON m.user_id=j.recruiter_id")]
        posts = {r["job_id"]: r["deadline"] for r in c.execute("SELECT job_id, deadline FROM posts WHERE job_id IS NOT NULL")}
    out = []
    for r in rows:
        if (r["spec_org"] or r["poster_org"]) != org_id:
            continue
        r["deadline"] = r["deadline"] or posts.get(r["id"]) or ""
        out.append(r)
    return out


def _assigned_ids(cx):
    with db.conn() as c:
        ids = {r["app_id"] for r in c.execute("SELECT app_id FROM scorecards WHERE interviewer_id=?", (cx["user_id"],))}
        for r in c.execute("SELECT app_id, interviewers_json FROM schedules"):
            if cx["user_id"] in (db.loads(r["interviewers_json"]) or []):
                ids.add(r["app_id"])
    return ids


def _apps(job_ids, only=None):
    if not job_ids:
        return []
    ph = ",".join("?" * len(job_ids))
    rows = core.app_rows(f"WHERE job_id IN ({ph}) ORDER BY created_at", tuple(job_ids))
    if only is not None:
        rows = [r for r in rows if r["id"] in only]
    if rows:
        ids = [r["id"] for r in rows]
        ph2 = ",".join("?" * len(ids))
        with db.conn() as c:
            since = {r["app_id"]: r["at"] for r in c.execute(
                f"SELECT app_id, MAX(at) AS at FROM app_events WHERE app_id IN ({ph2}) GROUP BY app_id", ids)}
        for r in rows:
            r["stage_since"] = since.get(r["id"]) or r["created_at"]
            r["days"] = core.days_between(r["stage_since"])
    return rows


def _today_slots(cx, job_ids, mine_only):
    """Booked team interviews whose slot falls on today's date in India."""
    if not job_ids:
        return []
    today = datetime.now(IST).date()
    ph = ",".join("?" * len(job_ids))
    out = []
    with db.conn() as c:
        for r in c.execute(f"SELECT s.id, s.app_id, s.job_id, s.interviewers_json, s.minutes, s.mode, l.start_at FROM schedules s "
                           f"JOIN slots l ON l.id=s.slot_id WHERE s.status='booked' AND s.job_id IN ({ph})", tuple(job_ids)):
            d = _parse(r["start_at"])
            if not d or d.astimezone(IST).date() != today:
                continue
            if mine_only and cx["user_id"] not in (db.loads(r["interviewers_json"]) or []):
                continue
            out.append({"app_id": r["app_id"], "job_id": r["job_id"], "start_at": r["start_at"], "minutes": r["minutes"], "mode": r["mode"]})
    return sorted(out, key=lambda x: x["start_at"])


def build(cx):
    now = datetime.now(timezone.utc)
    jobs_ = org_jobs(cx["org_id"])
    by_id = {j["id"]: j for j in jobs_}
    open_ids = [j["id"] for j in jobs_ if j["status"] == "open"]
    role = cx.get("team_role")
    interviewer = role == "interviewer"
    only = _assigned_ids(cx) if interviewer else None
    rows = _apps([j["id"] for j in jobs_], only)
    active = [r for r in rows if r["stage"] in core.ACTIVE and r["job_id"] in open_ids]
    by_job = {}
    for r in rows:
        by_job.setdefault(r["job_id"], []).append(r)

    today = []

    def add(kind, xs, prio, link=None, **params):
        """One row per kind. xs = the applications behind it; per-job breakdown in params.jobs; link = the job (or
        applicant) with the most."""
        if not xs:
            return
        per = {}
        for r in xs:
            per[r["job_id"]] = per.get(r["job_id"], 0) + 1
        jl = sorted(({"id": j, "title": by_id[j]["title"], "n": n} for j, n in per.items()), key=lambda x: -x["n"])
        today.append({"kind": kind, "n": len(xs), "link": link or "", "prio": prio,
                      "params": {**params, "jobs": jl, "job": jl[0]["title"] if len(jl) == 1 else None}})

    def top_job(xs):
        per = {}
        for r in xs:
            per[r["job_id"]] = per.get(r["job_id"], 0) + 1
        return max(per, key=per.get)

    if not interviewer:
        # new applicants to review (stage applied)
        xs = [r for r in active if r["stage"] == "applied"]
        add("new_applicants", xs, 30, xs and f"/r/job?id={top_job(xs)}&stage=applied")
        # AI interviews finished, waiting for a person
        xs = [r for r in active if r["stage"] == "interview" and (r["report"].get("interview") or {}).get("done")]
        add("iv_done", xs, 20, xs and f"/r/job?id={top_job(xs)}&stage=interview")
    # scorecards I owe
    with db.conn() as c:
        owe_ids = [r["app_id"] for r in c.execute("SELECT app_id FROM scorecards WHERE interviewer_id=? AND status<>'submitted' ORDER BY created_at",
                                                  (cx["user_id"],))]
    owe = [next(r for r in rows if r["id"] == a) for a in owe_ids if any(r["id"] == a for r in rows)]
    add("scorecards_due", owe, 5, owe and f"/r/applicant?id={owe[0]['id']}&tab=team")
    # team interviews booked for today
    slots = _today_slots(cx, open_ids, interviewer or role == "hiring_manager")
    if slots:
        xs = [next(r for r in rows if r["id"] == s["app_id"]) for s in slots if any(r["id"] == s["app_id"] for r in rows)]
        add("interviews_today", xs, 1, f"/r/applicant?id={slots[0]['app_id']}&tab=activity", time=slots[0]["start_at"])
    if not interviewer:
        offer_rows = [r for r in active if r["stage"] == "offer"]
        with db.conn() as c:
            ost = {}
            for r in c.execute("SELECT app_id, status FROM offers ORDER BY at"):
                ost[r["app_id"]] = r["status"]
        acc = [r for r in offer_rows if ost.get(r["id"]) == "accepted"]
        wait = [r for r in offer_rows if ost.get(r["id"]) != "accepted"]
        add("confirm_hire", acc, 2, acc and f"/r/applicant?id={acc[0]['id']}")
        add("offers_waiting", wait, 40, wait and f"/r/job?id={top_job(wait)}&stage=offer")
        # shortlisted people with no team interview offered or booked yet
        with db.conn() as c:
            sched = {r["app_id"] for r in c.execute("SELECT DISTINCT app_id FROM schedules WHERE status IN ('offered','booked')")}
        sl = [r for r in active if r["stage"] == "shortlisted" and r["id"] not in sched]
        add("to_schedule", sl, 25, sl and f"/r/job?id={top_job(sl)}&stage=shortlisted")
        # waiting more than 5 days in a stage (offers wait on the candidate, so not counted)
        stale = [r for r in active if r["days"] > WAIT_DAYS and r["stage"] != "offer"]
        add("waiting", stale, 50, stale and f"/r/job?id={top_job(stale)}&sort=waiting", days=WAIT_DAYS)
    # unread mentions
    with db.conn() as c:
        men = c.execute("SELECT COUNT(*) AS n FROM notifications WHERE user_id=? AND kind='mention' AND read=0", (cx["user_id"],)).fetchone()["n"]
    if men:
        today.append({"kind": "mentions", "n": men, "link": "/r/inbox?kind=mention", "prio": 10, "params": {"jobs": [], "job": None}})
    today.sort(key=lambda x: x["prio"])
    for x in today:
        x.pop("prio")
    today_all = len(today)
    today = today[:TODAY_MAX]

    # strong new matches: new applicants (applied / review) with the best proof, blind cards
    matches = []
    if not interviewer:
        fresh = [r for r in active if r["stage"] in ("applied", "review")]
        rank = {}
        for jid in {r["job_id"] for r in fresh}:   # rank among the job's new applicants
            xs = [r for r in fresh if r["job_id"] == jid]
            for i, r in enumerate(sorted(xs, key=lambda r: (-(r["report"].get("proof_score") or 0), r["id"]))):
                rank[r["id"]] = i + 1
        def strong(r):
            rep = r["report"]
            return rep.get("recommendation") == "shortlist" or (rep.get("proof_score") or 0) >= 40 or (rank.get(r["id"], 99) <= 2 and (rep.get("proof_score") or 0) >= 15)
        pick = sorted([r for r in fresh if strong(r) and (r["report"].get("proof_score") or 0) > 0],
                      key=lambda r: (r["report"].get("recommendation") != "shortlist", -(r["report"].get("proof_score") or 0), r["days"]))[:5]
        for lite in core.recruiter_list(pick, cx, job_title=True):
            reasons = []
            if lite["recommendation"] == "shortlist":
                reasons.append("rec_shortlist")
            if rank.get(lite["id"]) == 1:
                reasons.append("top_proof")
            if lite["must_total"] and lite["must_met"] == lite["must_total"]:
                reasons.append("musts_met")
            if (lite.get("keyword_rank") or 0) > (lite.get("proof_rank") or 0) + 5:
                reasons.append("keyword_miss")
            if lite["interview"]["done"]:
                reasons.append("iv_done")
            matches.append({**lite, "reasons": reasons, "rank_in_job": rank.get(lite["id"]), "new_in_job": sum(1 for r in fresh if r["job_id"] == lite["job_id"])})

    # saved search alert hits (package E fills searches / search_hits); blind talent cards
    hits = []
    if not interviewer:
        with db.conn() as c:
            hr = [dict(r) for r in c.execute(
                "SELECT h.id, h.learner_id, h.why, h.at, s.id AS search_id, s.name FROM search_hits h JOIN searches s ON s.id=h.search_id "
                "WHERE s.org_id=? AND h.seen=0 ORDER BY h.at DESC LIMIT 20", (cx["org_id"],))]
        al = core.aliases(cx["org_id"], [h["learner_id"] for h in hr]) if hr else {}
        seen = set()
        for h in hr:
            if h["learner_id"] in seen or not core.consented(h["learner_id"], "discover"):
                continue
            seen.add(h["learner_id"])
            hits.append({"alias": al.get(h["learner_id"]), "why": h["why"], "search": h["name"], "search_id": h["search_id"], "at": h["at"],
                         "link": f"/r/talent/profile?id={al.get(h['learner_id'])}"})
            if len(hits) >= 5:
                break

    # pipeline counts per open job
    jobs_out = []
    for j in jobs_:
        if j["status"] != "open":
            continue
        xs = by_job.get(j["id"], [])
        if interviewer and not xs:   # an interviewer sees only jobs where they are on a panel
            continue
        counts = {s: 0 for s in core.STAGES}
        for r in xs:
            counts[r["stage"]] = counts.get(r["stage"], 0) + 1
        dl = _parse(j["deadline"]) if j["deadline"] else None
        jobs_out.append({"id": j["id"], "title": j["title"], "status": j["status"], "kind": j.get("kind") or "job", "counts": counts,
                         "total": len(xs), "active": sum(1 for r in xs if r["stage"] in core.ACTIVE),
                         "new": sum(1 for r in xs if r["stage"] == "applied"),
                         "waiting": sum(1 for r in xs if r["stage"] in core.ACTIVE and r["stage"] != "offer" and r["days"] > WAIT_DAYS),
                         "deadline": j["deadline"] or None, "days_left": (dl.date() - now.date()).days if dl else None,
                         "days_open": core.days_between(j["created_at"]), "link": f"/r/job?id={j['id']}"})
    jobs_out.sort(key=lambda x: (-x["active"], x["title"]))

    # alerts
    alerts = []
    if not interviewer:
        flagged = []
        for r in active:
            fl = [f for f in core.flags(r) if f["status"] not in ("cleared", "confirmed")] if r["report"] else []
            if fl:
                flagged.append(r)
        if flagged:
            alerts.append({"kind": "flags", "level": "warn", "n": len(flagged), "params": {},
                           "link": f"/r/applicant?id={flagged[0]['id']}&tab=trust"})
        for j in jobs_out:
            if j["days_left"] is not None and 0 <= j["days_left"] <= DEADLINE_DAYS:
                alerts.append({"kind": "deadline", "level": "info", "n": j["days_left"], "params": {"job": j["title"], "days": j["days_left"]},
                               "link": j["link"]})
        for j in jobs_:
            if j["status"] != "closed":
                continue
            closed = _parse(j.get("closed_at"))
            if not closed:
                continue
            age = (now - closed).days
            if age >= RETENTION_WARN:
                n_apps = len(by_job.get(j["id"], []))
                alerts.append({"kind": "retention", "level": "warn" if age < RETENTION_DAYS else "bad", "n": n_apps,
                               "params": {"job": j["title"], "days": max(0, RETENTION_DAYS - age), "apps": n_apps}, "link": "/r/me/privacy"})
        drafts = [j for j in jobs_ if j["status"] == "draft"]
        if drafts:
            alerts.append({"kind": "drafts", "level": "info", "n": len(drafts), "params": {"job": drafts[0]["title"]},
                           "link": f"/r/jobs?status=draft"})
        # scorecards that disagree (ratings 2 or more apart on a skill) on applications still in play
        mixed = _mixed_scorecards([r for r in active if r["stage"] in ("panel", "offer")])
        if mixed:
            alerts.append({"kind": "mixed", "level": "info", "n": len(mixed), "params": {}, "link": f"/r/applicant?id={mixed[0]}&tab=team"})
        alerts += _fairness_alerts(cx)

    totals = {"open_jobs": len(open_ids), "active": len(active), "applied": sum(1 for r in active if r["stage"] == "applied"),
              "in_review": sum(1 for r in active if r["stage"] in ("review", "interview")),
              "shortlisted": sum(1 for r in active if r["stage"] in ("shortlisted", "panel")),
              "offers": sum(1 for r in active if r["stage"] == "offer"),
              "hired_30d": sum(1 for r in rows if r["stage"] == "hired" and core.days_between(r["stage_since"]) <= 30),
              "today": today_all}
    starter = not jobs_
    return {"org": {"id": cx["org_id"], "name": cx["org_name"], "kind": cx["org_kind"]},
            "me": {"name": cx["name"], "handle": cx["handle"], "team_role": role},
            "today": today, "matches": matches, "hits": hits, "jobs": jobs_out, "alerts": alerts, "totals": totals,
            "campus": campus(cx) if cx["org_kind"] == "institution" else None, "starter": starter,
            "steps": _starter_steps(cx, jobs_) if starter or len(core.members(cx["org_id"])) < 2 else None,
            "at": core.now()}


def _mixed_scorecards(rows):
    ids = [r["id"] for r in rows]
    if not ids:
        return []
    out = []
    with db.conn() as c:
        by = {}
        for r in c.execute(f"SELECT app_id, ratings_json FROM scorecards WHERE status='submitted' AND app_id IN ({','.join('?' * len(ids))})", ids):
            for x in db.loads(r["ratings_json"]) or []:
                if x.get("rating"):
                    by.setdefault(r["app_id"], {}).setdefault(x.get("skill_id"), []).append(x["rating"])
    for aid, sk in by.items():
        if any(len(v) > 1 and max(v) - min(v) >= 2 for v in sk.values()):
            out.append(aid)
    return out


def _fairness_alerts(cx):
    """Package F may expose insights.home_alerts(cx) -> [{kind:"fairness", level, n, params, link}]. Aggregates only."""
    try:
        from . import insights
    except Exception:
        return []
    fn = getattr(insights, "home_alerts", None)
    if not fn:
        return []
    try:
        return list(fn(cx) or [])
    except Exception:
        return []


def _starter_steps(cx, jobs_):
    with db.conn() as c:
        searches = c.execute("SELECT COUNT(*) AS n FROM searches WHERE org_id=?", (cx["org_id"],)).fetchone()["n"]
    return [{"key": "post", "done": bool(jobs_), "link": "/r/jobs/new"},
            {"key": "talent", "done": searches > 0, "link": "/r/talent"},
            {"key": "team", "done": len(core.members(cx["org_id"])) > 1, "link": "/r/me/team"}]


# ---------------------------------------------------------------- placement cell variant
def campus(cx):
    """Students ready for open jobs, drives this week, students stuck (no learning activity in 14 days), offers in 30
    days. Only the cell's students who consented to share with it (share_institution)."""
    from .. import jobs, profile
    lids = core.institution_students(cx["org_id"], consent=True)
    now = datetime.now(timezone.utc)
    if not lids:
        return {"students": 0, "ready": 0, "near": 0, "stuck": 0, "stuck_list": [], "offers_30d": 0, "hired_30d": 0,
                "drives": [], "jobs_ready": [], "not_shared": len(core.institution_students(cx["org_id"], consent=False))}
    ph = ",".join("?" * len(lids))
    levels = {l: profile.levels(l) for l in lids}
    open_jobs = [j for j in jobs.list_jobs() if j.get("status", "open") == "open"]
    ready_any, near_any, per_job = set(), set(), []
    for j in open_jobs:
        req = j.get("skills") or []
        if not req:
            continue
        r_n = n_n = 0
        for l in lids:
            miss = [s for s in req if levels[l].get(s["skill_id"], 0) < s["min_level"]]
            if not miss:
                ready_any.add(l)
                r_n += 1
            elif len(miss) == 1:
                near_any.add(l)
                n_n += 1
        if r_n or n_n:
            per_job.append({"id": j["id"], "title": j["title"], "org": j.get("org"), "ready": r_n, "near": n_n})
    per_job.sort(key=lambda x: (-x["ready"], -x["near"]))
    with db.conn() as c:
        last = {}
        for q in (f"SELECT learner_id, MAX(created_at) AS at FROM evidence WHERE learner_id IN ({ph}) GROUP BY learner_id",
                  f"SELECT learner_id, MAX(created_at) AS at FROM progress WHERE learner_id IN ({ph}) GROUP BY learner_id",
                  f"SELECT learner_id, MAX(created_at) AS at FROM applications WHERE learner_id IN ({ph}) GROUP BY learner_id"):
            for r in c.execute(q, lids):
                if r["at"] and (r["learner_id"] not in last or r["at"] > last[r["learner_id"]]):
                    last[r["learner_id"]] = r["at"]
        names = {r["id"]: r["display_name"] for r in c.execute(f"SELECT id, display_name FROM learners WHERE id IN ({ph})", lids)}
        since = _iso(now - timedelta(days=30))
        offers = c.execute(f"SELECT COUNT(DISTINCT o.app_id) AS n FROM offers o JOIN applications a ON a.id=o.app_id "
                           f"WHERE a.learner_id IN ({ph}) AND o.at>=?", (*lids, since)).fetchone()["n"]
        hired = c.execute(f"SELECT COUNT(DISTINCT e.app_id) AS n FROM app_events e JOIN applications a ON a.id=e.app_id "
                          f"WHERE a.learner_id IN ({ph}) AND e.to_stage='hired' AND e.at>=?", (*lids, since)).fetchone()["n"]
        drives = [dict(r) for r in c.execute("SELECT id, title, institutions_json, timeline_json, status, job_ids_json FROM drives")]
        dcount = {}
        for r in c.execute("SELECT drive_id, status, COUNT(*) AS n FROM drive_students WHERE institution_id=? GROUP BY drive_id, status",
                           (cx["org_id"],)):
            dcount.setdefault(r["drive_id"], {})[r["status"]] = r["n"]
    stuck = []
    for l in lids:
        d = _parse(last.get(l))
        days = (now - d).days if d else None
        if days is None or days >= STUCK_DAYS:
            stuck.append({"learner_id": l, "name": names.get(l) or l, "days": days})
    stuck.sort(key=lambda x: -(x["days"] if x["days"] is not None else 999))
    week_end = now + timedelta(days=7)
    drives_out = []
    for d in drives:
        inst = db.loads(d["institutions_json"]) or []
        if cx["org_id"] not in inst and d["id"] not in dcount:
            continue
        if (d["status"] or "open") in ("closed", "cancelled"):
            continue
        tl = db.loads(d["timeline_json"]) or {}
        dates = sorted([v for v in (tl.values() if isinstance(tl, dict) else []) if isinstance(v, str) and v[:2] == "20"])
        upcoming = [x for x in dates if (_parse(x) or now) >= now - timedelta(days=1)]
        nxt = upcoming[0] if upcoming else (dates[-1] if dates else None)
        nd = _parse(nxt)
        drives_out.append({"id": d["id"], "title": d["title"], "next": nxt, "this_week": bool(nd and nd <= week_end and nd >= now - timedelta(days=1)),
                           "counts": dcount.get(d["id"], {}), "nominated": sum(dcount.get(d["id"], {}).values()),
                           "link": f"/r/campus/drives?id={d['id']}"})
    drives_out.sort(key=lambda d: (not d["this_week"], d["next"] or "9999"))
    return {"students": len(lids), "not_shared": len(core.institution_students(cx["org_id"], consent=False)) - len(lids),
            "ready": len(ready_any), "near": len(near_any - ready_any), "jobs_ready": per_job[:5],
            "stuck": len(stuck), "stuck_list": stuck[:5], "stuck_days": STUCK_DAYS,
            "offers_30d": offers, "hired_30d": hired, "drives": drives_out[:5],
            "drives_this_week": sum(1 for d in drives_out if d["this_week"])}


@router.get("/home")
def home(cx=Depends(core.member)):
    return build(cx)
