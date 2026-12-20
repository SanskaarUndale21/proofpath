"""Routes for reading a resume, the learner's review, and "verify my resume" (claims-aware adaptive check).

  POST /api/learners/{lid}/resume/parse     any file (PDF, DOCX, image, text) or pasted text -> structured resume, not saved
  POST /api/learners/{lid}/resume/confirm   the reviewed resume and claims -> saved; GitHub repos and links checked
  GET  /api/learners/{lid}/claims/verified  every claim: confirmed / below claim / partly / not tested, evidence, next steps
  POST /api/assess/claims/start             one adaptive session over the claim set (job must-haves first)
  GET  /api/assess/{sid}/claims             per-claim decisions of a claims session
Logic lives in resume_parse.py, claims.py and assess.py.
"""
import base64
import re

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from . import assess, auth, claims, data, items, resume_parse

router = APIRouter(prefix="/api")
learner = auth.require("learner")


def _mine(lid, u):
    if u.get("learner_id") != lid:
        raise HTTPException(403, "not your profile")


def _call(fn, *a, **kw):
    try:
        return fn(*a, **kw)
    except KeyError as e:
        raise HTTPException(404, str(e).strip("'"))
    except PermissionError as e:
        raise HTTPException(403, str(e))
    except (ValueError, RuntimeError) as e:
        raise HTTPException(400, str(e))


class ParseIn(BaseModel):
    file_b64: str | None = Field(None, max_length=8_000_000)
    filename: str = Field("resume", max_length=200)
    mime: str = Field("", max_length=100)
    text: str | None = Field(None, max_length=40000)


@router.post("/learners/{lid}/resume/parse")
def parse(lid: str, b: ParseIn, u=Depends(learner)):
    """Read the file into a structured resume for the review screen. Nothing is saved until confirm."""
    _mine(lid, u)
    if b.file_b64:
        try:
            raw = base64.b64decode(b.file_b64)
        except Exception:
            raise HTTPException(400, "Could not read that file.")
        if len(raw) > 6_000_000:
            raise HTTPException(400, "File too big. Keep it under 6 MB.")
        out = _call(resume_parse.parse_file, raw, b.filename, b.mime)
    elif b.text and len(b.text.strip()) >= 30:
        out = resume_parse.parse_text(b.text)
        out["text"] = resume_parse._norm(b.text)[:30000]
        out["meta"] = {"method": "pasted", "pages": 1, "quality": resume_parse._quality(b.text), "warnings": []}
    else:
        raise HTTPException(400, "Upload a resume file or paste at least a few lines.")
    out["plan"] = resume_parse.verify_plan(out)
    out["levels"] = resume_parse.LEVEL_NAMES
    return out


class ClaimIn(BaseModel):
    skill_id: str
    claimed_level: int = Field(2, ge=1, le=4)


class ConfirmIn(BaseModel):
    text: str = Field("", max_length=40000)
    parsed: dict
    claims: list[ClaimIn] = Field(default_factory=list, max_length=80)


@router.post("/learners/{lid}/resume/confirm")
def confirm(lid: str, b: ConfirmIn, u=Depends(learner)):
    """Save the reviewed resume. Each kept skill becomes a claim at the level the learner set; GitHub repos and project
    or certificate links are checked right away (as the old one-step upload did)."""
    _mine(lid, u)
    sk = data.skills()
    rows = [c.model_dump() for c in b.claims if c.skill_id in sk]
    seen, kept = set(), []
    for c in rows:
        if c["skill_id"] not in seen:
            seen.add(c["skill_id"])
            kept.append(c)
    text = b.text or ""
    if len(text.strip()) < 30:   # photo or scan read online: keep the structured part as text for recruiters
        p = b.parsed
        text = "\n".join([p.get("headline") or "", p.get("summary") or ""] + [f"{e.get('role', '')} {e.get('org', '')}" for e in p.get("experience", [])]
                         + [x.get("title", "") for x in p.get("projects", [])] + [sk[c["skill_id"]]["name"] for c in kept])
    cl = claims.save_resume(lid, text, parsed=b.parsed, claims=kept)
    projects, errors = [], []
    for r in cl["repos"][:4]:
        try:
            projects.append(claims.add_project(lid, "https://github.com/" + r, cl.get("github_user")))
        except Exception as e:
            errors.append(f"{r}: {e}")
    skip = re.compile(r"linkedin\.com/in/|github\.com/[^/]+/?$|twitter\.com|x\.com|instagram\.com|facebook\.com|mailto:", re.I)
    for link in [l for l in cl.get("links", []) if not skip.search(l)][:4]:
        try:
            projects.append(claims.add_project(lid, link))
        except Exception as e:
            errors.append(f"{link}: {e}")
    return {"claims": cl["claims"], "status": claims.claims_status(lid), "projects": projects, "errors": errors}


@router.get("/learners/{lid}/claims/verified")
def verified(lid: str, job_id: str | None = None, app_id: str | None = None, u=Depends(learner)):
    _mine(lid, u)
    return _call(claims.verified, lid, job_id, app_id)


class ClaimsStart(BaseModel):
    lang: str = "en"
    skills: list[str] | None = None     # "Prove it now": just these claims
    job_id: str | None = None
    app_id: str | None = None


@router.post("/assess/claims/start")
def claims_start(b: ClaimsStart, u=Depends(learner)):
    """One adaptive session over the claim set: job must-haves, then the job's other skills, then other claims;
    starting difficulty from the claimed level; early stop once each claim is settled. The job's own skills and levels
    are used when started from a job or an application; questions in the learner's language."""
    from . import db
    lid = u["learner_id"]
    with db.conn() as c:
        L = c.execute("SELECT target_role FROM learners WHERE id=?", (lid,)).fetchone()
    role = (L["target_role"] if L else None) or next(iter(data.roles()))
    lang = b.lang if b.lang in items.LANGS else "en"
    return _call(assess.start, lid, role, lang, b.skills, None, False, None, True, b.job_id, b.app_id)


@router.get("/assess/{sid}/claims")
def claims_result(sid: str, u=Depends(learner)):
    row, state = _call(assess.session, sid)
    if row["learner_id"] != u["learner_id"]:
        raise HTTPException(403, "not your session")
    if state.get("mode") != "claims":
        raise HTTPException(400, "not a claims session")
    return {"skills": claims.session_result(state), "job": state.get("job"), "done": row["status"] == "done",
            "verified": claims.verified(row["learner_id"], (state.get("job") or {}).get("id"))}
