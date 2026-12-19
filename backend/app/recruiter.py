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
}


def parse_need(text: str) -> dict:
    t = text.lower()
    reqs = {}
    for sid, s in data.skills().items():
        names = [s["name"].lower()] + [a.lower() for a in s["aliases"]]
        if any(re.search(r"\b" + re.escape(n) + r"\b", t) for n in names):
            reqs[sid] = 2
    for p, (sid, lvl) in PHRASES.items():
        if p in t:
            reqs[sid] = max(reqs.get(sid, 0), lvl)
    langs = [l for l in LANGS if l.lower() in t]
    return {"skills": [{"skill_id": k, "min_level": v} for k, v in reqs.items()], "languages": langs}


def search(need_text=None, skills=None, languages=None, blind=True, limit=20):
    parsed = parse_need(need_text) if need_text else {"skills": [], "languages": []}
    reqs = skills or parsed["skills"]
    langs = languages or parsed["languages"]
    with db.conn() as c:
        learners = [dict(r) for r in c.execute("SELECT id, display_name, lang FROM learners")]
    out = []
    for L in learners:
        lv = profile.levels(L["id"])
        if not reqs:
            continue
        # match = mean over required skills of min(have/need, 1)
        m = sum(min(lv.get(r["skill_id"], 0) / max(r["min_level"], 1), 1) for r in reqs) / len(reqs)
        spoken = [L["lang"]] if L["lang"] else []
        if langs and not set(langs) & set(spoken + ["English"]):
            continue
        out.append({"learner_id": L["id"], "match": round(m, 2),
                    "skills": [{"skill_id": r["skill_id"], "min_level": lv.get(r["skill_id"], 0)} for r in reqs],
                    "languages": spoken, "display_name": None if blind else L["display_name"]})
    out.sort(key=lambda x: -x["match"])
    for i, o in enumerate(out):
        o["alias"] = f"Candidate {i + 1}"
    return {"parsed": {"skills": reqs, "languages": langs}, "results": out[:limit]}
