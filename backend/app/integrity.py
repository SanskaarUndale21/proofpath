"""Integrity event log for every assessment: AI interview, technical round, adaptive challenge and 3 minute checks,
sandbox scored tasks and the canvas in assessed mode.

The browser (frontend/src/components/integrity) records what happened and when: tab away, focus lost, full screen
exits, paste and copy attempts, face and camera signals, typing signals, network drops. Events are sent in batches
with a batch id, so a retry after a network drop never stores an event twice, and a batch that arrives late is marked
late instead of being dropped or faked. The server then adds what only it can see: the same answer as another
learner (collusion), answers that look machine written (a "possible", never a verdict), device or network changes
mid session, two sessions at once and impossible timings.

Rules
  * Flags are for a person to review. Nothing here changes a skill score, a stage or a decision.
  * Grace windows: a tab switch under 3 s, a glance under 4 s, a network blip: shown in the timeline, never counted.
  * Severity is decided here, not by the browser.
  * The learner sees their own timeline in plain words and can ask for a review. A recruiter sees it only for an
    application in their org, with device details hidden while the application is blind.
"""
import hashlib
import re
import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, Header, Request
from pydantic import BaseModel, Field

from . import auth, config, db, security

router = APIRouter(prefix="/api/integrity", tags=["integrity"])

KINDS = ("interview", "technical", "challenge", "sandbox", "canvas_assessed")
MODES = ("full", "light")
MAX_EVENTS = 200          # per batch
MAX_SESSION_EVENTS = 3000
MAX_T_MS = 6 * 3600 * 1000

# Client event types. Every one is a FLAG FOR REVIEW at most.
TYPES = {
    "session_start", "session_end", "tab_away", "window_blur", "fullscreen_exit", "paste_blocked", "paste", "copy_blocked",
    "copy", "context_menu", "devtools", "devtools_open", "split_screen", "multi_screen", "no_face", "multi_face", "look_away",
    "camera_off", "camera_virtual", "camera_frozen", "camera_looped", "face_mismatch", "voice_background", "bulk_insert",
    "robotic_typing", "fast_answer", "dom_injected", "offline",
    # spoken questions and accessibility (always info: never counted)
    "captions_used", "replay", "text_mode", "a11y_mode",
    # camera in full mode, or in a quiz with consent
    "phone_in_frame", "head_down_idle", "camera_covered",
}
NEVER_COUNTED = {"captions_used", "replay", "text_mode", "a11y_mode"}
# Server side types (derived at read time, never accepted from the browser)
DERIVED = {"similar_answer", "llm_like", "device_change", "ip_change", "concurrent_session", "impossible_timing", "timing_pattern"}

SEV_POINTS = {"info": 0, "low": 1, "medium": 3, "high": 6}
PER_TYPE_CAP = 3
RISK_REVIEW, RISK_HIGH = 4, 12
DETAIL_KEYS = {"chars", "words", "secs", "cps", "wpm", "tag", "host", "w", "h", "where", "brand", "count", "mode", "consent", "device",
               "screen", "cores", "mem", "touch", "item", "similarity", "confidence", "why", "faces", "reason", "late", "level",
               "score", "glances", "idle_s", "resume_s", "budget", "pattern"}

FORMULA = ("Each flagged event has points by severity: low 1, medium 3, high 6. Each kind of event counts at most "
           f"{PER_TYPE_CAP} times. Events a reviewer marked fine count 0. Under {RISK_REVIEW} points: clear. "
           f"{RISK_REVIEW} to {RISK_HIGH - 1}: worth a look. {RISK_HIGH} or more: needs review. Brief events inside the grace "
           "windows (tab away under 3 s, looking away under 4 s, network drops) are shown but never counted. "
           "This grade is separate from the skill score and never changes it.")
INNOCENT = ("Every flag can have an innocent cause: a notification popup, a phone call, poor light on the camera, an old "
            "phone, a patchy network, a writing helper extension. A person reviews the flags and decides; nothing is rejected "
            "automatically.")
LIMITS = ("Not detectable from a web page: a remote desktop or screen sharing app, a second device out of the camera's view, "
          "someone whispering answers quietly. Background voice detection only runs while the candidate types, and stays "
          "conservative.")


# ---------------------------------------------------------------- severity (authoritative, with grace windows)
def severity(typ, dur=None, d=None, nth=1):
    d = d or {}
    dur = float(dur or 0)
    if typ in ("session_start", "session_end", "offline", "context_menu") or typ in NEVER_COUNTED:
        return "info"
    if typ == "phone_in_frame":
        return "low" if dur < 3 else "medium"
    if typ == "head_down_idle":
        return "low"
    if typ == "camera_covered":
        return "info" if dur < 5 else "low"
    if typ == "timing_pattern":
        return "low"
    if typ == "tab_away":
        return "info" if dur < 3 else "low" if dur < 30 else "medium"
    if typ == "window_blur":
        return "info" if dur < 3 else "low"
    if typ == "fullscreen_exit":
        return "info" if dur < 5 else "low"
    if typ == "look_away":
        return "info" if dur < 4 else "low" if dur < 20 else "medium"
    if typ == "no_face":
        return "info" if dur < 5 else "low" if dur < 30 else "medium"
    if typ in ("paste", "copy"):
        return "info" if nth == 1 else "low"
    if typ == "paste_blocked":
        return "low"
    if typ == "copy_blocked":
        return "low" if nth < 3 else "medium"
    if typ in ("split_screen", "multi_screen", "camera_off", "devtools_open", "dom_injected", "voice_background", "llm_like", "ip_change"):
        return "info" if typ == "ip_change" else "low"
    if typ == "camera_frozen":
        return "info" if dur < 10 else "medium"
    if typ in ("devtools", "multi_face", "camera_virtual", "camera_looped", "bulk_insert", "robotic_typing", "fast_answer",
               "device_change", "concurrent_session", "impossible_timing"):
        return "medium"
    if typ == "similar_answer":
        return "high" if float(d.get("similarity") or 0) >= 0.9 else "medium"
    if typ == "face_mismatch":
        return "high"
    return "low"


# ---------------------------------------------------------------- helpers
def _now_dt():
    return datetime.now(timezone.utc)


def _parse(s):
    try:
        return datetime.fromisoformat(str(s).replace("Z", "+00:00"))
    except (TypeError, ValueError):
        return None


def _h(x):
    return hashlib.sha256((str(config.DB_PATH) + "|integrity|" + (x or "")).encode()).hexdigest()[:12]


def _clean_details(d):
    if not isinstance(d, dict):
        return {}
    out = {}
    for k, v in list(d.items())[:20]:
        if k not in DETAIL_KEYS:
            continue
        if isinstance(v, bool) or v is None:
            out[k] = v
        elif isinstance(v, (int, float)):
            out[k] = round(float(v), 3) if isinstance(v, float) else v
        else:
            out[k] = str(v)[:80]
    return out


def _learner_of(u):
    if not u or u.get("role") != "learner" or not u.get("learner_id"):
        raise PermissionError("learner only")
    return u["learner_id"]


def _source_owner(kind, sid):
    """Owner learner id of the assessment the session belongs to, or None when the kind has no server row
    (canvas_assessed sessions are created by their first batch)."""
    with db.conn() as c:
        if kind == "interview":
            r = c.execute("SELECT learner_id FROM interviews WHERE id=?", (sid,)).fetchone()
        elif kind == "technical":
            r = c.execute("SELECT learner_id FROM tech_rounds WHERE id=?", (sid,)).fetchone()
        elif kind in ("challenge", "sandbox"):
            r = c.execute("SELECT learner_id FROM sessions WHERE id=?", (sid,)).fetchone()
        else:
            return None
    if not r:
        raise KeyError("session not found")
    return r["learner_id"]


def _session(kind, sid):
    with db.conn() as c:
        r = c.execute("SELECT * FROM integrity_sessions WHERE id=?", (f"{kind}:{sid}",)).fetchone()
    return dict(r) if r else None


# ---------------------------------------------------------------- ingest
class EventIn(BaseModel):
    id: str = Field(default="", max_length=40)
    type: str = Field(max_length=40)
    t: int = 0                       # ms into the session (client clock)
    at: str | None = Field(default=None, max_length=40)
    dur: float | None = None         # seconds
    d: dict | None = None


class BatchIn(BaseModel):
    kind: str
    session_id: str = Field(max_length=80)
    batch_id: str = Field(max_length=64)
    mode: str = "light"
    started_at: str | None = Field(default=None, max_length=40)
    events: list[EventIn] = Field(default_factory=list)


def _limit(u):
    if not config.RATE_LIMIT:
        return
    ok, wait = security.take("integrity", "u:" + u["id"], 40, 30)
    if not ok:
        raise TooFast(wait)


class TooFast(Exception):
    def __init__(self, wait):
        super().__init__("Too many integrity batches. Please wait.")
        self.wait = wait


def ingest(u, b: BatchIn, ip="", ua=""):
    """Store one batch. Idempotent by batch id: the same batch sent twice is stored once."""
    lid = _learner_of(u)
    if b.kind not in KINDS:
        raise ValueError("unknown session kind")
    if not re.fullmatch(r"[A-Za-z0-9_.:-]{3,80}", b.session_id or "") or not re.fullmatch(r"[A-Za-z0-9_-]{6,64}", b.batch_id or ""):
        raise ValueError("bad id")
    if len(b.events) > MAX_EVENTS:
        raise ValueError(f"at most {MAX_EVENTS} events per batch")
    key = f"{b.kind}:{b.session_id}"
    sess = _session(b.kind, b.session_id)
    if sess:
        if sess["learner_id"] != lid:
            raise PermissionError("not your session")
    else:
        owner = _source_owner(b.kind, b.session_id)
        if owner is not None and owner != lid:
            raise PermissionError("not your session")
        if b.kind == "canvas_assessed" and not b.session_id.startswith("cv_"):
            raise ValueError("bad canvas session id")
        st = _parse(b.started_at) or _now_dt()
        if st > _now_dt():
            st = _now_dt()
        with db.conn() as c:
            if not c.execute("SELECT 1 FROM integrity_sessions WHERE id=?", (key,)).fetchone():
                c.execute("INSERT INTO integrity_sessions(id,kind,session_id,learner_id,mode,started_at,created_at,last_at) VALUES(?,?,?,?,?,?,?,?)",
                          (key, b.kind, b.session_id, lid, b.mode if b.mode in MODES else "light", st.isoformat(), db.now(), db.now()))
        sess = _session(b.kind, b.session_id)
    with db.conn() as c:
        if c.execute("SELECT 1 FROM integrity_batches WHERE id=?", (f"{key}:{b.batch_id}",)).fetchone():
            return {"stored": 0, "duplicate": True}
        n_have = c.execute("SELECT COUNT(*) AS n FROM integrity_events WHERE sess_id=?", (key,)).fetchone()
        n_have = n_have["n"] if db.is_pg() else n_have[0]
        eids = [e.id for e in b.events if e.id]
        seen = set()
        if eids:
            q = "SELECT eid FROM integrity_events WHERE sess_id=? AND eid IN (" + ",".join("?" * len(eids)) + ")"
            seen = {r["eid"] for r in c.execute(q, (key, *eids))}
        room = max(0, MAX_SESSION_EVENTS - n_have)
        now = _now_dt()
        rows = []
        for e in b.events:
            if len(rows) >= room:
                break
            if e.type not in TYPES or (e.id and e.id in seen):
                continue
            if e.id:
                seen.add(e.id)
            t = max(0, min(int(e.t or 0), MAX_T_MS))
            dur = None if e.dur is None else max(0.0, min(float(e.dur), 6 * 3600.0))
            d = _clean_details(e.d)
            at = _parse(e.at)
            if at and (now - at).total_seconds() > 90:
                d["late"] = True       # recorded while offline, delivered later
            rows.append((key, sess["kind"], sess["session_id"], lid, b.batch_id, (e.id or "")[:40], e.type, t,
                         (at or now).isoformat(), dur, db.dumps(d), ""))
        # the batch row first: a second copy of the same batch racing this one fails on the primary key and stores nothing
        c.execute("INSERT INTO integrity_batches(id,sess_id,n,ip_hash,ua_hash,at) VALUES(?,?,?,?,?,?)",
                  (f"{key}:{b.batch_id}", key, len(rows), _h(ip) if ip else "", _h(ua) if ua else "", db.now()))
        for r in rows:
            c.execute("INSERT INTO integrity_events(sess_id,kind,session_id,learner_id,batch_id,eid,type,t_ms,at,duration_s,details_json,severity) "
                      "VALUES(?,?,?,?,?,?,?,?,?,?,?,?)", r)
        c.execute("UPDATE integrity_sessions SET last_at=? WHERE id=?", (db.now(), key))
    return {"stored": len(rows), "duplicate": False}


# ---------------------------------------------------------------- server side detections
def _norm(text):
    t = re.sub(r"[^\w\s]", " ", (text or "").lower())
    return re.sub(r"\s+", " ", t).strip()


def _shingles(text, k=3):
    w = _norm(text).split()
    return {" ".join(w[i:i + k]) for i in range(max(0, len(w) - k + 1))}


def similarity(a, b):
    """Jaccard similarity of word 3-gram shingles of the normalised texts (0..1)."""
    A, B = _shingles(a), _shingles(b)
    if not A or not B:
        return 0.0
    return len(A & B) / len(A | B)


SIM_MIN_WORDS = 25
SIM_FLAG = 0.8

LLM_MARKERS = [r"\bin conclusion\b", r"\bfurthermore\b", r"\bmoreover\b", r"\bit is (important|worth|essential) to note\b",
               r"\badditionally\b", r"\boverall,", r"\bin summary\b", r"\bcertainly!", r"\bas an ai\b", r"\bdelve\b",
               r"\bleverag(e|ing)\b", r"\bseamless(ly)?\b", r"\brobust\b", r"\bkey (considerations|takeaways)\b", r"\bhere'?s\b"]


def llm_likeness(text):
    """Offline stylometric heuristic: returns (confidence 0..1, reasons). A 'possible', never a verdict.
    Long, very regular sentences, list formatting and stock phrases raise it; short or chatty answers stay low."""
    words = (text or "").split()
    if len(words) < 60:
        return 0.0, []
    reasons, score = [], 0.0
    hits = sum(1 for p in LLM_MARKERS if re.search(p, text, re.I))
    if hits:
        score += min(0.45, 0.15 * hits)
        reasons.append(f"{hits} stock phrase(s) common in machine written text")
    if re.search(r"(^|\n)\s*(\d+\.|[-*•])\s+\S", text) and len(re.findall(r"(^|\n)\s*(\d+\.|[-*•])\s+", text)) >= 3:
        score += 0.25
        reasons.append("formatted as a list")
    sents = [s for s in re.split(r"[.!?]+\s", text) if len(s.split()) > 3]
    if len(sents) >= 4:
        ls = [len(s.split()) for s in sents]
        m = sum(ls) / len(ls)
        sd = (sum((x - m) ** 2 for x in ls) / len(ls)) ** 0.5
        if m > 18 and sd / m < 0.35:
            score += 0.25
            reasons.append("long sentences of very even length")
    if len(words) > 180:
        score += 0.1
        reasons.append("very long answer")
    return round(min(score, 0.95), 2), reasons


def _answers(kind, sid):
    """(item_id, text, ms, mode) for the answers of a session that we can read on the server."""
    out = []
    try:
        if kind == "interview":
            with db.conn() as c:
                r = c.execute("SELECT state_json FROM interviews WHERE id=?", (sid,)).fetchone()
            st = db.loads(r["state_json"]) if r else {}
            for x in st.get("turns") or []:
                out.append((x.get("task_id"), x.get("answer") or "", int(x.get("ms") or 0), x.get("mode") or "text"))
        elif kind == "technical":
            with db.conn() as c:
                r = c.execute("SELECT task_id, state_json FROM tech_rounds WHERE id=?", (sid,)).fetchone()
            st = db.loads(r["state_json"]) if r else {}
            sub = st.get("sub") or {}
            if sub.get("code"):
                out.append(("code:" + (r["task_id"] or ""), sub["code"], 0, "code"))
            for i, f in enumerate(st.get("fus") or []):
                if f.get("a"):
                    out.append((f"fu:{r['task_id']}:{i}", f["a"], 0, f.get("mode") or "text"))
    except Exception:
        return []
    return out


def _peers(kind, item, learner_id, limit=400):
    """Other learners' answers to the same item, newest first."""
    rows = []
    with db.conn() as c:
        if kind == "interview":
            for r in c.execute("SELECT id, learner_id, state_json FROM interviews WHERE learner_id<>? ORDER BY created_at DESC LIMIT ?",
                               (learner_id, limit)):
                st = db.loads(r["state_json"])
                rows += [(r["learner_id"], x.get("answer") or "") for x in st.get("turns") or [] if x.get("task_id") == item]
        elif kind == "technical" and item.startswith("code:"):
            for r in c.execute("SELECT learner_id, state_json FROM tech_rounds WHERE learner_id<>? AND task_id=? ORDER BY created_at DESC LIMIT ?",
                               (learner_id, item[5:], limit)):
                rows.append((r["learner_id"], (db.loads(r["state_json"]).get("sub") or {}).get("code") or ""))
    return rows


def _span(sess_id, started_at):
    from datetime import timedelta
    st = _parse(started_at)
    if not st:
        return None, None
    with db.conn() as c:
        r = c.execute("SELECT MAX(t_ms + COALESCE(duration_s, 0) * 1000) AS m FROM integrity_events WHERE sess_id=?", (sess_id,)).fetchone()
    m = (r["m"] if db.is_pg() else r[0]) or 0
    return st, st + timedelta(milliseconds=float(m))


def derived(sess):
    """Server side events for one session. t_ms None when the moment is not known (shown as 'after the session')."""
    kind, sid, lid = sess["kind"], sess["session_id"], sess["learner_id"]
    out = []
    answers = _answers(kind, sid)
    for item, text, ms, mode in answers:
        if not item or len(text.split()) < SIM_MIN_WORDS:
            continue
        best = 0.0
        for _other, peer in _peers(kind, item, lid):
            if len(peer.split()) >= SIM_MIN_WORDS:
                best = max(best, similarity(text, peer))
                if best >= 0.99:
                    break
        if best >= SIM_FLAG:
            out.append({"type": "similar_answer", "t_ms": None, "duration_s": None,
                        "details": {"item": item, "similarity": round(best, 2)}})
        if mode in ("text", "voice"):
            conf, why = llm_likeness(text)
            if conf >= 0.55:
                out.append({"type": "llm_like", "t_ms": None, "duration_s": None,
                            "details": {"item": item, "confidence": conf, "why": "; ".join(why)}})
        if mode == "text" and ms > 0:
            words = len(text.split())
            wpm = words / (ms / 60000)
            if words >= 40 and wpm > 150:
                out.append({"type": "impossible_timing", "t_ms": None, "duration_s": round(ms / 1000, 1),
                            "details": {"item": item, "words": words, "wpm": round(wpm)}})
    # quiz timing patterns (assess.py stores them with each response): idle or away, then a fast correct answer
    if kind in ("challenge", "sandbox"):
        st0 = _parse(sess["started_at"])
        with db.conn() as c:
            rs = [dict(r) for r in c.execute("SELECT item_id, ms, flags_json, created_at FROM responses WHERE session_id=? ORDER BY id", (sid,))]
        for r in rs:
            for f in (db.loads(r["flags_json"]) or {}).get("timing") or []:
                at = _parse(r["created_at"])
                out.append({"type": "timing_pattern", "t_ms": max(0, int((at - st0).total_seconds() * 1000)) if at and st0 else None,
                            "duration_s": round((r["ms"] or 0) / 1000, 1),
                            "details": {"item": r["item_id"], "pattern": f.get("type"), "idle_s": f.get("idle_s"), "resume_s": f.get("resume_s"),
                                        "budget": f.get("budget")}})
    # device and network changes inside the session
    with db.conn() as c:
        bs = [dict(r) for r in c.execute("SELECT ip_hash, ua_hash, at FROM integrity_batches WHERE sess_id=? ORDER BY at", (sess["id"],))]
    st = _parse(sess["started_at"])
    for col, typ in (("ua_hash", "device_change"), ("ip_hash", "ip_change")):
        seen = None
        for b in bs:
            v = b[col]
            if not v:
                continue
            if seen and v != seen:
                at = _parse(b["at"])
                out.append({"type": typ, "t_ms": int((at - st).total_seconds() * 1000) if at and st else None, "duration_s": None, "details": {}})
                break
            seen = seen or v
    # two sessions at once for one account: overlap of the recorded spans (start + last event), not of delivery times
    with db.conn() as c:
        others = [dict(r) for r in c.execute("SELECT id, kind, started_at FROM integrity_sessions WHERE learner_id=? AND id<>? "
                                             "ORDER BY started_at DESC LIMIT 50", (lid, sess["id"]))]
    a0, a1 = _span(sess["id"], sess["started_at"])
    for o in others:
        b0, b1 = _span(o["id"], o["started_at"])
        if a0 and a1 and b0 and b1:
            overlap = (min(a1, b1) - max(a0, b0)).total_seconds()
            if overlap > 60:
                out.append({"type": "concurrent_session", "t_ms": max(0, int((max(a0, b0) - a0).total_seconds() * 1000)),
                            "duration_s": round(overlap), "details": {"mode": o["kind"]}})
                break
    for e in out:
        e["severity"] = severity(e["type"], e["duration_s"], e["details"])
        e["id"] = "s:" + e["type"] + ":" + str((e["details"] or {}).get("item") or "") + ("" if e["type"] != "timing_pattern" else ":" + str(e["t_ms"]))
        e["source"] = "server"
    return out


# ---------------------------------------------------------------- timeline and grade
def _reviews(sess_id):
    with db.conn() as c:
        rows = [dict(r) for r in c.execute("SELECT event_ref, status, note, by_name, at FROM integrity_reviews WHERE sess_id=? ORDER BY id", (sess_id,))]
    out = {}
    for r in rows:
        out.setdefault(r["event_ref"], []).append({"status": r["status"], "note": r["note"], "by": r["by_name"], "at": r["at"]})
    return out


def grade(events):
    """Explainable integrity grade from timeline events. Never touches a skill score."""
    pts, counted, by_type = 0, {}, {}
    for e in events:
        sev = e["severity"]
        s = by_type.setdefault(e["type"], {"type": e["type"], "count": 0, "flagged": 0, "seconds": 0.0})
        s["count"] += 1
        s["seconds"] += float(e.get("duration_s") or 0)
        if sev == "info":
            continue
        s["flagged"] += 1
        if (e.get("review") or {}).get("status") == "fine":
            continue
        n = counted.get(e["type"], 0)
        if n >= PER_TYPE_CAP:
            continue
        counted[e["type"]] = n + 1
        pts += SEV_POINTS[sev]
    for s in by_type.values():
        s["seconds"] = round(s["seconds"])
    risk = "clear" if pts < RISK_REVIEW else "review" if pts < RISK_HIGH else "high"
    summary = [s for s in by_type.values() if s["type"] not in ("session_start", "session_end")]
    summary.sort(key=lambda s: (-s["flagged"], -s["count"]))
    return {"points": pts, "risk": risk, "summary": summary, "formula": FORMULA,
            "flagged": sum(1 for e in events if e["severity"] != "info")}


def timeline(sess, blind=False, viewer="learner"):
    with db.conn() as c:
        rows = [dict(r) for r in c.execute("SELECT id, type, t_ms, at, duration_s, details_json FROM integrity_events WHERE sess_id=? "
                                           "ORDER BY t_ms, id", (sess["id"],))]
        ap = [dict(r) for r in c.execute("SELECT note, status, at FROM integrity_appeals WHERE sess_id=? ORDER BY id", (sess["id"],))]
    nth, events = {}, []
    for r in rows:
        nth[r["type"]] = nth.get(r["type"], 0) + 1
        d = db.loads(r["details_json"]) or {}
        if blind or viewer == "recruiter":
            d.pop("device", None)
        events.append({"id": str(r["id"]), "type": r["type"], "t_ms": r["t_ms"], "at": r["at"], "duration_s": r["duration_s"],
                       "details": d, "severity": severity(r["type"], r["duration_s"], d, nth[r["type"]]), "source": "browser"})
    events += derived(sess)
    rv = _reviews(sess["id"])
    for e in events:
        hist = rv.get(e["id"]) or []
        e["review"] = hist[-1] if hist else None
        e["reviews"] = hist if viewer == "recruiter" else [{k: h[k] for k in ("status", "at")} for h in hist]
    events.sort(key=lambda e: (e["t_ms"] is None, e["t_ms"] or 0))
    g = grade(events)
    end = max([e["t_ms"] or 0 for e in events] + [0])
    return {"kind": sess["kind"], "session_id": sess["session_id"], "mode": sess["mode"], "started_at": sess["started_at"],
            "last_at": sess["last_at"], "length_s": round(end / 1000), "events": events, "grade": g, "innocent": INNOCENT, "limits": LIMITS,
            "appeals": ap, "skill_score_unchanged": True}


# ---------------------------------------------------------------- access
def _app_sessions(row):
    """Integrity sessions that belong to an application: its AI interview(s) and technical round(s), plus the
    learner's assessed checks (challenge, sandbox, canvas assessed) which feed proven skills."""
    aid, lid = row["id"], row["learner_id"]
    with db.conn() as c:
        ivs = {r["interview_id"] for r in c.execute("SELECT interview_id FROM app_interviews WHERE app_id=?", (aid,))}
        ivr = ((row.get("report") or {}).get("interview") or {}).get("interview_id")
        if ivr:
            ivs.add(ivr)
        tech = {r["id"] for r in c.execute("SELECT id FROM tech_rounds WHERE app_id=?", (aid,))}
        keys = [f"interview:{i}" for i in ivs] + [f"technical:{i}" for i in tech]
        out = []
        if keys:
            out += [dict(r) for r in c.execute(f"SELECT * FROM integrity_sessions WHERE id IN ({','.join('?' * len(keys))})", tuple(keys))]
        out += [dict(r) for r in c.execute("SELECT * FROM integrity_sessions WHERE learner_id=? AND kind IN ('challenge','sandbox','canvas_assessed') "
                                           "ORDER BY started_at DESC LIMIT 10", (lid,))]
    out.sort(key=lambda s: s["started_at"] or "", reverse=True)
    return out


def for_app(cx, aid):
    from .hire import core
    row = core.can_app(cx, aid)
    blind = not core.is_revealed(aid)
    sess = _app_sessions(row)
    return {"app_id": aid, "blind": blind, "who": core.alias(cx["org_id"], row["learner_id"]) if blind else None,
            # sessions with nothing but start and end (an abandoned start, a dev double mount) are left out
            "sessions": [tl for tl in (timeline(s, blind=blind, viewer="recruiter") for s in sess)
                         if any(e["type"] not in ("session_start", "session_end") for e in tl["events"])],
            "can_review": True, "formula": FORMULA, "innocent": INNOCENT, "limits": LIMITS}


def review(cx, aid, kind, sid, event_ref, status, note):
    from .hire import core
    row = core.can_app(cx, aid)
    if status not in ("fine", "concern"):
        raise ValueError("status must be fine or concern")
    key = f"{kind}:{sid}"
    if key not in {s["id"] for s in _app_sessions(row)}:
        raise core.NotFound("session not found for this application")
    if status == "concern" and len((note or "").strip()) < 5:
        raise ValueError("Add a short note when you mark a concern")
    with db.conn() as c:
        c.execute("INSERT INTO integrity_reviews(sess_id,event_ref,status,note,by_user,by_name,org_id,app_id,at) VALUES(?,?,?,?,?,?,?,?,?)",
                  (key, str(event_ref)[:80], status, (note or "")[:500], cx["user_id"], cx.get("name") or cx.get("handle"), cx["org_id"], aid, db.now()))
    core.audit(cx, "integrity.review", job_id=row["job_id"], app_id=aid,
               detail={"session": key, "event": str(event_ref)[:80], "status": status, "note": (note or "")[:200]})
    return {"ok": True}


def appeal(u, kind, sid, note):
    lid = _learner_of(u)
    s = _session(kind, sid)
    if not s:
        raise KeyError("session not found")
    if s["learner_id"] != lid:
        raise PermissionError("not your session")
    note = (note or "").strip()
    if len(note) < 5:
        raise ValueError("Tell us in a few words what happened")
    with db.conn() as c:
        n = c.execute("SELECT COUNT(*) AS n FROM integrity_appeals WHERE sess_id=?", (s["id"],)).fetchone()
        if (n["n"] if db.is_pg() else n[0]) >= 3:
            raise ValueError("You already asked for a review of this session")
        c.execute("INSERT INTO integrity_appeals(sess_id,learner_id,note,status,at) VALUES(?,?,?,?,?)", (s["id"], lid, note[:1000], "open", db.now()))
    return {"ok": True}


# ---------------------------------------------------------------- routes
def _err(fn, *a, **kw):
    from fastapi import HTTPException
    try:
        return fn(*a, **kw)
    except TooFast as e:
        raise HTTPException(429, str(e), headers={"Retry-After": str(e.wait)})
    except KeyError as e:
        raise HTTPException(404, str(e).strip("'\""))
    except PermissionError as e:
        raise HTTPException(403, str(e))
    except ValueError as e:
        raise HTTPException(400, str(e))


@router.post("/events")
def post_events(b: BatchIn, request: Request, u=Depends(auth.current_user)):
    def go():
        _learner_of(u)
        _limit(u)
        fwd = request.headers.get("x-forwarded-for", "")
        ip = fwd.split(",")[0].strip() if fwd else (request.client.host if request.client else "")
        return ingest(u, b, ip=ip, ua=request.headers.get("user-agent", ""))
    return _err(go)


@router.get("/sessions/{kind}/{sid}")
def get_session(kind: str, sid: str, u=Depends(auth.current_user)):
    def go():
        lid = _learner_of(u)
        s = _session(kind, sid)
        if not s:
            raise KeyError("No integrity record for this session")
        if s["learner_id"] != lid:
            raise PermissionError("not your session")
        return timeline(s, viewer="learner")
    return _err(go)


@router.get("/mine")
def mine(u=Depends(auth.current_user)):
    def go():
        lid = _learner_of(u)
        with db.conn() as c:
            rows = [dict(r) for r in c.execute("SELECT * FROM integrity_sessions WHERE learner_id=? ORDER BY started_at DESC LIMIT 30", (lid,))]
        out = []
        for s in rows:
            g = timeline(s, viewer="learner")
            out.append({"kind": s["kind"], "session_id": s["session_id"], "mode": s["mode"], "started_at": s["started_at"],
                        "risk": g["grade"]["risk"], "flagged": g["grade"]["flagged"]})
        return {"sessions": out}
    return _err(go)


class AppealIn(BaseModel):
    note: str = Field(max_length=1000)


@router.post("/sessions/{kind}/{sid}/appeal")
def post_appeal(kind: str, sid: str, b: AppealIn, u=Depends(auth.current_user)):
    return _err(appeal, u, kind, sid, b.note)


def _member(authorization: str = Header(default="")):
    from .hire import core
    return core.member(authorization)


@router.get("/app/{aid}")
def get_app(aid: str, cx=Depends(_member)):
    return _err(for_app, cx, aid)


class ReviewIn(BaseModel):
    kind: str
    session_id: str = Field(max_length=80)
    event: str = Field(max_length=80)
    status: str
    note: str = Field(default="", max_length=500)


@router.post("/app/{aid}/review")
def post_review(aid: str, b: ReviewIn, cx=Depends(_member)):
    return _err(review, cx, aid, b.kind, b.session_id, b.event, b.status, b.note)


def new_canvas_id():
    return "cv_" + uuid.uuid4().hex[:16]


__all__ = ["router", "ingest", "timeline", "grade", "severity", "similarity", "llm_likeness", "for_app", "review", "appeal"]
