"""Package E: campus. Placement cell student views (cohort, skill heatmap, readiness, growth, nudges, report) and
campus drives (an employer creates a drive for one or more placement cells; each cell nominates its own consenting
students; the employer invites the cohort in bulk and plans interview slots).

Access: cohort, nudge and report are for institution orgs only and cover only their own students who agreed to share
progress with the cell (consent share_institution). Students are shown to their own cell by name. Employers see drive
students only by alias. Demographics are never read here; groups are branch, batch and the learner's app language.
"""
import csv
import io
from datetime import date, datetime, timedelta, timezone

from fastapi import APIRouter, Depends
from fastapi.responses import Response
from pydantic import BaseModel, Field

from .. import data, db
from . import core, talent

router = APIRouter(prefix="/api/hire")

STATUSES = ["nominated", "invited", "registered", "started", "proved", "interviewed", "offered"]
STUCK_DAYS = 14
MIN_GROUP = 5


def _inst(cx):
    if cx["org_kind"] != "institution":
        raise core.Forbidden("This view is for placement cells. Employers see campus drives in Talent.")


def _students(cx, batch=None, branch=None):
    """Own consenting students with batch and branch."""
    lids = set(core.institution_students(cx["org_id"], consent=True))
    with db.conn() as c:
        rows = [dict(r) for r in c.execute("SELECT learner_id, batch, branch FROM learner_institution WHERE org_id=? ORDER BY learner_id",
                                           (cx["org_id"],))]
    return [r for r in rows if r["learner_id"] in lids and (not batch or r["batch"] == batch) and (not branch or r["branch"] == branch)]


def _fit(e, req):
    if not req:
        return 0.0, []
    miss = [r for r in req if (e["skills"].get(r["skill_id"]) or {}).get("level", 0) < r["min_level"]]
    return sum(min(((e["skills"].get(r["skill_id"]) or {}).get("level", 0)) / max(r["min_level"], 1), 1) for r in req) / len(req), miss


def _activity(lids):
    """Last activity per learner: evidence, challenge sessions, interviews, lesson progress."""
    if not lids:
        return {}
    ph = ",".join("?" * len(lids))
    out = {}
    with db.conn() as c:
        for q in (f"SELECT learner_id, MAX(created_at) AS at FROM evidence WHERE learner_id IN ({ph}) GROUP BY learner_id",
                  f"SELECT learner_id, MAX(created_at) AS at FROM sessions WHERE learner_id IN ({ph}) GROUP BY learner_id",
                  f"SELECT learner_id, MAX(created_at) AS at FROM interviews WHERE learner_id IN ({ph}) GROUP BY learner_id"):
            try:
                for r in c.execute(q, tuple(lids)):
                    if r["at"] and (r["learner_id"] not in out or r["at"] > out[r["learner_id"]]):
                        out[r["learner_id"]] = r["at"]
            except Exception:
                continue
    return out


def _apps(lids):
    if not lids:
        return {}
    ph = ",".join("?" * len(lids))
    out = {}
    with db.conn() as c:
        for r in c.execute(f"SELECT learner_id, stage FROM applications WHERE learner_id IN ({ph})", tuple(lids)):
            d = out.setdefault(r["learner_id"], {"applications": 0, "offers": 0, "active": 0})
            d["applications"] += 1
            d["offers"] += r["stage"] in ("offer", "hired")
            d["active"] += r["stage"] in core.ACTIVE
    return out


def _open_jobs():
    from .. import jobs
    return [j for j in jobs.list_jobs() if j["status"] == "open"]


def cohort(cx, batch=None, branch=None, role=None):
    _inst(cx)
    sk = data.skills()
    roles = data.roles()
    rows = _students(cx, batch, branch)
    idx = talent.index()
    rows = [r for r in rows if r["learner_id"] in idx and (not role or idx[r["learner_id"]]["target_role"] == role)]
    lids = [r["learner_id"] for r in rows]
    nm = core.names(lids)
    act = _activity(lids)
    apps = _apps(lids)
    ojobs = _open_jobs()
    stuck_cut = talent._before(STUCK_DAYS)
    students, by_role, missing = [], {}, {}
    for r in rows:
        lid = r["learner_id"]
        e = idx[lid]
        req = [{"skill_id": s["skill_id"], "min_level": s["min_level"]} for s in (roles.get(e["target_role"]) or {}).get("required_skills", [])]
        m, miss = _fit(e, req)
        g, series = talent.growth(e)
        ready_for = [j["title"] for j in ojobs if j["skills"] and not _fit(e, j["skills"])[1]]
        last = act.get(lid)
        a = apps.get(lid) or {"applications": 0, "offers": 0, "active": 0}
        students.append({"learner_id": lid, "name": nm.get(lid) or lid, "batch": r["batch"], "branch": r["branch"],
                         "target_role": e["role_title"], "role_id": e["target_role"], "readiness": round(100 * m), "ready": bool(req) and not miss,
                         "missing": [sk.get(x["skill_id"], {}).get("name", x["skill_id"]) for x in miss][:4],
                         "last_active": last, "stuck": not last or last < stuck_cut, "growth": g, "series": series,
                         "applications": a["applications"], "offers": a["offers"], "ready_for": len(ready_for), "ready_jobs": ready_for[:3],
                         "lang": e["lang"], "signed": bool(e["cred_id"])})
        d = by_role.setdefault(e["target_role"], {"role_id": e["target_role"], "title": e["role_title"], "learners": 0, "ready": 0, "near": 0, "fit": 0.0})
        d["learners"] += 1
        d["fit"] += m
        d["ready"] += bool(req) and not miss
        d["near"] += len(miss) == 1
        for x in miss:
            mm = missing.setdefault(x["skill_id"], {"skill_id": x["skill_id"], "skill": sk.get(x["skill_id"], {}).get("name", x["skill_id"]),
                                                     "learners": 0, "roles": set()})
            mm["learners"] += 1
            mm["roles"].add(e["role_title"])
    n = len(students)
    # heatmap: skills the cohort's target roles need (most needed first), cell = students at that proven level
    need_count = {}
    for r in rows:
        for s in (roles.get(idx[r["learner_id"]]["target_role"]) or {}).get("required_skills", []):
            need_count[s["skill_id"]] = need_count.get(s["skill_id"], 0) + 1
    hs = sorted(need_count, key=lambda s: (-need_count[s], sk.get(s, {}).get("name", s)))[:14]
    heat = []
    for s in hs:
        lv = [0] * 5
        for r in rows:
            lv[max(0, min(4, (idx[r["learner_id"]]["skills"].get(s) or {}).get("level", 0)))] += 1
        heat.append({"skill_id": s, "skill": sk.get(s, {}).get("name", s), "levels": lv, "needed_by": need_count[s]})
    # growth: average total proven level per week from the signed chain (latest credential as of that week)
    today = datetime.now(timezone.utc).date()
    series = []
    for w in range(7, -1, -1):
        end = (today - timedelta(days=7 * w)).isoformat()
        tots = []
        for lid in lids:
            past = [lv for at, lv in idx[lid]["creds"] if (at or "")[:10] <= end]
            if past:
                tots.append(sum(past[-1].values()))
        series.append({"week_end": end, "avg_total": round(sum(tots) / len(tots), 1) if tots else None, "learners": len(tots)})
    gains = [s["growth"] for s in students]
    # groups (small-sample guard): branch, batch, app language
    groups = []
    for key, label in (("branch", "Branch"), ("batch", "Batch"), ("lang", "App language")):
        gs = {}
        for s in students:
            gs.setdefault(s[key] or "Not given", []).append(s)
        groups.append({"key": key, "label": label, "groups": [
            {"g": g, "n": len(v), "small": len(v) < MIN_GROUP,
             "ready_share": None if len(v) < MIN_GROUP else round(100 * sum(1 for x in v if x["ready"]) / len(v)),
             "readiness": None if len(v) < MIN_GROUP else round(sum(x["readiness"] for x in v) / len(v)),
             "active_share": None if len(v) < MIN_GROUP else round(100 * sum(1 for x in v if not x["stuck"]) / len(v))}
            for g, v in sorted(gs.items())]})
    jobs_out = []
    for j in ojobs:
        rd, nr = [], []
        for s in students:
            m, miss = _fit(idx[s["learner_id"]], j["skills"])
            if not j["skills"]:
                continue
            x = {"learner_id": s["learner_id"], "name": s["name"], "fit": round(100 * m),
                 "missing": [sk.get(q["skill_id"], {}).get("name", q["skill_id"]) for q in miss]}
            (rd if not miss else nr if len(miss) == 1 else []).append(x)
        rd.sort(key=lambda x: -x["fit"])
        nr.sort(key=lambda x: -x["fit"])
        jobs_out.append({"id": j["id"], "title": j["title"], "org": j["org"], "kind": j.get("kind"),
                         "skills": [f"{s['name']} {s['min_level']}+" for s in j["skills"]],
                         "ready": rd[:6], "ready_count": len(rd), "near": nr[:4], "near_count": len(nr)})
    jobs_out.sort(key=lambda j: -(j["ready_count"] * 2 + j["near_count"]))
    with db.conn() as c:
        opts = [dict(r) for r in c.execute("SELECT DISTINCT batch, branch FROM learner_institution WHERE org_id=?", (cx["org_id"],))]
    students.sort(key=lambda s: (not s["stuck"], -s["readiness"], s["name"]))
    return {"size": n, "filters": {"batch": batch, "branch": branch, "role": role},
            "options": {"batches": sorted({o["batch"] for o in opts if o["batch"]}), "branches": sorted({o["branch"] for o in opts if o["branch"]}),
                        "roles": sorted(({"role_id": d["role_id"], "title": d["title"]} for d in by_role.values()), key=lambda r: r["title"])},
            "stats": {"students": n, "ready_any": sum(1 for s in students if s["ready_for"] > 0), "ready_role": sum(1 for s in students if s["ready"]),
                      "improved": sum(1 for g in gains if g > 0), "avg_gain": round(sum(gains) / n, 1) if n else 0,
                      "stuck": sum(1 for s in students if s["stuck"]), "offers": sum(s["offers"] for s in students),
                      "applied": sum(1 for s in students if s["applications"])},
            "heatmap": heat,
            "roles": sorted(({**{k: v for k, v in d.items() if k != "fit"}, "readiness": round(100 * d["fit"] / d["learners"])}
                             for d in by_role.values()), key=lambda d: -d["learners"]),
            "missing": sorted(({**m, "roles": sorted(m["roles"])[:3], "share": round(100 * m["learners"] / max(1, n))} for m in missing.values()),
                              key=lambda m: -m["learners"])[:10],
            "growth": {"series": series, "improved": sum(1 for g in gains if g > 0), "avg_gain": round(sum(gains) / n, 1) if n else 0},
            "groups": groups, "jobs": jobs_out[:8], "students": students,
            "excluded": len(core.institution_students(cx["org_id"], consent=False)) - len(core.institution_students(cx["org_id"], consent=True)),
            "how": {"readiness": "How close proven levels are to the student's own target role: min(proven / needed, 1) per skill, averaged.",
                    "ready": "Ready means every required skill is proven at or above the level needed. Near means one skill short.",
                    "heatmap": "Rows are the skills your students' target roles need. Each cell counts students at that proven level (0 = not proven yet). Each row adds up to the number of students.",
                    "stuck": f"Stuck means no challenge, interview or new proof in the last {STUCK_DAYS} days.",
                    "growth": "Average total proven level (sum over skills) from each student's latest signed credential as of that week.",
                    "groups": f"Groups smaller than {MIN_GROUP} are not shown, so no student can be singled out.",
                    "cohort": "Students linked to this placement cell who agreed to share their progress with it."}}


@router.get("/campus/cohort")
def campus_cohort(batch: str | None = None, branch: str | None = None, role: str | None = None, cx=Depends(core.member)):
    return cohort(cx, batch or None, branch or None, role or None)


class NudgeIn(BaseModel):
    learner_ids: list[str] = Field(min_length=1, max_length=200)
    template_key: str = "campus_nudge"
    note: str = Field(default="", max_length=300)


def _own(cx, lids):
    _inst(cx)
    mine = set(core.institution_students(cx["org_id"], consent=True))
    bad = [x for x in lids if x not in mine]
    if bad:
        raise core.Forbidden("Only your own students who share progress with the cell", count=len(bad))
    return list(dict.fromkeys(lids))


@router.post("/campus/nudge")
def campus_nudge(b: NudgeIn, cx=Depends(core.member)):
    lids = _own(cx, b.learner_ids)
    roles = data.roles()
    sk = data.skills()
    idx = talent.index()
    out = []
    for lid in lids:
        e = idx.get(lid)
        req = [{"skill_id": s["skill_id"], "min_level": s["min_level"]} for s in (roles.get(e["target_role"]) or {}).get("required_skills", [])] if e else []
        _, miss = _fit(e, req) if e else (0, [])
        nxt = sk.get(miss[0]["skill_id"], {}).get("name") if miss else None
        body = (f"Your next step for {e['role_title']}: prove {nxt}. One short challenge is enough to move it." if nxt else
                "You are ready for your target role. Apply to an open job or ask the cell about the next drive.")
        if b.note:
            body += " " + b.note
        mid = core.notify_learner(lid, org_id=cx["org_id"], kind="nudge", template_key=b.template_key,
                                  title=f"{cx['org_name']}: a next step for you", body=body,
                                  action={"type": "prove" if nxt else "open_jobs", "ref": miss[0]["skill_id"] if miss else None},
                                  vars={"org": cx["org_name"], "skill_gap": nxt or "", "note": b.note})
        out.append({"learner_id": lid, "ok": True, "message_id": mid, "skill": nxt})
    core.audit(cx, "message.send", subject="campus_nudge", detail={"count": len(out), "template": b.template_key})
    return {"results": out, "sent": len(out)}


@router.get("/campus/report.csv")
def campus_report(batch: str | None = None, branch: str | None = None, cx=Depends(core.member)):
    d = cohort(cx, batch or None, branch or None)
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(["Name", "Batch", "Branch", "Target role", "Readiness %", "Ready for role", "Open jobs ready for", "Missing skills",
                "Gain in 8 weeks", "Last active", "Stuck", "Applications", "Offers"])
    for s in d["students"]:
        w.writerow([s["name"], s["batch"], s["branch"], s["target_role"], s["readiness"], "yes" if s["ready"] else "no", s["ready_for"],
                    "; ".join(s["missing"]), s["growth"], (s["last_active"] or "")[:10], "yes" if s["stuck"] else "no", s["applications"], s["offers"]])
    core.audit(cx, "app.export", subject="placement_report", detail={"rows": len(d["students"])})
    return Response(buf.getvalue(), media_type="text/csv",
                    headers={"Content-Disposition": 'attachment; filename="placement-report.csv"'})


# ---------------------------------------------------------------- drives
class Timeline(BaseModel):
    register_by: str | None = None
    challenge_from: str | None = None
    challenge_to: str | None = None
    interview_days: list[str] = []


class Proxy(BaseModel):
    key: str
    value: str | float | int | None = None
    reason: str = ""


class DriveIn(BaseModel):
    title: str = Field(min_length=3, max_length=120)
    job_ids: list[str] = Field(min_length=1, max_length=5)
    institution_ids: list[str] = Field(min_length=1, max_length=10)
    skills: list[talent.SkillNeed] = []
    proxies: list[Proxy] = []
    timeline: Timeline = Timeline()
    capacity: int = Field(default=10, ge=1, le=200)


PROXY_WARN = {"min_cgpa": "Marks and CGPA follow family income and college tier more than skill. A cut-off removes able students from smaller colleges.",
              "college_tier": "College tier is a proxy for where someone could afford to study, not for what they can do.",
              "english": "Fluent English as a filter removes people who can do the job in Kannada or Hindi."}


def _drive(did):
    with db.conn() as c:
        r = c.execute("SELECT * FROM drives WHERE id=?", (did,)).fetchone()
    if not r:
        raise core.NotFound("drive not found")
    d = dict(r)
    for k in ("job_ids_json", "institutions_json", "eligibility_json", "timeline_json"):
        d[k[:-5]] = db.loads(d.pop(k)) or ({} if k in ("eligibility_json", "timeline_json") else [])
    return d


def _drive_access(cx, d):
    if d["org_id"] == cx["org_id"]:
        return "owner"
    if cx["org_kind"] == "institution" and cx["org_id"] in d["institutions"]:
        return "institution"
    raise core.Forbidden("This drive belongs to another organisation")


def _orgs(ids):
    if not ids:
        return {}
    with db.conn() as c:
        q = "SELECT id, name, kind FROM orgs WHERE id IN (" + ",".join("?" * len(ids)) + ")"
        return {r["id"]: dict(r) for r in c.execute(q, tuple(ids))}


def _counts(did, inst=None):
    with db.conn() as c:
        q = "SELECT institution_id, status, COUNT(*) AS n FROM drive_students WHERE drive_id=?" + (" AND institution_id=?" if inst else "") + \
            " GROUP BY institution_id, status"
        rows = list(c.execute(q, (did, inst) if inst else (did,)))
    out = {}
    for r in rows:
        out.setdefault(r["institution_id"], {s: 0 for s in STATUSES})[r["status"]] = r["n"]
    return out


def _funnel(by_status):
    """Cumulative: a student who proved has also registered and started."""
    tot = {s: 0 for s in STATUSES}
    for i, s in enumerate(STATUSES):
        tot[s] = sum(by_status.get(x, 0) for x in STATUSES[i:])
    return tot


def _job_titles(ids):
    if not ids:
        return {}
    with db.conn() as c:
        q = "SELECT id, title FROM jobs WHERE id IN (" + ",".join("?" * len(ids)) + ")"
        return {r["id"]: r["title"] for r in c.execute(q, tuple(ids))}


def _summary(d, cx, role):
    orgs = _orgs([d["org_id"]] + d["institutions"])
    titles = _job_titles(d["job_ids"])
    cnt = _counts(d["id"], cx["org_id"] if role == "institution" else None)
    flat = {s: sum(v.get(s, 0) for v in cnt.values()) for s in STATUSES}
    return {"id": d["id"], "title": d["title"], "status": d["status"], "org": (orgs.get(d["org_id"]) or {}).get("name"), "role": role,
            "jobs": [{"id": j, "title": titles.get(j, j)} for j in d["job_ids"]],
            "institutions": [{"id": i, "name": (orgs.get(i) or {}).get("name", i)} for i in d["institutions"]],
            "timeline": {k: v for k, v in d["timeline"].items() if k != "slots"}, "capacity": d["capacity"],
            "counts": flat, "funnel": _funnel(flat), "total": sum(flat.values()), "created_at": d["created_at"]}


def drives_of(cx):
    with db.conn() as c:
        rows = [r["id"] for r in c.execute("SELECT id, org_id, institutions_json FROM drives ORDER BY created_at DESC")
                if r["org_id"] == cx["org_id"] or cx["org_id"] in (db.loads(r["institutions_json"]) or [])]
    out = []
    for did in rows:
        d = _drive(did)
        out.append(_summary(d, cx, _drive_access(cx, d)))
    return out


@router.get("/drives")
def list_drives(cx=Depends(core.member)):
    with db.conn() as c:
        insts = [dict(r) for r in c.execute("SELECT id, name FROM orgs WHERE kind='institution' ORDER BY name")]
    return {"items": drives_of(cx), "institutions": insts, "statuses": STATUSES, "can_create": cx["org_kind"] == "employer" and core.can_move(cx)}


def create_drive(cx, b, at=None):
    if cx["org_kind"] != "employer":
        raise core.Forbidden("Employers create drives. Placement cells nominate their students.")
    if not core.can_move(cx):
        raise core.Forbidden("Your team role cannot create drives")
    jobs_ = [core.can_job(cx, j) for j in dict.fromkeys(b["job_ids"])]
    orgs = _orgs(list(dict.fromkeys(b["institution_ids"])))
    if not orgs or any(o["kind"] != "institution" for o in orgs.values()) or len(orgs) != len(set(b["institution_ids"])):
        raise core.Bad("Pick placement cells from the list")
    skills = b.get("skills") or []
    if not skills:
        seen = {}
        for j in jobs_:
            for s in j["skills"]:
                seen[s["skill_id"]] = min(seen.get(s["skill_id"], 9), s["min_level"])
        skills = [{"skill_id": k, "min_level": v} for k, v in seen.items()][:6]
    proxies = []
    for p in b.get("proxies") or []:
        if len((p.get("reason") or "").strip()) < 10:
            raise core.Bad("Say why you need this filter (at least 10 letters). It is kept with the drive.", key=p.get("key"),
                           warning=PROXY_WARN.get(p.get("key"), "This filter is a proxy for background, not skill."))
        proxies.append({"key": p["key"], "value": p.get("value"), "reason": p["reason"].strip()[:300], "ack_by": cx["user_id"], "ack_at": at or core.now()})
    did = core.new_id("drv")
    tl = dict(b.get("timeline") or {})
    tl["slots"] = {}
    ts = at or core.now()
    with db.conn() as c:
        c.execute("INSERT INTO drives(id,org_id,title,job_ids_json,institutions_json,eligibility_json,timeline_json,capacity,status,by_user,created_at)"
                  " VALUES(?,?,?,?,?,?,?,?,?,?,?)",
                  (did, cx["org_id"], b["title"].strip(), db.dumps([j["id"] for j in jobs_]), db.dumps(list(orgs)),
                   db.dumps({"skills": skills, "proxies": proxies}), db.dumps(tl), int(b.get("capacity") or 10), "open", cx["user_id"], ts))
    core.audit(cx, "drive.create", subject=did, detail={"title": b["title"], "institutions": list(orgs), "proxies": [p["key"] for p in proxies]}, at=ts)
    for oid in orgs:
        for m in core.members(oid):
            core.notify_user(m["user_id"], "drive", f"{cx['org_name']} invited your students to {b['title']}", f"/r/campus/drives?id={did}", at=ts)
    return did


@router.post("/drives")
def new_drive(b: DriveIn, cx=Depends(core.member)):
    d = b.model_dump()
    d["skills"] = [s for s in d["skills"]]
    did = create_drive(cx, d)
    return get_drive(did, cx)


@router.get("/drives/{did}")
def get_drive(did: str, cx=Depends(core.member)):
    d = _drive(did)
    role = _drive_access(cx, d)
    sk = data.skills()
    out = _summary(d, cx, role)
    elig = [{"skill_id": s["skill_id"], "name": sk.get(s["skill_id"], {}).get("name", s["skill_id"]), "min_level": s["min_level"]}
            for s in d["eligibility"].get("skills", [])]
    out["eligibility"] = {"skills": elig, "proxies": [{"key": p["key"], "value": p.get("value"), "reason": p.get("reason"),
                                                        "warning": PROXY_WARN.get(p["key"])} for p in d["eligibility"].get("proxies", [])]}
    idx = talent.index()
    with db.conn() as c:
        ds = [dict(r) for r in c.execute("SELECT * FROM drive_students WHERE drive_id=? ORDER BY at DESC", (did,))]
    if role == "institution":
        ds = [x for x in ds if x["institution_id"] == cx["org_id"]]
    orgs = _orgs(d["institutions"])
    cnt = _counts(did, cx["org_id"] if role == "institution" else None)
    out["board"] = [{"institution": {"id": i, "name": (orgs.get(i) or {}).get("name", i)}, "counts": cnt.get(i, {s: 0 for s in STATUSES}),
                     "funnel": _funnel(cnt.get(i, {})), "total": sum(cnt.get(i, {}).values())}
                    for i in d["institutions"] if role == "owner" or i == cx["org_id"]]
    # slots: per interview day, capacity and who is placed there
    slots = d["timeline"].get("slots") or {}
    lids = [x["learner_id"] for x in ds]
    al = core.aliases(d["org_id"], lids)
    nm = core.names(lids) if role == "institution" else {}

    def who(lid):
        return nm.get(lid) if role == "institution" else al.get(lid)
    mine = set(lids)
    out["slots"] = [{"day": day, "capacity": d["capacity"], "booked": len([x for x in slots.get(day, []) if role == "owner" or x in mine]),
                     "total_booked": len(slots.get(day, [])), "people": [who(x) for x in slots.get(day, []) if x in mine][:40]}
                    for day in d["timeline"].get("interview_days", [])]
    slot_of = {lid: day for day, xs in slots.items() for lid in xs}
    req = [{"skill_id": s["skill_id"], "min_level": s["min_level"]} for s in elig]
    students = []
    for x in ds:
        e = idx.get(x["learner_id"])
        m, miss = _fit(e, req) if e else (0, req)
        row = {"status": x["status"], "at": x["at"], "fit": round(100 * m), "eligible": not miss,
               "missing": [sk.get(q["skill_id"], {}).get("name", q["skill_id"]) for q in miss][:3], "slot": slot_of.get(x["learner_id"]),
               "institution": (orgs.get(x["institution_id"]) or {}).get("name")}
        if role == "institution":
            row.update({"learner_id": x["learner_id"], "name": nm.get(x["learner_id"]) or x["learner_id"]})
        else:
            row.update({"alias": al.get(x["learner_id"])})
        students.append(row)
    students.sort(key=lambda r: (-STATUSES.index(r["status"]) if r["status"] in STATUSES else 0, -r["fit"]))
    out["students"] = students
    if role == "institution":   # who else could be nominated: own consenting students, by eligibility
        inn = set(lids)
        with db.conn() as c:
            meta = {r["learner_id"]: dict(r) for r in c.execute("SELECT learner_id, batch, branch FROM learner_institution WHERE org_id=?", (cx["org_id"],))}
        cand = []
        nm2 = core.names([x for x in core.institution_students(cx["org_id"]) if x not in inn])
        for lid in core.institution_students(cx["org_id"]):
            if lid in inn or lid not in idx:
                continue
            m, miss = _fit(idx[lid], req)
            cand.append({"learner_id": lid, "name": nm2.get(lid) or lid, "fit": round(100 * m), "ready": not miss,
                         "missing": [sk.get(q["skill_id"], {}).get("name", q["skill_id"]) for q in miss][:3],
                         "batch": (meta.get(lid) or {}).get("batch"), "branch": (meta.get(lid) or {}).get("branch"),
                         "target_role": idx[lid]["role_title"]})
        cand.sort(key=lambda r: (not r["ready"], len(r["missing"]), -r["fit"], r["name"]))
        out["eligible"] = {"ready": [x for x in cand if x["ready"]], "near": [x for x in cand if len(x["missing"]) == 1],
                           "rest": [x for x in cand if len(x["missing"]) > 1]}
    # offers by company (drive jobs): applications from these students that reached an offer
    offers = []
    if lids and d["job_ids"]:
        with db.conn() as c:
            q = ("SELECT a.job_id, COUNT(*) AS n FROM applications a WHERE a.stage IN ('offer','hired') AND a.job_id IN (" +
                 ",".join("?" * len(d["job_ids"])) + ") AND a.learner_id IN (" + ",".join("?" * len(lids)) + ") GROUP BY a.job_id")
            got = {r["job_id"]: r["n"] for r in c.execute(q, (*d["job_ids"], *lids))}
        titles = _job_titles(d["job_ids"])
        offers = [{"job_id": j, "title": titles.get(j, j), "org": out["org"], "offers": got.get(j, 0)} for j in d["job_ids"]]
    out["offers"] = offers
    out["offered_students"] = out["counts"].get("offered", 0)
    out["pipeline_link"] = f"/r/job?id={d['job_ids'][0]}&tab=applicants&source=drive" if role == "owner" and d["job_ids"] else None
    out["statuses"] = STATUSES
    return out


class NominateIn(BaseModel):
    learner_ids: list[str] = Field(min_length=1, max_length=200)


def nominate(cx, did, lids, at=None):
    d = _drive(did)
    if _drive_access(cx, d) != "institution":
        raise core.Forbidden("Only a placement cell in this drive nominates students")
    lids = _own(cx, lids)
    ts = at or core.now()
    with db.conn() as c:
        have = {r["learner_id"] for r in c.execute("SELECT learner_id FROM drive_students WHERE drive_id=?", (did,))}
    out = []
    for lid in lids:
        if lid in have:
            out.append({"learner_id": lid, "ok": False, "detail": "already in this drive"})
            continue
        with db.conn() as c:
            c.execute("INSERT INTO drive_students(drive_id,learner_id,institution_id,status,by_user,at) VALUES(?,?,?,?,?,?)",
                      (did, lid, cx["org_id"], "nominated", cx["user_id"], ts))
        core.notify_learner(lid, org_id=cx["org_id"], kind="drive", template_key="drive_nominated",
                            title=f"You are nominated for {d['title']}",
                            body=f"{cx['org_name']} nominated you for {d['title']}. Keep your proof up to date: the employer sees your proven skills, not your name.",
                            action={"type": "open_jobs", "ref": did}, vars={"org": cx["org_name"], "drive": d["title"]}, at=ts)
        out.append({"learner_id": lid, "ok": True})
    n = sum(1 for x in out if x["ok"])
    if n:
        core.audit(cx, "drive.nominate", subject=did, detail={"count": n, "drive": d["title"]}, at=ts)
        if d.get("by_user"):
            core.notify_user(d["by_user"], "drive", f"{cx['org_name']} nominated {n} student{'s' if n != 1 else ''} for {d['title']}",
                             f"/r/campus/drives?id={did}", at=ts)
    return {"results": out, "nominated": n}


@router.post("/drives/{did}/nominate")
def drive_nominate(did: str, b: NominateIn, cx=Depends(core.member)):
    return nominate(cx, did, b.learner_ids)


class DriveInviteIn(BaseModel):
    aliases: list[str] = []
    job_id: str | None = None
    note: str = Field(default="", max_length=400)


def invite_cohort(cx, did, aliases_=(), job_id=None, note="", at=None):
    """Employer: bulk invite nominated students (all of them when no alias is given) to apply to a drive job."""
    d = _drive(did)
    if _drive_access(cx, d) != "owner":
        raise core.Forbidden("Only the employer who runs the drive invites students")
    job_id = job_id or d["job_ids"][0]
    if job_id not in d["job_ids"]:
        raise core.Bad("Pick one of the drive's jobs")
    with db.conn() as c:
        rows = [dict(r) for r in c.execute("SELECT * FROM drive_students WHERE drive_id=? AND status='nominated'", (did,))]
    al = core.aliases(cx["org_id"], [r["learner_id"] for r in rows])
    want = {a.strip().upper() for a in aliases_ if a.strip()}
    rows = [r for r in rows if not want or al[r["learner_id"]] in want]
    if not rows:
        return {"results": [], "invited": 0}
    res = talent.invite(cx, [al[r["learner_id"]] for r in rows], job_id,
                        note or f"You were nominated for {d['title']}. Apply to take part.", at=at, source="drive", limit=False)
    ok = {x["alias"] for x in res["results"] if x["ok"] or "already" in (x.get("detail") or "")}
    ts = at or core.now()
    with db.conn() as c:
        for r in rows:
            if al[r["learner_id"]] in ok:
                c.execute("UPDATE drive_students SET status='invited', at=? WHERE id=?", (ts, r["id"]))
    return {"results": res["results"], "invited": len(ok)}


@router.post("/drives/{did}/invite")
def drive_invite(did: str, b: DriveInviteIn, cx=Depends(core.member)):
    return core.guard(invite_cohort, cx, did, b.aliases, b.job_id, b.note)


@router.post("/drives/{did}/slots")
def drive_slots(did: str, cx=Depends(core.member)):
    """Employer: place students who proved their skills into interview days, up to the daily capacity, best fit first."""
    d = _drive(did)
    if _drive_access(cx, d) != "owner":
        raise core.Forbidden("Only the employer who runs the drive plans slots")
    days = d["timeline"].get("interview_days") or []
    if not days:
        raise core.Bad("Add interview days to the drive first")
    slots = {day: list(d["timeline"].get("slots", {}).get(day, [])) for day in days}
    placed = {x for xs in slots.values() for x in xs}
    idx = talent.index()
    req = [{"skill_id": s["skill_id"], "min_level": s["min_level"]} for s in d["eligibility"].get("skills", [])]
    with db.conn() as c:
        rows = [r["learner_id"] for r in c.execute("SELECT learner_id FROM drive_students WHERE drive_id=? AND status IN ('proved','registered','started')",
                                                   (did,))]
    rows = sorted((x for x in rows if x not in placed and x in idx), key=lambda x: -_fit(idx[x], req)[0])
    n = 0
    for lid in rows:
        day = next((dd for dd in days if len(slots[dd]) < d["capacity"]), None)
        if not day:
            break
        slots[day].append(lid)
        n += 1
    tl = dict(d["timeline"])
    tl["slots"] = slots
    with db.conn() as c:
        c.execute("UPDATE drives SET timeline_json=? WHERE id=?", (db.dumps(tl), did))
    core.audit(cx, "schedule.offer", subject=did, detail={"drive": d["title"], "placed": n})
    return {"placed": n, **get_drive(did, cx)}


# ---------------------------------------------------------------- demo seed
def seed_demo(ctx):
    """Drive "Hubballi campus drive Jan 2027" (Rao Softworks with the KLE Tech cell): 30 students in mixed statuses,
    slots on two interview days; a second, newer drive with a few nominations."""
    cx = ctx["cx"].get("rao")
    cell = ctx["cx"].get("menon")
    J = ctx["jobs"]
    ago = ctx["ago"]
    if not cx or not cell or not J.get("J01"):
        return
    talent._CACHE.update(key=None, v=None)
    did = create_drive(cx, {"title": "Hubballi campus drive Jan 2027", "job_ids": [J["J01"]] + ([J["J02"]] if J.get("J02") else []),
                            "institution_ids": ["org_cell"], "skills": [],
                            "timeline": {"register_by": "2027-01-05", "challenge_from": "2027-01-06", "challenge_to": "2027-01-10",
                                         "interview_days": ["2027-01-14", "2027-01-15"]}, "capacity": 6}, at=ago(20))
    studs = [x for x in core.institution_students("org_cell", consent=True)]
    idx = talent.index()
    req = [{"skill_id": s["skill_id"], "min_level": s["min_level"]} for s in _drive(did)["eligibility"]["skills"]]
    studs.sort(key=lambda x: (-_fit(idx[x], req)[0] if x in idx else 0, x))
    pick = studs[:30]
    nominate(cell, did, pick, at=ago(16))
    # statuses: best fits went furthest
    plan = ["offered"] * 1 + ["interviewed"] * 2 + ["proved"] * 4 + ["started"] * 5 + ["registered"] * 5 + ["invited"] * 6
    with db.conn() as c:
        for i, lid in enumerate(pick):
            st = plan[i] if i < len(plan) else "nominated"
            c.execute("UPDATE drive_students SET status=?, at=? WHERE drive_id=? AND learner_id=?", (st, ago(max(1, 14 - i // 3)), did, lid))
    d = _drive(did)
    tl = dict(d["timeline"])
    placed = [lid for i, lid in enumerate(pick) if i < 7]
    tl["slots"] = {"2027-01-14": placed[:5], "2027-01-15": placed[5:]}
    with db.conn() as c:
        c.execute("UPDATE drives SET timeline_json=? WHERE id=?", (db.dumps(tl), did))
    # a newer drive, nominations just starting
    if J.get("J06"):
        d2 = create_drive(cx, {"title": "Support desk hiring day Feb 2027", "job_ids": [J["J06"]], "institution_ids": ["org_cell"], "skills": [],
                               "timeline": {"register_by": "2027-02-01", "challenge_from": "2027-02-02", "challenge_to": "2027-02-06",
                                            "interview_days": ["2027-02-10"]}, "capacity": 8}, at=ago(3))
        req2 = [{"skill_id": s["skill_id"], "min_level": s["min_level"]} for s in _drive(d2)["eligibility"]["skills"]]
        s2 = sorted((x for x in studs if x in idx and x not in pick[:10]), key=lambda x: -_fit(idx[x], req2)[0])[:6]
        nominate(cell, d2, s2, at=ago(1))
