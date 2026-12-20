"""Integrity event log: batched ingest (idempotent, owner only, rate limited), timeline read permissions (learner owner,
recruiter of the org only, blind mode), grading with grace windows, reviews (audited), appeals, server side collusion
similarity, and flags never changing a skill score."""
import uuid

from fastapi.testclient import TestClient

from app import auth, config, db, integrity, main, security, seed
from app.hire import core
from blind_util import assert_blind

client = TestClient(main.app)
_TOK = {}


def setup_module():
    db.init_db()
    seed.run()


def _tok(h):
    if h not in _TOK:
        r = client.post("/api/auth/login", json={"handle": h, "pin": "1234"}).json()
        _TOK[h] = {"Authorization": "Bearer " + r["token"]}
    return _TOK[h]


def _account(lid):
    h = "ig_" + lid.lower()
    with db.conn() as c:
        if not c.execute("SELECT 1 FROM users WHERE handle=?", (h,)).fetchone():
            r = c.execute("SELECT handle FROM users WHERE learner_id=?", (lid,)).fetchone()
            if r:
                return _tok(r["handle"])
            auth.create_user("learner", h, "1234", lid)
    return _tok(h)


def _challenge(lid):
    sid = "s_" + uuid.uuid4().hex[:10]
    with db.conn() as c:
        c.execute("INSERT INTO sessions VALUES(?,?,?,?,?,?,?)", (sid, lid, "J01", "en", "{}", "active", db.now()))
    return sid


def _batch(kind, sid, events, bid=None, mode="light"):
    return {"kind": kind, "session_id": sid, "batch_id": bid or uuid.uuid4().hex[:16], "mode": mode,
            "started_at": "2026-12-01T10:00:00Z", "events": events}


def _ev(typ, t, dur=None, **d):
    return {"id": uuid.uuid4().hex[:12], "type": typ, "t": t, "dur": dur, "d": d}


def _post(h, body):
    return client.post("/api/integrity/events", json=body, headers=h)


def _app_with_interview():
    """An application in Rao's org that has a linked AI interview."""
    with db.conn() as c:
        rows = c.execute("SELECT a.app_id, a.interview_id FROM app_interviews a JOIN interviews i ON i.id=a.interview_id").fetchall()
    cx = core.context({"id": _rao_id(), "handle": "rao"})
    for r in rows:
        row = core.app_row(r["app_id"])
        if row["org_id"] == cx["org_id"]:
            return row, r["interview_id"]
    raise AssertionError("no seeded application with an interview")


def _rao_id():
    with db.conn() as c:
        return c.execute("SELECT id FROM users WHERE handle='rao'").fetchone()["id"]


# ---------------------------------------------------------------- ingest
def test_batch_ingest_idempotent_and_owner_only():
    h = _tok("asha")
    sid = _challenge("L031")
    body = _batch("challenge", sid, [_ev("session_start", 0, mode="light", consent=True), _ev("tab_away", 4000, 12.5),
                                     _ev("paste", 9000, chars=40), _ev("made_up_type", 9500)])
    r = _post(h, body)
    assert r.status_code == 200, r.text
    assert r.json() == {"stored": 3, "duplicate": False}          # unknown type dropped
    again = _post(h, body)                                          # network retry: same batch id
    assert again.json()["duplicate"] is True
    # the same event ids in a NEW batch are not stored twice either
    dup = dict(body, batch_id=uuid.uuid4().hex[:16])
    assert _post(h, dup).json()["stored"] == 0
    with db.conn() as c:
        n = c.execute("SELECT COUNT(*) AS n FROM integrity_events WHERE sess_id=?", (f"challenge:{sid}",)).fetchone()["n"]
    assert n == 3
    # another learner cannot write into it, nor read it
    other = _tok("imran")
    assert _post(other, _batch("challenge", sid, [_ev("tab_away", 1, 9)])).status_code == 403
    assert client.get(f"/api/integrity/sessions/challenge/{sid}", headers=other).status_code == 403
    # the owner reads it back with durations and mm:ss offsets
    tl = client.get(f"/api/integrity/sessions/challenge/{sid}", headers=h).json()
    away = [e for e in tl["events"] if e["type"] == "tab_away"][0]
    assert away["t_ms"] == 4000 and away["duration_s"] == 12.5 and away["severity"] == "low"


def test_ingest_rejects_unknown_sessions_and_bad_input():
    h = _tok("asha")
    assert _post(h, _batch("challenge", "s_does_not_exist", [_ev("tab_away", 1, 5)])).status_code == 404
    assert _post(h, _batch("nope", "s_x123", [])).status_code == 400
    assert _post(h, _batch("challenge", _challenge("L031"), [_ev("tab_away", 1, 5)] * 201)).status_code == 400
    # recruiters cannot post events
    assert _post(_tok("rao"), _batch("challenge", _challenge("L031"), [])).status_code == 403
    # canvas sessions are made by their first batch and then belong to that learner
    cid = "cv_" + uuid.uuid4().hex[:12]
    assert _post(h, _batch("canvas_assessed", cid, [_ev("session_start", 0)])).status_code == 200
    assert _post(_tok("imran"), _batch("canvas_assessed", cid, [_ev("tab_away", 1, 9)])).status_code == 403
    assert _post(h, _batch("canvas_assessed", "bad_id_123", [_ev("session_start", 0)])).status_code == 400


def test_rate_limited():
    old = config.RATE_LIMIT
    config.RATE_LIMIT = 1
    security.reset()
    try:
        h = _tok("asha")
        sid = _challenge("L031")
        codes = [_post(h, _batch("challenge", sid, [])).status_code for _ in range(45)]
        assert 429 in codes and codes[0] == 200
    finally:
        config.RATE_LIMIT = old
        security.reset()


def test_late_batch_marked_late_not_dropped():
    h = _tok("asha")
    sid = _challenge("L031")
    e = _ev("tab_away", 2000, 40)
    e["at"] = "2026-01-01T10:00:00Z"        # recorded long ago, delivered after reconnect
    assert _post(h, _batch("challenge", sid, [e])).json()["stored"] == 1
    tl = client.get(f"/api/integrity/sessions/challenge/{sid}", headers=h).json()
    assert tl["events"][0]["details"]["late"] is True


# ---------------------------------------------------------------- grading
def test_grace_windows_and_grade():
    assert integrity.severity("tab_away", 2.5) == "info"
    assert integrity.severity("tab_away", 3.5) == "low"
    assert integrity.severity("tab_away", 45) == "medium"
    assert integrity.severity("look_away", 3) == "info"
    assert integrity.severity("offline", 300) == "info"        # a network drop is never a flag
    assert integrity.severity("paste", None, nth=1) == "info"   # one accidental paste in practice is not a flag
    assert integrity.severity("face_mismatch") == "high"
    ev = lambda typ, sev, review=None: {"type": typ, "severity": sev, "duration_s": 1, "review": review}
    g = integrity.grade([ev("tab_away", "info")] * 20)
    assert g["points"] == 0 and g["risk"] == "clear" and g["flagged"] == 0
    g = integrity.grade([ev("multi_face", "medium")] * 10)      # one kind counts at most 3 times
    assert g["points"] == 9 and g["risk"] == "review"
    g = integrity.grade([ev("multi_face", "medium", {"status": "fine"})] * 3 + [ev("face_mismatch", "high")] * 2)
    assert g["points"] == 12 and g["risk"] == "high"
    assert "separate from the skill score" in g["formula"]


def test_collusion_similarity_and_llm_heuristic():
    a = ("I would first check the bank statement against the ledger line by line, mark every entry that does not match, "
         "then look for timing differences like cheques not yet cleared and finally post the bank charges that were missing.")
    b = a.replace("finally", "at the end")
    c = "I am not sure, maybe ask my manager what to do with the statement and wait for help from the team lead today."
    assert integrity.similarity(a, b) > 0.8
    assert integrity.similarity(a, c) < 0.2
    assert integrity.similarity("", a) == 0.0
    conf, _ = integrity.llm_likeness("ok I think so")
    assert conf == 0.0
    machine = ("Certainly! Here's a robust approach. Furthermore, it is important to note that reconciliation is essential. "
               "\n1. Compare the statement with the ledger carefully.\n2. Identify the differences that appear in both records.\n"
               "3. Adjust the entries and document every change made. Moreover, leveraging automation ensures seamless results. "
               "In conclusion, this structured method ensures accuracy and transparency across the entire organisation every month.")
    conf, why = integrity.llm_likeness(machine)
    assert conf >= 0.55 and why


def test_collusion_flagged_on_interview_timeline():
    """Two learners give the same long answer to the same interview topic: both timelines show similar_answer (server side)."""
    text = ("For the dashboard I cleaned the sales data in pandas, removed duplicate invoices, joined the region table, "
            "then built a weekly trend chart and a filter by product so the store manager could see which items were slow.")
    ids = []
    for lid in ("L031", "L032"):
        iid = "iv_" + uuid.uuid4().hex[:10]
        st = {"lang": "en", "turns": [{"task_id": "TCOLL", "answer": text, "ms": 120000, "mode": "text", "score": 3}], "tasks": ["TCOLL"]}
        with db.conn() as c:
            c.execute("INSERT INTO interviews(id,learner_id,role_id,lang,state_json,status,created_at) VALUES(?,?,?,?,?,?,?)",
                      (iid, lid, "J01", "en", db.dumps(st), "done", db.now()))
        ids.append((lid, iid))
    for lid, iid in ids:
        h = _tok("asha") if lid == "L031" else _tok("imran")
        assert _post(h, _batch("interview", iid, [_ev("session_start", 0, mode="full")], mode="full")).status_code == 200
    tl = client.get(f"/api/integrity/sessions/interview/{ids[0][1]}", headers=_tok("asha")).json()
    sim = [e for e in tl["events"] if e["type"] == "similar_answer"]
    assert sim and sim[0]["details"]["similarity"] >= 0.8 and sim[0]["source"] == "server"
    assert "L032" not in str(tl)                                   # never names the other learner


# ---------------------------------------------------------------- recruiter read, blind, reviews
def test_recruiter_timeline_blind_and_org_scoped():
    row, iid = _app_with_interview()
    lid = row["learner_id"]
    h = _account(lid)
    with db.conn() as c:
        score_before = c.execute("SELECT state_json FROM interviews WHERE id=?", (iid,)).fetchone()["state_json"]
        rep_before = c.execute("SELECT report_json FROM applications WHERE id=?", (row["id"],)).fetchone()["report_json"]
    evs = [_ev("session_start", 0, mode="full", consent=True, device="Asha phone"), _ev("tab_away", 30000, 14),
           _ev("tab_away", 90000, 2), _ev("look_away", 120000, 22), _ev("paste_blocked", 150000), _ev("multi_face", 200000, 6, faces=2)]
    r = _post(h, _batch("interview", iid, evs, mode="full"))
    assert r.status_code == 200, r.text
    # flags never change a skill score or the application report
    with db.conn() as c:
        assert c.execute("SELECT state_json FROM interviews WHERE id=?", (iid,)).fetchone()["state_json"] == score_before
        assert c.execute("SELECT report_json FROM applications WHERE id=?", (row["id"],)).fetchone()["report_json"] == rep_before

    rao = _tok("rao")
    d = client.get(f"/api/integrity/app/{row['id']}", headers=rao)
    assert d.status_code == 200, d.text
    d = d.json()
    s = [x for x in d["sessions"] if x["kind"] == "interview" and x["session_id"] == iid][0]
    types = [e["type"] for e in s["events"]]
    assert "tab_away" in types and "multi_face" in types
    brief = [e for e in s["events"] if e["type"] == "tab_away" and e["duration_s"] == 2][0]
    assert brief["severity"] == "info"                                    # grace window: shown, not counted
    assert s["grade"]["risk"] in ("clear", "review", "high") and s["grade"]["formula"]
    assert s["skill_score_unchanged"] is True
    assert all("device" not in (e["details"] or {}) for e in s["events"])  # device details never reach the recruiter
    if d["blind"]:
        assert_blind(d, lid)
    # another org: forbidden. A learner: forbidden.
    assert client.get(f"/api/integrity/app/{row['id']}", headers=_tok("menon")).status_code == 403
    assert client.get(f"/api/integrity/app/{row['id']}", headers=_tok("asha")).status_code == 403

    # review: concern needs a note; fine drops the event from the points; both audited
    mf = [e for e in s["events"] if e["type"] == "multi_face"][0]
    base = {"kind": "interview", "session_id": iid, "event": mf["id"]}
    assert client.post(f"/api/integrity/app/{row['id']}/review", json={**base, "status": "concern", "note": ""}, headers=rao).status_code == 400
    before = s["grade"]["points"]
    ok = client.post(f"/api/integrity/app/{row['id']}/review", json={**base, "status": "fine", "note": "Sibling walked past"}, headers=rao)
    assert ok.status_code == 200, ok.text
    s2 = [x for x in client.get(f"/api/integrity/app/{row['id']}", headers=rao).json()["sessions"] if x["session_id"] == iid][0]
    assert s2["grade"]["points"] == before - 3
    mf2 = [e for e in s2["events"] if e["id"] == mf["id"]][0]
    assert mf2["review"]["status"] == "fine" and mf2["review"]["note"] == "Sibling walked past"
    with db.conn() as c:
        assert c.execute("SELECT 1 FROM audit_log WHERE action='integrity.review' AND app_id=?", (row["id"],)).fetchone()
    assert client.post(f"/api/integrity/app/{row['id']}/review", json={**base, "status": "fine"}, headers=_tok("menon")).status_code == 403

    # the learner sees the same timeline and can ask for a review; the recruiter sees the request
    mine = client.get(f"/api/integrity/sessions/interview/{iid}", headers=h).json()
    assert [e["type"] for e in mine["events"]] == types
    assert client.post(f"/api/integrity/sessions/interview/{iid}/appeal", json={"note": "My little brother came in"}, headers=h).status_code == 200
    assert client.post(f"/api/integrity/sessions/interview/{iid}/appeal", json={"note": "x"}, headers=h).status_code == 400
    assert client.post(f"/api/integrity/sessions/interview/{iid}/appeal", json={"note": "not mine at all"}, headers=_tok("imran")).status_code in (403, 404)
    s3 = [x for x in client.get(f"/api/integrity/app/{row['id']}", headers=rao).json()["sessions"] if x["session_id"] == iid][0]
    assert s3["appeals"] and s3["appeals"][0]["status"] == "open"


def test_device_change_and_concurrent_sessions():
    h = _tok("asha")
    a, b = _challenge("L031"), _challenge("L031")
    body = _batch("challenge", a, [_ev("session_start", 0), _ev("tab_away", 300000, 5)])
    assert client.post("/api/integrity/events", json=body, headers={**h, "User-Agent": "phone-a"}).status_code == 200
    body2 = _batch("challenge", a, [_ev("window_blur", 310000, 4)])
    assert client.post("/api/integrity/events", json=body2, headers={**h, "User-Agent": "laptop-b"}).status_code == 200
    assert _post(h, _batch("challenge", b, [_ev("session_start", 0), _ev("tab_away", 200000, 5)])).status_code == 200
    tl = client.get(f"/api/integrity/sessions/challenge/{a}", headers=h).json()
    types = {e["type"] for e in tl["events"]}
    assert "device_change" in types and "concurrent_session" in types
