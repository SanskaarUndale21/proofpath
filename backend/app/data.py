"""Loads the PS3 mock kit (fictional data) into plain python structures."""
import csv
import json
import os
from functools import lru_cache
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
KIT = Path(os.environ.get("KIT_DIR", ROOT / "ps3_mock_kit" / "ps3_mock_kit"))


def _csv(rel):
    with open(KIT / rel, encoding="utf-8", newline="") as f:
        return list(csv.DictReader(f))


def _json(rel):
    with open(KIT / rel, encoding="utf-8") as f:
        return json.load(f)


@lru_cache
def skills():
    out = {}
    for r in _csv("skills/taxonomy.csv"):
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
    return {r["role_id"]: r for r in _json("jobs/roles.json")}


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
    for r in _csv("resources/free_resources.csv"):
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
