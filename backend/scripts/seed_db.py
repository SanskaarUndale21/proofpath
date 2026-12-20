"""Create the schema and load the demo data once.

  .venv/Scripts/python backend/scripts/seed_db.py            # seeds only when the learners table is empty
  .venv/Scripts/python backend/scripts/seed_db.py --force    # reseed (clears and reloads mock rows only)
  .venv/Scripts/python backend/scripts/seed_db.py --check    # connect, create tables, print counts, change nothing else

Uses DATABASE_URL from the root .env (Supabase transaction pooler on port 6543 works: psycopg runs with
prepare_threshold=None, so no server-side prepared statements). Empty DATABASE_URL = local SQLite.
Never prints the connection string.
"""
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app import config, credential, db, seed  # noqa: E402


def _count(table):
    with db.conn() as c:
        r = c.execute(f"SELECT COUNT(*) AS n FROM {table}").fetchone()
    return r["n"] if db.is_pg() else r[0]


def main():
    force, check = "--force" in sys.argv, "--check" in sys.argv
    where = "Postgres" if db.is_pg() else f"SQLite at {config.DB_PATH}"
    if db.is_pg():
        from urllib.parse import urlparse
        u = urlparse(config.DATABASE_URL)
        where += f" ({u.hostname}, port {u.port})"
    print(f"Database: {where}")
    t = time.time()
    db.init_db()
    credential.issuer()
    print(f"Schema ready in {time.time() - t:.1f} s")
    n = _count("learners")
    if check:
        print(f"learners={n} users={_count('users')} credentials={_count('credentials')}")
        return
    if n and not force:
        print(f"Already seeded ({n} learners). Nothing to do. Use --force to reload the mock data.")
        return
    t = time.time()
    with db.batch():
        seed.run()
    print(f"Seeded in {time.time() - t:.1f} s: learners={_count('learners')} users={_count('users')}")


if __name__ == "__main__":
    main()
