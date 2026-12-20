"""Placement cell overview: batch progress, readiness distribution, campus drives at a glance, and exports.

Built on hire/campus.py (cohort, drives). Same access rule: institution orgs only, own students who agreed to share
progress with the cell. Batches smaller than campus.MIN_GROUP show counts but no averages.
"""
import csv
import io

from fastapi import APIRouter, Depends
from fastapi.responses import Response

from .hire import campus, core

router = APIRouter(prefix="/api/hire")

BUCKETS = [(0, 20), (20, 40), (40, 60), (60, 80), (80, 101)]


def _bucket(r):
    for i, (a, b) in enumerate(BUCKETS):
        if a <= r < b:
            return i
    return len(BUCKETS) - 1


def overview(cx):
    d = campus.cohort(cx)
    st = d["students"]
    batches = {}
    for s in st:
        b = batches.setdefault(s["batch"] or "Not given", {"batch": s["batch"] or "Not given", "students": 0, "ready": 0, "near": 0, "stuck": 0,
                                                            "applied": 0, "offers": 0, "signed": 0, "readiness_sum": 0, "gain_sum": 0,
                                                            "dist": [0] * len(BUCKETS)})
        b["students"] += 1
        b["ready"] += s["ready"]
        b["near"] += (not s["ready"]) and len(s["missing"]) == 1
        b["stuck"] += s["stuck"]
        b["applied"] += bool(s["applications"])
        b["offers"] += s["offers"]
        b["signed"] += s["signed"]
        b["readiness_sum"] += s["readiness"]
        b["gain_sum"] += s["growth"]
        b["dist"][_bucket(s["readiness"])] += 1
    rows = []
    for b in sorted(batches.values(), key=lambda x: x["batch"]):
        small = b["students"] < campus.MIN_GROUP
        n = b["students"]
        rows.append({**{k: v for k, v in b.items() if k not in ("readiness_sum", "gain_sum")}, "small": small,
                     "readiness": None if small else round(b["readiness_sum"] / n),
                     "avg_gain": None if small else round(b["gain_sum"] / n, 1),
                     "ready_share": None if small else round(100 * b["ready"] / n),
                     "applied_share": None if small else round(100 * b["applied"] / n)})
    dist = [0] * len(BUCKETS)
    for s in st:
        dist[_bucket(s["readiness"])] += 1
    drives = campus.drives_of(cx)
    dv = [{"id": x["id"], "title": x["title"], "org": x["org"], "status": x["status"], "total": x["total"], "funnel": x["funnel"],
           "capacity": x["capacity"], "register_by": (x.get("timeline") or {}).get("register_by"), "jobs": [j["title"] for j in x["jobs"]]}
          for x in drives]
    n = len(st)
    return {"students": n, "excluded": d["excluded"], "stats": d["stats"],
            "distribution": [{"from": a, "to": min(b, 100), "n": dist[i], "share": round(100 * dist[i] / n) if n else 0} for i, (a, b) in enumerate(BUCKETS)],
            "ready": {"ready": sum(1 for s in st if s["ready"]), "near": sum(1 for s in st if not s["ready"] and len(s["missing"]) == 1),
                      "far": sum(1 for s in st if not s["ready"] and len(s["missing"]) != 1)},
            "batches": rows, "drives": dv,
            "drive_totals": {k: sum(x["funnel"].get(k, 0) for x in drives) for k in campus.STATUSES},
            "top_missing": d["missing"][:5], "min_group": campus.MIN_GROUP}


@router.get("/campus/overview")
def campus_overview(cx=Depends(core.member)):
    return overview(cx)


def _csv(name, header, rows):
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(header)
    w.writerows(rows)
    return Response(buf.getvalue(), media_type="text/csv; charset=utf-8", headers={"Content-Disposition": f'attachment; filename="{name}"'})


@router.get("/campus/batches.csv")
def batches_csv(cx=Depends(core.member)):
    o = overview(cx)
    core.audit(cx, "app.export", subject="batch_report", detail={"rows": len(o["batches"])})
    return _csv("batch-progress.csv",
                ["Batch", "Students", "Ready for role", "One skill short", "Stuck", "Applied", "Offers", "Signed credential", "Avg readiness %",
                 "Avg gain", "Readiness 0-19", "20-39", "40-59", "60-79", "80-100"],
                [[b["batch"], b["students"], b["ready"], b["near"], b["stuck"], b["applied"], b["offers"], b["signed"],
                  "" if b["readiness"] is None else b["readiness"], "" if b["avg_gain"] is None else b["avg_gain"], *b["dist"]] for b in o["batches"]])


@router.get("/campus/drives.csv")
def drives_csv(cx=Depends(core.member)):
    o = overview(cx)
    core.audit(cx, "app.export", subject="drive_report", detail={"rows": len(o["drives"])})
    return _csv("campus-drives.csv", ["Drive", "Employer", "Status", "Jobs", "Register by", "Capacity", *[s.capitalize() for s in campus.STATUSES]],
                [[x["title"], x["org"], x["status"], "; ".join(x["jobs"]), x["register_by"] or "", x["capacity"],
                  *[x["funnel"].get(s, 0) for s in campus.STATUSES]] for x in o["drives"]])
