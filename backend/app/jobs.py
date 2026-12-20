"""Hiring without keyword screening.

A normal ATS ranks resumes by keyword overlap, which rewards copy-pasting the job post. Here every application runs
a verification pipeline and the shortlist is ranked by proof:

  1. Read the resume      claims, GitHub repos, links (the keyword score is still computed, only to show the contrast)
  2. Skills proven        each required skill: proven level from challenges and interview vs the level the job needs
  3. Projects verified    GitHub contribution analysis, project links, then the candidate's defense answers
  4. Certificates         issuer, name on it, issuer verify page, signs of editing, reuse by another account
  5. Interview integrity  latest AI interview: score and proctoring risk (shown, never auto-rejects)

Weights: skills 50, projects 25, certificates 10, interview 15. Missing proof lowers the score but always comes with
the exact step that would raise it, sent to the candidate. Nothing is auto-rejected."""
import re
import uuid

from . import claims, data, db, profile

W = {"skills": 50, "projects": 25, "certificates": 10, "interview": 15}
# one stage vocabulary (hire/core.py): applied, review, interview, shortlisted, panel, offer, hired, not_now, withdrawn
STAGES = ["applied", "review", "interview", "shortlisted", "panel", "offer", "hired", "not_now", "withdrawn"]


def _sk(sid):
    return data.skills().get(sid, {"name": sid})


def keywords_for(role_id, extra=()):
    role = data.roles().get(role_id) or {}
    kws = {_sk(r["skill_id"])["name"].lower() for r in role.get("required_skills", [])}
    for r in role.get("required_skills", []):
        sk = _sk(r["skill_id"])
        for a in (sk.get("aliases") or sk.get("also_called") or [])[:3]:
            kws.add(str(a).lower())
        for w in re.findall(r"[a-z]{5,}", sk["name"].lower()):   # an ATS also matches single words
            if w not in {"ideas", "clearly", "basics", "skills", "tools", "handling", "written"}:
                kws.add(w)
    return sorted({k for k in kws | {e.lower() for e in extra} if k})


def create_job(rec, title, role_id, location="", description="", skills=None, keywords=(), kind="job", pay="", deadline="",
               status="open", at=None):
    """Creates the job and its job_specs row (org, defaults). skills rows may carry weight (1..5) and must (bool)."""
    from .hire import core
    role = data.roles().get(role_id)
    if not role:
        raise ValueError("unknown role")
    req = skills or role["required_skills"]
    jid = "job_" + uuid.uuid4().hex[:10]
    cx = core.context(rec)
    ts = at or db.now()
    with db.conn() as c:
        c.execute("INSERT INTO jobs(id,recruiter_id,org,title,role_id,location,description,skills_json,keywords_json,status,created_at) "
                  "VALUES(?,?,?,?,?,?,?,?,?,?,?)",
                  (jid, rec["id"], cx["org_name"], title or role["title"], role_id, location, description or role.get("jd_text", ""),
                   db.dumps(req), db.dumps(keywords_for(role_id, keywords)), status, ts))
        c.execute("INSERT INTO job_specs(job_id,org_id,kind,work_mode,openings,pay,deadline,weights_json,knockouts_json,proxies_json,proof_json,"
                  "team_json,sla_json,status,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                  (jid, cx["org_id"], kind if kind in ("job", "internship") else "job", "", 1, pay or "", deadline or "", db.dumps(W), "[]",
                   "[]", db.dumps(core.DEFAULT_PROOF), db.dumps([{"user_id": rec["id"], "role": "admin"}]), "{}", status, ts))
    return get_job(jid)


def get_job(jid):
    with db.conn() as c:
        r = c.execute("SELECT * FROM jobs WHERE id=?", (jid,)).fetchone()
        n = c.execute("SELECT COUNT(*) AS n FROM applications WHERE job_id=?", (jid,)).fetchone()["n"] if r else 0
    if not r:
        raise KeyError("job not found")
    req = db.loads(r["skills_json"])
    from .hire import core
    spec = core.job_spec(jid)
    return {"id": r["id"], "org": r["org"], "org_id": spec["org_id"], "title": r["title"], "role_id": r["role_id"], "location": r["location"],
            "description": r["description"], "status": r["status"], "created_at": r["created_at"], "applicants": n,
            "keywords": db.loads(r["keywords_json"]), "recruiter_id": r["recruiter_id"],
            "kind": spec["kind"], "pay": spec["pay"], "deadline": spec["deadline"], "work_mode": spec["work_mode"],
            "openings": spec["openings"], "weights": spec["weights"], "proof": spec["proof"], "knockouts": spec["knockouts"],
            "skills": [{"skill_id": s["skill_id"], "name": _sk(s["skill_id"])["name"], "min_level": s["min_level"],
                        "weight": s.get("weight") or 3, "must": bool(s.get("must"))} for s in req]}


def list_jobs(recruiter_id=None, org_id=None):
    """Open jobs for everyone, or every job of an org (org_id) or of one poster (recruiter_id), with stage counts."""
    with db.conn() as c:
        if org_id:
            ids = [r["id"] for r in c.execute("SELECT j.id FROM jobs j JOIN job_specs s ON s.job_id=j.id WHERE s.org_id=? "
                                              "ORDER BY j.created_at DESC", (org_id,))]
        elif recruiter_id:
            ids = [r["id"] for r in c.execute("SELECT id FROM jobs WHERE recruiter_id=? ORDER BY created_at DESC", (recruiter_id,))]
        else:
            ids = [r["id"] for r in c.execute("SELECT id FROM jobs WHERE status='open' ORDER BY created_at DESC")]
        apps = {}
        if (recruiter_id or org_id) and ids:
            q = "SELECT job_id, stage, created_at FROM applications WHERE job_id IN (" + ",".join("?" * len(ids)) + ")"
            for a in c.execute(q, tuple(ids)):
                apps.setdefault(a["job_id"], []).append(dict(a))
    out = [get_job(i) for i in ids]
    if recruiter_id or org_id:
        for j in out:
            mine = apps.get(j["id"], [])
            j["stages"] = {st: sum(1 for a in mine if a["stage"] == st) for st in STAGES}
            j["applied_at"] = sorted((a["created_at"] for a in mine), reverse=True)
    return out


# ---------- the pipeline ----------

def _keyword(job, text):
    t = (text or "").lower()
    hit = [k for k in job["keywords"] if re.search(r"(?<![a-z])" + re.escape(k) + r"(?![a-z])", t)]
    return {"score": round(100 * len(hit) / max(1, len(job["keywords"]))), "matched": hit,
            "missing": [k for k in job["keywords"] if k not in hit]}


def _skills(job, lid, claimed):
    """Each required skill: proven level vs the job's level. Weighted by the job's per-skill weight (1..5, default 3)."""
    lv = profile.levels(lid)
    rows, pts, wsum = [], 0, 0
    for s in job["skills"]:
        have = lv.get(s["skill_id"])
        need = s["min_level"]
        w = s.get("weight") or 3
        st = "met" if have is not None and have >= need else "below" if have is not None else "unproven"
        pts += w * (1 if st == "met" else (have / need * .7 if have else 0))
        wsum += w
        rows.append({**s, "weight": w, "must": bool(s.get("must")), "proven_level": have, "claimed": s["skill_id"] in claimed, "status": st,
                     "fix": None if st == "met" else f"Take the 3 minute {s['name']} check" if st == "unproven"
                     else f"Practice {s['name']} and re-prove it (needs level {need})"})
    return {"score": round(100 * pts / max(1, wsum)), "rows": rows,
            "claimed_not_proven": [r["name"] for r in rows if r["claimed"] and r["status"] != "met"]}


def _numbers(rep):
    """GitHub contribution numbers pulled out of the check details, so they can be shown without the account name."""
    if rep.get("method", "github") != "github":
        return None
    ch = {c["name"]: str(c.get("detail") or "") for c in rep.get("checks", [])}
    m = re.search(r"(\d+) of (\d+) commits \((\d+)%\)", ch.get("Candidate wrote most of it", ""))
    ln = re.search(r"(\d+) of (\d+) added lines", ch.get("Lines written by the candidate", ""))
    up = re.search(r"(\d+) commit\(s\) uploaded", ch.get("Not a one-shot upload", ""))
    return {"commits": rep.get("commits"), "commits_total": int(m[2]) if m else None, "commit_share": int(m[3]) if m else None,
            "days": rep.get("days"), "lines_mine": int(ln[1]) if ln else None, "lines_all": int(ln[2]) if ln else None,
            "uploads": int(up[1]) if up else 0, "bulk": "one week" in ch.get("Not a one-shot upload", ""),
            "languages": list((rep.get("languages") or {}).keys())[:4]}


def _projects(lid, job):
    need = {s["skill_id"] for s in job["skills"]}
    items, best = [], 0
    for p in claims.list_projects(lid):
        if p.get("source") == "proof":
            continue
        rep = p["report"] or {}
        d = (p.get("defense") or {}).get("score")
        relevant = bool(set(rep.get("skills", [])) & need)
        val = (rep.get("score") or 0) * (1 if relevant else .6)
        if d is not None:
            val = min(100, val * .7 + d / 4 * 45)
        best = max(best, val)
        items.append({"kind": rep.get("kind") or "GitHub repository", "band": rep.get("band"), "score": rep.get("score"),
                      "defense": d, "status": p["status"], "relevant": relevant, "method": rep.get("method", "github"),
                      "numbers": _numbers(rep),
                      "checks": [{"name": c["name"], "ok": c["ok"], "by": c.get("by", "GitHub")} for c in rep.get("checks", [])]})
    return {"score": round(best), "items": items,
            "fix": None if best >= 70 else "Add a project link and defend it" if not items else "Defend your best project (3 questions)"}


def _certs(lid):
    items = [p for p in claims.list_projects(lid) if p.get("source") == "proof"]
    out = [{"kind": (p["report"] or {}).get("kind"), "title": p["repo"], "band": (p["report"] or {}).get("band"),
            "score": (p["report"] or {}).get("score"), "issuer": (p["report"] or {}).get("issuer"),
            "checks": [{"name": c["name"], "ok": c["ok"], "by": c.get("by")} for c in (p["report"] or {}).get("checks", [])]} for p in items]
    best = max([o["score"] or 0 for o in out], default=0)
    return {"score": best, "items": out, "fix": None if out else "Optional: upload a certificate with a verify link"}


def _interview(lid, app_id=None):
    with db.conn() as c:
        r = None
        if app_id:   # the interview taken for this application comes first
            r = c.execute("SELECT i.* FROM interviews i JOIN app_interviews a ON a.interview_id=i.id WHERE a.app_id=? "
                          "AND i.status='done' ORDER BY a.created_at DESC", (app_id,)).fetchone()
        r = r or c.execute("SELECT * FROM interviews WHERE learner_id=? AND status='done' ORDER BY created_at DESC", (lid,)).fetchone()
    if not r:
        return {"score": 0, "done": False, "fix": "Take the 8 minute AI interview"}
    st = db.loads(r["state_json"]) or {}
    from .interview import proctor_grade
    sc = [v["score"] for v in (st.get("task_scores") or {}).values()]
    avg = sum(sc) / len(sc) if sc else None
    risk = proctor_grade((st or {}).get("integrity") or {})["risk"]
    return {"score": round((avg or 0) / 4 * 100), "done": True, "avg": avg, "risk": risk, "fix": None,
            "interview_id": r["id"], "for_this_job": bool(st.get("app_id")) and st.get("app_id") == app_id,
            "turns": [{"q": t["question"], "a": t["answer"][:400], "score": t["score"], "move": t["move"], "why": t["why"],
                       "reason": t.get("reason", "")} for t in st.get("turns", [])]}


def _screen_resume(lid, app_id=None):
    """The resume an application is judged on: the snapshot taken when they applied (5.6), else the latest upload."""
    if app_id:
        from .hire import core
        snap = core.snapshot(app_id)
        if snap:
            return {"text": snap["text"], "claims": snap["claims"], "github_user": snap.get("github_user"), "at": snap["at"],
                    "snapshot": True, "cycle": snap["cycle"]}
    return claims.latest_resume(lid) or {}


def claims_status_of(res, lid):
    """claims.claims_status, but for a given resume (the application snapshot) instead of the latest upload."""
    lv = profile.levels(lid)
    out = []
    for c in res.get("claims", []):
        have = lv.get(c["skill_id"])
        st = "unproven" if have is None else "proven" if have >= c["claimed_level"] else "below_claim"
        out.append({**c, "proven_level": have, "status": st})
    return sorted(out, key=lambda x: ["below_claim", "unproven", "proven"].index(x["status"]))


def screen(job, lid, app_id=None):
    res = _screen_resume(lid, app_id)
    text = res.get("text", "")
    claimed = {c["skill_id"] for c in res.get("claims", [])}
    k = _keyword(job, text)
    sk = _skills(job, lid, claimed)
    pr = _projects(lid, job)
    ce = _certs(lid)
    try:
        iv = _interview(lid, app_id)
    except Exception:
        iv = {"score": 0, "done": False, "fix": "Take the 8 minute AI interview"}
    w = job.get("weights") or W
    proof = round((sk["score"] * w["skills"] + pr["score"] * w["projects"] + ce["score"] * w["certificates"] + iv["score"] * w["interview"]) / 100)
    rec = "shortlist" if proof >= 65 and sk["score"] >= 60 else "review" if proof >= 40 else "not_yet"
    must = [r for r in sk["rows"] if r.get("must")]
    must_unmet = [r["name"] for r in must if r["status"] != "met"]
    if must_unmet and rec == "shortlist":   # a must-have caps the recommendation at review; it never rejects
        rec = "review"
    why = []
    met = [r["name"] for r in sk["rows"] if r["status"] == "met"]
    if met:
        why.append(f"Proved {len(met)} of {len(sk['rows'])} required skills: {', '.join(met[:4])}.")
    if sk["claimed_not_proven"]:
        why.append(f"Resume claims {', '.join(sk['claimed_not_proven'][:3])} but has not proven it yet.")
    if pr["items"]:
        b = max(pr["items"], key=lambda x: x["score"] or 0)
        why.append(f"Best project: {b['kind'].lower()}, {b['band'].replace('_', ' ')} ({b['score']}/100)" + (f", defended {b['defense']}/4." if b["defense"] is not None else ", not defended yet."))
    if iv.get("done"):
        why.append(f"AI interview {iv['score']}/100, integrity {iv['risk']}.")
    if must_unmet:
        why.append(f"Must-have not proven yet: {', '.join(must_unmet[:3])}. This caps the recommendation at review; a person decides.")
    if k["score"] >= 60 and proof < 40:
        why.append("High keyword match but little proof: a keyword ATS would have ranked this higher.")
    if k["score"] < 40 and proof >= 65:
        why.append("Low keyword match but strong proof: a keyword ATS would have rejected this candidate.")
    fixes = [x for x in [*(r["fix"] for r in sk["rows"] if r["fix"]), pr["fix"], iv.get("fix"), ce["fix"]] if x]
    try:
        tr = trust(lid, k, sk, pr, ce, iv, claims_status_of(res, lid) if res.get("snapshot") else None)
    except Exception:   # trust is advisory: never block a screening
        tr = None
    return {"proof_score": proof, "recommendation": rec, "why": why, "next_steps": fixes[:5], "has_resume": bool(text), "trust": tr,
            "keyword": k, "skills": sk, "projects": pr, "certificates": ce, "interview": iv, "at": db.now(), "weights": w,
            "must": {"met": len(must) - len(must_unmet), "total": len(must), "unmet": must_unmet},
            "steps": [
                {"name": "Resume read", "ok": bool(text), "detail": f"{len(claimed)} skills claimed, keyword match {k['score']}%"},
                {"name": "Skills proven", "ok": sk["score"] >= 60, "detail": f"{sk['score']}/100 against the job's levels"},
                {"name": "Projects verified", "ok": pr["score"] >= 70, "detail": f"{len(pr['items'])} checked, best {pr['score']}/100"},
                {"name": "Certificates checked", "ok": ce["score"] >= 70 if ce["items"] else None, "detail": f"{len(ce['items'])} uploaded"},
                {"name": "Interview", "ok": iv.get("done") and iv.get("risk") != "high", "detail": f"{iv['score']}/100, integrity {iv.get('risk', 'not taken')}" if iv.get("done") else "Not taken"},
            ]}


def _snapshot(aid, lid, cycle, source="feed", knockouts=None, at=None):
    """Freeze the resume this application is judged on (5.6): later uploads never change it."""
    with db.conn() as c:
        r = c.execute("SELECT id, text, claims_json FROM resumes WHERE learner_id=? ORDER BY id DESC LIMIT 1", (lid,)).fetchone()
        c.execute("INSERT INTO app_snapshots(app_id,cycle,resume_id,resume_text,claims_json,knockout_json,source,at) VALUES(?,?,?,?,?,?,?,?)",
                  (aid, cycle, r["id"] if r else None, r["text"] if r else "", r["claims_json"] if r else "{}",
                   db.dumps(knockouts or {}), source or "feed", at or db.now()))


def apply(job_id, lid, note="", source="feed", knockouts=None, at=None):
    """Apply, or re-apply after withdrawn / not now (a new cycle with a fresh snapshot). One application per job and
    learner (5.7): applying again while active returns the same application unchanged."""
    from .hire import core
    job = get_job(job_id)
    if job["status"] != "open":
        raise ValueError("This job is closed")
    ts = at or db.now()
    if job.get("deadline") and len(job["deadline"]) >= 10 and job["deadline"][:10] < ts[:10]:
        raise ValueError("The last date to apply has passed")
    if not claims.latest_resume(lid):
        raise ValueError("Add your resume first, then apply")
    with db.conn() as c:
        ex = c.execute("SELECT id, stage FROM applications WHERE job_id=? AND learner_id=?", (job_id, lid)).fetchone()
    if ex and ex["stage"] in core.ACTIVE:
        return get_application(ex["id"])
    if ex and ex["stage"] == "hired":
        raise ValueError("You were already hired for this job")
    if ex:   # re-apply: withdrawn or not now
        row = core.app_row(ex["id"])
        ok, why = core.reapply_ok(row, ts)
        if not ok:
            raise ValueError(why)
        _snapshot(ex["id"], lid, row["cycle"] + 1, source, knockouts, ts)
        rep = screen(job, lid, ex["id"])
        rep["history"] = row["report"].get("history", [])
        with db.conn() as c:
            c.execute("UPDATE applications SET report_json=? WHERE id=?", (db.dumps(rep), ex["id"]))
        core.transition("system", ex["id"], "applied", reason_code="reapplied", note=note[:300], at=ts)
        return get_application(ex["id"])
    aid = "app_" + uuid.uuid4().hex[:10]
    with db.conn() as c:
        c.execute("INSERT INTO applications(id,job_id,learner_id,stage,report_json,note,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)",
                  (aid, job_id, lid, "applied", "{}", note[:500], ts, ts))
    _snapshot(aid, lid, 1, source, knockouts, ts)
    rep = screen(job, lid, aid)
    oid = job["org_id"]
    with db.conn() as c:
        c.execute("UPDATE applications SET report_json=? WHERE id=?", (db.dumps(rep), aid))
        c.execute("INSERT INTO app_events(app_id,job_id,org_id,cycle,from_stage,to_stage,reason_code,note,actor_kind,actor_id,override,at)"
                  " VALUES(?,?,?,?,?,?,?,?,?,?,?,?)", (aid, job_id, oid, 1, None, "applied", source or "feed", "", "learner", lid, 0, ts))
    title, body, act = core.STAGE_MSG["applied"]
    v = {"org": job["org"], "job_title": job["title"]}
    core.notify_learner(lid, org_id=oid, app_id=aid, job_id=job_id, kind="stage", template_key="stage.applied",
                        title=title.format(**v), body=body.format(**v), action={"type": act, "ref": aid}, vars=v, at=ts)
    if job.get("recruiter_id") and oid:
        core.notify_user(job["recruiter_id"], "applicant", f"New applicant {core.alias(oid, lid)}: {job['title']}", f"/r/applicant?id={aid}", at=ts)
    core.emit("application.created", app_id=aid, org_id=oid, job_id=job_id, learner_id=lid, source=source or "feed", at=ts)
    return get_application(aid)


def get_application(aid, refresh=False):
    with db.conn() as c:
        r = c.execute("SELECT * FROM applications WHERE id=?", (aid,)).fetchone()
    if not r:
        raise KeyError("application not found")
    job = get_job(r["job_id"])
    rep = db.loads(r["report_json"])
    if refresh:   # proof changes over time: re-screen on view (cheap, uses stored project checks)
        hist = (rep or {}).get("history", [])
        rep = screen(job, r["learner_id"], aid)
        rep["history"] = hist
        with db.conn() as c:
            c.execute("UPDATE applications SET report_json=? WHERE id=?", (db.dumps(rep), aid))
    return {"id": r["id"], "job": {k: job[k] for k in ("id", "title", "org", "location", "role_id")}, "learner_id": r["learner_id"],
            "stage": r["stage"], "created_at": r["created_at"], "updated_at": r["updated_at"], "report": rep}


def my_applications(lid):
    with db.conn() as c:
        ids = [x["id"] for x in c.execute("SELECT id FROM applications WHERE learner_id=? ORDER BY created_at DESC", (lid,))]
    from .hire import core
    out = []
    for i in ids:
        get_application(i, refresh=True)   # re-screen so the learner sees their latest proof
        out.append(core.learner_view(core.app_row(i)))
    return out


def safe_report(rep):
    """Stored report for a recruiter list: interview answers removed (they can name the person; the dossier shows them
    scrubbed), everything else is numbers, skill names and check names."""
    rep = dict(rep or {})
    if isinstance(rep.get("interview"), dict):
        rep["interview"] = {k: v for k, v in rep["interview"].items() if k != "turns"}
    return rep


def applicants(job_id, sort="proof"):
    """Old list endpoint shape, now from stored reports (no re-screen, 5.22) and blind: unrevealed rows carry the
    org alias in code/alias and no learner_id (5.2)."""
    from .hire import core
    job = get_job(job_id)
    oid = job["org_id"]
    with db.conn() as c:
        raw = [dict(r) for r in c.execute("SELECT * FROM applications WHERE job_id=?", (job_id,))]
    rev = core.revealed_ids([r["id"] for r in raw])
    al = core.aliases(oid, [r["learner_id"] for r in raw])
    nm = core.names([r["learner_id"] for r in raw if r["id"] in rev])
    jb = {k: job[k] for k in ("id", "title", "org", "location", "role_id")}
    rows = []
    for r in raw:
        rep = db.loads(r["report_json"]) or {}
        rep.setdefault("proof_score", 0)
        rep.setdefault("keyword", {"score": 0, "matched": [], "missing": []})
        x = {"id": r["id"], "job": jb, "stage": r["stage"], "created_at": r["created_at"], "report": safe_report(rep),
             "code": al[r["learner_id"]], "alias": al[r["learner_id"]], "revealed": r["id"] in rev,
             "name": nm.get(r["learner_id"]) if r["id"] in rev else None}
        if r["id"] in rev:
            x["learner_id"] = r["learner_id"]
        rows.append(x)
    kw = lambda r: -(r["report"]["keyword"].get("score") or 0)
    pf = lambda r: -(r["report"].get("proof_score") or 0)
    kw_rank = {r["id"]: i + 1 for i, r in enumerate(sorted(rows, key=kw))}
    pf_rank = {r["id"]: i + 1 for i, r in enumerate(sorted(rows, key=pf))}
    rows.sort(key=kw if sort == "keyword" else pf)
    for r in rows:
        r["proof_rank"], r["keyword_rank"] = pf_rank[r["id"]], kw_rank[r["id"]]
    return rows


def move(aid, stage, by=None, reason_code=None, note="", override=False):
    """Thin wrapper over hire.core.transition (the only writer of applications.stage). by = cx, learner dict or None (system)."""
    from .hire import core
    return core.transition(by or "system", aid, stage, reason_code, note, override)


# ---------- trust: is the evidence itself honest? ----------
# Five factors, each with points, a max and a plain reason. A factor with nothing to check is left out of the total
# (shown as "no data"), so missing evidence never reads as dishonesty. Trust informs a person; it never rejects anyone.
TRUST_MAX = {"claims": 25, "projects": 20, "certificates": 15, "integrity": 25, "consistency": 15}
AUTH_CHECKS = {"Owned by the candidate", "Original, not a fork", "Candidate wrote most of it", "Lines written by the candidate",
               "Not a one-shot upload", "Built over time", "Not a common tutorial project", "Account history",
               "Candidate named on it", "Shows hands-on work", "Red flag"}
SRC = {"items": "challenge", "sandbox": "job simulation", "task": "challenge task", "interview": "AI interview", "technical": "technical round", "project": "project defense", "seed": "challenge history"}


def _f(key, name, points, mx, reason, signals=()):
    return {"key": key, "name": name, "points": None if points is None else max(0, min(mx, round(points))), "max": mx,
            "reason": reason, "signals": [x for x in signals if x]}


def _trust_claims(lid, k, sk, cs=None):
    cs = claims.claims_status(lid) if cs is None else cs
    stuffed = k["score"] >= 60 and sk["score"] < 40
    if not cs and not stuffed:
        return _f("claims", "Resume matches proof", None, TRUST_MAX["claims"], "The resume claims no skills, so there is nothing to cross-check.")
    overc = [c for c in cs if c["status"] == "below_claim"]
    over = [f"{c['skill']} (claims {c['claimed_level']}, proven {c['proven_level']})" for c in overc]
    unp = [c["skill"] for c in cs if c["status"] == "unproven"]
    prov = [c["skill"] for c in cs if c["status"] == "proven"]
    gap_pen = sum(3 if c["claimed_level"] - (c["proven_level"] or 0) <= 1 else 7 for c in overc)   # one level off is minor
    pts = TRUST_MAX["claims"] - gap_pen - min(10, 2 * len(unp)) - (8 if stuffed else 0)
    reason = f"{len(prov)} of {len(cs)} resume claims proven, {len(over)} overclaimed, {len(unp)} not tested yet."
    sig = [f"Overclaimed: {', '.join(over[:4])}" if over else "",
           f"Not tested yet: {', '.join(unp[:5])}" + (" and more" if len(unp) > 5 else "") if unp else "",
           f"Resume matches {k['score']}% of the job's keywords but only {sk['score']}/100 of the skills are proven: reads like a copy of the job post" if stuffed else ""]
    return _f("claims", "Resume matches proof", pts, TRUST_MAX["claims"], reason, sig)


def _trust_projects(pr):
    if not pr["items"]:
        return _f("projects", "Projects are their own work", None, TRUST_MAX["projects"], "No projects submitted.")
    per, flags = [], []
    for p in pr["items"]:
        cs = [c for c in p["checks"] if c["name"] in AUTH_CHECKS and c["ok"] is not None]
        ratio = sum(1 for c in cs if c["ok"]) / len(cs) if cs else .5
        flags += [c["name"] for c in cs if not c["ok"]]
        d = p.get("defense")
        dp = 5 if d is not None and d >= 2.5 else (d / 4 * 5 if d is not None else 2.5)
        per.append(15 * ratio + dp)
        n = p.get("numbers") or {}
        if n.get("uploads"):
            flags.append(f"{n['uploads']} commit(s) uploaded through the browser")
        if n.get("bulk"):
            flags.append("Most code landed in one week")
    defended = [p["defense"] for p in pr["items"] if p.get("defense") is not None]
    reason = (f"{len(pr['items'])} project(s): authorship checks on GitHub and the live link, "
              + (f"defended {max(defended)}/4 in a code walk-through." if defended else "not defended yet (counts as half)."))
    return _f("projects", "Projects are their own work", sum(per) / len(per), TRUST_MAX["projects"], reason,
              [f"Failed: {x}" for x in dict.fromkeys(flags)][:6])


def _trust_certs(ce):
    if not ce["items"]:
        return _f("certificates", "Certificates are genuine", None, TRUST_MAX["certificates"], "No certificates uploaded.")
    W_ = {"Confirmed on the issuer's site": 5, "No signs of editing": 4, "Not reused by another account": 4, "Issued to the candidate": 2}
    per, sig = [], []
    for c in ce["items"]:
        ok = {x["name"]: x["ok"] for x in c["checks"]}
        if ok.get("Not reused by another account") is False:
            per.append(0)
            sig.append("Same file was uploaded by another account")
            continue
        per.append(sum(w for n, w in W_.items() if ok.get(n)) + sum(w * .5 for n, w in W_.items() if ok.get(n) is None))
        sig += [f"Failed: {n}" for n in W_ if ok.get(n) is False]
    conf = sum(1 for c in ce["items"] if any(x["name"] == "Confirmed on the issuer's site" and x["ok"] for x in c["checks"]))
    return _f("certificates", "Certificates are genuine", sum(per) / len(per), TRUST_MAX["certificates"],
              f"{len(ce['items'])} certificate(s), {conf} confirmed on the issuer's own site.", list(dict.fromkeys(sig)))


def _trust_integrity(iv, integ):
    pts, mx, sig, parts = 0, 0, [], []
    if iv.get("done"):
        mx += 15
        risk = iv.get("risk") or "clear"
        pts += {"clear": 15, "review": 8, "high": 2}.get(risk, 15)
        parts.append(f"interview proctoring risk: {risk}")
        g = (iv.get("integrity") or {})
        for kf, label in PROCTOR_LABEL.items():
            if g.get(kf):
                sig.append(f"Interview: {label} {g[kf]}")
    n = integ.get("answers") or 0
    if n:
        mx += 10
        pasted, tabs, fast = integ.get("pasted", 0), integ.get("tab_switches", 0), integ.get("fast_correct", 0)
        pts += max(0, 10 - min(10, round(20 * pasted / n + 3 * min(tabs, n) / n + 4 * fast / n)))
        parts.append(f"{n} challenge answers, {pasted} pasted, {tabs} tab switches, {fast} very fast")
        if pasted:
            sig.append(f"Challenges: {pasted} answer(s) pasted")
        if tabs:
            sig.append(f"Challenges: {tabs} tab switch(es)")
        if fast:
            sig.append(f"Challenges: {fast} correct answer(s) faster than reading time")
    if not mx:
        return _f("integrity", "Tests taken honestly", None, TRUST_MAX["integrity"], "No proctored interview or challenge answers yet.")
    f = _f("integrity", "Tests taken honestly", pts * TRUST_MAX["integrity"] / mx, TRUST_MAX["integrity"],
           "From " + "; ".join(parts) + ". Slow phones and patchy data are not penalised.", sig)
    return f


PROCTOR_LABEL = {"tab_hidden": "left the tab", "fs_exits": "left full screen", "paste_blocked": "paste attempts", "bulk_insert": "bulk text inserts",
                 "robotic_typing": "robotic typing", "devtools": "developer tools opened", "split_screen": "split screen",
                 "multi_screen": "second screen", "multi_face": "more than one face", "no_face_s": "seconds with no face",
                 "look_away_s": "seconds looking away", "camera_off": "camera off"}


def _trust_consistency(prof):
    rows = []
    for s in prof["skills"]:
        latest = {}
        for e in s["why"]:
            latest.setdefault(e["source"], e["level"])
        if len(latest) >= 2:
            rows.append((s["skill"], latest, max(latest.values()) - min(latest.values()) <= 1))
    if not rows:
        return _f("consistency", "Sources agree", None, TRUST_MAX["consistency"], "Each skill was checked by one source only, nothing to compare yet.")
    agree = sum(1 for r in rows if r[2])
    sig = [f"{n}: " + ", ".join(f"{SRC.get(k, k)} level {v}" for k, v in lv.items()) for n, lv, ok in rows if not ok]
    return _f("consistency", "Sources agree", TRUST_MAX["consistency"] * agree / len(rows), TRUST_MAX["consistency"],
              f"{agree} of {len(rows)} skill(s) checked two ways (challenge, interview, project) land within one level of each other.", sig[:4])


def trust(lid, k, sk, pr, ce, iv, cs=None):
    prof = profile.build(lid)
    if iv.get("done") and iv.get("interview_id"):
        try:
            from .interview import proctor_grade, transcript
            iv = {**iv, "integrity": proctor_grade(transcript(iv["interview_id"]).get("integrity") or {}) or {}}
        except Exception:
            pass
    fs = [_trust_claims(lid, k, sk, cs), _trust_projects(pr), _trust_certs(ce), _trust_integrity(iv, prof.get("integrity") or {}),
          _trust_consistency(prof)]
    have = [f for f in fs if f["points"] is not None]
    mx = sum(f["max"] for f in have)
    score = round(100 * sum(f["points"] for f in have) / mx) if mx else None
    band = None if score is None else "high" if score >= 75 else "medium" if score >= 50 else "low"
    return {"score": score, "band": band, "coverage": len(have), "of": len(fs), "factors": fs,
            "formula": "Sum of points over the factors that have data, scaled to 100. Factors without data are left out.",
            "note": "Trust shows what to look at more closely. It never rejects anyone: a person decides."}


# ---------- blind review and the full dossier ----------
def code_of(lid, org_id=None):
    """Opaque per-org alias (hire.core.alias). Without an org there is no safe code to show."""
    from .hire import core
    return core.alias(org_id, lid) if org_id else "K-?????"


def revealed(app):
    """Fairness rule: the first screen is blind. The name is shown only after an explicit, logged reveal
    (allowed from Shortlisted on, with a reason; hire.core.reveal). It stays shown."""
    from .hire import core
    return core.is_revealed(app["id"])


def _names(lids):
    if not lids:
        return {}
    with db.conn() as c:
        q = "SELECT id, display_name FROM learners WHERE id IN (" + ",".join("?" * len(lids)) + ")"
        return {r["id"]: r["display_name"] for r in c.execute(q, tuple(lids))}


def job_owner(jid):
    with db.conn() as c:
        r = c.execute("SELECT recruiter_id FROM jobs WHERE id=?", (jid,)).fetchone()
    if not r:
        raise KeyError("job not found")
    return r["recruiter_id"]


def check_owner(jid, user):
    """Org-level access (5.9): any member of the org that owns the job."""
    from .hire import core
    cx = core.context(user)
    if core.job_org(jid) != cx["org_id"]:
        raise PermissionError("This job belongs to another organisation")


def check_access(aid, user):
    with db.conn() as c:
        r = c.execute("SELECT job_id, learner_id FROM applications WHERE id=?", (aid,)).fetchone()
    if not r:
        raise KeyError("application not found")
    if user["role"] == "recruiter":
        check_owner(r["job_id"], user)
        from .hire import core
        cx = core.context(user)
        if cx.get("team_role") == "interviewer" and not core._assigned(cx, aid):
            raise PermissionError("Interviewers see only the applications they are assigned to")
    elif user.get("learner_id") != r["learner_id"]:
        raise PermissionError("This is not your application")


_STOP = {"the", "and", "for", "with", "class", "from", "skills", "python", "java", "data"}


def redact(text, words=()):
    """Hide what reveals identity while the screen is blind: emails, phone numbers, links and the person's own names."""
    t = text or ""
    t = re.sub(r"[\w.+-]+@[\w-]+(\.[\w-]+)+", "[email hidden]", t)
    t = re.sub(r"(https?://|www\.)[^\s)>\]]+", "[link hidden]", t, flags=re.I)
    t = re.sub(r"\b(github|gitlab|linkedin|kaggle|behance|leetcode|hackerrank)\.(com|in)/[^\s)>\]]*", "[link hidden]", t, flags=re.I)
    t = re.sub(r"\+?\d[\d\s().-]{8,}\d", lambda m: "[phone hidden]" if len(re.sub(r"\D", "", m[0])) >= 10 else m[0], t)
    t = re.sub(r"(?im)^(\s*(name|full name|father'?s name|address|dob|date of birth|email|e-mail|phone|mobile|contact|photo|college|university|school)\s*[:\-]).*$", r"\1 [hidden]", t)
    t = re.sub(r"\b(?:[A-Z][\w.&'-]*\s+){0,5}(?:College|University|Institute|Polytechnic|Vidyalaya|Vidyapeeth|Mahavidyalaya)\b(?:\s+of(?:\s+[A-Z][\w.&'-]*){1,4}|\s+[A-Z][a-z]+)?",
               "[college hidden]", t)
    for w in sorted({w for w in words if w and len(w) >= 3 and w.lower() not in _STOP}, key=len, reverse=True):
        t = re.sub(r"(?<![A-Za-z0-9])" + re.escape(w) + r"(?![A-Za-z0-9])", "[name hidden]", t, flags=re.I)
    return t


def _identity_words(lid, projects=(), res=None):
    with db.conn() as c:
        L = c.execute("SELECT display_name FROM learners WHERE id=?", (lid,)).fetchone()
        us = [r["handle"] for r in c.execute("SELECT handle FROM users WHERE learner_id=?", (lid,))]
    words = set(re.split(r"\s+", (L["display_name"] if L else "") or "")) | set(us) | {lid}
    for r_ in (res or {}, claims.latest_resume(lid) or {}):
        words.add(r_.get("github_user") or "")
    for p in projects:
        if p.get("source") == "github" and "/" in (p.get("name") or ""):
            o, r_ = p["name"].split("/", 1)
            words |= {o, r_}
        elif p.get("source") == "proof":
            words.add(p.get("repo") or "")
    return {w for w in words if w}


def _marks(text, cmap):
    """Where each claimed skill appears in the resume text, tagged proven / below / unproven."""
    out = []
    for rx, sid in claims._alias_index():
        if sid not in cmap:
            continue
        for m in rx.finditer(text):
            out.append({"start": m.start(), "end": m.end(), "skill_id": sid, "skill": cmap[sid]["skill"], "status": cmap[sid]["status"]})
    out.sort(key=lambda x: (x["start"], -(x["end"] - x["start"])))
    keep, end = [], -1
    for m in out:
        if m["start"] >= end:
            keep.append(m)
            end = m["end"]
    return keep


def _groups(checks, scrub):
    order = ["GitHub", "Live check", "AI reading", "Issuer site", "Duplicate scan", "Text match", "Rule check", "Text extraction", "Not checked"]
    g = {}
    for c in checks:
        g.setdefault(c.get("by") or "GitHub", []).append({"name": c["name"], "ok": c["ok"], "detail": scrub(str(c.get("detail") or ""))})
    return [{"by": k, "checks": g[k]} for k in sorted(g, key=lambda x: order.index(x) if x in order else 99)]


def _ats(job, rep):
    """Why the proof ranking differs from a keyword ATS, keyword by keyword."""
    k, rows = rep["keyword"], rep["skills"]["rows"]
    sk = data.skills()

    def skill_of(kw):
        for r in rows:
            s = sk.get(r["skill_id"], {})
            names = [r["name"].lower(), *[str(a).lower() for a in (s.get("aliases") or [])]]
            if kw in names or any(kw in re.findall(r"[a-z]+", n) for n in names):
                return r
        return None
    words_not_proof = sorted({skill_of(w)["name"] for w in k["matched"] if skill_of(w) and skill_of(w)["status"] != "met"})
    proof_not_words = sorted({r["name"] for r in rows if r["status"] == "met" and not any(skill_of(w) is r for w in k["matched"])})
    notes = []
    if words_not_proof:
        notes.append(f"The resume says {', '.join(words_not_proof[:5])}, so a keyword ATS counts it. None of these is proven at the level this job needs.")
    if proof_not_words:
        notes.append(f"{', '.join(proof_not_words[:5])} proven in challenges or the interview, but the resume never uses the words, so a keyword ATS misses it.")
    if not notes:
        notes.append("Keywords and proof agree for this applicant.")
    return {"score": k["score"], "matched": k["matched"], "missing": k["missing"], "said_not_proven": words_not_proof,
            "proven_not_said": proof_not_words, "notes": notes}


def _resume_view(res, cs, blind, scrub, pmap):
    """The latest resume as a recruiter sees it: text (redacted while blind), claims tagged proven / below / unproven,
    and the evidence behind each claim."""
    cmap = {c["skill_id"]: c for c in cs}
    text = scrub(res.get("text", ""))
    return {"text": text, "at": res.get("at"), "redacted": blind, "marks": _marks(text, cmap),
            "claims": [{"skill_id": c["skill_id"], "skill": c["skill"], "line": scrub(c.get("line", "")), "claimed_level": c["claimed_level"],
                        "proven_level": c["proven_level"], "status": c["status"],
                        "evidence": [{"source": SRC.get(e["source"], e["source"]), "level": e["level"], "detail": scrub(e["detail"])}
                                     for e in (pmap.get(c["skill_id"]) or {}).get("why", [])[:3]]} for c in cs],
            "links": [] if blind else res.get("links", []), "repos": [] if blind else res.get("repos", [])}


def resume_for(lid, user):
    """Resume for the candidate view: only for a recruiter whose org has an application from this learner. It is the
    copy they applied with (snapshot), redacted until the org revealed one of those applications."""
    if not user or user.get("role") != "recruiter":
        return None
    from .hire import core
    cx = core.context(user)
    with db.conn() as c:
        aids = [r["id"] for r in c.execute("SELECT id, job_id FROM applications WHERE learner_id=? ORDER BY created_at DESC", (lid,))
                if core.job_org(r["job_id"]) == cx["org_id"]]
    if not aids:
        return None
    res = _screen_resume(lid, aids[0])
    if not res.get("text"):
        return None
    blind = not core.revealed_ids(aids)
    words = _identity_words(lid, claims.list_projects(lid), res) if blind else set()
    scrub = (lambda t: redact(t, words)) if blind else (lambda t: t)
    pmap = {s["skill_id"]: s for s in profile.build(lid)["skills"]}
    return {**_resume_view(res, claims_status_of(res, lid), blind, scrub, pmap), "application_id": aids[0]}


def job_owner_of_app(aid):
    with db.conn() as c:
        r = c.execute("SELECT job_id FROM applications WHERE id=?", (aid,)).fetchone()
    return job_owner(r["job_id"]) if r else None


def dossier(aid, user):
    """Everything a recruiter needs to decide on one application, explainable line by line. Blind until shortlisted."""
    from .hire import core
    check_access(aid, user)
    app = get_application(aid)
    if _stale((app["report"] or {}).get("at")):   # re-screen only when the stored report is older than 10 minutes (5.22)
        app = get_application(aid, refresh=True)
    job = get_job(app["job"]["id"])
    lid, rep = app["learner_id"], app["report"]
    rv = revealed(app)
    blind = user["role"] == "recruiter" and not rv
    projs = claims.list_projects(lid)
    res = _screen_resume(lid, aid)
    words = _identity_words(lid, projs, res) if blind else set()
    scrub = (lambda t: redact(t, words)) if blind else (lambda t: t)
    name = _names([lid]).get(lid) if not blind else None

    # resume, with each claimed skill tagged
    prof = profile.build(lid)
    pmap = {s["skill_id"]: s for s in prof["skills"]}
    cs = claims_status_of(res, lid)
    cmap = {c["skill_id"]: c for c in cs}
    resume = _resume_view(res, cs, blind, scrub, pmap)
    resume["snapshot"] = bool(res.get("snapshot"))
    resume["cycle"] = res.get("cycle")
    with db.conn() as c:   # uploads after this application's snapshot: listed, never used for its scores
        resume["later_versions"] = [{"at": r["created_at"]} for r in c.execute(
            "SELECT created_at FROM resumes WHERE learner_id=? AND created_at>? ORDER BY id", (lid, res.get("at") or "9"))]

    # skills with the evidence behind each level
    skills = []
    for r in rep["skills"]["rows"]:
        p = pmap.get(r["skill_id"]) or {}
        skills.append({**r, "confidence": p.get("confidence"), "claimed_level": (cmap.get(r["skill_id"]) or {}).get("claimed_level"),
                       "why": [{"source": SRC.get(e["source"], e["source"]), "level": e["level"], "detail": scrub(e["detail"]),
                                "quotes": [scrub(q) for q in (e.get("quotes") or [])][:3], "at": e["at"]} for e in p.get("why", [])]})

    # projects and certificates, every check grouped by who checked it
    need = {s["skill_id"] for s in job["skills"]}
    with db.conn() as c:
        dj = {r["id"]: db.loads(r["defense_json"]) or {} for r in c.execute("SELECT id, defense_json FROM projects WHERE learner_id=?", (lid,))}
    projects, certs = [], []
    for p in projs:
        r_ = p["report"] or {}
        if p.get("source") == "proof":
            certs.append({"id": p["id"], "title": None if blind else p["repo"], "kind": r_.get("kind") or "Document", "issuer": r_.get("issuer"),
                          "band": r_.get("band"), "score": r_.get("score"), "groups": _groups(r_.get("checks", []), scrub)})
            continue
        d = dj.get(p["id"]) or {}
        qs = d.get("questions") or []
        ans, grades = d.get("answers") or [], d.get("grades") or []
        projects.append({"id": p["id"], "name": None if blind else p["name"], "url": None if blind else p["url"],
                         "method": r_.get("method", "github"), "kind": r_.get("kind") or "GitHub repository", "band": r_.get("band"),
                         "score": r_.get("score"), "status": p["status"], "relevant": bool(set(r_.get("skills", [])) & need),
                         "description": None if blind else r_.get("description"), "numbers": _numbers(r_),
                         "groups": _groups(r_.get("checks", []), scrub),
                         "defense": None if not d.get("score") and d.get("score") != 0 else {
                             "score": d.get("score"), "at": d.get("at"),
                             "questions": [{"q": scrub(q.get("q", "")), "file": None if blind else q.get("file"),
                                            "answer": scrub(ans[i]) if i < len(ans) else None,
                                            "grade": (grades[i] or {}).get("score") if i < len(grades) else None,
                                            "reason": (grades[i] or {}).get("reason") if i < len(grades) else None} for i, q in enumerate(qs)]}})

    # interview transcript, turn by turn
    iv = dict(rep.get("interview") or {})
    if iv.get("done") and iv.get("interview_id"):
        from .interview import proctor_grade, transcript
        try:
            t = transcript(iv["interview_id"])
            g = proctor_grade(t.get("integrity") or {}) or {}
            iv["turns"] = [{"q": x["question"], "a": scrub(x["answer"]), "score": x["score"], "move": x["move"], "why": x["why"],
                            "reason": x.get("reason", ""), "kind": x.get("kind"), "criteria": x.get("criteria") or {},
                            "quotes": [scrub(q) for q in (x.get("quotes") or [])][:3], "mode": x.get("mode")} for x in t["turns"]]
            iv["integrity"] = {"risk": g.get("risk", "clear") if g else None, "points": g.get("points"), "recorded": bool(t.get("integrity")),
                               "flags": [{"name": lab, "value": g[k_]} for k_, lab in PROCTOR_LABEL.items() if g.get(k_)]}
            iv["plan"] = t.get("plan")
            iv["job_title"] = (t.get("job") or {}).get("title") if isinstance(t.get("job"), dict) else None
        except Exception:
            pass

    # timeline
    tl = [{"at": app["created_at"], "what": "Applied", "detail": "Resume read and every claim checked on arrival"}]
    if res.get("at"):
        tl.append({"at": res["at"], "what": "Resume submitted", "detail": f"{len(cs)} skill(s) claimed"})
    for p in projs:
        if (dj.get(p["id"]) or {}).get("at"):
            tl.append({"at": dj[p["id"]]["at"], "what": "Project defended", "detail": f"{dj[p['id']].get('score')}/4"})
    if iv.get("done"):
        with db.conn() as c:
            ir = c.execute("SELECT created_at FROM interviews WHERE id=?", (iv.get("interview_id"),)).fetchone()
        tl.append({"at": ir["created_at"] if ir else None, "what": "AI interview taken", "detail": f"{iv.get('score')}/100, integrity {iv.get('risk')}"})
    for h in rep.get("history", []):
        tl.append({"at": h["at"], "what": "Moved to " + h["stage"].replace("_", " "), "detail": h.get("reason") or ""})
    with db.conn() as c:
        for r in c.execute("SELECT reason_code, at FROM reveals WHERE app_id=?", (aid,)):
            tl.append({"at": r["at"], "what": "Name revealed", "detail": f"Reason: {r['reason_code']}"})
    tl.append({"at": rep.get("at"), "what": "Verified again", "detail": f"Proof score {rep['proof_score']}/100 with the latest evidence"})
    tl.sort(key=lambda x: x["at"] or "9")

    # rank among this job's applicants (stored reports, no re-screen)
    with db.conn() as c:
        others = [db.loads(r["report_json"]) or {} for r in c.execute("SELECT report_json FROM applications WHERE job_id=? AND id<>?", (job["id"], aid))]
    rank = {"proof": 1 + sum(1 for o in others if o.get("proof_score", 0) > rep["proof_score"]),
            "keyword": 1 + sum(1 for o in others if (o.get("keyword") or {}).get("score", 0) > rep["keyword"]["score"]), "of": len(others) + 1}

    out = {"id": aid, "job": job, "stage": app["stage"], "created_at": app["created_at"],
           "code": code_of(lid, job["org_id"]), "alias": code_of(lid, job["org_id"]), "revealed": rv, "blind": blind, "name": name,
           "viewer": user["role"], "rank": rank, "cycle": core.cycle_of(aid),
           "report": safe_report(rep), "trust": rep.get("trust"), "ats": _ats(job, rep), "resume": resume, "skills": skills,
            "projects": projects, "certificates": certs, "interview": iv, "timeline": tl,
           "growth": _growth(lid, [s["skill_id"] for s in job["skills"]]),
           "challenge_integrity": prof.get("integrity")}
    if not blind:
        out["learner_id"] = lid
    if user["role"] != "recruiter":   # a learner never sees where they stand among the other applicants
        out.pop("rank", None)
    return out


def _stale(at, minutes=10):
    """True when a stored report is older than `minutes` (or has no time)."""
    from datetime import datetime, timezone
    from .hire import core
    t = core._dt(at)
    return not t or (datetime.now(timezone.utc) - t).total_seconds() > minutes * 60


def _growth(lid, skill_ids):
    from . import recruiter
    try:
        g = recruiter.growth(lid)
        g["job_skills"] = recruiter.growth(lid, skill_ids)
        return g
    except Exception:
        return None
