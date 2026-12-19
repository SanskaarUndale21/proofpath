"""Tamper-resistant skill credential: canonical JSON + Ed25519 + hash chain. Owner: P3.

Canonical JSON = json.dumps(sort_keys=True, separators=(",", ":"), ensure_ascii=False), UTF-8.
Signature covers the credential WITHOUT the "proof" field. No floats in signed payload
(JS and Python print floats differently), so levels are ints and dates are strings.
"""
import base64
import hashlib
import json
import uuid
from datetime import datetime, timedelta

from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey, Ed25519PublicKey

from . import config, data, db

_KEY = None


def b64u(b: bytes) -> str:
    return base64.urlsafe_b64encode(b).rstrip(b"=").decode()


def unb64u(s: str) -> bytes:
    return base64.urlsafe_b64decode(s + "=" * (-len(s) % 4))


def canonical(obj) -> bytes:
    return json.dumps(obj, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()


def _key() -> Ed25519PrivateKey:
    global _KEY
    if _KEY:
        return _KEY
    if config.ISSUER_KEY_PEM:
        _KEY = serialization.load_pem_private_key(config.ISSUER_KEY_PEM.replace("\\n", "\n").encode(), None)
        return _KEY
    path = config.KEYS_DIR / "issuer_ed25519.pem"
    if path.exists():
        _KEY = serialization.load_pem_private_key(path.read_bytes(), None)
    else:
        config.KEYS_DIR.mkdir(parents=True, exist_ok=True)
        _KEY = Ed25519PrivateKey.generate()
        path.write_bytes(_KEY.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8,
                                            serialization.NoEncryption()))
    return _KEY


def public_key_raw() -> bytes:
    return _key().public_key().public_bytes(serialization.Encoding.Raw, serialization.PublicFormat.Raw)


def issuer():
    pk = public_key_raw()
    return {"id": "did:proofpath:" + b64u(hashlib.sha256(pk).digest()[:16]),
            "name": config.ISSUER_NAME, "public_key_b64": b64u(pk)}


def _hash(cred) -> str:
    return "sha256:" + hashlib.sha256(canonical(cred)).hexdigest()


def issue(prof: dict, issued_at: str | None = None) -> dict:
    """prof: output of profile.build. Stores and returns signed credential."""
    lid = prof["learner_id"]
    with db.conn() as c:
        prev = c.execute("SELECT hash FROM credentials WHERE learner_id=? ORDER BY created_at DESC LIMIT 1",
                         (lid,)).fetchone()
    role = data.roles().get(prof["target_role"])
    lv = {s["skill_id"]: s["level"] for s in prof["skills"]}
    met = sum(lv.get(r["skill_id"], 0) >= r["min_level"] for r in role["required_skills"]) if role else 0
    iss = issuer()
    cred = {
        "@context": ["https://www.w3.org/ns/credentials/v2"],
        "type": ["VerifiableCredential", "SkillCredential"],
        "id": "urn:proofpath:cred:" + uuid.uuid4().hex,
        "issuer": {"id": iss["id"], "name": iss["name"]},
        "validFrom": issued_at or db.now(),
        "validUntil": _plus_year(issued_at or db.now()),
        "credentialSubject": {
            "id": "urn:proofpath:learner:" + hashlib.sha256(lid.encode()).hexdigest()[:16],
            "displayName": prof["display_name"],
            "skills": [{"skill_id": s["skill_id"], "skill": s["skill"], "level": s["level"],
                        "confidence": s["confidence"],
                        "evidence_hash": "sha256:" + hashlib.sha256(canonical(s["why"])).hexdigest()}
                       for s in prof["skills"] if s["level"] > 0],
            "roleFit": {"role_id": prof["target_role"], "met": met,
                        "required": len(role["required_skills"]) if role else 0},
        },
        "previousCredential": prev["hash"] if prev else None,
    }
    sig = _key().sign(canonical(cred))
    cred["proof"] = {"type": "Ed25519Signature2020", "verificationMethod": iss["id"],
                     "publicKey": iss["public_key_b64"], "proofValue": b64u(sig)}
    h = _hash(cred)
    snapshot = {s["skill_id"]: s["why"] for s in prof["skills"] if s["level"] > 0}
    with db.conn() as c:
        c.execute("INSERT INTO credentials(id,learner_id,hash,prev_hash,json,created_at,evidence_json) VALUES(?,?,?,?,?,?,?)",
                  (cred["id"], lid, h, cred["previousCredential"], db.dumps(cred), cred["validFrom"], db.dumps(snapshot)))
    return cred


def _plus_year(ts):
    d = datetime.strptime(ts[:19], "%Y-%m-%dT%H:%M:%S") + timedelta(days=365)
    return d.strftime("%Y-%m-%dT%H:%M:%SZ")


BANNED_WORDS = ("college", "marks", "gender", "tier")  # identity proxies never allowed in a credential


def issuer_id_for(public_key_b64: str) -> str:
    return "did:proofpath:" + b64u(hashlib.sha256(unb64u(public_key_b64)).digest()[:16])


def _shape_problems(cred) -> list[str]:
    """Structural check. Returns a list of problems (empty = OK). Mirrors verify.js checkShape()."""
    p = []
    if not isinstance(cred, dict):
        return ["credential is not a JSON object"]
    if "VerifiableCredential" not in (cred.get("type") or []):
        p.append("type must include VerifiableCredential")
    if not str(cred.get("id", "")).startswith("urn:proofpath:cred:"):
        p.append("id missing or not a ProofPath credential id")
    if not isinstance(cred.get("issuer"), dict) or not cred["issuer"].get("id"):
        p.append("issuer.id missing")
    if not isinstance(cred.get("validFrom"), str):
        p.append("validFrom missing")
    sub = cred.get("credentialSubject")
    if not isinstance(sub, dict) or not str(sub.get("id", "")).startswith("urn:proofpath:learner:"):
        p.append("credentialSubject.id missing")
        sub = {}
    skills = sub.get("skills")
    if not isinstance(skills, list):
        p.append("credentialSubject.skills must be a list")
        skills = []
    for s in skills:
        lvl = s.get("level") if isinstance(s, dict) else None
        if not isinstance(s, dict) or not s.get("skill_id") or type(lvl) is not int or not 0 <= lvl <= 4:
            p.append(f"bad skill entry {s!r:.60}: needs skill_id and integer level 0 to 4")
    proof = cred.get("proof")
    if not isinstance(proof, dict) or not all(isinstance(proof.get(k), str)
                                              for k in ("publicKey", "proofValue", "verificationMethod")):
        p.append("proof needs publicKey, proofValue and verificationMethod")
    return p


def _banned_keys(obj, path="") -> list[str]:
    """Paths of any key that looks like college, marks, gender or college tier."""
    out = []
    if isinstance(obj, dict):
        for k, v in obj.items():
            here = f"{path}.{k}" if path else str(k)
            if any(w in str(k).lower() for w in BANNED_WORDS):
                out.append(here)
            out += _banned_keys(v, here)
    elif isinstance(obj, list):
        for i, v in enumerate(obj):
            out += _banned_keys(v, f"{path}[{i}]")
    return out


def verify(cred: dict) -> dict:
    """Checks: schema, no_identity, issuer, signature, then expiry (if validUntil), status and evidence
    (if the credential is in our store), chain (only if previousCredential is set)."""
    checks = []
    shape = _shape_problems(cred)
    checks.append({"name": "schema", "ok": not shape,
                   "detail": "All required fields present, levels are whole numbers 0 to 4" if not shape
                   else "; ".join(shape[:3])})
    if not isinstance(cred, dict):
        return {"valid": False, "checks": checks}
    banned = _banned_keys(cred)
    checks.append({"name": "no_identity", "ok": not banned,
                   "detail": "No college, marks or gender inside" if not banned
                   else "Forbidden field: " + ", ".join(banned[:3])})

    sub = cred.get("credentialSubject") if isinstance(cred.get("credentialSubject"), dict) else {}
    skills = [s for s in sub.get("skills") if isinstance(s, dict)] if isinstance(sub.get("skills"), list) else []
    proof = cred.get("proof") if isinstance(cred.get("proof"), dict) else {}
    body = {k: v for k, v in cred.items() if k != "proof"}
    key_ok = proof.get("publicKey") == issuer()["public_key_b64"]
    try:
        expected_id = issuer_id_for(proof["publicKey"])
        ids_ok = (proof.get("verificationMethod") == expected_id
                  and (cred.get("issuer") or {}).get("id") == expected_id)
    except (KeyError, ValueError, TypeError, AttributeError):
        ids_ok = False
    checks.append({"name": "issuer", "ok": key_ok and ids_ok,
                   "detail": "Signed by the known ProofPath key" if key_ok and ids_ok
                   else ("Unknown signing key" if not key_ok else "Issuer id does not match the signing key")})
    try:
        Ed25519PublicKey.from_public_bytes(unb64u(proof["publicKey"])).verify(
            unb64u(proof["proofValue"]), canonical(body))
        checks.append({"name": "signature", "ok": True, "detail": "Content unchanged since signing"})
    except (InvalidSignature, KeyError, ValueError, TypeError, AttributeError):
        checks.append({"name": "signature", "ok": False, "detail": "Content was changed or signature is broken"})
    until = cred.get("validUntil")
    if isinstance(until, str) and until:
        live = until >= db.now()
        checks.append({"name": "expiry", "ok": live, "detail": f"Valid until {until[:10]}" if live else f"Expired on {until[:10]}"})
    row = None
    if isinstance(cred.get("id"), str):
        with db.conn() as c:
            row = c.execute("SELECT revoked, evidence_json FROM credentials WHERE id=?", (cred["id"],)).fetchone()
    if row:
        checks.append({"name": "status", "ok": not row["revoked"],
                       "detail": "Not revoked" if not row["revoked"] else "Revoked by the holder or issuer"})
        snap = db.loads(row["evidence_json"])
        if snap:
            bad = [s.get("skill", s.get("skill_id")) for s in skills
                   if "sha256:" + hashlib.sha256(canonical(snap.get(s.get("skill_id"), []))).hexdigest() != s.get("evidence_hash")]
            checks.append({"name": "evidence", "ok": not bad,
                           "detail": "Evidence behind every level matches its fingerprint" if not bad
                           else "Evidence changed for: " + ", ".join(map(str, bad))})

    prev = cred.get("previousCredential")
    if prev:
        row = None
        if isinstance(prev, str):
            with db.conn() as c:
                row = c.execute("SELECT json FROM credentials WHERE hash=?", (prev,)).fetchone()
        if not row:
            ok, detail = False, "Previous credential not found"
        else:
            old = json.loads(row["json"])
            same = old["credentialSubject"]["id"] == sub.get("id")
            older = str(old["validFrom"]) <= str(cred.get("validFrom", ""))
            ok = same and older
            detail = (f"Links to an earlier credential from {old['validFrom'][:10]}" if ok
                      else "Previous credential belongs to someone else" if not same
                      else "Previous credential is dated after this one")
        checks.append({"name": "chain", "ok": ok, "detail": detail})
    return {"valid": all(c["ok"] for c in checks), "checks": checks}


def get(cid):
    with db.conn() as c:
        r = c.execute("SELECT json FROM credentials WHERE id=?", (cid,)).fetchone()
    return json.loads(r["json"]) if r else None


def list_for(lid):
    with db.conn() as c:
        rows = c.execute("SELECT json FROM credentials WHERE learner_id=? ORDER BY created_at", (lid,)).fetchall()
    return [json.loads(r["json"]) for r in rows]


def history(lid):
    return [{"at": c["validFrom"], "levels": {s["skill_id"]: s["level"] for s in c["credentialSubject"]["skills"]}}
            for c in list_for(lid)]


def evidence(cid):
    with db.conn() as c:
        r = c.execute("SELECT evidence_json FROM credentials WHERE id=?", (cid,)).fetchone()
    return db.loads(r["evidence_json"]) if r else None


def chain(cid):
    """Walk previousCredential links back: the learner's growth, oldest first."""
    out, cur = [], get(cid)
    while cur:
        out.append({"id": cur["id"], "at": cur["validFrom"],
                    "levels": {s["skill_id"]: s["level"] for s in cur["credentialSubject"]["skills"]}})
        prev = cur.get("previousCredential")
        if not prev:
            break
        with db.conn() as c:
            r = c.execute("SELECT json FROM credentials WHERE hash=?", (prev,)).fetchone()
        cur = json.loads(r["json"]) if r else None
    return out[::-1]


def revoke(cid, learner_id):
    with db.conn() as c:
        r = c.execute("SELECT learner_id FROM credentials WHERE id=?", (cid,)).fetchone()
        if not r or r["learner_id"] != learner_id:
            raise PermissionError("not your credential")
        c.execute("UPDATE credentials SET revoked=1 WHERE id=?", (cid,))
    return {"ok": True}


def latest_id(lid):
    with db.conn() as c:
        r = c.execute("SELECT id FROM credentials WHERE learner_id=? AND revoked=0 ORDER BY created_at DESC LIMIT 1",
                      (lid,)).fetchone()
    return r["id"] if r else None



def code_for(cred_id: str) -> str:
    """Short 9 digit verify code for a credential (one per credential, created on first ask).
    The code only points to the stored, signed credential: the checks still run on the signature."""
    import secrets
    with db.conn() as c:
        r = c.execute("SELECT code FROM cred_codes WHERE cred_id=?", (cred_id,)).fetchone()
        if r:
            return r["code"]
        if not c.execute("SELECT 1 FROM credentials WHERE id=?", (cred_id,)).fetchone():
            raise KeyError("credential not found")
        while True:
            code = str(secrets.randbelow(900_000_000) + 100_000_000)
            if not c.execute("SELECT 1 FROM cred_codes WHERE code=?", (code,)).fetchone():
                break
        c.execute("INSERT INTO cred_codes(code,cred_id,created_at) VALUES(?,?,?)", (code, cred_id, db.now()))
    return code


def by_code(code: str) -> dict:
    code = "".join(ch for ch in str(code) if ch.isdigit())
    with db.conn() as c:
        r = c.execute("SELECT k.cred_id, c.json FROM cred_codes k JOIN credentials c ON c.id=k.cred_id WHERE k.code=?",
                      (code,)).fetchone()
    if not r:
        raise KeyError("No credential has this code. Check the digits.")
    return db.loads(r["json"])
