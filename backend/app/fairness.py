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


def dif(reference=("Tier 1", "Tier 2"), focal=("Tier 3",), bands=3, min_n=20, min_group=10, flag_at=0.64):
    """Mantel-Haenszel DIF per item: does a focal-tier learner of the SAME ability do worse?

    Ability = share correct on all OTHER items, cut into `bands` strata. Per stratum we build a 2x2
    table (group x correct); the common odds ratio is sum(A*D/N) / sum(B*C/N). log OR near 0 means
    no bias. Flag |log OR| > flag_at only when the item has min_n answers and min_group in EACH group
    (Tier 1 alone has 14 learners, so Tier 1+2 are pooled against Tier 3). Smaller items are listed
    as reliable=false and never flagged. Positive log OR = reference group does better at equal ability.
    """
    learners = data.learners()
    tier = {k: v["college_tier"] for k, v in learners.items()}
    by_learner = defaultdict(dict)
    for r in data.past_attempts():
        by_learner[r["learner_id"]][r["item_id"]] = r["correct"]
    per_item = defaultdict(list)  # item -> [(group, correct, ability)]
    for lid, items in by_learner.items():
        if tier.get(lid) not in reference + focal:
            continue
        total, n = sum(items.values()), len(items)
        for item, ok in items.items():
            if n > 1:
                per_item[item].append(("ref" if tier[lid] in reference else "foc", ok, (total - ok) / (n - 1)))
    out = []
    for item, rows in sorted(per_item.items()):
        if len(rows) < min_n:
            continue
        ranked = sorted(r[2] for r in rows)
        cuts = [ranked[len(ranked) * i // bands] for i in range(1, bands)]
        strata = defaultdict(lambda: [0, 0, 0, 0])  # A ref right, B ref wrong, C focal right, D focal wrong
        for g, ok, ab in rows:
            k = sum(ab >= c for c in cuts)
            cell = (0 if ok else 1) + (0 if g == "ref" else 2)
            strata[k][cell] += 1
        num = den = 0.0
        for A, B, C, D in strata.values():
            N = A + B + C + D
            if N:
                num += A * D / N
                den += B * C / N
        if num == 0 or den == 0:
            continue  # not enough overlap to estimate
        import math
        lor = round(math.log(num / den), 2)
        n_ref = sum(1 for r in rows if r[0] == "ref")
        out.append({"item_id": item, "skill_id": data.item_bank()[item]["skill_id"],
                    "n": len(rows), "n_reference": n_ref, "n_focal": len(rows) - n_ref,
                    "log_odds_ratio": lor,
                    "reliable": min(n_ref, len(rows) - n_ref) >= min_group,
                    "flagged": min(n_ref, len(rows) - n_ref) >= min_group and abs(lor) > flag_at})
    out.sort(key=lambda r: -abs(r["log_odds_ratio"]))
    return out


def _abilities():
    """Ability per mock learner from ALL their past attempts (Rasch EAP)."""
    from . import irt
    bank = data.item_bank()
    per = defaultdict(list)
    for a in data.past_attempts():
        per[a["learner_id"]].append((bank[a["item_id"]]["b"], a["correct"]))
    return {lid: irt.eap(r)[0] for lid, r in per.items()}


def claimed_vs_proven():
    """Claims are not proof: compare claimed skills with levels proven on past attempts,
    and check whether marks or college tier predict measured ability."""
    from . import irt
    L = data.learners()
    bank = data.item_bank()
    per = defaultdict(lambda: defaultdict(list))
    for a in data.past_attempts():
        it = bank[a["item_id"]]
        per[a["learner_id"]][it["skill_id"]].append((it["b"], a["correct"]))
    claimed = proven = 0
    for lid, skills in per.items():
        for s, resp in skills.items():
            if s in L[lid]["claimed_skills"]:
                claimed += 1
                t, _ = irt.eap(resp)
                proven += irt.theta_to_level(t, sum(c for _, c in resp)) >= 2
    th = _abilities()
    xs = [L[l]["marks_percent"] for l in th]
    ys = [th[l] for l in th]
    mx, my = sum(xs) / len(xs), sum(ys) / len(ys)
    cov = sum((x - mx) * (y - my) for x, y in zip(xs, ys))
    r = cov / ((sum((x - mx) ** 2 for x in xs) * sum((y - my) ** 2 for y in ys)) ** 0.5 or 1)
    by_tier = defaultdict(list)
    for l in th:
        by_tier[L[l]["college_tier"]].append(th[l])
    return {"claimed_skill_checks": claimed, "claimed_and_proven_pct": round(100 * proven / max(claimed, 1)),
            "marks_vs_ability_r": round(r, 2),
            "mean_ability_by_tier": {k: round(sum(v) / len(v), 2) for k, v in sorted(by_tier.items())},
            "note": "Ability from adaptive item model on mock attempts. Low r means marks are a weak proxy."}


def report():
    return {"probes": probes(), "agreement": agreement(), "dif": dif(),
            "claimed_vs_proven": claimed_vs_proven(),
            # hiring fairness (four-fifths check per stage) lives in the recruiter Insights tab
            "hiring_link": "/r/insights?tab=fairness"}
