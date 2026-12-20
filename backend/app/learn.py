"""Teaching content extras: learners report a broken resource link.

A report is one row in link_reports. The same person reporting the same resource twice counts once. A resource that
3 or more different learners reported is hidden from the Read, Watch and Lesson pages and from new roadmaps until the
link is fixed (hidden() / flagged()). backend/scripts/check_links.py re-verifies every URL by hand and lists the
reported links in its output; there is no admin screen."""
import time

from fastapi import APIRouter, Header, HTTPException
from pydantic import BaseModel, Field

from . import auth, data, db

router = APIRouter()
REASONS = ("dead", "wrong_topic", "paywall", "wrong_language", "other")
FLAG_AT = 3


class ReportIn(BaseModel):
    reason: str = "dead"
    note: str = Field("", max_length=300)


def _create():
    auto = "SERIAL PRIMARY KEY" if db.is_pg() else "INTEGER PRIMARY KEY AUTOINCREMENT"
    with db.conn() as c:
        c.execute(f"CREATE TABLE IF NOT EXISTS link_reports(id {auto}, resource_id TEXT, skill_id TEXT, url TEXT, "
                  f"reason TEXT, note TEXT, reporter TEXT, created_at TEXT)")


_ready = False


def _ensure():
    global _ready
    if not _ready:
        _create()
        _ready = True


def report(rid, reason="dead", note="", reporter="anon"):
    r = next((x for x in data.resources() if x["resource_id"] == rid), None)
    if not r:
        raise KeyError("unknown resource")
    if reason not in REASONS:
        raise ValueError("bad reason")
    _ensure()
    with db.conn() as c:
        seen = c.execute("SELECT id FROM link_reports WHERE resource_id=? AND reporter=?", (rid, reporter)).fetchone()
        if not seen:
            c.execute("INSERT INTO link_reports(resource_id,skill_id,url,reason,note,reporter,created_at) VALUES(?,?,?,?,?,?,?)",
                      (rid, r["skill_id"], r["url"], reason, (note or "").strip()[:300], reporter, db.now()))
    _cache["at"] = 0.0
    return {"ok": True, "resource_id": rid, "already": bool(seen)}


def counts():
    """{resource_id: number of different people who reported it}."""
    _ensure()
    with db.conn() as c:
        rows = c.execute("SELECT resource_id, COUNT(DISTINCT reporter) AS n FROM link_reports GROUP BY resource_id").fetchall()
    return {r["resource_id"]: r["n"] for r in rows}


def flagged():
    """Resource ids reported by FLAG_AT or more different learners: hidden until the link is fixed."""
    return {k for k, n in counts().items() if n >= FLAG_AT}


_cache = {"at": 0.0, "ids": frozenset()}
TTL = 60.0


def hidden():
    """flagged(), cached for TTL seconds (roadmaps call this per step) and never failing: reports are a hint and must
    not break notes or roadmaps. A new report clears the cache."""
    now = time.monotonic()
    if now - _cache["at"] > TTL:
        try:
            _cache["ids"] = frozenset(flagged())
        except Exception:
            _cache["ids"] = frozenset()
        _cache["at"] = now
    return _cache["ids"]


def open_reports():
    _ensure()
    with db.conn() as c:
        rows = c.execute("SELECT resource_id, skill_id, url, reason, note, created_at FROM link_reports ORDER BY id DESC").fetchall()
    out = {}
    for r in rows:
        o = out.setdefault(r["resource_id"], {"resource_id": r["resource_id"], "skill_id": r["skill_id"], "url": r["url"],
                                               "reports": 0, "reasons": {}, "notes": [], "last": r["created_at"]})
        o["reports"] += 1
        o["reasons"][r["reason"]] = o["reasons"].get(r["reason"], 0) + 1
        if r["note"] and len(o["notes"]) < 5:
            o["notes"].append(r["note"])
    return sorted(out.values(), key=lambda o: -o["reports"])


@router.post("/api/resources/{rid}/report")
def report_link(rid: str, b: ReportIn, authorization: str = Header(default="")):
    u = auth.maybe_user(authorization)
    try:
        return report(rid, b.reason, b.note, u["id"] if u else "anon")
    except KeyError as e:
        raise HTTPException(404, str(e))
    except ValueError as e:
        raise HTTPException(400, str(e))
