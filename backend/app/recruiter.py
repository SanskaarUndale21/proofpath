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
    for i, o in enumerate(out):
        o.pop("_tie")
        o["alias"] = f"Candidate {i + 1}"
    no_evidence = [r["skill_id"] for r in reqs if r["skill_id"] not in evidence_seen]
    return {"parsed": {"skills": reqs, "languages": langs}, "results": out[:limit],
            "no_proof_yet_for": no_evidence}
