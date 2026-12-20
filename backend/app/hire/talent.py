"""Package E: talent discovery by proven ability, talent pools, saved searches with match alerts, invites to apply.

Blind by design (5.2, 5.12): every recruiter payload names a learner only by the org alias (K-XXXXX). No learner id,
display name, handle, credential id or links ever leave these routes. A signed credential is verified here, on the
server, and only the verdict and the check list are returned (the public credential JSON names the holder).
Consent (5.14): discover and pools include only learners whose latest `discover` consent is granted. Pool members added
from an application to the org stay (the org already has that relationship). Withdrawal takes effect on the next read.
Ranking inputs are proven levels, confidence, recency, growth and language only. Never name, gender, college or marks.
"""
import hashlib
import json
import threading
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from .. import data, db, recruiter
from . import core

router = APIRouter(prefix="/api/hire")

INVITE_LIMIT = 20                        # invites per org per rolling 24 hours (mock trust gating)
GROWTH_DAYS = 56                         # "improving" = levels gained in the last 8 weeks
LOCATIONS = ["Hubballi", "Dharwad", "Belagavi", "Bengaluru", "Mysuru", "Mangaluru"]
CONF_RANK = {"low": 1, "medium": 2, "high": 3}
LANG_NAME = recruiter.CODE_OF


def _now_dt():
    return datetime.now(timezone.utc)


def _iso(dt):
    return dt.strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"


def _before(days):
    return _iso(_now_dt() - timedelta(days=days))


# ---------------------------------------------------------------- work preferences (mock)
def prefs(lid):
    """Where and what a learner is open to. Mock: derived from the id so it is stable across runs (the learner app has
    no preference screen yet). These are choices the learner makes, not where they live."""
    h = int(hashlib.sha1(("prefs:" + lid).encode()).hexdigest()[:8], 16)
    n = 1 + h % 3
    locs = [LOCATIONS[(h >> 3) % len(LOCATIONS)]]
    for i in range(1, n):
        x = LOCATIONS[(h >> (5 + i * 3)) % len(LOCATIONS)]
        if x not in locs:
            locs.append(x)
    remote = (h >> 17) % 3 != 0
    kinds = [["job", "internship"], ["job"], ["internship", "job"], ["internship"]][(h >> 20) % 4]
    return {"locations": locs, "remote": remote, "open_to": sorted(set(kinds))}


# ---------------------------------------------------------------- talent index (bulk, cached)
_LOCK = threading.Lock()
_CACHE = {"key": None, "v": None}


def _index_key():
    with db.conn() as c:
        parts = [c.execute(q).fetchone()["n"] for q in (
            "SELECT COALESCE(MAX(id),0) AS n FROM evidence", "SELECT COUNT(*) AS n FROM credentials",
            "SELECT COALESCE(SUM(revoked),0) AS n FROM credentials", "SELECT COALESCE(MAX(id),0) AS n FROM consents",
            "SELECT COALESCE(MAX(id),0) AS n FROM projects", "SELECT COUNT(*) AS n FROM learners")]
    return tuple(parts)


def index(force=False):
    """{learner_id: entry} for every learner, built with a fixed number of queries. Rebuilt when evidence, credentials,
    consents, projects or learners change."""
    from .. import identity, profile
    key = _index_key()
    with _LOCK:
        if not force and _CACHE["key"] == key and _CACHE["v"] is not None:
            return _CACHE["v"]
    identity._ensure()
    sk = data.skills()
    roles = data.roles()
    field_of = {}
    for f in data.fields():
        for r in f.get("role_ids", []):
            field_of.setdefault(r, f)
    out = {}
    with db.conn() as c:
        for r in c.execute("SELECT id, lang, target_role FROM learners"):
            out[r["id"]] = {"lid": r["id"], "lang": r["lang"] or "en", "target_role": r["target_role"], "skills": {}, "creds": [],
                            "cred_id": None, "identity": False, "project": {"n": 0, "verified": 0, "defended": 0}, "consent": {},
                            "last_at": None}
        by = {}
        for r in c.execute("SELECT learner_id, skill_id, source, level, created_at FROM evidence ORDER BY id DESC"):
            by.setdefault((r["learner_id"], r["skill_id"]), []).append(dict(r))
        for (lid, sid), evs in by.items():
            e = out.get(lid)
            if not e or sid not in sk:
                continue
            lvl, conf = profile._combine(evs)
            last = max(x["created_at"] or "" for x in evs)
            e["skills"][sid] = {"level": lvl, "conf": conf, "last_at": last, "n": len(evs)}
            if last and (not e["last_at"] or last > e["last_at"]):
                e["last_at"] = last
        for r in c.execute("SELECT id, learner_id, json, created_at, revoked FROM credentials ORDER BY created_at"):
            e = out.get(r["learner_id"])
            if not e:
                continue
            try:
                cj = json.loads(r["json"])
                lv = {s["skill_id"]: s["level"] for s in cj["credentialSubject"]["skills"]}
                at = cj.get("validFrom") or r["created_at"]
            except Exception:
                continue
            e["creds"].append((at, lv))
            if not r["revoked"]:
                e["cred_id"] = r["id"]
        for r in c.execute("SELECT learner_id FROM identity_templates"):
            if r["learner_id"] in out:
                out[r["learner_id"]]["identity"] = True
        for r in c.execute("SELECT learner_id, report_json, defense_json, status FROM projects"):
            e = out.get(r["learner_id"])
            if not e:
                continue
            rep = db.loads(r["report_json"]) or {}
            dfn = db.loads(r["defense_json"]) or {}
            e["project"]["n"] += 1
            e["project"]["verified"] += rep.get("band") == "verified"
            e["project"]["defended"] += dfn.get("score") is not None
        for r in c.execute("SELECT learner_id, purpose, granted FROM consents ORDER BY id"):
            if r["learner_id"] in out:
                out[r["learner_id"]]["consent"][r["purpose"]] = bool(r["granted"])
    for e in out.values():
        e["total"] = sum(s["level"] for s in e["skills"].values())
        e["role_title"] = (roles.get(e["target_role"]) or {}).get("title") or e["target_role"]
        f = field_of.get(e["target_role"])
        e["field"] = f["id"] if f else None
        e["field_name"] = f["name"] if f else None
        e["prefs"] = prefs(e["lid"])
        e["languages"] = sorted({LANG_NAME.get(e["lang"], e["lang"])} - {"English"}) + ["English"]
    with _LOCK:
        _CACHE.update(key=key, v=out)
    return out


def discoverable(e):
    return bool(e and e["consent"].get("discover"))


def growth(e, skill_ids=None, days=GROWTH_DAYS):
    """Levels gained in the window: today's proven levels minus the signed credential that was current `days` ago
    (or the first one inside the window). Also a short series of totals for a sparkline."""
    keep = set(skill_ids) if skill_ids else None

    def tot(lv):
        return sum(v for k, v in lv.items() if keep is None or k in keep)

    now_lv = {k: s["level"] for k, s in e["skills"].items()}
    cut = _before(days)
    creds = e["creds"]
    base = None
    for at, lv in creds:
        if (at or "") <= cut:
            base = lv
    if base is None and creds:
        base = creds[0][1]
    series = [tot(lv) for _, lv in creds[-5:]]
    if not series or series[-1] != tot(now_lv):
        series.append(tot(now_lv))
    return (tot(now_lv) - tot(base)) if base is not None else 0, series


def _parse(q, cx):
    """Merge the need text, the job and explicit skills into one requirement list."""
    reqs = {}
    langs = list(q.get("languages") or [])
    parsed_text = None
    if q.get("job_id"):
        job = core.can_job(cx, q["job_id"])
        for s in job["skills"]:
            reqs[s["skill_id"]] = max(reqs.get(s["skill_id"], 0), int(s["min_level"] or 1))
    if (q.get("need_text") or "").strip():
        parsed_text = recruiter.parse_need(q["need_text"])
        for s in parsed_text["skills"]:
            reqs[s["skill_id"]] = max(reqs.get(s["skill_id"], 0), s["min_level"])
        langs = list(dict.fromkeys(langs + parsed_text["languages"]))
    for s in q.get("skills") or []:
        sid = s.get("skill_id")
        if sid in data.skills():
            reqs[sid] = max(reqs.get(sid, 0), max(1, min(4, int(s.get("min_level") or 1))))
    return [{"skill_id": k, "min_level": v} for k, v in reqs.items()], langs, parsed_text


def _relations(org_id):
    """Which learners the org already knows, and how: applications, invites, pools, drives."""
    rel = {}
    with db.conn() as c:
        for r in c.execute("SELECT a.learner_id, a.id, a.stage, j.title FROM applications a JOIN job_specs s ON s.job_id=a.job_id "
                           "JOIN jobs j ON j.id=a.job_id WHERE s.org_id=?", (org_id,)):
            rel.setdefault(r["learner_id"], {}).setdefault("apps", []).append({"id": r["id"], "stage": r["stage"], "job_title": r["title"]})
        for r in c.execute("SELECT i.learner_id, i.status, i.at, j.title FROM invites i LEFT JOIN jobs j ON j.id=i.job_id WHERE i.org_id=?",
                           (org_id,)):
            rel.setdefault(r["learner_id"], {}).setdefault("invites", []).append({"status": r["status"], "job_title": r["title"], "at": r["at"]})
        for r in c.execute("SELECT p.learner_id, o.id, o.name, p.source_app_id FROM pool_members p JOIN pools o ON o.id=p.pool_id WHERE o.org_id=?",
                           (org_id,)):
            rel.setdefault(r["learner_id"], {}).setdefault("pools", []).append({"id": r["id"], "name": r["name"], "from_app": bool(r["source_app_id"])})
    return rel


def _status(rel):
    if not rel:
        return "new"
    if rel.get("apps"):
        return "applied"
    if any(i["status"] in ("sent", "accepted") for i in rel.get("invites", [])):
        return "invited"
    if rel.get("pools"):
        return "in_pool"
    return "new"


def card(e, alias_, reqs=None, rel=None, sk=None):
    """The blind talent card. Only proof, growth, language and the learner's own work preferences."""
    sk = sk or data.skills()
    reqs = reqs or []
    ids = [r["skill_id"] for r in reqs]
    g, series = growth(e, ids or None)
    rows = []
    for r in reqs:
        s = e["skills"].get(r["skill_id"]) or {}
        lvl = s.get("level") or 0
        rows.append({"skill_id": r["skill_id"], "name": sk.get(r["skill_id"], {}).get("name", r["skill_id"]), "need": r["min_level"],
                     "level": lvl, "met": lvl >= r["min_level"], "confidence": s.get("conf"), "last_at": s.get("last_at")})
    top = sorted(e["skills"].items(), key=lambda kv: (-kv[1]["level"], -CONF_RANK.get(kv[1]["conf"], 0), kv[0]))[:4]
    match = None
    if reqs:
        match = round(100 * sum(min((x["level"]) / max(x["need"], 1), 1) for x in rows) / len(rows))
    rel = rel or {}
    return {"alias": alias_, "match": match, "skills": rows,
            "top": [{"skill_id": k, "name": sk.get(k, {}).get("name", k), "level": v["level"], "confidence": v["conf"], "last_at": v["last_at"]}
                    for k, v in top],
            "skills_met": sum(1 for x in rows if x["met"]), "skills_total": len(rows), "proven_skills": len(e["skills"]),
            "total_level": e["total"], "growth": g, "growth_series": series, "signed": bool(e["cred_id"]),
            "identity_checked": e["identity"], "languages": e["languages"], "target_role": e["role_title"], "field": e["field_name"],
            "last_proved_at": e["last_at"], "project": {"verified": e["project"]["verified"] > 0, "defended": e["project"]["defended"] > 0},
            "locations": e["prefs"]["locations"], "remote": e["prefs"]["remote"], "open_to": e["prefs"]["open_to"],
            "status": _status(rel), "pools": [{"id": p["id"], "name": p["name"]} for p in rel.get("pools", [])],
            "applied_to": [a["job_title"] for a in rel.get("apps", [])],
            "invited_to": [i["job_title"] for i in rel.get("invites", []) if i["status"] in ("sent", "accepted")]}


HOW = ("Match = average over the skills you asked for of min(proven level / level needed, 1). Ties: more levels above the bar, then "
       "more recent proof. Growth = levels gained in the last 8 weeks, from the signed credential chain. Only proven evidence counts. "
       "Names, colleges, marks and gender are never used. Only learners who agreed to be discovered are listed.")


def run_search(cx, q, limit=None):
    """Core search used by the route, saved searches and seeds. Returns (items with _lid kept privately, meta)."""
    reqs, langs, parsed_text = _parse(q, cx)
    idx = index()
    sk = data.skills()
    ids = [r["skill_id"] for r in reqs]
    min_conf = CONF_RANK.get(q.get("min_confidence") or "", 0)
    recent = q.get("proved_within_days")
    cut = _before(int(recent)) if recent else None
    loc = (q.get("location") or "").strip()
    top = None
    if q.get("top_skill"):   # top 10% proven in one skill this month, opt-in learners only (compete.py)
        from .. import compete
        top = {t["lid"] for t in compete.top_proven(q["top_skill"])}
    seen = set()
    res = []
    for lid, e in idx.items():
        if not discoverable(e):
            continue
        if top is not None and lid not in top:
            continue
        if reqs:
            seen |= {s for s in ids if s in e["skills"]}
        if langs and not (set(langs) & set(e["languages"])):
            continue
        if q.get("field") and e["field"] != q["field"]:
            continue
        if q.get("verified_only") and not e["cred_id"]:
            continue
        if q.get("identity_checked") and not e["identity"]:
            continue
        if q.get("has_project") and not e["project"]["defended"]:
            continue
        if q.get("open_to") and q["open_to"] not in e["prefs"]["open_to"]:
            continue
        if loc:
            if loc.lower() == "remote":
                if not e["prefs"]["remote"]:
                    continue
            elif loc not in e["prefs"]["locations"]:
                continue
        if reqs:
            m = sum(min((e["skills"].get(r["skill_id"], {}).get("level") or 0) / max(r["min_level"], 1), 1) for r in reqs) / len(reqs)
            if m <= 0:
                continue
            if min_conf and any(CONF_RANK.get((e["skills"].get(s) or {}).get("conf"), 0) < min_conf for s in ids if s in e["skills"]):
                continue
            if cut and not any(((e["skills"].get(s) or {}).get("last_at") or "") >= cut for s in ids):
                continue
            above = sum(max((e["skills"].get(r["skill_id"], {}).get("level") or 0) - r["min_level"], 0) for r in reqs)
        else:
            if not e["skills"]:
                continue
            if min_conf and not any(CONF_RANK.get(s["conf"], 0) >= min_conf for s in e["skills"].values()):
                continue
            if cut and (e["last_at"] or "") < cut:
                continue
            m, above = None, e["total"]
        g, _ = growth(e, ids or None)
        if q.get("min_growth") is not None and g < int(q["min_growth"]):
            continue
        res.append((lid, m, above, g, e["last_at"] or ""))
    sort = q.get("sort") or "match"
    if sort == "growth":
        res.sort(key=lambda x: (-x[3], -(x[1] or 0), -x[2], x[0]))
    elif sort == "recent":
        res.sort(key=lambda x: (x[4], x[1] or 0), reverse=True)
    else:
        res.sort(key=lambda x: (-(x[1] or 0), -x[2], "".join(chr(255 - ord(ch)) for ch in x[4]), x[0]))
    total = len(res)
    lim = max(1, min(100, int(limit or q.get("limit") or 30)))
    page = res[:lim]
    al = core.aliases(cx["org_id"], [x[0] for x in page])
    rel = _relations(cx["org_id"])
    items = []
    for lid, *_ in page:
        it = card(idx[lid], al[lid], reqs, rel.get(lid), sk)
        it["_lid"] = lid
        items.append(it)
    meta = {"total": total, "parsed": {"skills": [{**r, "name": sk.get(r["skill_id"], {}).get("name", r["skill_id"])} for r in reqs],
                                       "languages": langs, "from_text": bool(parsed_text)},
            "no_proof_yet_for": [sk.get(s, {}).get("name", s) for s in ids if s not in seen], "how": HOW}
    return items, meta


def _public(items):
    return [{k: v for k, v in it.items() if k != "_lid"} for it in items]


def invites_today(org_id):
    with db.conn() as c:
        return c.execute("SELECT COUNT(*) AS n FROM invites WHERE org_id=? AND at>?", (org_id, _before(1))).fetchone()["n"]


# ---------------------------------------------------------------- routes: discover
class SkillNeed(BaseModel):
    skill_id: str
    min_level: int = Field(default=2, ge=1, le=4)


class SearchIn(BaseModel):
    need_text: str | None = Field(default=None, max_length=500)
    job_id: str | None = None
    skills: list[SkillNeed] = []
    languages: list[str] = []
    field: str | None = None
    verified_only: bool = False
    identity_checked: bool = False
    min_growth: int | None = Field(default=None, ge=0, le=20)
    has_project: bool = False
    min_confidence: str | None = None
    proved_within_days: int | None = Field(default=None, ge=1, le=365)
    location: str | None = None
    open_to: str | None = None
    top_skill: str | None = None
    sort: str = "match"
    limit: int = Field(default=30, ge=1, le=100)


def _q(b: SearchIn):
    d = b.model_dump()
    d["skills"] = [s.model_dump() if hasattr(s, "model_dump") else s for s in b.skills]
    return d


@router.post("/talent/search")
def search(b: SearchIn, cx=Depends(core.member)):
    items, meta = core.guard(run_search, cx, _q(b))
    left = max(0, INVITE_LIMIT - invites_today(cx["org_id"]))
    return {"items": _public(items), **meta, "invites": {"limit": INVITE_LIMIT, "left": left}}


@router.get("/talent/options")
def options(cx=Depends(core.member)):
    """Filter choices: locations, languages, fields, the org's open jobs (to start a search from), invite budget."""
    from .. import jobs
    js = [j for j in jobs.list_jobs(org_id=cx["org_id"]) if j["status"] == "open"]
    return {"locations": LOCATIONS, "languages": recruiter.LANGS,
            "fields": [{"id": f["id"], "name": f["name"]} for f in data.fields()],
            "jobs": [{"id": j["id"], "title": j["title"], "kind": j.get("kind"),
                      "skills": [{"skill_id": s["skill_id"], "name": s["name"], "min_level": s["min_level"], "must": s["must"]} for s in j["skills"]]}
                     for j in js],
            "invites": {"limit": INVITE_LIMIT, "left": max(0, INVITE_LIMIT - invites_today(cx["org_id"]))},
            "templates": [{"q": q.get("need"), "id": q.get("query_id")} for q in (data.recruiter_queries() or [])][:6]}


def _can_see(cx, lid, rel=None):
    """Discoverable, or a relationship with the org (application, pool, invite, drive), or the cell's own student."""
    e = index().get(lid)
    if not e:
        raise core.NotFound("unknown candidate")
    if discoverable(e):
        return e
    if cx["org_kind"] == "institution" and core.institution_of(lid) == cx["org_id"] and core.consented(lid, "share_institution"):
        return e
    rel = rel if rel is not None else _relations(cx["org_id"]).get(lid)
    if rel and (rel.get("apps") or rel.get("pools")):
        return e
    with db.conn() as c:
        if c.execute("SELECT 1 FROM drive_students s JOIN drives d ON d.id=s.drive_id WHERE d.org_id=? AND s.learner_id=?",
                     (cx["org_id"], lid)).fetchone():
            return e
    raise core.Forbidden("This learner has not agreed to be discovered")


def credential_check(lid):
    """Verify the learner's latest signed credential on the server. Returns the verdict and checks only, never the
    credential (its subject carries the holder's name)."""
    from .. import credential
    cid = credential.latest_id(lid)
    if not cid:
        return {"present": False, "valid": False, "checks": []}
    cred = credential.get(cid)
    v = credential.verify(cred)
    skills = (cred.get("credentialSubject") or {}).get("skills") or []
    return {"present": True, "valid": v["valid"], "issued_at": cred.get("validFrom"), "valid_until": cred.get("validUntil"),
            "skills": len(skills), "chain": len(credential.history(lid)),
            "checks": [{"name": x["name"], "ok": x["ok"], "detail": x["detail"]} for x in v["checks"]]}


@router.get("/talent/profile/{ref}")
def talent_profile(ref: str, cx=Depends(core.member)):
    """Blind profile of a learner (alias, or the cell's own student id): proven skills with evidence, growth, the
    credential verdict, blind projects, identity and integrity counts. No resume and no interview transcript: those
    are shared only through an application."""
    from .. import claims, jobs, profile
    lid = core.guard(core.resolve_learner, cx, ref)
    rel = _relations(cx["org_id"]).get(lid) or {}
    e = _can_see(cx, lid, rel)
    al = core.alias(cx["org_id"], lid)
    own = cx["org_kind"] == "institution" and core.institution_of(lid) == cx["org_id"]
    words = jobs._identity_words(lid, claims.list_projects(lid))
    prof = profile.build(lid)
    sk = []
    for s in prof["skills"]:
        meta = e["skills"].get(s["skill_id"]) or {}
        sk.append({"skill_id": s["skill_id"], "name": s["skill"], "level": s["level"], "confidence": s["confidence"],
                   "last_at": meta.get("last_at"), "attempts": meta.get("n"),
                   "evidence": [{"source": w["source"], "level": w["level"], "at": w["at"], "detail": jobs.redact(w["detail"], words),
                                 "quotes": [jobs.redact(x, words) for x in w["quotes"]][:3]} for w in s["why"]]})
    sk.sort(key=lambda x: (-x["level"], x["name"]))
    from .. import identity
    idn = identity.summary(lid)
    g, series = growth(e)
    gr = recruiter.growth(lid)
    out = {"alias": al, "name": None, "own_student": own, "card": card(e, al, [], rel),
           "skills": sk, "growth_8w": g, "growth": gr, "credential": credential_check(lid),
           "identity": {"checked": idn["identity_checked"], "checks": idn["checks"], "flags": idn["flags"], "no_face": idn["no_face"],
                        "last_check_at": idn["last_check_at"], "note": idn["note"]},
           "integrity": prof.get("integrity") or {}, "projects": claims.blind_projects(lid),
           "applications": rel.get("apps", []), "invites": rel.get("invites", []), "pools": rel.get("pools", []),
           "how": HOW}
    if own and core.consented(lid, "share_institution"):
        out["name"] = core.names([lid]).get(lid)   # the cell sees its own consenting students by name
    return out


# ---------------------------------------------------------------- invites
class InviteIn(BaseModel):
    aliases: list[str] = Field(min_length=1, max_length=50)
    job_id: str
    note: str = Field(default="", max_length=400)


def invite(cx, aliases_, job_id, note="", at=None, source="invite", limit=True):
    """Invite learners to apply. The learner must accept before they become an applicant (C's /my/invites/{id}/answer);
    identity stays hidden either way. 20 invites per org per day; another org's job is 403; closed jobs 400."""
    if not core.can_move(cx):
        raise core.Forbidden("Your team role cannot invite candidates")
    job = core.can_job(cx, job_id)
    if job["status"] != "open":
        raise core.Bad("This job is not open")
    refs = list(dict.fromkeys(a.strip().upper() for a in aliases_ if a.strip()))
    if limit:
        used = invites_today(cx["org_id"])
        if used + len(refs) > INVITE_LIMIT:
            raise core.TooMany(f"{INVITE_LIMIT} invites per day. {max(0, INVITE_LIMIT - used)} left today.", left=max(0, INVITE_LIMIT - used),
                               limit=INVITE_LIMIT)
    rel = _relations(cx["org_id"])
    out = []
    for a in refs:
        try:
            lid = core.learner_of(cx["org_id"], a)
        except core.NotFound:
            out.append({"alias": a, "ok": False, "detail": "unknown candidate"})
            continue
        e = index().get(lid)
        r = rel.get(lid) or {}
        if not discoverable(e) and not r.get("pools") and source == "invite":
            out.append({"alias": a, "ok": False, "detail": "has not agreed to be discovered"})
            continue
        with db.conn() as c:
            if c.execute("SELECT 1 FROM applications WHERE job_id=? AND learner_id=?", (job_id, lid)).fetchone():
                out.append({"alias": a, "ok": False, "detail": "already applied to this job"})
                continue
            if c.execute("SELECT 1 FROM invites WHERE job_id=? AND learner_id=? AND status IN ('sent','accepted')", (job_id, lid)).fetchone():
                out.append({"alias": a, "ok": False, "detail": "already invited to this job"})
                continue
            iid = core.new_id("inv")
            ts = at or core.now()
            c.execute("INSERT INTO invites(id,org_id,job_id,learner_id,by_user,note,status,at,answered_at) VALUES(?,?,?,?,?,?,?,?,?)",
                      (iid, cx["org_id"], job_id, lid, cx["user_id"], (note or "")[:400], "sent", ts, None))
        v = {"org": cx["org_name"], "job_title": job["title"], "note": note or ""}
        core.notify_learner(lid, org_id=cx["org_id"], job_id=job_id, kind="invite", template_key="invite_to_apply",
                            title=f"{cx['org_name']} invites you to apply",
                            body=f"{cx['org_name']} saw your proven skills and invites you to apply for {job['title']}. "
                                 "Your name stays hidden until you are shortlisted." + (f" Note: {note}" if note else ""),
                            action={"type": "answer_invite", "ref": iid}, vars=v, at=ts)
        core.audit(cx, "invite.send", job_id=job_id, subject=a, detail={"invite_id": iid, "source": source}, at=ts)
        out.append({"alias": a, "ok": True, "invite_id": iid})
    return {"results": out, "sent": sum(1 for x in out if x["ok"]),
            "left": max(0, INVITE_LIMIT - invites_today(cx["org_id"])) if limit else None}


@router.post("/talent/invite")
def talent_invite(b: InviteIn, cx=Depends(core.member)):
    return core.guard(invite, cx, b.aliases, b.job_id, b.note)


@router.get("/talent/invites")
def talent_invites(cx=Depends(core.member)):
    with db.conn() as c:
        rows = [dict(r) for r in c.execute("SELECT i.*, j.title FROM invites i LEFT JOIN jobs j ON j.id=i.job_id WHERE i.org_id=? ORDER BY i.at DESC",
                                           (cx["org_id"],))]
    al = core.aliases(cx["org_id"], [r["learner_id"] for r in rows])
    return {"items": [{"id": r["id"], "alias": al[r["learner_id"]], "job_id": r["job_id"], "job_title": r["title"], "status": r["status"],
                       "note": r["note"], "at": r["at"], "answered_at": r["answered_at"]} for r in rows],
            "limit": INVITE_LIMIT, "left": max(0, INVITE_LIMIT - invites_today(cx["org_id"]))}


# ---------------------------------------------------------------- pools
class PoolIn(BaseModel):
    name: str = Field(min_length=2, max_length=80)
    description: str = Field(default="", max_length=300)


class PoolPatch(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=80)
    description: str | None = Field(default=None, max_length=300)


class MembersIn(BaseModel):
    aliases: list[str] = []
    app_ids: list[str] = []
    tags: list[str] = []
    note: str = Field(default="", max_length=300)


def _pool(cx, pid):
    with db.conn() as c:
        r = c.execute("SELECT * FROM pools WHERE id=?", (pid,)).fetchone()
    if not r:
        raise core.NotFound("pool not found")
    if r["org_id"] != cx["org_id"]:
        raise core.Forbidden("This pool belongs to another organisation")
    return dict(r)


def _purge(pool_ids):
    """5.14: members who withdrew discover consent leave pools at once (unless they came in through an application)."""
    if not pool_ids:
        return 0
    idx = index()
    gone = []
    with db.conn() as c:
        q = "SELECT id, learner_id, source_app_id FROM pool_members WHERE pool_id IN (" + ",".join("?" * len(pool_ids)) + ")"
        for r in c.execute(q, tuple(pool_ids)):
            if not r["source_app_id"] and not discoverable(idx.get(r["learner_id"])):
                gone.append(r["id"])
        for i in gone:
            c.execute("DELETE FROM pool_members WHERE id=?", (i,))
    return len(gone)


def pools_of(cx):
    with db.conn() as c:
        ps = [dict(r) for r in c.execute("SELECT * FROM pools WHERE org_id=? ORDER BY created_at DESC", (cx["org_id"],))]
    _purge([p["id"] for p in ps])
    with db.conn() as c:
        stats = {r["pool_id"]: (r["n"], r["last"]) for r in c.execute(
            "SELECT pool_id, COUNT(*) AS n, MAX(at) AS last FROM pool_members GROUP BY pool_id")}
    return [{"id": p["id"], "name": p["name"], "description": p["description"], "members": stats.get(p["id"], (0, None))[0],
             "last_added": stats.get(p["id"], (0, None))[1], "created_at": p["created_at"]} for p in ps]


@router.get("/pools")
def list_pools(cx=Depends(core.member)):
    return {"items": pools_of(cx)}


def create_pool(cx, name, description="", at=None):
    pid = core.new_id("pool")
    with db.conn() as c:
        c.execute("INSERT INTO pools(id,org_id,name,description,by_user,created_at) VALUES(?,?,?,?,?,?)",
                  (pid, cx["org_id"], name.strip(), (description or "").strip(), cx["user_id"], at or core.now()))
    return pid


@router.post("/pools")
def new_pool(b: PoolIn, cx=Depends(core.member)):
    pid = create_pool(cx, b.name, b.description)
    return get_pool(pid, cx)


@router.get("/pools/suggestions")
def pool_suggestions(cx=Depends(core.member)):
    """Pool members who now meet an open job's must-haves (all its skills when it has none) and have not applied."""
    from .. import jobs
    _purge([p["id"] for p in pools_of(cx)])
    idx = index()
    with db.conn() as c:
        mem = {}
        for r in c.execute("SELECT p.learner_id, o.name FROM pool_members p JOIN pools o ON o.id=p.pool_id WHERE o.org_id=?", (cx["org_id"],)):
            mem.setdefault(r["learner_id"], []).append(r["name"])
    rel = _relations(cx["org_id"])
    al = core.aliases(cx["org_id"], list(mem))
    out = []
    for j in jobs.list_jobs(org_id=cx["org_id"]):
        if j["status"] != "open":
            continue
        need = [s for s in j["skills"] if s["must"]] or j["skills"]
        reqs = [{"skill_id": s["skill_id"], "min_level": s["min_level"]} for s in j["skills"]]
        hits = []
        for lid in mem:
            e = idx.get(lid)
            if not e or any(a["job_title"] == j["title"] for a in (rel.get(lid) or {}).get("apps", [])):
                continue
            if all((e["skills"].get(s["skill_id"]) or {}).get("level", 0) >= s["min_level"] for s in need):
                cd = card(e, al[lid], reqs, rel.get(lid))
                hits.append(cd)
        hits.sort(key=lambda x: -(x["match"] or 0))
        if hits:
            out.append({"job": {"id": j["id"], "title": j["title"]}, "rule": "must" if any(s["must"] for s in j["skills"]) else "all",
                        "members": hits[:6], "count": len(hits)})
    return {"items": out}


@router.get("/pools/{pid}")
def get_pool(pid: str, cx=Depends(core.member)):
    p = _pool(cx, pid)
    _purge([pid])
    idx = index()
    with db.conn() as c:
        ms = [dict(r) for r in c.execute("SELECT * FROM pool_members WHERE pool_id=? ORDER BY at DESC", (pid,))]
        who = {r["user_id"]: r["display_name"] for r in c.execute("SELECT user_id, display_name FROM org_members WHERE org_id=?", (cx["org_id"],))}
    al = core.aliases(cx["org_id"], [m["learner_id"] for m in ms])
    rel = _relations(cx["org_id"])
    members = []
    for m in ms:
        e = idx.get(m["learner_id"])
        if not e:
            continue
        cd = card(e, al[m["learner_id"]], [], rel.get(m["learner_id"]))
        cd.update({"member_id": m["id"], "tags": db.loads(m["tags_json"]) or [], "note": m["note"] or "", "added_at": m["at"],
                   "added_by": who.get(m["by_user"]), "from_application": bool(m["source_app_id"])})
        members.append(cd)
    tags = sorted({t for m in members for t in m["tags"]})
    return {"id": p["id"], "name": p["name"], "description": p["description"], "created_at": p["created_at"],
            "members": members, "tags": tags, "count": len(members)}


@router.patch("/pools/{pid}")
def patch_pool(pid: str, b: PoolPatch, cx=Depends(core.member)):
    _pool(cx, pid)
    with db.conn() as c:
        if b.name is not None:
            c.execute("UPDATE pools SET name=? WHERE id=?", (b.name.strip(), pid))
        if b.description is not None:
            c.execute("UPDATE pools SET description=? WHERE id=?", (b.description.strip(), pid))
    return get_pool(pid, cx)


@router.delete("/pools/{pid}")
def delete_pool(pid: str, cx=Depends(core.member)):
    _pool(cx, pid)
    with db.conn() as c:
        c.execute("DELETE FROM pool_members WHERE pool_id=?", (pid,))
        c.execute("DELETE FROM pools WHERE id=?", (pid,))
    core.audit(cx, "pool.remove", subject=pid, detail={"pool": pid, "deleted": True})
    return {"ok": True}


def add_members(cx, pid, aliases_=(), app_ids=(), tags=(), note="", at=None):
    """Add by alias (discover consent needed) or by application id (the org's own applicant). Per-item results."""
    p = _pool(cx, pid)
    tags = [t.strip()[:30] for t in tags if t and t.strip()][:6]
    todo = []
    out = []
    for a in aliases_:
        a = a.strip().upper()
        try:
            lid = core.learner_of(cx["org_id"], a)
        except core.NotFound:
            out.append({"ref": a, "ok": False, "detail": "unknown candidate"})
            continue
        if not discoverable(index().get(lid)) and not core.has_application(cx["org_id"], lid):
            out.append({"ref": a, "ok": False, "detail": "has not agreed to be discovered"})
            continue
        todo.append((a, lid, None))
    for aid in app_ids:
        try:
            row = core.can_app(cx, aid)
        except core.HireError as e:
            out.append({"ref": aid, "ok": False, "detail": e.detail})
            continue
        todo.append((aid, row["learner_id"], aid))
    with db.conn() as c:
        have = {r["learner_id"] for r in c.execute("SELECT learner_id FROM pool_members WHERE pool_id=?", (pid,))}
    for ref, lid, src in todo:
        a = core.alias(cx["org_id"], lid)
        if lid in have:
            out.append({"ref": ref, "alias": a, "ok": False, "detail": "already in this pool"})
            continue
        ts = at or core.now()
        with db.conn() as c:
            c.execute("INSERT INTO pool_members(pool_id,learner_id,source_app_id,tags_json,note,by_user,at) VALUES(?,?,?,?,?,?,?)",
                      (pid, lid, src, db.dumps(tags), (note or "")[:300], cx["user_id"], ts))
        have.add(lid)
        core.audit(cx, "pool.add", app_id=src, subject=a, detail={"pool": p["name"], "pool_id": pid, "tags": tags}, at=ts)
        out.append({"ref": ref, "alias": a, "ok": True})
    return {"results": out, "added": sum(1 for x in out if x["ok"])}


@router.post("/pools/{pid}/members")
def pool_add(pid: str, b: MembersIn, cx=Depends(core.member)):
    if not b.aliases and not b.app_ids:
        raise core.Bad("Pick at least one candidate")
    return add_members(cx, pid, b.aliases, b.app_ids, b.tags, b.note)


class MemberPatch(BaseModel):
    tags: list[str] | None = None
    note: str | None = Field(default=None, max_length=300)


@router.patch("/pools/{pid}/members/{alias_}")
def pool_member_patch(pid: str, alias_: str, b: MemberPatch, cx=Depends(core.member)):
    _pool(cx, pid)
    lid = core.guard(core.learner_of, cx["org_id"], alias_)
    with db.conn() as c:
        if b.tags is not None:
            c.execute("UPDATE pool_members SET tags_json=? WHERE pool_id=? AND learner_id=?",
                      (db.dumps([t.strip()[:30] for t in b.tags if t.strip()][:6]), pid, lid))
        if b.note is not None:
            c.execute("UPDATE pool_members SET note=? WHERE pool_id=? AND learner_id=?", (b.note[:300], pid, lid))
    return {"ok": True}


@router.delete("/pools/{pid}/members/{alias_}")
def pool_remove(pid: str, alias_: str, cx=Depends(core.member)):
    p = _pool(cx, pid)
    lid = core.guard(core.learner_of, cx["org_id"], alias_)
    with db.conn() as c:
        n = c.execute("DELETE FROM pool_members WHERE pool_id=? AND learner_id=?", (pid, lid)).rowcount
    if n:
        core.audit(cx, "pool.remove", subject=alias_.upper(), detail={"pool": p["name"], "pool_id": pid})
    return {"ok": bool(n)}


# ---------------------------------------------------------------- saved searches and alerts
FREQ = {"off": None, "daily": 1, "weekly": 7}


class SavedIn(BaseModel):
    name: str = Field(min_length=2, max_length=80)
    query: dict
    frequency: str = "daily"


class SavedPatch(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=80)
    query: dict | None = None
    frequency: str | None = None


QKEYS = set(SearchIn.model_fields)


def _clean_query(q):
    q = {k: v for k, v in (q or {}).items() if k in QKEYS and v not in (None, "", [], False)}
    q.pop("limit", None)
    return q


def _search_row(cx, sid):
    with db.conn() as c:
        r = c.execute("SELECT * FROM searches WHERE id=?", (sid,)).fetchone()
    if not r:
        raise core.NotFound("saved search not found")
    if r["org_id"] != cx["org_id"]:
        raise core.Forbidden("This search belongs to another organisation")
    return dict(r)


def run_saved(cx, sid, at=None, notify=True):
    """Run a saved search: learners not seen before become hits (stored once, shown once as new)."""
    s = _search_row(cx, sid)
    q = db.loads(s["query_json"]) or {}
    items, meta = run_search(cx, q, limit=100)
    seen = set(db.loads(s["seen_json"]) or [])
    new = [it for it in items if it["_lid"] not in seen]
    ts = at or core.now()
    with db.conn() as c:
        for it in new:
            why = (f"{it['match']}% match" if it["match"] is not None else f"total level {it['total_level']}") + \
                  (f", +{it['growth']} in 8 weeks" if it["growth"] > 0 else "")
            c.execute("INSERT INTO search_hits(search_id,learner_id,why,seen,at) VALUES(?,?,?,?,?)", (sid, it["_lid"], why, 0, ts))
        c.execute("UPDATE searches SET seen_json=?, last_run_at=? WHERE id=?",
                  (db.dumps(sorted(seen | {it["_lid"] for it in items})), ts, sid))
    if new and notify and s["frequency"] != "off":
        core.notify_user(s["user_id"], "alert", f"{len(new)} new match{'es' if len(new) != 1 else ''} for \"{s['name']}\"",
                         f"/r/talent?tab=searches&open={sid}", at=ts)
    return {"id": sid, "new_hits": _public(new), "items": _public(items[:30]), **meta}


def _due(s):
    d = FREQ.get(s["frequency"])
    if not d:
        return False
    return not s["last_run_at"] or s["last_run_at"] < _before(d)


def searches_of(cx, refresh=True):
    with db.conn() as c:
        ss = [dict(r) for r in c.execute("SELECT * FROM searches WHERE org_id=? ORDER BY created_at DESC", (cx["org_id"],))]
    if refresh:   # mock scheduler: due alerts run when the list is opened
        for s in ss:
            if _due(s):
                run_saved(cx, s["id"])
        with db.conn() as c:
            ss = [dict(r) for r in c.execute("SELECT * FROM searches WHERE org_id=? ORDER BY created_at DESC", (cx["org_id"],))]
    with db.conn() as c:
        cnt = {r["search_id"]: (r["n"], r["new"]) for r in c.execute(
            "SELECT search_id, COUNT(*) AS n, SUM(CASE WHEN seen=0 THEN 1 ELSE 0 END) AS new FROM search_hits GROUP BY search_id")}
        who = {r["user_id"]: r["display_name"] for r in c.execute("SELECT user_id, display_name FROM org_members WHERE org_id=?", (cx["org_id"],))}
    sk = data.skills()
    out = []
    for s in ss:
        q = db.loads(s["query_json"]) or {}
        out.append({"id": s["id"], "name": s["name"], "query": q, "frequency": s["frequency"], "last_run_at": s["last_run_at"],
                    "created_at": s["created_at"], "by": who.get(s["user_id"]), "mine": s["user_id"] == cx["user_id"],
                    "hits": (cnt.get(s["id"]) or (0, 0))[0], "new_hits": int((cnt.get(s["id"]) or (0, 0))[1] or 0),
                    "summary": [f"{sk.get(x['skill_id'], {}).get('name', x['skill_id'])} {x.get('min_level', 1)}+" for x in q.get("skills", [])]
                    + ([q["need_text"]] if q.get("need_text") else [])})
    return out


@router.get("/searches")
def list_searches(cx=Depends(core.member)):
    return {"items": searches_of(cx)}


def save_search(cx, name, query, frequency="daily", at=None, prime=True):
    if frequency not in FREQ:
        raise core.Bad("frequency must be off, daily or weekly")
    q = _clean_query(query)
    if not (q.get("skills") or q.get("need_text") or q.get("job_id")):
        raise core.Bad("Add at least one skill, a job or a description to save")
    sid = core.new_id("srch")
    ts = at or core.now()
    with db.conn() as c:
        c.execute("INSERT INTO searches(id,org_id,user_id,name,query_json,frequency,last_run_at,seen_json,created_at) VALUES(?,?,?,?,?,?,?,?,?)",
                  (sid, cx["org_id"], cx["user_id"], name.strip(), db.dumps(q), frequency, None, "[]", ts))
    if prime:   # today's matches are what you saw when you saved: only later ones are alerts
        items, _ = run_search(cx, q, limit=100)
        with db.conn() as c:
            c.execute("UPDATE searches SET seen_json=?, last_run_at=? WHERE id=?", (db.dumps(sorted(it["_lid"] for it in items)), ts, sid))
    core.audit(cx, "search.save", subject=sid, detail={"name": name.strip(), "frequency": frequency}, at=ts)
    return sid


@router.post("/searches")
def new_search(b: SavedIn, cx=Depends(core.member)):
    sid = core.guard(save_search, cx, b.name, b.query, b.frequency)
    return next(s for s in searches_of(cx, refresh=False) if s["id"] == sid)


@router.patch("/searches/{sid}")
def patch_search(sid: str, b: SavedPatch, cx=Depends(core.member)):
    _search_row(cx, sid)
    with db.conn() as c:
        if b.name is not None:
            c.execute("UPDATE searches SET name=? WHERE id=?", (b.name.strip(), sid))
        if b.frequency is not None:
            if b.frequency not in FREQ:
                raise core.Bad("frequency must be off, daily or weekly")
            c.execute("UPDATE searches SET frequency=? WHERE id=?", (b.frequency, sid))
        if b.query is not None:
            c.execute("UPDATE searches SET query_json=? WHERE id=?", (db.dumps(_clean_query(b.query)), sid))
    return next(s for s in searches_of(cx, refresh=False) if s["id"] == sid)


@router.delete("/searches/{sid}")
def delete_search(sid: str, cx=Depends(core.member)):
    _search_row(cx, sid)
    with db.conn() as c:
        c.execute("DELETE FROM search_hits WHERE search_id=?", (sid,))
        c.execute("DELETE FROM searches WHERE id=?", (sid,))
    return {"ok": True}


@router.post("/searches/{sid}/run")
def search_run(sid: str, cx=Depends(core.member)):
    return run_saved(cx, sid)


@router.get("/searches/{sid}/hits")
def search_hits(sid: str, cx=Depends(core.member)):
    """Alert hits, newest first, as blind cards. Reading does not mark them seen: POST .../seen does (idempotent)."""
    s = _search_row(cx, sid)
    with db.conn() as c:
        hs = [dict(r) for r in c.execute("SELECT * FROM search_hits WHERE search_id=? ORDER BY at DESC, id DESC", (sid,))]
    q = db.loads(s["query_json"]) or {}
    reqs, _, _ = _parse(q, cx)
    idx = index()
    al = core.aliases(cx["org_id"], [h["learner_id"] for h in hs])
    rel = _relations(cx["org_id"])
    out = []
    for h in hs:
        e = idx.get(h["learner_id"])
        if not discoverable(e):
            continue
        cd = card(e, al[h["learner_id"]], reqs, rel.get(h["learner_id"]))
        cd.update({"why": h["why"], "found_at": h["at"], "new": not h["seen"]})
        out.append(cd)
    return {"id": sid, "name": s["name"], "items": out}


@router.post("/searches/{sid}/seen")
def search_hits_seen(sid: str, cx=Depends(core.member)):
    """Mark the alert hits of a saved search as seen (the recruiter opened them)."""
    _search_row(cx, sid)
    with db.conn() as c:
        n = c.execute("UPDATE search_hits SET seen=1 WHERE search_id=? AND seen=0", (sid,)).rowcount
    return {"ok": True, "marked": n}


# ---------------------------------------------------------------- demo seed (mock data only)
def seed_demo(ctx):
    """3 pools, 3 saved searches with new hits, 6 invites (2 accepted, which became applications with source invite)."""
    from .. import jobs
    cx = ctx["cx"].get("rao")
    if not cx:
        return
    ago = ctx["ago"]
    _CACHE.update(key=None, v=None)
    idx = index(force=True)
    J = ctx["jobs"]
    by = ctx.get("by_stage") or {}

    def lids_of(app_ids):
        with db.conn() as c:
            return [c.execute("SELECT learner_id FROM applications WHERE id=?", (a,)).fetchone()["learner_id"] for a in app_ids]

    # pool 1: silver medalists (not selected on J01 for stronger applicants) + strong Python learners from search
    p1 = create_pool(cx, "Silver medalists Python", "Strong Python proof, not picked last time only because seats ran out.", at=ago(18))
    nn = (by.get("J01") or {}).get("not_now", [])[:3]
    if nn:
        add_members(cx, p1, app_ids=nn, tags=["python", "silver"], note="Close second on the junior developer job.", at=ago(12))
    items, _ = run_search(cx, {"skills": [{"skill_id": "S01", "min_level": 2}], "sort": "match"}, limit=12)
    fresh = [it["alias"] for it in items if it["status"] == "new"][:4]
    add_members(cx, p1, aliases_=fresh[:2], tags=["python"], note="Found in Discover.", at=ago(9))
    add_members(cx, p1, aliases_=fresh[2:4], tags=["python", "sql"], at=ago(3))

    # pool 2: Kannada support
    p2 = create_pool(cx, "Kannada support", "Calm with users, speaks Kannada. For the support desk.", at=ago(15))
    items, _ = run_search(cx, {"skills": [{"skill_id": "S24", "min_level": 2}], "languages": ["Kannada"]}, limit=10)
    if not items:
        items, _ = run_search(cx, {"skills": [{"skill_id": "S24", "min_level": 2}]}, limit=10)
    k = [it["alias"] for it in items if it["status"] == "new"][:5]
    add_members(cx, p2, aliases_=k[:3], tags=["support", "kannada"], note="Good customer answers in the interview.", at=ago(10))
    add_members(cx, p2, aliases_=k[3:5], tags=["support"], at=ago(2))

    # pool 3: interns 2027 (campus students who are discoverable)
    p3 = create_pool(cx, "Interns 2027", "Students to keep in touch with for next year's internships.", at=ago(7))
    with db.conn() as c:
        b27 = [r["learner_id"] for r in c.execute("SELECT learner_id FROM learner_institution WHERE batch='2027' ORDER BY learner_id")]
    b27 = [l for l in b27 if discoverable(idx.get(l)) and idx[l]["skills"]][:5]
    al = core.aliases(cx["org_id"], b27)
    add_members(cx, p3, aliases_=[al[l] for l in b27], tags=["intern", "2027"], note="Met at the campus talk.", at=ago(6))

    # saved searches: saved some days ago, then new learners proved skills since (hits waiting)
    plan = [("Python developers, level 2 and up", {"skills": [{"skill_id": "S01", "min_level": 2}, {"skill_id": "S05", "min_level": 2}]}, "daily", 9, 3),
            ("Kannada support associates", {"need_text": "Support associate, calm with users, Kannada"}, "weekly", 12, 2),
            ("SQL learners who are improving", {"skills": [{"skill_id": "S05", "min_level": 2}], "min_growth": 1, "sort": "growth"}, "daily", 5, 4)]
    for name, q, freq, days, n_new in plan:
        sid = save_search(cx, name, q, freq, at=ago(days), prime=False)
        items, _ = run_search(cx, _clean_query(q), limit=100)
        old, new = items[n_new:], items[:n_new]
        with db.conn() as c:
            c.execute("UPDATE searches SET seen_json=?, last_run_at=? WHERE id=?", (db.dumps(sorted(it["_lid"] for it in old)), ago(days), sid))
        run_saved(cx, sid, at=ago(0, hours=3), notify=True)

    # invites: 4 waiting, 2 accepted (accepted ones applied with source invite)
    items, _ = run_search(cx, {"job_id": J.get("J01")}, limit=40) if J.get("J01") else ([], {})
    cands = [it for it in items if it["status"] in ("new", "in_pool")]
    if J.get("J01") and cands:
        invite(cx, [it["alias"] for it in cands[:4]], J["J01"], "Your Python proof stood out. We would like you to apply.", at=ago(4), limit=False)
    items2, _ = run_search(cx, {"job_id": J.get("J02")}, limit=40) if J.get("J02") else ([], {})
    acc = [it for it in items2 if it["status"] == "new" and it["_lid"] not in {c["_lid"] for c in cands[:4]}][:2]
    if J.get("J02") and acc:
        invite(cx, [it["alias"] for it in acc], J["J02"], "Internship with real web work. Apply if you are interested.", at=ago(8), limit=False)
        from .. import claims
        from .seed_hire import resume as mock_resume
        for n, it in enumerate(acc):
            lid = it["_lid"]
            try:
                if not claims.latest_resume(lid):
                    nm = core.names([lid]).get(lid) or "Candidate"
                    claims.save_resume(lid, mock_resume(nm, n, lid, 4), use_ai=False)
                jobs.apply(J["J02"], lid, note="Accepted the invite", source="invite", at=ago(6))
                with db.conn() as c:
                    c.execute("UPDATE invites SET status='accepted', answered_at=? WHERE learner_id=? AND job_id=?", (ago(6), lid, J["J02"]))
            except Exception:
                continue
