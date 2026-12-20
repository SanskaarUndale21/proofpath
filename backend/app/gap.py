"""Gap map + week by week roadmap. Owner: P3.

Gap: role requirements plus every unmet prerequisite up the taxonomy chain, in topological
order (a skill always comes after the skills it needs). Status:
  met         have >= need
  gap         assessed (evidence exists, even level 0) but below need
  unassessed  no evidence at all, so we do not pretend it is level 0

Roadmap: greedy packer over the ordered gap. Recruiter asks (priority) are planned first and
steps the learner already finished (done) are ticked.
  1. Unassessed skill -> first step is "take the check" (skip learning if you already have it).
  2. Climb from have to need with resources that teach past the current level.
     Pick order: low data first if connectivity is not stable, then preferred language,
     then English (never a third language), then smallest step up, then shortest.
  2a. Before the resources: the skill's original HireUp notes (text only, offline, in the learner's language
      when a translation exists), when content/lessons has them.
  3. No resource left -> HireUp practice task for that level (the lesson's 10 minute practice first).
  4. Pack steps into weeks by the learner's weekly minutes; each week ends with a checkpoint
     that names how to prove every skill finished that week.
Every pick carries a plain `why`, plus the resource url, provider and kind when the catalogue has them.
"""
from . import data

LANG_NAME = {"en": "English", "hi": "Hindi", "kn": "Kannada"}
PREREQ_LEVEL = 1          # a prerequisite counts as covered at level 1 (Beginner)
CHECK_MINUTES = 20
PRACTICE_MINUTES = 60
NOTES_MINUTES = 15


# ---------------------------------------------------------------- graph helpers
def _ancestors(sid: str) -> list[str]:
    """All prerequisites of sid, transitively (no duplicates)."""
    out, queue = [], list(data.skills()[sid]["prereqs"])
    while queue:
        p = queue.pop(0)
        if p not in out:
            out.append(p)
            queue.extend(data.skills()[p]["prereqs"])
    return out


def _topo(sids: list[str]) -> list[str]:
    """Order sids so prerequisites come first. Ties keep the given order (stable Kahn)."""
    pos = {s: i for i, s in enumerate(sids)}
    deps = {s: {p for p in _ancestors(s) if p in pos} for s in sids}
    out, done = [], set()
    while len(out) < len(sids):
        ready = [s for s in sids if s not in done and deps[s] <= done]
        if not ready:  # cycle in taxonomy: keep given order for the rest
            ready = [s for s in sids if s not in done]
        s = min(ready, key=pos.get)
        out.append(s)
        done.add(s)
    return out


# ---------------------------------------------------------------- gap
def compute(levels: dict, role_id: str) -> dict:
    """levels: {skill_id: level} for skills WITH evidence (absent key = unassessed)."""
    role = data.roles()[role_id]
    need = {r["skill_id"]: r["min_level"] for r in role["required_skills"]}
    order: list[str] = []        # each prerequisite placed just before the first skill needing it
    prereq_of: dict[str, list[str]] = {}
    for sid in need:
        for p in reversed(_ancestors(sid)):
            if p in need or levels.get(p, 0) >= PREREQ_LEVEL:
                continue
            prereq_of.setdefault(p, [])
            if sid not in prereq_of[p]:
                prereq_of[p].append(sid)
            if p not in order:
                order.append(p)
        if sid not in order:
            order.append(sid)
    rows = [_row(s, levels, need.get(s, PREREQ_LEVEL), prereq_of.get(s, [])) for s in _topo(order)]
    req_rows = [r for r in rows if r["skill_id"] in need]
    met = sum(r["status"] == "met" for r in req_rows)
    return {"role_id": role_id, "ready_pct": round(100 * met / max(len(req_rows), 1)), "rows": rows}


def _row(sid, levels, need, prereq_of):
    have = levels.get(sid, 0)
    status = "met" if have >= need else ("gap" if sid in levels else "unassessed")
    return {"skill_id": sid, "skill": data.skills()[sid]["name"], "have": have, "need": need,
            "status": status, "prereq_of": prereq_of}


# ---------------------------------------------------------------- how a skill is proven
def how_to_prove(sid: str) -> str:
    """Plain text naming the HireUp checks that measure sid, or '' if none exist."""
    from .items import TASKS, all_items
    parts = []
    if any(it.get("skill_id") == sid for it in all_items().values()):
        parts.append("adaptive questions")
    parts += [f"task {t} ({v['kind'].replace('_', ' ')})" for t, v in TASKS.items() if sid in v["skills"]][:2]
    return " or ".join(parts)


# ---------------------------------------------------------------- roadmap
def roadmap(gap: dict, lang="en", weekly_hours=6, connectivity="patchy", priority=None, done=None) -> dict:
    """priority: {skill_id: org} asked by recruiters, planned first (a met skill is stretched one
    level). done: resource ids the learner already finished, ticked as done."""
    pref = LANG_NAME.get(lang, "English")
    low_data = connectivity != "stable"
    budget = max(int(weekly_hours or 6), 1) * 60
    priority = priority or {}
    done = done or set()
    rows = {r["skill_id"]: r for r in gap["rows"]}
    steps = []
    for sid, org in priority.items():  # recruiter asks first
        if sid not in data.skills():
            continue
        r = rows.get(sid)
        if r and r["status"] != "met":
            pr = r
        else:  # met or outside this role: stretch one level past what the learner has
            have = r["have"] if r else 0
            pr = {"skill_id": sid, "skill": data.skills()[sid]["name"], "have": have,
                  "need": max(r["need"] if r else 1, min(4, have + 1)), "status": "gap"}
        if pr["have"] < pr["need"] or pr["status"] == "unassessed":
            steps += [dict(st, requested_by=org) for st in _steps_for(pr, pref, low_data)]
    for r in gap["rows"]:  # already in topological order
        if r["status"] != "met" and r["skill_id"] not in priority:
            steps += _steps_for(r, pref, low_data)
    for st in steps:
        st["done"] = st["resource_id"] in done
    return {"role_id": gap["role_id"], "weeks": _pack(steps, budget)}


def _steps_for(row, pref, low_data):
    sid, name, need = row["skill_id"], row["skill"], row["need"]
    proof = how_to_prove(sid)
    out = []
    if row["status"] == "unassessed":
        if proof:
            out.append(_item(f"check:{sid}", f"Take the {name} check", sid, CHECK_MINUTES, pref, "low",
                             f"Not assessed yet. Prove it first with {proof}; skip the steps below if you "
                             f"already reach level {need}"))
            out[-1].update(kind="check", level=row["have"])
        else:
            out.append(_item(f"check:{sid}", f"Show {name} with a small project", sid, CHECK_MINUTES, pref, "low",
                             "Not assessed yet and HireUp has no check for this skill: add a project "
                             "link or ask a mentor to review it"))
    les = data.lessons().get(sid)
    if les:  # the original HireUp notes first: short, text only, readable offline, in the learner's language
        code = next((k for k, v in LANG_NAME.items() if v == pref), "en")
        lang = pref if code in les else "English"
        out.append(_item(f"notes:{sid}", f"Read the HireUp notes: {name}", sid, NOTES_MINUTES, lang, "low",
                         f"Key ideas, a worked example and a 10 minute practice in {lang}; text only, "
                         + ("save it as PDF on Wi-Fi and read offline" if low_data else "save it as PDF to read offline")))
        out[-1].update(provider="HireUp", kind="notes", level=row["have"])
    cur, used = row["have"], set()
    while cur < need:
        x = _pick(sid, cur, pref, low_data, used)
        if x:
            used.add(x["resource_id"])
            reached = min(x["teaches_up_to_level"], need)
            it = _item(x["resource_id"], x["title"], sid, x["minutes"], x["language"], x["data_use"],
                       _why(x, pref, low_data, cur, need))
            it.update(url=x.get("url") or "", provider=x.get("provider") or "",
                      kind=x.get("kind") or x.get("type") or "", note=x.get("why") or "", level=reached)
            if x.get("why"):
                it["why"] = f"{x['why']}. " + it["why"]
            out.append(it)
            cur = reached
        else:
            cur += 1
            task = ((les or {}).get("en") or {}).get("practice", {}).get("task")
            title = f"Practice: {task}" if task and cur == row["have"] + 1 else f"Practice task: {name} level {cur}"
            out.append(_item(f"practice:{sid}:{cur}", title, sid, PRACTICE_MINUTES,
                             pref, "low", f"No free {pref} or English resource reaches level {cur} for {name}; "
                             f"HireUp practice task in {pref}, works offline"))
            out[-1].update(provider="HireUp", kind="practice", level=cur)
    if out:
        out[-1].update(_last=True, _need=need, _proof=proof)
    return out


def _pick(sid, cur, pref, low_data, used):
    langs = [pref] if pref == "English" else [pref, "English"]
    from . import learn
    bad = learn.hidden()  # links 3 or more learners reported broken
    cands = [x for x in data.resources() if x["skill_id"] == sid and x["resource_id"] not in used and x.get("free", True)
             and x["resource_id"] not in bad
             and x["url"] and _lang_rank(x, langs) < len(langs) and x["teaches_up_to_level"] > cur]
    if not cands:
        return None
    return min(cands, key=lambda x: (low_data and x["data_use"] != "low", _lang_rank(x, langs),
                                     x["teaches_up_to_level"], x["minutes"], x["resource_id"]))


def _lang_rank(x, langs):
    """Position of the best language the resource offers in the learner's order (len(langs) = none of them)."""
    return min((langs.index(l) for l in x.get("languages") or [x["language"]] if l in langs), default=len(langs))


def _why(x, pref, low_data, cur, need):
    mine = pref in (x.get("languages") or [x["language"]])
    lang = f"{pref} (your language)" if mine else f"English (no {pref} option for this step)"
    if x["data_use"] == "low":
        data_txt = "low data"
    elif low_data:
        data_txt = f"{x['data_use']} data: no low data option, download on Wi-Fi"
    else:
        data_txt = f"{x['data_use']} data"
    return f"{lang}, {data_txt}, takes you from level {cur} to {min(x['teaches_up_to_level'], need)} (need {need})"


def _item(rid, title, sid, minutes, language, data_use, why):
    return {"resource_id": rid, "title": title, "skill_id": sid, "minutes": int(minutes),
            "language": language, "data_use": data_use, "why": why, "url": "", "provider": "", "kind": "",
            "note": "", "level": None, "_last": False}


def _pack(steps, budget):
    weeks, cur = [], None
    for st in steps:
        if cur is None or (cur["items"] and cur["minutes"] + st["minutes"] > budget):
            cur = {"week": len(weeks) + 1, "minutes": 0, "items": [], "_done": [], "_touch": []}
            weeks.append(cur)
        if st["minutes"] > budget:
            st["why"] += f"; longer than your {budget // 60} h week, spread it over {-(-st['minutes'] // budget)} weeks"
        cur["items"].append(st)
        cur["minutes"] += st["minutes"]
        name = data.skills()[st["skill_id"]]["name"]
        if st["_last"]:
            cur["_done"].append((name, st["_need"], st["_proof"]))
        elif name not in cur["_touch"]:
            cur["_touch"].append(name)
    for w in weeks:
        done_names = {n for n, _, _ in w["_done"]}
        parts = [f"Prove {n} level {lvl} with {p}" if p else f"Show {n} level {lvl} with a project"
                 for n, lvl, p in w["_done"]]
        cont = [n for n in w["_touch"] if n not in done_names]
        if cont:
            parts.append("Keep going: " + ", ".join(cont))
        w["checkpoint"] = ". ".join(parts)
        w["items"] = [{k: v for k, v in it.items() if not k.startswith("_")} for it in w["items"]]
        del w["_done"], w["_touch"]
    return weeks


# ---------------------------------------------------------------- skill map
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
