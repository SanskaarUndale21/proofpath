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


def roadmap(gap: dict, lang="en", weekly_hours=6, connectivity="patchy", priority=None, done=None) -> dict:
    """Greedy packer. TODO(P3): topological sort, multi-level steps, smarter fallbacks."""
    pref = LANG_NAME.get(lang, "English")
    low_data = connectivity != "stable"
    budget = weekly_hours * 60
    queue = []
    sk = data.skills()
    depth = {}

    def dep(s):
        if s not in depth:
            depth[s] = 1 + max((dep(p) for p in sk[s]["prereqs"]), default=-1)
        return depth[s]

    priority = priority or {}  # {skill_id: org} asked by recruiters
    done = done or set()
    rows = {r["skill_id"]: r for r in gap["rows"]}
    for sid, org in priority.items():  # recruiter asks first; stretch one level if already met
        r = rows.get(sid)
        have = r["have"] if r else 0
        top = max(r["need"] if r else 1, min(4, have + 1)) if not r or r["status"] == "met" else r["need"]
        for lvl in range(have + 1, top + 1):
            queue.append((sid, lvl))
    for r in sorted(gap["rows"], key=lambda r: dep(r["skill_id"])):  # prerequisites first
        if r["status"] == "met" or r["skill_id"] in priority:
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
                    "why": (f"{x['why']}. " if x.get("why") else "")
                           + f"{x['language']}, {x['data_use']} data, teaches up to level {x['teaches_up_to_level']}",
                    "url": x.get("url", ""), "provider": x.get("provider", ""),
                    "kind": x.get("kind", "") or x.get("type", ""), "note": x.get("why", ""), "level": lvl}
        else:
            item = {"resource_id": "practice", "title": f"Practice task: {data.skills()[sid]['name']} level {lvl}",
                    "skill_id": sid, "minutes": 60, "language": pref, "data_use": "low",
                    "why": "No free resource in kit, use ProofPath practice task",
                    "url": "", "provider": "ProofPath", "kind": "practice", "note": "", "level": lvl}
        item["done"] = item["resource_id"] in done
        if sid in priority:
            item["requested_by"] = priority[sid]
        if cur["items"] and cur["minutes"] + item["minutes"] > budget:
            weeks.append(cur)
            cur = {"week": len(weeks) + 1, "minutes": 0, "items": [], "checkpoint": ""}
        cur["items"].append(item)
        cur["minutes"] += item["minutes"]
        cur["checkpoint"] = f"Retake {data.skills()[sid]['name']} check"
    if cur["items"]:
        weeks.append(cur)
    return {"role_id": gap["role_id"], "weeks": weeks}


def graph(levels: dict, role_id: str) -> dict:
    """Skill knowledge graph for the map view: the skills of the role's career field (all 32 kit
    skills for Software and IT) plus the role's own skills and their prerequisites, prerequisite edges,
    depth (longest prerequisite chain) for layout, status vs the chosen role,
    and the learning order (topological) for this learner's gaps."""
    sk = data.skills()
    depth = {}

    def d(s):
        if s not in depth:
            depth[s] = 1 + max((d(p) for p in sk[s]["prereqs"]), default=-1)
        return depth[s]

    need = {r["skill_id"]: r["min_level"] for r in data.roles()[role_id]["required_skills"]}
    needed_prereqs = set()
    stack = list(need)
    while stack:
        for p in sk[stack.pop()]["prereqs"]:
            if p not in needed_prereqs:
                needed_prereqs.add(p)
                stack.append(p)
    fld = data.field_of_role(role_id)
    keep = set(data.field_skill_ids(fld)) if fld else set(sk)
    keep |= set(need) | needed_prereqs
    nodes = []
    for s, v in sk.items():
        if s not in keep:
            continue
        have = levels.get(s)
        n = need.get(s) or (1 if s in needed_prereqs else None)
        if n is None:
            status = "other"
        elif have is None:
            status = "unassessed"
        else:
            status = "met" if have >= n else "gap"
        nodes.append({"id": s, "name": v["name"], "category": v["category"], "depth": d(s),
                      "have": have or 0, "need": n, "status": status, "required": s in need})
    edges = [{"from": p, "to": s} for s, v in sk.items() if s in keep for p in v["prereqs"] if p in keep]
    path = sorted([n for n in nodes if n["status"] in ("gap", "unassessed")],
                  key=lambda n: (n["depth"], -(n["need"] or 0) + n["have"]))
    return {"role_id": role_id, "nodes": nodes, "edges": edges, "path": [n["id"] for n in path]}
