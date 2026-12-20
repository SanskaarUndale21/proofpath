"""Competitive but fair leaderboards: boards, periods, weekly leagues, follows, spotlight. Across the whole user base.

Two rankings, never mixed:
  Effort        XP from the append-only ledger (xp.py: daily caps per activity, diminishing XP for repeats, rate limit).
  Proven skill  proof points from VERIFIED evidence only: proctored checks, work tasks, interactive checks, AI interviews,
                the technical round and defended projects. Evidence with a proctoring risk of review or high, or marked
                flagged, does not count until a person clears it (detail.review == "cleared"). XP never enters this score.
                Proof points: each skill's best verified level (1: 10, 2: 25, 3: 45, 4: 70), top 8 skills, plus a
                defended project 40 or a verified project 25, plus 15 for a clear AI interview and 15 for a clear technical round.
                On a track or role board only that track's or role's skills count. College, marks, gender and names are never used.

Boards: global, track (field), role, city, state, college (only when the learner set one), friends (follow by handle).
Periods: week (Monday 00:00 UTC), month, all time. A period score is what was earned inside the period.
Privacy: a hidden learner is on no board and in no league (they still see their own numbers). Others see a handle or
initials, never a full name, and can choose a blind code. A board with fewer than MIN_GROUP people shows no rows.
Leagues: weekly Effort leagues, divisions Bronze to Diamond, groups of about 30. At the weekly reset the top 5 move up
and the bottom 5 move down (bottom only when the group has more than 10). Finishes earn league badges.
Spotlight: learners who opt in can be browsed by recruiters as blind codes ("top proven this month"). It never filters
or ranks an application; it is a way to be found, not a gate.
"""
import hashlib
import math
from datetime import datetime, timedelta, timezone

from . import data, db, profile

DIVISIONS = ["Bronze", "Silver", "Gold", "Platinum", "Diamond"]
GROUP_SIZE = 30
PROMOTE = 5
DEMOTE = 5
DEMOTE_MIN_GROUP = 11       # bottom 5 only move down when the group has more than 10 people
MIN_GROUP = 5               # privacy: smaller boards show no rows
MIN_FRIENDS = 3             # friends board: you plus at least 2 visible friends
VERIFIED = {"items", "sandbox", "task", "interactive", "interview", "technical", "project", "seed"}  # seed: the kit's simulated past checks
LEVEL_PTS = {0: 0, 1: 10, 2: 25, 3: 45, 4: 70}
TOP_SKILLS = 8
PROJECT_PTS = {"defended": 40, "verified": 25}
IV_PTS = 15
TECH_PTS = 15
BOARDS = ["global", "track", "role", "city", "state", "college", "friends"]
PERIODS = ["week", "month", "all"]
METRICS = ["proof", "effort"]
NAME_MODES = ["handle", "initials", "code"]
LB_NS = "leaderboard"
TOP_PCT = 10
SPOT_DAYS = 30

_READY = {"v": False}


def ensure():
    if _READY["v"]:
        return
    with db.conn() as c:
        c.execute("CREATE TABLE IF NOT EXISTS follows(follower TEXT, followee TEXT, created_at TEXT)")
        c.execute("CREATE TABLE IF NOT EXISTS league_state(learner_id TEXT PRIMARY KEY, division INT DEFAULT 0, updated_at TEXT)")
        c.execute("CREATE TABLE IF NOT EXISTS league_members(week TEXT, learner_id TEXT, division INT, grp TEXT, xp INT DEFAULT 0, "
                  "place INT, size INT, result TEXT, new_division INT)")
        c.execute("CREATE TABLE IF NOT EXISTS league_weeks(week TEXT PRIMARY KEY, assigned_at TEXT, finalized_at TEXT)")
        c.execute("CREATE INDEX IF NOT EXISTS lm_week ON league_members(week, learner_id)")
        c.execute("CREATE INDEX IF NOT EXISTS fo_follower ON follows(follower)")
    _READY["v"] = True


# ---------------------------------------------------------------- time
def _now(now=None):
    return now or datetime.now(timezone.utc)


def iso(dt):
    return dt.strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"


def week_start(now=None):
    d = _now(now)
    m = (d - timedelta(days=d.weekday())).date()
    return datetime(m.year, m.month, m.day, tzinfo=timezone.utc)


def week_key(now=None):
    return week_start(now).date().isoformat()


def month_start(now=None):
    d = _now(now)
    return datetime(d.year, d.month, 1, tzinfo=timezone.utc)


def period_start(period, now=None):
    if period == "week":
        return week_start(now)
    if period == "month":
        return month_start(now)
    return None


def _h(s):
    return int(hashlib.sha1(s.encode()).hexdigest()[:8], 16)


# ---------------------------------------------------------------- people, names, settings
def _meta_of(lid):
    with db.conn() as c:
        r = c.execute("SELECT meta_json FROM learners WHERE id=?", (lid,)).fetchone()
    if not r:
        raise KeyError("learner not found")
    return db.loads(r["meta_json"]) or {}


def _save_meta(lid, m):
    with db.conn() as c:
        c.execute("UPDATE learners SET meta_json=? WHERE id=?", (db.dumps(m), lid))


def _clean_handle(h):
    h = (h or "").strip()
    if not h or "@" in h or h.startswith("u_") or len(h) > 24:
        return None
    return h


def people():
    """{lid: person} for every learner. Only what boards need; never marks, college tier or gender."""
    out = {}
    fmap = {}
    for f in data.fields():
        for r in f.get("role_ids", []):
            fmap.setdefault(r, f["id"])
    with db.conn() as c:
        users = {}
        for r in c.execute("SELECT learner_id, handle FROM users WHERE role='learner' AND learner_id IS NOT NULL"):
            users.setdefault(r["learner_id"], r["handle"])
        for r in c.execute("SELECT id, display_name, target_role, is_mock, meta_json FROM learners"):
            m = db.loads(r["meta_json"]) or {}
            out[r["id"]] = {
                "lid": r["id"], "name": r["display_name"] or "", "role": r["target_role"], "field": fmap.get(r["target_role"]),
                "handle": _clean_handle(users.get(r["id"])) or _clean_handle(m.get("handle")),
                "has_user": r["id"] in users, "hidden": bool(m.get("rank_hidden")),
                "name_mode": m.get("rank_name") if m.get("rank_name") in NAME_MODES else "handle",
                "city": (m.get("city") or "").strip(), "state": (m.get("state") or "").strip(),
                "college": (m.get("institution") or "").strip(), "spotlight": bool(m.get("spotlight")),
                "mock": bool(r["is_mock"])}
    return out


def initials(p):
    parts = [w for w in (p["name"] or "").replace(".", " ").split() if w]
    base = ".".join(w[0].upper() for w in parts[:2]) or "L"
    city = (p.get("city") or "").strip() if hasattr(p, "get") else ""
    return f"{base}., {city}" if city else f"{base}. #{_h('ini:' + p['lid']) % 90 + 10}"


def label(p, codes=None):
    mode = p["name_mode"]
    if mode == "handle" and p["handle"]:
        return "@" + p["handle"]
    if mode == "code" and codes:
        return codes.get(p["lid"]) or initials(p)
    return initials(p)


def settings(lid):
    m = _meta_of(lid)
    p = people().get(lid) or {}
    return {"hidden": bool(m.get("rank_hidden")), "name_mode": m.get("rank_name") if m.get("rank_name") in NAME_MODES else "handle",
            "city": m.get("city") or "", "state": m.get("state") or "", "institution": m.get("institution") or "",
            "spotlight": bool(m.get("spotlight")), "handle": p.get("handle"), "shown_as": label(p) if p else None}


def set_settings(lid, b):
    m = _meta_of(lid)
    if b.get("hidden") is not None:
        m["rank_hidden"] = bool(b["hidden"])
    if b.get("name_mode") is not None:
        if b["name_mode"] not in NAME_MODES:
            raise ValueError("name_mode must be handle, initials or code")
        m["rank_name"] = b["name_mode"]
    for k, mk in (("city", "city"), ("state", "state"), ("institution", "institution")):
        if b.get(k) is not None:
            v = " ".join(str(b[k]).split())[:60]
            if v:
                m[mk] = v
            else:
                m.pop(mk, None)
    if b.get("spotlight") is not None:
        m["spotlight"] = bool(b["spotlight"])
    _save_meta(lid, m)
    return settings(lid)


# ---------------------------------------------------------------- follows
def _resolve(handle):
    h = (handle or "").strip().lstrip("@").lower()
    if not h:
        return None
    for lid, p in people().items():
        if p["handle"] and p["handle"].lower() == h:
            return lid
    return None


def follow(lid, handle):
    ensure()
    other = _resolve(handle)
    if not other:
        raise KeyError("no learner with that handle")
    if other == lid:
        raise ValueError("you cannot follow yourself")
    with db.conn() as c:
        if not c.execute("SELECT 1 FROM follows WHERE follower=? AND followee=?", (lid, other)).fetchone():
            c.execute("INSERT INTO follows(follower, followee, created_at) VALUES(?,?,?)", (lid, other, db.now()))
    return following(lid)


def unfollow(lid, handle):
    ensure()
    other = _resolve(handle)
    if other:
        with db.conn() as c:
            c.execute("DELETE FROM follows WHERE follower=? AND followee=?", (lid, other))
    return following(lid)


def _following_ids(lid):
    ensure()
    with db.conn() as c:
        return [r["followee"] for r in c.execute("SELECT followee FROM follows WHERE follower=? ORDER BY created_at", (lid,))]


def following(lid):
    ps = people()
    out = []
    for f in _following_ids(lid):
        p = ps.get(f)
        if p and p["handle"]:
            out.append({"handle": p["handle"], "hidden": p["hidden"]})   # a hidden friend stays off the board
    return {"following": out}


# ---------------------------------------------------------------- scores
def flagged(detail):
    d = detail or {}
    if d.get("review") == "cleared":
        return False
    if d.get("flagged") or d.get("review") == "flagged":
        return True
    return ((d.get("proctor") or {}).get("risk") or "") in ("review", "high")


def _load(ids=None):
    """Bulk rows per learner: verified evidence, projects, XP events."""
    E, P, X = {}, {}, {}
    with db.conn() as c:
        for r in c.execute("SELECT id, learner_id, skill_id, source, level, detail_json, created_at FROM evidence"):
            if r["source"] not in VERIFIED or (ids is not None and r["learner_id"] not in ids):
                continue
            if r["source"] != "seed" and flagged(db.loads(r["detail_json"])):
                continue
            E.setdefault(r["learner_id"], []).append({"id": r["id"], "skill_id": r["skill_id"], "source": r["source"],
                                                       "level": r["level"] or 0, "created_at": r["created_at"] or ""})
        for r in c.execute("SELECT learner_id, report_json, defense_json, status, created_at FROM projects WHERE owner<>'proof'"):
            if ids is not None and r["learner_id"] not in ids:
                continue
            rep = db.loads(r["report_json"]) or {}
            kind = "defended" if r["status"] == "defended" else "verified" if rep.get("band") == "verified" else None
            if kind:
                P.setdefault(r["learner_id"], []).append((r["created_at"] or "", PROJECT_PTS[kind]))
        for r in c.execute("SELECT learner_id, xp, created_at FROM xp_events"):
            if ids is not None and r["learner_id"] not in ids:
                continue
            X.setdefault(r["learner_id"], []).append((r["created_at"] or "", r["xp"] or 0))
    for lst in E.values():
        lst.sort(key=lambda e: (e["created_at"], e["id"]), reverse=True)   # latest first, as profile._combine expects
    return E, P, X


def verified_levels(evs, until=None, skills=None):
    by = {}
    for e in evs:
        if until and e["created_at"] >= until:
            continue
        if skills is not None and e["skill_id"] not in skills:
            continue
        by.setdefault(e["skill_id"], []).append(e)
    return {s: profile._combine(lst)[0] for s, lst in by.items()}


def proof_points(evs, projs, until=None, skills=None):
    lv = verified_levels(evs, until, skills)
    pts = sum(sorted((LEVEL_PTS.get(min(4, max(0, v)), 0) for v in lv.values()), reverse=True)[:TOP_SKILLS])
    pts += max((p for at, p in projs if not until or at < until), default=0)
    srcs = {e["source"] for e in evs if not until or e["created_at"] < until}
    pts += IV_PTS * ("interview" in srcs) + TECH_PTS * ("technical" in srcs)
    return pts


def xp_between(xs, start=None, end=None):
    return sum(x for at, x in xs if (not start or at >= start) and (not end or at < end))


def streak_days(xs, now=None):
    days = {at[:10] for at, _ in xs}
    d = _now(now).date()
    if d.isoformat() not in days:
        d -= timedelta(days=1)
    n = 0
    while d.isoformat() in days:
        n += 1
        d -= timedelta(days=1)
    return n


def _metric(metric, lid, E, P, X, start, end, skills):
    if metric == "effort":
        return xp_between(X.get(lid, []), start, end)
    now_pts = proof_points(E.get(lid, []), P.get(lid, []), end, skills)
    if not start:
        return now_pts
    return max(0, now_pts - proof_points(E.get(lid, []), P.get(lid, []), start, skills))


# ---------------------------------------------------------------- boards
def _role_skills(role_id):
    r = data.roles().get(role_id)
    return {x["skill_id"] for x in r["required_skills"]} if r else set()


def _scope(board, me, ps, field=None, role=None):
    """Members (lids, hidden removed except me), skills filter, scope info, or a 'need' when the board needs a setting."""
    lid = me["lid"]
    vis = {k for k, p in ps.items() if not p["hidden"]} | {lid}
    if board == "global":
        return vis, None, {"kind": "global", "title": "Everyone"}, None
    if board == "track":
        fid = field or me["field"]
        f = next((x for x in data.fields() if x["id"] == fid), None)
        if not f:
            raise ValueError("unknown track")
        roles = set(f["role_ids"])
        skills = set().union(*[_role_skills(r) for r in roles]) if roles else set()
        return {k for k in vis if ps[k]["role"] in roles} | {lid}, skills, {"kind": "track", "id": fid, "title": f["name"]}, None
    if board == "role":
        rid = role or me["role"]
        if rid not in data.roles():
            raise ValueError("unknown role")
        return ({k for k in vis if ps[k]["role"] == rid} | {lid}, _role_skills(rid),
                {"kind": "role", "id": rid, "title": data.roles()[rid]["title"]}, None)
    if board in ("city", "state", "college"):
        mine = me[board]
        if not mine:
            return {lid}, None, {"kind": board, "title": ""}, board
        return ({k for k in vis if ps[k][board].lower() == mine.lower()} | {lid}, None, {"kind": board, "title": mine}, None)
    if board == "friends":
        fr = [f for f in _following_ids(lid) if f in vis]
        if not fr:
            return {lid}, None, {"kind": "friends", "title": ""}, "follow"
        return set(fr) | {lid}, None, {"kind": "friends", "title": ""}, None
    raise ValueError("unknown board")


def _rank(scores):
    """{lid: score} -> {lid: competition rank} (ties share a place)."""
    vals = sorted(scores.values(), reverse=True)
    first = {}
    for i, v in enumerate(vals):
        first.setdefault(v, i + 1)
    return {k: first[v] for k, v in scores.items()}


def board(viewer, board="global", period="week", metric="proof", field=None, role=None, limit=50, now=None):
    if board not in BOARDS:
        raise ValueError("unknown board")
    if period not in PERIODS:
        raise ValueError("unknown period")
    if metric not in METRICS:
        raise ValueError("unknown ranking")
    ensure()
    ps = people()
    me = ps.get(viewer)
    if not me:
        raise KeyError("learner not found")
    members, skills, scope, need = _scope(board, me, ps, field, role)
    n = _now(now)
    end, start = iso(n), period_start(period, n)
    start = iso(start) if start else None
    yday = n - timedelta(days=1)
    pstart_y = period_start(period, yday)
    E, P, X = _load(members)
    sc = {k: _metric(metric, k, E, P, X, start, end, skills) for k in members}
    # yesterday, in yesterday's window: arrows show the change since then
    prev = {k: _metric(metric, k, E, P, X, iso(pstart_y) if pstart_y else None, iso(yday), skills) for k in members}
    rk, rk_prev = _rank(sc), _rank(prev)
    # "you passed N people this week": all-time standing now vs 7 days ago, same board and ranking
    wk = iso(n - timedelta(days=7))
    all_now = sc if period == "all" else {k: _metric(metric, k, E, P, X, None, end, skills) for k in members}
    all_then = {k: _metric(metric, k, E, P, X, None, wk, skills) for k in members}
    passed = sum(1 for k in members if k != viewer and all_then[k] > all_then[viewer] and all_now[k] < all_now[viewer])
    min_n = MIN_FRIENDS if board == "friends" else MIN_GROUP
    too_small = need is None and len(members) < min_n
    codes = {}
    if any(ps[k]["name_mode"] == "code" for k in members):
        from .hire.core import aliases
        codes = aliases(LB_NS, [k for k in members if ps[k]["name_mode"] == "code"])
    order = sorted(members, key=lambda k: (-sc[k], rk[k], label(ps[k], codes).lower(), k))

    def row(k):
        p = ps[k]
        r = {"label": "You" if k == viewer else label(p, codes), "you": k == viewer, "rank": rk[k], "score": sc[k],
             "move": (rk_prev[k] - rk[k]) if prev[k] > 0 or sc[k] > 0 else 0, "new": prev[k] == 0 and sc[k] > 0}
        if metric == "effort":
            r["streak"] = streak_days(X.get(k, []), n)
        else:
            r["skills"] = len([v for v in verified_levels(E.get(k, []), end, skills).values() if v > 0])
        return r
    rows = [] if (too_small or need) else [row(k) for k in order if sc[k] > 0 or k == viewer][:limit]
    mine = row(viewer)
    total = len(members)
    above = [k for k in members if sc[k] > sc[viewer]]
    nxt = min((sc[k] for k in above), default=None)
    you = {**mine, "percentile": round(100 * sum(1 for k in members if sc[k] < sc[viewer]) / max(1, total - 1)) if total > 1 else 100,
           "passed_week": passed, "to_next": (nxt - sc[viewer]) if nxt is not None else 0, "hidden": me["hidden"],
           "in_list": any(r["you"] for r in rows)}
    return {"board": board, "period": period, "metric": metric, "scope": scope, "need": need, "too_small": too_small,
            "min_group": min_n, "total": total if not too_small else None, "rows": rows, "zero": sum(1 for k in members if sc[k] <= 0),
            "you": you, "fields": [{"id": f["id"], "name": f["name"]} for f in data.fields()],
            "how": HOW[metric], "never": NEVER}


HOW = {"proof": "Proof points from verified evidence only: each skill's best verified level (level 1: 10, 2: 25, 3: 45, 4: 70, "
                "top 8 skills), a defended project 40 or verified project 25, a clear AI interview 15, a clear technical round 15. "
                "Flagged attempts count only after a person reviews them. XP never counts here.",
       "effort": "XP for real work: lessons, checks, practice and interviews. Daily caps per activity, less XP for repeating easy "
                 "items, and a rate limit keep it fair. XP shows effort, not skill."}
NEVER = "College, marks, gender, age and full names are never used to rank. Others see your handle, initials or a code."


# ---------------------------------------------------------------- leagues
def _division(lid):
    with db.conn() as c:
        r = c.execute("SELECT division FROM league_state WHERE learner_id=?", (lid,)).fetchone()
    return int(r["division"]) if r else 0


def _set_division(c, lid, div):
    if c.execute("SELECT 1 FROM league_state WHERE learner_id=?", (lid,)).fetchone():
        c.execute("UPDATE league_state SET division=?, updated_at=? WHERE learner_id=?", (div, db.now(), lid))
    else:
        c.execute("INSERT INTO league_state(learner_id, division, updated_at) VALUES(?,?,?)", (lid, div, db.now()))


def assign(week, ps=None, only=None):
    """Place every visible learner of `week` into a division group of about GROUP_SIZE. Late joiners go to the smallest
    group of their division. Idempotent."""
    ensure()
    ps = ps or people()
    with db.conn() as c:
        have = {r["learner_id"] for r in c.execute("SELECT learner_id FROM league_members WHERE week=?", (week,))}
        state = {r["learner_id"]: int(r["division"]) for r in c.execute("SELECT learner_id, division FROM league_state")}
        todo = [k for k, p in ps.items() if not p["hidden"] and k not in have and (only is None or k in only)]
        if not todo:
            return 0
        fresh = not have
        by_div = {}
        for k in todo:
            by_div.setdefault(state.get(k, 0), []).append(k)
        for div, lst in by_div.items():
            lst.sort(key=lambda k: _h(f"{week}:{k}"))
            if fresh:
                ng = max(1, math.ceil(len(lst) / GROUP_SIZE))
                for i, k in enumerate(lst):
                    c.execute("INSERT INTO league_members(week, learner_id, division, grp) VALUES(?,?,?,?)",
                              (week, k, div, f"{week}:{div}:{i % ng}"))
            else:
                sizes = {}
                for r in c.execute("SELECT grp, COUNT(*) AS n FROM league_members WHERE week=? AND division=? GROUP BY grp", (week, div)):
                    sizes[r["grp"]] = r["n"]
                for k in lst:
                    g = min(sizes, key=lambda x: (sizes[x], x)) if sizes and min(sizes.values()) < GROUP_SIZE else f"{week}:{div}:{len(sizes)}"
                    sizes[g] = sizes.get(g, 0) + 1
                    c.execute("INSERT INTO league_members(week, learner_id, division, grp) VALUES(?,?,?,?)", (week, k, div, g))
            for k in lst:
                if k not in state:
                    _set_division(c, k, div)
        if not c.execute("SELECT 1 FROM league_weeks WHERE week=?", (week,)).fetchone():
            c.execute("INSERT INTO league_weeks(week, assigned_at) VALUES(?,?)", (week, db.now()))
    return len(todo)


def _week_bounds(week):
    s = datetime.fromisoformat(week).replace(tzinfo=timezone.utc)
    return iso(s), iso(s + timedelta(days=7))


def _group_xp(week, members, X=None):
    s, e = _week_bounds(week)
    X = X if X is not None else _load(set(members))[2]
    return {k: xp_between(X.get(k, []), s, e) for k in members}


def _standings(week, grp_members, X=None):
    xp = _group_xp(week, grp_members, X)
    order = sorted(grp_members, key=lambda k: (-xp[k], _h(f"tie:{week}:{k}")))
    return order, xp


def finalize(week, notify_users=True):
    """Close one week: places, promotions, demotions, badges. Idempotent (a finalized week is skipped)."""
    ensure()
    with db.conn() as c:
        w = c.execute("SELECT finalized_at FROM league_weeks WHERE week=?", (week,)).fetchone()
        if w and w["finalized_at"]:
            return {"week": week, "skipped": True}
        rows = [dict(r) for r in c.execute("SELECT learner_id, division, grp FROM league_members WHERE week=?", (week,))]
    groups = {}
    for r in rows:
        groups.setdefault(r["grp"], []).append(r)
    X = _load({r["learner_id"] for r in rows})[2]
    moved = {"promoted": 0, "demoted": 0, "stayed": 0}
    results = []
    with db.conn() as c:
        for g, mem in groups.items():
            div = {m["learner_id"]: m["division"] for m in mem}
            order, xp = _standings(week, list(div), X)
            n = len(order)
            for i, k in enumerate(order):
                place, d = i + 1, div[k]
                res, nd = "stayed", d
                if place <= PROMOTE and xp[k] > 0 and d < len(DIVISIONS) - 1:
                    res, nd = "promoted", d + 1
                elif n >= DEMOTE_MIN_GROUP and place > n - DEMOTE and d > 0:
                    res, nd = "demoted", d - 1
                moved[res] += 1
                c.execute("UPDATE league_members SET xp=?, place=?, size=?, result=?, new_division=? WHERE week=? AND learner_id=?",
                          (xp[k], place, n, res, nd, week, k))
                _set_division(c, k, nd)
                results.append((k, res, place, d, nd))
        if c.execute("SELECT 1 FROM league_weeks WHERE week=?", (week,)).fetchone():
            c.execute("UPDATE league_weeks SET finalized_at=? WHERE week=?", (db.now(), week))
        else:
            c.execute("INSERT INTO league_weeks(week, assigned_at, finalized_at) VALUES(?,?,?)", (week, db.now(), db.now()))
    if notify_users:
        ps = people()
        for k, res, place, d, nd in results:
            if ps.get(k, {}).get("has_user") and res != "stayed":
                try:
                    from . import notify
                    notify.notify("league_result", k, {"link": "/l/rank?view=league", "kind": "league",
                                                       "division": DIVISIONS[nd], "place": place, "result": res})
                except Exception:
                    pass
    return {"week": week, **moved}


def weekly_reset(now=None, notify_users=True):
    """Finalize every past week that is still open, then place everyone in this week's groups."""
    ensure()
    wk = week_key(now)
    with db.conn() as c:
        open_weeks = [r["week"] for r in c.execute("SELECT week FROM league_weeks WHERE finalized_at IS NULL AND week < ? ORDER BY week", (wk,))]
    done = [finalize(w, notify_users) for w in open_weeks]
    placed = assign(wk)
    return {"week": wk, "finalized": done, "placed": placed}


def _badges(lid):
    with db.conn() as c:
        rows = [dict(r) for r in c.execute("SELECT week, division, place, result FROM league_members WHERE learner_id=? AND place IS NOT NULL "
                                           "ORDER BY week DESC", (lid,))]
    out = []
    for r in rows:
        if r["place"] == 1:
            out.append({"id": f"first:{r['week']}", "kind": "first", "division": DIVISIONS[r["division"]], "week": r["week"]})
        elif r["place"] <= 3:
            out.append({"id": f"podium:{r['week']}", "kind": "podium", "division": DIVISIONS[r["division"]], "week": r["week"], "place": r["place"]})
        elif r["result"] == "promoted":
            out.append({"id": f"promoted:{r['week']}", "kind": "promoted", "division": DIVISIONS[r["division"]], "week": r["week"]})
    return out[:12]


def league(viewer, now=None):
    ensure()
    ps = people()
    me = ps.get(viewer)
    if not me:
        raise KeyError("learner not found")
    n = _now(now)
    weekly_reset(n)                     # lazy: a missed cron still closes last week before anyone looks
    wk = week_key(n)
    base = {"week": wk, "ends_at": iso(week_start(n) + timedelta(days=7)), "divisions": DIVISIONS,
            "promote": PROMOTE, "demote": DEMOTE, "badges": _badges(viewer), "last": None, "recap": None}
    with db.conn() as c:
        last = c.execute("SELECT week, division, place, size, xp, result, new_division FROM league_members WHERE learner_id=? AND week<? "
                         "AND place IS NOT NULL ORDER BY week DESC LIMIT 1", (viewer, wk)).fetchone()
    if last:
        last = dict(last)
        base["last"] = {**last, "from": DIVISIONS[last["division"]], "to": DIVISIONS[last["new_division"] if last["new_division"] is not None else last["division"]]}
        E, P, _ = _load({viewer})
        s, e = _week_bounds(last["week"])
        base["recap"] = {"week": last["week"], "xp": last["xp"], "place": last["place"], "size": last["size"], "result": last["result"],
                         "proof": max(0, proof_points(E.get(viewer, []), P.get(viewer, []), e) - proof_points(E.get(viewer, []), P.get(viewer, []), s))}
    if me["hidden"]:
        return {**base, "hidden": True, "division": _division(viewer), "division_name": DIVISIONS[_division(viewer)], "rows": []}
    with db.conn() as c:
        r = c.execute("SELECT division, grp FROM league_members WHERE week=? AND learner_id=?", (wk, viewer)).fetchone()
    if not r:
        assign(wk, ps, only={viewer})
        with db.conn() as c:
            r = c.execute("SELECT division, grp FROM league_members WHERE week=? AND learner_id=?", (wk, viewer)).fetchone()
    div, grp = int(r["division"]), r["grp"]
    with db.conn() as c:
        mem = [x["learner_id"] for x in c.execute("SELECT learner_id FROM league_members WHERE week=? AND grp=?", (wk, grp))]
    mem = [k for k in mem if k in ps and (not ps[k]["hidden"] or k == viewer)]
    X = _load(set(mem))[2]
    order, xp = _standings(wk, mem, X)
    size = len(order)
    codes = {}
    if any(ps[k]["name_mode"] == "code" for k in mem):
        from .hire.core import aliases
        codes = aliases(LB_NS, [k for k in mem if ps[k]["name_mode"] == "code"])
    rows = []
    for i, k in enumerate(order):
        place = i + 1
        zone = ("up" if place <= PROMOTE and div < len(DIVISIONS) - 1 else
                "down" if size >= DEMOTE_MIN_GROUP and place > size - DEMOTE and div > 0 else "")
        rows.append({"label": "You" if k == viewer else label(ps[k], codes), "you": k == viewer, "place": place, "xp": xp[k],
                     "zone": zone, "streak": streak_days(X.get(k, []), n)})
    mine = next(x for x in rows if x["you"])
    ahead = rows[mine["place"] - 2] if mine["place"] > 1 else None
    return {**base, "hidden": False, "division": div, "division_name": DIVISIONS[div], "group_size": size, "rows": rows,
            "you": {**mine, "to_pass": (ahead["xp"] - mine["xp"] + 1) if ahead else 0,
                    "to_promote": max(0, rows[min(PROMOTE, size) - 1]["xp"] - mine["xp"] + 1) if mine["place"] > PROMOTE and div < len(DIVISIONS) - 1 else 0}}


# ---------------------------------------------------------------- recruiter side: spotlight and top 10% proven
def _recent_skill(E, lid, skill, since):
    evs = [e for e in E.get(lid, []) if e["skill_id"] == skill]
    recent = [e for e in evs if e["created_at"] >= since and e["source"] != "seed"] or \
             [e for e in evs if e["created_at"] >= since]
    if not recent:
        return None
    return profile._combine(evs)[0], max(e["created_at"] for e in recent)


def top_proven(skill, days=SPOT_DAYS, pct=TOP_PCT, now=None):
    """Learners in the top `pct`% proven in `skill` this month: ranked by verified level on the skill among everyone
    (visible) with verified proof on it in the window. Returns the opt-in subset only, best first."""
    if skill not in data.skills():
        raise ValueError("unknown skill")
    ps = people()
    since = iso(_now(now) - timedelta(days=days))
    E, _, _ = _load({k for k, p in ps.items() if not p["hidden"]})
    cohort = []
    for k in E:
        got = _recent_skill(E, k, skill, since)
        if got and got[0] > 0:
            cohort.append((k, got[0], got[1]))
    if not cohort:
        return []
    cohort.sort(key=lambda x: (-x[1], "".join(chr(255 - ord(ch)) for ch in x[2]), x[0]))
    cut = max(1, math.ceil(len(cohort) * pct / 100))
    bar = cohort[cut - 1][1]
    top = [x for x in cohort if x[1] >= bar][:max(cut, 1) * 2]   # ties at the bar stay in
    return [{"lid": k, "level": lv, "at": at, "cohort": len(cohort)} for k, lv, at in top if ps[k]["spotlight"]]


def spotlight(field=None, now=None, limit=24):
    """Top proven this month across skills, opt-in learners only. Per learner: proof points earned in the last 30 days."""
    ps = people()
    pool = {k for k, p in ps.items() if p["spotlight"] and not p["hidden"] and (not field or p["field"] == field)}
    n = _now(now)
    end, start = iso(n), iso(n - timedelta(days=SPOT_DAYS))
    E, P, _ = _load(pool)
    rows = []
    for k in pool:
        got = proof_points(E.get(k, []), P.get(k, []), end) - proof_points(E.get(k, []), P.get(k, []), start)
        if got > 0:
            rows.append((k, got, proof_points(E.get(k, []), P.get(k, []), end)))
    rows.sort(key=lambda x: (-x[1], -x[2], x[0]))
    return [{"lid": k, "month": g, "total": t} for k, g, t in rows[:limit]]


# ---------------------------------------------------------------- demo data (mock learners only)
CITIES = [("Hubballi", "Karnataka"), ("Dharwad", "Karnataka"), ("Belagavi", "Karnataka"), ("Bengaluru", "Karnataka"),
          ("Mysuru", "Karnataka"), ("Kalaburagi", "Karnataka"), ("Pune", "Maharashtra"), ("Kolhapur", "Maharashtra")]
COLLEGES = ["KLE Tech (demo)", "Hubballi Polytechnic (demo)", "Dharwad Science College (demo)", "Belagavi Engineering (demo)"]
DEMO_KINDS = [("lesson", 10), ("item", 15), ("item", 20), ("sandbox", 25), ("read", 10), ("video", 5), ("reprove", 10), ("challenge", 20)]


def seed_demo(now=None):
    """Make leagues and boards look alive with mock learners only: handles, cities, some colleges, spotlight opt-ins,
    five weeks of XP, a few recent proof gains, divisions, a finished last week and follows for the demo accounts.
    Idempotent: demo XP carries ref 'demo:*' and is replaced on every run."""
    ensure()
    n = _now(now)
    with db.conn() as c:
        mocks = [dict(r) for r in c.execute("SELECT id, display_name, target_role, meta_json FROM learners WHERE is_mock=1 ORDER BY id")]
        handles = {r["learner_id"]: r["handle"] for r in c.execute("SELECT learner_id, handle FROM users WHERE role='learner'")}
    if not mocks:
        return {"mocks": 0}
    taken = {h.lower() for h in handles.values() if h}
    demo_ids = {k for k, v in handles.items() if v in ("asha", "imran")}
    last_start = week_start(n) - timedelta(days=7)
    xp_rows, ev_rows = [], []
    for i, L in enumerate(mocks):
        lid = L["id"]
        h = _h("demo:" + lid)
        m = db.loads(L["meta_json"]) or {}
        if not handles.get(lid):
            base = "".join(ch for ch in (L["display_name"] or "learner").lower() if ch.isalnum())[:12] or "learner"
            cand = f"{base}{h % 90 + 10}"
            while cand in taken:
                cand = f"{base}{_h(cand) % 900 + 100}"
            taken.add(cand)
            m["handle"] = cand
        city, state = CITIES[h % len(CITIES)]
        m.setdefault("city", city)
        m.setdefault("state", state)
        if (h >> 4) % 3 != 0:
            m.setdefault("institution", COLLEGES[(h >> 6) % len(COLLEGES)])
        m.setdefault("spotlight", (h >> 9) % 5 < 3)
        if (h >> 12) % 4 == 0:
            m.setdefault("rank_name", "initials")
        if lid in demo_ids:   # the demo accounts: Hubballi, the demo college, shown by handle
            m.update({"city": "Hubballi", "state": "Karnataka", "institution": COLLEGES[0], "rank_name": "handle", "spotlight": True})
        L["meta"] = m
        # XP: activity level per learner, five weeks back
        act = 0.25 + ((h >> 14) % 70) / 100
        for d in range(35, -1, -1):
            day = n - timedelta(days=d)
            if d == 0 and day.hour < 2:
                continue
            if _h(f"day:{lid}:{d}") % 100 >= act * 100:
                continue
            for j in range(1 + _h(f"n:{lid}:{d}") % 3):
                kind, xp = DEMO_KINDS[_h(f"k:{lid}:{d}:{j}") % len(DEMO_KINDS)]
                at = day.replace(hour=min(23, 8 + j * 3), minute=_h(f"m:{lid}:{d}:{j}") % 60, second=0, microsecond=0)
                if at > n:
                    at = n - timedelta(minutes=5 + j)
                xp_rows.append((lid, kind, f"demo:{d}:{j}", xp, iso(at)))
        if lid in demo_ids:   # the demo accounts had a strong last week, so the promotion banner and recap show
            for d in range(7):
                at = (last_start + timedelta(days=d)).replace(hour=19, minute=10 + d)
                xp_rows.append((lid, "item", f"demo:last:{d}", 60, iso(at)))
        # proof gains: about 4 in 10 mock learners proved one skill a level higher recently (simulated, like the kit)
        if (h >> 18) % 10 < 4 and lid not in demo_ids:   # the demo accounts' proof is pinned by demo.story()
            ev_rows.append((lid, (h >> 22) % 26, n - timedelta(days=(h >> 24) % 26, hours=1)))
    with db.conn() as c:
        c.execute("DELETE FROM xp_events WHERE ref LIKE 'demo:%'")
        c.execute("DELETE FROM evidence WHERE source='seed' AND detail_json LIKE '%\"demo_rank\": true%'")
        for L in mocks:
            c.execute("UPDATE learners SET meta_json=? WHERE id=?", (db.dumps(L["meta"]), L["id"]))
        c.executemany("INSERT INTO xp_events(learner_id,kind,ref,xp,created_at) VALUES(?,?,?,?,?)", xp_rows)
        levels = {}
        for r in c.execute("SELECT learner_id, skill_id, level FROM evidence WHERE source='seed' ORDER BY id"):
            levels.setdefault(r["learner_id"], {})[r["skill_id"]] = r["level"] or 0
    bumps = []
    for lid, pick, at in ev_rows:
        lv = levels.get(lid) or {}
        opts = sorted(s for s, v in lv.items() if v < 4)
        if not opts:
            continue
        s = opts[pick % len(opts)]
        bumps.append((lid, s, "seed", lv[s] + 1, db.dumps({"text": f"Re-proved at level {lv[s] + 1}, simulated recent check", "demo_rank": True}), iso(at)))
    with db.conn() as c:
        c.executemany("INSERT INTO evidence(learner_id,skill_id,source,level,detail_json,created_at) VALUES(?,?,?,?,?,?)", bumps)
        # divisions spread across all five; last week finished so banners, badges and recaps show
        c.execute("DELETE FROM league_members")
        c.execute("DELETE FROM league_weeks")
        for L in mocks:
            h = _h("div:" + L["id"])
            _set_division(c, L["id"], [0, 0, 0, 1, 1, 1, 2, 2, 3, 4][h % 10])
        demo = {r["learner_id"] for r in c.execute("SELECT learner_id FROM users WHERE role='learner' AND handle IN ('asha','imran')")}
        for lid in demo:
            _set_division(c, lid, 1)
    last = (week_start(n) - timedelta(days=7)).date().isoformat()
    assign(last)
    finalize(last, notify_users=False)
    assign(week_key(n))
    # demo accounts follow a few people with handles
    ps = people()
    with db.conn() as c:
        demo = {r["handle"]: r["learner_id"] for r in c.execute("SELECT learner_id, handle FROM users WHERE role='learner' AND handle IN ('asha','imran')")}
        others = sorted((k for k, p in ps.items() if p["mock"] and p["handle"] and k not in demo.values()), key=lambda k: _h("fr:" + k))[:6]
        for h, lid in demo.items():
            c.execute("DELETE FROM follows WHERE follower=?", (lid,))
            for o in [v for k, v in demo.items() if k != h] + others[:5]:
                c.execute("INSERT INTO follows(follower, followee, created_at) VALUES(?,?,?)", (lid, o, db.now()))
    return {"mocks": len(mocks), "xp": len(xp_rows), "proof": len(bumps)}


if __name__ == "__main__":
    import sys
    db.init_db()
    cmd = sys.argv[1] if len(sys.argv) > 1 else "reset"
    print(seed_demo() if cmd == "seed" else weekly_reset())
