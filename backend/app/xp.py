"""XP, daily goal, ranks and badges: effort points for doing real work. Owner: P3.

Design rules (anti-cheat and fairness):
- XP measures EFFORT. It never changes a skill level, a credential or recruiter ranking.
  Levels come only from evidence (profile.py), so farming XP cannot fake ability.
- Every award is written to an append-only ledger (xp_events) by the server, never by the client.
- Duplicates are refused: lessons, notes and videos pay once ever; sandbox runs once per day;
  item XP has a daily cap; level-up XP pays once per skill level, so dropping and regaining pays nothing.
- Anti-gaming: a daily XP cap per activity type (DAILY_CAP), repeated easy items and the same item again on one day
  pay less and less (diminishing XP), and a rate limit refuses awards beyond RATE_PER_MIN in one minute.
- XP feeds the separate Effort ranking and weekly leagues (compete.py). It never enters the Proven skill ranking.
"""
from datetime import datetime, timedelta, timezone

from . import data, db

DAILY_GOAL = 50
GOAL_BONUS = 20
RANK_STEP = 300
ITEM_DAILY_CAP = 300
LEVEL_UP = 50
ONCE = {"lesson": 10, "read": 10, "video": 5, "lab": 15}     # once per ref, ever
DAILY = {"sandbox": 25, "challenge": 20, "reprove": 10}       # once per ref per day
DAILY_CAP = {"item": ITEM_DAILY_CAP, "task": 150, "interview": 150, "levelup": 400, "lesson": 150, "read": 80, "video": 50,
             "lab": 90, "sandbox": 100, "challenge": 100, "reprove": 60}
EASY_XP = 10          # an item worth 10 XP is an easy item
EASY_FREE = 15        # easy items per day at full XP; after that each 10 more halves the XP again
RATE_PER_MIN = 60     # awards per learner per minute
RANKS = ["Starter", "Explorer", "Builder", "Practitioner", "Specialist", "Expert", "Mentor"]


def item_xp(b):
    """10 for easy items up to 25 for the hardest: harder work earns more."""
    return 10 + 5 * max(0, min(3, round(float(b) + 1)))


def _today():
    return db.now()[:10]


def _sum(lid, since=None, kind=None):
    sql, args = "SELECT COALESCE(SUM(xp), 0) AS t FROM xp_events WHERE learner_id=?", [lid]
    if since:
        sql += " AND created_at >= ?"
        args.append(since)
    if kind:
        sql += " AND kind=?"
        args.append(kind)
    with db.conn() as c:
        return int(c.execute(sql, args).fetchone()["t"] or 0)


def _exists(c, lid, kind, ref, day=None):
    sql, args = "SELECT 1 FROM xp_events WHERE learner_id=? AND kind=? AND ref=?", [lid, kind, ref]
    if day:
        sql += " AND created_at >= ?"
        args.append(day)
    return c.execute(sql, args).fetchone() is not None


def diminish(c, lid, ref, amount, today):
    """Less XP for grinding: the same item again today halves each time, and easy items past EASY_FREE a day halve
    again for every 10 more. Never below 1 while the daily cap has room."""
    item = ref.split(":", 1)[-1].split("#", 1)[0]
    rows = [dict(r) for r in c.execute("SELECT ref, xp FROM xp_events WHERE learner_id=? AND kind='item' AND created_at >= ?", (lid, today))]
    same = sum(1 for r in rows if (r["ref"] or "").split(":", 1)[-1].split("#", 1)[0] == item)
    shift = same
    if amount <= EASY_XP:
        easy = sum(1 for r in rows if (r["xp"] or 0) <= EASY_XP)
        if easy >= EASY_FREE:
            shift += 1 + (easy - EASY_FREE) // 10
    return max(1, amount >> min(shift, 6)) if shift else amount


def award(lid, kind, ref, amount, per="ever"):
    """Write one award if allowed. per: 'ever' | 'day' | None. Returns XP actually given (incl. goal bonus)."""
    amount = int(amount or 0)
    if amount <= 0:
        return 0
    ref = str(ref or "")[:80]
    today = _today()
    before = _sum(lid, today)
    with db.conn() as c:
        if per and _exists(c, lid, kind, ref, today if per == "day" else None):
            return 0
        minute_ago = (datetime.now(timezone.utc) - timedelta(seconds=60)).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"
        if c.execute("SELECT COUNT(*) AS n FROM xp_events WHERE learner_id=? AND created_at >= ?",
                     (lid, minute_ago)).fetchone()["n"] >= RATE_PER_MIN:
            return 0
        if kind == "item":
            amount = diminish(c, lid, ref, amount, today)
        if kind in DAILY_CAP:
            left = DAILY_CAP[kind] - int(c.execute(
                "SELECT COALESCE(SUM(xp), 0) AS t FROM xp_events WHERE learner_id=? AND kind=? AND created_at >= ?",
                (lid, kind, today)).fetchone()["t"] or 0)
            amount = max(0, min(amount, left))
        if not amount:
            return 0
        c.execute("INSERT INTO xp_events(learner_id,kind,ref,xp,created_at) VALUES(?,?,?,?,?)",
                  (lid, kind, ref, amount, db.now()))
        bonus = 0
        if before < DAILY_GOAL <= before + amount and not _exists(c, lid, "goal", today):
            c.execute("INSERT INTO xp_events(learner_id,kind,ref,xp,created_at) VALUES(?,?,?,?,?)",
                      (lid, "goal", today, GOAL_BONUS, db.now()))
            bonus = GOAL_BONUS
    return amount + bonus


# ---------------------------------------------------------------- hooks called by routes
def on_answer(lid, sid, item_id, b, correct, n=0):
    """n = answer number in the session: a re-served simulation (fresh rows) is new work; the daily cap still applies."""
    return award(lid, "item", f"{sid}:{item_id}#{n}", item_xp(b), per="ever") if correct else 0


def on_task(lid, sid, task_id, score):
    return award(lid, "task", f"{sid}:{task_id}", 10 * int(score), per="ever")


def on_delta(lid, delta):
    """Level-ups pay once per skill level, ever."""
    got = 0
    for ch in (delta or {}).get("changed", []):
        for lvl in range(int(ch["from"]) + 1, int(ch["to"]) + 1):
            got += award(lid, "levelup", f"{ch['skill_id']}:{lvl}", LEVEL_UP, per="ever")
    return got


def on_interview(lid, iid, transcript):
    scores = [t.get("score") for t in (transcript or {}).get("turns", []) if isinstance(t.get("score"), int)]
    if not scores:
        return 0
    return award(lid, "interview", iid, 20 + 10 * max(scores), per="ever")


def on_progress(lid, kind, ref, skill_id=None):
    key = f"{skill_id or ''}:{ref or ''}"
    if kind in ONCE:
        return award(lid, kind, key, ONCE[kind], per="ever")
    if kind in DAILY:
        return award(lid, kind, key, DAILY[kind], per="day")
    return 0


def session_xp(lid, sid):
    """XP already paid for answers and tasks in one assessment session (refs are '<sid>:<id>')."""
    with db.conn() as c:
        return int(c.execute("SELECT COALESCE(SUM(xp), 0) AS t FROM xp_events WHERE learner_id=? AND kind IN ('item','task') AND ref LIKE ?",
                             (lid, sid + ":%")).fetchone()["t"] or 0)


# ---------------------------------------------------------------- read side
def _streak(lid):
    from . import journey  # journey imports profile/gap; keep import lazy
    return journey.streak(lid)


def badges(lid, total=None, streak_days=None):
    from . import profile
    with db.conn() as c:
        kinds = {r["kind"]: r["n"] for r in c.execute(
            "SELECT kind, COUNT(*) AS n FROM xp_events WHERE learner_id=? GROUP BY kind", (lid,))}
        proofs = c.execute("SELECT COUNT(*) AS n FROM evidence WHERE learner_id=? AND source <> 'seed'", (lid,)).fetchone()["n"]
        tracks = c.execute("SELECT COUNT(*) AS n FROM learner_tracks WHERE learner_id=?", (lid,)).fetchone()["n"]
        sims = c.execute("SELECT COUNT(*) AS n FROM xp_events WHERE learner_id=? AND kind='item' AND ref LIKE ?",
                         (lid, "%:SIM%")).fetchone()["n"]
    strong = any(s["level"] >= 3 for s in profile.build(lid)["skills"])
    days = streak_days if streak_days is not None else _streak(lid)["days"]
    defs = [
        ("first_proof", "First proof", "Finish any challenge, task or interview", proofs > 0),
        ("goal", "Goal getter", f"Earn {DAILY_GOAL} XP in one day", kinds.get("goal", 0) > 0),
        ("streak3", "3 day streak", "Learn or prove 3 days in a row", days >= 3),
        ("streak7", "7 day streak", "Learn or prove 7 days in a row", days >= 7),
        ("sim5", "On the job", "Solve 5 job simulations in the Sandbox", sims >= 5),
        ("interview", "Interview ready", "Finish an AI interview", kinds.get("interview", 0) > 0),
        ("strong", "Strong", "Reach level 3 in any skill", strong),
        ("explorer", "Explorer", "Join 2 tracks", tracks >= 2),
    ]
    return [{"id": i, "name": n, "hint": h, "earned": bool(e)} for i, n, h, e in defs]


def summary(lid, with_badges=True):
    total = _sum(lid)
    today = _sum(lid, _today())
    week_start = (datetime.now(timezone.utc).date() - timedelta(days=6)).isoformat()
    week = _sum(lid, week_start)
    st = _streak(lid)
    r = total // RANK_STEP
    with db.conn() as c:
        recent = [dict(x) for x in c.execute(
            "SELECT kind, ref, xp, created_at FROM xp_events WHERE learner_id=? ORDER BY id DESC LIMIT 6", (lid,))]
    out = {"total": total, "today": today, "week": week, "goal": DAILY_GOAL,
           "goal_pct": min(100, round(100 * today / DAILY_GOAL)), "goal_met": today >= DAILY_GOAL,
           "rank": RANKS[min(r, len(RANKS) - 1)], "rank_n": r + 1,
           "rank_pct": round(100 * (total % RANK_STEP) / RANK_STEP), "to_next": RANK_STEP - total % RANK_STEP,
           "streak": st["days"], "active_days": st["active_days"], "recent": recent}
    if with_badges:
        out["badges"] = badges(lid, total, st["days"])
    return out


def track_xp(lid, skill_ids):
    """XP earned on a set of skills (items, levels, notes, videos, sandbox) for a track card."""
    if not skill_ids:
        return 0
    bank = None
    got = 0
    with db.conn() as c:
        rows = [dict(r) for r in c.execute("SELECT kind, ref, xp FROM xp_events WHERE learner_id=?", (lid,))]
    for r in rows:
        ref = r["ref"] or ""
        sid = ref.split(":", 1)[0] if r["kind"] in ("levelup", "read", "video", "lesson", "lab", "sandbox") else None
        if r["kind"] == "item":
            if bank is None:
                from . import items
                bank = items.all_items()
            it = bank.get(ref.split(":", 1)[-1].split("#", 1)[0])
            sid = it["skill_id"] if it else None
        if sid in skill_ids:
            got += r["xp"]
    return got


def skill_name(sid):
    return data.skills().get(sid, {}).get("name", sid)
