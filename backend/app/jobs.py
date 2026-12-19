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
STAGES = ["applied", "shortlisted", "interview", "offer", "hired", "not_now"]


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


def create_job(rec, title, role_id, location="", description="", skills=None, keywords=()):
    role = data.roles().get(role_id)
    if not role:
        raise ValueError("unknown role")
    req = skills or role["required_skills"]
    jid = "job_" + uuid.uuid4().hex[:10]
    with db.conn() as c:
        c.execute("INSERT INTO jobs(id,recruiter_id,org,title,role_id,location,description,skills_json,keywords_json,status,created_at) "
                  "VALUES(?,?,?,?,?,?,?,?,?,?,?)",
                  (jid, rec["id"], rec.get("org") or "", title or role["title"], role_id, location, description or role.get("jd_text", ""),
                   db.dumps(req), db.dumps(keywords_for(role_id, keywords)), "open", db.now()))
    return get_job(jid)


def get_job(jid):
    with db.conn() as c:
        r = c.execute("SELECT * FROM jobs WHERE id=?", (jid,)).fetchone()
        n = c.execute("SELECT COUNT(*) AS n FROM applications WHERE job_id=?", (jid,)).fetchone()["n"] if r else 0
    if not r:
        raise KeyError("job not found")
    req = db.loads(r["skills_json"])
    return {"id": r["id"], "org": r["org"], "title": r["title"], "role_id": r["role_id"], "location": r["location"],
            "description": r["description"], "status": r["status"], "created_at": r["created_at"], "applicants": n,
            "keywords": db.loads(r["keywords_json"]),
            "skills": [{"skill_id": s["skill_id"], "name": _sk(s["skill_id"])["name"], "min_level": s["min_level"]} for s in req]}


def list_jobs(recruiter_id=None):
    with db.conn() as c:
        q = "SELECT id FROM jobs WHERE recruiter_id=? ORDER BY created_at DESC" if recruiter_id else \
            "SELECT id FROM jobs WHERE status='open' ORDER BY created_at DESC"
        ids = [r["id"] for r in c.execute(q, (recruiter_id,) if recruiter_id else ())]
    return [get_job(i) for i in ids]


# ---------- the pipeline ----------

def _keyword(job, text):
    t = (text or "").lower()
    hit = [k for k in job["keywords"] if re.search(r"(?<![a-z])" + re.escape(k) + r"(?![a-z])", t)]
    return {"score": round(100 * len(hit) / max(1, len(job["keywords"]))), "matched": hit,
            "missing": [k for k in job["keywords"] if k not in hit]}


def _skills(job, lid, claimed):
    lv = profile.levels(lid)
    rows, pts = [], 0
    for s in job["skills"]:
        have = lv.get(s["skill_id"])
        need = s["min_level"]
        st = "met" if have is not None and have >= need else "below" if have is not None else "unproven"
        pts += 1 if st == "met" else (have / need * .7 if have else 0)
        rows.append({**s, "proven_level": have, "claimed": s["skill_id"] in claimed, "status": st,
                     "fix": None if st == "met" else f"Take the 3 minute {s['name']} check" if st == "unproven"
                     else f"Practice {s['name']} and re-prove it (needs level {need})"})
    return {"score": round(100 * pts / max(1, len(job["skills"]))), "rows": rows,
            "claimed_not_proven": [r["name"] for r in rows if r["claimed"] and r["status"] != "met"]}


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


def _interview(lid):
    with db.conn() as c:
        r = c.execute("SELECT * FROM interviews WHERE learner_id=? AND status='done' ORDER BY created_at DESC", (lid,)).fetchone()
    if not r:
        return {"score": 0, "done": False, "fix": "Take the 8 minute AI interview"}
    st = db.loads(r["state_json"]) or {}
    from .interview import proctor_grade
    sc = [v["score"] for v in (st.get("task_scores") or {}).values()]
    avg = sum(sc) / len(sc) if sc else None
    risk = proctor_grade((st or {}).get("integrity") or {})["risk"]
    return {"score": round((avg or 0) / 4 * 100), "done": True, "avg": avg, "risk": risk, "fix": None}


def screen(job, lid):
    res = claims.latest_resume(lid) or {}
    text = res.get("text", "")
    claimed = {c["skill_id"] for c in res.get("claims", [])}
    k = _keyword(job, text)
    sk = _skills(job, lid, claimed)
    pr = _projects(lid, job)
    ce = _certs(lid)
    try:
        iv = _interview(lid)
    except Exception:
        iv = {"score": 0, "done": False, "fix": "Take the 8 minute AI interview"}
    proof = round((sk["score"] * W["skills"] + pr["score"] * W["projects"] + ce["score"] * W["certificates"] + iv["score"] * W["interview"]) / 100)
    rec = "shortlist" if proof >= 65 and sk["score"] >= 60 else "review" if proof >= 40 else "not_yet"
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
    if k["score"] >= 60 and proof < 40:
        why.append("High keyword match but little proof: a keyword ATS would have ranked this higher.")
    if k["score"] < 40 and proof >= 65:
        why.append("Low keyword match but strong proof: a keyword ATS would have rejected this candidate.")
    fixes = [x for x in [*(r["fix"] for r in sk["rows"] if r["fix"]), pr["fix"], iv.get("fix"), ce["fix"]] if x]
    return {"proof_score": proof, "recommendation": rec, "why": why, "next_steps": fixes[:5], "has_resume": bool(text),
            "keyword": k, "skills": sk, "projects": pr, "certificates": ce, "interview": iv, "at": db.now(),
            "steps": [
                {"name": "Resume read", "ok": bool(text), "detail": f"{len(claimed)} skills claimed, keyword match {k['score']}%"},
                {"name": "Skills proven", "ok": sk["score"] >= 60, "detail": f"{sk['score']}/100 against the job's levels"},
                {"name": "Projects verified", "ok": pr["score"] >= 70, "detail": f"{len(pr['items'])} checked, best {pr['score']}/100"},
                {"name": "Certificates checked", "ok": ce["score"] >= 70 if ce["items"] else None, "detail": f"{len(ce['items'])} uploaded"},
                {"name": "Interview", "ok": iv.get("done") and iv.get("risk") != "high", "detail": f"{iv['score']}/100, integrity {iv.get('risk', 'not taken')}" if iv.get("done") else "Not taken"},
            ]}


def apply(job_id, lid, note=""):
    job = get_job(job_id)
    if job["status"] != "open":
        raise ValueError("This job is closed")
    if not claims.latest_resume(lid):
        raise ValueError("Add your resume first, then apply")
    rep = screen(job, lid)
    with db.conn() as c:
        ex = c.execute("SELECT id FROM applications WHERE job_id=? AND learner_id=?", (job_id, lid)).fetchone()
        if ex:
            c.execute("UPDATE applications SET report_json=?, updated_at=? WHERE id=?", (db.dumps(rep), db.now(), ex["id"]))
            aid = ex["id"]
        else:
            aid = "app_" + uuid.uuid4().hex[:10]
            c.execute("INSERT INTO applications(id,job_id,learner_id,stage,report_json,note,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)",
                      (aid, job_id, lid, "applied", db.dumps(rep), note[:500], db.now(), db.now()))
    return get_application(aid)


def get_application(aid, refresh=False):
    with db.conn() as c:
        r = c.execute("SELECT * FROM applications WHERE id=?", (aid,)).fetchone()
    if not r:
        raise KeyError("application not found")
    job = get_job(r["job_id"])
    rep = db.loads(r["report_json"])
    if refresh:   # proof changes over time: re-screen on view (cheap, uses stored project checks)
        rep = screen(job, r["learner_id"])
        with db.conn() as c:
            c.execute("UPDATE applications SET report_json=? WHERE id=?", (db.dumps(rep), aid))
    return {"id": r["id"], "job": {k: job[k] for k in ("id", "title", "org", "location", "role_id")}, "learner_id": r["learner_id"],
            "stage": r["stage"], "created_at": r["created_at"], "report": rep}


def my_applications(lid):
    with db.conn() as c:
        ids = [x["id"] for x in c.execute("SELECT id FROM applications WHERE learner_id=? ORDER BY created_at DESC", (lid,))]
    return [get_application(i, refresh=True) for i in ids]


def applicants(job_id, sort="proof"):
    with db.conn() as c:
        ids = [x["id"] for x in c.execute("SELECT id FROM applications WHERE job_id=?", (job_id,))]
    rows = [get_application(i, refresh=True) for i in ids]
    for r in rows:   # blind: no names, only a stable short code
        r["code"] = "C-" + r["learner_id"][-4:].upper()
    key = (lambda r: -r["report"]["keyword"]["score"]) if sort == "keyword" else (lambda r: -r["report"]["proof_score"])
    rows.sort(key=key)
    kw_rank = {r["id"]: i + 1 for i, r in enumerate(sorted(rows, key=lambda r: -r["report"]["keyword"]["score"]))}
    for i, r in enumerate(rows):
        r["proof_rank"] = sorted(rows, key=lambda x: -x["report"]["proof_score"]).index(r) + 1
        r["keyword_rank"] = kw_rank[r["id"]]
    return rows


def move(aid, stage):
    if stage not in STAGES:
        raise ValueError("bad stage")
    with db.conn() as c:
        c.execute("UPDATE applications SET stage=?, updated_at=? WHERE id=?", (stage, db.now(), aid))
    return get_application(aid)
