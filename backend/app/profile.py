"""Evidence -> explainable skill level. Owner: P1 (P2 reviews task evidence wording).

Rules (from skills/levels.md: a level needs observed work):
- Item evidence: theta -> level via irt.CUTS. Recall-only (mcq) evidence capped at 2.
- Task evidence: rubric score 0..4 maps 1:1 to level.
- Combined: max of (item level, task level) when both agree within 1,
  else the lower one + flag for review (conservative, explainable).
"""
from . import data, db, irt, items

RECALL_CAP = 2
MIN_ITEMS_STRONG = 3   # level 3+ from items needs at least this many answers (one lucky answer is not 'Strong')
PROVISIONAL_SE = 0.65  # item-only levels with more uncertainty than this are shown as provisional


def evidence_from_session(learner_id, state):
    """Turn a finished session into evidence rows. Returns list of dicts."""
    rows = []
    for s, v in state["skills"].items():
        if not v["resp"]:
            continue
        n_ok = sum(c for _, c in v["resp"])
        lvl = irt.theta_to_level(v["theta"], n_ok)
        bank = items.all_items()
        kinds = {bank[i]["type"] for i in state["used"] if bank[i]["skill_id"] == s}
        capped = kinds == {"mcq"} and lvl >= RECALL_CAP  # recall only: level 2 is the most it can show
        if capped:
            lvl = RECALL_CAP
        thin = not capped and len(v["resp"]) < MIN_ITEMS_STRONG and lvl > RECALL_CAP
        if thin:
            lvl = RECALL_CAP
        hardest = max((b for b, c in v["resp"] if c), default=None)
        detail = (f"{n_ok} of {len(v['resp'])} adaptive items correct, ability {v['theta']:+.2f} "
                  f"(+/- {v['se']:.2f})" + (f", hardest solved difficulty {hardest:+.2f}" if hardest is not None else "")
                  + (". Recall questions only, capped at level 2 until a task shows more" if capped else "")
                  + (f". Level 3+ needs at least {MIN_ITEMS_STRONG} answers, capped at level 2 for now" if thin else ""))
        if state.get("mode") == "reprove" and s in state.get("before", {}):
            prev = state["before"][s]  # a 3 item check confirms or raises; drops at most 1, only if nothing correct
            lvl = max(lvl, prev - 1) if n_ok == 0 else max(lvl, prev)
            detail_extra = f" Re-prove check (was level {prev})."
        else:
            detail_extra = ""
        # Sandbox job simulations are performance evidence of their own (like the interactive challenge), not a quiz
        sim = bool(state.get("sim"))
        rows.append({"skill_id": s, "source": "sandbox" if sim else "items", "level": lvl,
                     "detail": {"text": detail + (". Job simulations in the Sandbox" if sim else "") + detail_extra,
                                "theta": v["theta"], "se": v["se"], "n": len(v["resp"])}})
    from .items import TASKS
    for tid, sc in state.get("task_scores", {}).items():
        for s in TASKS[tid]["skills"]:
            lv = sc["score"]
            if state.get("mode") == "reprove" and s in state.get("before", {}):
                prev = state["before"][s]
                lv = max(lv, prev - 1) if lv == 0 else max(lv, prev)
            rows.append({"skill_id": s, "source": "task", "level": lv,
                         "detail": {"text": f"Task {tid}: rubric {sc['score']}/4. {sc.get('reason', '')}",
                                    "quotes": sc.get("quotes", []), "scorer": sc.get("scorer"),
                                    "criteria": sc.get("criteria", {})}})
    with db.conn() as c:
        for r in rows:
            c.execute("INSERT INTO evidence(learner_id,skill_id,source,level,detail_json,created_at)"
                      " VALUES(?,?,?,?,?,?)",
                      (learner_id, r["skill_id"], r["source"], r["level"], db.dumps(r["detail"]), db.now()))
    return rows


def _combine(evs):
    """evs: evidence rows (latest first per source). Returns (level, confidence)."""
    latest = {}
    for e in evs:
        latest.setdefault(e["source"], e)
    levels = [e["level"] for e in latest.values()]
    if len(levels) == 1:
        return levels[0], "medium" if latest.keys() == {"items"} else "low"
    if max(levels) - min(levels) <= 1:
        return max(levels), "high"
    return min(levels), "low"


def _provisional(evs):
    """True when the level rests on thin evidence: items only, with few answers or a wide error band.
    Shown to the learner as 'provisional' with a nudge to add a task or more answers."""
    latest = {}
    for e in evs:
        latest.setdefault(e["source"], e)
    if set(latest) - {"items", "seed"}:
        return False  # a task, interview or project backs it
    d = (latest.get("items") or latest.get("seed"))["detail"]
    n, se = d.get("n"), d.get("se")
    if n is None or se is None:
        return "seed" in latest and "items" not in latest
    return n < MIN_ITEMS_STRONG or se > PROVISIONAL_SE


def build(learner_id):
    with db.conn() as c:
        L = c.execute("SELECT * FROM learners WHERE id=?", (learner_id,)).fetchone()
        if not L:
            raise KeyError("learner not found")
        evs = [dict(r) for r in c.execute(
            "SELECT * FROM evidence WHERE learner_id=? ORDER BY id DESC", (learner_id,))]
    by_skill = {}
    for e in evs:
        e["detail"] = db.loads(e["detail_json"])
        by_skill.setdefault(e["skill_id"], []).append(e)
    skills = []
    for s, lst in sorted(by_skill.items()):
        lvl, conf = _combine(lst)
        why = [{"source": e["source"], "detail": e["detail"].get("text", ""), "level": e["level"],
                "quotes": e["detail"].get("quotes", []), "at": e["created_at"]} for e in lst[:5]]
        skills.append({"skill_id": s, "skill": data.skills()[s]["name"], "level": lvl,
                       "confidence": conf, "summary": why[0]["detail"] if why else "", "why": why,
                       "provisional": _provisional(lst)})
    from . import credential
    history = credential.history(learner_id)
    with db.conn() as c:
        fl = [db.loads(r["flags_json"]) for r in c.execute(
            "SELECT r.flags_json FROM responses r JOIN sessions s ON s.id=r.session_id WHERE s.learner_id=?", (learner_id,))]
    integrity = {"answers": len(fl), "fast_correct": sum(bool(f.get("fast")) for f in fl),
                 "pasted": sum(bool(f.get("paste")) for f in fl),
                 "tab_switches": sum(int(f.get("tab_switches", 0)) for f in fl),
                 "note": "Flags inform, they never auto-fail. Slow phones and patchy data are not penalised."}
    return {"learner_id": learner_id, "display_name": L["display_name"],
            "target_role": L["target_role"], "skills": skills, "history": history,
            "integrity": integrity}


def levels(learner_id):
    return {s["skill_id"]: s["level"] for s in build(learner_id)["skills"]}
