"""P3 tests: gap map, roadmap, credential verify (server + browser verifier)."""
import copy
import json
import shutil
import subprocess
from pathlib import Path

import pytest
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from fastapi.testclient import TestClient

from app import credential as C
from app import data, db, gap, main

client = TestClient(main.app)
ROOT = Path(__file__).resolve().parents[2]


def setup_module():
    db.init_db()


# ------------------------------------------------------------------ helpers
def _learner(name="Asha", lang="kn", role="J04", evidence=None):
    lid = client.post("/api/learners", json={"display_name": name, "lang": lang, "target_role": role,
                                             "weekly_hours": 3, "connectivity": "patchy"}).json()["learner_id"]
    with db.conn() as c:
        for sid, lvl in (evidence or {}).items():
            c.execute("INSERT INTO evidence(learner_id,skill_id,source,level,detail_json,created_at)"
                      " VALUES(?,?,?,?,?,?)", (lid, sid, "items", lvl, db.dumps({"text": "test"}), db.now()))
    return lid


def _all_items(rm):
    return [it for w in rm["weeks"] for it in w["items"]]


def _resign(cred):
    """Sign with the real issuer key after an edit, so only the non-signature checks can fail."""
    body = {k: v for k, v in cred.items() if k != "proof"}
    cred["proof"]["proofValue"] = C.b64u(C._key().sign(C.canonical(body)))
    return cred


# ------------------------------------------------------------------ gap
def test_gap_prereqs_transitive_and_ordered():
    g = gap.compute({}, "J04")  # S30 needs S09 needs S01; S07 needs S01
    ids = [r["skill_id"] for r in g["rows"]]
    s01 = next(r for r in g["rows"] if r["skill_id"] == "S01")
    assert s01["need"] == 1 and set(s01["prereq_of"]) == {"S09", "S30", "S07"}
    for sid in ids:  # every skill comes after all of its prerequisites that are listed
        for p in data.skills()[sid]["prereqs"]:
            if p in ids:
                assert ids.index(p) < ids.index(sid), (p, sid)


def test_gap_unassessed_vs_gap_vs_met():
    rows = {r["skill_id"]: r for r in gap.compute({"S09": 0, "S16": 2, "S01": 2}, "J04")["rows"]}
    assert rows["S09"]["status"] == "gap"          # tested, scored 0
    assert rows["S31"]["status"] == "unassessed"   # never tested
    assert rows["S16"]["status"] == "met"
    assert "S01" not in rows                       # prerequisite already covered, no row
    assert gap.compute({"S09": 2, "S30": 2, "S31": 3, "S16": 2, "S07": 1}, "J04")["ready_pct"] == 100


# ------------------------------------------------------------------ roadmap
def test_roadmap_patchy_kannada_learner():
    g = gap.compute({"S09": 1, "S16": 2}, "J04")
    rm = gap.roadmap(g, "kn", 3, "patchy")
    items = _all_items(rm)
    res = {r["resource_id"]: r for r in data.resources()}
    assert items
    for it in items:
        assert it["language"] in ("Kannada", "English"), it   # never a third language
        if it["resource_id"] in res and it["data_use"] != "low":
            # medium data only allowed when no low data Kannada/English resource fits this step
            assert not any(r["skill_id"] == it["skill_id"] and r["data_use"] == "low"
                           and r["language"] in ("Kannada", "English")
                           and r["resource_id"] not in {i["resource_id"] for i in items}
                           for r in data.resources()), it
            assert "download on Wi-Fi" in it["why"]
    for w in rm["weeks"]:
        assert w["minutes"] <= 180 or len(w["items"]) == 1
        assert w["checkpoint"]


def test_roadmap_unassessed_starts_with_check_and_respects_order():
    g = gap.compute({}, "J04")
    items = _all_items(gap.roadmap(g, "en", 6, "stable"))
    first_step = {}
    for i, it in enumerate(items):
        first_step.setdefault(it["skill_id"], (i, it))
    for sid, (_, it) in first_step.items():
        assert it["resource_id"] == f"check:{sid}"
    order = [s for s, _ in sorted(first_step.items(), key=lambda kv: kv[1][0])]
    assert order.index("S01") < order.index("S09") < order.index("S30")


def test_roadmap_climbs_levels_and_proves_each_skill():
    g = gap.compute({"S31": 0}, "J04")
    rm = gap.roadmap(g, "hi", 4, "stable")
    res = {r["resource_id"]: r for r in data.resources()}
    s31 = [it for it in _all_items(rm) if it["skill_id"] == "S31"]
    reached = 0
    for it in s31:
        lvl = res[it["resource_id"]]["teaches_up_to_level"] if it["resource_id"] in res else reached + 1
        assert lvl > reached          # every step moves the learner up
        reached = min(lvl, 3)
    assert reached == 3
    text = " ".join(w["checkpoint"] for w in rm["weeks"])
    for r in g["rows"]:
        if r["status"] != "met":
            assert r["skill"] in text


def test_roadmap_api_shape():
    lid = _learner(evidence={"S09": 1})
    rm = client.get(f"/api/learners/{lid}/roadmap").json()
    base = {"resource_id", "title", "skill_id", "minutes", "language", "data_use", "why"}
    extra = {"url", "provider", "kind", "note", "level", "done", "requested_by"}  # main: catalogue links, ticks, recruiter asks
    assert rm["weeks"] and all(base <= set(it) <= base | extra for it in _all_items(rm))


# ------------------------------------------------------------------ credential
@pytest.fixture
def cred():
    lid = _learner(name="ಆಶಾ", evidence={"S09": 2, "S16": 3})
    client.post(f"/api/learners/{lid}/credential")
    return client.post(f"/api/learners/{lid}/credential").json()  # second one has a chain link


def _fails(c, check):
    r = C.verify(c)
    bad = {x["name"] for x in r["checks"] if not x["ok"]}
    assert not r["valid"] and check in bad, r
    return bad


def test_credential_valid_and_chained(cred):
    r = C.verify(cred)
    assert r["valid"], r
    # P3's five checks, plus main's expiry, status and evidence store checks before the chain
    assert [c["name"] for c in r["checks"]] == ["schema", "no_identity", "issuer", "signature",
                                                "expiry", "status", "evidence", "chain"]
    text = json.dumps(cred).lower()
    assert not any(w in text for w in ("college", "marks", "gender", "tier"))


def test_tamper_level(cred):
    cred["credentialSubject"]["skills"][0]["level"] ^= 1
    assert _fails(cred, "signature") == {"signature"}


def test_tamper_name(cred):
    cred["credentialSubject"]["displayName"] = "Kunal"
    _fails(cred, "signature")


def test_added_college_field_is_caught_even_if_signed(cred):
    cred["credentialSubject"]["college_tier"] = "Tier 1"
    assert _fails(_resign(cred), "no_identity") == {"no_identity"}


def test_float_level_rejected(cred):
    cred["credentialSubject"]["skills"][0]["level"] = 2.5
    assert _fails(_resign(cred), "schema") == {"schema"}


def test_swapped_key(cred):
    k = Ed25519PrivateKey.generate()
    pk = C.b64u(k.public_key().public_bytes(serialization.Encoding.Raw, serialization.PublicFormat.Raw))
    cred["issuer"]["id"] = cred["proof"]["verificationMethod"] = C.issuer_id_for(pk)
    body = {x: v for x, v in cred.items() if x != "proof"}
    cred["proof"].update(publicKey=pk, proofValue=C.b64u(k.sign(C.canonical(body))))
    assert _fails(cred, "issuer") == {"issuer"}   # signature itself is fine, signer is unknown


def test_broken_chain(cred):
    cred["previousCredential"] = "sha256:" + "0" * 64
    assert _fails(_resign(cred), "chain") == {"chain"}


def test_chain_to_someone_else(cred):
    other = _learner(name="Imran", evidence={"S01": 2})
    other_cred = client.post(f"/api/learners/{other}/credential").json()
    cred["previousCredential"] = C._hash(other_cred)
    bad = _fails(_resign(cred), "chain")
    assert bad == {"chain"}


def test_garbage_input():
    assert not C.verify({})["valid"]
    assert not C.verify({"proof": "x"})["valid"]
    assert not client.post("/api/verify", json={"credential": {"proof": {"publicKey": 5}}}).json()["valid"]


# ------------------------------------------------------------------ browser verifier under Node
NODE = shutil.which("node")


def _node_verify(c, tmp_path, trusted):
    f = tmp_path / "cred.json"
    f.write_text(json.dumps(c, ensure_ascii=False), encoding="utf-8")
    out = subprocess.run([NODE, str(Path(__file__).with_name("verify_cross.mjs")),
                          str(ROOT / "frontend" / "src" / "lib" / "verify.js"), str(f), trusted],
                         capture_output=True, text=True, encoding="utf-8", timeout=30)
    assert out.returncode == 0, out.stderr
    return json.loads(out.stdout)


@pytest.mark.skipif(not NODE, reason="node not installed")
def test_browser_verifier_matches_server(cred, tmp_path):
    key = C.issuer()["public_key_b64"]
    ok = _node_verify(cred, tmp_path, key)
    assert ok["ok"] is True, ok                    # Kannada name: canonical JSON matches in JS and Python
    bad = copy.deepcopy(cred)
    bad["credentialSubject"]["skills"][0]["level"] ^= 1
    assert _node_verify(bad, tmp_path, key)["ok"] is False
    leak = _resign(copy.deepcopy(cred))
    leak["credentialSubject"]["gender"] = "F"
    leak = _resign(leak)
    r = _node_verify(leak, tmp_path, key)
    assert r["ok"] is False and "Forbidden field" in r["detail"]
    assert _node_verify(cred, tmp_path, "AAAA")["ok"] is False   # untrusted issuer key
