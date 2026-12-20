"""Item presentation: multilingual wrappers, MCQ options, fresh numeric
variants of code items (anti-cheat: answers cannot be memorised or shared),
and the open performance tasks (case, explain, project, bug report...)."""
import contextlib
import io
import random
import re

from functools import lru_cache

from . import data, fielditems, labs, paramitems, simitems  # simitems registers dose-maths items into fielditems

LANGS = ["en", "hi", "kn"]

PREDICT_HEAD = {
    "en": "Python code: what does it print?",
    "hi": "Python कोड: यह क्या प्रिंट करेगा?",
    "kn": "Python ಕೋಡ್: ಇದು ಏನನ್ನು ಪ್ರಿಂಟ್ ಮಾಡುತ್ತದೆ?",
}

# MCQ: translations + options (kit gives only the key, distractors written here)
MCQ = {
    "I026": {"hi": "कौन सा SQL शब्द नतीजों से दोहराई गई पंक्तियाँ हटाता है?",
             "kn": "ಫಲಿತಾಂಶದಿಂದ ಪುನರಾವರ್ತಿತ ಸಾಲುಗಳನ್ನು ತೆಗೆಯುವ SQL ಪದ ಯಾವುದು?",
             "opts": ["DISTINCT", "UNIQUE ROWS", "GROUP", "REMOVE"]},
    "I027": {"hi": "ग्रुपिंग के बाद पंक्तियों को कौन सा क्लॉज़ फ़िल्टर करता है?",
             "kn": "ಗುಂಪು ಮಾಡಿದ ನಂತರ ಸಾಲುಗಳನ್ನು ಫಿಲ್ಟರ್ ಮಾಡುವ ಕ್ಲಾಸ್ ಯಾವುದು?",
             "opts": ["HAVING", "WHERE", "ORDER BY", "LIMIT"]},
    "I028": {"hi": "टेबल का वह कॉलम जो हर पंक्ति को अलग पहचान देता है, क्या कहलाता है?",
             "kn": "ಪ್ರತಿ ಸಾಲನ್ನು ವಿಶಿಷ್ಟವಾಗಿ ಗುರುತಿಸುವ ಕಾಲಮ್ ಅನ್ನು ಏನೆಂದು ಕರೆಯುತ್ತಾರೆ?",
             "opts": ["primary key", "foreign key", "index", "default value"]},
    "I029": {"hi": "कौन सा git कमांड staged बदलावों को हिस्ट्री में सेव करता है?",
             "kn": "staged ಬದಲಾವಣೆಗಳನ್ನು ಇತಿಹಾಸದಲ್ಲಿ ಉಳಿಸುವ git ಆಜ್ಞೆ ಯಾವುದು?",
             "opts": ["git commit", "git push", "git add", "git save"]},
    "I030": {"hi": "कौन सा कमांड रिमोट रिपॉज़िटरी को आपके कंप्यूटर पर कॉपी करता है?",
             "kn": "ರಿಮೋಟ್ ರೆಪೊಸಿಟರಿಯನ್ನು ನಿಮ್ಮ ಕಂಪ್ಯೂಟರ್‌ಗೆ ನಕಲಿಸುವ ಆಜ್ಞೆ ಯಾವುದು?",
             "opts": ["git clone", "git pull", "git fetch", "git copy"]},
    "I031": {"hi": "कौन सा प्रोटोकॉल वेबसाइट के नाम को IP पते में बदलता है?",
             "kn": "ವೆಬ್‌ಸೈಟ್ ಹೆಸರನ್ನು IP ವಿಳಾಸಕ್ಕೆ ಬದಲಾಯಿಸುವ ಪ್ರೋಟೋಕಾಲ್ ಯಾವುದು?",
             "opts": ["DNS", "HTTP", "DHCP", "FTP"]},
    "I032": {"hi": "राउटर मुख्य रूप से क्या करता है?",
             "kn": "ರೌಟರ್ ಮುಖ್ಯವಾಗಿ ಏನು ಮಾಡುತ್ತದೆ?",
             "opts": ["forwards packets between networks", "stores website files",
                      "gives power to the computer", "speeds up the CPU"]},
    "I033": {"hi": "Excel का कौन सा फ़ंक्शन किसी रेंज के पहले कॉलम में मान खोजता है?",
             "kn": "ರೇಂಜ್‌ನ ಮೊದಲ ಕಾಲಮ್‌ನಲ್ಲಿ ಮೌಲ್ಯ ಹುಡುಕುವ Excel ಫಂಕ್ಷನ್ ಯಾವುದು?",
             "opts": ["VLOOKUP", "SUMIF", "CONCAT", "COUNT"]},
    "I034": {"hi": "Excel में $A$1 का क्या मतलब है?",
             "kn": "Excel ನಲ್ಲಿ $A$1 ಎಂದರೆ ಏನು?",
             "opts": ["absolute reference", "relative reference", "currency format", "error value"]},
    "I035": {"hi": "क्रम में लगी सूची का बीच वाला मान क्या कहलाता है?",
             "kn": "ಕ್ರಮಗೊಳಿಸಿದ ಪಟ್ಟಿಯ ಮಧ್ಯದ ಮೌಲ್ಯವನ್ನು ಏನೆಂದು ಕರೆಯುತ್ತಾರೆ?",
             "opts": ["median", "mean", "mode", "range"]},
    "I036": {"hi": "जो मान बाकी सबसे बहुत दूर हो, उसे क्या कहते हैं?",
             "kn": "ಉಳಿದವುಗಳಿಂದ ತುಂಬಾ ದೂರವಿರುವ ಮೌಲ್ಯವನ್ನು ಏನೆನ್ನುತ್ತಾರೆ?",
             "opts": ["outlier", "median", "average", "variance"]},
    "I037": {"hi": "कौन सा HTML टैग लिंक बनाता है?",
             "kn": "ಲಿಂಕ್ ರಚಿಸುವ HTML ಟ್ಯಾಗ್ ಯಾವುದು?",
             "opts": ["a", "link", "href", "p"]},
    "I038": {"hi": "JSON का पूरा नाम क्या है?",
             "kn": "JSON ನ ಪೂರ್ಣ ರೂಪ ಏನು?",
             "opts": ["JavaScript Object Notation", "Java Source Object Network",
                      "JavaScript Online Node", "Joined Simple Object Names"]},
    "I039": {"hi": "कोड के एक छोटे हिस्से को अकेले टेस्ट करना क्या कहलाता है?",
             "kn": "ಕೋಡ್‌ನ ಒಂದು ಸಣ್ಣ ಭಾಗವನ್ನು ಪ್ರತ್ಯೇಕವಾಗಿ ಪರೀಕ್ಷಿಸುವುದನ್ನು ಏನೆನ್ನುತ್ತಾರೆ?",
             "opts": ["unit testing", "load testing", "user testing", "system testing"]},
    "I040": {"hi": "कौन सा Linux कमांड फ़ोल्डर की फ़ाइलें दिखाता है?",
             "kn": "ಫೋಲ್ಡರ್‌ನ ಫೈಲ್‌ಗಳನ್ನು ತೋರಿಸುವ Linux ಆಜ್ಞೆ ಯಾವುದು?",
             "opts": ["ls", "cd", "pwd", "mkdir"]},
}

_SAFE_BUILTINS = {"print": print, "sum": sum, "len": len, "range": range}


def run_snippet(code):
    """Runs a snippet from OUR OWN item templates (never user input)."""
    buf = io.StringIO()
    with contextlib.redirect_stdout(buf):
        exec(code, {"__builtins__": _SAFE_BUILTINS}, {})
    return buf.getvalue().strip()


def make_variant(item, rng):
    """Fresh numbers, same structure, so difficulty stays comparable.
    range(N) moves by -1..+2 and the multiplier/modulus by -1..+1 (min 2)."""
    code = item["prompt"].split("\n", 1)[1]
    m_range = re.search(r"range\((\d+)\)", code)
    m_k = re.search(r"(?:x\*|%)(\d+)", code)
    if not m_range or not m_k:
        return code, item["answer"]
    n = int(m_range.group(1)) + rng.choice([-1, 1, 2])
    k = max(2, int(m_k.group(1)) + rng.choice([-1, 0, 1]))
    code = code.replace(f"range({m_range.group(1)})", f"range({n})")
    code = re.sub(r"(x\*|%)" + m_k.group(1), lambda m: f"{m.group(1)}{k}", code)
    return code, run_snippet(code)


@lru_cache
def all_items():
    """Kit item bank + interactive performance items (parsons, spot, bugline)
    + items for the extra career fields (numeric generators and fact MCQs)
    + job simulations for the Sandbox (simitems)."""
    return {**data.item_bank(), **labs.bank(), **fielditems.bank(), **simitems.bank(), **paramitems.bank()}


# Applied (doing) items are preferred over recall MCQ when information is close.
KIND_WEIGHT = {"mcq": 0.7, "predict_output": 1.0, "parsons": 1.1, "spot": 1.1, "bugline": 1.15, "sort": 1.1, "slider": 1.1,
               "fixline": 1.2, "livechart": 1.15, "livelog": 1.15, "hotspot": 1.15}


def present_ex(item, lang, rng, seed=None):
    """Like present, plus checker extras (tol, fix). Items with a template (paramitems) get fresh numbers, names and
    data per learner and attempt: seed is "learner:session", so a reload shows the same question and nobody else does."""
    if paramitems.has(item["id"]):
        return paramitems.present(item, lang if lang in LANGS else "en", seed or str(rng.random()))
    pub, ans = present(item, lang, rng)
    return pub, ans, {}


def present(item, lang, rng):
    """Returns (public payload, secret answer). Answer never leaves the server."""
    lang = lang if lang in LANGS else "en"
    if simitems.is_own(item["id"]):
        return simitems.present(item, lang, rng)
    if fielditems.is_field(item["id"]):
        return fielditems.present(item, lang, rng)
    if item["type"] in ("parsons", "spot", "bugline"):
        return labs.present(item, lang, rng)
    if item["type"] == "predict_output":
        code, answer = make_variant(item, rng)
        return {"item_id": item["id"], "skill_id": item["skill_id"], "kind": "predict_output",
                "head": PREDICT_HEAD[lang], "code": code}, answer
    meta = MCQ.get(item["id"], {})
    q = meta.get(lang) if lang != "en" else None
    opts = list(meta.get("opts", [item["answer"]]))
    rng.shuffle(opts)
    return {"item_id": item["id"], "skill_id": item["skill_id"], "kind": "mcq",
            "head": q or item["prompt"], "options": opts}, item["answer"]


_NUM_RX = re.compile(r"-?\d+(?:\.\d+)?(?:\s*/\s*-?\d+(?:\.\d+)?)?")


def parse_number(text):
    """First number in the text: '1,250.5', 'Rs 1250', '12.5 %', '-3', '5/36' (fraction). None if none."""
    t = str(text).replace(",", "").replace("\u2212", "-").replace("\u20b9", "").strip().lower()
    t = re.sub(r"(?<=\d)\s+(?=\d)", "", t)  # '1 250' -> '1250'
    t = re.sub(r"(?<![\d])\.(?=\d)", "0.", t)
    m = _NUM_RX.search(t)
    if not m:
        return None
    s = m.group(0).replace(" ", "")
    try:
        if "/" in s:
            a, b = s.split("/")
            return float(a) / float(b) if float(b) else None
        return float(s)
    except ValueError:
        return None


def check(answer_given, answer_key, tol=None):
    """tol None: exact text (spaces and case ignored). tol [abs, rel]: numeric, passes within either.
    tol 'bin': binary strings compared by value (leading zeros optional)."""
    norm = lambda s: re.sub(r"\s+", " ", str(s).strip().lower())
    if tol == "bin":
        g, k = re.sub(r"[\s_]", "", str(answer_given)), str(answer_key)
        return bool(re.fullmatch(r"[01]+", g)) and int(g, 2) == int(k, 2)
    if tol:
        g, k = parse_number(answer_given), parse_number(answer_key)
        if g is None or k is None:
            return norm(answer_given) == norm(answer_key)
        a, r = tol
        return abs(g - k) <= max(a, r * abs(k)) + 1e-9
    return norm(answer_given) == norm(answer_key)


# ---------- open performance tasks ----------
# P1..P3 come from the kit. P4..P7 are added so every role has a task that
# shows skill by doing, not by recall. Each task lists the skills it evidences.
TASKS = {
    "P1": {"skills": ["S17", "S05"], "kind": "explain",
           "en": data.prompts()["P1"],
           "hi": "एक दुकानदार को अपने शब्दों में समझाइए कि डेटाबेस इंडेक्स क्या होता है।",
           "kn": "ಡೇಟಾಬೇಸ್ ಇಂಡೆಕ್ಸ್ ಎಂದರೇನು ಎಂದು ಅಂಗಡಿ ಮಾಲೀಕರಿಗೆ ನಿಮ್ಮದೇ ಮಾತುಗಳಲ್ಲಿ ವಿವರಿಸಿ."},
    "P2": {"skills": ["S32", "S11", "S26"], "kind": "case",
           "en": data.prompts()["P2"],
           "hi": "केस: एक छोटी ऑनलाइन दुकान की बिक्री पिछले महीने 20% गिर गई। आप सबसे पहले क्या जाँचेंगे, और क्यों?",
           "kn": "ಕೇಸ್: ಒಂದು ಸಣ್ಣ ಆನ್‌ಲೈನ್ ಅಂಗಡಿಯ ಮಾರಾಟ ಕಳೆದ ತಿಂಗಳು 20% ಕುಸಿಯಿತು. ನೀವು ಮೊದಲು ಏನನ್ನು ಪರಿಶೀಲಿಸುತ್ತೀರಿ, ಏಕೆ?"},
    "P3": {"skills": ["S18", "S07", "S32"], "kind": "project",
           "en": data.prompts()["P3"],
           "hi": "आपने बनाया हुआ एक प्रोजेक्ट बताइए। उसमें आपका हिस्सा क्या था, और क्या गलत हुआ?",
           "kn": "ನೀವು ಮಾಡಿದ ಒಂದು ಪ್ರಾಜೆಕ್ಟ್ ಬಗ್ಗೆ ಹೇಳಿ. ಅದರಲ್ಲಿ ನಿಮ್ಮ ಪಾತ್ರ ಏನು, ಮತ್ತು ಏನು ತಪ್ಪಾಯಿತು?"},
    "P4": {"skills": ["S16", "S31", "S30", "S09"], "kind": "bug_report",
           "en": "A shopping app's 'Pay' button does nothing on some phones. Write the bug report you would send to the developer.",
           "hi": "एक शॉपिंग ऐप का 'Pay' बटन कुछ फ़ोन पर कुछ नहीं करता। डेवलपर को भेजने के लिए बग रिपोर्ट लिखिए।",
           "kn": "ಒಂದು ಶಾಪಿಂಗ್ ಆ್ಯಪ್‌ನ 'Pay' ಬಟನ್ ಕೆಲವು ಫೋನ್‌ಗಳಲ್ಲಿ ಕೆಲಸ ಮಾಡುತ್ತಿಲ್ಲ. ಡೆವಲಪರ್‌ಗೆ ಕಳುಹಿಸುವ ಬಗ್ ವರದಿ ಬರೆಯಿರಿ."},
    "P5": {"skills": ["S24", "S23", "S16"], "kind": "customer",
           "en": "A customer is angry: their office internet stopped working before an important meeting. Write what you would say and do, step by step.",
           "hi": "एक ग्राहक नाराज़ है: ज़रूरी मीटिंग से पहले उनके ऑफ़िस का इंटरनेट बंद हो गया। आप क्या कहेंगे और क्या करेंगे, कदम दर कदम लिखिए।",
           "kn": "ಒಬ್ಬ ಗ್ರಾಹಕರು ಕೋಪಗೊಂಡಿದ್ದಾರೆ: ಮುಖ್ಯ ಮೀಟಿಂಗ್ ಮುನ್ನ ಅವರ ಕಚೇರಿಯ ಇಂಟರ್ನೆಟ್ ನಿಂತುಹೋಯಿತು. ನೀವು ಏನು ಹೇಳುತ್ತೀರಿ ಮತ್ತು ಮಾಡುತ್ತೀರಿ, ಹಂತ ಹಂತವಾಗಿ ಬರೆಯಿರಿ."},
    "P6": {"skills": ["S07", "S01"], "kind": "debug",
           "code": "def average(marks):\n    total = 0\n    for m in marks:\n        total += m\n    return total / len(marks)\n\nprint(average([]))",
           "en": "This code crashes. Why does it crash, and how would you fix it so it is safe?",
           "hi": "यह कोड क्रैश होता है। क्यों होता है, और इसे सुरक्षित बनाने के लिए आप क्या ठीक करेंगे?",
           "kn": "ಈ ಕೋಡ್ ಕ್ರ್ಯಾಶ್ ಆಗುತ್ತದೆ. ಏಕೆ, ಮತ್ತು ಅದನ್ನು ಸುರಕ್ಷಿತವಾಗಿಸಲು ಹೇಗೆ ಸರಿಪಡಿಸುತ್ತೀರಿ?"},
    "P7": {"skills": ["S26", "S27", "S17"], "kind": "requirements",
           "en": "A tailoring shop owner wants 'an app for orders'. What questions would you ask before building anything, and why?",
           "hi": "एक दर्ज़ी की दुकान के मालिक को 'ऑर्डर के लिए ऐप' चाहिए। कुछ भी बनाने से पहले आप कौन से सवाल पूछेंगे, और क्यों?",
           "kn": "ಒಬ್ಬ ಟೈಲರ್ ಅಂಗಡಿ ಮಾಲೀಕರಿಗೆ 'ಆರ್ಡರ್‌ಗಳಿಗಾಗಿ ಆ್ಯಪ್' ಬೇಕು. ಏನನ್ನಾದರೂ ಮಾಡುವ ಮೊದಲು ನೀವು ಯಾವ ಪ್ರಶ್ನೆಗಳನ್ನು ಕೇಳುತ್ತೀರಿ, ಏಕೆ?"},
}


def task_public(pid, lang):
    t = TASKS[pid]
    out = {"task_id": pid, "kind": t["kind"], "skills": t["skills"],
           "prompt": t.get(lang) or t["en"]}
    if "code" in t:
        out["code"] = t["code"]
    return out


def tasks_for_role(role_id, limit=2):
    """Pick open tasks that cover the role's skills best (greedy set cover)."""
    need = {s["skill_id"] for s in data.roles()[role_id]["required_skills"]}
    chosen, covered = [], set()
    while len(chosen) < limit:
        best = max((p for p in TASKS if p not in chosen),
                   key=lambda p: (len((set(TASKS[p]["skills"]) & need) - covered), p in ("P1", "P2", "P3")))
        gain = (set(TASKS[best]["skills"]) & need) - covered
        if not gain and chosen:
            break
        chosen.append(best)
        covered |= gain
    return chosen


# Workplace tasks for the extra career fields (content/tasks.json): same shape as above.
for _tid, _t in data.content_tasks().items():
    TASKS[_tid] = {"skills": _t["skills"], "kind": _t["kind"], "en": _t["en"], "hi": _t["hi"], "kn": _t["kn"],
                   "field": _t.get("field")}
