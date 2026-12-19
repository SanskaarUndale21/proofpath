"""Loads the PS3 mock kit (fictional data) into plain python structures, then merges
the extra career fields from backend/content (kit first, then content; kit ids never change)."""
import csv
import json
import os
from functools import lru_cache
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
KIT = Path(os.environ.get("KIT_DIR", ROOT / "ps3_mock_kit" / "ps3_mock_kit"))
CONTENT = Path(os.environ.get("CONTENT_DIR", ROOT / "backend" / "content"))


def _csv(rel):
    with open(KIT / rel, encoding="utf-8", newline="") as f:
        return list(csv.DictReader(f))


def _json(rel):
    with open(KIT / rel, encoding="utf-8") as f:
        return json.load(f)


def _content_csv(name):
    p = CONTENT / name
    if not p.exists():
        return []
    with open(p, encoding="utf-8", newline="") as f:
        return list(csv.DictReader(f))


def _content_json(name, default):
    p = CONTENT / name
    if not p.exists():
        return default
    with open(p, encoding="utf-8") as f:
        return json.load(f)


@lru_cache
def skills():
    out = {}
    for r in _csv("skills/taxonomy.csv") + _content_csv("skills.csv"):
        out[r["skill_id"]] = {
            "id": r["skill_id"],
            "name": r["skill"],
            "category": r["category"],
            "prereqs": r["prerequisites"].split() if r["prerequisites"] else [],
            "aliases": [a.strip() for a in r["also_called"].split(";") if a.strip()],
        }
    return out


@lru_cache
def roles():
    return {r["role_id"]: r for r in _json("jobs/roles.json") + _content_json("roles.json", [])}


@lru_cache
def learners():
    return {l["learner_id"]: l for l in _json("learners/learners.json")}


@lru_cache
def past_attempts():
    return [
        {"learner_id": r["learner_id"], "item_id": r["item_id"],
         "correct": int(r["correct"]), "seconds": int(r["seconds_taken"])}
        for r in _csv("learners/past_attempts.csv")
    ]


@lru_cache
def item_bank():
    return {
        r["item_id"]: {
            "id": r["item_id"], "skill_id": r["skill_id"], "type": r["type"],
            "prompt": r["prompt"], "answer": r["answer_key"], "b": float(r["difficulty"]),
        }
        for r in _csv("items/item_bank.csv")
    }


@lru_cache
def prompts():
    return _json("answers/prompts.json")


@lru_cache
def sample_answers():
    return [
        {"id": r["answer_id"], "prompt_id": r["prompt_id"], "lang": r["language"],
         "human": int(r["human_score_0_to_4"]), "text": r["answer_text"]}
        for r in _csv("answers/sample_answers.csv")
    ]


@lru_cache
def resources():
    out = []
    for r in _csv("resources/free_resources.csv") + _content_csv("resources.csv"):
        r.setdefault("url", "")
        r["url"] = r["url"] or ""
        r["teaches_up_to_level"] = int(r["teaches_up_to_level"])
        r["minutes"] = int(r["minutes"])
        out.append(r)
    return out


@lru_cache
def recruiter_queries():
    return _json("employers/recruiter_queries.json")


@lru_cache
def probe_pairs():
    return _csv("fairness/probe_pairs.csv")


# ---------- career fields (content/) ----------
@lru_cache
def fields():
    """[{id, name, icon, description, categories, role_ids}], Software and IT first."""
    return _content_json("fields.json", [])


def field_of_role(role_id):
    return next((f for f in fields() if role_id in f["role_ids"]), None)


def field_skill_ids(field):
    """Skills whose category belongs to the field, in id order."""
    cats = set(field["categories"])
    return [sid for sid, s in skills().items() if s["category"] in cats]


@lru_cache
def content_tasks():
    """Open workplace tasks for the extra fields (prompt, rubric topic words, follow-ups)."""
    return _content_json("tasks.json", {})


@lru_cache
def content_mcq():
    return _content_json("mcq.json", [])
