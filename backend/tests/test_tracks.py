"""P3: tracks, pathway, notes, videos, sandbox simulations, XP and the scoring fixes."""
import random

from fastapi.testclient import TestClient

from app import assess, data, db, items, main, profile, simitems, tracks, xp

client = TestClient(main.app)


def setup_module():
    client.__enter__()


def _login(h):
    r = client.post("/api/auth/login", json={"handle": h, "pin": "1234"}).json()
    return {"Authorization": f"Bearer {r['token']}"}, r["user"]


def _new(handle, role="J01"):
    r = client.post("/api/auth/register", json={"role": "learner", "handle": handle, "pin": "4321",
                                                 "display_name": handle, "lang": "en", "target_role": role}).json()
    return {"Authorization": f"Bearer {r['token']}"}, r["user"]["learner_id"]


# ---------------------------------------------------------------- content
def test_new_tracks_are_complete():
    f = {x["id"]: x for x in data.fields()}
    assert {"cyber", "health"} <= set(f)
    bank = items.all_items()
    for tid in ("cyber", "health"):
        sk = data.field_skill_ids(f[tid])
        assert len(sk) == 5
        for s in sk:
            assert sum(it["skill_id"] == s for it in bank.values()) >= 6, s  # enough to measure, not one lucky answer
        for r in f[tid]["role_ids"]:
            assert items.tasks_for_role(r), r
    for m in data.content_mcq():
        assert m["answer"] not in m["wrong"] and len(set(m["wrong"])) == 3, m["id"]


def test_every_simulation_has_one_right_answer():
    bank = items.all_items()
    sims = [it for it in bank.values() if simitems.is_own(it["id"])]
    assert len(sims) >= 15
    for it in sims:
        for seed in range(25):
            pub, key = items.present(it, "en", random.Random(seed))
            assert "answer" not in pub and pub["kind"] in ("spot", "parsons", "sort", "slider")
            if pub["kind"] in ("sort", "slider"):
                continue  # checked in test_sort_and_slider_sims
            if pub["kind"] == "spot":
                rows = pub["rows"]
                assert 0 <= int(key) < len(rows) and all(len(r) == len(pub["columns"]) for r in rows)
                assert len({tuple(r) for r in rows}) == len(rows)  # the odd one out is unique
            else:
                ids = key.split(",")
                assert sorted(ids) == sorted(l["id"] for l in pub["lines"]) and [l["id"] for l in pub["lines"]] != ids


def test_spot_generators_hide_exactly_one_error():
    for seed in range(40):
        rng = random.Random(seed)
        cols, rows, bad = simitems._recon(rng)
        assert [i for i, r in enumerate(rows) if r[2] != r[3]] == [bad]
        cols, rows, bad = simitems._gst(rng)
        wrong = [i for i, r in enumerate(rows)
                 if int(r[1].replace(",", "")) * int(r[2][:-1]) // 100 != int(r[3].replace(",", ""))]
        assert wrong == [bad]
        cols, rows, bad = simitems._balance(rng)
        n = lambda x: int(x.replace(",", ""))
        assert [i for i, r in enumerate(rows) if n(r[1]) != n(r[2]) + n(r[3])] == [bad]
        cols, rows, bad = simitems._labreport(rng)
        out = []
        for i, r in enumerate(rows):
            v = float(r[1].split()[0])
            lo, hi = (float(x) for x in r[2].split(" to "))
            if not lo <= v <= hi:
                out.append(i)
        assert out == [bad]


def test_dose_maths_items_check_with_tolerance():
    for iid in simitems.SIM_NUM:
        it = items.all_items()[iid]
        pub, key = items.present(it, "en", random.Random(3))
        assert items.check(key, key, items.fielditems.tolerance(iid))


# ---------------------------------------------------------------- sandbox mode + scoring
def test_sandbox_mode_serves_only_job_simulations_and_pays_xp():
    h, lid = _new("simuser", "J22")
    s = client.post("/api/assess/start", json={"learner_id": lid, "role_id": "J22", "lang": "en",
                                               "skills": ["S69"], "sim": True}, headers=h).json()
    item, n = s["item"], 0
    while item:
        assert item["kind"] in ("spot", "parsons", "bugline", "predict_output")
        assert simitems.is_sim(items.all_items()[item["item_id"]])
        _, st = assess.session(s["session_id"])
        r = client.post(f"/api/assess/{s['session_id']}/answer",
                        json={"item_id": item["item_id"], "answer": st["current"]["answer"], "ms": 20000}, headers=h).json()
        assert r["correct"] and r["xp"] > 0
        item, n = r["item"], n + 1
    assert n >= 1
    out = client.post(f"/api/assess/{s['session_id']}/finish", headers=h).json()
    assert out["delta"]["xp"] >= xp.DAILY["sandbox"]
    # a finished simulation is evidence of its own kind (like the interactive challenge), labelled for recruiters
    sk = next(x for x in out["skills"] if x["skill_id"] == "S69")
    assert sk["why"][0]["source"] == "sandbox" and "Job simulations" in sk["why"][0]["detail"]
    from app import jobs
    from app.hire import dossier
    assert dossier.KIND[jobs.SRC["sandbox"]] == "simulation"
    # XP is effort only: it never shows up as a level or in the proof profile
    assert "xp" not in {k for x in out["skills"] for k in x}
    path = client.get(f"/api/learners/{lid}/tracks/cyber", headers=h).json()
    unit = next(u for u in path["units"] if u.get("skill_id") == "S69")
    assert next(nd for nd in unit["nodes"] if nd["kind"] == "sandbox")["done"]


def test_one_lucky_answer_is_not_strong():
    lid = client.post("/api/learners", json={"display_name": "L", "lang": "en", "target_role": "J01"}).json()["learner_id"]
    perf = [i for i, it in items.all_items().items() if it["skill_id"] == "S05" and it["type"] != "mcq"]
    two = {"mode": "full", "used": perf[:2], "task_scores": {},
           "skills": {"S05": {"theta": 1.2, "se": 0.85, "resp": [[0.5, 1], [1.0, 1]]}}}
    profile.evidence_from_session(lid, two)
    s = next(x for x in profile.build(lid)["skills"] if x["skill_id"] == "S05")
    assert s["level"] == 2 and s["provisional"]  # 2 right answers: capped, flagged
    four = {"mode": "full", "used": perf[:4], "task_scores": {},
            "skills": {"S05": {"theta": 1.3, "se": 0.6, "resp": [[0.5, 1], [1.0, 1], [0.8, 1], [1.2, 1]]}}}
    profile.evidence_from_session(lid, four)
    s = next(x for x in profile.build(lid)["skills"] if x["skill_id"] == "S05")
    assert s["level"] == 3 and not s["provisional"]


# ---------------------------------------------------------------- XP
def test_xp_rules_dedupe_caps_and_never_touch_levels():
    h, lid = _new("xpuser")
    before = profile.levels(lid)
    r = client.post(f"/api/learners/{lid}/progress", headers=h, json={"kind": "read", "ref": "notes", "skill_id": "S01", "minutes": 10}).json()
    assert r["xp"] == xp.ONCE["read"]
    r = client.post(f"/api/learners/{lid}/progress", headers=h, json={"kind": "read", "ref": "notes", "skill_id": "S01", "minutes": 10}).json()
    assert r["xp"] == 0  # once ever
    assert xp.award(lid, "sandbox", "S01:x", 25, per="day") == 25
    assert xp.award(lid, "sandbox", "S01:x", 25, per="day") == 0
    total = sum(xp.award(lid, "item", f"s:{i}", 25, per="ever") for i in range(30))
    assert total <= xp.ITEM_DAILY_CAP + xp.GOAL_BONUS
    assert xp.on_delta(lid, {"changed": [{"skill_id": "S01", "from": 0, "to": 2}]}) == 2 * xp.LEVEL_UP
    assert xp.on_delta(lid, {"changed": [{"skill_id": "S01", "from": 1, "to": 2}]}) == 0  # regaining pays nothing
    sm = client.get(f"/api/learners/{lid}/xp", headers=h).json()
    assert sm["goal_met"] and sm["total"] >= 300 and sm["rank_n"] >= 2
    assert any(b["id"] == "goal" and b["earned"] for b in sm["badges"])
    assert profile.levels(lid) == before  # XP is effort only
    assert client.get(f"/api/learners/{lid}/xp").status_code == 401


# ---------------------------------------------------------------- tracks API
def test_hub_tracks_pathway_and_join():
    h, u = _login("priya")
    lid = u["learner_id"]
    hub = client.get(f"/api/learners/{lid}/hub", headers=h).json()
    assert hub["continue"]["track"]["id"] == "finance" and hub["mine"][0]["id"] == "finance"
    assert len(hub["explore"]) == len(data.fields()) and hub["recommended"]
    assert {"total", "today", "goal", "rank", "badges"} <= set(hub["xp"])
    p = client.get(f"/api/learners/{lid}/tracks/finance", headers=h).json()
    units = [x for x in p["units"] if x.get("skill_id")]
    assert units and all([n["kind"] for n in x["nodes"]] == ["read", "watch", "sandbox", "check"] for x in units)
    assert any(x.get("kind") == "interview" for x in p["units"])
    assert sum(x["current"] for x in units) <= 1
    j = client.post(f"/api/learners/{lid}/tracks/cyber/join", headers=h, json={"role_id": "J22", "active": False}).json()
    assert j["role_id"] == "J22"
    mine = [t["id"] for t in client.get(f"/api/learners/{lid}/tracks", headers=h).json() if t["joined"]]
    assert {"finance", "cyber"} <= set(mine)
    ha, _ = _login("asha")
    assert client.get(f"/api/learners/{lid}/hub", headers=ha).status_code == 403
    assert client.get(f"/api/learners/{lid}/tracks/nope", headers=h).status_code == 404


def test_notes_videos_sandbox():
    n = client.get("/api/skills/S69/notes").json()
    assert n["ideas"] and n["practice"] and n["on_job"]
    assert all("answer" in q for q in n["practice"])
    assert client.get("/api/skills/S74/notes").json()["health"] is True
    v = client.get("/api/skills/S01/videos?lang=hi").json()
    assert v["searches"][0]["label"] == "Hindi" and all(s["url"].startswith("https://www.youtube.com/") for s in v["searches"])
    sb = client.get("/api/tracks/health/sandbox").json()
    assert sb["sims"] and sb["interview_roles"] and sb["cases"]
    assert client.get("/api/tracks/finance/sandbox").json()["canvas"] == ["emi", "npv"]
    assert client.get("/api/skills/S999/notes").status_code == 404


def test_sandbox_case_question_is_just_that_task():
    h, lid = _new("caseuser", "J24")
    s = client.post("/api/assess/start", json={"learner_id": lid, "role_id": "J24", "lang": "en", "task": "P23"}, headers=h).json()
    assert s["item"] is None
    assert [t["task_id"] for t in client.get(f"/api/assess/{s['session_id']}/tasks", headers=h).json()] == ["P23"]
    assert client.post("/api/assess/start", json={"learner_id": lid, "role_id": "J24", "lang": "en", "task": "PX"}, headers=h).status_code == 404


def test_sort_and_slider_sims():
    """Drag-and-drop: every card has one bucket, ids are fresh and the key matches the cards.
    Slider: the answer sits inside the range, on the step grid, and is accepted within tolerance only."""
    bank = items.all_items()
    for iid in simitems.SORT:
        for seed in range(30):
            pub, key = items.present(bank[iid], "en", random.Random(seed))
            ids = [c["id"] for c in pub["cards"]]
            assert len(set(ids)) == len(ids) >= 6
            pairs = dict(p.split(":") for p in key.split(","))
            assert sorted(pairs) == sorted(ids) and key.split(",") == sorted(key.split(","))
            assert all(0 <= int(b) < len(pub["buckets"]) for b in pairs.values())
            assert items.check(key, key) and not items.check(key.replace(":0", ":9", 1) if ":0" in key else key.replace(":1", ":9", 1), key)
        lab = simitems._labflags(random.Random(5))
        for text, band in lab:  # the bucket agrees with the printed value and range
            v = float(text.split(": ")[1].split(" ")[0]); lo, hi = [float(x) for x in text.split("range ")[1].rstrip(")").split(" to ")]
            assert band == (0 if v < lo else 2 if v > hi else 1)
    for iid, spec in simitems.SLIDER.items():
        lo, hi, step = spec[6], spec[7], spec[8]
        tol = simitems.tolerance(iid)
        for seed in range(40):
            pub, key = items.present(bank[iid], "en", random.Random(seed))
            k = float(key)
            assert lo < k <= hi and abs(k / step - round(k / step)) < 1e-6
            assert items.check(key, key, tol) and not items.check(str(k + 2 * step + tol[0]), key, tol)
