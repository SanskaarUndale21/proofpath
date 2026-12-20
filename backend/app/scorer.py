"""Open-answer scorer on the kit rubric (0..4). Owner: P2.

Two scorers, always both run:
- offline_score: deterministic rubric criteria (EN/HI/KN keywords + structure). Works with no internet.
- llm score: Gemini/OpenAI with the rubric, must quote answer lines as evidence.
Final = LLM if available, else offline. needs_review if they differ by 2+.

FAIRNESS RULE: inputs are task_id, text, lang ONLY. Never pass name/college/gender/marks.
"""
import re

from . import data, llm
from .items import TASKS

RUBRIC = """0 No attempt or no relevant content.
1 Memorised wording, vague, or off topic. No sign of understanding.
2 Basic and partly correct. Little reasoning or no example.
3 Correct and clear, with a reason or an example from experience.
4 Correct, clear, shows trade-offs or own checking, and could teach someone else.
Score the thinking, not the language, accent or length. A short correct answer in Kannada can score 3."""

# ---------------------------------------------------------------------------
# Offline rubric scorer. Principle: score evidence of THINKING, never language or length.
# Every word list has EN + HI + KN entries. English words match on word boundaries,
# Hindi/Kannada match as substrings (no spaces-based stemming exists for them).
# ---------------------------------------------------------------------------
NO_ATTEMPT = ["i do not know", "i don't know", "dont know", "not built anything", "have not built",
              "haven't built", "nothing", "पता नहीं", "नहीं पता", "ಗೊತ್ತಿಲ್ಲ", "ತಿಳಿದಿಲ್ಲ"]

# generic thinking signals
EXAMPLE = ["like", "for example", "e.g", "such as", "think of", "imagine", "जैसा", "जैसे", "उदाहरण",
           "ಇದ್ದಂತೆ", "ಹಾಗೆ", "ಉದಾಹರಣೆ", "ಹೋಲಿಕೆ"]
REASON = ["because", "so that", "so ", "then", "since", "first", "before", "otherwise", "instead",
          "क्योंकि", "इसलिए", "फिर", "पहले", "सबसे पहले", "ताकि", "ಏಕೆಂದರೆ", "ಆದ್ದರಿಂದ", "ನಂತರ",
          "ಮೊದಲು", "ಅದರಿಂದ", "ಇದರಿಂದ"]
TRADEOFF = ["cost", "but ", "however", "slower", "trade", "tested", "testing", "checked", "found it",
            "fixed", "next", "would add", "instead of", "लेकिन", "पर ", "मगर", "ठीक किया", "जाँच",
            "जांच", "ज़्यादा जगह", "ज्यादा जगह", "ಆದರೆ", "ಸರಿಪಡಿಸಿದೆ", "ಪರಿಶೀಲ", "ಹೆಚ್ಚು ಜಾಗ"]
OWNERSHIP = ["i wrote", "i built", "i made", "i created", "i did", "my part", "my role", "was mine",
             "i handled", "i added", "i found", "i fixed", "मैंने", "मेरा हिस्सा", "मेरा काम", "मेरा",
             "ನಾನು", "ನನ್ನದು", "ನನ್ನ ಭಾಗ", "ನನ್ನ ಪಾತ್ರ"]
FAILURE = ["crash", "error", "bug", "wrong", "failed", "problem", "issue", "twice", "same ", "duplicate",
           "went wrong", "गलत", "दिक्कत", "समस्या", "दो बार", "ग़लती", "ತಪ್ಪು", "ಸಮಸ್ಯೆ", "ಎರಡು ಬಾರಿ"]
FIX = ["fixed", "changed", "solved", "added a check", "unique", "ठीक किया", "ठीक", "जोड़कर", "सुधार",
       "ಸರಿಪಡಿಸಿದೆ", "ಸರಿ ಮಾಡಿದೆ", "ಸೇರಿಸಿ", "ಬದಲಾಯಿಸಿ"]
JARGON = ["data structure", "optimise", "optimize", "time complexity", "o(log", "b-tree", "btree",
          "algorithm", "indexing mechanism", "query performance"]
SPECIFIC = re.compile(r"\d")  # a number = a concrete detail (50 fake entries, 20%)

# per task: what the answer must be ABOUT (topic), and what shows real understanding (core)
TASK_RULES = {
    "P1": {"needs_example": True,
           "tradeoff": ["cost", "slower writes", "only what", "we index only", "trade", "लागत", "ಖರ್ಚು"],
           "topic": ["index", "database", "search", "find", "rows", "page", "book", "इंडेक्स", "डेटाबेस",
                     "ಇಂಡೆಕ್ಸ್", "ಡೇಟಾಬೇಸ್", "ಹುಡುಕ", "ढूँढ", "खोज"],
           "core": ["faster", "fast", "quick", "jump", "directly", "without reading", "shortcut",
                    "find rows", "तेज़", "तेज", "सीधे", "ವೇಗ", "ನೇರವಾಗಿ", "ಬೇಗ"]},
    "P2": {"tradeoff": ["because", "cheap", "narrow", "whether", "confirm", "before i guess",
                        "क्योंकि", "ताकि", "ಏಕೆಂದರೆ", "ಖಚಿತ"],
           "topic": ["sales", "drop", "week", "product", "ads", "price", "website", "stock", "city",
                     "channel", "बिक्री", "हफ़्ते", "हफ्ते", "सामान", "वेबसाइट", "स्टॉक", "ಮಾರಾಟ", "ವಾರ",
                     "ವಸ್ತು", "ಜಾಹೀರಾತು", "ಬೆಲೆ"],
           "core": ["check", "look", "compare", "see where", "split", "देखूँगा", "देखूंगा", "जाँच",
                    "जांच", "ನೋಡುತ್ತೇನೆ", "ಪರಿಶೀಲಿಸುತ್ತೇನೆ"]},
    "P3": {"tradeoff": ["tested", "testing", "would add", "next", "found it by", "learned", "learnt",
                        "टेस्ट", "आगे", "सीखा", "ಪರೀಕ್ಷ", "ಮುಂದೆ", "ಕಲಿತ"],
           "topic": ["built", "made", "project", "app", "website", "tracker", "system", "database",
                     "बनाया", "बनाई", "बनाए", "प्रोजेक्ट", "फ़ॉर्म", "सूची", "सिस्टम", "ऐप", "वेबसाइट",
                     "ಮಾಡಿದೆ", "ಮಾಡಿತು", "ಮಾಡಿದ್ದೇನೆ", "ಪ್ರಾಜೆಕ್ಟ್", "ಪಟ್ಟಿ", "ವ್ಯವಸ್ಥೆ", "ಆ್ಯಪ್", "ವೆಬ್‌ಸೈಟ್"],
           "core": OWNERSHIP},
    "P4": {"topic": ["pay", "button", "phone", "android", "ios", "version", "steps", "expected", "actual",
                     "screenshot", "बटन", "फ़ोन", "ಬಟನ್", "ಫೋನ್"],
           "core": ["steps", "expected", "actual", "reproduce", "model", "version", "चरण", "ಹಂತ"]},
    "P5": {"topic": ["sorry", "internet", "meeting", "apologi", "help", "fix", "check", "router",
                     "माफ़", "माफ", "इंटरनेट", "क्षमा", "ಕ್ಷಮಿ", "ಇಂಟರ್ನೆಟ್",
                     "customer", "calm", "restart", "ग्राहक", "शांत", "राउटर", "जाँच", "जांच", "मीटिंग",
                     "ಗ್ರಾಹಕ", "ಶಾಂತ", "ರೌಟರ್", "ಪರಿಶೀಲಿಸ", "ಮೀಟಿಂಗ್"],
           "core": ["sorry", "apolog", "understand", "will", "update", "माफ़", "समझ", "ಕ್ಷಮಿ", "ಅರ್ಥ"]},
    "P6": {"topic": ["crash", "error", "none", "null", "index", "zero", "empty", "check", "try",
                     "क्रैश", "एरर", "ಕ್ರ್ಯಾಶ್", "ದೋಷ"],
           "core": ["because", "if ", "check", "try", "except", "validate", "क्योंकि", "ಏಕೆಂದರೆ"]},
    "P7": {"topic": ["order", "customer", "measure", "price", "deadline", "who", "what", "how many",
                     "ऑर्डर", "ग्राहक", "माप", "ಆರ್ಡರ್", "ಗ್ರಾಹಕ", "ಅಳತೆ"],
           "core": ["?", "who", "what", "how many", "which", "why", "कौन", "क्या", "कितने", "ಯಾರು", "ಏನು"]},
}

# Extra career fields: topic/core/trade-off words (EN + HI + KN) live with each task in content/tasks.json.
for _tid, _t in data.content_tasks().items():
    TASK_RULES[_tid] = _t["rules"]


def _hits(text, words):
    """English entries match whole words/phrases; Hindi/Kannada entries match as substrings."""
    t = text.lower()
    out = []
    for w in words:
        w = w.strip()
        if not w:
            continue
        if w.isascii():
            if re.search(r"(?<![a-z])" + re.escape(w) + r"(?![a-z])", t) or (len(w) >= 5 and w in t):
                out.append(w)
        elif w in t:
            out.append(w)
    return out


def _sentences(text):
    return [s.strip() for s in re.split(r"(?<=[.!?।])\s+", text) if s.strip()]


def offline_score(task_id: str, text: str, lang: str = "en") -> dict:
    """Deterministic rubric scorer, 0..4. Language is never an input to the score: Hindi, Kannada
    and English answers go through the same criteria, only the word lists differ."""
    t = text.strip()
    rules = TASK_RULES.get(task_id, TASK_RULES["P1"])
    topic = _hits(t, rules["topic"])
    jargon = _hits(t, JARGON)
    if len(t) < 8 or _hits(t, NO_ATTEMPT) or not (topic or jargon) or (
            len(topic) < 2 and not jargon and not _hits(t, rules["core"])):
        return {"score": 0, "criteria": {"attempt": False}, "quotes": [],
                "reason": "No attempt or no relevant content.", "scorer": "offline"}

    sents = _sentences(t)
    c = {"attempt": True,
         "on_topic": True,
         "understands": bool(_hits(t, rules["core"])),
         "example": bool(_hits(t, EXAMPLE)),
         "reasoning": bool(_hits(t, REASON)),
         "tradeoff_or_check": bool(_hits(t, rules.get("tradeoff", TRADEOFF))),
         "specific": bool(SPECIFIC.search(t)) or len(topic) >= 2}
    if task_id == "P3":
        c["ownership"] = bool(_hits(t, OWNERSHIP))
        c["failure_and_fix"] = bool(_hits(t, FAILURE)) and bool(_hits(t, FIX))
    jargon_only = bool(jargon) and not c["example"]

    # points: understands the task -> reason or example -> trade-off / own checking
    needs_ex = rules.get("needs_example", False)
    support = c["example"] if needs_ex else (c["example"] or c["reasoning"])
    pts = 1
    if c["understands"]:
        pts += 1
        if support:
            pts += 1
            if c["tradeoff_or_check"]:
                pts += 1
    if task_id == "P3":
        # project: ownership of own part + a real failure you fixed is the evidence
        pts = 1 + c["ownership"] + c["failure_and_fix"] + (c["tradeoff_or_check"] and c["specific"])
        if not c["ownership"]:
            pts = min(pts, 1)
    if jargon_only:
        pts = min(pts, 1)  # memorised wording with no example or own words
    # a bare list of nouns with no sentence structure cannot reach 3
    if len(sents) <= 1 and len(t.split()) <= 8:
        pts = min(pts, 2)

    key = ["understands", "example", "reasoning", "tradeoff_or_check", "ownership", "failure_and_fix"]
    reasons = [k for k in key if c.get(k)]
    quotes = [x for x in sents if _hits(x, EXAMPLE + REASON + TRADEOFF + OWNERSHIP + rules["core"])][:2] \
        or sents[:1]
    return {"score": max(1, min(pts, 4)), "criteria": c, "quotes": quotes,
            "reason": "Shows: " + (", ".join(reasons) or "basic attempt only")
                      + (" (memorised wording, no own example)" if jargon_only else ""),
            "scorer": "offline"}


SYSTEM = f"""You are an assessor. Score the learner's answer on this rubric:
{RUBRIC}
Answers may be in English, Hindi or Kannada. Judge only the thinking.
Return JSON: {{"score": 0-4, "criteria": {{"relevant": bool, "example": bool, "reasoning": bool,
"tradeoff_or_check": bool}}, "quotes": [up to 2 exact phrases copied from the answer],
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


def offline_open(text: str, keys=()) -> dict:
    """Deterministic rubric for open questions built from the candidate's own resume, projects and job.
    Same criteria in every language: a real example, a reason, a check or trade-off, specific detail."""
    t = text or ""
    words = len(t.split())
    low = t.lower()
    if words < 8 or (words < 15 and any(x in low for x in NO_ATTEMPT)):
        return {"score": 0 if words < 3 else min(1, words // 8), "criteria": {"example": False, "reasoning": False, "tradeoff_or_check": False, "specific": False},
                "quotes": [], "reason": "Too short or no attempt yet (offline rubric).", "scorer": "offline"}
    crit = {
        "example": bool(re.search(r"\b(when|once|for example|in my|at my|i built|i made|i used|i fixed|i wrote|i handled|project|shop|college|internship|last (year|month|week))\b|जब|उदाहरण|मैंने|ನಾನು|ಉದಾಹರಣೆ", t, re.I)),
        "reasoning": bool(re.search(r"because|so that|since|otherwise|reason|that is why|क्योंकि|ताकि|इसलिए|ಏಕೆಂದರೆ|ಆದ್ದರಿಂದ", t, re.I)),
        "tradeoff_or_check": bool(re.search(r"check|test|verify|confirm|measur|instead|\bbut\b|however|trade|जाँच|जांच|टेस्ट|लेकिन|ಪರಿಶೀಲ|ಆದರೆ", t, re.I)),
        "specific": bool(SPECIFIC.search(t)) or words >= 35 or any(k and k.lower() in low for k in keys),
    }
    sents = _sentences(t)
    quotes = [x for x in sents if re.search(r"because|for example|i built|i used|i fixed|check|test|क्योंकि|ಏಕೆಂದರೆ", x, re.I)][:2] or sents[:1]
    return {"score": max(1, min(4, sum(crit.values()))), "criteria": crit, "quotes": quotes,
            "reason": "Shows: " + (", ".join(k.replace("_", " ") for k, v in crit.items() if v) or "basic attempt only") + " (offline rubric).",
            "scorer": "offline"}


def score_open(prompt: str, text: str, lang: str = "en", keys=(), context: str = "") -> dict:
    """Scores an open question built from the candidate's own application (claims, projects, job).
    Same 0-4 rubric and output shape as score(). LLM when available, offline rubric otherwise.
    context: facts the question is about (job, resume line, project), never the learner's identity."""
    t = text or ""
    res = offline_open(t, keys)
    off = res["score"]
    out = llm.complete_json(SYSTEM, f"Task: {prompt}\n" + (f"Facts the question refers to: {context[:900]}\n" if context else "") + f"\nAnswer:\n{t}")
    if out and isinstance(out.get("score"), int):
        s = max(0, min(4, out["score"]))
        from . import config
        crit = out.get("criteria") if isinstance(out.get("criteria"), dict) else res["criteria"]
        res = {"score": s, "criteria": crit, "quotes": [q for q in out.get("quotes", []) if isinstance(q, str) and q and q in t][:2],
               "reason": out.get("reason", ""), "scorer": f"llm:{config.LLM_PROVIDER}", "offline_score": off, "needs_review": abs(s - off) >= 2}
    return res
