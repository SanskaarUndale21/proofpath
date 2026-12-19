"""Gap map + week by week roadmap. Owner: P3."""
from . import data

LANG_NAME = {"en": "English", "hi": "Hindi", "kn": "Kannada"}


def compute(levels: dict, role_id: str) -> dict:
    """levels: {skill_id: level}. Rows for role skills + unmet prerequisites.
    TODO(P3): status 'unassessed' when no evidence at all (vs assessed low)."""
    role = data.roles()[role_id]
    rows, seen = [], set()
    for req in role["required_skills"]:
        sid, need = req["skill_id"], req["min_level"]
        for p in data.skills()[sid]["prereqs"]:  # prerequisites first
            if p not in seen and levels.get(p, 0) < 1:
                seen.add(p)
                rows.append(_row(p, levels.get(p, 0), 1, prereq_of=[sid], levels=levels))
        seen.add(sid)
        rows.append(_row(sid, levels.get(sid, 0), need, levels=levels))
    req_rows = [r for r in rows if not r["prereq_of"]]
    met = sum(r["status"] == "met" for r in req_rows)
    return {"role_id": role_id, "ready_pct": round(100 * met / max(len(req_rows), 1)), "rows": rows}


def _row(sid, have, need, prereq_of=None, levels=None):
    status = "met" if have >= need else ("unassessed" if sid not in (levels or {}) else "gap")
    return {"skill_id": sid, "skill": data.skills()[sid]["name"], "have": have, "need": need,
            "status": status, "prereq_of": prereq_of or []}


def roadmap(gap: dict, lang="en", weekly_hours=6, connectivity="patchy") -> dict:
    """Greedy packer. TODO(P3): topological sort, multi-level steps, smarter fallbacks."""
    pref = LANG_NAME.get(lang, "English")
    low_data = connectivity != "stable"
    budget = weekly_hours * 60
    queue = []
    for r in gap["rows"]:
        if r["status"] == "met":
            continue
        for lvl in range(r["have"] + 1, r["need"] + 1):
            queue.append((r["skill_id"], lvl))
    weeks, cur, used = [], {"week": 1, "minutes": 0, "items": [], "checkpoint": ""}, set()
    for sid, lvl in queue:
        cands = [x for x in data.resources() if x["skill_id"] == sid and x["resource_id"] not in used]
        cands.sort(key=lambda x: (x["teaches_up_to_level"] < lvl, x["language"] != pref,
                                  x["language"] != "English", low_data and x["data_use"] != "low",
                                  x["minutes"]))
        if cands:
            x = cands[0]
            used.add(x["resource_id"])
            item = {"resource_id": x["resource_id"], "title": x["title"], "skill_id": sid,
                    "minutes": x["minutes"], "language": x["language"], "data_use": x["data_use"],
                    "why": f"{x['language']}, {x['data_use']} data, teaches up to level {x['teaches_up_to_level']}"}
        else:
            item = {"resource_id": "practice", "title": f"Practice task: {data.skills()[sid]['name']} level {lvl}",
                    "skill_id": sid, "minutes": 60, "language": pref, "data_use": "low",
                    "why": "No free resource in kit, use ProofPath practice task"}
        if cur["items"] and cur["minutes"] + item["minutes"] > budget:
            weeks.append(cur)
            cur = {"week": len(weeks) + 1, "minutes": 0, "items": [], "checkpoint": ""}
        cur["items"].append(item)
        cur["minutes"] += item["minutes"]
        cur["checkpoint"] = f"Retake {data.skills()[sid]['name']} check"
    if cur["items"]:
        weeks.append(cur)
    return {"role_id": gap["role_id"], "weeks": weeks}
