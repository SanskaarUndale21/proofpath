"""First-party product analytics. No third-party trackers, no cookies, no IP or user agent stored.

Events table rows: name, subject (salted hash of a learner or user id, or of a random per-tab id for logged out
visitors), role, path (no query string), ref (dedupe key), source (web | server | sync), at.

  page_view       sent by the browser (Shell beacon). Skipped when the browser sends DNT: 1 or Sec-GPC: 1.
  funnel events   sign_up > first_proof > skill_proven > applied > interviewed > offered > hired.
                  Recorded from the system of record by sync_funnel(): every write path (old and new hiring routes,
                  learner offer replies, the seed) lands in the same tables, so reading them back once is complete and
                  never double counts (one row per name + ref).

Admin dashboard: funnel, weekly cohorts, time to hire, page views and the fairness slices from hire.insights.
Public /api/impact: aggregate numbers only, cached for a minute."""
import statistics
import time
from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, Header, Request
from pydantic import BaseModel, Field

from .. import db
from . import common, schema

router = APIRouter()

FUNNEL = ["sign_up", "first_proof", "skill_proven", "applied", "interviewed", "offered", "hired"]
CLIENT_EVENTS = {"page_view"}
STAGE_EVENT = {"interview": "interviewed", "offer": "offered", "hired": "hired"}


def _dt(s):
    try:
        return datetime.fromisoformat((s or "").replace("Z", "+00:00"))
    except ValueError:
        return None


def _week(s):
    d = _dt(s)
    if not d:
        return None
    d = d.date()
    return (d - timedelta(days=d.weekday())).isoformat()


def record(name, raw_subject, role="", path="", ref=None, props=None, source="server", at=None):
    schema.ensure()
    with db.conn() as c:
        if ref and c.execute("SELECT 1 FROM events WHERE name=? AND ref=?", (name, ref)).fetchone():
            return False
        c.execute("INSERT INTO events(name,subject,role,path,ref,props_json,source,at) VALUES(?,?,?,?,?,?,?,?)",
                  (name, common.subject(raw_subject), role, (path or "")[:120], ref, db.dumps(props or {}), source, at or db.now()))
    return True


# ---------------------------------------------------------------- sync from the system of record
def sync_funnel():
    """Idempotent: adds the funnel events that are not in the table yet. Returns how many were added."""
    schema.ensure()
    with db.conn() as c:
        have = {(r["name"], r["ref"]) for r in c.execute("SELECT name, ref FROM events WHERE ref IS NOT NULL")}
        learners = {r["id"]: r["created_at"] for r in c.execute("SELECT id, created_at FROM learners")}
        first_ev = {r["learner_id"]: r["at"] for r in c.execute("SELECT learner_id, MIN(created_at) AS at FROM evidence GROUP BY learner_id")}
        first_cred = {r["learner_id"]: r["at"] for r in c.execute("SELECT learner_id, MIN(created_at) AS at FROM credentials "
                                                                  "WHERE COALESCE(revoked,0)=0 GROUP BY learner_id")}
        apps = {r["id"]: (r["learner_id"], r["created_at"]) for r in c.execute("SELECT id, learner_id, created_at FROM applications")}
        stage_ev = c.execute("SELECT app_id, to_stage, MIN(at) AS at FROM app_events WHERE to_stage IN ('interview','offer','hired') "
                             "GROUP BY app_id, to_stage").fetchall()
        hired_now = c.execute("SELECT id, learner_id, updated_at FROM applications WHERE stage='hired'").fetchall()
    rows = []

    def add(name, lid, ref, at):
        if at and (name, ref) not in have:
            have.add((name, ref))
            rows.append((name, common.subject(lid), "learner", "", ref, "{}", "sync", at))

    for lid, created in learners.items():
        start = min(x for x in (created, first_ev.get(lid)) if x) if (created or first_ev.get(lid)) else None
        add("sign_up", lid, lid, start)
        add("first_proof", lid, lid, first_ev.get(lid))
        add("skill_proven", lid, lid, first_cred.get(lid))
    for aid, (lid, at) in apps.items():
        add("applied", lid, aid, at)
    for r in stage_ev:
        a = apps.get(r["app_id"])
        if a:
            add(STAGE_EVENT[r["to_stage"]], a[0], r["app_id"], r["at"])
    for r in hired_now:
        add("hired", r["learner_id"], r["id"], r["updated_at"])
    if rows:
        with db.conn() as c:
            c.executemany("INSERT INTO events(name,subject,role,path,ref,props_json,source,at) VALUES(?,?,?,?,?,?,?,?)", rows)
    return len(rows)


# ---------------------------------------------------------------- browser beacon
class EventIn(BaseModel):
    name: str = Field(max_length=40)
    path: str = Field(default="", max_length=300)
    sid: str = Field(default="", max_length=64)


@router.post("/api/events")
def collect(b: EventIn, request: Request, authorization: str = Header(default="")):
    if request.headers.get("dnt") == "1" or request.headers.get("sec-gpc") == "1":
        return {"ok": True, "stored": False}
    if b.name not in CLIENT_EVENTS:
        return {"ok": False, "stored": False}
    u = common.maybe_user(authorization)
    raw = (u.get("learner_id") or u["id"]) if u else ("anon:" + b.sid if b.sid else "")
    path = b.path.split("?")[0].split("#")[0]
    record(b.name, raw, role=(u or {}).get("role", "visitor"), path=path, source="web")
    return {"ok": True, "stored": True}


# ---------------------------------------------------------------- dashboard
def _events(names, since=None):
    q = "SELECT name, subject, ref, at FROM events WHERE name IN (" + ",".join("?" * len(names)) + ")"
    p = list(names)
    if since:
        q += " AND at>=?"
        p.append(since)
    with db.conn() as c:
        return c.execute(q, tuple(p)).fetchall()


def funnel(days=None):
    since = (datetime.now(timezone.utc) - timedelta(days=days)).strftime("%Y-%m-%dT%H:%M:%S") if days else None
    subs = defaultdict(set)
    for r in _events(FUNNEL, since):
        subs[r["name"]].add(r["subject"])
    out, prev = [], None
    for i, s in enumerate(FUNNEL):
        n = len(subs[s])
        out.append({"step": s, "n": n, "conv": round(n / prev, 3) if i and prev else None})
        prev = n
    return out


def cohorts(weeks=8):
    rows = _events(["sign_up", "first_proof", "skill_proven", "applied", "hired"])
    start = {}
    reached = defaultdict(set)
    for r in rows:
        if r["name"] == "sign_up":
            start[r["subject"]] = r["at"]
        else:
            reached[r["name"]].add(r["subject"])
    by_week = defaultdict(list)
    for s, at in start.items():
        w = _week(at)
        if w:
            by_week[w].append(s)
    out = []
    for w in sorted(by_week)[-weeks:]:
        ss = by_week[w]
        n = len(ss)
        out.append({"week": w, "n": n, **{k: round(sum(1 for s in ss if s in reached[k]) / n, 3) for k in
                                         ("first_proof", "skill_proven", "applied", "hired")}})
    return out


def time_to_hire():
    rows = _events(["applied", "hired"])
    applied = {r["ref"]: r["at"] for r in rows if r["name"] == "applied"}
    days = []
    for r in rows:
        if r["name"] == "hired" and r["ref"] in applied:
            a, h = _dt(applied[r["ref"]]), _dt(r["at"])
            if a and h and h >= a:
                days.append((h - a).total_seconds() / 86400)
    if not days:
        return {"n": 0, "median": None, "p25": None, "p75": None}
    q = statistics.quantiles(days, n=4, method="inclusive") if len(days) > 1 else [days[0]] * 3   # inclusive: stays inside the data
    return {"n": len(days), "median": round(statistics.median(days), 1), "p25": round(q[0], 1), "p75": round(q[2], 1)}


def page_views(days=14):
    since = (datetime.now(timezone.utc) - timedelta(days=days)).strftime("%Y-%m-%dT%H:%M:%S")
    with db.conn() as c:
        rows = c.execute("SELECT subject, role, path, at FROM events WHERE name='page_view' AND at>=?", (since,)).fetchall()
    per_day = Counter((r["at"] or "")[:10] for r in rows)
    today = datetime.now(timezone.utc).date()
    series = [{"day": (today - timedelta(days=i)).isoformat(), "n": per_day.get((today - timedelta(days=i)).isoformat(), 0)}
              for i in range(days - 1, -1, -1)]
    top = Counter(r["path"] for r in rows).most_common(8)
    roles = Counter(r["role"] or "visitor" for r in rows)
    return {"total": len(rows), "visitors": len({r["subject"] for r in rows}), "series": series,
            "top": [{"path": p, "n": n} for p, n in top], "roles": dict(roles)}


def _fairness_orgs():
    with db.conn() as c:
        return [dict(r) for r in c.execute("SELECT o.id, o.name, COUNT(a.id) AS n FROM orgs o JOIN job_specs s ON s.org_id=o.id "
                                           "JOIN applications a ON a.job_id=s.job_id WHERE o.kind='employer' GROUP BY o.id, o.name "
                                           "ORDER BY COUNT(a.id) DESC")]


def fairness(org_id=None):
    """Reuses hire.insights.fairness (four-fifths check with small-sample guard) for one employer org."""
    from ..hire import insights
    orgs = _fairness_orgs()
    if not orgs:
        return {"orgs": [], "org_id": None, "result": None}
    pick = next((o for o in orgs if o["id"] == org_id), orgs[0])
    cx = {"user_id": "admin", "id": "admin", "role": "recruiter", "org_id": pick["id"], "org_name": pick["name"], "org_kind": "employer",
          "team_role": "admin", "name": "Admin", "handle": "admin", "org": pick["name"]}
    return {"orgs": [{"id": o["id"], "name": o["name"], "n": o["n"]} for o in orgs], "org_id": pick["id"], "result": insights.fairness(None, cx)}


@router.get("/api/admin/analytics")
def dashboard(days: int | None = None, org_id: str | None = None, a=Depends(common.require_admin)):
    added = sync_funnel()
    return {"funnel": funnel(days), "cohorts": cohorts(), "time_to_hire": time_to_hire(), "page_views": page_views(),
            "fairness": fairness(org_id), "synced": added, "steps": FUNNEL}


# ---------------------------------------------------------------- public impact
_IMPACT = {}


def impact():
    hit = _IMPACT.get(schema._key())
    if hit and time.time() - hit[0] < 60:
        return hit[1]
    sync_funnel()
    with db.conn() as c:
        verified = schema.scalar(c, "SELECT COUNT(DISTINCT learner_id) FROM credentials WHERE COALESCE(revoked,0)=0") or 0
        proven = schema.scalar(c, "SELECT COUNT(*) FROM (SELECT DISTINCT learner_id, skill_id FROM evidence WHERE level>=1) x") or 0
        hires = schema.scalar(c, "SELECT COUNT(*) FROM applications WHERE stage='hired'") or 0
        langs = Counter()
        for r in c.execute("SELECT l.lang FROM learners l WHERE l.id IN (SELECT DISTINCT learner_id FROM credentials WHERE COALESCE(revoked,0)=0)"):
            langs[r["lang"] or "en"] += 1
        ev = c.execute("SELECT learner_id, skill_id, MIN(created_at) AS at FROM evidence WHERE level>=1 GROUP BY learner_id, skill_id").fetchall()
    weeks = Counter(_week(r["at"]) for r in ev if r["at"])
    wl = sorted(w for w in weeks if w)[-12:]
    tth = time_to_hire()
    out = {"learners_verified": int(verified), "skills_proven": int(proven), "hires": int(hires), "median_days_to_hire": tth["median"],
           "hires_timed": tth["n"], "langs": dict(langs), "weekly_skills": [{"week": w, "n": weeks[w]} for w in wl],
           "funnel": funnel(), "as_of": db.now()}
    _IMPACT[schema._key()] = (time.time(), out)
    return out


@router.get("/api/impact")
def impact_route():
    return impact()
