"""Package A: jobs. The job builder (skills, levels, weights, must-haves, knockouts, proxy filters with bias warnings,
proof rules), edit with a logged reason, close / reopen / duplicate, and the pool impact preview.

Rules this module enforces
  - weights are four whole numbers that sum to 100
  - every proxy filter (marks, college tier, graduation year, English, location) needs a written reason; it is stored
    with who kept it and the estimated impact, and logged as job.proxy_ack
  - once a job has applicants, changing skills, levels, must-haves or weights needs a change reason; every applicant is
    screened again and job.criteria_change is logged with before and after
  - a must-have that is not met caps the recommendation at review (jobs.screen); it never rejects
  - closed jobs take no applications (jobs.apply) and their board is read only (pipeline.py); close-out moves the
    remaining applicants to not_now with reason role_closed through core.transition
  - preview-impact returns aggregates only (5.13): counts per group, cells under 5 shown as "<5", never a person
Demographics (marks, tier, language) are read here only to build those aggregates."""
import math
import time
import uuid

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from .. import data, db
from . import core

router = APIRouter(prefix="/api/hire")

WEIGHT_KEYS = ["skills", "projects", "certificates", "interview"]
PROXY_KEYS = ["min_marks", "college_tier", "grad_year", "english", "location"]
CLOSE_REASONS = ["filled", "cancelled", "paused"]
WORK_MODES = ["", "onsite", "hybrid", "remote"]
KINDS = ["job", "internship"]
TIERS = ["Tier 1", "Tier 2", "Tier 3"]
KO_TYPES = ["bool", "date"]
PROXY_NOTE = {
    "min_marks": "Marks follow school, coaching and family money more than job skill.",
    "college_tier": "College tier follows family income and where a person grew up, not what they can do.",
    "grad_year": "A graduation year window screens by age and drops career changers and people who took a gap.",
    "english": "Fluent English follows the medium of schooling. If the job needs it, test it as a skill instead.",
    "location": "A distance limit screens by where people can afford to live. Relocation or remote work may solve it.",
}


# ---------------------------------------------------------------- input models
class SkillIn(BaseModel):
    skill_id: str
    min_level: int = 2
    weight: int = 3
    must: bool = False


class KnockIn(BaseModel):
    id: str = ""
    q: str = Field(default="", max_length=160)
    type: str = "bool"
    must: bool | str | None = True


class ProxyIn(BaseModel):
    key: str
    value: float | int | str | bool | list | None = None
    reason: str = Field(default="", max_length=400)


class JobIn(BaseModel):
    title: str = Field(default="", max_length=140)
    kind: str = "job"
    role_id: str
    location: str = Field(default="", max_length=80)
    work_mode: str = ""
    openings: int = 1
    pay: str = Field(default="", max_length=60)
    deadline: str = ""
    description: str = Field(default="", max_length=4000)
    skills: list[SkillIn] | None = None
    weights: dict | None = None
    knockouts: list[KnockIn] = []
    proxies: list[ProxyIn] = []
    proof: dict | None = None
    sla: dict | None = None
    publish: bool = False


class JobPatch(BaseModel):
    title: str | None = Field(default=None, max_length=140)
    kind: str | None = None
    role_id: str | None = None
    location: str | None = Field(default=None, max_length=80)
    work_mode: str | None = None
    openings: int | None = None
    pay: str | None = Field(default=None, max_length=60)
    deadline: str | None = None
    description: str | None = Field(default=None, max_length=4000)
    skills: list[SkillIn] | None = None
    weights: dict | None = None
    knockouts: list[KnockIn] | None = None
    proxies: list[ProxyIn] | None = None
    proof: dict | None = None
    sla: dict | None = None
    publish: bool | None = None
    change_reason: str = Field(default="", max_length=400)


class CloseIn(BaseModel):
    reason: str
    close_out: bool = False
    feedback_note: str = Field(default="", max_length=300)


class ReopenIn(BaseModel):
    deadline: str = ""


class ImpactIn(BaseModel):
    skills: list[SkillIn] | None = None
    role_id: str | None = None
    proxies: list[ProxyIn] = []


# ---------------------------------------------------------------- validation
def _today():
    return core.now()[:10]


def _need_editor(cx):
    if not core.can_move(cx):
        raise core.Forbidden("Your team role cannot create or edit jobs")


def _skills(rows, role_id=None):
    if rows is None:
        role = data.roles().get(role_id) or {}
        rows = [SkillIn(skill_id=s["skill_id"], min_level=s["min_level"]) for s in role.get("required_skills", [])]
    known = data.skills()
    out, seen = [], set()
    for s in rows:
        if s.skill_id not in known:
            raise core.Bad(f"Unknown skill {s.skill_id}")
        if s.skill_id in seen:
            continue
        seen.add(s.skill_id)
        if not 1 <= s.min_level <= 4:
            raise core.Bad("Each skill level is 1 to 4")
        if not 1 <= s.weight <= 5:
            raise core.Bad("Each skill weight is 1 to 5")
        out.append({"skill_id": s.skill_id, "min_level": int(s.min_level), "weight": int(s.weight), "must": bool(s.must)})
    if not out:
        raise core.Bad("Add at least one skill")
    if len(out) > 12:
        raise core.Bad("Keep it to 12 skills or fewer")
    return out


def _weights(w):
    if w is None:
        return dict(core.DEFAULT_WEIGHTS)
    try:
        out = {k: int(w.get(k, 0)) for k in WEIGHT_KEYS}
    except (TypeError, ValueError):
        raise core.Bad("Weights must be whole numbers")
    if any(v < 0 or v > 100 for v in out.values()):
        raise core.Bad("Each weight is 0 to 100")
    if sum(out.values()) != 100:
        raise core.Bad(f"Weights must add up to 100 (now {sum(out.values())})", total=sum(out.values()))
    return out


def _knockouts(rows):
    out = []
    for i, k in enumerate(rows or []):
        if k.type not in KO_TYPES:
            raise core.Bad("A knockout question is yes or no, or a date")
        q = (k.q or "").strip()
        if not q:
            raise core.Bad("Write the knockout question")
        must = k.must
        if k.type == "date":
            must = str(must or "")[:10]
            if len(must) != 10:
                raise core.Bad("Pick the date for the knockout question")
        else:
            must = bool(must)
        out.append({"id": (k.id or f"ko{i + 1}")[:24], "q": q[:160], "type": k.type, "must": must})
    if len(out) > 6:
        raise core.Bad("Keep it to 6 knockout questions or fewer")
    return out


def _proxy_value(key, v):
    try:
        if key == "min_marks":
            x = float(v)
            if not 0 < x <= 100:
                raise ValueError
            return round(x, 1)
        if key == "college_tier":
            xs = [t for t in (v or []) if t in TIERS]
            if not xs:
                raise ValueError
            return xs
        if key == "grad_year":
            a, b = int(v[0]), int(v[1])
            if not 1990 <= a <= b <= 2035:
                raise ValueError
            return [a, b]
        if key == "english":
            return True
        if key == "location":
            x = float(v)
            if not 0 < x <= 2000:
                raise ValueError
            return round(x)
    except (TypeError, ValueError, IndexError):
        pass
    raise core.Bad(f"Check the value of the {key.replace('_', ' ')} filter")


def _proxies(rows, old, cx, impact):
    """New or changed filters need a reason of at least 10 characters; unchanged ones keep their first acknowledgement."""
    prev = {p["key"]: p for p in old or []}
    out, acked = [], []
    for p in rows or []:
        if p.key not in PROXY_KEYS:
            raise core.Bad("Unknown filter")
        val = _proxy_value(p.key, p.value)
        reason = (p.reason or "").strip()
        was = prev.get(p.key)
        if was and was.get("value") == val and not reason:
            out.append(was)
            continue
        if len(reason) < 10:
            raise core.Bad("Say why this filter is needed (at least 10 characters). It is logged.", key=p.key)
        item = {"key": p.key, "value": val, "reason": reason[:400], "ack_by": cx["user_id"], "ack_name": cx.get("name"), "ack_at": core.now(),
                "impact": impact.get(p.key)}
        out.append(item)
        if not was or was.get("value") != val or was.get("reason") != reason:
            acked.append(item)
    return out, acked


def _proof(p, old=None):
    base = {**core.DEFAULT_PROOF, **(old or {})}
    p = p or {}
    langs = [x for x in (p.get("langs", base["langs"]) or []) if x in ("en", "hi", "kn")]
    if not langs:
        raise core.Bad("Allow at least one interview language")
    proj = p.get("project", base.get("project", "optional"))
    cert = p.get("certificate", base.get("certificate", "optional"))
    if proj not in ("optional", "required") or cert not in ("optional", "required"):
        raise core.Bad("Project and certificate are optional or required")
    return {"ai_interview": bool(p.get("ai_interview", base["ai_interview"])), "langs": langs, "project": proj, "certificate": cert,
            "blind": True}   # blind screening is locked on


def _sla(s, old=None):
    base = {"applied": 3, "review": 5, "interview": 7, "shortlisted": 5, "panel": 7, "offer": 7, **(old or {})}
    for k, v in (s or {}).items():
        if k in base:
            try:
                base[k] = max(1, min(60, int(v)))
            except (TypeError, ValueError):
                raise core.Bad("Stage time limits are whole days")
    return base


def _basics(kind, work_mode, openings, deadline, publish):
    if kind not in KINDS:
        raise core.Bad("Pick job or internship")
    if work_mode not in WORK_MODES:
        raise core.Bad("Pick onsite, hybrid or remote")
    if not 1 <= int(openings or 1) <= 500:
        raise core.Bad("Openings is 1 to 500")
    if deadline and (len(deadline) < 10 or deadline[4] != "-"):
        raise core.Bad("The last date must look like 2027-01-31")
    if publish and deadline and deadline[:10] < _today():
        raise core.Bad("The last date to apply is in the past")


# ---------------------------------------------------------------- reading
def _counts(job_ids):
    if not job_ids:
        return {}
    out = {j: {s: 0 for s in core.STAGES} for j in job_ids}
    q = "SELECT job_id, stage, COUNT(*) AS n FROM applications WHERE job_id IN (" + ",".join("?" * len(job_ids)) + ") GROUP BY job_id, stage"
    with db.conn() as c:
        for r in c.execute(q, tuple(job_ids)):
            if r["stage"] in out[r["job_id"]]:
                out[r["job_id"]][r["stage"]] = r["n"]
    return out


def _median(xs):
    xs = sorted(xs)
    if not xs:
        return None
    m = len(xs) // 2
    return xs[m] if len(xs) % 2 else round((xs[m - 1] + xs[m]) / 2, 1)


def _stage_days(job_id):
    """Days each active applicant has spent in their current stage (stored events, no re-screen)."""
    with db.conn() as c:
        apps = {r["id"]: (r["stage"], r["created_at"]) for r in c.execute("SELECT id, stage, created_at FROM applications WHERE job_id=?", (job_id,))}
        last = {r["app_id"]: r["at"] for r in c.execute("SELECT app_id, MAX(at) AS at FROM app_events WHERE job_id=? GROUP BY app_id", (job_id,))}
    return [core.days_between(last.get(a) or ca) for a, (st, ca) in apps.items() if st in core.ACTIVE]


def job_out(job_id, cx=None, counts=None, who=None, full=True):
    from .. import jobs
    j = jobs.get_job(job_id)
    spec = core.job_spec(job_id)
    cnt =(counts or _counts([job_id])).get(job_id) or {s: 0 for s in core.STAGES}
    total = sum(cnt.values())
    who = who if who is not None else ({m["user_id"]: m for m in core.members(spec["org_id"])} if spec["org_id"] else {})
    owner = who.get(j["recruiter_id"]) or {}
    end = spec.get("closed_at") if j["status"] == "closed" else None
    out = {**j, "kind": spec["kind"], "work_mode": spec["work_mode"], "openings": spec["openings"], "pay": spec["pay"], "deadline": spec["deadline"],
           "weights": spec["weights"], "proof": spec["proof"], "knockouts": spec["knockouts"], "proxies": spec["proxies"],
           "sla": _sla(None, spec["sla"]), "close_reason": spec["close_reason"], "closed_at": spec["closed_at"], "post_id": spec["post_id"],
           "counts": cnt, "applicants": total, "active": sum(cnt[s] for s in core.ACTIVE), "new": cnt.get("applied", 0),
           "days_open": core.days_between(j["created_at"], end), "owner": {"user_id": j["recruiter_id"], "name": owner.get("name") or ""},
           "deadline_passed": bool(spec["deadline"] and spec["deadline"][:10] < _today())}
    out.pop("recruiter_id", None)
    if full:
        days = _stage_days(job_id)
        out["stats"] = {"applicants": total, "in_review": cnt["applied"] + cnt["review"] + cnt["interview"], "shortlisted": cnt["shortlisted"] + cnt["panel"],
                        "offers": cnt["offer"] + cnt["hired"], "hired": cnt["hired"], "median_days": _median(days),
                        "waiting": sum(1 for d in days if d > 5)}
        team = spec["team"] or []
        out["team"] = [{"user_id": t["user_id"], "role": t.get("role"), "name": (who.get(t["user_id"]) or {}).get("name") or "",
                        "team_role": (who.get(t["user_id"]) or {}).get("team_role")} for t in team]
        if cx:
            out["can"] = {"edit": core.can_move(cx), "weights": core._job_admin(cx, {"job_id": job_id}, spec), "close": core.can_move(cx)}
    return out


@router.get("/jobs")
def list_jobs(status: str = "open", cx=Depends(core.member)):
    with db.conn() as c:
        rows = [dict(r) for r in c.execute("SELECT j.id, j.status FROM jobs j JOIN job_specs s ON s.job_id=j.id WHERE s.org_id=? "
                                           "ORDER BY j.created_at DESC", (cx["org_id"],))]
    tally = {"open": 0, "draft": 0, "closed": 0}
    for r in rows:
        tally[r["status"] if r["status"] in tally else "open"] += 1
    ids = [r["id"] for r in rows if status == "all" or r["status"] == status]
    cnt = _counts(ids)
    who = {m["user_id"]: m for m in core.members(cx["org_id"])}
    items = [job_out(i, cx, cnt, who, full=False) for i in ids]
    for it in items:
        it.pop("description", None)
        it.pop("keywords", None)
    return {"items": items, "total": len(items), "tally": tally}


@router.get("/jobs/{jid}")
def get_job(jid: str, cx=Depends(core.member)):
    core.can_job(cx, jid)
    return job_out(jid, cx)


# ---------------------------------------------------------------- writing
def _post_sync(job_id, cx, create=False):
    """Keep the feed post in step with the job. A published job gets one post; a draft has none."""
    from .. import jobs
    j = jobs.get_job(job_id)
    spec = core.job_spec(job_id)
    with db.conn() as c:
        p = c.execute("SELECT id FROM posts WHERE job_id=?", (job_id,)).fetchone()
        vals = (spec["kind"], j["title"][:140], (j["description"] or j["title"])[:4000], (j["location"] or "")[:80], (spec["pay"] or "")[:60],
                (spec["deadline"] or "")[:20])
        if p:
            c.execute("UPDATE posts SET kind=?, title=?, body=?, location=?, pay=?, deadline=? WHERE id=?", (*vals, p["id"]))
            pid = p["id"]
        elif create:
            pid = "post_" + uuid.uuid4().hex[:10]
            c.execute("INSERT INTO posts(id,author_id,org,kind,title,body,location,pay,deadline,job_id,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)",
                      (pid, cx["user_id"], cx["org_name"], *vals, job_id, core.now()))
        else:
            return None
        c.execute("UPDATE job_specs SET post_id=? WHERE job_id=?", (pid, job_id))
    return pid


def _write_spec(job_id, **kv):
    cols = ", ".join(f"{k}=?" for k in kv)
    with db.conn() as c:
        c.execute(f"UPDATE job_specs SET {cols}, updated_at=? WHERE job_id=?", (*kv.values(), core.now(), job_id))


def _user(cx):
    return {"id": cx["user_id"], "handle": cx.get("handle"), "org": cx.get("org_name"), "role": "recruiter"}


def _plan_gate(cx, job_id=None):
    """Billing: a job going live must fit the org's plan (ops/billing.py). Drafts are never limited."""
    from ..ops import billing
    billing.gate(cx, job_id)


def create(cx, b: JobIn, at=None):
    _need_editor(cx)
    from .. import jobs
    role = data.roles().get(b.role_id)
    if not role:
        raise core.Bad("Pick a role template")
    title = (b.title or "").strip() or role["title"]
    _basics(b.kind, b.work_mode, b.openings, b.deadline, b.publish)
    skills = _skills(b.skills, b.role_id)
    weights = _weights(b.weights)
    kos = _knockouts(b.knockouts)
    proof = _proof(b.proof)
    impact = preview(skills, [p.model_dump() for p in b.proxies], b.role_id)["by_key"] if b.proxies else {}
    proxies, acked = _proxies(b.proxies, [], cx, impact)
    denied = None
    if b.publish:
        try:
            _plan_gate(cx)
        except core.HireError as e:      # over the plan: keep the work as a draft, then say so (402)
            denied, b.publish = e, False
    status = "open" if b.publish else "draft"
    j = jobs.create_job(_user(cx), title, b.role_id, b.location.strip(), b.description.strip(), skills, kind=b.kind, pay=b.pay.strip(),
                        deadline=b.deadline[:10], status=status, at=at)
    _write_spec(j["id"], work_mode=b.work_mode, openings=int(b.openings), weights_json=db.dumps(weights), knockouts_json=db.dumps(kos),
                proxies_json=db.dumps(proxies), proof_json=db.dumps(proof), sla_json=db.dumps(_sla(b.sla)), status=status)
    core.audit(cx, "job.create", job_id=j["id"], subject=j["id"], detail={"title": title, "status": status, "skills": len(skills)}, at=at)
    for p in acked:
        core.audit(cx, "job.proxy_ack", job_id=j["id"], subject=j["id"], detail={"key": p["key"], "value": p["value"], "reason": p["reason"],
                                                                                    "impact": p.get("impact")}, at=at)
    if b.publish:
        _post_sync(j["id"], cx, create=True)
    if denied:
        denied.extra["job_id"] = j["id"]
        raise denied
    return job_out(j["id"], cx)


@router.post("/jobs")
def create_job(b: JobIn, cx=Depends(core.member)):
    return create(cx, b)


def _norm_skills(rows):
    return sorted((s["skill_id"], int(s["min_level"]), int(s.get("weight") or 3), bool(s.get("must"))) for s in rows)


def _rescreen(job_id):
    from .. import jobs
    with db.conn() as c:
        ids = [r["id"] for r in c.execute("SELECT id FROM applications WHERE job_id=?", (job_id,))]
    for aid in ids:
        jobs.get_application(aid, refresh=True)
    return len(ids)


def patch(cx, jid, b: JobPatch):
    _need_editor(cx)
    from .. import jobs
    core.can_job(cx, jid)
    cur = jobs.get_job(jid)
    spec = core.job_spec(jid)
    n_apps = cur["applicants"]
    if b.role_id and b.role_id != cur["role_id"]:
        if n_apps:
            raise core.Bad("The role template cannot change once people have applied")
        if b.role_id not in data.roles():
            raise core.Bad("Pick a role template")
    role_id = b.role_id or cur["role_id"]
    kind = b.kind if b.kind is not None else spec["kind"]
    work_mode = b.work_mode if b.work_mode is not None else spec["work_mode"]
    openings = b.openings if b.openings is not None else spec["openings"]
    deadline = (b.deadline if b.deadline is not None else spec["deadline"] or "")[:10]
    publishing = bool(b.publish) and cur["status"] == "draft"
    if publishing:
        _plan_gate(cx, jid)
    _basics(kind, work_mode, openings, deadline if (b.deadline is not None or publishing) else "", publishing)
    if publishing and not deadline:
        pass   # a job without a last date stays open until closed
    old_sk = [{"skill_id": s["skill_id"], "min_level": s["min_level"], "weight": s["weight"], "must": s["must"]} for s in cur["skills"]]
    new_sk = _skills(b.skills, role_id) if b.skills is not None else old_sk
    new_w = _weights(b.weights) if b.weights is not None else spec["weights"]
    sk_changed = _norm_skills(new_sk) != _norm_skills(old_sk)
    w_changed = {k: int(new_w[k]) for k in WEIGHT_KEYS} != {k: int(spec["weights"][k]) for k in WEIGHT_KEYS}
    if w_changed and not core._job_admin(cx, {"job_id": jid}, spec):
        raise core.Forbidden("Only a job admin can change the score weights")
    criteria = sk_changed or w_changed
    reason = (b.change_reason or "").strip()
    if criteria and cur["status"] == "closed":
        raise core.Conflict("Reopen the job before changing what it screens for")
    if criteria and n_apps and len(reason) < 5:
        raise core.Bad("People have applied. Say why the criteria changed: every applicant is screened again and the change is logged.",
                       need_reason=True, applicants=n_apps)
    impact = {}
    if b.proxies is not None and b.proxies:
        impact = preview(new_sk, [p.model_dump() for p in b.proxies], role_id)["by_key"]
    proxies, acked = _proxies(b.proxies, spec["proxies"], cx, impact) if b.proxies is not None else (spec["proxies"], [])
    removed = [p["key"] for p in spec["proxies"] if p["key"] not in {x["key"] for x in proxies}]
    changed = {}
    with db.conn() as c:
        sets = {}
        for k in ("title", "location", "description"):
            v = getattr(b, k)
            if v is not None and v.strip() != (cur[k] or ""):
                sets[k] = v.strip() if k != "title" else (v.strip() or cur["title"])
                changed[k] = True
        if b.role_id and b.role_id != cur["role_id"]:
            sets["role_id"] = b.role_id
            sets["keywords_json"] = db.dumps(jobs.keywords_for(b.role_id))
            changed["role_id"] = True
        if sk_changed:
            sets["skills_json"] = db.dumps(new_sk)
        if publishing:
            sets["status"] = "open"
        if sets:
            c.execute("UPDATE jobs SET " + ", ".join(f"{k}=?" for k in sets) + " WHERE id=?", (*sets.values(), jid))
    kv = {}
    for k, v in (("kind", kind), ("work_mode", work_mode), ("openings", int(openings)), ("deadline", deadline)):
        if getattr(b, k) is not None and v != spec[k]:
            kv[k] = v
            changed[k] = True
    if b.pay is not None and b.pay.strip() != (spec["pay"] or ""):
        kv["pay"] = b.pay.strip()
        changed["pay"] = True
    if w_changed:
        kv["weights_json"] = db.dumps(new_w)
    if b.knockouts is not None:
        kv["knockouts_json"] = db.dumps(_knockouts(b.knockouts))
        changed["knockouts"] = True
    if b.proxies is not None:
        kv["proxies_json"] = db.dumps(proxies)
    if b.proof is not None:
        kv["proof_json"] = db.dumps(_proof(b.proof, spec["proof"]))
        changed["proof"] = True
    if b.sla is not None:
        kv["sla_json"] = db.dumps(_sla(b.sla, spec["sla"]))
        changed["sla"] = True
    if publishing:
        kv["status"] = "open"
    if kv:
        _write_spec(jid, **kv)
    rescreened = 0
    if criteria:
        rescreened = _rescreen(jid) if n_apps else 0
        core.audit(cx, "job.criteria_change", job_id=jid, subject=jid,
                   detail={"reason": reason, "rescreened": rescreened, "skills": {"before": old_sk, "after": new_sk} if sk_changed else None,
                           "weights": {"before": spec["weights"], "after": new_w} if w_changed else None})
        if w_changed:
            core.audit(cx, "weights.change", job_id=jid, subject=jid, detail={"before": spec["weights"], "after": new_w, "reason": reason})
    for p in acked:
        core.audit(cx, "job.proxy_ack", job_id=jid, subject=jid, detail={"key": p["key"], "value": p["value"], "reason": p["reason"], "impact": p.get("impact")})
    if changed or removed or publishing:
        core.audit(cx, "job.edit", job_id=jid, subject=jid, detail={"fields": sorted(changed), "filters_removed": removed, "published": publishing})
    _post_sync(jid, cx, create=publishing)
    return {**job_out(jid, cx), "rescreened": rescreened}


@router.patch("/jobs/{jid}")
def patch_job(jid: str, b: JobPatch, cx=Depends(core.member)):
    return patch(cx, jid, b)


@router.post("/jobs/{jid}/publish")
def publish_job(jid: str, cx=Depends(core.member)):
    return patch(cx, jid, JobPatch(publish=True))


def close(cx, jid, b: CloseIn, at=None):
    _need_editor(cx)
    job = core.can_job(cx, jid)
    if b.reason not in CLOSE_REASONS:
        raise core.Bad("Pick why the job is closing", reasons=CLOSE_REASONS)
    if job["status"] != "open":
        raise core.Conflict("Only an open job can be closed", status=job["status"])
    ts = at or core.now()
    with db.conn() as c:
        c.execute("UPDATE jobs SET status='closed' WHERE id=?", (jid,))
        active = [r["id"] for r in c.execute("SELECT id FROM applications WHERE job_id=? AND stage IN (" + ",".join("?" * len(core.ACTIVE)) + ")",
                                             (jid, *core.ACTIVE))]
    _write_spec(jid, status="closed", close_reason=b.reason, closed_at=ts)
    note = (b.feedback_note or "").strip()
    moved, told, failed = 0, 0, []
    for aid in active:
        if b.close_out:
            try:
                core.transition(cx, aid, "not_now", "role_closed", note or "The job was closed", at=ts)
                moved += 1
            except core.HireError as e:
                failed.append({"id": aid, "detail": e.detail})
        else:
            row = core.app_row(aid)
            v = {"org": cx["org_name"], "job_title": job["title"]}
            core.notify_learner(row["learner_id"], org_id=cx["org_id"], app_id=aid, job_id=jid, kind="stage", template_key="job_closed",
                                title="This job was closed", body=f"{cx['org_name']} closed {job['title']}. Your application stays on record."
                                + (f" Note: {note}" if note else ""), vars={**v, "note": note}, at=ts)
            told += 1
    core.audit(cx, "job.close", job_id=jid, subject=jid, detail={"reason": b.reason, "close_out": b.close_out, "moved": moved, "told": told,
                                                                   "active": len(active)}, at=ts)
    return {**job_out(jid, cx), "closed_out": moved, "told": told, "failed": failed}


@router.post("/jobs/{jid}/close")
def close_job(jid: str, b: CloseIn, cx=Depends(core.member)):
    return close(cx, jid, b)


@router.post("/jobs/{jid}/reopen")
def reopen_job(jid: str, b: ReopenIn | None = None, cx=Depends(core.member)):
    _need_editor(cx)
    job = core.can_job(cx, jid)
    if job["status"] != "closed":
        raise core.Conflict("Only a closed job can be reopened", status=job["status"])
    dl = ((b.deadline if b else "") or "")[:10]
    if dl:
        _basics(job["kind"], job["work_mode"], job["openings"], dl, True)
    elif job.get("deadline") and job["deadline"][:10] < _today():
        raise core.Bad("The last date to apply has passed. Set a new one to reopen.", need_deadline=True)
    _plan_gate(cx, jid)
    with db.conn() as c:
        c.execute("UPDATE jobs SET status='open' WHERE id=?", (jid,))
    kv = {"status": "open", "close_reason": None, "closed_at": None}
    if dl:
        kv["deadline"] = dl
    _write_spec(jid, **kv)
    core.audit(cx, "job.reopen", job_id=jid, subject=jid, detail={"deadline": dl or job.get("deadline")})
    _post_sync(jid, cx, create=True)
    return job_out(jid, cx)


@router.post("/jobs/{jid}/duplicate")
def duplicate_job(jid: str, cx=Depends(core.member)):
    """A draft copy: same skills, levels, weights, knockouts and proof rules. Proxy filters are not copied (each needs
    its own reason) and nobody's application moves."""
    _need_editor(cx)
    from .. import jobs
    src = core.can_job(cx, jid)
    spec = core.job_spec(jid)
    j = jobs.create_job(_user(cx), (src["title"] + " (copy)")[:140], src["role_id"], src["location"], src["description"],
                        [{"skill_id": s["skill_id"], "min_level": s["min_level"], "weight": s["weight"], "must": s["must"]} for s in src["skills"]],
                        kind=spec["kind"], pay=spec["pay"], deadline="", status="draft")
    _write_spec(j["id"], work_mode=spec["work_mode"], openings=spec["openings"], weights_json=db.dumps(spec["weights"]),
                knockouts_json=db.dumps(spec["knockouts"]), proof_json=db.dumps(spec["proof"]), sla_json=db.dumps(_sla(None, spec["sla"])),
                status="draft")
    core.audit(cx, "job.create", job_id=j["id"], subject=j["id"], detail={"copy_of": jid, "status": "draft"})
    return job_out(j["id"], cx)


# ---------------------------------------------------------------- pool impact preview (aggregates only)
_POOL = {"at": 0, "rows": None}


def _pool_rows():
    """Every learner with an account or mock data: proven levels plus the few attributes a proxy filter would read.
    Cached for two minutes (about 130 learners, half a second to build)."""
    if _POOL["rows"] is not None and time.time() - _POOL["at"] < 120:
        return _POOL["rows"]
    from .. import profile
    with db.conn() as c:
        rows = [dict(r) for r in c.execute("SELECT l.id, l.lang, l.device, l.meta_json, l.is_mock, "
                                           "(SELECT 1 FROM users u WHERE u.learner_id=l.id LIMIT 1) AS acct FROM learners l")]
        inst = {r["learner_id"]: r["batch"] for r in c.execute("SELECT learner_id, batch FROM learner_institution")}
    out = []
    for r in rows:
        if not r["is_mock"] and not r["acct"]:
            continue
        m = db.loads(r["meta_json"]) or {}
        try:
            lv = profile.levels(r["id"])
        except Exception:
            lv = {}
        pl = (m.get("preferred_language") or "").strip().lower()
        out.append({"lv": lv, "tier": m.get("college_tier") or "Not given", "marks": m.get("marks_percent"),
                    "english": (pl == "english") if pl else ((r["lang"] or "en") == "en" if m else None),
                    "grad": int(inst[r["id"]]) if str(inst.get(r["id"]) or "").isdigit() else None, "km": None,
                    "device": r["device"] or "Not given", "lang": r["lang"] or "en"})
    _POOL.update(at=time.time(), rows=out)
    return out


def _passes(p, key, val):
    """True / False, or None when the person has no data for this filter (a real filter drops them too)."""
    if key == "min_marks":
        return None if p["marks"] is None else p["marks"] >= val
    if key == "college_tier":
        return None if p["tier"] == "Not given" else p["tier"] in val
    if key == "grad_year":
        return None if p["grad"] is None else val[0] <= p["grad"] <= val[1]
    if key == "english":
        return p["english"]
    if key == "location":
        return None if p["km"] is None else p["km"] <= val
    return True


def _cell(n):
    return n if n >= 5 else "<5"


def _share(rows, fn):
    return round(100 * sum(1 for r in rows if fn(r)) / len(rows)) if len(rows) >= 5 else None


def preview(skills, proxies, role_id=None):
    if not skills:
        role = data.roles().get(role_id) or {}
        skills = [{"skill_id": s["skill_id"], "min_level": s["min_level"], "must": False} for s in role.get("required_skills", [])]
    skills = [s if isinstance(s, dict) else s.model_dump() for s in skills]
    need = max(1, math.ceil(len(skills) / 4))   # a quarter of the skills at level, plus every must-have

    def match(p):
        met = [s for s in skills if (p["lv"].get(s["skill_id"]) or 0) >= int(s["min_level"])]
        return len(met) >= need and all((p["lv"].get(s["skill_id"]) or 0) >= int(s["min_level"]) for s in skills if s.get("must"))

    rows = _pool_rows()
    before = [p for p in rows if match(p)]
    after = list(before)
    by_key, warnings = {}, []
    for pr in proxies or []:
        key = pr.get("key")
        if key not in PROXY_KEYS:
            continue
        try:
            val = _proxy_value(key, pr.get("value"))
        except core.Bad:
            continue
        res = [_passes(p, key, val) for p in before]
        have = sum(1 for x in res if x is not None)
        estimable = bool(before) and have >= len(before) / 2
        removed = sum(1 for x in res if x is not True) if estimable else None
        if estimable:
            after = [p for p in after if _passes(p, key, val) is True]
        by_key[key] = {"removed": removed, "missing": len(res) - have, "of": len(before), "estimable": estimable}
        warnings.append({"key": key, "text": PROXY_NOTE[key], **by_key[key]})

    def groups(attr, order=None):
        ks = order or sorted({p[attr] for p in rows})
        return [{"g": k, "before": _cell(sum(1 for p in before if p[attr] == k)), "after": _cell(sum(1 for p in after if p[attr] == k))}
                for k in ks if any(p[attr] == k for p in before)]

    t23 = lambda p: p["tier"] in ("Tier 2", "Tier 3")
    basic = lambda p: "basic" in (p["device"] or "").lower()
    non_en = lambda p: p["lang"] != "en"
    return {"pool": {"before": len(before), "after": len(after), "removed": len(before) - len(after), "of_all": len(rows)},
            "shares": {"tier23": {"before": _share(before, t23), "after": _share(after, t23)},
                       "basic_phone": {"before": _share(before, basic), "after": _share(after, basic)},
                       "non_english": {"before": _share(before, non_en), "after": _share(after, non_en)}},
            "groups": {"tier": groups("tier", TIERS + ["Not given"]), "device": groups("device"), "lang": groups("lang")},
            "warnings": warnings, "by_key": by_key, "rule": f"A match proves at least {need} of {len(skills)} skills at the job's level and every must-have.",
            "min_cell": 5}


@router.post("/jobs/preview-impact")
def preview_impact(b: ImpactIn, cx=Depends(core.member)):
    out = preview([s.model_dump() for s in b.skills] if b.skills else None, [p.model_dump() for p in b.proxies], b.role_id)
    out.pop("by_key", None)
    return out


# ---------------------------------------------------------------- seed (mock): specs that show must-haves and one acknowledged filter
def seed_demo(ctx):
    from .. import jobs
    J, cx = ctx.get("jobs") or {}, ctx.get("cx") or {}
    rao = cx.get("rao")
    if not rao:
        return
    plan = {
        "J01": {"must": {"S01", "S05"}, "weight": {"S01": 5, "S05": 4, "S07": 2}, "mode": "hybrid", "openings": 2,
                "ko": [{"id": "join", "q": "Can you join by this date?", "type": "date", "must": "2027-02-15"},
                       {"id": "loc", "q": "Can you work from Hubballi two days a week?", "type": "bool", "must": True}]},
        "J06": {"must": {"S24"}, "weight": {"S24": 5, "S16": 4}, "mode": "onsite", "openings": 3,
                "ko": [{"id": "shift", "q": "Can you work a 9 to 6 shift, Monday to Saturday?", "type": "bool", "must": True}]},
        "J02": {"must": set(), "weight": {"S03": 4}, "mode": "remote", "openings": 2, "ko": []},
    }
    for key, p in plan.items():
        jid = J.get(key)
        if not jid:
            continue
        j = jobs.get_job(jid)
        sk = [{"skill_id": s["skill_id"], "min_level": s["min_level"], "weight": p["weight"].get(s["skill_id"], 3),
               "must": s["skill_id"] in p["must"]} for s in j["skills"]]
        with db.conn() as c:
            c.execute("UPDATE jobs SET skills_json=? WHERE id=?", (db.dumps(sk), jid))
        _write_spec(jid, work_mode=p["mode"], openings=p["openings"], knockouts_json=db.dumps(p["ko"]),
                    sla_json=db.dumps(_sla(None)))
        if p["must"]:
            _rescreen(jid)
    jid = J.get("J06")
    if jid:   # one filter kept on purpose, with its reason and estimated impact, so the warning trail shows in the demo
        val = 60.0
        imp = preview(jobs.get_job(jid)["skills"], [{"key": "min_marks", "value": val}])["by_key"].get("min_marks")
        at = ctx["ago"](20) if ctx.get("ago") else None
        item = {"key": "min_marks", "value": val, "reason": "Client contract for this support desk asks for 60 percent in the last exam (mock).",
                "ack_by": rao["user_id"], "ack_name": rao.get("name"), "ack_at": at or core.now(), "impact": imp}
        _write_spec(jid, proxies_json=db.dumps([item]))
        core.audit(rao, "job.proxy_ack", job_id=jid, subject=jid, detail={"key": "min_marks", "value": val, "reason": item["reason"], "impact": imp}, at=at)
