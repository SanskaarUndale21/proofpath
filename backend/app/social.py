"""Social feed: people, companies and placement cells share work, wins and openings; proof posts make it trustworthy.

Post kinds
  post         a learner's own post (text, an optional link with a preview card, up to 5 skill tags)
  proof        made by the system from a verified event, only when the learner turned it on (opt-in per event kind):
               skill level proven, credential issued, project verified, league promotion, technical round passed.
               It carries the evidence (source, level, date) and a verify link. Never marks, college or tier.
  company      a recruiter's update for an employer org
  institution  a placement cell or college update (drives, workshops)
  job          a job or internship: one per open job, kept in step with the jobs table (apply flow unchanged)
  tip          a learning tip from a mentor

Interactions: reactions (like, celebrate, insightful; one per person per post), comments with one level of replies,
save, hide for me, report (three reports from different people hold a post: a backend flag, no admin UI),
follow people (by handle) and organisations (by org id), @handle mentions.

Ranking ("top"): recency decay + following + skill relevance + job readiness + a little engagement. "latest" is
newest first. Pages are small (8) so a phone on patchy data loads fast.

Privacy: learners pick handle (default) or name. Authors never expose learner ids. Recruiters screening applications
still see blind codes: nothing in the feed is linked to an application.
"""
import math
import re
import threading
import time
import uuid
from datetime import datetime, timezone

from . import config, data, db, profile

KINDS = ("post", "proof", "company", "institution", "job", "tip")
REACTIONS = ("like", "celebrate", "insightful")
REPORT_REASONS = ("spam", "abuse", "fake", "private", "other")
PROOF_KINDS = ("skill", "credential", "project", "league", "technical")
VERIFIED_SRC = {"items", "task", "interactive", "interview", "technical", "project"}
HOLD_AT = 3              # distinct open reports that hold a post for review
PAGE = 8
MAX_TAGS = 5
BACKFILL_DAYS = 7        # turning proof posts on also shares the last week's wins (at most MAX_NEW per sync)
MAX_NEW = 5
MENTION = re.compile(r"(?<![\w@])@([a-z0-9_.]{2,30})", re.I)

TABLES = [
    ("social_profiles", """user_id TEXT PRIMARY KEY, show_name INT DEFAULT 0, headline TEXT, auto_proof INT DEFAULT 0,
      auto_kinds_json TEXT, show_institution INT DEFAULT 0, opted_at TEXT, updated_at TEXT"""),
    ("social_posts", """id TEXT PRIMARY KEY, author_id TEXT, org_id TEXT, kind TEXT, title TEXT, body TEXT, link_json TEXT,
      tags_json TEXT, proof_json TEXT, ref TEXT, job_id TEXT, mentions_json TEXT, held INT DEFAULT 0, removed INT DEFAULT 0,
      deleted INT DEFAULT 0, created_at TEXT"""),
    ("social_comments", """id TEXT PRIMARY KEY, post_id TEXT, parent_id TEXT, author_id TEXT, body TEXT, removed INT DEFAULT 0,
      created_at TEXT"""),
    ("social_reactions", """post_id TEXT, user_id TEXT, kind TEXT, created_at TEXT"""),
    ("social_follows", """follower_id TEXT, target_kind TEXT, target_id TEXT, created_at TEXT"""),
    ("social_saves", """user_id TEXT, post_id TEXT, created_at TEXT"""),
    ("social_hidden", """user_id TEXT, post_id TEXT, created_at TEXT"""),
    ("social_reports", """id {AUTO}, post_id TEXT, comment_id TEXT, reporter_id TEXT, reason TEXT, note TEXT, status TEXT,
      resolution TEXT, by_admin TEXT, at TEXT, resolved_at TEXT"""),
]
INDEXES = [
    "CREATE INDEX IF NOT EXISTS sp_created ON social_posts(created_at)",
    "CREATE UNIQUE INDEX IF NOT EXISTS sp_ref ON social_posts(ref)",
    "CREATE INDEX IF NOT EXISTS sp_author ON social_posts(author_id)",
    "CREATE INDEX IF NOT EXISTS sc_post ON social_comments(post_id)",
    "CREATE UNIQUE INDEX IF NOT EXISTS sr_one ON social_reactions(post_id, user_id)",
    "CREATE UNIQUE INDEX IF NOT EXISTS sf_one ON social_follows(follower_id, target_kind, target_id)",
    "CREATE UNIQUE INDEX IF NOT EXISTS ss_one ON social_saves(user_id, post_id)",
    "CREATE UNIQUE INDEX IF NOT EXISTS sh_one ON social_hidden(user_id, post_id)",
    "CREATE INDEX IF NOT EXISTS srep_status ON social_reports(status, at)",
]

_done = set()
_lock = threading.Lock()
_last_sync = {}


def ensure():
    k = config.DATABASE_URL or str(config.DB_PATH)
    if k in _done:
        return
    with _lock:
        if k in _done:
            return
        auto = "SERIAL PRIMARY KEY" if db.is_pg() else "INTEGER PRIMARY KEY AUTOINCREMENT"
        with db.conn() as c:
            for name, cols in TABLES:
                c.execute(f"CREATE TABLE IF NOT EXISTS {name}({cols.replace('{AUTO}', auto)})")
            for sql in INDEXES:
                c.execute(sql)
        _done.add(k)


def _id(p):
    return p + "_" + uuid.uuid4().hex[:12]


def _age_h(iso):
    try:
        t = datetime.fromisoformat((iso or "").replace("Z", "+00:00"))
        return max(0.0, (datetime.now(timezone.utc) - t).total_seconds() / 3600)
    except ValueError:
        return 9999.0


def _ph(n):
    return ",".join("?" * n)


# ---------------------------------------------------------------- identities
def settings(uid):
    ensure()
    with db.conn() as c:
        r = c.execute("SELECT * FROM social_profiles WHERE user_id=?", (uid,)).fetchone()
    kinds = db.loads(r["auto_kinds_json"]) if r and r["auto_kinds_json"] else {}
    return {"show_name": bool(r and r["show_name"]), "headline": (r["headline"] if r else "") or "",
            "auto_proof": bool(r and r["auto_proof"]), "show_institution": bool(r and r["show_institution"]),
            "auto_kinds": {k: bool(kinds.get(k, True)) for k in PROOF_KINDS}, "opted_at": r["opted_at"] if r else None}


def save_settings(u, b):
    ensure()
    cur = settings(u["id"])
    new = {**cur, **{k: v for k, v in b.items() if v is not None and k in cur}}
    new["headline"] = (new["headline"] or "").strip()[:120]
    if isinstance(b.get("auto_kinds"), dict):
        new["auto_kinds"] = {k: bool(b["auto_kinds"].get(k, cur["auto_kinds"][k])) for k in PROOF_KINDS}
    opted = cur["opted_at"]
    if new["auto_proof"] and not cur["auto_proof"]:
        opted = db.now()
    with db.conn() as c:
        c.execute("DELETE FROM social_profiles WHERE user_id=?", (u["id"],))
        c.execute("INSERT INTO social_profiles(user_id,show_name,headline,auto_proof,auto_kinds_json,show_institution,opted_at,updated_at) "
                  "VALUES(?,?,?,?,?,?,?,?)", (u["id"], int(new["show_name"]), new["headline"], int(new["auto_proof"]),
                                              db.dumps(new["auto_kinds"]), int(new["show_institution"]), opted, db.now()))
    if new["auto_proof"] and u.get("learner_id"):
        sync_proof(u["id"], u["learner_id"])
    return settings(u["id"])


def _initials(s):
    parts = [w for w in re.split(r"[\s._@-]+", s or "") if w]
    return ("".join(w[0] for w in parts[:2]) or "?").upper()


class Authors:
    """Per-request cache: user id -> public author card. Never carries learner ids."""

    def __init__(self):
        self.cache = {}
        self.orgs = None
        self.verified = None

    def _verified(self):
        if self.verified is None:
            last = {}
            try:   # latest decision per org from the org verification records, when that table exists
                with db.conn() as c:
                    for r in c.execute("SELECT org_id, status FROM org_verifications ORDER BY at"):
                        if r["status"] in ("approved", "rejected", "revoked"):
                            last[r["org_id"]] = r["status"]
            except Exception:
                pass
            self.verified = {k for k, v in last.items() if v == "approved"}
        return self.verified

    def org(self, oid):
        if self.orgs is None:
            with db.conn() as c:
                try:
                    self.orgs = {r["id"]: dict(r) for r in c.execute("SELECT id, name, kind FROM orgs")}
                except Exception:
                    self.orgs = {}
        o = self.orgs.get(oid)
        if not o:
            return None
        return {"type": "org", "org_id": oid, "label": o["name"], "kind": o["kind"] or "employer", "initials": _initials(o["name"]),
                "verified": oid in self._verified()}

    def get(self, uid):
        if uid in self.cache:
            return self.cache[uid]
        with db.conn() as c:
            u = c.execute("SELECT id, role, handle, learner_id, org FROM users WHERE id=?", (uid,)).fetchone()
            L = c.execute("SELECT display_name, target_role, meta_json FROM learners WHERE id=?", (u["learner_id"],)).fetchone() \
                if u and u["learner_id"] else None
            m = c.execute("SELECT m.org_id, m.display_name FROM org_members m WHERE m.user_id=?", (uid,)).fetchone() \
                if u and u["role"] == "recruiter" else None
        if not u:
            card = {"type": "person", "handle": None, "label": "Removed account", "initials": "?", "headline": ""}
        else:
            s = settings(uid)
            if u["role"] == "learner":
                role = data.roles().get(L["target_role"]) if L else None
                name = (L["display_name"] if L else "") or ""
                meta = db.loads(L["meta_json"]) if L else {}
                head = s["headline"] or (("Aspiring " + role["title"]) if role else "Learner")
                if s["show_institution"] and (meta.get("institution") or "").strip():
                    head += ", " + meta["institution"].strip()
                card = {"type": "person", "handle": u["handle"], "label": name if (s["show_name"] and name) else "@" + u["handle"],
                        "initials": _initials(name if s["show_name"] and name else u["handle"]), "headline": head, "role": "learner",
                        "field": (data.field_of_role(L["target_role"]) or {}).get("id") if L else None}
            elif u["role"] == "recruiter":
                o = self.org(m["org_id"]) if m else None
                card = {"type": "person", "handle": u["handle"], "label": (m["display_name"] if m else "") or "@" + u["handle"],
                        "initials": _initials((m["display_name"] if m else "") or u["handle"]), "role": "recruiter",
                        "headline": s["headline"] or ("Hiring at " + o["label"] if o else "Recruiter"), "org": o}
            else:   # mentors: display name kept in users.org (they have no org)
                nm = (u["org"] or "").strip()
                card = {"type": "person", "handle": u["handle"], "label": nm or "@" + u["handle"], "initials": _initials(nm or u["handle"]),
                        "role": u["role"], "headline": s["headline"] or "Mentor"}
        self.cache[uid] = card
        return card


def org_of(uid):
    with db.conn() as c:
        try:
            r = c.execute("SELECT m.org_id, o.kind FROM org_members m JOIN orgs o ON o.id=m.org_id WHERE m.user_id=?", (uid,)).fetchone()
        except Exception:
            r = None
    return (r["org_id"], r["kind"]) if r else (None, None)


def _user_by_handle(h):
    with db.conn() as c:
        r = c.execute("SELECT id, role, handle, learner_id FROM users WHERE LOWER(handle)=?", ((h or "").lower().lstrip("@"),)).fetchone()
    return dict(r) if r else None


# ---------------------------------------------------------------- learner facts
def _levels(lid):
    try:
        return profile.levels(lid)
    except KeyError:
        return {}


def _relevant_skills(lid):
    """Skills a learner cares about: their target role's skills and everything they have any level in."""
    with db.conn() as c:
        L = c.execute("SELECT target_role FROM learners WHERE id=?", (lid,)).fetchone()
    want = set()
    if L and data.roles().get(L["target_role"]):
        want |= {s["skill_id"] for s in data.roles()[L["target_role"]]["required_skills"]}
    want |= set(_levels(lid))
    return want


def readiness(job, levels):
    sk = job.get("skills") or []
    if not sk:
        return {"pct": 0, "ready": False, "missing": []}
    met = [s for s in sk if levels.get(s["skill_id"], 0) >= s["min_level"]]
    miss = [{"skill_id": s["skill_id"], "name": s["name"], "need": s["min_level"], "have": levels.get(s["skill_id"], 0)}
            for s in sk if levels.get(s["skill_id"], 0) < s["min_level"]]
    return {"pct": round(100 * len(met) / len(sk)), "ready": not miss, "missing": miss[:3]}


def proof_score(lid):
    try:
        from . import compete
        E, P, _ = compete._load({lid})
        return compete.proof_points(E.get(lid, []), P.get(lid, []))
    except Exception:
        pts = {1: 10, 2: 25, 3: 45, 4: 70}
        return sum(sorted((pts.get(min(4, v), 0) for v in _levels(lid).values()), reverse=True)[:8])


def verify_code(lid):
    from . import credential
    cid = credential.latest_id(lid)
    return credential.code_for(cid) if cid else None


# ---------------------------------------------------------------- jobs and legacy posts in the feed
def sync_jobs(force=False):
    """One feed post per open job (the job builder and the old feed both make jobs); old feed opportunities too.
    Closed or deleted jobs drop out. Cheap and throttled; force for tests and right after a recruiter posts."""
    ensure()
    if not force and time.time() - _last_sync.get("jobs", 0) < 30:
        return
    _last_sync["jobs"] = time.time()
    from . import jobs
    with db.conn() as c:
        open_jobs = [dict(r) for r in c.execute("SELECT id, recruiter_id, title, description, created_at FROM jobs WHERE status='open'")]
        have = {r["ref"]: dict(r) for r in c.execute("SELECT id, ref, deleted FROM social_posts WHERE ref LIKE 'job:%' OR ref LIKE 'legacy:%'")}
        legacy = {r["job_id"]: dict(r) for r in c.execute("SELECT * FROM posts") if r["job_id"]}
        extra = [dict(r) for r in c.execute("SELECT * FROM posts WHERE job_id IS NULL")]
    live = set()
    rows = []
    for j in open_jobs:
        ref = "job:" + j["id"]
        live.add(ref)
        if ref in have:
            continue
        try:
            spec = jobs.get_job(j["id"])
        except KeyError:
            continue
        lp = legacy.get(j["id"]) or {}
        oid, _ = org_of(j["recruiter_id"])
        rows.append((_id("sp"), j["recruiter_id"], oid or spec.get("org_id"), "internship" if spec.get("kind") == "internship" else "job",
                     (lp.get("title") or j["title"] or "")[:140], (lp.get("body") or j["description"] or "")[:4000], None, "[]", None,
                     ref, j["id"], "[]", lp.get("created_at") or j["created_at"]))
    for p in extra:
        ref = "legacy:" + p["id"]
        live.add(ref)
        if ref in have:
            continue
        oid, okind = org_of(p["author_id"])
        rows.append((_id("sp"), p["author_id"], oid, "institution" if okind == "institution" else "company", (p["title"] or "")[:140],
                     (p["body"] or "")[:4000], None, "[]", db.dumps({"location": p["location"], "deadline": p["deadline"], "pay": p["pay"]}),
                     ref, None, "[]", p["created_at"]))
    with db.conn() as c:
        for r in rows:
            c.execute("INSERT INTO social_posts(id,author_id,org_id,kind,title,body,link_json,tags_json,proof_json,ref,job_id,mentions_json,created_at) "
                      "VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)", r)
        gone = [h["id"] for ref, h in have.items() if ref not in live and not h["deleted"]]
        for pid in gone:
            c.execute("UPDATE social_posts SET deleted=1 WHERE id=?", (pid,))
        back = [h["id"] for ref, h in have.items() if ref in live and ref.startswith("job:") and h["deleted"]]   # a reopened job
        for pid in back:
            c.execute("UPDATE social_posts SET deleted=0 WHERE id=?", (pid,))


# ---------------------------------------------------------------- auto proof posts (opt-in)
def _flagged(detail):
    d = detail or {}
    if d.get("review") == "cleared":
        return False
    return bool(d.get("flagged") or d.get("review") == "flagged" or ((d.get("proctor") or {}).get("risk") or "") in ("review", "high"))


def proof_events(lid, since):
    """Verified events for one learner at or after `since`: what a proof post can be made from."""
    from . import credential
    out = []
    with db.conn() as c:
        evs = [dict(r) for r in c.execute("SELECT id, skill_id, source, level, detail_json, created_at FROM evidence WHERE learner_id=? "
                                          "ORDER BY created_at, id", (lid,))]
        creds = [dict(r) for r in c.execute("SELECT id, created_at FROM credentials WHERE learner_id=? AND revoked=0", (lid,))]
        projs = [dict(r) for r in c.execute("SELECT id, url, owner, repo, report_json, status, created_at FROM projects "
                                            "WHERE learner_id=? AND owner<>'proof'", (lid,))]
        try:
            league = [dict(r) for r in c.execute("SELECT week, division, new_division, result FROM league_members WHERE learner_id=? "
                                                 "AND result='promoted'", (lid,))]
        except Exception:
            league = []
    best = {}
    tech_days = set()
    for e in evs:
        sid, lvl = e["skill_id"], int(e["level"] or 0)
        ok = e["source"] in VERIFIED_SRC and not _flagged(db.loads(e["detail_json"]))
        before = best.get(sid, 0)
        if ok and lvl > before:
            best[sid] = lvl
            if (e["created_at"] or "") >= since and lvl >= 1:
                sk = data.skills().get(sid, {})
                out.append({"kind": "skill", "ref": f"skill:{lid}:{sid}:{lvl}", "at": e["created_at"],
                            "proof": {"event": "skill", "skill_id": sid, "skill": sk.get("name", sid), "level": lvl, "source": e["source"]}})
        elif e["source"] == "seed":
            best[sid] = max(before, lvl)
        if ok and e["source"] == "technical" and lvl >= 2 and (e["created_at"] or "") >= since:
            day = (e["created_at"] or "")[:10]
            if day not in tech_days:
                tech_days.add(day)
                out.append({"kind": "technical", "ref": f"tech:{lid}:{day}", "at": e["created_at"],
                            "proof": {"event": "technical", "skill_id": sid, "skill": data.skills().get(sid, {}).get("name", sid),
                                      "level": lvl, "source": "technical"}})
    for cr in creds:
        if (cr["created_at"] or "") >= since:
            out.append({"kind": "credential", "ref": f"cred:{cr['id']}", "at": cr["created_at"],
                        "proof": {"event": "credential", "code": credential.code_for(cr["id"]), "source": "credential"}})
    for p in projs:
        rep = db.loads(p["report_json"]) or {}
        state = "defended" if p["status"] == "defended" else "verified" if rep.get("band") == "verified" else None
        if state and (p["created_at"] or "") >= since:
            out.append({"kind": "project", "ref": f"proj:{p['id']}:{state}", "at": p["created_at"],
                        "proof": {"event": "project", "state": state, "url": p["url"], "repo": f"{p['owner']}/{p['repo']}",
                                  "score": rep.get("score"), "source": "project"}})
    for lg in league:
        try:
            from . import compete
            names = compete.DIVISIONS
        except Exception:
            names = ["Bronze", "Silver", "Gold", "Platinum", "Diamond"]
        div = lg["new_division"] if lg["new_division"] is not None else (lg["division"] or 0) + 1
        out.append({"kind": "league", "ref": f"league:{lid}:{lg['week']}", "at": None,
                    "proof": {"event": "league", "division": names[min(len(names) - 1, max(0, int(div)))], "week": lg["week"], "source": "league"}})
    return out


def sync_proof(uid, lid, max_new=MAX_NEW):
    """Make proof posts for new verified events, only with the learner's opt-in and only for the kinds they picked.
    Idempotent (one post per event ref; a deleted proof post is never made again)."""
    ensure()
    s = settings(uid)
    if not s["auto_proof"] or not lid:
        return []
    since = _shift(s["opted_at"] or db.now(), -BACKFILL_DAYS)
    evs = [e for e in proof_events(lid, since) if s["auto_kinds"].get(e["kind"], True)]
    if not evs:
        return []
    code = verify_code(lid)
    with db.conn() as c:
        have = {r["ref"] for r in c.execute(f"SELECT ref FROM social_posts WHERE ref IN ({_ph(len(evs))})", tuple(e["ref"] for e in evs))}
    made = []
    for e in sorted((e for e in evs if e["ref"] not in have), key=lambda e: e["at"] or "", reverse=True)[:max_new]:
        pr = {**e["proof"], "code": e["proof"].get("code") or code}
        pid = _id("sp")
        with db.conn() as c:
            c.execute("INSERT INTO social_posts(id,author_id,org_id,kind,title,body,link_json,tags_json,proof_json,ref,job_id,mentions_json,created_at) "
                      "VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)",
                      (pid, uid, None, "proof", "", "", None, db.dumps([pr["skill_id"]] if pr.get("skill_id") else []), db.dumps(pr),
                       e["ref"], None, "[]", e["at"] or db.now()))
        made.append(pid)
    return made


def _shift(iso, days):
    from datetime import timedelta
    try:
        t = datetime.fromisoformat(iso.replace("Z", "+00:00")) + timedelta(days=days)
    except ValueError:
        t = datetime.now(timezone.utc) + timedelta(days=days)
    return t.strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"


def sync_all_proof(force=False):
    """Proof posts for every learner who opted in (throttled, so a busy feed does not rescan on every request)."""
    ensure()
    if not force and time.time() - _last_sync.get("proof", 0) < 120:
        return
    _last_sync["proof"] = time.time()
    with db.conn() as c:
        rows = [dict(r) for r in c.execute("SELECT p.user_id, u.learner_id FROM social_profiles p JOIN users u ON u.id=p.user_id "
                                           "WHERE p.auto_proof=1 AND u.learner_id IS NOT NULL")]
    for r in rows:
        try:
            sync_proof(r["user_id"], r["learner_id"])
        except Exception:
            pass


# ---------------------------------------------------------------- posting
def _skill_tags(tags):
    sk = data.skills()
    out = []
    for t in tags or []:
        t = str(t).strip()
        if t in sk and t not in out:
            out.append(t)
    return out[:MAX_TAGS]


def preview(url):
    """Link preview card. Only GitHub is looked up (through the cached GitHub client); other sites are not fetched
    (no server side requests to arbitrary hosts): the card shows the host and path."""
    url = (url or "").strip()
    if not url:
        return None
    if not re.match(r"^https?://", url, re.I):
        url = "https://" + url
    m = re.match(r"^https?://([^/\s?#]+)([^\s]*)$", url, re.I)
    if not m or "." not in m.group(1):
        raise ValueError("That does not look like a link")
    host = m.group(1).lower().removeprefix("www.")
    path = m.group(2) or ""
    card = {"url": url[:400], "host": host, "kind": "web", "title": (host + path.rstrip("/"))[:120], "desc": ""}
    from . import claims
    pr = claims.parse_repo(url) if host == "github.com" else None
    if pr:
        owner, repo = pr
        card.update({"kind": "github", "owner": owner, "repo": repo, "title": f"{owner}/{repo}"})
        try:
            g = claims._gh(f"/repos/{owner}/{repo}") if not _offline() else None
            if g:
                card.update({"desc": (g.get("description") or "")[:200], "language": g.get("language"),
                             "stars": g.get("stargazers_count"), "updated": (g.get("pushed_at") or "")[:10]})
        except Exception:
            pass
    elif re.search(r"(vercel\.app|netlify\.app|github\.io|onrender\.com|pages\.dev)$", host):
        card["kind"] = "demo"
    return card


def _offline():
    import os
    return os.getenv("SOCIAL_OFFLINE") == "1" or "PYTEST_CURRENT_TEST" in os.environ


def _mentions(body, author_id):
    hs = []
    for h in MENTION.findall(body or ""):
        h = h.rstrip(".").lower()
        if h not in hs:
            hs.append(h)
    out = []
    for h in hs[:10]:
        u = _user_by_handle(h)
        if u and u["id"] != author_id:
            out.append({"handle": u["handle"], "user_id": u["id"]})
    return out


def _notify_mentions(ms, who, pid):
    try:
        from . import notify
        for m in ms:
            notify.notify("mention", m["user_id"], {"title": f"@{who} mentioned you in a post", "body": "",
                                                    "link": f"/l/feed?post={pid}"})
    except Exception:
        pass


def create(u, body, link=None, tags=None):
    ensure()
    body = (body or "").strip()
    if not body and not link:
        raise ValueError("Write something or add a link")
    if len(body) > 3000:
        raise ValueError("Keep posts under 3000 characters")
    card = preview(link) if link else None
    if u["role"] == "learner":
        kind, oid = "post", None
    elif u["role"] == "recruiter":
        oid, okind = org_of(u["id"])
        if not oid:
            from .hire import core
            cx = core.context(u)
            oid, okind = cx["org_id"], cx.get("org_kind")
        kind = "institution" if okind == "institution" else "company"
    elif u["role"] == "mentor":
        kind, oid = "tip", None
    else:
        raise PermissionError("This account cannot post in the feed")
    ms = _mentions(body, u["id"])
    pid = _id("sp")
    with db.conn() as c:
        c.execute("INSERT INTO social_posts(id,author_id,org_id,kind,title,body,link_json,tags_json,proof_json,ref,job_id,mentions_json,created_at) "
                  "VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)",
                  (pid, u["id"], oid, kind, "", body, db.dumps(card) if card else None, db.dumps(_skill_tags(tags)), None, None, None,
                   db.dumps([m["handle"] for m in ms]), db.now()))
    _notify_mentions(ms, u["handle"], pid)
    return get(pid, u)


def _post_row(pid):
    with db.conn() as c:
        r = c.execute("SELECT * FROM social_posts WHERE id=?", (pid,)).fetchone()
    if not r or r["deleted"] == 1:
        raise KeyError("post not found")
    return dict(r)


def delete(pid, u):
    r = _post_row(pid)
    if r["author_id"] != u["id"]:
        raise PermissionError("You can only delete your own posts")
    if r["kind"] == "job":
        raise ValueError("Close the job from the job page to take it down")
    with db.conn() as c:
        c.execute("UPDATE social_posts SET deleted=1 WHERE id=?", (pid,))
    return {"ok": True}


# ---------------------------------------------------------------- reading
def _viewer_ctx(u):
    """What ranking and cards need to know about the viewer, computed once per request."""
    cx = {"u": u, "following_users": set(), "following_orgs": set(), "skills": set(), "levels": {}, "apps": {}, "saved": set(),
          "hidden": set(), "org_id": None}
    if not u:
        return cx
    ensure()
    with db.conn() as c:
        for r in c.execute("SELECT target_kind, target_id FROM social_follows WHERE follower_id=?", (u["id"],)):
            (cx["following_users"] if r["target_kind"] == "user" else cx["following_orgs"]).add(r["target_id"])
        cx["saved"] = {r["post_id"] for r in c.execute("SELECT post_id FROM social_saves WHERE user_id=?", (u["id"],))}
        cx["hidden"] = {r["post_id"] for r in c.execute("SELECT post_id FROM social_hidden WHERE user_id=?", (u["id"],))}
        if u.get("learner_id"):
            cx["apps"] = {r["job_id"]: {"id": r["id"], "stage": r["stage"]} for r in
                          c.execute("SELECT id, job_id, stage FROM applications WHERE learner_id=?", (u["learner_id"],))}
    if u.get("learner_id"):
        cx["levels"] = _levels(u["learner_id"])
        cx["skills"] = _relevant_skills(u["learner_id"])
    if u["role"] == "recruiter":
        cx["org_id"] = org_of(u["id"])[0]
    return cx


def _cards(rows, cx, authors=None):
    """Full post cards for rows, with counts in a few bulk queries."""
    from . import jobs
    if not rows:
        return []
    A = authors or Authors()
    ids = tuple(r["id"] for r in rows)
    u = cx["u"]
    with db.conn() as c:
        rx = {}
        mine = {}
        for r in c.execute(f"SELECT post_id, user_id, kind FROM social_reactions WHERE post_id IN ({_ph(len(ids))})", ids):
            rx.setdefault(r["post_id"], {}).setdefault(r["kind"], 0)
            rx[r["post_id"]][r["kind"]] += 1
            if u and r["user_id"] == u["id"]:
                mine[r["post_id"]] = r["kind"]
        cm = {r["post_id"]: r["n"] for r in
              c.execute(f"SELECT post_id, COUNT(*) AS n FROM social_comments WHERE removed=0 AND post_id IN ({_ph(len(ids))}) GROUP BY post_id", ids)}
    out = []
    sk = data.skills()
    for r in rows:
        author = A.get(r["author_id"])
        org = A.org(r["org_id"]) if r["org_id"] else None
        p = {"id": r["id"], "kind": r["kind"], "title": r["title"] or "", "body": r["body"] or "", "created_at": r["created_at"],
             "author": author, "org": org, "link": db.loads(r["link_json"]) if r["link_json"] else None,
             "tags": [{"skill_id": t, "name": sk.get(t, {}).get("name", t)} for t in (db.loads(r["tags_json"]) if r["tags_json"] else [])],
             "proof": db.loads(r["proof_json"]) if r["proof_json"] and r["kind"] == "proof" else None,
             "event": db.loads(r["proof_json"]) if r["proof_json"] and r["kind"] in ("company", "institution") else None,
             "mentions": db.loads(r["mentions_json"]) if r["mentions_json"] else [],
             "reactions": rx.get(r["id"], {}), "reacted": mine.get(r["id"]), "comments": cm.get(r["id"], 0),
             "saved": r["id"] in cx["saved"], "mine": bool(u and u["id"] == r["author_id"]), "held": bool(r["held"])}
        p["reaction_total"] = sum(p["reactions"].values())
        if org:
            p["following"] = org["org_id"] in cx["following_orgs"]
        else:
            p["following"] = r["author_id"] in cx["following_users"]
        if r["kind"] in ("job", "internship") and r["job_id"]:
            try:
                j = jobs.get_job(r["job_id"])
                p["job"] = {"id": j["id"], "title": j["title"], "org": j["org"], "location": j["location"], "pay": j["pay"],
                            "deadline": j["deadline"], "kind": j["kind"], "applicants": j["applicants"],
                            "skills": [{"skill_id": s["skill_id"], "name": s["name"], "min_level": s["min_level"]} for s in j["skills"]]}
                if u and u.get("learner_id"):
                    p["job"]["readiness"] = readiness(j, cx["levels"])
                    p["job"]["application"] = cx["apps"].get(j["id"])
                p["job"]["own"] = bool(u and u["role"] == "recruiter" and cx["org_id"] and cx["org_id"] == j.get("org_id"))
            except KeyError:
                p["job"] = None
        if r["kind"] == "post" and p["mine"] and p["link"] and p["link"].get("kind") == "github" and u.get("learner_id"):
            with db.conn() as c:
                had = c.execute("SELECT status FROM projects WHERE learner_id=? AND owner=? AND repo=?",
                                (u["learner_id"], p["link"]["owner"], p["link"]["repo"])).fetchone()
            p["verify_project"] = {"state": had["status"] if had else None}
        out.append(p)
    return out


def _score(r, cx, eng):
    """Top ranking. Recency first (a 1 day half life), then who you follow and what is relevant to your skills."""
    age = _age_h(r["created_at"])
    s = 10 * math.exp(-age / 36)
    u = cx["u"]
    if u:
        if r["author_id"] in cx["following_users"] or (r["org_id"] and r["org_id"] in cx["following_orgs"]):
            s += 6
        tags = set(db.loads(r["tags_json"]) if r["tags_json"] else [])
        if r.get("_job_skills"):
            tags |= r["_job_skills"]
        s += min(6, 2 * len(tags & cx["skills"]))
        if r["author_id"] == u["id"] and age < 24:
            s += 3
        if r["kind"] in ("job", "internship") and u["role"] != "learner":
            s -= 2
        if u["role"] == "recruiter" and r["kind"] == "proof":
            s += 2
    if r["kind"] == "proof":
        s += 1
    if r["kind"] == "tip":
        s += 0.5
    s += 1.2 * math.log1p(eng.get(r["id"], 0))
    return s


def feed(u, mode="top", cursor=0, limit=PAGE, kind=None, author=None, saved=False):
    ensure()
    sync_jobs()
    sync_all_proof()
    if u and u.get("learner_id"):
        sync_proof(u["id"], u["learner_id"])
    cx = _viewer_ctx(u)
    limit = max(1, min(20, int(limit or PAGE)))
    cursor = max(0, int(cursor or 0))
    q = "SELECT * FROM social_posts WHERE deleted=0 AND removed=0"
    args = []
    if kind:
        kinds = [k for k in kind.split(",") if k in KINDS + ("internship",)]
        if "job" in kinds:
            kinds.append("internship")
        if kinds:
            q += f" AND kind IN ({_ph(len(kinds))})"
            args += kinds
    if author:
        if author.startswith("org:"):
            q += " AND org_id=?"
            args.append(author[4:])
        else:
            a = _user_by_handle(author)
            q += " AND author_id=?"
            args.append(a["id"] if a else "-")
    q += " ORDER BY created_at DESC LIMIT 400"
    with db.conn() as c:
        rows = [dict(r) for r in c.execute(q, tuple(args))]
        eng = {}
        for r in c.execute("SELECT post_id, COUNT(*) AS n FROM social_reactions GROUP BY post_id"):
            eng[r["post_id"]] = eng.get(r["post_id"], 0) + r["n"]
        for r in c.execute("SELECT post_id, COUNT(*) AS n FROM social_comments WHERE removed=0 GROUP BY post_id"):
            eng[r["post_id"]] = eng.get(r["post_id"], 0) + 2 * r["n"]
    uid = u["id"] if u else None
    rows = [r for r in rows if r["id"] not in cx["hidden"] and (not r["held"] or r["author_id"] == uid)]
    if saved:
        rows = [r for r in rows if r["id"] in cx["saved"]]
    if mode != "latest" and not saved:
        jobskills = _job_skills({r["job_id"] for r in rows if r["job_id"]})
        for r in rows:
            r["_job_skills"] = jobskills.get(r["job_id"], set())
        for r in rows:
            r["_s"] = _score(r, cx, eng)
        rows.sort(key=lambda r: -r["_s"])
        seen = {}
        for r in rows:   # variety: each further post by the same person or organisation ranks a little lower
            k = r["org_id"] or r["author_id"]
            r["_s"] -= 2.5 * seen.get(k, 0)
            seen[k] = seen.get(k, 0) + 1
        rows.sort(key=lambda r: -r["_s"])
    page = rows[cursor:cursor + limit]
    nxt = cursor + limit if cursor + limit < len(rows) else None
    out = {"items": _cards(page, cx), "next": nxt, "mode": "latest" if mode == "latest" else "top"}
    return out


def _job_skills(ids):
    if not ids:
        return {}
    with db.conn() as c:
        rows = c.execute(f"SELECT id, skills_json FROM jobs WHERE id IN ({_ph(len(ids))})", tuple(ids)).fetchall()
    return {r["id"]: {s["skill_id"] for s in db.loads(r["skills_json"]) or []} for r in rows}


def get(pid, u):
    r = _post_row(pid)
    if r["removed"] or (r["held"] and not (u and u["id"] == r["author_id"])):
        raise KeyError("post not found")
    return _cards([r], _viewer_ctx(u))[0]


# ---------------------------------------------------------------- interactions
def react(pid, u, kind):
    if kind not in REACTIONS:
        raise ValueError("Pick like, celebrate or insightful")
    _post_row(pid)
    with db.conn() as c:
        cur = c.execute("SELECT kind FROM social_reactions WHERE post_id=? AND user_id=?", (pid, u["id"])).fetchone()
        c.execute("DELETE FROM social_reactions WHERE post_id=? AND user_id=?", (pid, u["id"]))
        if not cur or cur["kind"] != kind:
            c.execute("INSERT INTO social_reactions(post_id,user_id,kind,created_at) VALUES(?,?,?,?)", (pid, u["id"], kind, db.now()))
    p = get(pid, u)
    return {"id": pid, "reactions": p["reactions"], "reacted": p["reacted"], "reaction_total": p["reaction_total"]}


def comments(pid, u):
    _post_row(pid)
    with db.conn() as c:
        rows = [dict(r) for r in c.execute("SELECT * FROM social_comments WHERE post_id=? AND removed=0 ORDER BY created_at", (pid,))]
    A = Authors()
    top, by = [], {}
    for r in rows:
        cm = {"id": r["id"], "body": r["body"], "created_at": r["created_at"], "author": A.get(r["author_id"]),
              "mine": bool(u and u["id"] == r["author_id"]), "replies": [],
              "mentions": [m["handle"] for m in _mentions(r["body"], r["author_id"])] if "@" in (r["body"] or "") else []}
        if r["parent_id"] and r["parent_id"] in by:
            by[r["parent_id"]]["replies"].append(cm)
        else:
            top.append(cm)
            by[r["id"]] = cm
    return {"items": top, "total": len(rows)}


def comment(pid, u, body, parent_id=None):
    body = (body or "").strip()
    if not body:
        raise ValueError("Write a comment first")
    if len(body) > 1200:
        raise ValueError("Keep comments under 1200 characters")
    _post_row(pid)
    with db.conn() as c:
        if parent_id:
            par = c.execute("SELECT id, parent_id, post_id FROM social_comments WHERE id=?", (parent_id,)).fetchone()
            if not par or par["post_id"] != pid:
                raise KeyError("comment not found")
            parent_id = par["parent_id"] or par["id"]   # one level of replies: a reply to a reply joins the same thread
        cid = _id("sc")
        c.execute("INSERT INTO social_comments(id,post_id,parent_id,author_id,body,created_at) VALUES(?,?,?,?,?,?)",
                  (cid, pid, parent_id, u["id"], body, db.now()))
    ms = _mentions(body, u["id"])
    _notify_mentions(ms, u["handle"], pid)
    return comments(pid, u)


def delete_comment(cid, u):
    with db.conn() as c:
        r = c.execute("SELECT post_id, author_id FROM social_comments WHERE id=?", (cid,)).fetchone()
        if not r:
            raise KeyError("comment not found")
        if r["author_id"] != u["id"]:
            raise PermissionError("You can only delete your own comments")
        c.execute("UPDATE social_comments SET removed=1 WHERE id=? OR parent_id=?", (cid, cid))
    return comments(r["post_id"], u)


def _toggle(table, u, pid, on=None):
    _post_row(pid)
    with db.conn() as c:
        have = c.execute(f"SELECT 1 FROM {table} WHERE user_id=? AND post_id=?", (u["id"], pid)).fetchone()
        want = (not have) if on is None else bool(on)
        c.execute(f"DELETE FROM {table} WHERE user_id=? AND post_id=?", (u["id"], pid))
        if want:
            c.execute(f"INSERT INTO {table}(user_id,post_id,created_at) VALUES(?,?,?)", (u["id"], pid, db.now()))
    return want


def save(pid, u, on=None):
    return {"id": pid, "saved": _toggle("social_saves", u, pid, on)}


def hide(pid, u, on=True):
    return {"id": pid, "hidden": _toggle("social_hidden", u, pid, on)}


def follow(u, handle=None, org_id=None, on=True):
    ensure()
    if org_id:
        with db.conn() as c:
            if not c.execute("SELECT 1 FROM orgs WHERE id=?", (org_id,)).fetchone():
                raise KeyError("organisation not found")
        kind, tid = "org", org_id
    else:
        t = _user_by_handle(handle)
        if not t:
            raise KeyError("No one has that handle")
        if t["id"] == u["id"]:
            raise ValueError("You cannot follow yourself")
        kind, tid = "user", t["id"]
    with db.conn() as c:
        c.execute("DELETE FROM social_follows WHERE follower_id=? AND target_kind=? AND target_id=?", (u["id"], kind, tid))
        if on:
            c.execute("INSERT INTO social_follows(follower_id,target_kind,target_id,created_at) VALUES(?,?,?,?)", (u["id"], kind, tid, db.now()))
    return {"following": bool(on), "kind": kind, "handle": handle, "org_id": org_id}


def report(u, reason, note="", post_id=None, comment_id=None):
    ensure()
    if reason not in REPORT_REASONS:
        raise ValueError("Pick a reason")
    if not post_id and not comment_id:
        raise ValueError("Report a post or a comment")
    if comment_id:
        with db.conn() as c:
            r = c.execute("SELECT post_id FROM social_comments WHERE id=?", (comment_id,)).fetchone()
        if not r:
            raise KeyError("comment not found")
        post_id = post_id or r["post_id"]
    _post_row(post_id)
    with db.conn() as c:
        dup = c.execute("SELECT id FROM social_reports WHERE reporter_id=? AND post_id=? AND COALESCE(comment_id,'')=? AND status='open'",
                        (u["id"], post_id, comment_id or "")).fetchone()
        if not dup:
            c.execute("INSERT INTO social_reports(post_id,comment_id,reporter_id,reason,note,status,at) VALUES(?,?,?,?,?,?,?)",
                      (post_id, comment_id, u["id"], reason, (note or "").strip()[:500], "open", db.now()))
        if not comment_id:
            n = c.execute("SELECT COUNT(DISTINCT reporter_id) AS n FROM social_reports WHERE post_id=? AND comment_id IS NULL AND status='open'",
                          (post_id,)).fetchone()["n"]
            if n >= HOLD_AT:
                c.execute("UPDATE social_posts SET held=1 WHERE id=?", (post_id,))
    if not comment_id:
        hide(post_id, u, True)   # the reporter stops seeing it at once
    return {"ok": True, "duplicate": bool(dup)}


# ---------------------------------------------------------------- moderation (backend only: held posts and open reports for an operator script)
def report_queue(status="open"):
    ensure()
    with db.conn() as c:
        sql = "SELECT * FROM social_reports" + ("" if status == "all" else " WHERE status=?") + " ORDER BY at DESC LIMIT 300"
        rows = [dict(r) for r in c.execute(sql, () if status == "all" else (status,))]
    A = Authors()
    groups = {}
    for r in rows:
        key = (r["post_id"], r["comment_id"])
        g = groups.setdefault(key, {"post_id": r["post_id"], "comment_id": r["comment_id"], "reports": [], "reasons": {}})
        g["reports"].append({"id": r["id"], "reason": r["reason"], "note": r["note"], "status": r["status"], "at": r["at"],
                             "resolution": r["resolution"]})
        g["reasons"][r["reason"]] = g["reasons"].get(r["reason"], 0) + 1
    out = []
    for (pid, cid), g in groups.items():
        with db.conn() as c:
            p = c.execute("SELECT * FROM social_posts WHERE id=?", (pid,)).fetchone()
            cm = c.execute("SELECT * FROM social_comments WHERE id=?", (cid,)).fetchone() if cid else None
        if not p:
            continue
        tgt = cm or p
        out.append({**g, "id": g["reports"][0]["id"], "count": len(g["reports"]), "target": "comment" if cm else "post",
                    "kind": p["kind"], "body": (tgt["body"] or p["title"] or "")[:600], "author": A.get(tgt["author_id"]),
                    "held": bool(p["held"]), "removed": bool(tgt["removed"])})
    out.sort(key=lambda g: (-g["count"], g["reports"][0]["at"]))
    return {"items": out, "reasons": list(REPORT_REASONS)}


def resolve(rid, action, admin_id, note=""):
    if action not in ("remove", "keep"):
        raise ValueError("Pick remove or keep")
    with db.conn() as c:
        r = c.execute("SELECT * FROM social_reports WHERE id=?", (rid,)).fetchone()
        if not r:
            raise KeyError("report not found")
        if r["comment_id"]:
            if action == "remove":
                c.execute("UPDATE social_comments SET removed=1 WHERE id=? OR parent_id=?", (r["comment_id"], r["comment_id"]))
            c.execute("UPDATE social_reports SET status=?, resolution=?, by_admin=?, resolved_at=? WHERE comment_id=? AND status='open'",
                      ("resolved" if action == "remove" else "dismissed", action + (": " + note if note else ""), admin_id, db.now(), r["comment_id"]))
        else:
            if action == "remove":
                c.execute("UPDATE social_posts SET removed=1, held=0 WHERE id=?", (r["post_id"],))
            else:
                c.execute("UPDATE social_posts SET held=0 WHERE id=?", (r["post_id"],))
            c.execute("UPDATE social_reports SET status=?, resolution=?, by_admin=?, resolved_at=? WHERE post_id=? AND comment_id IS NULL "
                      "AND status='open'", ("resolved" if action == "remove" else "dismissed", action + (": " + note if note else ""),
                                            admin_id, db.now(), r["post_id"]))
    return {"ok": True}


# ---------------------------------------------------------------- side panels
def me(u):
    """Left card: identity as the feed shows it, proof score, skills proven, verify code, follow counts."""
    ensure()
    A = Authors()
    card = A.get(u["id"])
    with db.conn() as c:
        followers = c.execute("SELECT COUNT(*) AS n FROM social_follows WHERE target_kind='user' AND target_id=?", (u["id"],)).fetchone()["n"]
        following = c.execute("SELECT COUNT(*) AS n FROM social_follows WHERE follower_id=?", (u["id"],)).fetchone()["n"]
        posts = c.execute("SELECT COUNT(*) AS n FROM social_posts WHERE author_id=? AND deleted=0 AND removed=0", (u["id"],)).fetchone()["n"]
        saved = c.execute("SELECT COUNT(*) AS n FROM social_saves WHERE user_id=?", (u["id"],)).fetchone()["n"]
    out = {"author": card, "settings": settings(u["id"]), "followers": followers, "following": following, "posts": posts, "saved": saved,
           "role": u["role"]}
    if u.get("learner_id"):
        lid = u["learner_id"]
        with db.conn() as c:
            L = c.execute("SELECT display_name, target_role FROM learners WHERE id=?", (lid,)).fetchone()
        role = data.roles().get(L["target_role"]) if L else None
        out.update({"name": L["display_name"] if L else "", "target_role": role["title"] if role else None,
                    "proof_score": proof_score(lid), "skills_proven": sum(1 for v in _levels(lid).values() if v > 0),
                    "verify_code": verify_code(lid)})
    elif u["role"] == "recruiter":
        oid, okind = org_of(u["id"])
        o = A.org(oid) if oid else None
        with db.conn() as c:
            ofl = c.execute("SELECT COUNT(*) AS n FROM social_follows WHERE target_kind='org' AND target_id=?", (oid or "-",)).fetchone()["n"]
            open_jobs = c.execute("SELECT COUNT(*) AS n FROM social_posts WHERE org_id=? AND kind IN ('job','internship') AND deleted=0",
                                  (oid or "-",)).fetchone()["n"]
        out.update({"org": o, "org_followers": ofl, "open_jobs": open_jobs})
    return out


def jobs_for(u, n=3):
    from . import jobs
    if not u or not u.get("learner_id"):
        return []
    lv = _levels(u["learner_id"])
    want = _relevant_skills(u["learner_id"])
    with db.conn() as c:
        applied = {r["job_id"] for r in c.execute("SELECT job_id FROM applications WHERE learner_id=?", (u["learner_id"],))}
    out = []
    for j in jobs.list_jobs():
        if j["id"] in applied or not j["skills"]:
            continue
        rd = readiness(j, lv)
        rel = len({s["skill_id"] for s in j["skills"]} & want)
        if not rel:
            continue
        out.append({"id": j["id"], "title": j["title"], "org": j["org"], "location": j["location"], "kind": j.get("kind"), **rd, "_rel": rel})
    out.sort(key=lambda x: (-x["pct"], -x["_rel"], x["title"]))
    seen, uniq = set(), []
    for x in out:   # the same opening posted twice shows once
        k = ((x["title"] or "").strip().lower(), x["org"])
        if k not in seen:
            seen.add(k)
            x.pop("_rel")
            uniq.append(x)
    return uniq[:n]


def leaderboard(u, n=5):
    """Top 5 this week plus the viewer's rank. Uses the league boards when present, else the classic proof board."""
    if not u or not u.get("learner_id"):
        return None
    lid = u["learner_id"]
    try:
        from . import compete
        b = compete.board(lid, "global", "week", "proof", limit=n)
        ini = {}
        for p in compete.people().values():   # the board's private initials code -> a readable initial and city
            if p["name_mode"] != "handle" or not p["handle"]:
                ini[compete.initials(p)] = (p["name"][:1].upper() + ".") + (", " + p["city"] if p["city"] else "")
        rows = [{"label": ini.get(r["label"], r["label"]) if not r["you"] else r["label"], "rank": r["rank"], "score": r["score"],
                 "you": r["you"]} for r in b["rows"][:n]]
        you = b.get("you") or {}
        return {"rows": rows, "you": {"rank": you.get("rank"), "score": you.get("score")}, "total": b.get("total"), "source": "week",
                "too_small": bool(b.get("too_small"))}
    except Exception:
        pass
    try:
        from . import rank
        b = rank.leaderboard(lid, limit=n)
        return {"rows": [{"label": r["code"], "rank": r["rank"], "score": r["score"], "you": r["you"]} for r in b["rows"][:n]],
                "you": {"rank": b["you"]["rank"], "score": b["you"]["score"]}, "total": b.get("total"), "source": "all"}
    except Exception:
        return None


def suggestions(u, n_people=3, n_orgs=3):
    """People and organisations to follow: active posters you do not follow yet, people in your field first."""
    ensure()
    cx = _viewer_ctx(u) if u else _viewer_ctx(None)
    A = Authors()
    with db.conn() as c:
        rows = c.execute("SELECT author_id, org_id, kind, COUNT(*) AS n FROM social_posts WHERE deleted=0 AND removed=0 AND held=0 "
                         "GROUP BY author_id, org_id, kind").fetchall()
    people, orgs = {}, {}
    for r in rows:
        r = dict(r)
        n = r["n"] if "n" in r else 0
        if r["org_id"]:
            orgs[r["org_id"]] = orgs.get(r["org_id"], 0) + n
        elif r["kind"] in ("post", "proof", "tip"):
            people[r["author_id"]] = people.get(r["author_id"], 0) + n + (2 if r["kind"] == "proof" else 0)
    me_field = A.get(u["id"]).get("field") if u else None
    pl = []
    for uid, n in people.items():
        if u and (uid == u["id"] or uid in cx["following_users"]):
            continue
        a = A.get(uid)
        if not a.get("handle"):
            continue
        pl.append((-(n + (5 if me_field and a.get("field") == me_field else 0)), a["label"], a))
    pl.sort(key=lambda x: (x[0], x[1]))
    ol = []
    my_org = org_of(u["id"])[0] if u and u["role"] == "recruiter" else None
    for oid, n in orgs.items():
        if oid in cx["following_orgs"] or oid == my_org:
            continue
        o = A.org(oid)
        if o:
            ol.append((-(n + (3 if o["verified"] else 0)), o["label"], o))
    ol.sort(key=lambda x: (x[0], x[1]))
    return {"people": [x[2] for x in pl[:n_people]], "orgs": [x[2] for x in ol[:n_orgs]]}


def attention(u):
    """Needs your attention: the learner's next actions on applications (interview invites, offers, feedback)."""
    if not u or not u.get("learner_id"):
        return []
    try:
        from . import feed as oldfeed
        return [i for i in oldfeed.invites(u["learner_id"]) if i.get("next_action")][:4]
    except Exception:
        return []
