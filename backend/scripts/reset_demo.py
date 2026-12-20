"""Rebuild the pinned demo state, the same every time (docs/DEMO.md, docs/DEMO_CHECKLIST.md).

  DATABASE_URL= .venv/Scripts/python backend/scripts/reset_demo.py          local SQLite (backend/proofpath.db)
  .venv/Scripts/python backend/scripts/reset_demo.py                        the DATABASE_URL in .env (Postgres)
  .venv/Scripts/python backend/scripts/reset_demo.py --check                print the demo state, change nothing

What it does: a fresh seed of the mock data (mock rows only; real sign ups are kept), then app.demo.build():
  - Asha (asha / 1234): interview invite on Rao's "Junior software developer" job, a rejection with a reason on the
    support job, an offer waiting on the web internship, a signed credential with the fixed verify code 202631031
  - Rao (rao / 1234): that job with ranked applicants, including the 5 resumes in dist/resumes already screened
    (projects checked from the pinned GitHub snapshot, so no network is needed)
  - Imran (imran / 1234) and Dr Menon (menon / 1234, placement cell) as seeded
Run it twice: same result. Restart the API afterwards if it caches anything in memory (it does not need to).
For the hosted demo use the endpoint instead: POST /api/demo/reset with header X-Demo-Token: $DEMO_RESET_TOKEN.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app import config, credential, db, demo  # noqa: E402


def show(out=None):
    st = demo.asha_state()
    print("Asha's applications:")
    for a in st["applications"]:
        print(f"  {a['stage']:10} {a['title']}")
    job = demo.demo_job_id()
    print(f"Rao's demo job: {job}")
    with db.conn() as c:
        rows = [dict(r) for r in c.execute("SELECT learner_id, report_json FROM applications WHERE job_id=?", (job,))]
        names = {r["id"]: r["display_name"] for r in c.execute("SELECT id, display_name FROM learners WHERE id LIKE 'D00%'")}
    rows.sort(key=lambda r: -((db.loads(r["report_json"]) or {}).get("proof_score") or 0))
    print(f"  {len(rows)} applicants; the 5 demo resumes by proof rank:")
    for i, r in enumerate(rows, 1):
        if r["learner_id"] in names:
            rep = db.loads(r["report_json"]) or {}
            print(f"  #{i:<3} {names[r['learner_id']]:18} proof {rep.get('proof_score'):>3}  keywords {(rep.get('keyword') or {}).get('score'):>3}%  "
                  f"{rep.get('recommendation')}")
    print(f"Verify code for Asha's credential: {demo.VERIFY_CODE}")
    if out:
        print(f"Rebuilt in {out['seconds']} s")


def main():
    where = "Postgres" if db.is_pg() else f"SQLite at {config.DB_PATH}"
    print(f"Database: {where}")
    db.init_db()
    credential.issuer()
    if "--check" in sys.argv:
        show()
        return
    show(demo.reset())


if __name__ == "__main__":
    main()
