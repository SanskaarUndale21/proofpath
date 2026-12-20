"""Storage: Supabase Postgres when DATABASE_URL is set, else local SQLite (offline/tests).
Schema documented in docs/DATA_MODEL.md. Owner: P1.

Write SQL once with '?' placeholders; the wrapper converts to '%s' for Postgres.
"""
import json
import sqlite3
import threading
from contextlib import contextmanager
from datetime import datetime, timezone

from . import config

TABLES = [
    ("learners", """id TEXT PRIMARY KEY, display_name TEXT, lang TEXT, target_role TEXT,
      weekly_hours INT, connectivity TEXT, device TEXT, is_mock INT DEFAULT 0,
      meta_json TEXT DEFAULT '{}', created_at TEXT"""),
    ("sessions", """id TEXT PRIMARY KEY, learner_id TEXT, role_id TEXT, lang TEXT,
      state_json TEXT, status TEXT DEFAULT 'active', created_at TEXT"""),
    ("responses", """id {AUTO}, session_id TEXT, item_id TEXT, skill_id TEXT,
      b REAL, correct INT, ms INT, flags_json TEXT DEFAULT '{}', created_at TEXT"""),
    ("evidence", """id {AUTO}, learner_id TEXT, skill_id TEXT, source TEXT,
      level INT, detail_json TEXT, created_at TEXT"""),
    ("credentials", """id TEXT PRIMARY KEY, learner_id TEXT, hash TEXT, prev_hash TEXT, json TEXT,
      created_at TEXT, revoked INT DEFAULT 0, evidence_json TEXT"""),
    ("users", """id TEXT PRIMARY KEY, role TEXT, handle TEXT UNIQUE, pin_hash TEXT,
      learner_id TEXT, org TEXT, created_at TEXT"""),
    ("tokens", """token TEXT PRIMARY KEY, user_id TEXT, created_at TEXT"""),
    ("interviews", """id TEXT PRIMARY KEY, learner_id TEXT, role_id TEXT, lang TEXT,
      state_json TEXT, status TEXT DEFAULT 'active', created_at TEXT"""),
    ("feedback", """id {AUTO}, learner_id TEXT, from_user TEXT, org TEXT, decision TEXT,
      reasons_json TEXT, note TEXT, created_at TEXT"""),
    ("shortlist", """id {AUTO}, recruiter_id TEXT, learner_id TEXT, created_at TEXT"""),
    ("progress", """id {AUTO}, learner_id TEXT, kind TEXT, ref TEXT, skill_id TEXT, minutes INT, created_at TEXT"""),
    ("pipeline", """id {AUTO}, recruiter_id TEXT, learner_id TEXT, stage TEXT, query TEXT, updated_at TEXT"""),
    ("saved_searches", """id {AUTO}, recruiter_id TEXT, need_text TEXT, created_at TEXT"""),
    ("resumes", """id {AUTO}, learner_id TEXT, text TEXT, claims_json TEXT, created_at TEXT"""),
    ("projects", """id {AUTO}, learner_id TEXT, url TEXT, owner TEXT, repo TEXT, report_json TEXT, defense_json TEXT, status TEXT, created_at TEXT"""),
    ("gh_cache", """key TEXT PRIMARY KEY, body TEXT, fetched_at REAL"""),
    ("jobs", """id TEXT PRIMARY KEY, recruiter_id TEXT, org TEXT, title TEXT, role_id TEXT, location TEXT, description TEXT,
      skills_json TEXT, keywords_json TEXT, status TEXT, created_at TEXT"""),
    ("cred_codes", """code TEXT PRIMARY KEY, cred_id TEXT, created_at TEXT"""),
    ("app_interviews", """app_id TEXT, interview_id TEXT, created_at TEXT"""),
    ("posts", """id TEXT PRIMARY KEY, author_id TEXT, org TEXT, kind TEXT, title TEXT, body TEXT, location TEXT, pay TEXT,
      deadline TEXT, job_id TEXT, created_at TEXT"""),
    ("post_likes", """post_id TEXT, user_id TEXT, created_at TEXT"""),
    ("applications", """id TEXT PRIMARY KEY, job_id TEXT, learner_id TEXT, stage TEXT, report_json TEXT, note TEXT,
      created_at TEXT, updated_at TEXT"""),
    # P3 gamification + tracks: XP ledger (effort only, never used for levels) and the tracks a learner joined
    ("xp_events", """id {AUTO}, learner_id TEXT, kind TEXT, ref TEXT, xp INT, created_at TEXT"""),
    ("learner_tracks", """learner_id TEXT, track_id TEXT, role_id TEXT, joined_at TEXT, last_at TEXT"""),
    # focus skill the learner picked inside the active track (no row = automatic: next gap)
    ("learner_focus", """learner_id TEXT PRIMARY KEY, skill_id TEXT, updated_at TEXT"""),
    # accounts (backend/app/accounts.py): Supabase Auth user -> app user, org invite codes, consent records (DPDP)
    ("auth_identities", """id TEXT PRIMARY KEY, provider TEXT, subject TEXT, user_id TEXT, email TEXT, created_at TEXT,
      last_seen_at TEXT"""),
    ("org_invites", """code TEXT PRIMARY KEY, org_id TEXT, team_role TEXT, created_by TEXT, max_uses INT, uses INT DEFAULT 0,
      expires_at TEXT, revoked INT DEFAULT 0, created_at TEXT"""),
    ("consent_records", """id {AUTO}, user_id TEXT, learner_id TEXT, purpose TEXT, version TEXT, granted INT, text_hash TEXT,
      meta_json TEXT, at TEXT"""),
    # integrity event log for every assessment (backend/app/integrity.py): sessions, events, idempotent batches,
    # recruiter reviews of single events (audited) and learner requests for review
    ("integrity_sessions", """id TEXT PRIMARY KEY, kind TEXT, session_id TEXT, learner_id TEXT, mode TEXT, started_at TEXT,
      created_at TEXT, last_at TEXT"""),
    ("integrity_events", """id {AUTO}, sess_id TEXT, kind TEXT, session_id TEXT, learner_id TEXT, batch_id TEXT, eid TEXT,
      type TEXT, t_ms INT, at TEXT, duration_s REAL, details_json TEXT, severity TEXT"""),
    ("integrity_batches", """id TEXT PRIMARY KEY, sess_id TEXT, n INT, ip_hash TEXT, ua_hash TEXT, at TEXT"""),
    ("integrity_reviews", """id {AUTO}, sess_id TEXT, event_ref TEXT, status TEXT, note TEXT, by_user TEXT, by_name TEXT,
      org_id TEXT, app_id TEXT, at TEXT"""),
    ("integrity_appeals", """id {AUTO}, sess_id TEXT, learner_id TEXT, note TEXT, status TEXT, at TEXT"""),
]
INDEXES = ["CREATE INDEX IF NOT EXISTS ev_learner ON evidence(learner_id)",
           "CREATE INDEX IF NOT EXISTS cr_learner ON credentials(learner_id)",
           "CREATE INDEX IF NOT EXISTS fb_learner ON feedback(learner_id)",
           "CREATE INDEX IF NOT EXISTS pr_learner ON progress(learner_id)",
           "CREATE INDEX IF NOT EXISTS xp_learner ON xp_events(learner_id)",
           "CREATE INDEX IF NOT EXISTS ai_user ON auth_identities(user_id)",
           "CREATE INDEX IF NOT EXISTS cons_user ON consent_records(user_id)",
           "CREATE INDEX IF NOT EXISTS ig_ev_sess ON integrity_events(sess_id)",
           "CREATE INDEX IF NOT EXISTS ig_sess_learner ON integrity_sessions(learner_id)",
           "CREATE INDEX IF NOT EXISTS ig_batch_sess ON integrity_batches(sess_id)"]


def is_pg():
    return bool(config.DATABASE_URL)


def now():
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"


class _PgConn:
    """Tiny adapter so callers can use sqlite style: c.execute(sql, params).fetchone()."""

    def __init__(self, raw):
        self.raw = raw

    def execute(self, sql, params=()):
        cur = self.raw.cursor()
        cur.execute(sql.replace("?", "%s"), params)
        return cur

    def executemany(self, sql, seq):
        cur = self.raw.cursor()
        cur.executemany(sql.replace("?", "%s"), seq)
        return cur


_batch = threading.local()


@contextmanager
def batch():
    """Every db.conn() inside this block (same thread) shares one connection and one commit at the end.
    Used by the seed, which makes thousands of small writes (on Postgres through the pooler this is one connection
    instead of thousands; any error rolls the whole seed back). Outside a batch nothing changes."""
    if getattr(_batch, "c", None) is not None:
        yield
        return
    if is_pg():
        import psycopg
        from psycopg.rows import dict_row
        raw = psycopg.connect(config.DATABASE_URL, row_factory=dict_row, prepare_threshold=None)
        _batch.c = _PgConn(raw)
        try:
            yield
            raw.commit()
        finally:
            _batch.c = None
            raw.close()
        return
    config.DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    c = sqlite3.connect(config.DB_PATH)
    c.row_factory = sqlite3.Row
    _batch.c = c
    try:
        yield
        c.commit()
    finally:
        _batch.c = None
        c.close()


@contextmanager
def conn():
    shared = getattr(_batch, "c", None)
    if shared is not None:
        yield shared
        return
    if is_pg():
        import psycopg
        from psycopg.rows import dict_row
        raw = psycopg.connect(config.DATABASE_URL, row_factory=dict_row, prepare_threshold=None)
        try:
            yield _PgConn(raw)
            raw.commit()
        finally:
            raw.close()
        return
    config.DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    c = sqlite3.connect(config.DB_PATH)
    c.row_factory = sqlite3.Row
    try:
        yield c
        c.commit()
    finally:
        c.close()


def init_db():
    auto = "SERIAL PRIMARY KEY" if is_pg() else "INTEGER PRIMARY KEY AUTOINCREMENT"
    with conn() as c:
        for name, cols in TABLES:
            c.execute(f"CREATE TABLE IF NOT EXISTS {name}({cols.replace('{AUTO}', auto)})")
        if not is_pg():  # migrate older local DBs
            have = {r[1] for r in c.execute("PRAGMA table_info(credentials)")}
            if "revoked" not in have:
                c.execute("ALTER TABLE credentials ADD COLUMN revoked INT DEFAULT 0")
            if "evidence_json" not in have:
                c.execute("ALTER TABLE credentials ADD COLUMN evidence_json TEXT")
        for sql in INDEXES:
            c.execute(sql)
        from .hire import schema as hire_schema   # hiring tables (backend/app/hire/schema.py)
        hire_schema.create(c, auto)
    hire_schema.create_soft(conn)


def dumps(o):
    return json.dumps(o, ensure_ascii=False)


def loads(s):
    return json.loads(s) if s else {}
