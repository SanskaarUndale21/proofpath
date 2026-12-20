"""Retention: delete personal data once its purpose is over (DPDP Act 2023, s. 8(7)). One table of policies, one purge.

Run it
  API   POST /api/ops/retention/run   (header X-Admin-Key: $ADMIN_KEY, or Authorization: Bearer $CRON_SECRET)
  CLI   python -m app.retention [--dry-run]      (from backend/, or with PYTHONPATH=backend)
Other modules add their own data with register(...). Missing tables are skipped, so a policy can name a table a feature
creates later. The same list is shown to people on /data (GET /api/legal/retention).
"""
import argparse
import json
from datetime import datetime, timedelta, timezone

from . import db

POLICIES = []


def register(key, table, ts_col, days, what, *, where="", action="delete", strip=None):
    """action 'delete' removes rows; 'strip' calls strip(row) -> dict of new column values (keeps the rest)."""
    POLICIES[:] = [p for p in POLICIES if p["key"] != key]
    POLICIES.append({"key": key, "table": table, "ts": ts_col, "days": days, "what": what, "where": where, "action": action, "strip": strip})


def _strip_interview(row):
    """Interview answers become scores only: the words the person said (and quotes from them) are removed."""
    st = db.loads(row["state_json"]) or {}
    changed = False
    for t in st.get("turns") or []:
        for k in ("answer", "quotes", "audio", "transcript"):
            if t.get(k):
                t[k] = [] if k == "quotes" else ""
                changed = True
    if not changed:
        return None
    st["retention_stripped_at"] = db.now()
    return {"state_json": db.dumps(st)}


# key, table, time column, days, plain description (shown on /data)
register("tech_snapshots", "tech_snaps", "at", 30, "Screen and camera snapshots from the technical round")
register("interview_media", "interview_media", "created_at", 30, "Interview audio or video clips, if any were stored")
register("identity_checks", "identity_checks", "created_at", 180, "Face match results (a similarity number per check)")
register("face_templates", "identity_templates", "updated_at", 365, "Face template numbers, when not used for 12 months")
register("interview_answers", "interviews", "created_at", 365, "Words of interview answers (scores are kept)",
         where="status <> 'active'", action="strip", strip=_strip_interview)
register("notify_outbox", "notify_outbox", "created_at", 180, "Delivery log of emails, WhatsApp and SMS messages")
register("webhook_deliveries", "webhook_deliveries", "created_at", 90, "Delivery log of employer webhooks")
register("grievances_closed", "grievances", "resolved_at", 3 * 365, "Closed grievance tickets", where="status = 'closed'")


def _exists(c, table):
    try:
        c.execute(f"SELECT 1 FROM {table} LIMIT 1")
        return True
    except Exception:
        return False


def _cut(days, now=None):
    t = (now or datetime.now(timezone.utc)) - timedelta(days=days)
    return t.strftime("%Y-%m-%dT%H:%M:%S.000Z")


def purge(dry_run=False, now=None, only=None):
    """Apply every policy. Returns [{key, table, days, cutoff, matched, changed, skipped}]."""
    out = []
    for p in POLICIES:
        if only and p["key"] not in only:
            continue
        cut = _cut(p["days"], now)
        res = {"key": p["key"], "table": p["table"], "days": p["days"], "cutoff": cut, "matched": 0, "changed": 0, "skipped": None}
        # each policy in its own transaction: a missing table must not abort the others on Postgres
        try:
            with db.conn() as c:
                if not _exists(c, p["table"]):
                    res["skipped"] = "table not present"
                    out.append(res)
                    continue
        except Exception:
            res["skipped"] = "table not present"
            out.append(res)
            continue
        cond = f"{p['ts']} IS NOT NULL AND {p['ts']} < ?" + (f" AND ({p['where']})" if p["where"] else "")
        with db.conn() as c:
            if p["action"] == "delete":
                res["matched"] = list(dict(c.execute(f"SELECT COUNT(*) AS n FROM {p['table']} WHERE {cond}", (cut,)).fetchone()).values())[0]
                if not dry_run and res["matched"]:
                    c.execute(f"DELETE FROM {p['table']} WHERE {cond}", (cut,))
                    res["changed"] = res["matched"]
            else:
                pk = "id" if p["table"] != "identity_templates" else "learner_id"
                rows = [dict(r) for r in c.execute(f"SELECT * FROM {p['table']} WHERE {cond}", (cut,))]
                for r in rows:
                    if (r.get("state_json") or "").find("retention_stripped_at") >= 0:
                        continue
                    res["matched"] += 1
                    new = p["strip"](r)
                    if new and not dry_run:
                        sets = ", ".join(f"{k}=?" for k in new)
                        c.execute(f"UPDATE {p['table']} SET {sets} WHERE {pk}=?", (*new.values(), r[pk]))
                        res["changed"] += 1
        out.append(res)
    return out


def public_policies():
    return [{"key": p["key"], "what": p["what"], "days": p["days"], "action": p["action"]} for p in POLICIES]


def main(argv=None):
    ap = argparse.ArgumentParser(description="Delete personal data past its retention period")
    ap.add_argument("--dry-run", action="store_true", help="count only, change nothing")
    a = ap.parse_args(argv)
    db.init_db()
    print(json.dumps(purge(dry_run=a.dry_run), indent=2))


if __name__ == "__main__":
    main()
