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


def _next_item(state, rng):
    """Skill with largest SE still under its cap, then max-information item.
    Full test: skills that can be shown by DOING (predict, parsons, spot, bugline, sims) are measured first,
    so the item budget goes where a level above 2 is possible; recall-only skills share what is left."""
    open_skills = []
    for s, v in state["skills"].items():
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


def start(learner_id, role_id, lang, focus=None, before=None, sim=False, task=None):
    """focus: re-prove mode, a short check on these skills only (3 items each, or one task if no items).
    before: current levels, kept so a short re-prove cannot wipe out earlier proof.
    sim: Sandbox mode, only job simulations for the focus skills (an open case task if none exist).
    task: Sandbox case question, just this one open task on its own skills."""
    if role_id not in data.roles():
        raise KeyError("unknown role")
    sid = "s_" + uuid.uuid4().hex[:12]
    rng = random.Random(sid)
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
    sk["theta"], sk["se"] = irt.eap(sk["resp"])
    state["answered"] += 1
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
