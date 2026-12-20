"""Credential sharing: an opt-in public profile at /p/{handle-or-slug}, LinkedIn add-to-profile link and the data for a
PDF certificate with a QR code.

Nothing is public until the learner turns sharing on. Then only the parts they chose are shown: name (or "A ProofPath
learner"), target role, skills from the latest signed credential with their evidence levels, and the credential summary
with its verify code. Never shown: email, phone, college, marks, face data, interview words, resume text.
"""
import os
import re
from datetime import datetime
from urllib.parse import urlencode

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from . import auth, config, credential, data, db

router = APIRouter(prefix="/api")

SHOW = ("name", "role", "skills", "evidence", "credential")
LEVELS = {1: "Basic", 2: "Working", 3: "Strong", 4: "Expert"}
SOURCES = {"items": "Adaptive challenge", "task": "Challenge task", "interview": "AI interview", "sandbox": "Job simulation",
           "interactive": "Live lab", "technical": "Technical round", "project": "Project defense", "seed": "Challenge history",
           "field": "Field task", "sim": "Simulation", "claims": "Checked resume claim", "certificate": "Verified certificate"}


def _public():
    return (os.getenv("PUBLIC_URL") or config.PUBLIC_URL or "http://localhost:5173").rstrip("/")


_ready = set()


def ensure():
    key = (db.is_pg(), str(config.DATABASE_URL or config.DB_PATH))
    if key in _ready:
        return
    with db.conn() as c:
        c.execute("CREATE TABLE IF NOT EXISTS share_profiles(learner_id TEXT PRIMARY KEY, slug TEXT UNIQUE, enabled INT DEFAULT 0, "
                  "show_json TEXT, headline TEXT, updated_at TEXT)")
    _ready.add(key)


def _handle(lid):
    with db.conn() as c:
        r = c.execute("SELECT handle FROM users WHERE learner_id=? ORDER BY created_at", (lid,)).fetchone()
    return r["handle"] if r else lid.lower()


def settings(lid):
    ensure()
    with db.conn() as c:
        r = c.execute("SELECT * FROM share_profiles WHERE learner_id=?", (lid,)).fetchone()
    slug = (r["slug"] if r else None) or _handle(lid)
    show = {k: k != "name" for k in SHOW}
    if r:
        show.update(db.loads(r["show_json"]) or {})
    return {"enabled": bool(r and r["enabled"]), "slug": slug, "show": show, "headline": (r["headline"] if r else "") or "",
            "url": f"{_public()}/p/{slug}"}


def save(lid, b):
    ensure()
    cur = settings(lid)
    slug = (b.get("slug") or cur["slug"]).strip().lower()
    if not re.fullmatch(r"[a-z0-9][a-z0-9._-]{2,29}", slug):
        raise ValueError("Use 3 to 30 letters, numbers, dots, dashes or underscores")
    with db.conn() as c:
        taken = c.execute("SELECT learner_id FROM share_profiles WHERE slug=? AND learner_id<>?", (slug, lid)).fetchone()
        other = c.execute("SELECT learner_id FROM users WHERE handle=? AND (learner_id IS NULL OR learner_id<>?)", (slug, lid)).fetchone()
    if taken or other:
        raise ValueError("This link name is taken")
    show = {**cur["show"], **{k: bool(v) for k, v in (b.get("show") or {}).items() if k in SHOW}}
    head = (b.get("headline") if b.get("headline") is not None else cur["headline"]).strip()[:120]
    en = bool(b["enabled"]) if "enabled" in b else cur["enabled"]
    with db.conn() as c:
        c.execute("DELETE FROM share_profiles WHERE learner_id=?", (lid,))
        c.execute("INSERT INTO share_profiles(learner_id,slug,enabled,show_json,headline,updated_at) VALUES(?,?,?,?,?,?)",
                  (lid, slug, 1 if en else 0, db.dumps(show), head, db.now()))
    return settings(lid)


def _resolve(ref):
    ensure()
    ref = (ref or "").strip().lower()
    with db.conn() as c:
        r = c.execute("SELECT learner_id FROM share_profiles WHERE slug=?", (ref,)).fetchone()
        if not r:
            r = c.execute("SELECT learner_id FROM users WHERE handle=? AND role='learner'", (ref,)).fetchone()
    return r["learner_id"] if r and r["learner_id"] else None


def linkedin_url(cred, role_title, verify_url, code):
    """LinkedIn 'Add licence or certification' prefill (https://addtoprofile.linkedin.com)."""
    vf = cred.get("validFrom") or ""
    vu = cred.get("validUntil") or ""
    q = {"startTask": "CERTIFICATION_NAME", "name": f"{role_title} skills credential (ProofPath)", "certUrl": verify_url, "certId": code}
    org_id = os.getenv("LINKEDIN_ORG_ID", "").strip()
    if org_id:
        q["organizationId"] = org_id
    else:
        q["organizationName"] = "ProofPath"
    if len(vf) >= 7:
        q["issueYear"], q["issueMonth"] = vf[:4], str(int(vf[5:7]))
    if len(vu) >= 7:
        q["expirationYear"], q["expirationMonth"] = vu[:4], str(int(vu[5:7]))
    return "https://www.linkedin.com/profile/add?" + urlencode(q)


def _evidence(cid, skill_ids):
    ev = credential.evidence(cid) or {}
    out = {}
    for sid in skill_ids:
        why = ev.get(sid) or []
        seen = []
        for w in why:
            lab = SOURCES.get(w.get("source"), "Other proof")
            if lab not in [s["label"] for s in seen]:
                seen.append({"label": lab, "level": w.get("level"), "at": (w.get("at") or "")[:10]})
        out[sid] = seen
    return out


def profile(lid, force=False):
    """The public view. force=True builds the preview for the owner even while sharing is off."""
    st = settings(lid)
    if not st["enabled"] and not force:
        return None
    show = st["show"]
    with db.conn() as c:
        L = c.execute("SELECT display_name, target_role FROM learners WHERE id=?", (lid,)).fetchone()
    if not L:
        return None
    role = data.roles().get(L["target_role"]) or {}
    cid = credential.latest_id(lid)
    cred = credential.get(cid) if cid else None
    out = {"slug": st["slug"], "url": st["url"], "headline": st["headline"],
           "name": L["display_name"] if show["name"] else None, "role": role.get("title") if show["role"] else None,
           "show": show, "skills": [], "credential": None, "linkedin": None, "enabled": st["enabled"]}
    if not cred:
        return out
    subj = cred["credentialSubject"]
    skills = sorted(subj.get("skills") or [], key=lambda s: (-s["level"], s["skill"]))
    if show["skills"]:
        ev = _evidence(cid, [s["skill_id"] for s in skills]) if show["evidence"] else {}
        out["skills"] = [{"skill_id": s["skill_id"], "skill": s["skill"], "level": s["level"], "level_label": LEVELS.get(s["level"], ""),
                          "confidence": s.get("confidence"), "evidence": ev.get(s["skill_id"], []) if show["evidence"] else None}
                         for s in skills]
    if show["credential"]:
        code = credential.code_for(cid)
        vurl = f"{_public()}/verify?code={code}"
        chk = credential.verify(cred)
        rf = subj.get("roleFit") or {}
        out["credential"] = {"id": cred["id"], "issued": cred.get("validFrom"), "valid_until": cred.get("validUntil"),
                             "issuer": (cred.get("issuer") or {}).get("name"), "code": code, "verify_url": vurl,
                             "valid": bool(chk.get("valid")), "checks": [{"name": x["name"], "ok": x["ok"]} for x in chk.get("checks", [])],
                             "role_fit": {"met": rf.get("met"), "required": rf.get("required")}, "skills": len(skills)}
        out["linkedin"] = linkedin_url(cred, role.get("title") or "Skills", vurl, code)
    n = len(skills)
    who = out["name"] or "A ProofPath learner"
    out["og"] = {"title": f"{who}: {n} proven skill{'s' if n != 1 else ''}" + (f" for {out['role']}" if out["role"] else ""),
                 "description": ("Skills proven by challenges, interviews and projects, in a signed credential anyone can verify. "
                                 + ", ".join(f"{s['skill']} {LEVELS.get(s['level'], '')}".strip() for s in skills[:4]))[:200]}
    return out


class ShareIn(BaseModel):
    enabled: bool | None = None
    slug: str | None = Field(default=None, max_length=30)
    headline: str | None = Field(default=None, max_length=120)
    show: dict[str, bool] = {}


@router.get("/share/me")
def share_me(u=Depends(auth.require("learner"))):
    return {"settings": settings(u["learner_id"]), "preview": profile(u["learner_id"], force=True)}


@router.put("/share/me")
def share_put(b: ShareIn, u=Depends(auth.require("learner"))):
    try:
        s = save(u["learner_id"], b.model_dump(exclude_none=True))
    except ValueError as e:
        raise HTTPException(400, str(e))
    return {"settings": s, "preview": profile(u["learner_id"], force=True)}


@router.get("/public/p/{ref}")
def public_profile(ref: str):
    lid = _resolve(ref)
    p = profile(lid) if lid else None
    if not p:
        raise HTTPException(404, "This profile is not shared")
    p.pop("enabled", None)
    return p
