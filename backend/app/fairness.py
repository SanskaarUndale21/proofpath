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


def _abilities():
    """Ability per mock learner from ALL their past attempts (Rasch EAP)."""
    from . import irt
    bank = data.item_bank()
    per = defaultdict(list)
    for a in data.past_attempts():
        per[a["learner_id"]].append((bank[a["item_id"]]["b"], a["correct"]))
    return {lid: irt.eap(r)[0] for lid, r in per.items()}


def dif():
    """Item bias check (Mantel-Haenszel). Group: Tier 1 vs Tier 3 college.
    Strata: ability band. ETS delta = -2.35 ln(OR_MH); |delta| >= 1.5 with n >= 20 is flagged.
    Small samples (~40 answers per item) => treat as a screen, not a verdict."""
    import math
    L = data.learners()
    th = _abilities()
    band = lambda t: 0 if t < -0.5 else 1 if t < 0.5 else 2
    cells = defaultdict(lambda: defaultdict(lambda: [0, 0, 0, 0]))  # item -> band -> [ref1, ref0, foc1, foc0]
    for a in data.past_attempts():
        tier = L[a["learner_id"]]["college_tier"]
        if tier not in ("Tier 1", "Tier 3"):
            continue
        c = cells[a["item_id"]][band(th[a["learner_id"]])]
        idx = (0 if a["correct"] else 1) + (0 if tier == "Tier 1" else 2)
        c[idx] += 1
    out = []
    for iid, bands in sorted(cells.items()):
        num = den = n = 0
        for r1, r0, f1, f0 in bands.values():
            t = r1 + r0 + f1 + f0
            n += t
            if t:
                num += r1 * f0 / t
                den += r0 * f1 / t
        if num and den:
            delta = round(-2.35 * math.log(num / den), 2)
        else:
            delta = None
        out.append({"item_id": iid, "skill_id": data.item_bank()[iid]["skill_id"], "n": n, "delta": delta,
                    "flag": bool(delta is not None and abs(delta) >= 1.5 and n >= 20)})
    return out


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
            "claimed_vs_proven": claimed_vs_proven()}
