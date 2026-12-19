"""Adaptive AI interview (spoken by the avatar in the frontend).

Design: the ADAPTIVE POLICY is explicit rules (explainable); the LLM only words
the next question naturally (optional). Each answer is scored on the kit rubric.
  score >= 3 -> harder twist on the same task (once), then next task
  score == 2 -> probe the missing rubric part: example / reason / trade-off (once)
  score <= 1 -> easier rephrase with a hint (once), then next task
Final evidence per task = rubric score of all the learner's answers for that task
combined (probing can reveal ability a first answer hid). Transcript is kept.
"""
import random
import uuid

from . import config, data, db, items, llm, scorer

MAX_TURNS = 7

# Interviewer personas: name per script, grammatical gender (Hindi verbs), role, voice.
PERSONAS = {
    "meera": {"g": "f", "en": "Meera", "hi": "मीरा", "kn": "ಮೀರಾ", "role": "HR lead"},
    "arjun": {"g": "m", "en": "Arjun", "hi": "अर्जुन", "kn": "ಅರ್ಜುನ್", "role": "Tech lead"},
    "kavya": {"g": "f", "en": "Kavya", "hi": "काव्या", "kn": "ಕಾವ್ಯ", "role": "Support manager"},
}
LENGTHS = {"short": 4, "standard": 7, "long": 10}
STYLES = ("supportive", "standard", "demanding")

SAY = {
    "hello": {"en": "Hi {name}, I am {iv}, your interviewer today. There are no trick questions. Answer in your own words, by voice or typing. Let's begin.",
              "hi": "नमस्ते {name}, मैं {iv} हूँ, आज आपका इंटरव्यू {lunga}। कोई चालाकी वाले सवाल नहीं हैं। अपने शब्दों में, बोलकर या लिखकर जवाब दीजिए। शुरू करते हैं।",
              "kn": "ನಮಸ್ಕಾರ {name}, ನಾನು {iv}, ಇಂದು ನಿಮ್ಮ ಸಂದರ್ಶನ ಮಾಡುತ್ತೇನೆ. ತಂತ್ರದ ಪ್ರಶ್ನೆಗಳಿಲ್ಲ. ನಿಮ್ಮದೇ ಮಾತುಗಳಲ್ಲಿ, ಮಾತನಾಡಿ ಅಥವಾ ಬರೆದು ಉತ್ತರಿಸಿ. ಶುರು ಮಾಡೋಣ."},
    "neutral": {"en": "Okay.", "hi": "ठीक है।", "kn": "ಸರಿ."},
    "next": {"en": "Thanks. Next question.", "hi": "धन्यवाद। अगला सवाल।", "kn": "ಧನ್ಯವಾದ. ಮುಂದಿನ ಪ್ರಶ್ನೆ."},
    "good": {"en": "Good answer.", "hi": "अच्छा जवाब।", "kn": "ಒಳ್ಳೆಯ ಉತ್ತರ."},
    "ok": {"en": "Okay, that's a start.", "hi": "ठीक है, यह शुरुआत है।", "kn": "ಸರಿ, ಇದು ಒಳ್ಳೆಯ ಆರಂಭ."},
    "soft": {"en": "No problem, let me ask it another way.", "hi": "कोई बात नहीं, मैं दूसरे तरीके से {puchu}।",
             "kn": "ಪರವಾಗಿಲ್ಲ, ಬೇರೆ ರೀತಿಯಲ್ಲಿ ಕೇಳುತ್ತೇನೆ."},
    "bye": {"en": "That's all. Thank you {name}. Your results and feedback are ready.",
            "hi": "बस इतना ही। धन्यवाद {name}। आपके नतीजे और सुझाव तैयार हैं।",
            "kn": "ಇಷ್ಟೇ. ಧನ್ಯವಾದ {name}. ನಿಮ್ಮ ಫಲಿತಾಂಶ ಮತ್ತು ಸಲಹೆ ಸಿದ್ಧವಾಗಿದೆ."},
}
PROBE = {
    "example": {"en": "Can you give me a real example, maybe from something you built or saw?",
                "hi": "क्या आप एक असली उदाहरण दे सकते हैं, शायद कुछ जो आपने बनाया या देखा हो?",
                "kn": "ನೀವು ಮಾಡಿದ ಅಥವಾ ನೋಡಿದ ಯಾವುದಾದರೂ ನಿಜವಾದ ಉದಾಹರಣೆ ಕೊಡಬಹುದೇ?"},
    "reasoning": {"en": "Why would you do it that way? Walk me through your thinking.",
                  "hi": "आप ऐसा क्यों करेंगे? अपनी सोच कदम दर कदम बताइए।",
                  "kn": "ನೀವು ಹಾಗೇಕೆ ಮಾಡುತ್ತೀರಿ? ನಿಮ್ಮ ಯೋಚನೆಯನ್ನು ಹಂತ ಹಂತವಾಗಿ ಹೇಳಿ."},
    "tradeoff_or_check": {"en": "What could go wrong with that, and how would you check it worked?",
                          "hi": "इसमें क्या गलत हो सकता है, और आप कैसे जाँचेंगे कि यह काम कर गया?",
                          "kn": "ಅದರಲ್ಲಿ ಏನು ತಪ್ಪಾಗಬಹುದು, ಮತ್ತು ಅದು ಕೆಲಸ ಮಾಡಿತು ಎಂದು ಹೇಗೆ ಪರಿಶೀಲಿಸುತ್ತೀರಿ?"},
}
TWIST = {
    "P1": {"en": "Nice. Now the shop has lakhs of orders and owners add new ones every minute. Would you index every column? Why or why not?",
           "hi": "बढ़िया। अब दुकान में लाखों ऑर्डर हैं और हर मिनट नए आते हैं। क्या आप हर कॉलम पर इंडेक्स लगाएँगे? क्यों या क्यों नहीं?",
           "kn": "ಚೆನ್ನಾಗಿದೆ. ಈಗ ಅಂಗಡಿಯಲ್ಲಿ ಲಕ್ಷಾಂತರ ಆರ್ಡರ್‌ಗಳಿವೆ, ಪ್ರತಿ ನಿಮಿಷ ಹೊಸವು ಬರುತ್ತವೆ. ಎಲ್ಲ ಕಾಲಮ್‌ಗಳಿಗೂ ಇಂಡೆಕ್ಸ್ ಹಾಕುತ್ತೀರಾ? ಏಕೆ?"},
    "P2": {"en": "Suppose the data shows the drop is only on mobile phones, only in one city. What do you check now?",
           "hi": "मान लीजिए डेटा बताता है कि गिरावट सिर्फ़ मोबाइल पर, सिर्फ़ एक शहर में है। अब आप क्या जाँचेंगे?",
           "kn": "ಕುಸಿತ ಮೊಬೈಲ್‌ನಲ್ಲಿ ಮಾತ್ರ, ಒಂದೇ ನಗರದಲ್ಲಿ ಮಾತ್ರ ಎಂದು ಡೇಟಾ ತೋರಿಸಿದರೆ, ಈಗ ಏನು ಪರಿಶೀಲಿಸುತ್ತೀರಿ?"},
    "P3": {"en": "If you rebuilt that project today, what one thing would you design differently, and why?",
           "hi": "अगर आप वह प्रोजेक्ट आज फिर से बनाएँ, तो कौन सी एक चीज़ अलग डिज़ाइन करेंगे, और क्यों?",
           "kn": "ಆ ಪ್ರಾಜೆಕ್ಟ್ ಅನ್ನು ಇಂದು ಮತ್ತೆ ಮಾಡಿದರೆ, ಯಾವ ಒಂದು ವಿಷಯವನ್ನು ಬೇರೆ ರೀತಿ ವಿನ್ಯಾಸ ಮಾಡುತ್ತೀರಿ, ಏಕೆ?"},
    "P4": {"en": "The developer replies 'works on my phone'. What extra details would you add so they can reproduce it?",
           "hi": "डेवलपर कहता है 'मेरे फ़ोन पर चलता है'। आप कौन सी अतिरिक्त जानकारी जोड़ेंगे ताकि वह बग दोहरा सके?",
           "kn": "ಡೆವಲಪರ್ 'ನನ್ನ ಫೋನ್‌ನಲ್ಲಿ ಕೆಲಸ ಮಾಡುತ್ತದೆ' ಎನ್ನುತ್ತಾರೆ. ಅವರು ಬಗ್ ಮರುಸೃಷ್ಟಿಸಲು ಯಾವ ಹೆಚ್ಚಿನ ವಿವರ ಸೇರಿಸುತ್ತೀರಿ?"},
    "P5": {"en": "You fixed it, but it happens again next week for three other users. What do you do differently?",
           "hi": "आपने ठीक किया, पर अगले हफ़्ते तीन और यूज़र्स के साथ फिर हुआ। अब आप क्या अलग करेंगे?",
           "kn": "ನೀವು ಸರಿಪಡಿಸಿದಿರಿ, ಆದರೆ ಮುಂದಿನ ವಾರ ಇನ್ನೂ ಮೂವರಿಗೆ ಮತ್ತೆ ಆಯಿತು. ಈಗ ಏನು ಬೇರೆ ಮಾಡುತ್ತೀರಿ?"},
    "P6": {"en": "Good. What should the function return for an empty list, and how would you tell the caller?",
           "hi": "अच्छा। खाली सूची के लिए फ़ंक्शन क्या लौटाए, और आप कॉल करने वाले को कैसे बताएँगे?",
           "kn": "ಒಳ್ಳೆಯದು. ಖಾಲಿ ಪಟ್ಟಿಗೆ ಫಂಕ್ಷನ್ ಏನು ಹಿಂತಿರುಗಿಸಬೇಕು, ಕರೆ ಮಾಡುವವರಿಗೆ ಹೇಗೆ ತಿಳಿಸುತ್ತೀರಿ?"},
    "P7": {"en": "The owner says 'just make it like WhatsApp'. How do you find out what they really need?",
           "hi": "मालिक कहते हैं 'बस WhatsApp जैसा बना दो'। आप कैसे पता करेंगे कि उन्हें असल में क्या चाहिए?",
           "kn": "ಮಾಲೀಕರು 'WhatsApp ತರ ಮಾಡಿ' ಎನ್ನುತ್ತಾರೆ. ಅವರಿಗೆ ನಿಜವಾಗಿ ಏನು ಬೇಕು ಎಂದು ಹೇಗೆ ತಿಳಿಯುತ್ತೀರಿ?"},
}
EASY = {
    "P1": {"en": "Think of the index page at the back of a textbook. How does it help you find a topic? Now connect that to a database.",
           "hi": "किताब के पीछे वाले इंडेक्स पेज के बारे में सोचिए। वह विषय ढूँढने में कैसे मदद करता है? अब इसे डेटाबेस से जोड़िए।",
           "kn": "ಪಠ್ಯಪುಸ್ತಕದ ಹಿಂದಿನ ಸೂಚಿ ಪುಟದ ಬಗ್ಗೆ ಯೋಚಿಸಿ. ವಿಷಯ ಹುಡುಕಲು ಅದು ಹೇಗೆ ಸಹಾಯ ಮಾಡುತ್ತದೆ? ಈಗ ಅದನ್ನು ಡೇಟಾಬೇಸ್‌ಗೆ ಹೋಲಿಸಿ."},
    "P2": {"en": "If your own small shop sold less this month, what is the very first thing you would look at?",
           "hi": "अगर आपकी अपनी छोटी दुकान इस महीने कम बिकी, तो सबसे पहले आप क्या देखेंगे?",
           "kn": "ನಿಮ್ಮದೇ ಸಣ್ಣ ಅಂಗಡಿ ಈ ತಿಂಗಳು ಕಡಿಮೆ ಮಾರಾಟ ಮಾಡಿದರೆ, ಮೊದಲು ಏನನ್ನು ನೋಡುತ್ತೀರಿ?"},
    "P3": {"en": "It can be small, even a college assignment or helping a friend. What did YOU do in it?",
           "hi": "छोटा भी चलेगा, कॉलेज असाइनमेंट या दोस्त की मदद भी। उसमें आपने खुद क्या किया?",
           "kn": "ಚಿಕ್ಕದಾದರೂ ಪರವಾಗಿಲ್ಲ, ಕಾಲೇಜು ಅಸೈನ್‌ಮೆಂಟ್ ಅಥವಾ ಸ್ನೇಹಿತರಿಗೆ ಸಹಾಯ. ಅದರಲ್ಲಿ ನೀವೇ ಏನು ಮಾಡಿದಿರಿ?"},
    "P4": {"en": "Just tell me: what did you do, what did you expect, and what happened instead?",
           "hi": "बस बताइए: आपने क्या किया, आपको क्या उम्मीद थी, और असल में क्या हुआ?",
           "kn": "ಹೇಳಿ: ನೀವು ಏನು ಮಾಡಿದಿರಿ, ಏನು ನಿರೀಕ್ಷಿಸಿದಿರಿ, ಮತ್ತು ಬದಲಿಗೆ ಏನಾಯಿತು?"},
    "P5": {"en": "What is the first thing you would say to calm the customer down?",
           "hi": "ग्राहक को शांत करने के लिए आप सबसे पहले क्या कहेंगे?",
           "kn": "ಗ್ರಾಹಕರನ್ನು ಶಾಂತಗೊಳಿಸಲು ಮೊದಲು ಏನು ಹೇಳುತ್ತೀರಿ?"},
    "P6": {"en": "Hint: what is len([])? What happens when you divide by that?",
           "hi": "संकेत: len([]) कितना है? उससे भाग देने पर क्या होता है?",
           "kn": "ಸುಳಿವು: len([]) ಎಷ್ಟು? ಅದರಿಂದ ಭಾಗಿಸಿದರೆ ಏನಾಗುತ್ತದೆ?"},
    "P7": {"en": "Imagine you are the tailor. What would you want the app to do for you every day?",
           "hi": "मान लीजिए आप दर्ज़ी हैं। आप रोज़ ऐप से क्या करवाना चाहेंगे?",
           "kn": "ನೀವೇ ಟೈಲರ್ ಎಂದುಕೊಳ್ಳಿ. ಪ್ರತಿದಿನ ಆ್ಯಪ್ ನಿಮಗಾಗಿ ಏನು ಮಾಡಬೇಕು?"},
}

# Extra career fields: follow-ups live with each task in content/tasks.json.
for _tid, _task in data.content_tasks().items():
    TWIST[_tid] = _task["twist"]
    EASY[_tid] = _task["easy"]


def _t(table, lang, **kw):
    s = table.get(lang) or table["en"]
    return s.format(**kw) if kw else s


def _q(task_id, kind, text, code=None):
    return {"task_id": task_id, "kind": kind, "text": text, "code": code}


def _load(iid):
    with db.conn() as c:
        r = c.execute("SELECT * FROM interviews WHERE id=?", (iid,)).fetchone()
    if not r:
        raise KeyError("interview not found")
    return dict(r), db.loads(r["state_json"])


def _save(iid, st, status="active"):
    with db.conn() as c:
        c.execute("UPDATE interviews SET state_json=?, status=? WHERE id=?", (db.dumps(st), status, iid))


def _hi_forms(persona):
    f = PERSONAS[persona]["g"] == "f"
    return {"lunga": "लूँगी" if f else "लूँगा", "puchu": "पूछती हूँ" if f else "पूछता हूँ"}


def start(learner_id, role_id, lang, name, persona="meera", length="standard", style="standard"):
    persona = persona if persona in PERSONAS else "meera"
    max_turns = LENGTHS.get(length, MAX_TURNS)
    style = style if style in STYLES else "standard"
    tasks = items.tasks_for_role(role_id, limit=3 if max_turns <= 7 else 4)
    iid = "iv_" + uuid.uuid4().hex[:12]
    first = tasks[0]
    t = items.TASKS[first]
    q = _q(first, "main", t.get(lang) or t["en"], t.get("code"))
    st = {"lang": lang, "name": name, "tasks": tasks, "ti": 0, "turns": [], "current": q,
          "used": {first: ["main"]}, "persona": persona, "max_turns": max_turns, "style": style}
    with db.conn() as c:
        c.execute("INSERT INTO interviews(id,learner_id,role_id,lang,state_json,status,created_at) VALUES(?,?,?,?,?,?,?)",
                  (iid, learner_id, role_id, lang, db.dumps(st), "active", db.now()))
    iv = PERSONAS[persona].get(lang) or PERSONAS[persona]["en"]
    return {"interview_id": iid, "say": _t(SAY["hello"], lang, name=name, iv=iv, **_hi_forms(persona)) + " " + q["text"],
            "question": q, "turn": 0, "max_turns": max_turns, "done": False,
            "persona": {"id": persona, "name": PERSONAS[persona]["en"], "role": PERSONAS[persona]["role"]}, "style": style}


def _decide(st, score, criteria):
    """Returns (move, reason). Explainable adaptive policy.
    Style changes only the follow-up order, never the score: demanding pushes depth before simplifying."""
    tid = st["current"]["task_id"]
    used = st["used"].setdefault(tid, [])
    if st.get("style") == "demanding" and score == 2 and "harder" not in used and tid in TWIST:
        return "harder", "scored 2/4 in a demanding interview, so push for depth"
    if score >= 3 and "harder" not in used and tid in TWIST:
        return "harder", f"scored {score}/4, so a harder follow-up checks depth"
    if score == 2 and "probe" not in used:
        for k in ("example", "reasoning", "tradeoff_or_check"):
            if not criteria.get(k):
                return "probe:" + k, f"scored 2/4 and the answer had no {k.replace('_', ' ')}, so ask for it"
    if score <= 1 and "easier" not in used and tid in EASY:
        return "easier", f"scored {score}/4, so rephrase more simply with a hint"
    return "next", "enough evidence for this task"


def _phrase(st, move, base_text):
    """Optional: LLM rewrites the chosen follow-up to sound natural and refer to the answer."""
    if not config.llm_ready():
        return base_text
    last = st["turns"][-1]
    out = llm.complete_json(
        f"You are {PERSONAS[st.get('persona', 'meera')]['en']}, a warm, fair job interviewer for entry level roles in India. "
        "Rewrite the follow-up question so it naturally refers to the candidate's last answer. "
        "Keep the same intent, one or two short sentences, same language as given. "
        'Never judge accent or grammar. Return JSON {"text": "..."}',
        f"Language: {st['lang']}\nPrevious question: {last['question']}\nCandidate answer: {last['answer']}\n"
        f"Follow-up intent ({move}): {base_text}")
    t = (out or {}).get("text")
    return t if isinstance(t, str) and 5 < len(t) < 400 else base_text


# Proctoring. The browser sends cumulative counters; the server keeps only known numeric fields
# and grades them. Signals are for human review, never an automatic fail.
PROCTOR_FIELDS = ("tab_hidden", "hidden_s", "blur", "blur_s", "fs_exits", "paste_blocked", "copy_blocked", "bulk_insert",
                  "robotic_typing", "devtools", "split_screen", "multi_screen", "no_face_s", "multi_face", "look_away_s", "camera_off")
PROCTOR_W = {"tab_hidden": 2, "blur": 1, "fs_exits": 2, "paste_blocked": 2, "bulk_insert": 3, "robotic_typing": 3, "devtools": 3,
             "split_screen": 2, "multi_screen": 3, "multi_face": 3}


def proctor_grade(p):
    if not p:
        return None
    p = {k: max(0, int(p.get(k) or 0)) for k in PROCTOR_FIELDS}
    pts = sum(min(p[k], 5) * w for k, w in PROCTOR_W.items())
    pts += p["hidden_s"] // 10 + p["blur_s"] // 15 + p["no_face_s"] // 10 + p["look_away_s"] // 15 + (4 if p["camera_off"] else 0)
    p["points"] = pts
    p["risk"] = "clear" if pts < 4 else "review" if pts < 12 else "high"
    return p


def answer(iid, text, mode="text", ms=0, integrity=None):
    row, st = _load(iid)
    if integrity:
        st["integrity"] = proctor_grade(integrity)
    if row["status"] != "active":
        raise ValueError("interview finished")
    q, lang = st["current"], st["lang"]
    tid = q["task_id"]
    prior = " ".join(t["answer"] for t in st["turns"] if t["task_id"] == tid)
    combined = (prior + " " + text).strip()
    sc = scorer.score(tid, combined, lang)
    move, why = _decide(st, sc["score"], sc.get("criteria", {}))
    st["turns"].append({"task_id": tid, "kind": q["kind"], "question": q["text"], "answer": text, "mode": mode,
                        "ms": ms, "score": sc["score"], "criteria": sc.get("criteria", {}), "quotes": sc.get("quotes", []),
                        "reason": sc.get("reason", ""), "scorer": sc.get("scorer"), "move": move, "why": why})
    st.setdefault("task_scores", {})[tid] = sc
    hf = _hi_forms(st.get("persona", "meera"))
    react = _t(SAY["good"] if sc["score"] >= 3 else SAY["ok"] if sc["score"] == 2 else SAY["soft"], lang, **hf)
    if st.get("style") == "demanding" and sc["score"] >= 2:
        react = _t(SAY["neutral"], lang)
    max_turns = st.get("max_turns", MAX_TURNS)
    nxt = None
    if len(st["turns"]) < max_turns:
        if move == "harder":
            nxt = _q(tid, "harder", _phrase(st, move, _t(TWIST[tid], lang)))
        elif move.startswith("probe:"):
            nxt = _q(tid, "probe", _phrase(st, move, _t(PROBE[move.split(":")[1]], lang)))
        elif move == "easier":
            nxt = _q(tid, "easier", _t(EASY[tid], lang))
        elif st["ti"] + 1 < len(st["tasks"]):
            st["ti"] += 1
            ntid = st["tasks"][st["ti"]]
            t = items.TASKS[ntid]
            nxt = _q(ntid, "main", t.get(lang) or t["en"], t.get("code"))
            react += " " + _t(SAY["next"], lang)
        if nxt:
            st["used"].setdefault(nxt["task_id"], []).append(nxt["kind"])
    st["current"] = nxt
    _save(iid, st)
    done = nxt is None
    say = react + " " + (nxt["text"] if nxt else _t(SAY["bye"], lang, name=st["name"]))
    return {"interview_id": iid, "say": say, "question": nxt, "turn": len(st["turns"]), "max_turns": max_turns,
            "done": done, "last": {"score": sc["score"], "move": move, "why": why, "task_id": tid,
                                   "criteria": sc.get("criteria", {}), "quotes": sc.get("quotes", []),
                                   "reason": sc.get("reason", "")}}


def finish(iid):
    """Writes interview evidence (one row per task skill). Idempotent."""
    row, st = _load(iid)
    if row["status"] == "done":
        return st
    with db.conn() as c:
        for tid, sc in st.get("task_scores", {}).items():
            turns = [t for t in st["turns"] if t["task_id"] == tid]
            path = " -> ".join(f"{t['kind']}({t['score']})" for t in turns)
            for s in items.TASKS[tid]["skills"]:
                detail = {"text": f"Interview task {tid}: rubric {sc['score']}/4 after {len(turns)} turn(s) [{path}]. {sc.get('reason', '')}",
                          "quotes": sc.get("quotes", []), "scorer": sc.get("scorer"), "interview_id": iid,
                          "criteria": sc.get("criteria", {}), "proctor": st.get("integrity")}
                c.execute("INSERT INTO evidence(learner_id,skill_id,source,level,detail_json,created_at) VALUES(?,?,?,?,?,?)",
                          (row["learner_id"], s, "interview", sc["score"], db.dumps(detail), db.now()))
    _save(iid, st, "done")
    return st


def transcript(iid):
    row, st = _load(iid)
    return {"interview_id": iid, "status": row["status"], "lang": st["lang"], "turns": st["turns"],
            "tasks": st["tasks"], "integrity": st.get("integrity")}
