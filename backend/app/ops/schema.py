"""Tables for billing, admin console, analytics and the org verification queue. Same style as db.TABLES and
hire/schema.py: {AUTO} placeholder, TEXT / INT / REAL only, JSON as TEXT, ISO timestamps from db.now().

Created lazily by ensure() (cached per database), so tests and old local databases get them without a migration."""
import threading

from .. import config, db

TABLES = [
    # billing (Razorpay or the labelled test mode). Money is stored in paise (INT) so nothing rounds.
    ("bill_subs", """org_id TEXT PRIMARY KEY, plan TEXT, status TEXT, period_start TEXT, period_end TEXT, mode TEXT,
      demo INT DEFAULT 0, updated_at TEXT"""),
    ("bill_orders", """id TEXT PRIMARY KEY, org_id TEXT, user_id TEXT, kind TEXT, plan TEXT, amount INT, gst INT, total INT,
      currency TEXT, status TEXT, mode TEXT, rzp_order_id TEXT, rzp_payment_id TEXT, created_at TEXT, paid_at TEXT"""),
    ("bill_credits", """id {AUTO}, org_id TEXT, order_id TEXT, jobs INT, expires_at TEXT, created_at TEXT"""),
    ("bill_invoices", """id TEXT PRIMARY KEY, org_id TEXT, order_id TEXT, number TEXT, lines_json TEXT, amount INT, gst INT, total INT,
      currency TEXT, mode TEXT, created_at TEXT"""),
    ("bill_webhooks", """id {AUTO}, event TEXT, ref TEXT, sig_ok INT, handled INT, note TEXT, at TEXT"""),
    # admin console
    ("content_overrides", """kind TEXT, ref_id TEXT, data_json TEXT, disabled INT DEFAULT 0, added INT DEFAULT 0, by_user TEXT,
      updated_at TEXT"""),
    ("question_reports", """id {AUTO}, item_id TEXT, user_hash TEXT, reason TEXT, note TEXT, status TEXT, resolution TEXT,
      by_admin TEXT, at TEXT, resolved_at TEXT"""),
    ("org_verifications", """id {AUTO}, org_id TEXT, org_name TEXT, gst TEXT, email TEXT, website TEXT, checks_json TEXT, status TEXT,
      note TEXT, by_user TEXT, by_admin TEXT, at TEXT, decided_at TEXT"""),
    ("admin_audit", """id {AUTO}, admin_id TEXT, admin_handle TEXT, action TEXT, target_kind TEXT, target_id TEXT, detail_json TEXT,
      at TEXT"""),
    # first-party product analytics: no IP, no user agent, no names; subjects are salted hashes
    ("events", """id {AUTO}, name TEXT, subject TEXT, role TEXT, path TEXT, ref TEXT, props_json TEXT, source TEXT, at TEXT"""),
    ("ops_meta", """key TEXT PRIMARY KEY, value TEXT"""),
]
INDEXES = [
    "CREATE UNIQUE INDEX IF NOT EXISTS ops_ovr ON content_overrides(kind, ref_id)",
    "CREATE INDEX IF NOT EXISTS ops_rep_status ON question_reports(status, at)",
    "CREATE INDEX IF NOT EXISTS ops_ver_status ON org_verifications(status, at)",
    "CREATE INDEX IF NOT EXISTS ops_ev_name ON events(name, at)",
    "CREATE UNIQUE INDEX IF NOT EXISTS ops_ev_ref ON events(name, ref)",
    "CREATE INDEX IF NOT EXISTS ops_orders_org ON bill_orders(org_id, created_at)",
]

_done = set()
_lock = threading.Lock()


def _key():
    return config.DATABASE_URL or str(config.DB_PATH)


def ensure():
    """Create the tables once per database (cheap after the first call)."""
    k = _key()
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


def reset_cache():
    _done.clear()


def scalar(c, sql, params=()):
    r = c.execute(sql, params).fetchone()
    if r is None:
        return None
    return list(r.values())[0] if db.is_pg() else r[0]
