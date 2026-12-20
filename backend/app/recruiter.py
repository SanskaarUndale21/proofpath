"""Recruiter search by PROVEN ability, blind by default. Owner: P2.

Ranking never uses name, gender, college tier or marks.
"""
import re

from . import data, db, profile

LANGS = ["English", "Hindi", "Kannada", "Telugu", "Marathi", "Tamil"]

# phrase -> (skill_id, min_level). TODO(P2): extend for Q1..Q6 in employers/recruiter_queries.json
PHRASES = {
    "bug report": ("S16", 2), "attention to detail": ("S31", 3), "qa": ("S09", 2),
    "calm with users": ("S24", 2), "it support": ("S23", 2), "explain findings": ("S17", 2),
    "data analyst": ("S10", 2), "live sites": ("S29", 2), "web developer": ("S03", 2),
    "support associate": ("S24", 2), "junior developer": ("S32", 2),
    # extra career fields (role words -> core skill)
    "embedded trainee": ("S35", 2), "embedded engineer": ("S35", 2), "electronics test": ("S38", 2),
    "test technician": ("S38", 2), "pcb designer": ("S37", 2), "electrical maintenance": ("S40", 2),
    "maintenance electrician": ("S42", 2), "process trainee": ("S45", 2), "process engineer": ("S45", 2),
    "lab chemist": ("S47", 2), "qc chemist": ("S47", 2), "quant analyst": ("S52", 2),
    "ml engineer": ("S15", 2), "ai engineer": ("S15", 2), "machine learning": ("S15", 2),
    "accountant": ("S57", 2), "financial analyst": ("S58", 2), "banking associate": ("S61", 2),
    "bank associate": ("S61", 2), "paralegal": ("S63", 2), "legal assistant": ("S63", 2),
    "compliance associate": ("S66", 2),
}


def parse_need(text: str) -> dict:
    t = text.lower()
    reqs = {}
    for sid, s in data.skills().items():
        names = [s["name"].lower()] + [a.lower() for a in s["aliases"]]
        if any((re.search(r"\b" + re.escape(n) + r"\b", t) if n.isascii() else n in t) for n in names):
            reqs[sid] = 2
    for p, (sid, lvl) in PHRASES.items():
        if p in t:
            reqs[sid] = max(reqs.get(sid, 0), lvl)
    langs = [l for l in LANGS if l.lower() in t]
    return {"skills": [{"skill_id": k, "min_level": v} for k, v in reqs.items()], "languages": langs}


CODE_OF = {"en": "English", "hi": "Hindi", "kn": "Kannada", "te": "Telugu", "mr": "Marathi", "ta": "Tamil"}


def _wants_all_languages(text):
    """'English and Kannada' = both; 'Hindi or Kannada' = either. English is always assumed
    (the assessment is taken in English or the learner's language, results are English)."""
    t = (text or "").lower()
    return bool(re.search(r"(english|hindi|kannada|telugu|marathi|tamil)\s+and\s+"
                          r"(english|hindi|kannada|telugu|marathi|tamil)", t))


def search(need_text=None, skills=None, languages=None, blind=True, limit=20):
    """Rank learners by PROVEN level against the need. Inputs to ranking: levels + language only.
    match = mean over required skills of min(have/need, 1); ties broken by total level above the bar,
    then by learner id (stable, not by name). Learners with zero proven match are not listed."""
    parsed = parse_need(need_text) if need_text else {"skills": [], "languages": []}
    reqs = skills or parsed["skills"]
    langs = languages or parsed["languages"]
    need_all = _wants_all_languages(need_text)
    with db.conn() as c:
        learners = [dict(r) for r in c.execute("SELECT id, display_name, lang FROM learners")]
    out, evidence_seen = [], set()
    for L in learners:
        lv = profile.levels(L["id"])
        if not reqs:
            continue
        evidence_seen |= {r["skill_id"] for r in reqs if r["skill_id"] in lv}
        spoken = {"English"} | ({CODE_OF.get(L["lang"], L["lang"])} if L["lang"] else set())
        if langs:
            ok = set(langs) <= spoken if need_all else bool(set(langs) & spoken)
            if not ok:
                continue
        m = sum(min(lv.get(r["skill_id"], 0) / max(r["min_level"], 1), 1) for r in reqs) / len(reqs)
        if m <= 0:
            continue
        above = sum(max(lv.get(r["skill_id"], 0) - r["min_level"], 0) for r in reqs)
        out.append({"learner_id": L["id"], "match": round(m, 2), "_tie": above,
                    "skills": [{"skill_id": r["skill_id"], "min_level": r["min_level"],
                                "level": lv.get(r["skill_id"], 0),
                                "met": lv.get(r["skill_id"], 0) >= r["min_level"]} for r in reqs],
                    "languages": sorted(spoken - {"English"}) + ["English"],
                    "display_name": None if blind else L["display_name"]})
    out.sort(key=lambda x: (-x["match"], -x["_tie"], x["learner_id"]))
    from . import credential
    for i, o in enumerate(out[:limit]):
        h = credential.history(o["learner_id"])
        ids = [r["skill_id"] for r in reqs]
        if len(h) >= 2:
            o["growth"] = sum(h[-1]["levels"].get(s, 0) for s in ids) - sum(h[0]["levels"].get(s, 0) for s in ids)
        o["credential_id"] = credential.latest_id(o["learner_id"])
    for i, o in enumerate(out):
        o.pop("_tie")
        o["alias"] = f"Candidate {i + 1}"
    no_evidence = [r["skill_id"] for r in reqs if r["skill_id"] not in evidence_seen]
    return {"parsed": {"skills": reqs, "languages": langs}, "results": out[:limit],
            "no_proof_yet_for": no_evidence}


def candidate(lid):
    """Blind candidate view: proven skills with evidence, growth, credential, interview summary.
    No name, gender, college or marks."""
    from . import claims, credential, interview
    prof = profile.build(lid)
    with db.conn() as c:
        L = c.execute("SELECT lang, target_role FROM learners WHERE id=?", (lid,)).fetchone()
        iv = c.execute("SELECT id FROM interviews WHERE learner_id=? AND status='done' ORDER BY created_at DESC LIMIT 1",
                       (lid,)).fetchone()
    talk, proctor = None, None
    if iv:
        t = interview.transcript(iv["id"])
        proctor = t.get("integrity")
        talk = [{"question": x["question"], "answer": x["answer"], "score": x["score"], "move": x["move"]}
                for x in t["turns"]]
    from . import identity
    idn = identity.summary(lid)
    return {"learner_id": lid, "languages": sorted({CODE_OF.get(L["lang"], L["lang"]), "English"}),
            "identity_checked": idn["identity_checked"], "identity_last_check": idn["last_check_at"], "identity": idn,
            "target_role": L["target_role"], "skills": prof["skills"], "history": prof["history"],
            "integrity": prof.get("integrity", {}), "credential_id": credential.latest_id(lid), "interview": talk,
            "proctor": proctor, "projects": claims.blind_projects(lid), "growth": growth(lid),
            "claims": [{"skill": c["skill"], "claimed_level": c["claimed_level"], "proven_level": c["proven_level"], "status": c["status"]}
                       for c in claims.claims_status(lid)]}


# ---------- growth over time ----------
def growth(lid, skill_ids=None):
    """Level history from the signed credential chain (oldest first), plus today's proof if it moved since the last
    credential. Each point says what changed, so a recruiter can see how the profile grew, not just where it is."""
    from . import credential
    names = {sid: s["name"] for sid, s in data.skills().items()}
    pts = [{"at": h["at"], "levels": h["levels"], "source": "signed credential"} for h in credential.history(lid)]
    now = profile.levels(lid)
    if not pts or pts[-1]["levels"] != now:
        pts.append({"at": db.now(), "levels": now, "source": "current proof, not signed yet"})
    keep = set(skill_ids) if skill_ids else None
    out, prev = [], {}
    for p in pts:
        lv = {k: v for k, v in p["levels"].items() if keep is None or k in keep}
        ch = [{"skill_id": k, "skill": names.get(k, k), "from": prev.get(k), "to": v} for k, v in sorted(lv.items()) if prev.get(k) != v and not (prev.get(k) is None and not v)]
        out.append({"at": p["at"], "source": p["source"], "total": sum(lv.values()), "levels": lv,
                    "changes": ch if out else [], "first": not out})
        prev = lv
    skills = sorted({k for p in out for k in p["levels"]})
    return {"points": out, "skills": [{"skill_id": s, "skill": names.get(s, s), "levels": [p["levels"].get(s) for p in out]} for s in skills],
            "gain": (out[-1]["total"] - out[0]["total"]) if len(out) > 1 else 0,
            "how": "Total = sum of proven levels (0 to 4 each) over the skills shown. Points come from the learner's signed "
                   "credentials, each linked to the one before, so history cannot be rewritten."}


# ---------- discover by proven ability ----------
def discover(skills, languages=None, field=None, verified_only=False, min_growth=None, limit=30, org_id=None):
    """Structured search: skill + minimum level, optional field (learner's target role field), language, verified only.
    Blind, ranked by proof only (same match formula as search). Never college, marks, gender or name."""
    res = search(None, skills, languages, True, 200)
    with db.conn() as c:
        roles = {r["id"]: r["target_role"] for r in c.execute("SELECT id, target_role FROM learners")}
    fr = None
    if field:
        f = next((x for x in data.fields() if x["id"] == field), None)
        fr = set(f["role_ids"]) if f else set()
    out = []
    for r in res["results"]:
        if fr is not None and roles.get(r["learner_id"]) not in fr:
            continue
        if verified_only and not r.get("credential_id"):
            continue
        if min_growth is not None and (r.get("growth") or 0) < min_growth:
            continue
        r["target_role"] = roles.get(r["learner_id"])
        r["met"] = sum(1 for s in r["skills"] if s["met"])
        out.append(r)
    from .hire import core
    al = core.aliases(org_id, [r["learner_id"] for r in out[:limit]]) if org_id else {}
    total, out = len(out), out[:limit]
    for i, r in enumerate(out):
        r["code"] = r["learner_id"] = al.get(r["learner_id"], "K-?????")   # 5.2: never the raw learner id
        r["alias"] = f"Candidate {i + 1}"
    return {"results": out, "total": total, "parsed": res["parsed"], "no_proof_yet_for": res["no_proof_yet_for"],
            "how": "Match = average over the skills you asked for of min(proven level / level needed, 1). Ties: more levels above "
                   "the bar first. Only proven evidence counts. Names, colleges, marks and gender are never used."}


# ---------- institution view: a placement cell's cohort ----------
def cohort(weeks=8, lids=None, org_id=None):
    """Readiness of a placement cell's students (lids: its consenting students) against their own target role, the
    skills most often missing, growth across the cohort, and who is ready for which open job. Codes are the cell's
    aliases."""
    import datetime as dt
    from . import credential, jobs
    from .hire import core
    sk = data.skills()
    rl = data.roles()
    with db.conn() as c:
        L = [dict(r) for r in c.execute("SELECT id, target_role FROM learners ORDER BY id")]
    if lids is not None:
        keep = set(lids)
        L = [x for x in L if x["id"] in keep]
    al = core.aliases(org_id, [x["id"] for x in L]) if org_id else {}
    levels = {x["id"]: profile.levels(x["id"]) for x in L}

    def fit(lv, req):
        if not req:
            return 0, []
        miss = [r for r in req if lv.get(r["skill_id"], 0) < r["min_level"]]
        return sum(min(lv.get(r["skill_id"], 0) / max(r["min_level"], 1), 1) for r in req) / len(req), miss

    by_role, missing = {}, {}
    for x in L:
        req = (rl.get(x["target_role"]) or {}).get("required_skills", [])
        m, miss = fit(levels[x["id"]], req)
        d = by_role.setdefault(x["target_role"], {"role_id": x["target_role"], "title": (rl.get(x["target_role"]) or {}).get("title", x["target_role"]),
                                                  "learners": 0, "ready": 0, "near": 0, "fit_sum": 0})
        d["learners"] += 1
        d["fit_sum"] += m
        d["ready"] += not miss
        d["near"] += len(miss) == 1
        for r in miss:
            mm = missing.setdefault(r["skill_id"], {"skill_id": r["skill_id"], "skill": sk.get(r["skill_id"], {}).get("name", r["skill_id"]), "learners": 0, "roles": set()})
            mm["learners"] += 1
            mm["roles"].add(d["title"])
    roles_out = sorted(({**{k: v for k, v in d.items() if k != "fit_sum"}, "readiness": round(100 * d["fit_sum"] / d["learners"])}
                        for d in by_role.values()), key=lambda d: -d["learners"])
    miss_out = sorted(({**m, "roles": sorted(m["roles"])[:3], "share": round(100 * m["learners"] / max(1, len(L)))} for m in missing.values()),
                      key=lambda m: -m["learners"])[:10]

    # growth: average total level per week, from each learner's signed history (latest credential as of that week)
    hist = {x["id"]: credential.history(x["id"]) for x in L}
    today = dt.datetime.now(dt.timezone.utc).date()
    series = []
    for w in range(weeks - 1, -1, -1):
        end = (today - dt.timedelta(days=7 * w)).isoformat()
        tots = []
        for lid, h in hist.items():
            past = [p for p in h if (p["at"] or "")[:10] <= end]
            if past:
                tots.append(sum(past[-1]["levels"].values()))
        series.append({"week_end": end, "avg_total": round(sum(tots) / len(tots), 1) if tots else None, "learners": len(tots)})
    gains = [sum(h[-1]["levels"].values()) - sum(h[0]["levels"].values()) for h in hist.values() if len(h) >= 2]
    grew = sum(1 for g in gains if g > 0)

    # who is ready for which open job
    open_jobs = []
    for j in jobs.list_jobs():
        ready, near, allr = [], [], []
        for x in L:
            m, miss = fit(levels[x["id"]], j["skills"])
            row = {"learner_id": x["id"], "code": al.get(x["id"], "K-?????"), "fit": round(100 * m),
                   "missing": [sk.get(r["skill_id"], {}).get("name", r["skill_id"]) for r in miss]}
            (ready if not miss else near if len(miss) == 1 else allr).append(row)
        ready.sort(key=lambda r: -r["fit"])
        near.sort(key=lambda r: -r["fit"])
        open_jobs.append({"id": j["id"], "title": j["title"], "org": j["org"], "skills": [f"{s['name']} {s['min_level']}+" for s in j["skills"]],
                          "ready": ready[:8], "ready_count": len(ready), "near": near[:5], "near_count": len(near),
                          "closest": [] if ready or near else sorted(allr, key=lambda r: -r["fit"])[:3]})
    open_jobs.sort(key=lambda j: -(j["ready_count"] + j["near_count"]))
    return {"size": len(L), "ready": sum(d["ready"] for d in by_role.values()), "roles": roles_out, "missing": miss_out,
            "growth": {"series": series, "grew": grew, "with_history": len(gains),
                       "avg_gain": round(sum(gains) / len(gains), 1) if gains else 0},
            "jobs": open_jobs,
            "how": {"readiness": "Average over learners of how close their proven levels are to their target role: min(proven / needed, 1) per skill, averaged.",
                    "ready": "Ready means every required skill is proven at or above the level the role or job needs. Near means one skill short.",
                    "missing": "Counted per learner against their own target role: a skill is missing when proven below the level needed.",
                    "growth": "Average of total proven level (sum over skills) using each learner's latest signed credential as of that week.",
                    "cohort": "Students linked to this placement cell who agreed to share their progress with it. Codes only here."}}
