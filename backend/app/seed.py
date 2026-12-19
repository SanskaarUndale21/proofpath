"""Seed the 120 mock learners with evidence + 2 chained credentials each (growth). Owner: P3.

Run: .venv/Scripts/python -m app.seed   (from backend/)
past_attempts.csv has 14 answers per learner and no dates: first 7 = snapshot 1
(2026-10-01), all 14 = snapshot 2 (2026-12-01). Labelled as simulated timeline.
"""
from collections import defaultdict

from . import credential, data, db, irt, profile

LANG = {"English": "en", "Hindi": "hi", "Kannada": "kn"}
# Demo accounts (mock data only; test PINs for the demo)
DEMO_ACCOUNTS = [
    {"role": "learner", "handle": "asha", "pin": "1234", "learner_id": "L031"},
    {"role": "learner", "handle": "imran", "pin": "1234", "learner_id": "L032"},
    {"role": "recruiter", "handle": "rao", "pin": "1234", "org": "Rao Softworks (demo)"},
    {"role": "recruiter", "handle": "menon", "pin": "1234", "org": "College placement cell (demo)"},
]
SNAPSHOTS = [(7, "2026-10-01T10:00:00Z"), (14, "2026-12-01T10:00:00Z")]


def run(reset=True):
    db.init_db()
    if reset:
        with db.conn() as c:
            mock = [r["id"] for r in c.execute("SELECT id FROM learners WHERE is_mock=1")]
            for t, col in [("evidence", "learner_id"), ("credentials", "learner_id"), ("learners", "id")]:
                c.executemany(f"DELETE FROM {t} WHERE {col}=?", [(m,) for m in mock])
    by_l = defaultdict(list)
    for a in data.past_attempts():
        by_l[a["learner_id"]].append(a)
    bank = data.item_bank()
    with db.conn() as c:
        for lid, L in data.learners().items():
            meta = {k: L[k] for k in ("gender", "college_tier", "marks_percent", "claimed_skills", "artefacts",
                                      "preferred_language")}
            c.execute("INSERT INTO learners VALUES(?,?,?,?,?,?,?,?,?,?)",
                      (lid, L["first_name"], LANG.get(L["preferred_language"], "en"), L["target_role"],
                       L["weekly_hours_available"], L["connectivity"], L["device"], 1, db.dumps(meta), db.now()))
    for lid, atts in by_l.items():
        for n, at in SNAPSHOTS:
            per = defaultdict(list)
            for a in atts[:n]:
                it = bank[a["item_id"]]
                per[it["skill_id"]].append((it["b"], a["correct"]))
            with db.conn() as c:
                for sid, resp in per.items():
                    th, se = irt.eap(resp)
                    lvl = irt.theta_to_level(th, sum(x for _, x in resp))
                    if bank_type(bank, sid) == "mcq" and lvl > profile.RECALL_CAP:
                        lvl = profile.RECALL_CAP
                    c.execute("INSERT INTO evidence(learner_id,skill_id,source,level,detail_json,created_at)"
                              " VALUES(?,?,?,?,?,?)",
                              (lid, sid, "seed", lvl,
                               db.dumps({"text": f"{sum(x for _, x in resp)} of {len(resp)} items correct, "
                                                 f"ability {th:+.2f} (+/- {se:.2f}), simulated history"}), at))
            credential.issue(profile.build(lid), issued_at=at)
    from . import auth
    with db.conn() as c:
        c.executemany("DELETE FROM users WHERE handle=?", [(a["handle"],) for a in DEMO_ACCOUNTS])
    for a in DEMO_ACCOUNTS:
        auth.create_user(a["role"], a["handle"], a["pin"], a.get("learner_id"), a.get("org"))
    return len(by_l)


def bank_type(bank, sid):
    kinds = {it["type"] for it in bank.values() if it["skill_id"] == sid}
    return "mcq" if kinds == {"mcq"} else "mixed"


if __name__ == "__main__":
    print("seeded", run(), "learners")
