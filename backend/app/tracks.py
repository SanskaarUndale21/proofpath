"""Tracks: the domains a learner chooses (Software, Finance, Cybersecurity, Law, Healthcare...). Owner: P3.

A track is a career field (content/fields.json) plus the role the learner aims for inside it.
Its PATHWAY is the gap map for that role in prerequisite order (gap.compute), turned into units:
one unit per skill, each a short chain  Read -> Watch -> Sandbox -> Checkpoint,  and an AI
interview after every two units. The checkpoint is always open ("test out"): learners who already
have a skill should never be forced through lessons. Everything else opens once the unit before
it has been started, so the path suggests an order without blocking anyone.
"""
from urllib.parse import quote_plus

from . import data, db, gap, items, profile, simitems, xp

LANG_NAME = {"en": "English", "hi": "Hindi", "kn": "Kannada"}
# Experiment canvas examples per track (ids from frontend/src/components/canvas/examples.js)
CANVAS = {"software": ["loop"], "ece": ["led", "gate", "rc"], "electrical": ["motor"], "chemical": ["titration"],
          "math": ["sine", "spring"], "ai": ["fraud"], "finance": ["emi", "npv"], "law": ["notice"]}
TAGLINE = {"software": "Code, data, testing and support", "ece": "Circuits, logic and embedded C",
           "electrical": "Power, machines and safety", "chemical": "Process, reactions and lab work",
           "math": "Algebra, probability and numbers", "ai": "Models, metrics and LLM apps",
           "finance": "Accounts, GST, banking and analysis", "law": "Contracts, drafting and compliance",
           "cyber": "Phishing, logs, access and incidents", "health": "Medical terms, labs, doses and coding"}
NEW = {"cyber", "health"}


def _field(tid):
    f = next((f for f in data.fields() if f["id"] == tid), None)
    if not f:
        raise KeyError("unknown track")
    return f


def _learner(lid):
    with db.conn() as c:
        L = c.execute("SELECT * FROM learners WHERE id=?", (lid,)).fetchone()
    if not L:
        raise KeyError("learner not found")
    return dict(L)


def _joined(lid):
    with db.conn() as c:
        return {r["track_id"]: dict(r) for r in c.execute(
            "SELECT * FROM learner_tracks WHERE learner_id=? ORDER BY last_at DESC", (lid,))}


def _progress(lid):
    with db.conn() as c:
        return [dict(r) for r in c.execute("SELECT kind, ref, skill_id, created_at FROM progress WHERE learner_id=?", (lid,))]


def active_id(lid, L=None):
    L = L or _learner(lid)
    f = data.field_of_role(L["target_role"])
    return f["id"] if f else None


def role_for(lid, tid, L=None, role_id=None):
    f = _field(tid)
    if role_id in f["role_ids"]:
        return role_id
    L = L or _learner(lid)
    if L["target_role"] in f["role_ids"]:  # the active track always follows the current target job
        return L["target_role"]
    j = _joined(lid).get(tid)
    if j and j["role_id"] in f["role_ids"]:
        return j["role_id"]
    return f["role_ids"][0]


def join(lid, tid, role_id=None, make_active=True):
    L = _learner(lid)
    f = _field(tid)
    role = role_id if role_id in f["role_ids"] else role_for(lid, tid, L)
    now = db.now()
    with db.conn() as c:
        if c.execute("SELECT 1 FROM learner_tracks WHERE learner_id=? AND track_id=?", (lid, tid)).fetchone():
            c.execute("UPDATE learner_tracks SET role_id=?, last_at=? WHERE learner_id=? AND track_id=?", (role, now, lid, tid))
        else:
            c.execute("INSERT INTO learner_tracks(learner_id,track_id,role_id,joined_at,last_at) VALUES(?,?,?,?,?)",
                      (lid, tid, role, now, now))
        if make_active:
            c.execute("UPDATE learners SET target_role=? WHERE id=?", (role, lid))
    if make_active:
        reconcile_focus(lid)
    return {"ok": True, "track_id": tid, "role_id": role}


def _ensure_active_joined(lid, L):
    """The learner's current role always counts as an ongoing track (older accounts never 'joined')."""
    tid = active_id(lid, L)
    if tid and tid not in _joined(lid):
        join(lid, tid, L["target_role"], make_active=False)


# ---------------------------------------------------------------- list
def _card(f, levels=None, role=None, joined=None, active=False, lid=None):
    roles = data.roles()
    out = {"id": f["id"], "name": f["name"], "icon": f["icon"], "description": f["description"],
           "tagline": TAGLINE.get(f["id"], ""), "new": f["id"] in NEW,
           "roles": [{"role_id": r, "title": roles[r]["title"]} for r in f["role_ids"] if r in roles],
           "skill_count": len(data.field_skill_ids(f)), "joined": bool(joined), "active": active}
    if levels is not None and role:
        g = gap.compute(levels, role)
        req = [r for r in g["rows"] if not r["prereq_of"] or r["skill_id"] in
               {x["skill_id"] for x in roles[role]["required_skills"]}]
        req = {r["skill_id"]: r for r in req}.values()
        out.update({"role_id": role, "role": roles[role]["title"], "ready_pct": g["ready_pct"],
                    "met": sum(r["status"] == "met" for r in req), "total": len(list(req)),
                    "xp": xp.track_xp(lid, {r["skill_id"] for r in g["rows"]}) if lid else 0,
                    "last_at": (joined or {}).get("last_at")})
    return out


def list_tracks(lid=None):
    if not lid:
        return [_card(f) for f in data.fields()]
    L = _learner(lid)
    _ensure_active_joined(lid, L)
    levels = profile.levels(lid)
    joined, act = _joined(lid), active_id(lid, L)
    out = []
    for f in data.fields():
        j = joined.get(f["id"])
        out.append(_card(f, levels if j else None, role_for(lid, f["id"], L) if j else None, j, f["id"] == act, lid))
    return out


# ---------------------------------------------------------------- what a skill offers
def sims_for(sid):
    bank = items.all_items()
    seen, out = set(), []
    for it in bank.values():
        if it["skill_id"] == sid and simitems.is_sim(it):
            t = simitems.title(it)
            if t not in seen:
                seen.add(t)
                out.append({"item_id": it["id"], "title": t, "kind": it["type"]})
    return out


def tasks_for(sid):
    return [{"task_id": t, "kind": v["kind"], "prompt": v["en"]} for t, v in items.TASKS.items() if sid in v["skills"]]


def has_check(sid):
    return any(it["skill_id"] == sid for it in items.all_items().values()) or bool(tasks_for(sid))


# ---------------------------------------------------------------- pathway
def pathway(lid, tid, role_id=None):
    L = _learner(lid)
    f = _field(tid)
    role = role_for(lid, tid, L, role_id)
    is_active = active_id(lid, L) == tid and role == L["target_role"]
    want = _stored_focus(lid) if is_active else None
    prof = profile.build(lid)
    levels = {s["skill_id"]: s["level"] for s in prof["skills"]}
    prov = {s["skill_id"]: s.get("provisional", False) for s in prof["skills"]}
    g = gap.compute(levels, role)
    prog = _progress(lid)
    done = {(p["kind"], p["skill_id"]) for p in prog}
    n_interviews = sum(p["kind"] == "interview" for p in prog)
    rows = {}
    for r in g["rows"]:  # keep the required row when a skill is both prerequisite and required
        if r["skill_id"] not in rows or not r["prereq_of"]:
            rows[r["skill_id"]] = r
    focus = want if want in rows else None  # a stale focus (skill not in this pathway) counts as automatic
    units, open_next, current_set = [], True, bool(focus)
    for i, r in enumerate(rows.values()):
        sid = r["skill_id"]
        sims, canvas = sims_for(sid), CANVAS.get(tid, []) if i == 0 or not sims_for(sid) else []
        nodes = [
            {"kind": "read", "title": "Read the notes", "minutes": 10, "xp": xp.ONCE["read"], "done": ("read", sid) in done},
            {"kind": "watch", "title": "Watch a video", "minutes": 15, "xp": xp.ONCE["video"], "done": ("video", sid) in done},
            {"kind": "sandbox", "title": sims[0]["title"] if sims else ("Work case" if tasks_for(sid) else "Experiment"),
             "variant": "sim" if sims else ("case" if tasks_for(sid) else "experiment"), "minutes": 8, "xp": xp.DAILY["sandbox"], "done": ("sandbox", sid) in done,
             "sims": len(sims), "available": bool(sims or tasks_for(sid) or canvas)},
            {"kind": "check", "title": "Checkpoint", "minutes": 3, "xp": "up to 75",
             "done": r["status"] == "met", "available": has_check(sid)},
        ]
        started = any(n["done"] for n in nodes) or r["status"] != "unassessed"
        unit = {"skill_id": sid, "skill": r["skill"], "have": r["have"], "need": r["need"], "status": r["status"],
                "provisional": prov.get(sid, False), "prereq_of": r["prereq_of"], "nodes": nodes,
                "open": open_next, "current": sid == focus, "focus": sid == focus, "canvas": canvas}
        if sid == focus:
            unit["open"] = True
        if not current_set and r["status"] != "met":
            unit["current"] = current_set = True
            unit["open"] = True
        units.append(unit)
        open_next = started or r["status"] == "met"
        if (i + 1) % 2 == 0:  # interview after every two units
            units.append({"kind": "interview", "role_id": role, "title": "AI interview", "minutes": 10,
                          "done": n_interviews >= (i + 1) // 2, "open": open_next or started})
    roles = data.roles()
    req_ids = {x["skill_id"] for x in roles[role]["required_skills"]}
    req = [u for u in units if u.get("skill_id") in req_ids]
    return {"track": _card(f), "role_id": role, "role": roles[role]["title"],
            "roles": [{"role_id": r, "title": roles[r]["title"]} for r in f["role_ids"] if r in roles],
            "ready_pct": g["ready_pct"], "met": sum(u["status"] == "met" for u in req), "total": len(req),
            "units": units, "xp": xp.track_xp(lid, set(rows)), "active": active_id(lid, L) == tid,
            "focus": focus, "focus_mode": "manual" if focus else "auto"}


def _next_node(path):
    """First unfinished node of the current unit (or the next interview). A chosen focus skill goes first."""
    if path.get("focus"):
        u = next((x for x in path["units"] if x.get("skill_id") == path["focus"]), None)
        for n in (u or {}).get("nodes", []):
            if not n["done"] and n.get("available", True):
                return {"kind": n["kind"], "skill_id": u["skill_id"], "skill": u["skill"], "title": n["title"],
                        "variant": n.get("variant"), "minutes": n["minutes"], "focus": True}
        if u and u["status"] != "met":  # everything done but not yet proven: the checkpoint again
            chk = next((n for n in u["nodes"] if n["kind"] == "check"), None)
            if chk and chk.get("available", True):
                return {"kind": "check", "skill_id": u["skill_id"], "skill": u["skill"], "title": chk["title"],
                        "variant": None, "minutes": chk["minutes"], "focus": True}
    for u in path["units"]:
        if u.get("kind") == "interview":
            if not u["done"] and u["open"]:
                return {"kind": "interview", "role_id": u["role_id"], "title": "AI interview"}
            continue
        if u["status"] == "met":
            continue
        for n in u["nodes"]:
            if not n["done"] and n.get("available", True):
                return {"kind": n["kind"], "skill_id": u["skill_id"], "skill": u["skill"], "title": n["title"],
                        "variant": n.get("variant"), "minutes": n["minutes"]}
    return None


# ---------------------------------------------------------------- focus skill (what the learner is learning right now)
def _stored_focus(lid):
    with db.conn() as c:
        r = c.execute("SELECT skill_id FROM learner_focus WHERE learner_id=?", (lid,)).fetchone()
    return r["skill_id"] if r else None


def _focus_skills(path):
    return [{"skill_id": u["skill_id"], "skill": u["skill"], "have": u["have"], "need": u["need"], "status": u["status"],
             "provisional": u["provisional"], "foundation": bool(u["prereq_of"]), "focus": u["focus"]}
            for u in path["units"] if u.get("skill_id")]


def focus(lid):
    """The focus skill in the active track, and every skill of that track's pathway to choose from."""
    L = _learner(lid)
    _ensure_active_joined(lid, L)
    tid = active_id(lid, L)
    if not tid:
        return {"track_id": None, "role_id": L["target_role"], "skill_id": None, "mode": "auto", "skills": [], "next": None}
    path = pathway(lid, tid)
    nxt = _next_node(path)
    return {"track_id": tid, "role_id": path["role_id"], "skill_id": path["focus"], "mode": path["focus_mode"],
            "skills": _focus_skills(path), "next": nxt}


def set_focus(lid, skill_id):
    """skill_id None = automatic (the next gap). Otherwise it must be a skill of the active track's pathway."""
    L = _learner(lid)
    if skill_id:
        tid = active_id(lid, L)
        if not tid:
            raise ValueError("choose a track first")
        if skill_id not in {u.get("skill_id") for u in pathway(lid, tid)["units"]}:
            raise ValueError("that skill is not in your track")
    with db.conn() as c:
        c.execute("DELETE FROM learner_focus WHERE learner_id=?", (lid,))
        if skill_id:
            c.execute("INSERT INTO learner_focus(learner_id,skill_id,updated_at) VALUES(?,?,?)", (lid, skill_id, db.now()))
    return focus(lid)


def reconcile_focus(lid):
    """After the target job or active track changes: keep the focus only if the new pathway still has it."""
    sid = _stored_focus(lid)
    if not sid:
        return
    L = _learner(lid)
    tid = active_id(lid, L)
    keep = False
    if tid:
        rows = gap.compute(profile.levels(lid), L["target_role"])["rows"]
        keep = sid in {r["skill_id"] for r in rows}
    if not keep:
        with db.conn() as c:
            c.execute("DELETE FROM learner_focus WHERE learner_id=?", (lid,))


# ---------------------------------------------------------------- notes (the "PDF") and videos
LEVEL_ORDER = {"beginner": 0, "working": 1, "strong": 2}


def resource_card(r):
    """What the Read / Watch / Lesson pages show for one free resource."""
    return {"resource_id": r["resource_id"], "title": r["title"], "url": r["url"], "provider": r.get("provider") or "",
            "kind": r.get("kind") or r.get("type") or "", "type": r.get("type") or "", "minutes": r["minutes"],
            "language": r["language"], "languages": r.get("languages") or [r["language"]], "data_use": r["data_use"],
            "level": r.get("level") or data.LEVEL_NAME.get(r["teaches_up_to_level"], "beginner"),
            "up_to": r["teaches_up_to_level"], "free": r.get("free", True), "checked": r.get("checked") or "",
            "why": r.get("why") or "", "embed": _yt_id(r["url"])}


def skill_resources(sid, lang="en"):
    """Free resources with a real link for sid: beginner first, then the learner's language, then low data, then shorter."""
    pref = LANG_NAME.get(lang, "English")
    from . import learn
    bad = learn.hidden()  # reported broken by 3 or more learners: hidden until fixed
    rows = [r for r in data.resources() if r["skill_id"] == sid and r["url"] and r.get("free", True)
            and r["resource_id"] not in bad]
    rows.sort(key=lambda r: (LEVEL_ORDER.get(r.get("level"), 0), pref not in (r.get("languages") or [r["language"]]),
                             r["data_use"] != "low", r["minutes"], r["resource_id"]))
    return [resource_card(r) for r in rows]


def lesson(sid, lang="en"):
    """The original notes for sid in lang (falls back to English; translated = False then). None if none written."""
    les = data.lessons().get(sid)
    if not les:
        return None
    body = les.get(lang) if lang in data.LESSON_LANGS else None
    used = lang if body else "en"
    body = body or les["en"]
    nxt = [{"skill_id": n, "skill": data.skills()[n]["name"]} for n in les.get("next", []) if n in data.skills()]
    return {**body, "lang": used, "translated": used != "en", "machine_drafted": bool(body.get("machine_drafted")),
            "available": [k for k in data.LESSON_LANGS if k in les], "levels": les.get("levels", {}), "next": nxt,
            "sources": les.get("sources", []), "updated": les.get("updated", "")}


def notes(sid, lang="en"):
    if sid not in data.skills():
        raise KeyError("unknown skill")
    sk = data.skills()[sid]
    from . import fielditems
    mcq = [m for m in data.content_mcq() if m["skill_id"] == sid]
    ideas = []
    for why in [m["why"] for m in mcq] + [d["why"] for d in fielditems.NUM.values() if d["skill_id"] == sid]:
        if why and why not in ideas:
            ideas.append(why)
    practice = [{"q": m["q"], "answer": m["answer"], "trap": m["wrong"][0]} for m in sorted(mcq, key=lambda m: m["b"])][:6]
    interview = []
    for t, v in items.TASKS.items():
        if sid in v["skills"]:
            interview.append(v["en"])
            tw = data.content_tasks().get(t, {}).get("twist", {}).get("en")
            if tw:
                interview.append(tw)
    on_job = [{"title": simitems.title(it), "head": simitems.SPOT.get(it["id"], simitems.PARSONS.get(it["id"], (0, 0, 0, "")))[3]}
              for it in items.all_items().values() if it["skill_id"] == sid and simitems.is_own(it["id"])]
    prereqs = [{"skill_id": p, "skill": data.skills()[p]["name"]} for p in sk["prereqs"]]
    les = lesson(sid, lang)
    return {"skill_id": sid, "skill": sk["name"], "category": sk["category"], "aliases": sk["aliases"],
            "prereqs": prereqs, "lesson": les, "ideas": ideas[:8], "practice": practice, "interview": interview[:4],
            "on_job": on_job, "resources": skill_resources(sid, lang)[:8], "health": sk["category"] == "Healthcare",
            "source": "Notes written by HireUp in its own words, checked against the linked sources. "
                      "Practice questions come from the HireUp question bank."}


def _yt_id(url):
    u = url or ""
    if "youtube.com/watch" in u and "v=" in u:
        return u.split("v=", 1)[1].split("&", 1)[0]
    if "youtu.be/" in u:
        return u.split("youtu.be/", 1)[1].split("?", 1)[0]
    return None


def _yt_list(url):
    u = url or ""
    return u.split("list=", 1)[1].split("&", 1)[0] if "youtube.com/" in u and "list=" in u else None


def videos(sid, lang="en"):
    if sid not in data.skills():
        raise KeyError("unknown skill")
    name = data.skills()[sid]["name"]
    out = []
    for c in skill_resources(sid, lang):
        if c["kind"] == "video" or "video" in c["type"].lower() or c["embed"] or _yt_list(c["url"]):
            out.append({**c, "playlist": _yt_list(c["url"])})
    pref = LANG_NAME.get(lang, "English")
    out.sort(key=lambda c: (pref not in c["languages"], c["data_use"] != "low"))  # a video only helps in a language you follow
    q = name + " explained for beginners"
    searches = [{"label": "English", "url": "https://www.youtube.com/results?search_query=" + quote_plus(q)}]
    if lang in ("hi", "kn"):
        searches.insert(0, {"label": LANG_NAME[lang],
                            "url": "https://www.youtube.com/results?search_query=" + quote_plus(f"{q} in {LANG_NAME[lang]}")})
    return {"skill_id": sid, "skill": name, "videos": out, "searches": searches}


# ---------------------------------------------------------------- sandbox catalog
def sandbox(tid):
    f = _field(tid)
    skills = data.field_skill_ids(f)
    roles = data.roles()
    req = []
    for r in f["role_ids"]:
        req += [x["skill_id"] for x in roles.get(r, {}).get("required_skills", [])]
    order = list(dict.fromkeys(req + skills))  # role skills first
    sims = []
    for sid in order:
        s = sims_for(sid)
        if s:
            sims.append({"skill_id": sid, "skill": data.skills()[sid]["name"], "sims": s})
    cases = []
    for t, v in items.TASKS.items():
        own = v.get("field") == tid or (not v.get("field") and tid == "software")  # kit tasks P1-P7 are software
        if own and set(v["skills"]) & set(order):
            cases.append({"task_id": t, "kind": v["kind"], "skill_id": v["skills"][0],
                          "skills": [data.skills()[s]["name"] for s in v["skills"] if s in data.skills()],
                          "prompt": v["en"]})
    return {"track": _card(f), "sims": sims, "cases": cases[:6], "canvas": CANVAS.get(tid, []),
            "interview_roles": [{"role_id": r, "title": roles[r]["title"]} for r in f["role_ids"] if r in roles]}


# ---------------------------------------------------------------- hub: one call for the learner Home
def hub(lid):
    from . import journey
    L = _learner(lid)
    _ensure_active_joined(lid, L)
    h = journey.home(lid)
    tracks_ = list_tracks(lid)
    act = next((t for t in tracks_ if t["active"]), None)
    path = pathway(lid, act["id"]) if act else None
    nxt = _next_node(path) if path else None
    recs = recommendations(lid, h, tracks_, path, nxt)
    mine = sorted([t for t in tracks_ if t["joined"]], key=lambda t: t.get("last_at") or "", reverse=True)
    mine.sort(key=lambda t: not t["active"])  # stable: active first, then most recent
    return {"learner": h["learner"], "xp": xp.summary(lid), "streak": h["streak"],
            "continue": {"track": act, "next": nxt, "ready_pct": path["ready_pct"] if path else 0,
                         "met": path["met"] if path else 0, "total": path["total"] if path else 0,
                         "focus": path["focus"] if path else None, "focus_mode": path["focus_mode"] if path else "auto",
                         "skills": _focus_skills(path) if path else []} if act else None,
            "mine": mine, "recommended": recs, "explore": tracks_, "signals": h["signals"], "credential": h["credential"],
            "next": h["next"],
            # Home readiness card, recent proof and plan (same as /home, so Home needs one call)
            "ready_pct": h.get("ready_pct", 0), "met": h.get("met", 0), "total": h.get("total", 0),
            "plan": h.get("plan"), "recent": h.get("recent", [])}


def recommendations(lid, h, tracks_, path, nxt):
    recs, seen = [], set()

    def add(card):
        key = (card["kind"], card.get("skill_id"), card.get("track_id"))
        if key not in seen and len(recs) < 6:
            seen.add(key)
            recs.append(card)

    asked = [s for s in h["skills"] if s.get("priority") and s["status"] != "met"]
    for s in asked[:1]:
        org = next((g["org"] for g in h["signals"] for r in g["reasons"] if r.get("skill_id") == s["skill_id"]), "A recruiter")
        add({"kind": "asked", "skill_id": s["skill_id"], "skill": s["skill"], "org": org, "title": f"{org} asked for {s['skill']}",
             "sub": "Recruiters flagged this skill. Prove it to move up their list.", "cta": "Prove it", "minutes": 3})
    gaps = [u for u in (path or {}).get("units", []) if u.get("skill_id") and u["status"] != "met"]
    for u in gaps:
        if sims_for(u["skill_id"]):
            first = sims_for(u["skill_id"])[0]["title"]
            add({"kind": "sim", "skill_id": u["skill_id"], "skill": u["skill"], "sim": first, "title": f"Try a real {u['skill']} task",
                 "sub": f"{first}, with fresh numbers every time. Counts as proof.", "cta": "Open sandbox", "minutes": 8})
            break
    for u in gaps:
        if u["status"] == "unassessed" and has_check(u["skill_id"]):
            add({"kind": "check", "variant": "test_out", "skill_id": u["skill_id"], "skill": u["skill"], "title": f"Already know {u['skill']}?",
                 "sub": "Test out in 3 minutes and skip the lessons.", "cta": "Test out", "minutes": 3})
            break
    for u in gaps:
        if u.get("provisional"):
            add({"kind": "check", "variant": "confirm", "skill_id": u["skill_id"], "skill": u["skill"], "title": f"Confirm your {u['skill']} level",
                 "sub": "Your level rests on few answers. A short check makes it solid.", "cta": "Confirm", "minutes": 3})
            break
    if h["ready_pct"] >= 40 or (path and path["met"] >= 2):
        add({"kind": "interview", "role_id": (path or {}).get("role_id"), "role": h["learner"]["role"], "title": "Practice a real interview",
             "sub": f"An AI interviewer asks {h['learner']['role']} questions and scores your thinking.",
             "cta": "Start interview", "minutes": 10})
    if gaps:
        u = gaps[0]
        add({"kind": "read", "skill_id": u["skill_id"], "skill": u["skill"], "title": f"5 minute read: {u['skill']}",
             "sub": "Key ideas, a worked example and the interview questions people get asked.", "cta": "Read", "minutes": 5})
    for t in tracks_:
        if not t["joined"] and t["new"]:
            add({"kind": "track", "track_id": t["id"], "track": t["name"], "title": f"New track: {t['name']}", "sub": t["tagline"],
                 "cta": "Explore", "icon": t["icon"]})
            break
    return recs
