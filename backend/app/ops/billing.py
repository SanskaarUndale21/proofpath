"""Billing for recruiter orgs: plans, a one-off job post, Razorpay Checkout, webhook, invoices and plan limits.

Rules
  - Learners and placement cells never pay. Only employer orgs have plans.
  - Nothing charges by itself. A paid plan runs 30 days from the day it was paid; to continue, an org admin clicks
    to pay again. There is no stored card and no auto-renewal.
  - Razorpay keys (RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET) switch on real Checkout (test keys = Razorpay test mode).
    Without keys the flow runs in a clearly labelled "test mode, no real payment" simulation so it can be demoed.
  - Every paid order makes one invoice with GST shown on its own line. Amounts are stored in paise.
  - Plan limits are checked when a job is published (create with publish, publish a draft, reopen). Drafts are free.
"""
import hashlib
import hmac
import json
import os
import uuid
from datetime import datetime, timedelta, timezone

import httpx
from fastapi import APIRouter, Depends, Header, HTTPException, Request
from pydantic import BaseModel, Field

from .. import db
from ..hire import core
from . import schema

router = APIRouter(prefix="/api/billing")

GST_RATE = 18
PERIOD_DAYS = 30
PLANS = {
    "free": {"id": "free", "name": "Free", "price": 0, "jobs": 1, "ranked": 25, "ats_webhooks": False},
    "growth": {"id": "growth", "name": "Growth", "price": 2999, "jobs": 10, "ranked": None, "ats_webhooks": False},
    "scale": {"id": "scale", "name": "Scale", "price": 9999, "jobs": None, "ranked": None, "ats_webhooks": True},
}
JOB_PACK = {"id": "job", "name": "One job post", "price": 1499, "jobs": 1, "days": 30}
DEMO_SUBS = {"org_rao": "scale"}   # seeded demo org keeps working in tests and demos (marked demo, test mode)
SELLER = {"name": "ProofPath (demo seller)", "gstin": "29AAAAA0000A1Z5 (sample)", "state": "Karnataka"}


class PaymentRequired(core.HireError):
    status = 402


def keys():
    return os.getenv("RAZORPAY_KEY_ID", ""), os.getenv("RAZORPAY_KEY_SECRET", "")


def mode():
    k, s = keys()
    return "razorpay" if k and s else "test"


def webhook_secret():
    return os.getenv("RAZORPAY_WEBHOOK_SECRET", "") or keys()[1]


def _now():
    return datetime.now(timezone.utc)


def _iso(d):
    return d.strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"


def _parse(s):
    try:
        return datetime.fromisoformat((s or "").replace("Z", "+00:00"))
    except ValueError:
        return None


def paise(rupees):
    return int(round(rupees * 100))


def split_gst(base_paise):
    gst = int(round(base_paise * GST_RATE / 100))
    return base_paise, gst, base_paise + gst


def sign(secret, msg):
    """HMAC SHA256 hex, as Razorpay signs both Checkout results (order_id|payment_id) and webhooks (raw body)."""
    if isinstance(msg, str):
        msg = msg.encode()
    return hmac.new(secret.encode(), msg, hashlib.sha256).hexdigest()


def verify(secret, msg, signature):
    if not secret or not signature:
        return False
    return hmac.compare_digest(sign(secret, msg), str(signature).strip())


# ---------------------------------------------------------------- state
def _seed_demo():
    with db.conn() as c:
        for oid, plan in DEMO_SUBS.items():
            if not c.execute("SELECT 1 FROM bill_subs WHERE org_id=?", (oid,)).fetchone():
                c.execute("INSERT INTO bill_subs(org_id,plan,status,period_start,period_end,mode,demo,updated_at) VALUES(?,?,?,?,?,?,?,?)",
                          (oid, plan, "active", db.now(), "2099-12-31T00:00:00.000Z", "test", 1, db.now()))


_seeded = set()


def ensure():
    schema.ensure()
    k = schema._key()
    if k not in _seeded:
        _seed_demo()
        _seeded.add(k)


def _org_kind(org_id):
    with db.conn() as c:
        r = c.execute("SELECT kind FROM orgs WHERE id=?", (org_id,)).fetchone()
    return r["kind"] if r else "employer"


def sub(org_id):
    ensure()
    with db.conn() as c:
        r = c.execute("SELECT * FROM bill_subs WHERE org_id=?", (org_id,)).fetchone()
    if not r:
        return None
    r = dict(r)
    end = _parse(r["period_end"])
    r["active"] = r["status"] == "active" and bool(end) and end > _now()
    return r


def plan_of(org_id):
    s = sub(org_id)
    return PLANS[s["plan"]] if s and s["active"] and s["plan"] in PLANS else PLANS["free"]


def credits(org_id):
    ensure()
    with db.conn() as c:
        n = schema.scalar(c, "SELECT COALESCE(SUM(jobs),0) FROM bill_credits WHERE org_id=? AND expires_at>?", (org_id, db.now()))
    return int(n or 0)


def open_jobs(org_id, exclude=None):
    with db.conn() as c:
        n = schema.scalar(c, "SELECT COUNT(*) FROM job_specs WHERE org_id=? AND status='open' AND job_id<>?", (org_id, exclude or ""))
    return int(n or 0)


def limits(org_id):
    p = plan_of(org_id)
    extra = credits(org_id)
    return {"plan": p["id"], "jobs": None if p["jobs"] is None else p["jobs"] + extra, "ranked": p["ranked"],
            "ats_webhooks": p["ats_webhooks"], "job_credits": extra}


def has_feature(org_id, feature):
    """For other modules: has_feature(org_id, 'ats_webhooks')."""
    return bool(limits(org_id).get(feature))


def gate(cx, job_id=None):
    """Called by the job builder before a job goes live. Raises 402 with an upgrade hint when the plan is full."""
    if not cx or cx.get("org_kind") == "institution" or _org_kind(cx["org_id"]) == "institution":
        return
    lim = limits(cx["org_id"])
    if lim["jobs"] is None:
        return
    n = open_jobs(cx["org_id"], exclude=job_id)
    if n >= lim["jobs"]:
        p = PLANS[lim["plan"]]
        raise PaymentRequired(
            f"Your {p['name']} plan allows {lim['jobs']} open job{'s' if lim['jobs'] != 1 else ''} at a time. "
            "Upgrade your plan or buy one job post to publish this one. Your draft is saved.",
            code="plan_limit", plan=lim["plan"], limit=lim["jobs"], open=n, upgrade="/r/me/billing")


def cap_ranked(cx, items):
    """Free plan: the first 25 proof-ranked applicants of a job. Returns (items, cap info or None)."""
    if not cx or cx.get("org_kind") == "institution":
        return items, None
    lim = limits(cx["org_id"])["ranked"]
    if lim is None or len(items) <= lim:
        return items, None
    return items[:lim], {"limit": lim, "hidden": len(items) - lim, "plan": "free", "upgrade": "/r/me/billing"}


# ---------------------------------------------------------------- orders
def _price(kind, plan):
    if kind == "job":
        return JOB_PACK["price"], f"{JOB_PACK['name']} ({JOB_PACK['days']} days)"
    p = PLANS.get(plan or "")
    if not p or not p["price"]:
        raise core.Bad("Pick a paid plan")
    return p["price"], f"{p['name']} plan ({PERIOD_DAYS} days)"


def create_order(cx, kind, plan=None):
    ensure()
    if cx.get("org_kind") == "institution":
        raise core.Bad("Placement cells use ProofPath free. Nothing to pay.")
    if not core.is_admin(cx):
        raise core.Forbidden("Ask your org admin to change the plan")
    if kind not in ("plan", "job"):
        raise core.Bad("Unknown purchase")
    price, label = _price(kind, plan)
    base, gst, total = split_gst(paise(price))
    oid = "ord_" + uuid.uuid4().hex[:12]
    m = mode()
    rzp = None
    if m == "razorpay":
        k, s = keys()
        try:
            r = httpx.post("https://api.razorpay.com/v1/orders", auth=(k, s), timeout=15,
                           json={"amount": total, "currency": "INR", "receipt": oid,
                                 "notes": {"org_id": cx["org_id"], "kind": kind, "plan": plan or ""}})
            r.raise_for_status()
            rzp = r.json()["id"]
        except Exception:
            raise core.HireError("Could not reach Razorpay. Nothing was charged. Please try again in a minute.", code="gateway")
    with db.conn() as c:
        c.execute("INSERT INTO bill_orders(id,org_id,user_id,kind,plan,amount,gst,total,currency,status,mode,rzp_order_id,created_at) "
                  "VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)",
                  (oid, cx["org_id"], cx["user_id"], kind, plan if kind == "plan" else None, base, gst, total, "INR", "created", m, rzp, db.now()))
    core.audit(cx, "billing.checkout", subject=oid, detail={"kind": kind, "plan": plan, "total": total, "mode": m})
    out = {"order_id": oid, "mode": m, "amount": total, "base": base, "gst": gst, "currency": "INR", "label": label,
           "org_name": cx.get("org_name")}
    if m == "razorpay":
        out.update({"key_id": keys()[0], "rzp_order_id": rzp, "name": "ProofPath", "description": label})
    return out


def _order(oid):
    with db.conn() as c:
        r = c.execute("SELECT * FROM bill_orders WHERE id=?", (oid,)).fetchone()
    if not r:
        raise core.NotFound("order not found")
    return dict(r)


def _next_number(c):
    year = _now().year
    n = schema.scalar(c, "SELECT COUNT(*) FROM bill_invoices WHERE number LIKE ?", (f"PP-{year}-%",)) or 0
    return f"PP-{year}-{int(n) + 1:04d}"


def fulfil(oid, payment_id):
    """Mark the order paid and give what was bought. Idempotent: Checkout confirm and the webhook may both arrive."""
    ensure()
    o = _order(oid)
    if o["status"] == "paid":
        return o, False
    now = _now()
    with db.conn() as c:
        c.execute("UPDATE bill_orders SET status='paid', rzp_payment_id=?, paid_at=? WHERE id=? AND status<>'paid'",
                  (payment_id, _iso(now), oid))
        if o["kind"] == "plan":
            cur = c.execute("SELECT * FROM bill_subs WHERE org_id=?", (o["org_id"],)).fetchone()
            start = now
            if cur and cur["plan"] == o["plan"] and cur["status"] == "active":
                end = _parse(cur["period_end"])
                if end and end > now:
                    start = end                     # paying early extends, never overlaps
            c.execute("DELETE FROM bill_subs WHERE org_id=?", (o["org_id"],))
            c.execute("INSERT INTO bill_subs(org_id,plan,status,period_start,period_end,mode,demo,updated_at) VALUES(?,?,?,?,?,?,?,?)",
                      (o["org_id"], o["plan"], "active", _iso(now), _iso(start + timedelta(days=PERIOD_DAYS)), o["mode"], 0, _iso(now)))
            label = f"{PLANS[o['plan']]['name']} plan, {PERIOD_DAYS} days"
        else:
            c.execute("INSERT INTO bill_credits(org_id,order_id,jobs,expires_at,created_at) VALUES(?,?,?,?,?)",
                      (o["org_id"], oid, JOB_PACK["jobs"], _iso(now + timedelta(days=JOB_PACK["days"])), _iso(now)))
            label = f"{JOB_PACK['name']}, {JOB_PACK['days']} days"
        lines = [{"label": label, "amount": o["amount"]}, {"label": f"GST {GST_RATE}%", "amount": o["gst"]}]
        c.execute("INSERT INTO bill_invoices(id,org_id,order_id,number,lines_json,amount,gst,total,currency,mode,created_at) "
                  "VALUES(?,?,?,?,?,?,?,?,?,?,?)",
                  ("inv_" + uuid.uuid4().hex[:12], o["org_id"], oid, _next_number(c), db.dumps(lines), o["amount"], o["gst"], o["total"],
                   o["currency"], o["mode"], _iso(now)))
    core.audit(None, "billing.paid", org_id=o["org_id"], subject=oid, detail={"kind": o["kind"], "plan": o["plan"], "total": o["total"],
                                                                                "mode": o["mode"]})
    return _order(oid), True


# ---------------------------------------------------------------- routes
class CheckoutIn(BaseModel):
    kind: str = Field(pattern="^(plan|job)$")
    plan: str | None = None


class ConfirmIn(BaseModel):
    order_id: str
    razorpay_order_id: str | None = None
    razorpay_payment_id: str | None = None
    razorpay_signature: str | None = None
    simulate: bool = False


def _plans_out():
    return [{**p, "price_paise": paise(p["price"])} for p in PLANS.values()]


@router.get("/plans")
def plans():
    """Public price list (INR per month, GST extra). Learners are always free."""
    return {"plans": _plans_out(), "job_pack": {**JOB_PACK, "price_paise": paise(JOB_PACK["price"])}, "gst_rate": GST_RATE,
            "period_days": PERIOD_DAYS, "mode": mode(), "currency": "INR"}


@router.get("")
def summary(cx=Depends(core.member)):
    ensure()
    s = sub(cx["org_id"])
    lim = limits(cx["org_id"])
    with db.conn() as c:
        orders = [dict(r) for r in c.execute("SELECT id,kind,plan,total,status,mode,created_at,paid_at FROM bill_orders WHERE org_id=? "
                                               "ORDER BY created_at DESC LIMIT 10", (cx["org_id"],))]
    return {"org": {"id": cx["org_id"], "name": cx.get("org_name"), "kind": cx.get("org_kind")},
            "free_org": cx.get("org_kind") == "institution",
            "plan": PLANS[lim["plan"]], "sub": ({k: s[k] for k in ("plan", "status", "period_start", "period_end", "mode", "demo", "active")}
                                               if s else None),
            "limits": lim, "usage": {"open_jobs": open_jobs(cx["org_id"])}, "can_pay": core.is_admin(cx), "orders": orders,
            **plans()}


@router.post("/checkout")
def checkout(b: CheckoutIn, cx=Depends(core.member)):
    return core.guard(create_order, cx, b.kind, b.plan)


@router.post("/confirm")
def confirm(b: ConfirmIn, cx=Depends(core.member)):
    o = core.guard(_order, b.order_id)
    if o["org_id"] != cx["org_id"]:
        raise core.NotFound("order not found")
    if o["mode"] == "razorpay":
        secret = keys()[1]
        if not (b.razorpay_payment_id and b.razorpay_signature):
            raise core.Bad("Payment was not completed. Nothing was charged.")
        if not verify(secret, f"{o['rzp_order_id']}|{b.razorpay_payment_id}", b.razorpay_signature):
            raise core.Bad("We could not confirm this payment. If money left your account, it will show here once Razorpay tells us.",
                           code="bad_signature")
        pay_id = b.razorpay_payment_id
    else:
        if mode() != "test" or not b.simulate:
            raise core.Bad("Test mode payments can only be simulated while no Razorpay keys are set")
        pay_id = "pay_test_" + uuid.uuid4().hex[:10]
    o, _ = fulfil(o["id"], pay_id)
    return {"ok": True, "order": o, "billing": summary(cx)}


@router.post("/webhook")
async def webhook(request: Request, x_razorpay_signature: str = Header(default="")):
    """Razorpay webhook: order.paid / payment.captured. Signature = HMAC SHA256 of the raw body with the webhook secret."""
    ensure()
    raw = await request.body()
    secret = webhook_secret()
    if not secret:
        raise HTTPException(503, "Webhooks are off: no Razorpay secret is set")
    ok = verify(secret, raw, x_razorpay_signature)
    try:
        body = json.loads(raw or b"{}")
    except ValueError:
        body = {}
    event = str(body.get("event", ""))[:60]
    pay = ((body.get("payload") or {}).get("payment") or {}).get("entity") or {}
    order_ent = ((body.get("payload") or {}).get("order") or {}).get("entity") or {}
    rzp_order = pay.get("order_id") or order_ent.get("id") or ""
    handled, note = 0, ""
    if ok and event in ("order.paid", "payment.captured") and rzp_order:
        with db.conn() as c:
            r = c.execute("SELECT id FROM bill_orders WHERE rzp_order_id=?", (rzp_order,)).fetchone()
        if r:
            _, fresh = fulfil(r["id"], pay.get("id") or "")
            handled, note = 1, "paid" if fresh else "already paid"
        else:
            note = "unknown order"
    with db.conn() as c:
        c.execute("INSERT INTO bill_webhooks(event,ref,sig_ok,handled,note,at) VALUES(?,?,?,?,?,?)",
                  (event, rzp_order[:60], 1 if ok else 0, handled, note or ("bad signature" if not ok else "ignored"), db.now()))
    if not ok:
        raise HTTPException(400, "bad signature")
    return {"ok": True, "handled": bool(handled)}


def _inv_out(r, org_name=None):
    return {"id": r["id"], "number": r["number"], "order_id": r["order_id"], "lines": db.loads(r["lines_json"]) or [],
            "amount": r["amount"], "gst": r["gst"], "total": r["total"], "currency": r["currency"], "mode": r["mode"],
            "created_at": r["created_at"], "org_name": org_name, "seller": SELLER, "gst_rate": GST_RATE}


@router.get("/invoices")
def invoices(cx=Depends(core.member)):
    ensure()
    with db.conn() as c:
        rows = c.execute("SELECT * FROM bill_invoices WHERE org_id=? ORDER BY created_at DESC", (cx["org_id"],)).fetchall()
    return {"items": [_inv_out(r, cx.get("org_name")) for r in rows]}


@router.get("/invoices/{iid}")
def invoice(iid: str, cx=Depends(core.member)):
    ensure()
    with db.conn() as c:
        r = c.execute("SELECT * FROM bill_invoices WHERE id=? AND org_id=?", (iid, cx["org_id"])).fetchone()
    if not r:
        raise core.NotFound("invoice not found")
    return _inv_out(r, cx.get("org_name"))
