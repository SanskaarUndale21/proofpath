"""Explain-why probes and confidence.

After some correct answers the learner gets a short follow up: "Why is 'X' not the right answer?", answered by voice
or text. It is scored for consistency with the item's reasoning (rule based word overlap, or a model when one is
available). A right answer with no understanding behind it lowers CONFIDENCE in that skill result, never the score.
Quiz timing patterns (assess.py) lower confidence the same way. Confidence is shown next to the level, with reasons.

Routes
  POST /api/assess/{sid}/probe        {probe_id, text, mode}  ->  {ok, recorded}
  GET  /api/assess/{sid}/confidence   per skill {level: high|medium|low, reasons}
"""
import re

from fastapi import APIRouter, Header, HTTPException
from pydantic import BaseModel, Field

router = APIRouter(prefix="/api/assess", tags=["assess"])

PROBE_MAX = 2
PROBE_P = 0.35
HEAD = {
    "en": "Quick follow up: why is \"{w}\" not the right answer?",
    "hi": "एक छोटा सवाल: \"{w}\" सही जवाब क्यों नहीं है?",
    "kn": "ಒಂದು ಸಣ್ಣ ಪ್ರಶ್ನೆ: \"{w}\" ಸರಿಯಾದ ಉತ್ತರ ಏಕೆ ಅಲ್ಲ?",
}
STOP = set("the a an of to in on and or is are was be it its that this for with as by at from not but if then than so do does "
           "what which why how there their they them you your i we our".split())


def maybe_offer(state, cur, ok, rng):
    """Called after an answer is scored. Returns the public probe or None. Only multiple choice items with a known
    reasoning, only after correct answers, at most PROBE_MAX per session, by chance so it cannot be predicted."""
    if not ok or state.get("sim") or len(state.get("probes") or []) + (1 if state.get("probe_open") else 0) >= PROBE_MAX:
        return None
    pub = cur.get("pub") or {}
    if pub.get("kind") != "mcq" or not pub.get("options") or state.get("answered", 0) < 2 or rng.random() > PROBE_P:
        return None
    wrong = [o for o in pub["options"] if o != cur["answer"]]
    if not wrong:
        return None
    w = rng.choice(wrong)
    pid = f"pr{state.get('answered', 0)}"
    why = cur.get("why") or _why(cur["item_id"])
    state["probe_open"] = {"id": pid, "item_id": cur["item_id"], "skill_id": cur["skill_id"], "wrong": w, "answer": cur["answer"],
                           "why": why or "", "head": pub.get("head", "")}
    return {"probe_id": pid, "item_id": cur["item_id"], "head": HEAD.get(state.get("lang"), HEAD["en"]).format(w=w)}


def _why(iid):
    from . import fielditems, paramitems
    w = fielditems.explain(iid)
    if not w and paramitems.has(iid):
        w = paramitems.meta(iid)["why"]
    return w


def _words(t):
    return {w for w in re.findall(r"[a-z0-9]+", (t or "").lower()) if len(w) > 2 and w not in STOP}


def consistency(text, probe):
    """0..1: does the explanation use the reasoning of the right answer, or say what is wrong with the picked option?
    Rule based: overlap with the item's why, the right answer and the wrong option. A model, when available, decides."""
    from . import llm
    t = (text or "").strip()
    if len(t.split()) < 3:
        return 0.0, "too short"
    if llm.available():
        j = llm.complete_json("You check if a learner's short explanation shows they understand. Reply JSON "
                              '{"score": 0|1|2, "reason": str}. 2 clear understanding, 1 partly, 0 none or contradicts.',
                              f"Question: {probe['head']}\nRight answer: {probe['answer']}\nOption asked about: {probe['wrong']}\n"
                              f"Reference reasoning: {probe['why']}\nLearner said: {t}")
        try:
            return min(1.0, max(0.0, float(j["score"]) / 2)), str(j.get("reason") or "")[:120]
        except (TypeError, KeyError, ValueError):
            pass
    key = _words(probe.get("why")) | _words(probe.get("answer")) | _words(probe.get("wrong"))
    hit = len(_words(t) & key)
    return (1.0 if hit >= 3 else 0.6 if hit >= 2 else 0.3 if hit == 1 else 0.0), f"{hit} key words"


def record(state, probe_id, text, mode="text"):
    p = state.get("probe_open")
    if not p or p["id"] != probe_id:
        raise ValueError("no open follow up with that id")
    skipped = not (text or "").strip()
    score, why = (0.0, "skipped") if skipped else consistency(text, p)
    state.setdefault("probes", []).append({"id": p["id"], "item_id": p["item_id"], "skill_id": p["skill_id"], "score": score,
                                           "skipped": skipped, "mode": mode, "why": why, "text": (text or "")[:500]})
    state["probe_open"] = None
    return {"ok": True, "recorded": True}


def confidence(state):
    """Per skill: high, medium or low, with plain reasons. Never changes theta or the level."""
    out = {}
    for s in state.get("skills") or {}:
        pts, why = 0.0, []
        for p in state.get("probes") or []:
            if p["skill_id"] != s:
                continue
            if p["skipped"]:
                pts += 0.5
                why.append("a follow up was skipped")
            elif p["score"] < 0.5:
                pts += 1.5
                why.append("a right answer, but the follow up did not show the reasoning")
            else:
                pts -= 0.5
                why.append("a follow up showed the reasoning")
        for tm in state.get("timing") or []:
            if tm["skill_id"] == s:
                pts += 1
                why.append("timing pattern worth a look: idle or away, then a fast correct answer")
        level = "high" if pts < 1 else "medium" if pts < 2.5 else "low"
        out[s] = {"level": level, "points": round(max(pts, 0), 1), "reasons": why}
    return out


# ---------------------------------------------------------------- routes
class ProbeIn(BaseModel):
    probe_id: str = Field(max_length=20)
    text: str = Field(default="", max_length=1500)
    mode: str = "text"


def _owned(sid, authorization):
    from . import assess, auth
    try:
        row, state = assess._load(sid)
    except KeyError:
        raise HTTPException(404, "session not found")
    u = auth.current_user(authorization)
    if not (u.get("role") == "learner" and u.get("learner_id") == row["learner_id"]):
        raise HTTPException(403, "not your session")
    return row, state


@router.post("/{sid}/probe")
def post_probe(sid: str, b: ProbeIn, authorization: str = Header(default="")):
    from . import assess
    _row, state = _owned(sid, authorization)
    try:
        out = record(state, b.probe_id, b.text, b.mode if b.mode in ("text", "voice") else "text")
    except ValueError as e:
        raise HTTPException(400, str(e))
    assess._save(sid, state, status=_row["status"])
    return out


@router.get("/{sid}/confidence")
def get_confidence(sid: str, authorization: str = Header(default="")):
    _row, state = _owned(sid, authorization)
    return {"session_id": sid, "skills": confidence(state), "score_unchanged": True}
