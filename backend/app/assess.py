"""Adaptive assessment session state machine. Owner: P1.

Flow: start -> answer* (CAT on role skills that have items) -> tasks -> finish.
Secret answers of served variants stay in sessions.state_json, never in responses.
"""
import random
import uuid

from . import config, data, db, fielditems, irt, items, simitems

PER_SKILL_MAX = {"S01": 5}  # Python has 28 items; others have 1 to 5
DEFAULT_PER_SKILL = 3
MCQ_ONLY_PER_SKILL = 2  # recall-only skills are capped at level 2 anyway, so 2 answers are enough


def _role_item_skills(role_id):
    need = [s["skill_id"] for s in data.roles()[role_id]["required_skills"]]
    have = {it["skill_id"] for it in items.all_items().values()}
    return [s for s in need if s in have]


def _progress(state):
    sk = {s: {"theta": v["theta"], "se": v["se"], "n": len(v["resp"])}
          for s, v in state["skills"].items()}
    return {"answered": state["answered"], "max": state["max"], "skills": sk}


CLAIM_MIN, CLAIM_MAX = 3, 6       # claims mode: answers per skill before a decision, and the most per skill
CLAIM_SURE = .85                  # posterior probability that decides "claim met" (or 1 - this: "not met")


def _claim_open(state, s, pool):
    """Claims mode: is this skill still undecided and worth another item?"""
    meta = state["claims"][s]
    return not meta.get("decided") and pool and len(state["skills"][s]["resp"]) < meta["cap"]


def _decide(state, s):
    """After each answer in claims mode: stop a skill early once the claimed level is clearly met or clearly not met."""
    from . import irt
    meta, v = state["claims"][s], state["skills"][s]
    n = len(v["resp"])
    p = irt.p_above(v["resp"], meta["cut"], meta["mu"])
    meta["p_met"] = p
    if n >= meta["min"] and p >= CLAIM_SURE:
        meta["decided"] = "met" if not meta.get("recall_cap") else "met_basics"
    elif n >= meta["min"] and p <= 1 - CLAIM_SURE:
        meta["decided"] = "not_met"
    elif n >= meta["cap"]:
        meta["decided"] = "unsure" if not meta.get("recall_cap") else ("met_basics" if p >= .5 else "not_met")


def _next_item(state, rng):
    """Skill with largest SE still under its cap, then max-information item.
    Full test: skills that can be shown by DOING (predict, parsons, spot, bugline, sims) are measured first,
    so the item budget goes where a level above 2 is possible; recall-only skills share what is left."""
    open_skills = []
    if state.get("mode") == "claims":   # one claim at a time, in queue order (job must-haves first)
        for s in state["skills"]:
            pool = [it for it in items.all_items().values() if it["skill_id"] == s and it["id"] not in state["used"]]
            if _claim_open(state, s, pool):
                open_skills = [(True, 0, s, pool)]
                break
    for s, v in ([] if state.get("mode") == "claims" else state["skills"].items()):
        cap = PER_SKILL_MAX.get(s, DEFAULT_PER_SKILL)
        pool = [it for it in items.all_items().values()
                if it["skill_id"] == s and it["id"] not in state["used"]]
        if state.get("sim"):  # Sandbox: job simulations only, no recall questions
            pool = [it for it in pool if simitems.is_sim(it)]
            if not pool:  # our simulations draw fresh rows every time, so they can be served again
                pool = [it for it in items.all_items().values() if it["skill_id"] == s and simitems.is_own(it["id"])]
        perf = any(it["type"] != "mcq" for it in pool)
        if state.get("mode") == "reprove":
            cap = REPROVE_PER_SKILL
        elif not perf:
            cap = min(cap, MCQ_ONLY_PER_SKILL)
        if pool and len(v["resp"]) < cap and v["se"] > config.TARGET_SE:
            open_skills.append((perf or state.get("mode") == "reprove", v["se"], s, pool))
    if not open_skills or state["answered"] >= state["max"]:
        return None
    _, _, s, pool = max(open_skills, key=lambda x: (x[0], x[1]))
    it = irt.pick_item(state["skills"][s]["theta"], pool, items.KIND_WEIGHT)
    public, secret = items.present(it, state["lang"], rng)
    state["used"].append(it["id"])
    state["current"] = {"item_id": it["id"], "skill_id": s, "b": it["b"], "answer": secret}
    tol = fielditems.tolerance(it["id"])
    if tol is None:
        tol = simitems.tolerance(it["id"])  # slider sims
    if tol is not None:
        state["current"]["tol"] = tol  # numeric answers are checked with a tolerance
    return public


def _load(sid):
    with db.conn() as c:
        r = c.execute("SELECT * FROM sessions WHERE id=?", (sid,)).fetchone()
    if not r:
        raise KeyError("session not found")
    return dict(r), db.loads(r["state_json"])


def _save(sid, state, status="active"):
    with db.conn() as c:
        c.execute("UPDATE sessions SET state_json=?, status=? WHERE id=?",
                  (db.dumps(state), status, sid))


REPROVE_PER_SKILL = 3


def start(learner_id, role_id, lang, focus=None, before=None, sim=False, task=None, claims=False, job_id=None, app_id=None):
    """focus: re-prove mode, a short check on these skills only (3 items each, or one task if no items).
    before: current levels, kept so a short re-prove cannot wipe out earlier proof.
    sim: Sandbox mode, only job simulations for the focus skills (an open case task if none exist).
    task: Sandbox case question, just this one open task on its own skills."""
    if role_id not in data.roles():
        raise KeyError("unknown role")
    sid = "s_" + uuid.uuid4().hex[:12]
    rng = random.Random(sid)
    if claims:
        return _start_claims(sid, rng, learner_id, role_id, lang, focus, job_id, app_id)
    if task:
        if task not in items.TASKS:
            raise KeyError("unknown task")
        focus = [s for s in items.TASKS[task]["skills"] if s in data.skills()][:3]
        skills, tasks, mx, sim = [], [task], 0, True
    elif focus:
        focus = [s for s in focus if s in data.skills()][:3]
        if not focus:
            raise ValueError("no valid skills")
        have = {it["skill_id"] for it in items.all_items().values() if not sim or simitems.is_sim(it)}
        skills = [s for s in focus if s in have]
        no_items = [s for s in focus if s not in have]
        tasks = []
        for s in no_items:
            t = next((t for t, v in items.TASKS.items() if s in v["skills"]), None)
            if t and t not in tasks:
                tasks.append(t)
        mx = REPROVE_PER_SKILL * len(skills)
    else:
        skills, tasks, mx = _role_item_skills(role_id), items.tasks_for_role(role_id), config.MAX_ITEMS
    state = {"lang": lang, "answered": 0, "max": mx, "used": [],
             "skills": {s: {"theta": 0.0, "se": 1.0, "resp": []} for s in skills},
             "tasks": tasks, "task_scores": {}, "current": None,
             "mode": "reprove" if focus else "full", "focus": focus or [], "before": before or {},
             "sim": bool(sim and focus)}
    item = _next_item(state, rng)
    with db.conn() as c:
        c.execute("INSERT INTO sessions VALUES(?,?,?,?,?,?,?)",
                  (sid, learner_id, role_id, lang, db.dumps(state), "active", db.now()))
    return {"session_id": sid, "item": item, "progress": _progress(state)}


def _start_claims(sid, rng, learner_id, role_id, lang, only, job_id, app_id):
    """Verify my resume: one adaptive session over the claim set. Skills in queue order (job must-haves, job required
    skills, other claims); each starts at its claimed level (prior centred on the claim's cut point, so the first item is
    the most informative one for "is the claim true") and stops early once the claim is clearly met or not met."""
    from . import claims as claims_mod, irt
    q = claims_mod.claim_queue(learner_id, job_id, app_id, only=only)
    have = {}
    for it in items.all_items().values():
        have.setdefault(it["skill_id"], set()).add(it["type"])
    picked = [x for x in q["queue"] if x["skill_id"] in have][:claims_mod.MAX_CLAIM_SKILLS]
    no_items = [x["skill_id"] for x in q["queue"] if x["skill_id"] not in have][:2]
    if not picked and not no_items:
        raise ValueError("nothing to check: every claim was proven recently" if q["skipped"] else "no claims to check yet")
    skills, meta = {}, {}
    for x in picked:
        s = x["skill_id"]
        recall_only = have[s] == {"mcq"}
        target = min(x["target"], 2) if recall_only else x["target"]   # recall questions cannot show more than level 2
        mu = irt.level_cut(target)
        skills[s] = {"theta": mu, "se": 1.0, "resp": [], "mu": mu}
        meta[s] = {"claimed": x["claimed_level"], "target": x["target"], "tested_to": target, "cut": mu, "mu": mu, "why": x["why"],
                   "recall_cap": recall_only and x["target"] > 2, "min": 2 if recall_only else CLAIM_MIN,
                   "cap": MCQ_ONLY_PER_SKILL + 1 if recall_only else CLAIM_MAX, "decided": None, "p_met": None}
    tasks = []
    for s in no_items:
        t = next((t for t, v in items.TASKS.items() if s in v["skills"]), None)
        if t and t not in tasks:
            tasks.append(t)
    job = q["job"]
    state = {"lang": lang, "answered": 0, "max": sum(m["cap"] for m in meta.values()), "used": [], "skills": skills,
             "tasks": tasks, "task_scores": {}, "current": None, "mode": "claims", "focus": [x["skill_id"] for x in picked],
             "before": {}, "sim": False, "claims": meta, "job": job, "skipped": [x["skill_id"] for x in q["skipped"]]}
    item = _next_item(state, rng)
    with db.conn() as c:
        c.execute("INSERT INTO sessions VALUES(?,?,?,?,?,?,?)",
                  (sid, learner_id, (job or {}).get("role_id") or role_id, lang, db.dumps(state), "active", db.now()))
    plan = [{**x, "decided": None} for x in picked]
    return {"session_id": sid, "item": item, "progress": _progress(state), "plan": plan, "skipped": q["skipped"], "job": job}


def answer(sid, ans):
    row, state = _load(sid)
    cur = state.get("current")
    if not cur or cur["item_id"] != ans["item_id"]:
        raise ValueError("item mismatch")
    ok = items.check(ans["answer"], cur["answer"], cur.get("tol"))
    flags = {"fast": ok and 0 < ans.get("ms", 0) < config.FAST_MS,
             "paste": bool(ans.get("paste")), "tab_switches": int(ans.get("tab_switches", 0))}
    sk = state["skills"][cur["skill_id"]]
    sk["resp"].append([cur["b"], int(ok)])
    sk["theta"], sk["se"] = irt.eap(sk["resp"], sk.get("mu", 0.0))
    state["answered"] += 1
    if state.get("mode") == "claims":
        _decide(state, cur["skill_id"])
    with db.conn() as c:
        c.execute("INSERT INTO responses(session_id,item_id,skill_id,b,correct,ms,flags_json,created_at)"
                  " VALUES(?,?,?,?,?,?,?,?)",
                  (sid, cur["item_id"], cur["skill_id"], cur["b"], int(ok), ans.get("ms", 0),
                   db.dumps(flags), db.now()))
    rng = random.Random(sid + str(state["answered"]))
    nxt = _next_item(state, rng)
    if nxt is None:
        state["current"] = None
    _save(sid, state)
    out = {"correct": ok, "item": nxt, "progress": _progress(state), "done": nxt is None}
    if state.get("mode") == "claims":
        out["claims"] = {s: {k: m.get(k) for k in ("decided", "p_met", "claimed", "tested_to")} for s, m in state["claims"].items()}
    why = fielditems.explain(cur["item_id"])
    if why:
        out["explain"] = why  # method for the item just answered (never the next one)
    return out


def tasks(sid):
    _, state = _load(sid)
    return [items.task_public(p, state["lang"]) for p in state["tasks"]]


def record_task(sid, task_id, score):
    _, state = _load(sid)
    state["task_scores"][task_id] = score
    _save(sid, state)


def session(sid):
    return _load(sid)
