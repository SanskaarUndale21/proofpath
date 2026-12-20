"""Package B: one applicant, the full dossier (resume, proof, interview, trust, growth), score overrides and votes,
flag reviews, proof requests, the credential check and the compare view.

Blind rule: until the application is revealed, nothing here names or reaches the candidate. Text goes through
jobs.redact with the learner's identity words; links, repo names, file names, learner id and the credential id are
left out. The signed credential is verified on the server and only the verdict is returned (the public credential
JSON carries a display name)."""
import re
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, Query
from fastapi.responses import PlainTextResponse
from pydantic import BaseModel, Field

from .. import claims, credential, data, db, identity, jobs, profile
from . import core

router = APIRouter(prefix="/api/hire")

HIDDEN_FIELDS = ["name", "photo", "college", "gender", "city", "email", "phone", "links"]
RUBRIC = "rubric v1"
COMPONENTS = ["skills", "projects", "certificates", "interview"]
BAND = {"high": 0, "medium": .5, "low": 1}
KIND = {"challenge": "challenge", "job simulation": "simulation", "challenge task": "challenge", "challenge history": "challenge", "AI interview": "interview",
        "project defense": "project", "certificate": "certificate"}
PROCTOR_SEVERITY = {"multi_face": "high", "face_mismatch": "high", "devtools": "medium", "multi_screen": "medium", "split_screen": "medium",
                    "bulk_insert": "medium", "robotic_typing": "medium", "paste_blocked": "low", "tab_hidden": "low", "fs_exits": "low",
                    "no_face_s": "low", "look_away_s": "low", "camera_off": "low"}
VOTES = ("agree", "disagree")
FLAG_STATUS = ("cleared", "confirmed", "asked")
PROOF_KINDS = ("challenge", "project", "interview_retake")


# ---------------------------------------------------------------- helpers
_NOT_NAMES = {"resume", "curriculum", "vitae", "cv", "biodata", "bio", "data", "profile", "summary"}


def _resume_name_words(text):
    """The name line at the top of a resume (it need not match the account name): 1 to 4 capitalised words, nothing else."""
    first = next((l.strip() for l in (text or "").split("\n") if l.strip()), "")
    if _is_head(first) and first != first.title():
        return set()
    if not re.fullmatch(r"[A-Z][A-Za-z.'-]*(\s+[A-Z][A-Za-z.'-]*){0,3}", first):
        return set()
    ws = {w.strip(".") for w in first.split()}
    if ws & _NOT_NAMES or {w.lower() for w in ws} & _NOT_NAMES:
        return set()
    return {w for w in ws if len(w) >= 3}


def _scrubber(lid, blind, res=None, extra_text=None):
    if not blind:
        return lambda t: t or ""
    words = jobs._identity_words(lid, claims.list_projects(lid), res or {})
    words |= _resume_name_words((res or {}).get("text")) | _resume_name_words(extra_text)
    return lambda t: jobs.redact(t or "", words)


def _snap_row(aid, cycle=None):
    with db.conn() as c:
        q = "SELECT * FROM app_snapshots WHERE app_id=?" + (" AND cycle=?" if cycle else "") + " ORDER BY cycle DESC, id DESC"
        r = c.execute(q, (aid, cycle) if cycle else (aid,)).fetchone()
    return dict(r) if r else None


def _is_head(line):
    """A resume line reads as a section heading: short and all caps, short and ending with a colon, or a known word."""
    t = line.strip()
    if not t or len(t) > 40:
        return False
    known = r"(education|skills|technical skills|projects|experience|work experience|objective|summary|profile|certifications?|" \
            r"achievements|languages|internships?|hobbies|interests|training|courses|awards|contact|declaration)"
    if re.fullmatch(known + r"\s*:?", t, re.I):
        return True
    if t == t.upper() and re.search(r"[A-Z]", t) and not re.search(r"[.,;]$", t) and len(t.split()) <= 5:
        return True
    return bool(re.fullmatch(r"[A-Z][\w &/]{1,30}:", t))


def sections(text):
    """Split resume text into [{title, start, end, lines:[{text, start}]}]. The part before the first heading has title None
    (usually the name and contact block)."""
    out, cur, at = [], {"title": None, "start": 0, "end": 0, "lines": []}, 0
    for raw in (text or "").split("\n"):
        if _is_head(raw):
            if cur["lines"] or cur["title"]:
                out.append(cur)
            cur = {"title": raw.strip().rstrip(":").strip(), "start": at, "end": at + len(raw), "lines": []}
        elif raw.strip():
            cur["lines"].append({"text": raw, "start": at})
        cur["end"] = at + len(raw)
        at += len(raw) + 1
    if cur["lines"] or cur["title"]:
        out.append(cur)
    return out


def _band(level, conf):
    if level is None:
        return None
    d = BAND.get(conf or "low", 1)
    return [max(0, level - d), min(4, level + d)]


def _names(uids):
    uids = [u for u in set(uids) if u]
    if not uids:
        return {}
    with db.conn() as c:
        q = ("SELECT u.id, COALESCE(m.display_name, u.handle) AS nm FROM users u LEFT JOIN org_members m ON m.user_id=u.id "
             "WHERE u.id IN (" + ",".join("?" * len(uids)) + ")")
        return {r["id"]: r["nm"] for r in c.execute(q, tuple(uids))}


def _member_name(cx):
    return cx.get("name") or cx.get("handle")


def _can_judge(cx):
    if cx.get("team_role") == "interviewer":
        raise core.Forbidden("Interviewers cannot change scores")


def _is_dt(s):
    return core._dt(s)


# ---------------------------------------------------------------- resume
def _links(snap, lid, blind):
    """Links found in the resume the candidate applied with, each with what our checks found. Names hidden while blind."""
    cl = db.loads((snap or {}).get("claims_json")) or {}
    projs = claims.list_projects(lid)
    out = []
    for r in cl.get("repos") or []:
        p = next((x for x in projs if r.lower() in (x.get("url") or "").lower()), None)
        rep = (p or {}).get("report") or {}
        out.append({"kind": "github", "label": None if blind else "github.com/" + r, "checked": bool(p),
                    "band": rep.get("band"), "score": rep.get("score"), "status": (p or {}).get("status")})
    for u in cl.get("links") or []:
        p = next((x for x in projs if (x.get("url") or "").rstrip("/") == u.rstrip("/")), None)
        rep = (p or {}).get("report") or {}
        kind = "certificate" if p and p.get("source") == "proof" else "profile" if re.search(r"linkedin|github\.com/[^/]+/?$|twitter|x\.com|instagram", u, re.I) \
            else "project" if p else "other"
        out.append({"kind": kind, "label": None if blind else u, "checked": bool(p), "band": rep.get("band"), "score": rep.get("score"),
                    "status": (p or {}).get("status")})
    return out


def resume_block(aid, lid, blind, scrub, pmap, cycle=None):
    snap = _snap_row(aid, cycle)
    res = jobs._screen_resume(lid, aid)
    if snap and cycle:
        res = {**res, "text": snap["resume_text"] or "", "claims": (db.loads(snap["claims_json"]) or {}).get("claims", []), "at": snap["at"]}
    text = scrub(res.get("text", ""))
    cs = jobs.claims_status_of(res, lid)
    cmap = {c["skill_id"]: c for c in cs}
    rv = jobs._resume_view({**res, "text": res.get("text", "")}, cs, blind, scrub, pmap)
    with db.conn() as c:
        cycles = [dict(r) for r in c.execute("SELECT cycle, at FROM app_snapshots WHERE app_id=? ORDER BY cycle, id", (aid,))]
        later = [{"id": r["id"], "at": r["created_at"]} for r in c.execute(
            "SELECT id, created_at FROM resumes WHERE learner_id=? AND created_at>? ORDER BY id", (lid, res.get("at") or "9"))]
        removed = not c.execute("SELECT 1 FROM resumes WHERE learner_id=?", (lid,)).fetchone()
    claims_ = rv["claims"]
    return {"text": text, "snapshot_at": res.get("at"), "snapshot": bool(snap), "cycle": (snap or {}).get("cycle") or 1,
            "cycles": [{"cycle": x["cycle"], "at": x["at"]} for x in cycles], "redacted": blind,
            "sections": sections(text), "marks": jobs._marks(text, cmap), "claims": claims_,
            "summary": {"proven": sum(1 for x in claims_ if x["status"] == "proven"), "below": sum(1 for x in claims_ if x["status"] == "below_claim"),
                        "untested": sum(1 for x in claims_ if x["status"] == "unproven"), "total": len(claims_)},
            "links": _links(snap, lid, blind), "cert_mentions": [scrub(x) for x in _cert_mentions(res.get("text", ""))],
            "later_versions": later, "removed": removed, "source": (snap or {}).get("source") or "feed",
            "knockouts": db.loads((snap or {}).get("knockout_json")) or {}}


def _cert_mentions(text):
    try:
        from .. import proof
        return proof.cert_mentions(text)
    except Exception:
        return []


# ---------------------------------------------------------------- proof
def _evidence_counts(lid):
    with db.conn() as c:
        return {r["skill_id"]: {"n": r["n"], "last": r["last"]} for r in c.execute(
            "SELECT skill_id, COUNT(*) AS n, MAX(created_at) AS last FROM evidence WHERE learner_id=? GROUP BY skill_id", (lid,))}


def _votes(aid, me):
    out = {}
    with db.conn() as c:
        for r in c.execute("SELECT target, vote, by_user FROM score_votes WHERE app_id=? ORDER BY id", (aid,)):
            v = out.setdefault(r["target"], {"agree": 0, "disagree": 0, "mine": None, "_by": {}})
            v["_by"][r["by_user"]] = r["vote"]
    for v in out.values():
        by = v.pop("_by")
        v["agree"] = sum(1 for x in by.values() if x == "agree")
        v["disagree"] = sum(1 for x in by.values() if x == "disagree")
        v["mine"] = by.get(me)
    return out


def _overrides(aid):
    with db.conn() as c:
        rows = [dict(r) for r in c.execute("SELECT * FROM score_overrides WHERE app_id=? ORDER BY id", (aid,))]
    nm = _names([r["by_user"] for r in rows])
    return [{"id": r["id"], "target": r["target"], "from": r["from_value"], "to": r["to_value"], "reason": r["reason"],
             "by": nm.get(r["by_user"]), "at": r["at"], "active": bool(r["active"])} for r in rows]


def proof_block(row, eff, dskills, lid, cx):
    rep = row.get("report") or {}
    w = core.job_spec(row["job_id"])["weights"]
    comps = []
    for k in COMPONENTS:
        part = eff.get(k) or {}
        sc = part.get("score") or 0
        og = part.get("original_score")
        comps.append({"key": k, "score": sc, "original": og if og is not None and og != sc else None, "weight": w.get(k, 0),
                      "points": round(sc * w.get(k, 0) / 100, 1), "adjusted": bool(part.get("adjusted")) or (og is not None and og != sc)})
    ev = _evidence_counts(lid)
    why = {s["skill_id"]: s for s in dskills}
    rows = (eff.get("skills") or {}).get("rows") or []
    wsum = sum(x.get("weight") or 3 for x in rows) or 1
    skills = []
    for x in rows:
        d = why.get(x["skill_id"]) or {}
        conf = d.get("confidence")
        lv = x.get("proven_level")
        skills.append({"skill_id": x["skill_id"], "name": x.get("name"), "min_level": x.get("min_level"), "weight": x.get("weight") or 3,
                       "share": round(100 * (x.get("weight") or 3) / wsum), "must": bool(x.get("must")), "level": lv,
                       "original_level": x.get("original_level") if x.get("adjusted") else None, "adjusted": bool(x.get("adjusted")),
                       "status": x.get("status"), "claimed": x.get("claimed"), "claimed_level": d.get("claimed_level"),
                       "confidence": conf, "band": _band(lv, conf), "last_at": (ev.get(x["skill_id"]) or {}).get("last"),
                       "attempts": (ev.get(x["skill_id"]) or {}).get("n", 0), "fix": x.get("fix"),
                       "points": round((1 if x.get("status") == "met" else ((lv or 0) / max(1, x.get("min_level") or 1) * .7)) * 100, 0),
                       "evidence": [{**e, "kind": KIND.get(e["source"], "challenge")} for e in d.get("why", [])]})
    with db.conn() as c:
        reqs = [dict(r) for r in c.execute("SELECT id, skill_id, kind, status, at FROM proof_requests WHERE app_id=? ORDER BY id DESC", (row["id"],))]
    return {"score": eff.get("proof_score"), "original": eff.get("original_proof_score") if eff.get("adjusted") else None,
            "components": comps, "skills": skills, "recommendation": rep.get("recommendation"), "why": rep.get("why", []),
            "next_steps": rep.get("next_steps", []), "must": rep.get("must"), "steps": rep.get("steps", []),
            "stamp": {"rubric": RUBRIC, "screened_at": rep.get("at")}, "adjusted": eff.get("adjusted", []),
            "overrides": _overrides(row["id"]), "votes": _votes(row["id"], cx["user_id"]),
            "requests": [{**r, "skill": core.skill_name(r["skill_id"]) if r["skill_id"] else None} for r in reqs],
            "formula": "Proof = skills x {s}% + projects x {p}% + certificates x {c}% + interview x {i}%".format(
                s=w.get("skills"), p=w.get("projects"), c=w.get("certificates"), i=w.get("interview"))}


# ---------------------------------------------------------------- interview
def interview_block(row, lite, scrub, lid):
    rep = row.get("report") or {}
    iv = rep.get("interview") or {}
    out = {"invited": lite["interview"]["invited"], "done": bool(iv.get("done")), "score": iv.get("score") if iv.get("done") else None,
           "risk": iv.get("risk"), "for_this_job": iv.get("for_this_job"), "chapters": [], "categories": [], "markers": []}
    with db.conn() as c:
        e = c.execute("SELECT at FROM app_events WHERE app_id=? AND to_stage='interview' ORDER BY at DESC", (row["id"],)).fetchone()
    out["invited_at"] = e["at"] if e else None
    if not iv.get("done") or not iv.get("interview_id"):
        return out
    from .. import interview as ivm
    try:
        _, st = ivm._load(iv["interview_id"])
        t = ivm.transcript(iv["interview_id"])
    except Exception:
        return out
    names = {sid: s["name"] for sid, s in data.skills().items()}
    plan = {p["task_id"]: p for p in t.get("plan") or []}
    ts = st.get("task_scores") or {}
    chapters, order = {}, []
    for i, x in enumerate(t.get("turns") or []):
        tid = x.get("task_id") or f"T{i}"
        if tid not in chapters:
            task = ivm._task(st, tid) if tid in ((st.get("dyn") or {}) | ivm.items.TASKS) else {}
            title = task.get("title") or ", ".join(names.get(s, s) for s in task.get("skills") or []) or tid
            p = plan.get(tid) or {}
            chapters[tid] = {"task_id": tid, "title": title, "cat": p.get("cat") or ivm._cat(st, tid), "why": p.get("why") or task.get("why"),
                             "score": (ts.get(tid) or {}).get("score"), "reason": (ts.get(tid) or {}).get("reason"), "turns": []}
            order.append(tid)
        chapters[tid]["turns"].append({"i": i, "q": x.get("question"), "a": scrub(x.get("answer")), "score": x.get("score"), "kind": x.get("kind"),
                                       "criteria": x.get("criteria") or {}, "reason": x.get("reason") or "",
                                       "quotes": [scrub(q) for q in (x.get("quotes") or [])][:3], "move": x.get("move"), "why": x.get("why"),
                                       "mode": x.get("mode"), "seconds": round((x.get("ms") or 0) / 1000)})
    for ch in chapters.values():
        if ch["score"] is None and ch["turns"]:
            ch["score"] = ch["turns"][-1]["score"]
    g = ivm.proctor_grade(t.get("integrity") or {}) or {}
    secs = sum(tt["seconds"] for ch in chapters.values() for tt in ch["turns"])
    modes = {tt["mode"] for ch in chapters.values() for tt in ch["turns"] if tt["mode"]}
    with db.conn() as c:
        ir = c.execute("SELECT created_at FROM interviews WHERE id=?", (iv["interview_id"],)).fetchone()
    out.update({"chapters": [chapters[k] for k in order], "categories": t.get("categories") or [], "lang": t.get("lang"),
                "mode": "voice" if "voice" in modes else "text", "minutes": round(secs / 60) if secs else None, "at": ir["created_at"] if ir else None,
                "avg": iv.get("avg"), "recorded": bool(t.get("integrity")),
                "markers": [{"key": k, "label": lab, "value": g[k], "severity": PROCTOR_SEVERITY.get(k, "low")}
                            for k, lab in jobs.PROCTOR_LABEL.items() if g.get(k)]})
    return out


# ---------------------------------------------------------------- trust and flags
def _identity_flag(lid):
    try:
        s = identity.summary(lid)
    except Exception:
        return None, None
    f = None
    if s.get("flags"):
        f = {"key": "id:face", "label": "Face check did not match the enrolled face", "value": s["flags"], "severity": "medium"}
    return s, f


def flags_block(row, lid):
    out = core.flags(row)
    s, f = _identity_flag(lid)
    with db.conn() as c:
        hist = [dict(r) for r in c.execute("SELECT flag_key, status, note, by_user, at FROM flag_reviews WHERE app_id=? ORDER BY id", (row["id"],))]
    if f:
        last = [h for h in hist if h["flag_key"] == "id:face"]
        f["status"] = last[-1]["status"] if last else "unreviewed"
        f["note"] = last[-1]["note"] if last else None
        out.append(f)
    nm = _names([h["by_user"] for h in hist])
    for x in out:
        x["reviews"] = [{"status": h["status"], "note": h["note"], "by": nm.get(h["by_user"]), "at": h["at"]} for h in hist if h["flag_key"] == x["key"]]
    return out, s


def trust_block(row, lid, iv):
    s_flags, ident = flags_block(row, lid)
    sess = None
    if iv.get("done") and (row.get("report") or {}).get("interview", {}).get("interview_id"):
        try:
            sess = identity.session_summary(lid, row["report"]["interview"]["interview_id"])
        except Exception:
            sess = None
    with db.conn() as c:
        L = c.execute("SELECT device, connectivity FROM learners WHERE id=?", (lid,)).fetchone()
    prof = profile.build(lid)
    return {"score": (row.get("report") or {}).get("trust"), "flags": s_flags,
            "identity": {"enrolled": bool((ident or {}).get("identity_checked")), "checks": (ident or {}).get("checks", 0),
                         "flags": (ident or {}).get("flags", 0), "no_face": (ident or {}).get("no_face", 0),
                         "last_check_at": (ident or {}).get("last_check_at"), "session": sess},
            "proctor": iv.get("markers") or [], "proctor_recorded": iv.get("recorded"),
            "challenge": prof.get("integrity") or {},
            "device": {"device": (L["device"] if L else None), "connectivity": (L["connectivity"] if L else None)}}


# ---------------------------------------------------------------- growth
def growth_block(d_growth, applied_at, lid):
    g = d_growth
    since = []
    if g and g.get("job_skills"):
        pts = g["job_skills"]["points"]
        before = [p for p in pts if (p["at"] or "") <= (applied_at or "")]
        base = (before[-1] if before else pts[0])["levels"] if pts else {}
        now = pts[-1]["levels"] if pts else {}
        names = {s["skill_id"]: s["skill"] for s in g["job_skills"]["skills"]}
        since = [{"skill_id": k, "skill": names.get(k, k), "from": base.get(k), "to": v} for k, v in sorted(now.items())
                 if (base.get(k) or 0) < (v or 0)]
    with db.conn() as c:
        act = {r["kind"]: {"n": r["n"], "minutes": r["m"] or 0} for r in c.execute(
            "SELECT kind, COUNT(*) AS n, SUM(minutes) AS m FROM progress WHERE learner_id=? AND created_at>=? GROUP BY kind",
            (lid, applied_at or "0"))}
    return {"chart": g, "since_applying": since, "activity": act}


# ---------------------------------------------------------------- credential (verified on the server, verdict only)
def credential_block(lid):
    cid = credential.latest_id(lid)
    if not cid:
        return {"present": False}
    cred = credential.get(cid) or {}
    v = credential.verify(cred)
    sk = (cred.get("credentialSubject") or {}).get("skills") or []
    return {"present": True, "valid": v["valid"], "checks": v["checks"], "issued_at": cred.get("validFrom"), "valid_until": cred.get("validUntil"),
            "skills": [{"skill": s.get("skill"), "level": s.get("level")} for s in sk][:12], "chain": len(credential.chain(cid))}


def _subject_of(lid):
    import hashlib
    return "urn:proofpath:learner:" + hashlib.sha256(lid.encode()).hexdigest()[:16]


# ---------------------------------------------------------------- the dossier
def _nav(row):
    with db.conn() as c:
        xs = [(r["id"], (db.loads(r["report_json"]) or {}).get("proof_score") or 0) for r in
              c.execute("SELECT id, report_json FROM applications WHERE job_id=?", (row["job_id"],))]
    ids = [x[0] for x in sorted(xs, key=lambda x: (-x[1], x[0]))]
    i = ids.index(row["id"]) if row["id"] in ids else 0
    return {"prev": ids[i - 1] if i > 0 else None, "next": ids[i + 1] if i + 1 < len(ids) else None, "pos": i + 1, "of": len(ids)}


def build(aid, cx, cycle=None):
    row = core.can_app(cx, aid)
    moved = False
    if row["stage"] == "applied" and "review" in core.allowed(row, "recruiter", cx):   # first open by a recruiter: a person is reviewing
        core.transition(cx, aid, "review", note="Opened the application")
        moved = True
    d = core.guard(jobs.dossier, aid, cx)
    row = core.app_row(aid)
    lid = row["learner_id"]
    blind = not core.is_revealed(aid)
    res = jobs._screen_resume(lid, aid)
    scrub = _scrubber(lid, blind, res)
    lite = core.recruiter_view(row, cx)
    eff = core.effective_report(row)
    pmap = {s["skill_id"]: s for s in profile.build(lid)["skills"]}
    iv = interview_block(row, lite, scrub, lid)
    job = d["job"]
    out = {"app": lite, "moved_to_review": moved,
           "job": {k: job.get(k) for k in ("id", "title", "org", "location", "status", "role_id")},
           "blind": blind, "hidden_fields": HIDDEN_FIELDS if blind else [], "name": d.get("name") if not blind else None,
           "rank": d["rank"], "nav": _nav(row),
           "resume": resume_block(aid, lid, blind, scrub, pmap, cycle),
           "proof": proof_block(row, eff, d["skills"], lid, cx),
           "projects": d["projects"], "certificates": d["certificates"],
           "interview": iv, "trust": trust_block(row, lid, iv),
           "growth": growth_block(d.get("growth"), row.get("created_at"), lid),
           "credential": credential_block(lid), "ats": d["ats"],
           "can": {"judge": cx.get("team_role") != "interviewer", "move": core.can_move(cx),
                   "reveal": cx.get("team_role") != "interviewer" and row["stage"] in core.REVEAL_FROM and blind,
                   "admin": core.is_admin(cx)}}
    return out


@router.get("/apps/{aid}")
def get_dossier(aid: str, cycle: int | None = None, cx=Depends(core.member)):
    return build(aid, cx, cycle)


@router.get("/apps/{aid}/resume/{rid}")
def later_resume(aid: str, rid: int, cx=Depends(core.member)):
    """A resume uploaded after applying: shown for context only, never used for this application's scores."""
    row = core.can_app(cx, aid)
    lid = row["learner_id"]
    with db.conn() as c:
        r = c.execute("SELECT id, text, created_at FROM resumes WHERE id=? AND learner_id=?", (rid, lid)).fetchone()
    if not r:
        raise core.NotFound("resume not found")
    blind = not core.is_revealed(aid)
    scrub = _scrubber(lid, blind, jobs._screen_resume(lid, aid), r["text"])
    text = scrub(r["text"])
    return {"id": r["id"], "at": r["created_at"], "text": text, "sections": sections(text), "redacted": blind}


@router.get("/apps/{aid}/resume.txt", response_class=PlainTextResponse)
def resume_txt(aid: str, cx=Depends(core.member)):
    row = core.can_app(cx, aid)
    lid = row["learner_id"]
    blind = not core.is_revealed(aid)
    res = jobs._screen_resume(lid, aid)
    text = _scrubber(lid, blind, res)(res.get("text", ""))
    core.audit(cx, "app.export", job_id=row["job_id"], app_id=aid, detail={"what": "resume.txt", "blind": blind})
    return PlainTextResponse(text, headers={"Content-Disposition": f'attachment; filename="resume-{lite_alias(row)}.txt"'})


def lite_alias(row):
    return core.alias(row["org_id"], row["learner_id"]) if not core.is_revealed(row["id"]) else row["id"]


# ---------------------------------------------------------------- overrides and votes (5.19)
def _current_value(row, target):
    rep = core.effective_report(row)
    if target.startswith("skill:"):
        x = next((x for x in (rep.get("skills") or {}).get("rows") or [] if x["skill_id"] == target[6:]), None)
        if not x:
            raise core.Bad("This job does not ask for that skill")
        return x.get("proven_level"), (0, 4)
    if target.startswith("component:"):
        k = target[10:]
        if k not in COMPONENTS:
            raise core.Bad("Unknown score part")
        return (rep.get(k) or {}).get("score"), (0, 100)
    if target.startswith("interview:turn:"):
        iv = rep.get("interview") or {}
        if not iv.get("done") or not iv.get("interview_id"):
            raise core.Bad("No interview to adjust")
        from .. import interview as ivm
        turns = ivm.transcript(iv["interview_id"]).get("turns") or []
        try:
            i = int(target.rsplit(":", 1)[1])
            return turns[i]["score"], (0, 4)
        except (ValueError, IndexError):
            raise core.Bad("No such interview answer")
    raise core.Bad("Unknown target")


class OverrideIn(BaseModel):
    target: str = Field(max_length=60)
    to_value: float
    reason: str = Field(default="", max_length=400)


@router.post("/apps/{aid}/override")
def override(aid: str, b: OverrideIn, cx=Depends(core.member)):
    row = core.can_app(cx, aid)
    _can_judge(cx)
    if len((b.reason or "").strip()) < 10:
        raise core.Bad("Say why in at least 10 characters")
    cur, (lo, hi) = _current_value(row, b.target)
    if not lo <= b.to_value <= hi:
        raise core.Bad(f"Value must be between {lo} and {hi}")
    with db.conn() as c:
        prev = c.execute("SELECT from_value FROM score_overrides WHERE app_id=? AND target=? AND active=1 ORDER BY id", (aid, b.target)).fetchone()
        orig = prev["from_value"] if prev else cur   # the AI value stays the original, even after several adjustments
        c.execute("UPDATE score_overrides SET active=0 WHERE app_id=? AND target=? AND active=1", (aid, b.target))
        c.execute("INSERT INTO score_overrides(app_id,target,from_value,to_value,reason,by_user,at,active) VALUES(?,?,?,?,?,?,?,1)",
                  (aid, b.target, orig, b.to_value, b.reason.strip()[:400], cx["user_id"], core.now()))
    core.audit(cx, "app.override", job_id=row["job_id"], app_id=aid,
               detail={"target": b.target, "from": orig, "to": b.to_value, "reason": b.reason.strip()[:400]})
    return _proof_after(aid, cx)


@router.delete("/apps/{aid}/override/{oid}")
def remove_override(aid: str, oid: int, cx=Depends(core.member)):
    row = core.can_app(cx, aid)
    _can_judge(cx)
    with db.conn() as c:
        r = c.execute("SELECT * FROM score_overrides WHERE id=? AND app_id=?", (oid, aid)).fetchone()
        if not r:
            raise core.NotFound("adjustment not found")
        c.execute("UPDATE score_overrides SET active=0 WHERE id=?", (oid,))
    core.audit(cx, "app.override", job_id=row["job_id"], app_id=aid, detail={"target": r["target"], "removed": oid})
    return _proof_after(aid, cx)


def _proof_after(aid, cx):
    row = core.app_row(aid)
    eff = core.effective_report(row)
    d_sk = [{"skill_id": s["skill_id"], "confidence": None, "why": []} for s in (eff.get("skills") or {}).get("rows") or []]
    pmap = {s["skill_id"]: s for s in profile.build(row["learner_id"])["skills"]}
    for s in d_sk:
        p = pmap.get(s["skill_id"]) or {}
        s["confidence"] = p.get("confidence")
    out = proof_block(row, eff, d_sk, row["learner_id"], cx)
    out.pop("skills", None)   # evidence is unchanged; callers merge levels from `levels`
    out["levels"] = {x["skill_id"]: {"level": x.get("proven_level"), "original": x.get("original_level"), "adjusted": bool(x.get("adjusted")),
                                     "status": x.get("status")} for x in (eff.get("skills") or {}).get("rows") or []}
    return out


class VoteIn(BaseModel):
    target: str = Field(max_length=60)
    vote: str


@router.post("/apps/{aid}/vote")
def vote(aid: str, b: VoteIn, cx=Depends(core.member)):
    row = core.can_app(cx, aid)
    if b.vote not in VOTES and b.vote != "none":
        raise core.Bad("vote is agree or disagree")
    _current_value(row, b.target)
    with db.conn() as c:
        c.execute("DELETE FROM score_votes WHERE app_id=? AND target=? AND by_user=?", (aid, b.target, cx["user_id"]))
        if b.vote != "none":
            c.execute("INSERT INTO score_votes(app_id,target,vote,by_user,at) VALUES(?,?,?,?,?)", (aid, b.target, b.vote, cx["user_id"], core.now()))
    core.audit(cx, "app.vote", job_id=row["job_id"], app_id=aid, detail={"target": b.target, "vote": b.vote})
    return {"ok": True, "votes": _votes(aid, cx["user_id"]).get(b.target) or {"agree": 0, "disagree": 0, "mine": None}}


# ---------------------------------------------------------------- flags (5.18: flags never decide)
class FlagIn(BaseModel):
    status: str
    note: str = Field(default="", max_length=500)


@router.post("/apps/{aid}/flags/{key}")
def review_flag(aid: str, key: str, b: FlagIn, cx=Depends(core.member)):
    row = core.can_app(cx, aid)
    _can_judge(cx)
    if b.status not in FLAG_STATUS:
        raise core.Bad("status is cleared, confirmed or asked")
    lid = row["learner_id"]
    fl, _ = flags_block(row, lid)
    if key not in {f["key"] for f in fl}:
        raise core.NotFound("No such flag on this application")
    note = (b.note or "").strip()
    if b.status == "confirmed" and len(note) < 5:
        raise core.Bad("Write what you checked before confirming a flag")
    at = core.now()
    with db.conn() as c:
        c.execute("INSERT INTO flag_reviews(app_id,flag_key,status,note,by_user,at) VALUES(?,?,?,?,?,?)", (aid, key, b.status, note[:500], cx["user_id"], at))
    core.audit(cx, "app.flag_review", job_id=row["job_id"], app_id=aid, detail={"key": key, "status": b.status, "note": note[:500]})
    if b.status == "asked":
        job = core._job_brief(row["job_id"])
        what = {"iv:risk": "the AI interview", "ch:signals": "some challenge answers", "cert:reused": "a certificate you uploaded",
                "id:face": "the face check"}.get(key, "your proof")
        v = {"org": cx["org_name"], "job_title": job["title"], "what": what}
        core.notify_learner(lid, org_id=cx["org_id"], app_id=aid, job_id=row["job_id"], kind="request", template_key="integrity_explain",
                            title=f"{cx['org_name']} has a question about {what}",
                            body=f"While checking your application for {job['title']}, our system noted something about {what}. This is not a decision. "
                                 "You can reply with a short explanation, or take it again.",
                            action={"type": "reply", "ref": aid}, vars=v, sender_kind="recruiter", sender_id=cx["user_id"], at=at)
    return {"flags": flags_block(core.app_row(aid), lid)[0]}


# ---------------------------------------------------------------- proof requests
class ProofReqIn(BaseModel):
    skill_id: str | None = None
    kind: str = "challenge"


@router.post("/apps/{aid}/proof-request")
def proof_request(aid: str, b: ProofReqIn, cx=Depends(core.member)):
    row = core.can_app(cx, aid)
    _can_judge(cx)
    if b.kind not in PROOF_KINDS:
        raise core.Bad("kind is challenge, project or interview_retake")
    if b.kind == "challenge" and not b.skill_id:
        raise core.Bad("Pick the skill to prove")
    if b.skill_id and b.skill_id not in data.skills():
        raise core.Bad("Unknown skill")
    with db.conn() as c:
        ex = c.execute("SELECT id, at FROM proof_requests WHERE app_id=? AND kind=? AND COALESCE(skill_id,'')=? AND status='open'",
                       (aid, b.kind, b.skill_id or "")).fetchone()
    if ex:
        return {"id": ex["id"], "status": "open", "already": True, "at": ex["at"]}
    at = core.now()
    with db.conn() as c:
        cur = c.execute("INSERT INTO proof_requests(app_id,skill_id,kind,status,by_user,at,done_at) VALUES(?,?,?,?,?,?,?)" + (" RETURNING id" if db.is_pg() else ""),
                        (aid, b.skill_id, b.kind, "open", cx["user_id"], at, None))
        rid = cur.fetchone()["id"] if db.is_pg() else cur.lastrowid
    job = core._job_brief(row["job_id"])
    sk = core.skill_name(b.skill_id) if b.skill_id else None
    need = next((x.get("min_level") for x in ((row.get("report") or {}).get("skills") or {}).get("rows", []) if x["skill_id"] == b.skill_id), None)
    if b.kind == "interview_retake":
        title, body, act = (f"{cx['org_name']} offers you a new AI interview", f"You can take the AI interview for {job['title']} again.",
                            {"type": "start_interview", "ref": aid})
    elif b.kind == "project":
        title, body, act = (f"{cx['org_name']} asks for a project", f"Add a project for {job['title']} and explain your code in 3 questions.",
                            {"type": "prove", "ref": "project"})
    else:
        title, body, act = (f"{cx['org_name']} asks you to prove {sk}", f"Prove {sk}" + (f" at level {need}" if need else "") +
                            f" for {job['title']}. It takes about 3 minutes.", {"type": "prove", "ref": b.skill_id})
    core.notify_learner(row["learner_id"], org_id=cx["org_id"], app_id=aid, job_id=row["job_id"], kind="request", template_key="proof_request",
                        title=title, body=body, action=act, vars={"org": cx["org_name"], "job_title": job["title"], "skill": sk, "level": need},
                        sender_kind="recruiter", sender_id=cx["user_id"], at=at)
    core.audit(cx, "app.proof_request", job_id=row["job_id"], app_id=aid, detail={"skill_id": b.skill_id, "kind": b.kind})
    return {"id": rid, "status": "open", "skill_id": b.skill_id, "kind": b.kind, "at": at}


# ---------------------------------------------------------------- credential code check
class CodeIn(BaseModel):
    code: str = Field(max_length=20)


@router.post("/apps/{aid}/check-code")
def check_code(aid: str, b: CodeIn, cx=Depends(core.member)):
    """The 9 digit code a candidate reads out: does it point to a valid credential, and is it this applicant's?
    Never returns the name on the credential."""
    row = core.can_app(cx, aid)
    try:
        cred = credential.by_code(b.code)
    except KeyError:
        return {"found": False, "match": False, "valid": False, "checks": []}
    v = credential.verify(cred)
    match = (cred.get("credentialSubject") or {}).get("id") == _subject_of(row["learner_id"])
    return {"found": True, "match": match, "valid": v["valid"], "checks": v["checks"] if match else [],
            "issued_at": cred.get("validFrom") if match else None}


# ---------------------------------------------------------------- compare (3.7)
def _overlap(a, b):
    return a is not None and b is not None and a[0] <= b[1] and b[0] <= a[1]


def _growth_8w(lid, skill_ids):
    from .. import recruiter
    try:
        g = recruiter.growth(lid, skill_ids)
    except Exception:
        return None
    pts = g.get("points") or []
    if not pts:
        return None
    cut = (datetime.now(timezone.utc) - timedelta(weeks=8)).isoformat()
    old = [p for p in pts if (p["at"] or "") <= cut]
    base = old[-1]["total"] if old else pts[0]["total"]
    return pts[-1]["total"] - base


def _row_meta(key, label, vals, ids, kind="num", bands=None, higher=True):
    """vals: {id: value}. "best" marks everyone at the top who is not meaningfully below it (proof within 5 points,
    skill bands that overlap the top band). Nobody is marked when nobody is meaningfully behind. kind "info": no marks."""
    have = {i: v for i, v in vals.items() if v is not None}
    if kind == "info" or len(have) < 2:
        return {"key": key, "label": label, "no_diff": False, "best": []}
    top = max(have.values()) if higher else min(have.values())
    leaders = [i for i in ids if have.get(i) == top]
    if kind == "proof":
        best = [i for i in ids if i in have and abs(top - have[i]) <= 5]
    elif kind == "band" and bands:
        best = [i for i in ids if i in have and (i in leaders or any(_overlap(bands.get(l), bands.get(i)) for l in leaders))]
    else:
        best = leaders
    rest = [i for i in ids if i in have and i not in best]
    if not rest:
        return {"key": key, "label": label, "no_diff": True, "best": []}
    return {"key": key, "label": label, "no_diff": False, "best": best}


@router.get("/compare")
def compare(ids: str = Query(...), cx=Depends(core.member)):
    xs = [x for x in dict.fromkeys(i.strip() for i in ids.split(",")) if x]
    if not 2 <= len(xs) <= 4:
        raise core.Bad("Pick 2 to 4 applicants to compare")
    rows = [core.can_app(cx, i) for i in xs]
    if len({r["job_id"] for r in rows}) > 1:
        raise core.Bad("Compare applicants of one job at a time")
    jid = rows[0]["job_id"]
    job = jobs.get_job(jid)
    spec = core.job_spec(jid)
    lites = {x["id"]: x for x in core.recruiter_list(rows, cx)}
    jskills = job["skills"]
    cols = []
    for r in rows:
        lid = r["learner_id"]
        eff = core.effective_report(r)
        conf = {s["skill_id"]: s["confidence"] for s in profile.build(lid)["skills"]}
        srow = {x["skill_id"]: x for x in (eff.get("skills") or {}).get("rows") or []}
        iv = eff.get("interview") or {}
        cats = []
        if iv.get("done") and iv.get("interview_id"):
            try:
                from .. import interview as ivm
                cats = ivm.transcript(iv["interview_id"]).get("categories") or []
            except Exception:
                cats = []
        items = (eff.get("projects") or {}).get("items") or []
        best = max(items, key=lambda x: x.get("score") or 0) if items else None
        snap = core.snapshot(r["id"]) or {}
        cols.append({**lites[r["id"]], "proof_effective": eff.get("proof_score"),
                     "components": {k: (eff.get(k) or {}).get("score") or 0 for k in COMPONENTS},
                     "skills": {s["skill_id"]: {"level": (srow.get(s["skill_id"]) or {}).get("proven_level"), "need": s["min_level"],
                                                "conf": conf.get(s["skill_id"]),
                                                "band": _band((srow.get(s["skill_id"]) or {}).get("proven_level"), conf.get(s["skill_id"]))}
                                for s in jskills},
                     "interview_categories": cats,
                     "project": {"band": best.get("band"), "score": best.get("score"), "defense": best.get("defense")} if best else None,
                     "growth_8w": _growth_8w(lid, [s["skill_id"] for s in jskills]),
                     "knockouts": snap.get("knockouts") or {}})
    order = [c["id"] for c in cols]
    meta = [_row_meta("proof", "Proof score", {c["id"]: c["proof_effective"] for c in cols}, order, "proof"),
            _row_meta("trust", "Trust score", {c["id"]: (c["trust"] or {}).get("score") for c in cols}, order)]
    for s in jskills:
        meta.append(_row_meta("skill:" + s["skill_id"], s["name"], {c["id"]: c["skills"][s["skill_id"]]["level"] for c in cols}, order, "band",
                              {c["id"]: c["skills"][s["skill_id"]]["band"] for c in cols}))
    meta += [_row_meta("interview", "AI interview", {c["id"]: c["interview"]["score"] for c in cols}, order),
             _row_meta("project", "Best project", {c["id"]: (c["project"] or {}).get("score") for c in cols}, order),
             _row_meta("growth", "Growth in 8 weeks", {c["id"]: c["growth_8w"] for c in cols}, order),
             _row_meta("must", "Must-haves met", {c["id"]: c["must_met"] if c["must_total"] else None for c in cols}, order),
             _row_meta("days", "Days in stage", {c["id"]: c["days_in_stage"] for c in cols}, order, "info")]
    ranked = sorted(cols, key=lambda c: -(c["proof_effective"] or 0))
    banner = None
    if len(ranked) >= 2 and abs((ranked[0]["proof_effective"] or 0) - (ranked[1]["proof_effective"] or 0)) <= 5:
        a, b_ = ranked[0]["alias"] if not ranked[0]["revealed"] else ranked[0]["name"], ranked[1]["alias"] if not ranked[1]["revealed"] else ranked[1]["name"]
        banner = {"kind": "proof_tie", "a": a, "b": b_,
                  "text": f"{a} and {b_} are not meaningfully different on proof. Decide on the interview and scorecards."}
    return {"job": {"id": jid, "title": job["title"], "status": spec["status"], "skills": [{"skill_id": s["skill_id"], "name": s["name"],
                                                                                          "min_level": s["min_level"], "weight": s.get("weight") or 3,
                                                                                          "must": bool(s.get("must"))} for s in jskills]},
            "weights": spec["weights"], "can_weights": core._job_admin(cx, rows[0], spec), "columns": cols, "rows_meta": meta, "banner": banner,
            "rule": "Skill levels differ only when their bands do not overlap (low confidence +/- 1 level, medium +/- 0.5, high exact). "
                    "Proof scores within 5 points are not meaningfully different."}


# ---------------------------------------------------------------- demo seed (3 overrides, 10 votes, 2 flag reviews)
def seed_demo(ctx):
    cx = (ctx.get("cx") or {}).get("rao")
    if not cx:
        return
    jid = (ctx.get("jobs") or {}).get("J01")
    apps = ctx.get("apps") or {}
    with db.conn() as c:
        rows = [dict(r) for r in c.execute("SELECT id, report_json FROM applications WHERE job_id=?", (jid,))] if jid else []
    for r in rows:
        r["report"] = db.loads(r.pop("report_json")) or {}
    rows.sort(key=lambda r: -(r["report"].get("proof_score") or 0))
    ago = ctx.get("ago") or (lambda d, h=0, m=0: core.now())
    people = [cx, (ctx.get("cx") or {}).get("divya") or cx]
    top = apps.get("top") or (rows[0]["id"] if rows else None)
    second = apps.get("second") or (rows[1]["id"] if len(rows) > 1 else None)
    stuffer = apps.get("stuffer")

    def ov(aid, target, to, reason, who, days):
        if not aid:
            return
        try:
            row = core.app_row(aid)
            cur, _ = _current_value(row, target)
        except Exception:
            return
        if cur is None and not target.startswith("skill:"):
            return
        with db.conn() as c:
            c.execute("INSERT INTO score_overrides(app_id,target,from_value,to_value,reason,by_user,at,active) VALUES(?,?,?,?,?,?,?,1)",
                      (aid, target, cur, to, reason, who["user_id"], ago(days)))
        core.audit(who, "app.override", job_id=row["job_id"], app_id=aid, detail={"target": target, "from": cur, "to": to, "reason": reason},
                   at=ago(days))

    def skill_of(aid, want_met):
        if not aid:
            return None
        rows_ = (core.app_row(aid)["report"].get("skills") or {}).get("rows") or []
        x = next((x for x in rows_ if (x.get("status") == "met") == want_met), None)
        return x

    s = skill_of(top, False)
    if s:
        ov(top, "skill:" + s["skill_id"], min(4, s.get("min_level") or 2),
           f"Walked through a working {s['name']} example in the phone screen; the level the job needs is shown.", cx, 3)
    ov(second, "component:projects", 70, "Project is a team repo; the candidate showed their own module in a screen share.", people[1], 2)
    ov(top, "interview:turn:0", 3, "Answer named the exact cause and the test that checked it; worth a 3 on our rubric.", cx, 2)

    votes = [(top, "component:skills", "agree", 0), (top, "component:skills", "agree", 1), (top, "component:interview", "agree", 0),
             (top, "interview:turn:1", "agree", 1), (second, "component:skills", "disagree", 0), (second, "component:interview", "agree", 1),
             (stuffer, "component:skills", "agree", 0), (stuffer, "component:projects", "agree", 1), (second, "interview:turn:0", "agree", 0),
             (top, "component:projects", "agree", 1)]
    for aid, target, v, who in votes:
        if not aid:
            continue
        p = people[who]
        with db.conn() as c:
            c.execute("DELETE FROM score_votes WHERE app_id=? AND target=? AND by_user=?", (aid, target, p["user_id"]))
            c.execute("INSERT INTO score_votes(app_id,target,vote,by_user,at) VALUES(?,?,?,?,?)", (aid, target, v, p["user_id"], ago(2)))

    # flag reviews: the high-risk interview applicant is asked (still in review: flags never reject), one cleared
    flagged = []
    for r in rows:
        try:
            fl = core.flags({**r, "job_id": jid})
        except Exception:
            continue
        for f in fl:
            flagged.append((r["id"], f["key"], f.get("value")))
    asked = next((x for x in flagged if x[2] == "high"), flagged[0] if flagged else None)
    cleared = next((x for x in flagged if x is not asked and x[0] != (asked or ("",))[0]), None)
    for x, st, note in [(asked, "asked", "High proctoring risk on the AI interview. Asked the candidate to explain before deciding."),
                        (cleared, "cleared", "Checked the recording notes: the tab switches match a slow network reload. Not a concern.")]:
        if not x:
            continue
        with db.conn() as c:
            c.execute("INSERT INTO flag_reviews(app_id,flag_key,status,note,by_user,at) VALUES(?,?,?,?,?,?)", (x[0], x[1], st, note, cx["user_id"], ago(1)))
        core.audit(cx, "app.flag_review", job_id=jid, app_id=x[0], detail={"key": x[1], "status": st, "note": note}, at=ago(1))
