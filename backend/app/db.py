"""SQLite storage. Schema documented in docs/DATA_MODEL.md. Owner: P1."""
import json
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone

from . import config

SCHEMA = """
CREATE TABLE IF NOT EXISTS learners(
  id TEXT PRIMARY KEY, display_name TEXT, lang TEXT, target_role TEXT,
  weekly_hours INT, connectivity TEXT, device TEXT, is_mock INT DEFAULT 0,
  meta_json TEXT DEFAULT '{}', created_at TEXT);
CREATE TABLE IF NOT EXISTS sessions(
  id TEXT PRIMARY KEY, learner_id TEXT, role_id TEXT, lang TEXT,
  state_json TEXT, status TEXT DEFAULT 'active', created_at TEXT);
CREATE TABLE IF NOT EXISTS responses(
  id INTEGER PRIMARY KEY AUTOINCREMENT, session_id TEXT, item_id TEXT, skill_id TEXT,
  b REAL, correct INT, ms INT, flags_json TEXT DEFAULT '{}', created_at TEXT);
CREATE TABLE IF NOT EXISTS evidence(
  id INTEGER PRIMARY KEY AUTOINCREMENT, learner_id TEXT, skill_id TEXT, source TEXT,
  level INT, detail_json TEXT, created_at TEXT);
CREATE TABLE IF NOT EXISTS credentials(
  id TEXT PRIMARY KEY, learner_id TEXT, hash TEXT, prev_hash TEXT, json TEXT, created_at TEXT);
CREATE INDEX IF NOT EXISTS ev_learner ON evidence(learner_id);
CREATE INDEX IF NOT EXISTS cr_learner ON credentials(learner_id);
"""


def now():
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


@contextmanager
def conn():
    config.DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    c = sqlite3.connect(config.DB_PATH)
    c.row_factory = sqlite3.Row
    try:
        yield c
        c.commit()
    finally:
        c.close()


def init_db():
    with conn() as c:
        c.executescript(SCHEMA)


def dumps(o):
    return json.dumps(o, ensure_ascii=False)


def loads(s):
    return json.loads(s) if s else {}
