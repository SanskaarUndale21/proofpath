"""Admin console API (/api/admin, role 'admin' only): content management, the review queue for questions learners
flagged, the org verification queue, user lookup and the admin audit log. Every admin write, and every look at a
single user, is written to admin_audit.

Public or recruiter side routes that feed the queues live here too:
  POST /api/content/report          any logged in user flags a bad question (no answer key ever leaves the server)
  POST /api/orgs/verification       a recruiter org admin asks for the verified badge (GST number or company email)
  GET  /api/orgs/verification       that org's latest request
  GET  /api/orgs/verified           public list of verified org names (learners see the badge on job posts)
"""
import re
import uuid

from fastapi import APIRouter, Depends, Header, HTTPException, Query
from pydantic import BaseModel, Field

from .. import auth, db
from ..hire import core
from . import common, content, schema

router = APIRouter()

REPORT_REASONS = ["wrong_answer", "unclear", "translation", "offensive", "other"]
FREEMAIL = {"gmail.com", "yahoo.com", "yahoo.co.in", "outlook.com", "hotmail.com", "live.com", "rediffmail.com", "ymail.com",
            "icloud.com", "proton.me", "protonmail.com", "aol.com", "zoho.com", "gmx.com", "mail.com", "yandex.com"}
GST_CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ"
GST_RX = re.compile(r"^(0[1-9]|[1-3][0-9])[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$")


def _404(fn, *a, **kw):
    try:
        return fn(*a, **kw)
    except KeyError as e:
        raise HTTPException(404, str(e).strip("'\""))
    except PermissionError as e:
        raise HTTPException(403, str(e))
    except ValueError as e:
        raise HTTPException(400, str(e))


# ---------------------------------------------------------------- org verification checks (pure)
def gst_checksum(first14):
    total = 0
    for i, ch in enumerate(first14):
        p = GST_CHARS.index(ch) * (1 if i % 2 == 0 else 2)
        total += p // 36 + p % 36
    return GST_CHARS[(36 - total % 36) % 36]


def gst_ok(g):
    g = (g or "").strip().upper()
    return bool(GST_RX.match(g)) and gst_checksum(g[:14]) == g[14]


def _domain(s):
    s = (s or "").strip().lower()
    s = re.sub(r"^https?://", "", s).split("/")[0].split("@")[-1]
    return s.removeprefix("www.")


def checks(gst="", email="", website=""):
    """Signals for the admin, never an automatic approval."""
    out = []
    if gst:
        out.append({"key": "gst_format", "ok": gst_ok(gst), "detail": "GSTIN format and check digit"})
    if email:
        d = _domain(email)
        valid = bool(re.match(r"^[^@\s]+@[a-z0-9-]+(\.[a-z0-9-]+)+$", (email or "").strip().lower()))
        out.append({"key": "email_format", "ok": valid, "detail": "Email looks valid"})
        out.append({"key": "company_domain", "ok": valid and d not in FREEMAIL, "detail": f"{d} is not a free mail service"})
        if website:
            w = _domain(website)
            out.append({"key": "domain_match", "ok": bool(w) and (d == w or d.endswith("." + w)), "detail": f"Email domain matches {w}"})
    return out


def verified_orgs():
    schema.ensure()
    with db.conn() as c:
        rows = c.execute("SELECT org_id, org_name, status, decided_at, at FROM org_verifications ORDER BY at").fetchall()
    last = {}
    for r in rows:
        if r["status"] in ("approved", "rejected", "revoked"):
            last[r["org_id"]] = dict(r)
    return {k: v for k, v in last.items() if v["status"] == "approved"}


def seed_demo():
    """Demo rows for the queues (marked demo): Rao Softworks verified, one pending company, one flagged question."""
    schema.ensure()
    with db.conn() as c:
        if schema.scalar(c, "SELECT COUNT(*) FROM org_verifications") == 0:
            g1 = "29AABCR1234K1Z"
            g2 = "27AAKCK5678L1Z"
            rao = {"gst": g1 + gst_checksum(g1), "email": "hiring@raosoftworks.in", "website": "raosoftworks.in"}
            kav = {"gst": g2 + gst_checksum(g2), "email": "hr.kaveri@gmail.com", "website": "kaverilogistics.in"}
            c.execute("INSERT INTO org_verifications(org_id,org_name,gst,email,website,checks_json,status,note,by_user,by_admin,at,decided_at) "
                      "VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",
                      ("org_rao", "Rao Softworks (demo)", rao["gst"], rao["email"], rao["website"], db.dumps(checks(**rao)), "approved",
                       "Demo: approved at setup", "seed", "seed", "2026-11-02T09:00:00.000Z", "2026-11-02T10:00:00.000Z"))
            c.execute("INSERT INTO org_verifications(org_id,org_name,gst,email,website,checks_json,status,note,by_user,by_admin,at) "
                      "VALUES(?,?,?,?,?,?,?,?,?,?,?)",
                      ("org_demo_kaveri", "Kaveri Logistics (demo)", kav["gst"], kav["email"], kav["website"], db.dumps(checks(**kav)),
                       "pending", "", "seed", None, db.now()))
        if schema.scalar(c, "SELECT COUNT(*) FROM question_reports") == 0:
            c.execute("INSERT INTO question_reports(item_id,user_hash,reason,note,status,at) VALUES(?,?,?,?,?,?)",
                      ("I001", "demo", "unclear", "Demo report: the code wraps on a small phone screen", "open", db.now()))


# ---------------------------------------------------------------- learner and recruiter side
class ReportIn(BaseModel):
    item_id: str = Field(min_length=1, max_length=40)
    reason: str = "other"
    note: str = Field(default="", max_length=500)


@router.post("/api/content/report")
def report_question(b: ReportIn, u=Depends(auth.current_user)):
    from .. import items
    schema.ensure()
    if b.reason not in REPORT_REASONS:
        raise HTTPException(400, "Pick what is wrong with the question")
    if items.all_items().get(b.item_id) is None:
        raise HTTPException(404, "question not found")
    who = common.subject(u["id"])
    with db.conn() as c:
        dup = c.execute("SELECT id FROM question_reports WHERE item_id=? AND user_hash=? AND status='open'", (b.item_id, who)).fetchone()
        if dup:
            return {"ok": True, "id": dup["id"], "duplicate": True}
        c.execute("INSERT INTO question_reports(item_id,user_hash,reason,note,status,at) VALUES(?,?,?,?,?,?)",
                  (b.item_id, who, b.reason, b.note.strip(), "open", db.now()))
        rid = schema.scalar(c, "SELECT MAX(id) FROM question_reports WHERE item_id=? AND user_hash=?", (b.item_id, who))
    return {"ok": True, "id": rid, "duplicate": False}


class VerifyIn(BaseModel):
    gst: str = Field(default="", max_length=20)
    email: str = Field(default="", max_length=120)
    website: str = Field(default="", max_length=120)


def _org_latest(org_id):
    with db.conn() as c:
        r = c.execute("SELECT * FROM org_verifications WHERE org_id=? ORDER BY at DESC, id DESC", (org_id,)).fetchone()
    return _ver_out(r) if r else None


def _ver_out(r):
    return {"id": r["id"], "org_id": r["org_id"], "org_name": r["org_name"], "gst": r["gst"], "email": r["email"], "website": r["website"],
            "checks": db.loads(r["checks_json"]) or [], "status": r["status"], "note": r["note"], "at": r["at"],
            "decided_at": r["decided_at"]}


@router.get("/api/orgs/verification")
def my_verification(cx=Depends(core.member)):
    schema.ensure()
    return {"org_id": cx["org_id"], "org_name": cx.get("org_name"), "latest": _org_latest(cx["org_id"]),
            "verified": cx["org_id"] in verified_orgs(), "can_request": core.is_admin(cx)}


@router.post("/api/orgs/verification")
def request_verification(b: VerifyIn, cx=Depends(core.member)):
    schema.ensure()
    if not core.is_admin(cx):
        raise core.Forbidden("Ask your org admin to request verification")
    gst, email, web = b.gst.strip().upper(), b.email.strip().lower(), b.website.strip().lower()
    if not gst and not email:
        raise core.Bad("Give a GST number or a company email")
    if gst and not gst_ok(gst):
        raise core.Bad("This GST number does not look right. Check the 15 characters.", field="gst")
    cur = _org_latest(cx["org_id"])
    if cur and cur["status"] == "pending":
        raise core.Conflict("A request is already waiting for review")
    with db.conn() as c:
        c.execute("INSERT INTO org_verifications(org_id,org_name,gst,email,website,checks_json,status,note,by_user,at) VALUES(?,?,?,?,?,?,?,?,?,?)",
                  (cx["org_id"], cx.get("org_name"), gst, email, web, db.dumps(checks(gst, email, web)), "pending", "", cx["user_id"], db.now()))
    core.audit(cx, "org.verify_request", subject=cx["org_id"], detail={"gst": bool(gst), "email_domain": _domain(email) if email else None})
    return my_verification(cx)


@router.get("/api/orgs/verified")
def public_verified():
    v = verified_orgs()
    return {"orgs": [{"id": k, "name": x["org_name"], "since": x["decided_at"]} for k, x in v.items()]}


# ---------------------------------------------------------------- admin: overview
@router.get("/api/admin/overview")
def overview(a=Depends(common.require_admin)):
    with db.conn() as c:
        roles = {r["role"]: (r["n"] if db.is_pg() else r[1]) for r in c.execute("SELECT role, COUNT(*) AS n FROM users GROUP BY role")}
        open_rep = schema.scalar(c, "SELECT COUNT(*) FROM question_reports WHERE status='open'")
        pend = schema.scalar(c, "SELECT COUNT(*) FROM org_verifications WHERE status='pending'")
        ovr = schema.scalar(c, "SELECT COUNT(*) FROM content_overrides")
    return {"admin": {"handle": a["handle"], "demo": a["handle"] == common.ADMIN_HANDLE}, "users": roles, "open_reports": open_rep,
            "pending_orgs": pend, "overrides": ovr}


# ---------------------------------------------------------------- admin: content
class ContentIn(BaseModel):
    data: dict = Field(default_factory=dict)
    disabled: bool | None = None
    note: str = Field(default="", max_length=300)


@router.get("/api/admin/content")
def list_content(kind: str = "question", q: str = "", status: str = "all", page: int = 1, size: int = Query(default=50, le=200),
                 a=Depends(common.require_admin)):
    if kind not in content.KINDS:
        raise HTTPException(400, "unknown content kind")
    rows = content.base_rows(kind)
    ql = q.strip().lower()
    if ql:
        rows = [r for r in rows if ql in " ".join(str(v) for k, v in r.items() if k not in ("answer",)).lower()]
    if status == "disabled":
        rows = [r for r in rows if r["disabled"]]
    elif status == "edited":
        rows = [r for r in rows if r["edited"] or r["added"]]
    page = max(1, page)
    return {"kind": kind, "total": len(rows), "page": page, "size": size, "items": rows[(page - 1) * size: page * size],
            "editable": sorted(content.EDITABLE[kind])}


@router.post("/api/admin/content/{kind}")
def add_content(kind: str, b: ContentIn, a=Depends(common.require_admin)):
    if kind not in ("question", "task", "resource"):
        raise HTTPException(400, "New tracks come from the content files; you can edit or disable a track here")
    d = _404(content.clean, kind, b.data, True)
    ref = {"question": "QA", "task": "TA", "resource": "RA"}[kind] + uuid.uuid4().hex[:6].upper()
    content.write(kind, ref, d, disabled=False, added=True, by=a["id"])
    common.audit(a, "content.add", kind, ref, {"fields": sorted(d)})
    return {"ok": True, "id": ref}


@router.patch("/api/admin/content/{kind}/{ref}")
def edit_content(kind: str, ref: str, b: ContentIn, a=Depends(common.require_admin)):
    if kind not in content.KINDS:
        raise HTTPException(400, "unknown content kind")
    if not content.exists(kind, ref):
        raise HTTPException(404, "not found")
    d = _404(content.clean, kind, b.data)
    content.write(kind, ref, d or None, disabled=b.disabled, by=a["id"])
    action = "content.disable" if b.disabled else "content.enable" if b.disabled is False and not d else "content.edit"
    common.audit(a, action, kind, ref, {"fields": sorted(d), "disabled": b.disabled, "note": b.note})
    return {"ok": True}


@router.post("/api/admin/content/{kind}/{ref}/revert")
def revert_content(kind: str, ref: str, a=Depends(common.require_admin)):
    content.revert(kind, ref)
    common.audit(a, "content.revert", kind, ref)
    return {"ok": True}


# ---------------------------------------------------------------- admin: flagged questions
class ResolveIn(BaseModel):
    action: str = Field(pattern="^(dismiss|disable|fixed)$")
    note: str = Field(default="", max_length=300)


@router.get("/api/admin/reports")
def reports(status: str = "open", a=Depends(common.require_admin)):
    from .. import items
    schema.ensure()
    with db.conn() as c:
        sql = "SELECT * FROM question_reports" + ("" if status == "all" else " WHERE status=?") + " ORDER BY at DESC LIMIT 300"
        rows = c.execute(sql, () if status == "all" else (status,)).fetchall()
    bank = items.all_items()
    by_item = {}
    for r in rows:
        g = by_item.setdefault(r["item_id"], {"item_id": r["item_id"], "reports": [], "reasons": {}})
        g["reports"].append({"id": r["id"], "reason": r["reason"], "note": r["note"], "status": r["status"], "at": r["at"],
                             "resolution": r["resolution"]})
        g["reasons"][r["reason"]] = g["reasons"].get(r["reason"], 0) + 1
    out = []
    for iid, g in by_item.items():
        it = bank.get(iid) or {}
        out.append({**g, "count": len(g["reports"]), "question": {"prompt": it.get("prompt", ""), "answer": it.get("answer"),
                                                                    "options": it.get("options") or items.MCQ.get(iid, {}).get("opts"),
                                                                    "skill_id": it.get("skill_id"), "type": it.get("type"),
                                                                    "disabled": iid in dict.keys(bank) and iid not in bank}})
    out.sort(key=lambda g: (-g["count"], g["reports"][0]["at"]), reverse=False)
    return {"items": out, "reasons": REPORT_REASONS}


@router.post("/api/admin/reports/{rid}")
def resolve_report(rid: int, b: ResolveIn, a=Depends(common.require_admin)):
    with db.conn() as c:
        r = c.execute("SELECT * FROM question_reports WHERE id=?", (rid,)).fetchone()
    if not r:
        raise HTTPException(404, "report not found")
    if b.action == "disable":
        content.write("question", r["item_id"], None, disabled=True, by=a["id"])
    status = "dismissed" if b.action == "dismiss" else "resolved"
    with db.conn() as c:   # one decision closes every open report on the same question
        c.execute("UPDATE question_reports SET status=?, resolution=?, by_admin=?, resolved_at=? WHERE item_id=? AND status='open'",
                  (status, b.action + (": " + b.note.strip() if b.note.strip() else ""), a["id"], db.now(), r["item_id"]))
    common.audit(a, "report." + b.action, "question", r["item_id"], {"report": rid, "note": b.note})
    return {"ok": True}


# ---------------------------------------------------------------- admin: org verification
class DecideIn(BaseModel):
    approve: bool
    note: str = Field(default="", max_length=300)


@router.get("/api/admin/orgs")
def org_queue(status: str = "pending", a=Depends(common.require_admin)):
    schema.ensure()
    with db.conn() as c:
        sql = "SELECT * FROM org_verifications" + ("" if status == "all" else " WHERE status=?") + " ORDER BY at DESC LIMIT 200"
        rows = c.execute(sql, () if status == "all" else (status,)).fetchall()
    return {"items": [_ver_out(r) for r in rows], "verified": len(verified_orgs())}


@router.post("/api/admin/orgs/{vid}/decide")
def decide_org(vid: int, b: DecideIn, a=Depends(common.require_admin)):
    with db.conn() as c:
        r = c.execute("SELECT * FROM org_verifications WHERE id=?", (vid,)).fetchone()
        if not r:
            raise HTTPException(404, "request not found")
        if r["status"] != "pending":
            raise HTTPException(409, "This request was already decided")
        if not b.approve and not b.note.strip():
            raise HTTPException(400, "Say why, so the company can fix it")
        c.execute("UPDATE org_verifications SET status=?, note=?, by_admin=?, decided_at=? WHERE id=?",
                  ("approved" if b.approve else "rejected", b.note.strip(), a["id"], db.now(), vid))
    common.audit(a, "org.approve" if b.approve else "org.reject", "org", r["org_id"], {"request": vid, "note": b.note})
    return {"ok": True}


# ---------------------------------------------------------------- admin: users
def _user_row(r):
    return {"id": r["id"], "handle": r["handle"], "role": r["role"], "org": r["org"], "learner_id": r["learner_id"],
            "created_at": r["created_at"]}


@router.get("/api/admin/users")
def users(q: str = "", role: str = "", a=Depends(common.require_admin)):
    ql = f"%{q.strip().lower()}%"
    sql = "SELECT id, handle, role, org, learner_id, created_at FROM users WHERE (LOWER(handle) LIKE ? OR LOWER(COALESCE(org,'')) LIKE ? OR id LIKE ? OR COALESCE(learner_id,'') LIKE ?)"
    params = [ql, ql, ql, ql]
    if role:
        sql += " AND role=?"
        params.append(role)
    with db.conn() as c:
        rows = c.execute(sql + " ORDER BY handle LIMIT 50", tuple(params)).fetchall()
    return {"items": [_user_row(r) for r in rows]}


@router.get("/api/admin/users/{uid}")
def user_detail(uid: str, a=Depends(common.require_admin)):
    with db.conn() as c:
        r = c.execute("SELECT id, handle, role, org, learner_id, created_at FROM users WHERE id=?", (uid,)).fetchone()
        if not r:
            raise HTTPException(404, "user not found")
        lid = r["learner_id"]
        n = lambda sql, p: schema.scalar(c, sql, p) or 0
        stats = {"sessions": n("SELECT COUNT(*) FROM tokens WHERE user_id=?", (uid,))}
        if lid:
            stats.update({"credentials": n("SELECT COUNT(*) FROM credentials WHERE learner_id=?", (lid,)),
                          "evidence": n("SELECT COUNT(*) FROM evidence WHERE learner_id=?", (lid,)),
                          "applications": n("SELECT COUNT(*) FROM applications WHERE learner_id=?", (lid,))})
        m = c.execute("SELECT m.team_role, o.name, o.kind FROM org_members m JOIN orgs o ON o.id=m.org_id WHERE m.user_id=?", (uid,)).fetchone()
        hist = c.execute("SELECT * FROM admin_audit WHERE target_kind='user' AND target_id=? ORDER BY id DESC LIMIT 20", (uid,)).fetchall()
    common.audit(a, "user.view", "user", uid)
    return {**_user_row(r), "stats": stats, "team": {"role": m["team_role"], "org": m["name"], "kind": m["kind"]} if m else None,
            "history": [_audit_out(h) for h in hist]}


@router.post("/api/admin/users/{uid}/signout")
def user_signout(uid: str, a=Depends(common.require_admin)):
    with db.conn() as c:
        if not c.execute("SELECT 1 FROM users WHERE id=?", (uid,)).fetchone():
            raise HTTPException(404, "user not found")
        if uid == a["id"]:
            raise HTTPException(400, "You cannot sign yourself out here")
        n = schema.scalar(c, "SELECT COUNT(*) FROM tokens WHERE user_id=?", (uid,))
        c.execute("DELETE FROM tokens WHERE user_id=?", (uid,))
    common.audit(a, "user.signout_all", "user", uid, {"sessions": n})
    return {"ok": True, "ended": n}


# ---------------------------------------------------------------- admin: audit
def _audit_out(h):
    return {"id": h["id"], "admin": h["admin_handle"], "action": h["action"], "target_kind": h["target_kind"], "target_id": h["target_id"],
            "detail": db.loads(h["detail_json"]) or {}, "at": h["at"]}


@router.get("/api/admin/audit")
def audit_log(q: str = "", a=Depends(common.require_admin)):
    with db.conn() as c:
        rows = c.execute("SELECT * FROM admin_audit ORDER BY id DESC LIMIT 300").fetchall()
    out = [_audit_out(h) for h in rows]
    if q.strip():
        ql = q.strip().lower()
        out = [x for x in out if ql in f"{x['admin']} {x['action']} {x['target_kind']} {x['target_id']}".lower()]
    return {"items": out}
