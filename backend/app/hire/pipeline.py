"""Package A: the pipeline. Job board (kanban columns), applicant list with filters, the cross-job board, bulk moves
with per-item results, and a blind CSV export.

Rules
  - lists read stored reports only (5.22): no re-screen here
  - every applicant goes through core.recruiter_list, the one blind serializer (5.12)
  - bulk actions re-check access and the state machine guard per item and report each result (5.15)
  - a closed job's board is read only; only close-out to not_now is possible (core.moves)
  - CSV export carries blind columns for unrevealed rows (5.20) and is logged as app.export
  - interviewers see only the applications they are assigned to"""
import csv
import io

from fastapi import APIRouter, Depends, Query
from fastapi.responses import Response
from pydantic import BaseModel, Field

from .. import db
from . import core

router = APIRouter(prefix="/api/hire")

BOARD = ["applied", "review", "interview", "shortlisted", "panel", "offer", "hired"]
RAIL = ["not_now", "withdrawn"]
SORTS = ["proof", "keyword", "newest", "waiting", "trust"]


def _rows_for(cx, job_ids):
    if not job_ids:
        return []
    rows = core.app_rows("WHERE job_id IN (" + ",".join("?" * len(job_ids)) + ")", tuple(job_ids))
    if cx.get("team_role") == "interviewer":
        rows = [r for r in rows if core._assigned(cx, r["id"])]
    return rows


def _sort(items, sort):
    if sort == "keyword":
        key = lambda a: (-(a.get("keyword") or 0), a.get("keyword_rank") or 0, a["id"])
    elif sort == "newest":
        key = lambda a: (a.get("applied_at") or "", a["id"])
        return sorted(items, key=key, reverse=True)
    elif sort == "waiting":
        key = lambda a: (-(a.get("days_in_stage") or 0), a["id"])
    elif sort == "trust":
        key = lambda a: (-((a.get("trust") or {}).get("score") or 0), a["id"])
    else:
        key = lambda a: (-(a.get("proof") or 0), a["id"])
    return sorted(items, key=key)


def _job_brief(cx, jid):
    job = core.can_job(cx, jid)
    spec = core.job_spec(jid)
    return job, {"id": job["id"], "title": job["title"], "status": job["status"], "kind": spec["kind"], "location": job["location"],
                 "skills": [{"skill_id": s["skill_id"], "name": s["name"], "min_level": s["min_level"], "must": s["must"]} for s in job["skills"]],
                 "ai_interview": bool(spec["proof"].get("ai_interview", True)), "close_reason": spec["close_reason"], "closed_at": spec["closed_at"]}


def _columns(items, sort):
    by = {s: [] for s in core.STAGES}
    for a in items:
        by.setdefault(a["stage"], []).append(a)
    return [{"stage": s, "label": core.LABELS[s]["recruiter"], "count": len(by[s]), "rail": s in RAIL, "items": _sort(by[s], sort)}
            for s in BOARD + RAIL]


@router.get("/jobs/{jid}/board")
def board(jid: str, sort: str = "proof", cx=Depends(core.member)):
    job, brief = _job_brief(cx, jid)
    items = core.recruiter_list(_rows_for(cx, [jid]), cx)
    flips = sum(1 for a in items if a.get("proof_rank") and a.get("keyword_rank") and abs(a["proof_rank"] - a["keyword_rank"]) >= 5)   # moved 5 or more places
    return {"job": brief, "columns": _columns(items, sort if sort in SORTS else "proof"), "flips": flips, "total": len(items),
            "read_only": job["status"] != "open", "sort": sort}


@router.get("/board")
def cross_board(job_id: str = "", sort: str = "proof", cx=Depends(core.member)):
    """Every open job of the org on one board (or one job with job_id). Items carry job_title."""
    with db.conn() as c:
        jobs_ = [dict(r) for r in c.execute("SELECT j.id, j.title FROM jobs j JOIN job_specs s ON s.job_id=j.id "
                                            "WHERE s.org_id=? AND j.status='open' ORDER BY j.created_at DESC", (cx["org_id"],))]
    ids = [j["id"] for j in jobs_]
    if job_id:
        if job_id not in ids:
            core.can_job(cx, job_id)   # 403 / 404 for other orgs, else it is a closed or draft job
            ids = [job_id]
        else:
            ids = [job_id]
    items = core.recruiter_list(_rows_for(cx, ids), cx, job_title=True)
    return {"jobs": jobs_, "columns": _columns(items, sort if sort in SORTS else "proof"), "total": len(items), "job_id": job_id or None}


def _skill_ok(row, cond):
    try:
        sid, lvl = cond.split(":")
        lvl = int(lvl)
    except ValueError:
        raise core.Bad("skill filter looks like S01:2")
    for x in ((row.get("report") or {}).get("skills") or {}).get("rows") or []:
        if x.get("skill_id") == sid:
            return (x.get("proven_level") or 0) >= lvl
    return False


def filtered(cx, jid, stage="", rec="", skill="", trust_min=None, iv="", flags="", source="", q="", sort="proof", ids=None):
    rows = _rows_for(cx, [jid])
    if ids:
        want = set(ids)
        rows = [r for r in rows if r["id"] in want]
    if skill:
        rows = [r for r in rows if all(_skill_ok(r, c) for c in skill.split(",") if c)]
    items = core.recruiter_list(rows, cx)
    st = [s for s in stage.split(",") if s]
    if st:
        items = [a for a in items if a["stage"] in st]
    if rec:
        items = [a for a in items if a.get("recommendation") in rec.split(",")]
    if trust_min is not None:
        items = [a for a in items if ((a.get("trust") or {}).get("score") or 0) >= trust_min]
    if iv == "done":
        items = [a for a in items if (a.get("interview") or {}).get("done")]
    elif iv == "not_done":
        items = [a for a in items if not (a.get("interview") or {}).get("done")]
    if flags == "open":
        items = [a for a in items if a.get("flags_open")]
    elif flags == "none":
        items = [a for a in items if not a.get("flags_open")]
    if source:
        items = [a for a in items if (a.get("source") or "feed").split(":")[0] in source.split(",")]
    qq = (q or "").strip().lower()
    if qq:
        items = [a for a in items if qq in (a.get("alias") or "").lower() or (a.get("name") and qq in a["name"].lower())]
    return _sort(items, sort if sort in SORTS else "proof")


@router.get("/jobs/{jid}/apps")
def apps(jid: str, stage: str = "", rec: str = "", skill: str = "", trust_min: int | None = None, iv: str = "", flags: str = "",
         source: str = "", q: str = "", sort: str = "proof", page: int = 1, size: int = Query(default=200, le=500), cx=Depends(core.member)):
    job, brief = _job_brief(cx, jid)
    items = filtered(cx, jid, stage, rec, skill, trust_min, iv, flags, source, q, sort)
    from ..ops import billing
    items, cap = billing.cap_ranked(cx, items)   # Free plan: first 25 proof-ranked applicants
    page = max(1, page)
    return {"job": brief, "items": items[(page - 1) * size: page * size], "total": len(items), "page": page, "size": size,
            "read_only": job["status"] != "open", "plan_cap": cap}


class BulkIn(BaseModel):
    ids: list[str] = Field(default_factory=list, max_length=200)
    action: str
    to: str | None = None
    reason_code: str | None = None
    note: str = Field(default="", max_length=500)
    override: bool = False


@router.post("/apps/bulk")
def bulk(b: BulkIn, cx=Depends(core.member)):
    """Per-item results: one illegal move never stops the others. Actions: stage (to, reason), invite_interview."""
    if b.action not in ("stage", "invite_interview"):
        raise core.Bad("Bulk actions here: stage, invite_interview. Messages, pools and rejections with feedback have their own sheets.")
    to = "interview" if b.action == "invite_interview" else b.to
    if not to or to not in core.STAGES:
        raise core.Bad("Pick the stage to move to")
    if not b.ids:
        raise core.Bad("Select at least one applicant")
    out = []
    for aid in dict.fromkeys(b.ids):
        try:
            row = core.transition(cx, aid, to, b.reason_code, b.note, b.override)
            out.append({"id": aid, "ok": True, "stage": row["stage"]})
        except core.HireError as e:
            out.append({"id": aid, "ok": False, "status": e.status, "detail": e.detail, "allowed": e.extra.get("allowed")})
        except (KeyError, PermissionError, ValueError) as e:
            err = {KeyError: 404, PermissionError: 403}.get(type(e), 400)
            out.append({"id": aid, "ok": False, "status": err, "detail": str(e).strip("'\"")})
    return {"results": out, "ok": sum(1 for r in out if r["ok"]), "failed": sum(1 for r in out if not r["ok"])}


CSV_COLS = ["candidate", "name", "stage", "proof", "trust", "keyword_not_used", "skills_met", "skills_total", "must_met", "must_total",
            "interview_score", "interview_integrity", "best_project", "certificates_confirmed", "recommendation", "applied_on", "days_in_stage",
            "source", "cycle"]


@router.get("/jobs/{jid}/export.csv")
def export(jid: str, ids: str = "", stage: str = "", cx=Depends(core.member)):
    job, _ = _job_brief(cx, jid)
    items = filtered(cx, jid, stage=stage, ids=[x for x in ids.split(",") if x] or None)
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(CSV_COLS)
    for a in items:
        iv = a.get("interview") or {}
        w.writerow([a.get("alias"), a.get("name") if a.get("revealed") else "", core.LABELS[a["stage"]]["recruiter"], a.get("proof"),
                    (a.get("trust") or {}).get("score"), a.get("keyword"), a.get("skills_met"), a.get("skills_total"), a.get("must_met"),
                    a.get("must_total"), iv.get("score") if iv.get("done") else "", iv.get("risk") or "", a.get("project_band") or "",
                    f"{a.get('certs_ok')}/{a.get('certs')}", a.get("recommendation") or "", (a.get("applied_at") or "")[:10], a.get("days_in_stage"),
                    a.get("source"), a.get("cycle")])
    core.audit(cx, "app.export", job_id=jid, subject=jid, detail={"rows": len(items), "revealed_rows": sum(1 for a in items if a.get("revealed"))})
    name = "".join(ch if ch.isalnum() else "-" for ch in job["title"].lower())[:40].strip("-") or "applicants"
    return Response(buf.getvalue(), media_type="text/csv; charset=utf-8",
                    headers={"Content-Disposition": f'attachment; filename="{name}-applicants.csv"'})
