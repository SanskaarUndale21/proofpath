"""Open-answer scorer on the kit rubric (0..4). Owner: P2.

Two scorers, always both run:
- offline_score: deterministic rubric criteria (EN/HI/KN keywords + structure). Works with no internet.
- llm score: Gemini/OpenAI with the rubric, must quote answer lines as evidence.
Final = LLM if available, else offline. needs_review if they differ by 2+.

FAIRNESS RULE: inputs are task_id, text, lang ONLY. Never pass name/college/gender/marks.
"""
import re

from . import llm
from .items import TASKS

RUBRIC = """0 No attempt or no relevant content.
1 Memorised wording, vague, or off topic. No sign of understanding.
2 Basic and partly correct. Little reasoning or no example.
3 Correct and clear, with a reason or an example from experience.
4 Correct, clear, shows trade-offs or own checking, and could teach someone else.
Score the thinking, not the language, accent or length. A short correct answer in Kannada can score 3."""

# Criteria word lists. TODO(P2): extend per task, tune on answers/sample_answers.csv
NO_ATTEMPT = ["i do not know", "don't know", "not built anything", "पता नहीं", "ಗೊತ್ತಿಲ್ಲ"]
EXAMPLE = ["like", "for example", "e.g", "such as", "say ", "जैसा", "जैसे", "ಇದ್ದಂತೆ", "ಉದಾಹರಣೆ"]
REASON = ["because", "so ", "then", "since", "first", "क्योंकि", "इसलिए", "फिर", "पहले",
          "ಏಕೆಂದರೆ", "ಆದ್ದರಿಂದ", "ನಂತರ", "ಮೊದಲು", "ಅದರಿಂದ"]
TRADEOFF = ["cost", "but ", "however", "slower", "trade", "tested", "checked", "found it", "fixed",
            "लेकिन", "पर ", "ठीक किया", "जाँच", "ಆದರೆ", "ಸರಿಪಡಿಸಿದೆ", "ಪರಿಶೀಲ"]


def _hits(text, words):
    t = text.lower()
    return [w.strip() for w in words if w in t]


def _sentences(text):
    return [s.strip() for s in re.split(r"(?<=[.!?।])\s+", text) if s.strip()]


def offline_score(task_id: str, text: str, lang: str = "en") -> dict:
    """Baseline rule scorer. TODO(P2): per-task relevance keywords, jargon-only penalty,
    P3 ownership ("I wrote", "मैंने", "ನಾನು") + failure/fix detection. Target within-1 >= 0.9."""
    t = text.strip()
    if len(t) < 8 or _hits(t, NO_ATTEMPT):
        return {"score": 0, "criteria": {"attempt": False}, "quotes": [],
                "reason": "No attempt or no relevant content.", "scorer": "offline"}
    c = {"attempt": True,
         "example": bool(_hits(t, EXAMPLE)),
         "reasoning": bool(_hits(t, REASON)),
         "tradeoff_or_check": bool(_hits(t, TRADEOFF))}
    score = 1 + c["example"] + c["reasoning"] + c["tradeoff_or_check"]
    sents = _sentences(t)
    quotes = [s for s in sents if _hits(s, EXAMPLE + REASON + TRADEOFF)][:2] or sents[:1]
    reasons = [k for k, v in c.items() if v and k != "attempt"]
    return {"score": min(score, 4), "criteria": c, "quotes": quotes,
            "reason": "Shows: " + (", ".join(reasons) or "basic attempt only"), "scorer": "offline"}


SYSTEM = f"""You are an assessor. Score the learner's answer on this rubric:
{RUBRIC}
Answers may be in English, Hindi or Kannada. Judge only the thinking.
Return JSON: {{"score": 0-4, "criteria": {{"correct": bool, "reason_or_example": bool,
"tradeoff_or_check": bool, "could_teach": bool}}, "quotes": [up to 2 exact phrases copied from the answer],
"reason": "one sentence in English explaining the score"}}"""


def score(task_id: str, text: str, lang: str = "en") -> dict:
    off = offline_score(task_id, text, lang)
    prompt = TASKS[task_id]["en"]
    if "code" in TASKS[task_id]:
        prompt += "\n" + TASKS[task_id]["code"]
    out = llm.complete_json(SYSTEM, f"Task: {prompt}\n\nAnswer:\n{text}")
    if not out or not isinstance(out.get("score"), int):
        off["offline_score"] = off["score"]
        return off
    s = max(0, min(4, out["score"]))
    quotes = [q for q in out.get("quotes", []) if q and q in text][:2]  # only real quotes
    from . import config
    return {"score": s, "criteria": out.get("criteria", {}), "quotes": quotes,
            "reason": out.get("reason", ""), "scorer": f"llm:{config.LLM_PROVIDER}",
            "offline_score": off["score"], "needs_review": abs(s - off["score"]) >= 2}
