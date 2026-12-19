"""Tamper-resistant skill credential: canonical JSON + Ed25519 + hash chain. Owner: P3.

Canonical JSON = json.dumps(sort_keys=True, separators=(",", ":"), ensure_ascii=False), UTF-8.
Signature covers the credential WITHOUT the "proof" field. No floats in signed payload
(JS and Python print floats differently), so levels are ints and dates are strings.
"""
import base64
import hashlib
import json
import uuid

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
    with db.conn() as c:
        c.execute("INSERT INTO credentials(id,learner_id,hash,prev_hash,json,created_at) VALUES(?,?,?,?,?,?)",
                  (cred["id"], lid, h, cred["previousCredential"], db.dumps(cred), cred["validFrom"]))
    return cred


def verify(cred: dict) -> dict:
    checks = []
    proof = cred.get("proof") or {}
    body = {k: v for k, v in cred.items() if k != "proof"}
    trusted = proof.get("publicKey") == issuer()["public_key_b64"]
    checks.append({"name": "issuer", "ok": trusted,
                   "detail": "Signed by the known ProofPath key" if trusted else "Unknown signing key"})
    try:
        Ed25519PublicKey.from_public_bytes(unb64u(proof["publicKey"])).verify(
            unb64u(proof["proofValue"]), canonical(body))
        checks.append({"name": "signature", "ok": True, "detail": "Content unchanged since signing"})
    except (InvalidSignature, KeyError, ValueError):
        checks.append({"name": "signature", "ok": False, "detail": "Content was changed or signature is broken"})
    prev = cred.get("previousCredential")
    if prev:
        with db.conn() as c:
            found = c.execute("SELECT 1 FROM credentials WHERE hash=?", (prev,)).fetchone()
        checks.append({"name": "chain", "ok": bool(found),
                       "detail": "Links to an earlier credential" if found else "Previous credential not found"})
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
