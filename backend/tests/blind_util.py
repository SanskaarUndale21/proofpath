"""Shared blind check for every package test (rule 5.12): a recruiter payload of a blind application must not carry
anything that names or reaches the candidate. Use assert_blind(payload, learner_id) on lists, dossiers, exports,
compare views, share pages and AI answers."""
import json
import re

from app import db

EMAIL = re.compile(r"[\w.+-]+@[\w-]+\.[\w.]+")
PHONE = re.compile(r"(?<![\w.])(?:\+91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}(?![\w.])")


def identity_of(learner_id):
    """Every token that identifies the learner: name parts, account handle, GitHub users, the learner id itself."""
    words = {learner_id}
    with db.conn() as c:
        r = c.execute("SELECT display_name FROM learners WHERE id=?", (learner_id,)).fetchone()
        if r and r["display_name"]:
            words |= {w for w in re.split(r"\s+", r["display_name"]) if len(w) >= 3}
        for u in c.execute("SELECT handle FROM users WHERE learner_id=?", (learner_id,)):
            words.add(u["handle"])
        for p in c.execute("SELECT url, owner FROM projects WHERE learner_id=?", (learner_id,)):
            m = re.search(r"github\.com/([^/\s]+)", p["url"] or "")
            if m:   # repo projects only (certificate rows reuse owner for other things)
                words |= {m.group(1), p["owner"] or ""}
    return {w for w in words if w}


def assert_blind(obj, learner_id, extra=()):
    text = obj if isinstance(obj, str) else json.dumps(obj, ensure_ascii=False, default=str)
    for w in identity_of(learner_id) | set(extra):
        hit = re.search(r"(?<![\w-])" + re.escape(w) + r"(?![\w-])", text, re.I)
        assert not hit, f"identity leak: {w!r} near ...{text[max(0, hit.start() - 60):hit.end() + 60]}..."
    m = EMAIL.search(text)
    assert not m, f"email leak: {m.group(0)}"
    m = PHONE.search(text)
    assert not m, f"phone leak: {m.group(0)} near ...{text[max(0, m.start() - 120):m.end() + 40]}..."
