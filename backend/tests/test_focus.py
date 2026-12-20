"""Focus skill: the learner picks what to learn inside the active track, and can go back to automatic."""
from fastapi.testclient import TestClient

from app import data, main

client = TestClient(main.app)


def setup_module():
    client.__enter__()


def _new(handle, role="J01"):
    r = client.post("/api/auth/register", json={"role": "learner", "handle": handle, "pin": "4321",
                                                 "display_name": handle, "lang": "en", "target_role": role}).json()
    return {"Authorization": f"Bearer {r['token']}"}, r["user"]["learner_id"]


def test_focus_defaults_to_automatic():
    h, lid = _new("focus_a")
    f = client.get(f"/api/learners/{lid}/focus", headers=h).json()
    assert f["mode"] == "auto" and f["skill_id"] is None and f["track_id"]
    assert len(f["skills"]) >= 2 and all({"skill_id", "have", "need", "status"} <= set(s) for s in f["skills"])
    hub = client.get(f"/api/learners/{lid}/hub", headers=h).json()
    assert hub["continue"]["focus_mode"] == "auto" and hub["continue"]["skills"]


def test_set_focus_changes_next_step_and_pathway():
    h, lid = _new("focus_b")
    f = client.get(f"/api/learners/{lid}/focus", headers=h).json()
    auto_next = f["next"]
    pick = f["skills"][-1]["skill_id"]  # the last skill: never the automatic next gap
    r = client.put(f"/api/learners/{lid}/focus", json={"skill_id": pick}, headers=h)
    assert r.status_code == 200, r.text
    f2 = r.json()
    assert f2["mode"] == "manual" and f2["skill_id"] == pick
    assert f2["next"]["skill_id"] == pick and f2["next"]["focus"] is True
    assert auto_next is None or auto_next.get("skill_id") != pick or len(f["skills"]) == 1
    hub = client.get(f"/api/learners/{lid}/hub", headers=h).json()
    assert hub["continue"]["focus"] == pick and hub["continue"]["next"]["skill_id"] == pick
    p = client.get(f"/api/learners/{lid}/tracks/{f['track_id']}", headers=h).json()
    units = [u for u in p["units"] if u.get("skill_id")]
    assert p["focus"] == pick
    assert [u["skill_id"] for u in units if u["focus"]] == [pick]
    assert [u["skill_id"] for u in units if u["current"]] == [pick]
    # back to automatic
    f3 = client.put(f"/api/learners/{lid}/focus", json={"skill_id": None}, headers=h).json()
    assert f3["mode"] == "auto" and f3["skill_id"] is None


def test_focus_rejects_skill_outside_track_and_other_learners():
    h, lid = _new("focus_c")
    fid = client.get(f"/api/learners/{lid}/focus", headers=h).json()["track_id"]
    field = next(x for x in data.fields() if x["id"] == fid)
    other = next(s for s in data.skills() if s not in data.field_skill_ids(field)
                 and s not in {u["skill_id"] for u in client.get(f"/api/learners/{lid}/focus", headers=h).json()["skills"]})
    assert client.put(f"/api/learners/{lid}/focus", json={"skill_id": other}, headers=h).status_code == 400
    h2, _ = _new("focus_d")
    assert client.get(f"/api/learners/{lid}/focus", headers=h2).status_code == 403
    assert client.put(f"/api/learners/{lid}/focus", json={"skill_id": None}, headers=h2).status_code == 403


def _role_in_other_field(role):
    roles = data.roles()
    here = data.field_of_role(role)["id"]
    for f in data.fields():
        if f["id"] != here:
            for r in f["role_ids"]:
                if r in roles:
                    return f, r


def test_changing_job_resets_focus_outside_new_track():
    h, lid = _new("focus_e")
    f = client.get(f"/api/learners/{lid}/focus", headers=h).json()
    new_field, new_role = _role_in_other_field(f["role_id"])
    new_ids = {r["skill_id"] for r in __import__("app.gap", fromlist=["x"]).compute({}, new_role)["rows"]}
    pick = next((s["skill_id"] for s in f["skills"] if s["skill_id"] not in new_ids), None)
    assert pick, "need a skill that the other job does not use"
    client.put(f"/api/learners/{lid}/focus", json={"skill_id": pick}, headers=h)
    assert client.patch(f"/api/learners/{lid}", json={"target_role": new_role}, headers=h).status_code == 200
    f2 = client.get(f"/api/learners/{lid}/focus", headers=h).json()
    assert f2["track_id"] == new_field["id"] and f2["mode"] == "auto" and f2["skill_id"] is None


def test_switching_track_keeps_focus_only_when_still_valid():
    h, lid = _new("focus_f")
    f = client.get(f"/api/learners/{lid}/focus", headers=h).json()
    pick = f["skills"][0]["skill_id"]
    client.put(f"/api/learners/{lid}/focus", json={"skill_id": pick}, headers=h)
    # same job again: focus kept
    client.patch(f"/api/learners/{lid}", json={"target_role": f["role_id"]}, headers=h)
    assert client.get(f"/api/learners/{lid}/focus", headers=h).json()["skill_id"] == pick
    # switch to another track from the track page: focus reset if the skill is not there
    new_field, new_role = _role_in_other_field(f["role_id"])
    r = client.post(f"/api/learners/{lid}/tracks/{new_field['id']}/join", json={"role_id": new_role, "active": True}, headers=h)
    assert r.status_code == 200
    f2 = client.get(f"/api/learners/{lid}/focus", headers=h).json()
    assert f2["track_id"] == new_field["id"]
    assert f2["skill_id"] in (None, pick) and (f2["skill_id"] is None or pick in {s["skill_id"] for s in f2["skills"]})
