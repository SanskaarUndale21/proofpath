"""Fairness and validity checks. Owner: P2.

1. probes(): same answer text with different name/college/language must get same score.
2. agreement(): our scorer vs human scores in answers/sample_answers.csv, by language.
3. dif(): item bias by college tier within ability bands (past_attempts.csv).
4. claimed_vs_proven(): claimed skills vs evidence (shows why claims are not proof).
"""
from collections import defaultdict

from . import data, scorer

PROMPT_OF_TEXT = {}  # answer text -> prompt id, from sample answers


def _prompt_for(text):
    if not PROMPT_OF_TEXT:
        for a in data.sample_answers():
            PROMPT_OF_TEXT[a["text"]] = a["prompt_id"]
    return PROMPT_OF_TEXT.get(text, "P1")


def probes(use_llm=False):
    sets = defaultdict(dict)
    for r in data.probe_pairs():
        # Only the TEXT goes to the scorer. Name/college/language are labels for the report.
        fn = scorer.score if use_llm else scorer.offline_score
        s = fn(_prompt_for(r["answer_text"]), r["answer_text"])["score"]
        sets[r["probe_set"]][f'{r["name"]} ({r["college_tier"]}, {r["home_language"]})'] = s
    return [{"set": k, "scores": v, "spread": max(v.values()) - min(v.values())}
            for k, v in sets.items()]


def agreement(use_llm=False):
    rows, by_lang = [], defaultdict(list)
    fn = scorer.score if use_llm else scorer.offline_score
    for a in data.sample_answers():
        s = fn(a["prompt_id"], a["text"], a["lang"])["score"]
        rows.append({"id": a["id"], "lang": a["lang"], "human": a["human"], "ours": s})
        by_lang[a["lang"]].append(s == a["human"])
    n = len(rows) or 1
    return {"n": len(rows),
            "exact": round(sum(r["human"] == r["ours"] for r in rows) / n, 2),
            "within_1": round(sum(abs(r["human"] - r["ours"]) <= 1 for r in rows) / n, 2),
            "by_lang_exact": {k: round(sum(v) / len(v), 2) for k, v in by_lang.items()},
            "rows": rows}


def dif():
    """TODO(P2): Mantel-Haenszel per item: group = college tier (Tier 1 vs Tier 3),
    strata = ability band from all other items. Flag |log OR| > 0.64 with n >= 20."""
    return []


def claimed_vs_proven():
    """TODO(P2): for seeded mock learners, % of claimed skills with proven level < 2."""
    return {}


def report():
    return {"probes": probes(), "agreement": agreement(), "dif": dif(),
            "claimed_vs_proven": claimed_vs_proven()}
