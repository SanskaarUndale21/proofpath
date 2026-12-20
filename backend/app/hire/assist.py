"""Help for posting a job: from a title and an optional pasted job description, suggest the role template and the skills
to screen for, so a busy recruiter does not start from a blank form.

POST /api/hire/jobs/suggest {title, description} ->
  {role_id, role_title, skills: [{skill_id, name, min_level, from: "role"|"text"}], found: [skill names seen in the text]}
Plain rules, no AI: words of the title matched against each role template's title (and, more weakly, its sample job
description); skill names and their aliases found in the title and description. A role is always returned (the job
needs one); skills the text names come first, then the role's own skills, at most 10.
"""
import re
from functools import lru_cache

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from .. import data
from . import core

router = APIRouter(prefix="/api/hire")

STOP = {"and", "or", "the", "a", "an", "of", "for", "in", "with", "to", "at", "on", "we", "you", "our", "is", "are", "be",
        "will", "job", "role", "work", "team", "good", "strong", "basic", "need", "needs", "must", "years", "year", "month",
        "months", "intern", "internship", "trainee", "junior", "senior", "fresher", "freshers", "associate", "executive"}
MAX_SKILLS = 10


def _words(s):
    return [w for w in re.findall(r"[a-z0-9+#.]+", (s or "").lower()) if len(w) > 1 and w not in STOP]


@lru_cache
def _skill_rx():
    """[(regex, skill id)] longest names first so 'machine learning basics' wins over 'machine learning'."""
    names = []
    for sid, s in data.skills().items():
        for n in [s["name"], *(s.get("aliases") or [])]:
            n = (n or "").strip().lower()
            if len(n) >= 2:
                names.append((n, sid))
    names.sort(key=lambda x: -len(x[0]))
    return [(re.compile(r"(?<![a-z0-9+#])" + re.escape(n) + r"(?![a-z0-9+#])", re.I), sid) for n, sid in names]


def skills_in(text):
    """Skill ids named in the text, in order of first mention, without overlaps."""
    t = (text or "")[:6000]
    hits, taken = [], []
    for rx, sid in _skill_rx():
        for m in rx.finditer(t):
            if any(a <= m.start() < b for a, b in taken):
                continue
            taken.append((m.start(), m.end()))
            hits.append((m.start(), sid))
    out = []
    for _, sid in sorted(hits):
        if sid not in out:
            out.append(sid)
    return out


def best_role(title, description, found):
    """The role template whose title shares the most words with the job title; ties and misses go to the role whose
    required skills overlap most with the skills found in the text."""
    roles = data.roles()
    tw, dw = set(_words(title)), set(_words(description))
    best, best_key = None, None
    for rid, r in roles.items():
        rw = set(_words(r["title"]))
        req = {s["skill_id"] for s in r["required_skills"]}
        key = (len(tw & rw) * 3 + len(dw & rw), len(req & set(found)), -len(req))
        if best_key is None or key > best_key:
            best, best_key = rid, key
    return best


class SuggestIn(BaseModel):
    title: str = Field(default="", max_length=200)
    description: str = Field(default="", max_length=8000)


def suggest(title, description):
    found = skills_in(f"{title}\n{description}")
    rid = best_role(title, description, found)
    role = data.roles()[rid]
    sk = data.skills()
    need = {s["skill_id"]: s["min_level"] for s in role["required_skills"]}
    out = [{"skill_id": s, "name": sk[s]["name"], "min_level": need.get(s, 2), "from": "text"} for s in found if s in sk]
    out += [{"skill_id": s, "name": sk[s]["name"], "min_level": lv, "from": "role"} for s, lv in need.items() if s not in found and s in sk]
    return {"role_id": rid, "role_title": role["title"], "skills": out[:MAX_SKILLS], "found": [sk[s]["name"] for s in found if s in sk]}


@router.post("/jobs/suggest")
def post_suggest(b: SuggestIn, cx=Depends(core.member)):
    return suggest(b.title, b.description)
