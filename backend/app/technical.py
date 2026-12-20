"""Technical round: a proctored, hands-on task the AI interviewer watches, then questions the candidate about.

TASK REGISTRY. Every task is a dict in TASKS with a `kind`. A kind (KINDS) knows how to
  serve(task, rng, lang)   -> the public payload the browser renders (never hidden tests or answers)
  grade(task, st, sub)     -> correctness 0-4 + approach 0-4, each with plain reasons (deterministic)
  followups(task, st, lang) -> 2 or 3 offline follow-up questions about the candidate's own work
To add a skill: add tasks of an existing kind (code, logic, circuit), or a new kind with those three functions.

TRUST MODEL. Code runs in the candidate's browser (Web Worker, time limit). Sample tests are public. Hidden test
INPUTS are drawn fresh per attempt and sent only at submit; the expected outputs never leave the server, which
compares the outputs the browser returns. A determined cheater could still tamper with the browser, which is why
the round is proctored, the follow-up questions probe understanding of THEIR code, and a human reviews flags.

RUBRIC (explainable, integrity separate and never part of the score):
  correctness 50% : share of tests passed (hidden tests count double), or the answer / measured value vs target
  approach    25% : fixed rules on the code or the working (hash map vs nested loops, intermediate values shown,
                    calculation before measuring); the model may refine it when one is configured
  explanation 25% : the 2 to 3 spoken or typed follow-up answers, 0-4 each
"""
import json
import math
import random
import re

from . import canvas, config, llm

E12 = [1.0, 1.2, 1.5, 1.8, 2.2, 2.7, 3.3, 3.9, 4.7, 5.6, 6.8, 8.2]
NAMES = ["Asha", "Ravi", "Meena", "Imran", "Kavya", "Suresh", "Fatima", "Arjun", "Divya", "Neha"]


def _tr(d, lang, **kw):
    s = d.get(lang) or d["en"]
    return s.format(**kw) if kw else s


def canon(x):
    return json.dumps(x, sort_keys=True, separators=(",", ":"), ensure_ascii=False)


def _strip_comments(code, lang):
    if lang == "py":
        return re.sub(r"#[^\n]*", "", code)
    return re.sub(r"//[^\n]*|/\*.*?\*/", "", code, flags=re.S)


def nested_loops(code, lang):
    """True when a loop sits inside another loop (rough, explainable: Python by indent, JS by braces)."""
    code = _strip_comments(code or "", lang)
    if lang == "py":
        stack = []
        for ln in code.splitlines():
            s = ln.strip()
            if not s:
                continue
            ind = len(ln) - len(ln.lstrip())
            while stack and ind <= stack[-1]:
                stack.pop()
            if re.match(r"(for|while)\b", s):
                if stack:
                    return True
                stack.append(ind)
        return False
    depth, loops, pending = 0, [], False
    for m in re.finditer(r"\b(for|while)\b|\.forEach\(|[{}]", code):
        tok = m.group(0)
        if tok == "{":
            depth += 1
            if pending:
                loops.append(depth)
                pending = False
        elif tok == "}":
            loops = [d for d in loops if d < depth]
            depth -= 1
        else:
            if loops:
                return True
            pending = True
    return False


# ---------------------------------------------------------------- coding tasks (reference in Python, inputs drawn per attempt)
def _two_sum_ref(nums, target):
    seen = {}
    for i, v in enumerate(nums):
        if target - v in seen:
            return [seen[target - v], i]
        seen[v] = i
    return []


def _two_sum_gen(rng, n):
    while True:
        vals = rng.sample(range(-40 * n, 40 * n), n)
        i, j = sorted(rng.sample(range(n), 2))
        t = vals[i] + vals[j]
        seen, pairs = set(), 0
        for v in vals:
            if t - v in seen:
                pairs += 1
            seen.add(v)
        if pairs == 1:
            return [vals, t]


def _pal_ref(s):
    t = [c.lower() for c in s if c.isascii() and c.isalnum()]
    return t == t[::-1]


def _pal_gen(rng, n):
    letters = "abcdefghijklmnopqrstuvwxyz0123456789"
    half = [rng.choice(letters) for _ in range(n)]
    core = half + ([rng.choice(letters)] if rng.random() < .5 else []) + half[::-1]
    if rng.random() < .5:
        k = rng.randrange(len(core))
        core[k] = rng.choice([c for c in letters if c != core[k]])
    out = []
    for c in core:
        out.append(c.upper() if rng.random() < .3 else c)
        if rng.random() < .2:
            out.append(rng.choice(" ,.!?:'-"))
    return ["".join(out)]


def _uniq_ref(s):
    cnt = {}
    for c in s:
        cnt[c] = cnt.get(c, 0) + 1
    for i, c in enumerate(s):
        if cnt[c] == 1:
            return i
    return -1


def _uniq_gen(rng, n):
    pool = rng.sample("abcdefghijklmnopqrstuvwxyz", rng.randint(3, 8))
    s = [rng.choice(pool) for _ in range(n)]
    return ["".join(s)]


def _merge_ref(a, b):
    return sorted(a + b)


def _merge_gen(rng, n):
    return [sorted(rng.randint(-500, 500) for _ in range(rng.randint(0, n))), sorted(rng.randint(-500, 500) for _ in range(rng.randint(0, n)))]


def _maxsub_ref(nums):
    best = cur = nums[0]
    for v in nums[1:]:
        cur = max(v, cur + v)
        best = max(best, cur)
    return best


def _maxsub_gen(rng, n):
    return [[rng.randint(-100, 100) for _ in range(n)]]


def _flat_ref(items):
    out = []
    for x in items:
        out.extend(_flat_ref(x) if isinstance(x, list) else [x])
    return out


def _flat_gen(rng, n):
    def build(depth, budget):
        out = []
        for _ in range(rng.randint(0, 4)):
            if depth < 6 and rng.random() < .35:
                out.append(build(depth + 1, budget))
            else:
                out.append(rng.randint(-99, 99))
        return out
    return [[build(0, n) for _ in range(max(1, n // 4))]]


def _bal_ref(s):
    pair, st = {")": "(", "]": "[", "}": "{"}, []
    for c in s:
        if c in "([{":
            st.append(c)
        elif c in pair:
            if not st or st.pop() != pair[c]:
                return False
    return not st


def _bal_gen(rng, n):
    s, st = [], []
    for _ in range(n):
        r = rng.random()
        if st and r < .4:
            s.append({"(": ")", "[": "]", "{": "}"}[st.pop()])
        elif r < .85:
            c = rng.choice("([{")
            st.append(c)
            s.append(c)
        else:
            s.append(rng.choice("ab xy1"))
    while st:
        s.append({"(": ")", "[": "]", "{": "}"}[st.pop()])
    if rng.random() < .5 and s:
        k = rng.randrange(len(s))
        if s[k] in "()[]{}":
            s[k] = rng.choice([c for c in "()[]{}" if c != s[k]])
    return ["".join(s)]


def _top_ref(orders, n):
    tot = {}
    for o in orders:
        tot[o["customer"]] = tot.get(o["customer"], 0) + o["amount"]
    return [c for c, _ in sorted(tot.items(), key=lambda x: (-x[1], x[0]))[:n]]


def _top_gen(rng, n):
    people = rng.sample(NAMES, rng.randint(3, len(NAMES)))
    orders = [{"customer": rng.choice(people), "amount": rng.randint(1, 60) * 10} for _ in range(n)]
    return [orders, rng.randint(1, 4)]


HASH = r"new Map|new Set|=\s*\{\s*\}|dict\(|\bset\(|\{\s*\}|Counter\(|defaultdict|\.has\(|\.get\("
CODE_TASKS = {
    "C1": {"slug": "two_sum", "fn": {"js": "twoSum", "py": "two_sum"}, "params": ["nums", "target"], "level": "easy", "minutes": 20,
           "skills": ["S06", "S32"], "topic": "hashing",
           "title": {"en": "Two numbers that add up", "hi": "जोड़ में लक्ष्य वाले दो नंबर", "kn": "ಮೊತ್ತ ಗುರಿಗೆ ಸಮನಾದ ಎರಡು ಸಂಖ್ಯೆಗಳು"},
           "text": {"en": "Given a list of whole numbers `nums` and a number `target`, return the positions [i, j] (i < j) of the two numbers that add up to `target`. There is exactly one such pair.",
                    "hi": "पूर्ण संख्याओं की सूची `nums` और एक संख्या `target` दी है। उन दो संख्याओं की जगहें [i, j] (i < j) लौटाइए जिनका जोड़ `target` है। ऐसा ठीक एक जोड़ा है।",
                    "kn": "ಪೂರ್ಣ ಸಂಖ್ಯೆಗಳ ಪಟ್ಟಿ `nums` ಮತ್ತು ಒಂದು ಸಂಖ್ಯೆ `target` ಕೊಡಲಾಗಿದೆ. ಮೊತ್ತ `target` ಆಗುವ ಎರಡು ಸಂಖ್ಯೆಗಳ ಸ್ಥಾನಗಳು [i, j] (i < j) ಹಿಂತಿರುಗಿಸಿ. ಅಂಥ ಜೋಡಿ ಒಂದೇ ಇರುತ್ತದೆ."},
           "samples": [[[2, 7, 11, 15], 9], [[3, 2, 4], 6]], "fixed": [[[3, 3], 6], [[-4, 11, 7, -1], 6], [[0, 5, 0], 0]],
           "ref": _two_sum_ref, "gen": _two_sum_gen, "sizes": [8, 60, 3000],
           "prefer": [(HASH, 2, "Used a hash map or set: one pass, about O(n).")],
           "avoid": [("nested", -1, "Two nested loops: about O(n^2), slow on big lists.")],
           "hint": {"en": "For each number, the partner you need is target minus that number. Can you remember the numbers you have already seen?",
                    "hi": "हर संख्या के लिए ज़रूरी साथी है target घटा वह संख्या। क्या आप पहले देखी संख्याएँ याद रख सकते हैं?",
                    "kn": "ಪ್ರತಿ ಸಂಖ್ಯೆಗೆ ಬೇಕಾದ ಜೋಡಿ target ಕಳೆದು ಆ ಸಂಖ್ಯೆ. ಈಗಾಗಲೇ ನೋಡಿದ ಸಂಖ್ಯೆಗಳನ್ನು ನೆನಪಿಡಬಹುದೇ?"}},
    "C2": {"slug": "is_palindrome", "fn": {"js": "isPalindrome", "py": "is_palindrome"}, "params": ["s"], "level": "easy", "minutes": 15,
           "skills": ["S06", "S07"], "topic": "two pointers",
           "title": {"en": "Palindrome check", "hi": "पैलिंड्रोम जाँच", "kn": "ಪ್ಯಾಲಿಂಡ್ರೋಮ್ ಪರಿಶೀಲನೆ"},
           "text": {"en": "Return true if the text `s` reads the same forwards and backwards, counting only letters and digits and ignoring upper or lower case. An empty text counts as a palindrome.",
                    "hi": "अगर टेक्स्ट `s` आगे से और पीछे से एक जैसा पढ़ा जाए तो true लौटाइए। सिर्फ़ अक्षर और अंक गिनें, छोटे-बड़े अक्षर का फ़र्क न करें। खाली टेक्स्ट पैलिंड्रोम माना जाता है।",
                    "kn": "ಪಠ್ಯ `s` ಮುಂದಿನಿಂದ ಮತ್ತು ಹಿಂದಿನಿಂದ ಒಂದೇ ರೀತಿ ಓದಿದರೆ true ಹಿಂತಿರುಗಿಸಿ. ಅಕ್ಷರಗಳು ಮತ್ತು ಅಂಕಿಗಳನ್ನು ಮಾತ್ರ ಎಣಿಸಿ, ದೊಡ್ಡ ಸಣ್ಣ ಅಕ್ಷರ ವ್ಯತ್ಯಾಸ ಬಿಡಿ. ಖಾಲಿ ಪಠ್ಯ ಪ್ಯಾಲಿಂಡ್ರೋಮ್."},
           "samples": [["A man, a plan, a canal: Panama"], ["race a car"]], "fixed": [[""], [".,!"], ["0P"], ["No 'x' in Nixon"]],
           "ref": _pal_ref, "gen": _pal_gen, "sizes": [5, 40, 2000],
           "prefer": [(r"\bwhile\b", 2, "Walked inward with two pointers: O(n) time, no extra copy."), (r"reverse|\[::-1\]", 1, "Compared with a reversed copy: O(n) time and O(n) extra memory.")],
           "avoid": [],
           "hint": {"en": "Clean the text first, or keep one pointer at each end and move them towards the middle, skipping anything that is not a letter or digit.",
                    "hi": "पहले टेक्स्ट साफ़ करें, या दोनों सिरों पर एक-एक पॉइंटर रखकर बीच की ओर बढ़ें, जो अक्षर या अंक नहीं है उसे छोड़ते जाएँ।",
                    "kn": "ಮೊದಲು ಪಠ್ಯ ಸ್ವಚ್ಛಗೊಳಿಸಿ, ಅಥವಾ ಎರಡೂ ತುದಿಗಳಲ್ಲಿ ಒಂದೊಂದು ಪಾಯಿಂಟರ್ ಇಟ್ಟು ಮಧ್ಯದ ಕಡೆ ಸರಿಸಿ, ಅಕ್ಷರ ಅಥವಾ ಅಂಕಿ ಅಲ್ಲದ್ದನ್ನು ಬಿಡಿ."}},
    "C3": {"slug": "first_unique", "fn": {"js": "firstUnique", "py": "first_unique"}, "params": ["s"], "level": "easy", "minutes": 15,
           "skills": ["S06", "S32"], "topic": "hashing",
           "title": {"en": "First letter that does not repeat", "hi": "पहला न दोहराने वाला अक्षर", "kn": "ಮೊದಲ ಪುನರಾವರ್ತನೆಯಾಗದ ಅಕ್ಷರ"},
           "text": {"en": "Given a text `s` of small letters, return the position of the first letter that appears only once. Return -1 if every letter repeats.",
                    "hi": "छोटे अक्षरों वाला टेक्स्ट `s` दिया है। उस पहले अक्षर की जगह लौटाइए जो सिर्फ़ एक बार आता है। अगर हर अक्षर दोहराता है तो -1 लौटाइए।",
                    "kn": "ಸಣ್ಣ ಅಕ್ಷರಗಳ ಪಠ್ಯ `s` ಕೊಡಲಾಗಿದೆ. ಒಮ್ಮೆ ಮಾತ್ರ ಬರುವ ಮೊದಲ ಅಕ್ಷರದ ಸ್ಥಾನ ಹಿಂತಿರುಗಿಸಿ. ಎಲ್ಲ ಅಕ್ಷರಗಳೂ ಪುನರಾವರ್ತನೆಯಾದರೆ -1 ಹಿಂತಿರುಗಿಸಿ."},
           "samples": [["swiss"], ["aabb"], ["hello"]], "fixed": [[""], ["z"], ["abcabcd"]],
           "ref": _uniq_ref, "gen": _uniq_gen, "sizes": [10, 200, 5000],
           "prefer": [(HASH + r"|\[0\]\s*\*\s*26|new Array\(26\)", 2, "Counted letters first, then one more pass: O(n).")],
           "avoid": [(r"\.count\(|indexOf\(.*\)\s*===?\s*.*lastIndexOf|lastIndexOf", -1, "count() or indexOf inside a loop: about O(n^2).")],
           "hint": {"en": "Two passes work well: first count how many times each letter appears, then find the first letter with count one.",
                    "hi": "दो बार चलना अच्छा है: पहले हर अक्षर गिनें, फिर पहला अक्षर ढूँढें जिसकी गिनती एक हो।",
                    "kn": "ಎರಡು ಸುತ್ತು ಚೆನ್ನಾಗಿ ಕೆಲಸ ಮಾಡುತ್ತದೆ: ಮೊದಲು ಪ್ರತಿ ಅಕ್ಷರ ಎಣಿಸಿ, ನಂತರ ಎಣಿಕೆ ಒಂದು ಇರುವ ಮೊದಲ ಅಕ್ಷರ ಹುಡುಕಿ."}},
    "C4": {"slug": "merge_sorted", "fn": {"js": "mergeSorted", "py": "merge_sorted"}, "params": ["a", "b"], "level": "easy", "minutes": 15,
           "skills": ["S06", "S32"], "topic": "two pointers",
           "title": {"en": "Merge two sorted lists", "hi": "दो क्रमबद्ध सूचियाँ जोड़ें", "kn": "ಎರಡು ಕ್ರಮಬದ್ಧ ಪಟ್ಟಿಗಳನ್ನು ಸೇರಿಸಿ"},
           "text": {"en": "`a` and `b` are lists sorted from small to large. Return one list with all their numbers, also sorted from small to large. Keep repeated numbers.",
                    "hi": "`a` और `b` छोटे से बड़े क्रम में लगी सूचियाँ हैं। उनकी सारी संख्याओं वाली एक सूची लौटाइए, वह भी छोटे से बड़े क्रम में। दोहराई संख्याएँ रहने दें।",
                    "kn": "`a` ಮತ್ತು `b` ಸಣ್ಣದರಿಂದ ದೊಡ್ಡದರ ಕ್ರಮದ ಪಟ್ಟಿಗಳು. ಅವುಗಳ ಎಲ್ಲ ಸಂಖ್ಯೆಗಳಿರುವ ಒಂದು ಪಟ್ಟಿ ಹಿಂತಿರುಗಿಸಿ, ಅದೂ ಸಣ್ಣದರಿಂದ ದೊಡ್ಡದರ ಕ್ರಮದಲ್ಲಿ. ಪುನರಾವರ್ತಿತ ಸಂಖ್ಯೆಗಳನ್ನು ಉಳಿಸಿ."},
           "samples": [[[1, 3, 5], [2, 4, 6]], [[], [1]]], "fixed": [[[], []], [[1, 1, 2], [1, 3]], [[-5, 0], [-7, -5, 9]]],
           "ref": _merge_ref, "gen": _merge_gen, "sizes": [6, 50, 3000],
           "prefer": [(r"\bwhile\b", 2, "Merged with two pointers: O(n + m), the expected approach.")],
           "avoid": [(r"\.sort\(|sorted\(", -1, "Joined and sorted again: O((n+m) log(n+m)); the inputs are already sorted.")],
           "hint": {"en": "Keep a pointer in each list. Each step, take the smaller of the two front numbers.",
                    "hi": "दोनों सूचियों में एक-एक पॉइंटर रखें। हर कदम पर आगे वाली दो संख्याओं में से छोटी लें।",
                    "kn": "ಪ್ರತಿ ಪಟ್ಟಿಯಲ್ಲಿ ಒಂದು ಪಾಯಿಂಟರ್ ಇಡಿ. ಪ್ರತಿ ಹೆಜ್ಜೆಯಲ್ಲಿ ಮುಂದಿರುವ ಎರಡು ಸಂಖ್ಯೆಗಳಲ್ಲಿ ಸಣ್ಣದನ್ನು ತೆಗೆದುಕೊಳ್ಳಿ."}},
    "C5": {"slug": "max_subarray", "fn": {"js": "maxSubarray", "py": "max_subarray"}, "params": ["nums"], "level": "medium", "minutes": 20,
           "skills": ["S06", "S32"], "topic": "arrays",
           "title": {"en": "Best run of days", "hi": "लगातार दिनों का सबसे अच्छा जोड़", "kn": "ಸತತ ದಿನಗಳ ಅತ್ಯುತ್ತಮ ಮೊತ್ತ"},
           "text": {"en": "`nums` is a shop's profit (or loss, negative) for each day. Return the largest total of any run of one or more days in a row.",
                    "hi": "`nums` हर दिन दुकान का मुनाफ़ा (या घाटा, ऋणात्मक) है। लगातार एक या अधिक दिनों का सबसे बड़ा कुल जोड़ लौटाइए।",
                    "kn": "`nums` ಪ್ರತಿದಿನದ ಅಂಗಡಿಯ ಲಾಭ (ಅಥವಾ ನಷ್ಟ, ಋಣ). ಸತತ ಒಂದು ಅಥವಾ ಹೆಚ್ಚು ದಿನಗಳ ಅತಿ ದೊಡ್ಡ ಒಟ್ಟು ಮೊತ್ತ ಹಿಂತಿರುಗಿಸಿ."},
           "samples": [[[-2, 1, -3, 4, -1, 2, 1, -5, 4]], [[5, 4, -1, 7, 8]]], "fixed": [[[-3, -1, -2]], [[7]], [[0, -1, 0]]],
           "ref": _maxsub_ref, "gen": _maxsub_gen, "sizes": [10, 300, 4000],
           "prefer": [(r"Math\.max|max\(", 1, "Kept a running best with max: the one-pass (Kadane) idea.")],
           "avoid": [("nested", -1, "Nested loops over start and end days: about O(n^2).")],
           "hint": {"en": "Walk once through the days. At each day decide: start a new run here, or extend the run that ended yesterday?",
                    "hi": "दिनों पर एक बार चलें। हर दिन तय करें: यहाँ से नया सिलसिला शुरू करें, या कल वाले को आगे बढ़ाएँ?",
                    "kn": "ದಿನಗಳ ಮೇಲೆ ಒಮ್ಮೆ ನಡೆಯಿರಿ. ಪ್ರತಿದಿನ ನಿರ್ಧರಿಸಿ: ಇಲ್ಲಿಂದ ಹೊಸ ಸರಣಿ ಶುರು ಮಾಡಬೇಕೇ, ಅಥವಾ ನಿನ್ನೆಯದನ್ನು ಮುಂದುವರಿಸಬೇಕೇ?"}},
    "C6": {"slug": "flatten", "fn": {"js": "flatten", "py": "flatten"}, "params": ["items"], "level": "medium", "minutes": 20,
           "skills": ["S06", "S32"], "topic": "recursion",
           "title": {"en": "Flatten nested lists", "hi": "नेस्टेड सूचियाँ सपाट करें", "kn": "ಗೂಡು ಪಟ್ಟಿಗಳನ್ನು ಚಪ್ಪಟೆ ಮಾಡಿ"},
           "text": {"en": "`items` is a list that can hold numbers and other lists, nested to any depth. Return one flat list of all the numbers, in the order they appear.",
                    "hi": "`items` एक सूची है जिसमें संख्याएँ और दूसरी सूचियाँ किसी भी गहराई तक हो सकती हैं। सारी संख्याओं की एक सपाट सूची लौटाइए, उसी क्रम में।",
                    "kn": "`items` ಸಂಖ್ಯೆಗಳು ಮತ್ತು ಇತರ ಪಟ್ಟಿಗಳನ್ನು ಯಾವುದೇ ಆಳದವರೆಗೆ ಹೊಂದಿರುವ ಪಟ್ಟಿ. ಎಲ್ಲ ಸಂಖ್ಯೆಗಳ ಒಂದು ಚಪ್ಪಟೆ ಪಟ್ಟಿ ಹಿಂತಿರುಗಿಸಿ, ಅದೇ ಕ್ರಮದಲ್ಲಿ."},
           "samples": [[[1, [2, [3, 4]], 5]], [[[], [[]]]]], "fixed": [[[]], [[[[[[1]]]], 2]], [[0, [-1, [0]]]]],
           "ref": _flat_ref, "gen": _flat_gen, "sizes": [4, 20, 400],
           "prefer": [("recursion", 2, "Solved with recursion: the function calls itself for each inner list."),
                      (r"\bstack\b|\.pop\(", 2, "Used an explicit stack: no recursion depth limit.")],
           "avoid": [(r"\.flat\(\s*Infinity|toString\(\)|JSON\.stringify|str\(", 0, "Used a shortcut (flat or text conversion): works, but shows less of the recursion skill.")],
           "hint": {"en": "For each element: if it is a list, flatten it the same way and add the result; if it is a number, add it.",
                    "hi": "हर तत्व के लिए: अगर वह सूची है, उसे इसी तरह सपाट करके जोड़ें; अगर संख्या है, सीधे जोड़ें।",
                    "kn": "ಪ್ರತಿ ಅಂಶಕ್ಕೆ: ಅದು ಪಟ್ಟಿಯಾದರೆ ಅದನ್ನೂ ಇದೇ ರೀತಿ ಚಪ್ಪಟೆ ಮಾಡಿ ಸೇರಿಸಿ; ಸಂಖ್ಯೆಯಾದರೆ ನೇರವಾಗಿ ಸೇರಿಸಿ."}},
    "C7": {"slug": "balanced", "fn": {"js": "balanced", "py": "balanced"}, "params": ["s"], "level": "medium", "minutes": 20,
           "skills": ["S06", "S07"], "topic": "stack",
           "title": {"en": "Balanced brackets", "hi": "संतुलित ब्रैकेट", "kn": "ಸಮತೋಲಿತ ಬ್ರಾಕೆಟ್‌ಗಳು"},
           "text": {"en": "Return true if every bracket in `s` ( ), [ ], { } is closed by the right kind in the right order. Other characters do not matter.",
                    "hi": "अगर `s` में हर ब्रैकेट ( ), [ ], { } सही प्रकार से सही क्रम में बंद होता है तो true लौटाइए। बाकी अक्षरों से फ़र्क नहीं पड़ता।",
                    "kn": "`s` ನಲ್ಲಿ ಪ್ರತಿ ಬ್ರಾಕೆಟ್ ( ), [ ], { } ಸರಿಯಾದ ರೀತಿಯಿಂದ ಸರಿಯಾದ ಕ್ರಮದಲ್ಲಿ ಮುಚ್ಚಿದರೆ true ಹಿಂತಿರುಗಿಸಿ. ಬೇರೆ ಅಕ್ಷರಗಳು ಮುಖ್ಯವಲ್ಲ."},
           "samples": [["([]{})"], ["(]"], ["a(b)c"]], "fixed": [[""], ["(("], ["))(("], ["{[()()]}"]],
           "ref": _bal_ref, "gen": _bal_gen, "sizes": [8, 60, 3000],
           "prefer": [(r"\.pop\(", 2, "Used a stack (push and pop): O(n), the expected approach.")],
           "avoid": [(r"replace\(", 0, "Removed pairs with repeated replace: about O(n^2).")],
           "hint": {"en": "Keep the open brackets you have seen on a stack. A closing bracket must match the one on top.",
                    "hi": "जो खुले ब्रैकेट मिले उन्हें एक स्टैक पर रखें। बंद करने वाला ब्रैकेट ऊपर वाले से मेल खाना चाहिए।",
                    "kn": "ನೋಡಿದ ತೆರೆದ ಬ್ರಾಕೆಟ್‌ಗಳನ್ನು ಸ್ಟ್ಯಾಕ್‌ನಲ್ಲಿ ಇಡಿ. ಮುಚ್ಚುವ ಬ್ರಾಕೆಟ್ ಮೇಲಿನದರೊಂದಿಗೆ ಹೊಂದಬೇಕು."}},
    "C8": {"slug": "top_customers", "fn": {"js": "topCustomers", "py": "top_customers"}, "params": ["orders", "n"], "level": "medium", "minutes": 20,
           "skills": ["S05", "S12", "S06"], "topic": "data (SQL-like)",
           "title": {"en": "Top customers (like GROUP BY)", "hi": "सबसे बड़े ग्राहक (GROUP BY जैसा)", "kn": "ಅಗ್ರ ಗ್ರಾಹಕರು (GROUP BY ತರಹ)"},
           "text": {"en": "`orders` is a list of rows like {\"customer\": \"Asha\", \"amount\": 120}. Return the names of the `n` customers with the largest total amount, biggest first. If two totals are equal, the name that comes first alphabetically goes first. Like SQL: GROUP BY customer ORDER BY SUM(amount) DESC, customer LIMIT n.",
                    "hi": "`orders` पंक्तियों की सूची है, जैसे {\"customer\": \"Asha\", \"amount\": 120}। सबसे बड़ी कुल राशि वाले `n` ग्राहकों के नाम लौटाइए, सबसे बड़ा पहले। दो कुल बराबर हों तो वर्णक्रम में पहले आने वाला नाम पहले। SQL जैसा: GROUP BY customer ORDER BY SUM(amount) DESC, customer LIMIT n।",
                    "kn": "`orders` ಸಾಲುಗಳ ಪಟ್ಟಿ, ಉದಾ {\"customer\": \"Asha\", \"amount\": 120}. ಅತಿ ಹೆಚ್ಚು ಒಟ್ಟು ಮೊತ್ತದ `n` ಗ್ರಾಹಕರ ಹೆಸರುಗಳನ್ನು ಹಿಂತಿರುಗಿಸಿ, ದೊಡ್ಡದು ಮೊದಲು. ಎರಡು ಮೊತ್ತ ಸಮನಾದರೆ ವರ್ಣಮಾಲೆಯಲ್ಲಿ ಮೊದಲು ಬರುವ ಹೆಸರು ಮೊದಲು. SQL ತರಹ: GROUP BY customer ORDER BY SUM(amount) DESC, customer LIMIT n."},
           "samples": [[[{"customer": "Asha", "amount": 120}, {"customer": "Ravi", "amount": 80}, {"customer": "Asha", "amount": 30},
                         {"customer": "Meena", "amount": 150}, {"customer": "Ravi", "amount": 90}], 2]],
           "fixed": [[[], 3], [[{"customer": "Imran", "amount": 50}, {"customer": "Divya", "amount": 50}], 1],
                     [[{"customer": "Neha", "amount": 10}], 5]],
           "ref": _top_ref, "gen": _top_gen, "sizes": [12, 200],
           "prefer": [(HASH + r"|reduce\(", 2, "Grouped totals in a map, like GROUP BY: one pass."), (r"sort\(|sorted\(", 1, "Sorted by total, then by name, like ORDER BY.")],
           "avoid": [("nested", -1, "Re-scanned all orders for every customer: about O(n x customers).")],
           "hint": {"en": "First add up a total per customer in a map. Then sort the customers by total (biggest first) and by name for ties.",
                    "hi": "पहले हर ग्राहक का कुल एक मैप में जोड़ें। फिर ग्राहकों को कुल (बड़ा पहले) और बराबरी पर नाम से क्रम में लगाएँ।",
                    "kn": "ಮೊದಲು ಪ್ರತಿ ಗ್ರಾಹಕನ ಒಟ್ಟು ಮೊತ್ತವನ್ನು ಮ್ಯಾಪ್‌ನಲ್ಲಿ ಸೇರಿಸಿ. ನಂತರ ಒಟ್ಟು ಮೊತ್ತದಿಂದ (ದೊಡ್ಡದು ಮೊದಲು), ಸಮವಾದರೆ ಹೆಸರಿನಿಂದ ಕ್ರಮಗೊಳಿಸಿ."}},
}


def _starter(t, lang):
    p = ", ".join(t["params"])
    if lang == "py":
        return f"def {t['fn']['py']}({p}):\n    # your code here\n    pass\n"
    return f"function {t['fn']['js']}({p}) {{\n  // your code here\n}}\n"


def code_serve(task, rng, lang, st):
    samples = [{"args": a, "expected": task["ref"](*json.loads(json.dumps(a)))} for a in task["samples"]]
    return {"fn": task["fn"], "params": task["params"], "starter": {"js": _starter(task, "js"), "py": _starter(task, "py")},
            "samples": samples, "statement": _tr(task["text"], lang), "topic": task["topic"]}


def code_hidden(task, rng):
    """Hidden inputs for this attempt: fixed edge cases plus fresh random ones. Expected values stay on the server."""
    args = [json.loads(json.dumps(a)) for a in task["fixed"]]
    for n in task["sizes"]:
        args.append(task["gen"](rng, n))
    return [{"args": a, "expected": task["ref"](*json.loads(json.dumps(a)))} for a in args]


def _approach_rules(task, code, lang):
    plain = _strip_comments(code or "", lang)
    score, why = 1, []
    for pat, d, reason in task["prefer"]:
        hit = (pat == "recursion" and len(re.findall(r"\b" + re.escape(task["fn"][lang]) + r"\s*\(", plain)) >= 2) or \
              (pat not in ("recursion", "nested") and re.search(pat, plain))
        if hit:
            score += d
            why.append(reason)
            break
    nested = nested_loops(plain, lang)
    for pat, d, reason in task["avoid"]:
        hit = nested if pat == "nested" else bool(re.search(pat, plain))
        if hit:
            score += d
            why.append(reason)
    if nested and not any(p == "nested" for p, _, _ in task["avoid"]):
        why.append("Has a loop inside a loop: check whether it is needed.")
    lines = [ln for ln in plain.splitlines() if ln.strip()]
    if 3 <= len(lines) <= 40:
        score += 1
        why.append(f"Compact solution ({len(lines)} lines of code).")
    elif len(lines) > 40:
        why.append(f"Long solution ({len(lines)} lines): could be simpler.")
    return max(0, min(4, score)), why


def code_grade(task, st, sub):
    code, lang = sub.get("code") or "", sub.get("code_lang") if sub.get("code_lang") in ("js", "py") else "js"
    hidden = st.get("hidden") or []
    outs = sub.get("outputs") or []
    samples = code_serve(task, None, "en", st)["samples"]
    s_out = sub.get("sample_outputs") or []
    rows = []
    for i, smp in enumerate(samples):
        o = s_out[i] if i < len(s_out) and isinstance(s_out[i], dict) else {}
        ok = "value" in o and canon(o["value"]) == canon(smp["expected"])
        rows.append({"kind": "sample", "args": smp["args"], "expected": smp["expected"], "got": o.get("value"), "error": o.get("error"),
                     "ms": o.get("ms"), "pass": ok})
    for i, h in enumerate(hidden):
        o = outs[i] if i < len(outs) and isinstance(outs[i], dict) else {}
        ok = "value" in o and canon(o["value"]) == canon(h["expected"])
        big = len(canon(h["args"])) > 400
        rows.append({"kind": "hidden", "args": None if big else h["args"], "size": len(canon(h["args"])), "expected": None if big else h["expected"],
                     "got": None if big else o.get("value"), "error": o.get("error"), "ms": o.get("ms"), "pass": ok})
    sp = sum(r["pass"] for r in rows if r["kind"] == "sample")
    hp = sum(r["pass"] for r in rows if r["kind"] == "hidden")
    ns, nh = len(samples), len(hidden)
    frac = (sp + 2 * hp) / max(1, ns + 2 * nh)
    corr = 4 if frac == 1 else min(3, int(round(4 * frac)))
    timeouts = sum(1 for r in rows if (r.get("error") or "").startswith("Time limit"))
    corr_why = [f"Passed {sp} of {ns} sample tests and {hp} of {nh} hidden tests (hidden count double)."]
    if timeouts:
        corr_why.append(f"{timeouts} test(s) hit the time limit.")
    appr, appr_why = _approach_rules(task, code, lang)
    if corr == 0:
        appr = min(appr, 1)
        appr_why.append("No test passed, so the approach is capped at 1.")
    return {"tests": rows, "passed": sp + hp, "total": ns + nh, "hidden_passed": hp, "hidden_total": nh,
            "correctness": {"score": corr, "why": corr_why}, "approach": {"score": appr, "why": appr_why, "by": "rules"},
            "facts": {"nested_loops": nested_loops(code, lang), "lines": len([x for x in code.splitlines() if x.strip()]), "lang": lang}}


def code_followups(task, st, lang):
    g = st.get("grade") or {}
    failed = (g.get("hidden_total") or 0) - (g.get("hidden_passed") or 0)
    qs = [{"focus": "complexity", "text": _tr(FQ["complexity"], lang), "keys": ["o(", "linear", "quadratic", "log", "time", "space", "memory", "loop"]}]
    if failed > 0:
        qs.append({"focus": "edge", "text": _tr(FQ["edge_fail"], lang, n=failed), "keys": ["empty", "zero", "negative", "duplicate", "large", "single", "repeat"]})
    else:
        qs.append({"focus": "edge", "text": _tr(FQ["edge_ok"], lang), "keys": ["empty", "zero", "negative", "duplicate", "large", "single", "repeat"]})
    if (g.get("facts") or {}).get("nested_loops"):
        qs.append({"focus": "approach", "text": _tr(FQ["faster"], lang), "keys": ["hash", "map", "set", "dict", "sort", "pointer", "once", "faster"]})
    else:
        qs.append({"focus": "approach", "text": _tr(FQ["approach"], lang), "keys": ["because", "simple", "faster", "hash", "map", "pointer", "stack", "recurs", "sort"]})
    return qs


# ---------------------------------------------------------------- logic puzzles (numbers drawn per attempt, like simitems)
def _logic_trains(rng):
    D, va, vb = rng.choice(range(240, 601, 30)), rng.choice(range(40, 91, 5)), rng.choice(range(40, 91, 5))
    t = D / (va + vb)
    return {"D": D, "va": va, "vb": vb}, round(va * t, 1), [("Combined speed (km/h)", va + vb), ("Time to meet (h)", t), ("Distance from A (km)", va * t)], "km"


def _logic_work(rng):
    a, b = rng.sample(range(6, 21), 2)
    return {"a": a, "b": b}, round(a * b / (a + b), 2), [("Part done by first per day", 1 / a), ("Part done by second per day", 1 / b),
                                                          ("Together per day", 1 / a + 1 / b), ("Days together", a * b / (a + b))], "days"


def _logic_price(rng):
    P, d1, d2, g = rng.choice(range(800, 5001, 100)), rng.choice([10, 15, 20, 25]), rng.choice([5, 10]), rng.choice([5, 12, 18])
    a1 = P * (1 - d1 / 100)
    a2 = a1 * (1 - d2 / 100)
    return {"P": P, "d1": d1, "d2": d2, "g": g}, round(a2 * (1 + g / 100), 2), [("After first discount", a1), ("After extra discount", a2),
                                                                                  ("GST amount", a2 * g / 100), ("Final price", a2 * (1 + g / 100))], "Rs"


def _logic_mix(rng):
    x, y = rng.randint(2, 10), rng.randint(2, 10)
    p, q = rng.sample([10, 20, 25, 30, 40, 50, 60], 2)
    return {"x": x, "y": y, "p": p, "q": q}, round((x * p + y * q) / (x + y), 2), [("Salt in first (litres)", x * p / 100), ("Salt in second (litres)", y * q / 100),
                                                                                    ("Total salt", (x * p + y * q) / 100), ("Total volume", x + y),
                                                                                    ("Salt percentage", (x * p + y * q) / (x + y))], "%"


def _logic_seq(rng):
    a, d0, dd = rng.randint(2, 9), rng.randint(1, 5), rng.randint(1, 3)
    terms = [a]
    for k in range(6):
        terms.append(terms[-1] + d0 + k * dd)
    return {"seq": ", ".join(map(str, terms[:5]))}, terms[6], [("Gap growth", dd), ("6th number", terms[5]), ("7th number", terms[6])], ""


LOGIC_TASKS = {
    "L1": {"make": _logic_trains, "skills": ["S52", "S32"], "minutes": 12, "level": "easy",
           "title": {"en": "Two trains", "hi": "दो ट्रेनें", "kn": "ಎರಡು ರೈಲುಗಳು"},
           "text": {"en": "Two trains leave towns A and B at the same time and run towards each other. The towns are {D} km apart. The train from A runs at {va} km/h, the train from B at {vb} km/h. How far from town A do they meet? Answer in km, 1 decimal.",
                    "hi": "दो ट्रेनें एक ही समय पर शहर A और B से एक-दूसरे की ओर चलती हैं। शहरों के बीच {D} km है। A वाली ट्रेन {va} km/h से, B वाली {vb} km/h से चलती है। वे शहर A से कितनी दूर मिलेंगी? km में, 1 दशमलव तक।",
                    "kn": "ಎರಡು ರೈಲುಗಳು ಒಂದೇ ಸಮಯಕ್ಕೆ A ಮತ್ತು B ಊರುಗಳಿಂದ ಪರಸ್ಪರರ ಕಡೆಗೆ ಹೊರಡುತ್ತವೆ. ಊರುಗಳ ನಡುವೆ {D} km. A ರೈಲು {va} km/h, B ರೈಲು {vb} km/h ವೇಗದಲ್ಲಿ ಓಡುತ್ತವೆ. A ಊರಿನಿಂದ ಎಷ್ಟು ದೂರದಲ್ಲಿ ಭೇಟಿಯಾಗುತ್ತವೆ? km ನಲ್ಲಿ, 1 ದಶಮಾಂಶ."},
           "whatif": {"en": "the train from B ran twice as fast", "hi": "B वाली ट्रेन दोगुनी तेज़ चलती", "kn": "B ರೈಲು ಎರಡರಷ್ಟು ವೇಗವಾಗಿ ಓಡಿದರೆ"}},
    "L2": {"make": _logic_work, "skills": ["S52", "S32"], "minutes": 12, "level": "easy",
           "title": {"en": "Painting together", "hi": "मिलकर पेंट करना", "kn": "ಜೊತೆಯಾಗಿ ಬಣ್ಣ ಹಚ್ಚುವುದು"},
           "text": {"en": "Ravi can paint a wall alone in {a} days. Meena can paint the same wall alone in {b} days. Working together at the same pace, how many days do they need? Answer with 2 decimals.",
                    "hi": "रवि अकेले एक दीवार {a} दिन में पेंट कर सकता है। मीना वही दीवार अकेले {b} दिन में। साथ मिलकर उसी रफ़्तार से काम करें तो कितने दिन लगेंगे? 2 दशमलव तक।",
                    "kn": "ರವಿ ಒಬ್ಬನೇ ಒಂದು ಗೋಡೆಗೆ {a} ದಿನಗಳಲ್ಲಿ ಬಣ್ಣ ಹಚ್ಚಬಲ್ಲ. ಮೀನಾ ಅದೇ ಗೋಡೆಗೆ ಒಬ್ಬಳೇ {b} ದಿನಗಳಲ್ಲಿ. ಅದೇ ವೇಗದಲ್ಲಿ ಜೊತೆಯಾಗಿ ಕೆಲಸ ಮಾಡಿದರೆ ಎಷ್ಟು ದಿನ ಬೇಕು? 2 ದಶಮಾಂಶ."},
           "whatif": {"en": "a third painter as fast as Ravi joined", "hi": "रवि जितना तेज़ एक तीसरा पेंटर जुड़ जाता", "kn": "ರವಿಯಷ್ಟೇ ವೇಗದ ಮೂರನೇ ಬಣ್ಣಗಾರ ಸೇರಿದರೆ"}},
    "L3": {"make": _logic_price, "skills": ["S52", "S60", "S57"], "minutes": 12, "level": "easy",
           "title": {"en": "Discounts and GST", "hi": "छूट और GST", "kn": "ರಿಯಾಯಿತಿ ಮತ್ತು GST"},
           "text": {"en": "A shirt has a printed price of Rs {P}. The shop gives {d1}% off, then an extra {d2}% off the reduced price. GST of {g}% is added to the final reduced price. What does the customer pay? Answer in Rs, 2 decimals.",
                    "hi": "एक कमीज़ की छपी कीमत Rs {P} है। दुकान {d1}% छूट देती है, फिर घटी कीमत पर {d2}% और छूट। आख़िरी घटी कीमत पर {g}% GST जुड़ता है। ग्राहक कितना देगा? Rs में, 2 दशमलव तक।",
                    "kn": "ಒಂದು ಅಂಗಿಯ ಮುದ್ರಿತ ಬೆಲೆ Rs {P}. ಅಂಗಡಿ {d1}% ರಿಯಾಯಿತಿ ಕೊಡುತ್ತದೆ, ನಂತರ ಕಡಿಮೆಯಾದ ಬೆಲೆಯ ಮೇಲೆ ಇನ್ನೂ {d2}%. ಕೊನೆಯ ಬೆಲೆಯ ಮೇಲೆ {g}% GST ಸೇರುತ್ತದೆ. ಗ್ರಾಹಕ ಎಷ್ಟು ಕೊಡುತ್ತಾರೆ? Rs ನಲ್ಲಿ, 2 ದಶಮಾಂಶ."},
           "whatif": {"en": "the two discounts were given in the other order", "hi": "दोनों छूटें उल्टे क्रम में दी जातीं", "kn": "ಎರಡು ರಿಯಾಯಿತಿಗಳನ್ನು ಉಲ್ಟಾ ಕ್ರಮದಲ್ಲಿ ಕೊಟ್ಟರೆ"}},
    "L4": {"make": _logic_mix, "skills": ["S52", "S43", "S47"], "minutes": 12, "level": "easy",
           "title": {"en": "Mixing two solutions", "hi": "दो घोल मिलाना", "kn": "ಎರಡು ದ್ರಾವಣಗಳ ಮಿಶ್ರಣ"},
           "text": {"en": "A lab mixes {x} litres of a {p}% salt solution with {y} litres of a {q}% salt solution. What is the salt percentage of the mix? Answer with 2 decimals.",
                    "hi": "एक लैब {p}% नमक वाले घोल के {x} लीटर को {q}% नमक वाले घोल के {y} लीटर के साथ मिलाती है। मिश्रण में नमक कितने प्रतिशत है? 2 दशमलव तक।",
                    "kn": "ಒಂದು ಲ್ಯಾಬ್ {p}% ಉಪ್ಪಿನ ದ್ರಾವಣದ {x} ಲೀಟರ್ ಅನ್ನು {q}% ಉಪ್ಪಿನ ದ್ರಾವಣದ {y} ಲೀಟರ್ ಜೊತೆ ಬೆರೆಸುತ್ತದೆ. ಮಿಶ್ರಣದಲ್ಲಿ ಉಪ್ಪು ಎಷ್ಟು ಶೇಕಡಾ? 2 ದಶಮಾಂಶ."},
           "whatif": {"en": "you added 2 litres of plain water", "hi": "आप 2 लीटर सादा पानी मिला देते", "kn": "2 ಲೀಟರ್ ಸಾದಾ ನೀರು ಸೇರಿಸಿದರೆ"}},
    "L5": {"make": _logic_seq, "skills": ["S52", "S48", "S32"], "minutes": 10, "level": "easy",
           "title": {"en": "Growing gaps", "hi": "बढ़ते अंतर", "kn": "ಬೆಳೆಯುವ ಅಂತರಗಳು"},
           "text": {"en": "Look at these numbers: {seq}, ... The gaps between neighbours grow by the same amount each time. What is the 7th number?",
                    "hi": "इन संख्याओं को देखिए: {seq}, ... पड़ोसी संख्याओं के बीच का अंतर हर बार उतना ही बढ़ता है। 7वीं संख्या क्या है?",
                    "kn": "ಈ ಸಂಖ್ಯೆಗಳನ್ನು ನೋಡಿ: {seq}, ... ಪಕ್ಕದ ಸಂಖ್ಯೆಗಳ ನಡುವಿನ ಅಂತರ ಪ್ರತಿ ಬಾರಿ ಅಷ್ಟೇ ಹೆಚ್ಚುತ್ತದೆ. 7ನೇ ಸಂಖ್ಯೆ ಯಾವುದು?"},
           "whatif": {"en": "you were asked for the 20th number", "hi": "आपसे 20वीं संख्या पूछी जाती", "kn": "20ನೇ ಸಂಖ್ಯೆ ಕೇಳಿದರೆ"}},
}


def _numbers(text):
    t = re.sub(r"(?<=\d),(?=\d{3}\b)", "", text or "")
    return [float(x) for x in re.findall(r"-?\d+(?:\.\d+)?", t)]


def _near(v, target, rel=0.01, ab=0.011):
    return abs(v - target) <= max(ab, rel * abs(target))


def logic_serve(task, rng, lang, st):
    params, _, _, unit = task["make"](random.Random(st["seed"]))
    return {"statement": _tr(task["text"], lang, **params), "unit": unit}


def logic_grade(task, st, sub):
    params, ans, steps, unit = task["make"](random.Random(st["seed"]))
    got = _numbers(str(sub.get("answer") or ""))
    val = got[-1] if got else None
    if val is not None and _near(val, ans, 0.002, 0.011):
        corr, cw = 4, f"Final answer {val:g} matches {ans:g} {unit}.".strip()
    elif val is not None and _near(val, ans, 0.05, 0.05):
        corr, cw = 2, f"Final answer {val:g} is close to {ans:g} {unit} (within 5%), likely a rounding or arithmetic slip.".strip()
    else:
        corr, cw = 0, (f"Final answer {val:g} does not match {ans:g} {unit}." if val is not None else "No final answer given.").replace("  ", " ")
    work = _numbers(sub.get("steps") or "")
    hits = [label for label, v in steps if any(_near(w, v, 0.01, 0.011) for w in work)]
    appr = round(4 * len(hits) / len(steps))
    aw = [f"Working shows {len(hits)} of {len(steps)} key intermediate values" + (f": {', '.join(hits)}." if hits else ".")]
    if len((sub.get("steps") or "").split()) < 4:
        aw.append("Very little working was written.")
    return {"correctness": {"score": corr, "why": [cw]}, "approach": {"score": appr, "why": aw, "by": "rules"},
            "answer": {"given": val, "expected": ans, "unit": unit}, "steps_expected": [{"label": l, "value": round(v, 3)} for l, v in steps],
            "passed": 1 if corr == 4 else 0, "total": 1, "facts": {"params": params}}


def logic_followups(task, st, lang):
    return [{"focus": "steps", "text": _tr(FQ["l_steps"], lang), "keys": ["first", "then", "because", "step", "rate", "total", "speed", "percent"]},
            {"focus": "check", "text": _tr(FQ["l_check"], lang), "keys": ["check", "estimate", "reverse", "substitute", "round", "between", "sense"]},
            {"focus": "whatif", "text": _tr(FQ["l_whatif"], lang, what=_tr(task["whatif"], lang)), "keys": ["double", "half", "more", "less", "same", "faster", "increase", "decrease"]}]


# ---------------------------------------------------------------- circuits and instruments (graded with the canvas solver)
def _e12(lo, hi):
    out = []
    dec = 1
    while dec <= hi:
        out += [round(v * dec) for v in E12 if lo <= v * dec <= hi]
        dec *= 10
    return sorted(set(out))


LED_VF = {"red": 2.0, "green": 2.2, "blue": 3.0}
APPLIANCES = [("table fan", 75), ("LED TV", 120), ("mixer grinder", 750), ("electric iron", 1000), ("microwave oven", 1200),
              ("room heater", 2000), ("water heater", 2000)]
FUSES = [1, 2, 3, 5, 6, 10, 13, 16]


def _led_params(rng):
    V, col, tgt = rng.choice([5, 9, 12]), rng.choice(list(LED_VF)), rng.choice([10, 15])
    return {"V": V, "colour": col, "vf": LED_VF[col], "target_mA": tgt, "max_mA": 20}


def _div_params(rng):
    vin = rng.choice([5, 9, 12])
    vout = rng.choice([v for v in (3.3, 2.5, 1.8) if v < vin])
    return {"Vin": vin, "Vout": vout, "max_mA": 1}


def _fuse_params(rng):
    name, P = rng.choice(APPLIANCES)
    return {"appliance": name, "P": P, "V": 230}


def _solve_led(V, R, vf):
    nodes = [{"id": "b", "type": "battery", "params": {"volts": V}}, {"id": "r", "type": "resistor", "params": {"ohms": R}},
             {"id": "l", "type": "led", "params": {"vf": vf, "maxmA": 20}}]
    edges = [{"source": "b", "sourceHandle": "p", "target": "r", "targetHandle": "a"}, {"source": "r", "sourceHandle": "b", "target": "l", "targetHandle": "a"},
             {"source": "l", "sourceHandle": "b", "target": "b", "targetHandle": "n"}]
    out = canvas.solve_circuit(nodes, edges)
    return out["l"]["i"] * 1000


def _solve_div(V, R1, R2):
    nodes = [{"id": "b", "type": "battery", "params": {"volts": V}}, {"id": "r1", "type": "resistor", "params": {"ohms": R1}},
             {"id": "r2", "type": "resistor", "params": {"ohms": R2}}]
    edges = [{"source": "b", "sourceHandle": "p", "target": "r1", "targetHandle": "a"}, {"source": "r1", "sourceHandle": "b", "target": "r2", "targetHandle": "a"},
             {"source": "r2", "sourceHandle": "b", "target": "b", "targetHandle": "n"}]
    out = canvas.solve_circuit(nodes, edges)
    return out["r2"]["v"], out["b"]["i"] * 1000


CIRCUIT_TASKS = {
    "E1": {"bench": "led", "params": _led_params, "skills": ["S33", "S38", "S35"], "minutes": 12, "level": "easy",
           "options": {"R": _e12(100, 10000)},
           "title": {"en": "Light an LED safely", "hi": "LED को सुरक्षित जलाएँ", "kn": "LED ಅನ್ನು ಸುರಕ್ಷಿತವಾಗಿ ಬೆಳಗಿಸಿ"},
           "text": {"en": "A {V} V supply must light a {colour} LED (forward voltage {vf} V, maximum 20 mA) at about {target_mA} mA. Pick the series resistor from the standard values, measure, and submit.",
                    "hi": "{V} V सप्लाई से एक {colour} LED (फ़ॉरवर्ड वोल्टेज {vf} V, अधिकतम 20 mA) को लगभग {target_mA} mA पर जलाना है। मानक मानों में से सीरीज़ रेज़िस्टर चुनें, नापें और जमा करें।",
                    "kn": "{V} V ಸರಬರಾಜಿನಿಂದ ಒಂದು {colour} LED (ಫಾರ್ವರ್ಡ್ ವೋಲ್ಟೇಜ್ {vf} V, ಗರಿಷ್ಠ 20 mA) ಸುಮಾರು {target_mA} mA ನಲ್ಲಿ ಬೆಳಗಬೇಕು. ಪ್ರಮಾಣಿತ ಮೌಲ್ಯಗಳಿಂದ ಸರಣಿ ರೆಸಿಸ್ಟರ್ ಆರಿಸಿ, ಅಳೆಯಿರಿ, ಸಲ್ಲಿಸಿ."},
           "risk": {"en": "the resistor were ten times smaller", "hi": "रेज़िस्टर दस गुना छोटा होता", "kn": "ರೆಸಿಸ್ಟರ್ ಹತ್ತು ಪಟ್ಟು ಚಿಕ್ಕದಾಗಿದ್ದರೆ"}},
    "E2": {"bench": "divider", "params": _div_params, "skills": ["S33", "S38", "S37"], "minutes": 14, "level": "medium",
           "options": {"R": _e12(1000, 100000)},
           "title": {"en": "Voltage divider for a sensor", "hi": "सेंसर के लिए वोल्टेज डिवाइडर", "kn": "ಸೆನ್ಸರ್‌ಗಾಗಿ ವೋಲ್ಟೇಜ್ ಡಿವೈಡರ್"},
           "text": {"en": "Make {Vout} V from a {Vin} V supply with two resistors (R1 on top, R2 to ground). The divider may draw at most {max_mA} mA. Pick standard values, measure, and submit.",
                    "hi": "{Vin} V सप्लाई से दो रेज़िस्टर (ऊपर R1, ग्राउंड की ओर R2) से {Vout} V बनाइए। डिवाइडर अधिकतम {max_mA} mA ले सकता है। मानक मान चुनें, नापें और जमा करें।",
                    "kn": "{Vin} V ಸರಬರಾಜಿನಿಂದ ಎರಡು ರೆಸಿಸ್ಟರ್‌ಗಳಿಂದ (ಮೇಲೆ R1, ಗ್ರೌಂಡ್ ಕಡೆ R2) {Vout} V ಮಾಡಿ. ಡಿವೈಡರ್ ಗರಿಷ್ಠ {max_mA} mA ಮಾತ್ರ ತೆಗೆದುಕೊಳ್ಳಬಹುದು. ಪ್ರಮಾಣಿತ ಮೌಲ್ಯ ಆರಿಸಿ, ಅಳೆಯಿರಿ, ಸಲ್ಲಿಸಿ."},
           "risk": {"en": "a load that draws 10 mA were connected to the output", "hi": "आउटपुट पर 10 mA लेने वाला लोड जोड़ दिया जाता", "kn": "ಔಟ್‌ಪುಟ್‌ಗೆ 10 mA ತೆಗೆದುಕೊಳ್ಳುವ ಲೋಡ್ ಜೋಡಿಸಿದರೆ"}},
    "E3": {"bench": "fuse", "params": _fuse_params, "skills": ["S39", "S41", "S42"], "minutes": 10, "level": "easy",
           "options": {"A": FUSES},
           "title": {"en": "Pick the right fuse", "hi": "सही फ़्यूज़ चुनें", "kn": "ಸರಿಯಾದ ಫ್ಯೂಸ್ ಆರಿಸಿ"},
           "text": {"en": "A {P} W {appliance} runs on {V} V mains. Switch it on to read the current on the clamp meter, then fit the smallest standard fuse that is above the running current.",
                    "hi": "{P} W का {appliance} {V} V मेन्स पर चलता है। चालू करके क्लैम्प मीटर पर करंट पढ़ें, फिर चलते करंट से ऊपर वाला सबसे छोटा मानक फ़्यूज़ लगाएँ।",
                    "kn": "{P} W {appliance} {V} V ಮೇನ್ಸ್‌ನಲ್ಲಿ ಓಡುತ್ತದೆ. ಆನ್ ಮಾಡಿ ಕ್ಲ್ಯಾಂಪ್ ಮೀಟರ್‌ನಲ್ಲಿ ಕರೆಂಟ್ ಓದಿ, ನಂತರ ಓಡುವ ಕರೆಂಟ್‌ಗಿಂತ ಮೇಲಿನ ಅತಿ ಚಿಕ್ಕ ಪ್ರಮಾಣಿತ ಫ್ಯೂಸ್ ಹಾಕಿ."},
           "risk": {"en": "you fitted a 16 A fuse instead", "hi": "आप उसकी जगह 16 A फ़्यूज़ लगा देते", "kn": "ಬದಲಿಗೆ 16 A ಫ್ಯೂಸ್ ಹಾಕಿದರೆ"}},
}


def circuit_serve(task, rng, lang, st):
    p = task["params"](random.Random(st["seed"]))
    return {"statement": _tr(task["text"], lang, **p), "bench": task["bench"], "params": p, "options": task["options"]}


def circuit_grade(task, st, sub):
    p = task["params"](random.Random(st["seed"]))
    vals = sub.get("values") or {}
    notes = sub.get("steps") or ""
    work = _numbers(notes)
    measured = int(sub.get("measures") or 0)
    aw, appr = [], 0
    if task["bench"] == "led":
        R = float(vals.get("R") or 0)
        if R <= 0:
            return {"correctness": {"score": 0, "why": ["No resistor was chosen."]}, "approach": {"score": 0, "why": ["Nothing to judge."], "by": "rules"},
                    "passed": 0, "total": 1, "reading": {}, "facts": {"params": p}}
        mA = _solve_led(p["V"], R, p["vf"])
        ideal = (p["V"] - p["vf"]) / (p["target_mA"] / 1000)
        err = abs(mA - p["target_mA"]) / p["target_mA"]
        if mA > p["max_mA"]:
            corr, cw = 0, f"{mA:.1f} mA is above the LED's {p['max_mA']} mA limit: it would burn out."
        elif mA < 0.5:
            corr, cw = 0, "The LED does not light."
        else:
            corr = 4 if err <= .10 else 3 if err <= .20 else 2 if err <= .35 else 1
            cw = f"With {R:g} ohm the LED carries {mA:.1f} mA (target {p['target_mA']} mA, {round(err * 100)}% off). Solved with the canvas circuit solver."
        best = min(task["options"]["R"], key=lambda r: abs(r - ideal))
        if any(_near(w, ideal, 0.1, 1) for w in work) or re.search(r"\(\s*\d+(\.\d+)?\s*-\s*\d+(\.\d+)?\s*\)\s*/", notes):
            appr += 2
            aw.append(f"Calculated R = (V - Vf) / I, about {ideal:.0f} ohm, before choosing.")
        if measured:
            appr += 1
            aw.append(f"Measured {measured} time(s) to check.")
        if R == best:
            appr += 1
            aw.append(f"Picked the nearest standard value ({best:g} ohm).")
        reading = {"mA": round(mA, 2), "ideal_R": round(ideal, 1)}
    elif task["bench"] == "divider":
        R1, R2 = float(vals.get("R1") or 0), float(vals.get("R2") or 0)
        if R1 <= 0 or R2 <= 0:
            return {"correctness": {"score": 0, "why": ["Both resistors are needed."]}, "approach": {"score": 0, "why": ["Nothing to judge."], "by": "rules"},
                    "passed": 0, "total": 1, "reading": {}, "facts": {"params": p}}
        vout, mA = _solve_div(p["Vin"], R1, R2)
        err = abs(vout - p["Vout"]) / p["Vout"]
        corr = 4 if err <= .03 else 3 if err <= .06 else 2 if err <= .12 else 1
        cw = f"Output {vout:.2f} V (target {p['Vout']} V, {round(err * 100)}% off), divider current {mA:.2f} mA. Solved with the canvas circuit solver."
        if mA > p["max_mA"]:
            corr = max(0, corr - 1)
            cw += f" Over the {p['max_mA']} mA budget."
        ratio = p["Vout"] / p["Vin"]
        if any(_near(w, ratio, 0.05, 0.01) for w in work) or re.search(r"R2\s*/\s*\(?\s*R1\s*\+\s*R2", notes, re.I):
            appr += 2
            aw.append(f"Used the divider rule Vout = Vin x R2 / (R1 + R2) (ratio {ratio:.3f}).")
        if measured:
            appr += 1
            aw.append(f"Measured {measured} time(s) to check.")
        if mA <= p["max_mA"]:
            appr += 1
            aw.append("Kept the current inside the budget.")
        reading = {"Vout": round(vout, 3), "mA": round(mA, 3)}
    else:
        A = float(vals.get("A") or 0)
        I = p["P"] / p["V"]
        right = min(f for f in FUSES if f > I)
        if A <= 0:
            return {"correctness": {"score": 0, "why": ["No fuse was fitted."]}, "approach": {"score": 0, "why": ["Nothing to judge."], "by": "rules"},
                    "passed": 0, "total": 1, "reading": {}, "facts": {"params": p}}
        if A == right:
            corr, cw = 4, f"{A:g} A is the smallest standard fuse above the running current of {I:.2f} A."
        elif A < I:
            corr, cw = 0, f"{A:g} A is below the running current of {I:.2f} A: it would blow at once."
        elif FUSES.index(A) - FUSES.index(right) == 1 if A in FUSES else False:
            corr, cw = 2, f"{A:g} A works but the right choice is {right} A (running current {I:.2f} A)."
        else:
            corr, cw = 1, f"{A:g} A is far above the running current of {I:.2f} A: the wire could overheat before it blows. Right choice {right} A."
        if any(_near(w, I, 0.05, 0.02) for w in work) or re.search(r"\bP\s*/\s*V\b", notes, re.I):
            appr += 2
            aw.append(f"Worked out I = P / V = {I:.2f} A.")
        if measured:
            appr += 1
            aw.append("Read the clamp meter before choosing.")
        if A == right:
            appr += 1
            aw.append("Chose the smallest safe rating.")
        reading = {"A": round(I, 3), "right": right}
    if not aw:
        aw.append("No calculation shown and nothing measured before submitting.")
    return {"correctness": {"score": corr, "why": [cw]}, "approach": {"score": min(4, appr), "why": aw, "by": "rules"},
            "passed": 1 if corr >= 3 else 0, "total": 1, "reading": reading, "values": vals, "facts": {"params": p}}


def circuit_followups(task, st, lang):
    return [{"focus": "why", "text": _tr(FQ["c_why"], lang), "keys": ["ohm", "volt", "current", "v = ir", "/", "divide", "formula", "calculate"]},
            {"focus": "risk", "text": _tr(FQ["c_risk"], lang, what=_tr(task["risk"], lang)), "keys": ["burn", "hot", "heat", "current", "blow", "drop", "damage", "more"]},
            {"focus": "check", "text": _tr(FQ["c_check"], lang), "keys": ["multimeter", "meter", "series", "parallel", "measure", "probe", "range", "clamp"]}]


FQ = {
    "complexity": {"en": "Let's talk about your code. What is the time and space complexity of your solution, and which part of the code decides it?",
                   "hi": "अब आपके कोड की बात करते हैं। आपके हल की टाइम और स्पेस कॉम्प्लेक्सिटी क्या है, और कोड का कौन सा हिस्सा उसे तय करता है?",
                   "kn": "ನಿಮ್ಮ ಕೋಡ್ ಬಗ್ಗೆ ಮಾತನಾಡೋಣ. ನಿಮ್ಮ ಪರಿಹಾರದ ಟೈಮ್ ಮತ್ತು ಸ್ಪೇಸ್ ಕಾಂಪ್ಲೆಕ್ಸಿಟಿ ಏನು, ಕೋಡ್‌ನ ಯಾವ ಭಾಗ ಅದನ್ನು ನಿರ್ಧರಿಸುತ್ತದೆ?"},
    "edge_fail": {"en": "{n} hidden test(s) did not pass. Which kind of input do you think broke your code, and how would you fix it?",
                  "hi": "{n} छिपे टेस्ट पास नहीं हुए। आपको क्या लगता है किस तरह के इनपुट ने आपका कोड तोड़ा, और आप उसे कैसे ठीक करेंगे?",
                  "kn": "{n} ಗುಪ್ತ ಪರೀಕ್ಷೆ(ಗಳು) ಪಾಸ್ ಆಗಲಿಲ್ಲ. ಯಾವ ರೀತಿಯ ಇನ್‌ಪುಟ್ ನಿಮ್ಮ ಕೋಡ್ ಮುರಿಯಿತು ಎಂದು ಅನಿಸುತ್ತದೆ, ಹೇಗೆ ಸರಿಪಡಿಸುತ್ತೀರಿ?"},
    "edge_ok": {"en": "All hidden tests passed. Which edge cases did you think about, for example an empty input or repeated values, and where does your code handle them?",
                "hi": "सारे छिपे टेस्ट पास हुए। आपने कौन से किनारे वाले केस सोचे, जैसे खाली इनपुट या दोहराए मान, और आपका कोड उन्हें कहाँ संभालता है?",
                "kn": "ಎಲ್ಲ ಗುಪ್ತ ಪರೀಕ್ಷೆಗಳು ಪಾಸ್ ಆದವು. ಖಾಲಿ ಇನ್‌ಪುಟ್ ಅಥವಾ ಪುನರಾವರ್ತಿತ ಮೌಲ್ಯಗಳಂತಹ ಯಾವ ಅಂಚಿನ ಸಂದರ್ಭಗಳನ್ನು ಯೋಚಿಸಿದಿರಿ, ನಿಮ್ಮ ಕೋಡ್ ಅವನ್ನು ಎಲ್ಲಿ ನಿಭಾಯಿಸುತ್ತದೆ?"},
    "approach": {"en": "Why did you choose this approach? What would a simpler or faster alternative look like?",
                 "hi": "आपने यही तरीका क्यों चुना? कोई आसान या तेज़ विकल्प कैसा दिखता?",
                 "kn": "ಈ ವಿಧಾನವನ್ನೇ ಏಕೆ ಆರಿಸಿದಿರಿ? ಸರಳ ಅಥವಾ ವೇಗದ ಪರ್ಯಾಯ ಹೇಗಿರುತ್ತಿತ್ತು?"},
    "faster": {"en": "Your solution has a loop inside a loop. Could you make it faster? How, and what would it cost in memory?",
               "hi": "आपके हल में एक लूप के अंदर दूसरा लूप है। क्या आप इसे तेज़ बना सकते हैं? कैसे, और मेमोरी में क्या कीमत लगेगी?",
               "kn": "ನಿಮ್ಮ ಪರಿಹಾರದಲ್ಲಿ ಲೂಪ್ ಒಳಗೆ ಇನ್ನೊಂದು ಲೂಪ್ ಇದೆ. ಇದನ್ನು ವೇಗಗೊಳಿಸಬಹುದೇ? ಹೇಗೆ, ಮೆಮೊರಿಯಲ್ಲಿ ಏನು ಬೆಲೆ?"},
    "l_steps": {"en": "Walk me through your steps. Which step was the key one, and why?",
                "hi": "अपने कदम एक-एक करके बताइए। सबसे ज़रूरी कदम कौन सा था, और क्यों?",
                "kn": "ನಿಮ್ಮ ಹಂತಗಳನ್ನು ಒಂದೊಂದಾಗಿ ಹೇಳಿ. ಮುಖ್ಯ ಹಂತ ಯಾವುದು, ಏಕೆ?"},
    "l_check": {"en": "How would you quickly check that your answer makes sense, without solving it all again?",
                "hi": "पूरा फिर से हल किए बिना आप जल्दी कैसे जाँचेंगे कि आपका जवाब सही लगता है?",
                "kn": "ಮತ್ತೆ ಸಂಪೂರ್ಣ ಬಿಡಿಸದೆ ನಿಮ್ಮ ಉತ್ತರ ಸರಿ ಎನ್ನಿಸುತ್ತದೆ ಎಂದು ಬೇಗ ಹೇಗೆ ಪರಿಶೀಲಿಸುತ್ತೀರಿ?"},
    "l_whatif": {"en": "Suppose {what}. What changes in your answer, and why?",
                 "hi": "मान लीजिए {what}। आपके जवाब में क्या बदलेगा, और क्यों?",
                 "kn": "{what} ಎಂದುಕೊಳ್ಳಿ. ನಿಮ್ಮ ಉತ್ತರದಲ್ಲಿ ಏನು ಬದಲಾಗುತ್ತದೆ, ಏಕೆ?"},
    "c_why": {"en": "Why did you pick these values? Tell me the calculation in one or two lines.",
              "hi": "आपने यही मान क्यों चुने? हिसाब एक-दो पंक्तियों में बताइए।",
              "kn": "ಈ ಮೌಲ್ಯಗಳನ್ನೇ ಏಕೆ ಆರಿಸಿದಿರಿ? ಲೆಕ್ಕವನ್ನು ಒಂದೆರಡು ಸಾಲಿನಲ್ಲಿ ಹೇಳಿ."},
    "c_risk": {"en": "What would happen if {what}?", "hi": "क्या होता अगर {what}?", "kn": "{what} ಏನಾಗುತ್ತಿತ್ತು?"},
    "c_check": {"en": "How would you check this on a real bench with a multimeter? Where would you put the probes?",
                "hi": "असली बेंच पर मल्टीमीटर से आप इसे कैसे जाँचेंगे? प्रोब कहाँ लगाएँगे?",
                "kn": "ನಿಜವಾದ ಬೆಂಚ್‌ನಲ್ಲಿ ಮಲ್ಟಿಮೀಟರ್‌ನಿಂದ ಇದನ್ನು ಹೇಗೆ ಪರಿಶೀಲಿಸುತ್ತೀರಿ? ಪ್ರೋಬ್‌ಗಳನ್ನು ಎಲ್ಲಿ ಇಡುತ್ತೀರಿ?"},
}

# ---------------------------------------------------------------- the registry
KINDS = {
    "code": {"tasks": CODE_TASKS, "serve": code_serve, "grade": code_grade, "followups": code_followups,
             "skills": {"S01", "S02", "S05", "S06", "S07", "S08", "S09", "S12", "S14", "S28", "S29", "S30", "S32"}},
    "logic": {"tasks": LOGIC_TASKS, "serve": logic_serve, "grade": logic_grade, "followups": logic_followups,
              "skills": {"S52", "S48", "S49", "S11", "S57", "S58", "S59", "S60", "S43", "S47", "S32"}},
    "circuit": {"tasks": CIRCUIT_TASKS, "serve": circuit_serve, "grade": circuit_grade, "followups": circuit_followups,
                "skills": {"S33", "S34", "S35", "S36", "S37", "S38", "S39", "S40", "S41", "S42"}},
}
TASKS = {tid: {**t, "id": tid, "kind": k} for k, K in KINDS.items() for tid, t in K["tasks"].items()}


def catalog(lang="en"):
    return [{"id": tid, "kind": t["kind"], "title": _tr(t["title"], lang), "level": t["level"], "minutes": t["minutes"], "skills": t["skills"]}
            for tid, t in TASKS.items()]


def pick(skills, kind=None, avoid=(), rng=None):
    """Task for a set of skills (job or target role). Kind by overlap with each kind's skill family (logic when nothing
    matches: problem solving is general), then the task with the most shared skills; ties broken at random."""
    rng = rng or random.Random()
    skills = set(skills or [])
    if kind not in KINDS:
        score = {k: len(skills & K["skills"]) + (0.5 if k == "logic" else 0) for k, K in KINDS.items()}
        kind = max(score, key=lambda k: (score[k], k == "code"))
    pool = [t for t in TASKS.values() if t["kind"] == kind]
    fresh = [t for t in pool if t["id"] not in set(avoid)] or pool
    best = max(len(skills & set(t["skills"])) for t in fresh)
    top = [t for t in fresh if len(skills & set(t["skills"])) == best]
    return rng.choice(sorted(top, key=lambda t: t["id"]))["id"]


def default_code_lang(skills):
    return "js" if set(skills or []) & {"S02", "S29", "S03"} else "py"


def serve(tid, st, lang):
    t = TASKS[tid]
    rng = random.Random(st["seed"])
    pub = KINDS[t["kind"]]["serve"](t, rng, lang, st)
    return {"id": tid, "kind": t["kind"], "title": _tr(t["title"], lang), "level": t["level"], "minutes": t["minutes"], "skills": t["skills"], **pub}


def grade(tid, st, sub):
    t = TASKS[tid]
    return KINDS[t["kind"]]["grade"](t, st, sub)


def followups(tid, st, lang):
    t = TASKS[tid]
    return KINDS[t["kind"]]["followups"](t, st, lang)


def hint(tid, lang):
    t = TASKS[tid]
    if "hint" in t:
        return _tr(t["hint"], lang)
    return _tr(NUDGE["generic2"], lang)


NUDGE = {
    "generic1": {"en": "Take your time. If you are stuck, try the simplest version first, even if it is slow, then improve it.",
                 "hi": "आराम से कीजिए। अगर अटक गए हैं, तो पहले सबसे आसान तरीका आज़माइए, चाहे धीमा हो, फिर उसे बेहतर बनाइए।",
                 "kn": "ನಿಧಾನವಾಗಿ ಮಾಡಿ. ಸಿಕ್ಕಿಹಾಕಿಕೊಂಡಿದ್ದರೆ, ಮೊದಲು ಅತಿ ಸರಳ ರೂಪ ಪ್ರಯತ್ನಿಸಿ, ನಿಧಾನವಾದರೂ ಸರಿ, ನಂತರ ಸುಧಾರಿಸಿ."},
    "generic2": {"en": "Try writing down the steps on a small example by hand first. What happens at each step?",
                 "hi": "पहले एक छोटे उदाहरण पर हाथ से कदम लिखकर देखिए। हर कदम पर क्या होता है?",
                 "kn": "ಮೊದಲು ಒಂದು ಚಿಕ್ಕ ಉದಾಹರಣೆಯಲ್ಲಿ ಕೈಯಿಂದ ಹಂತಗಳನ್ನು ಬರೆದು ನೋಡಿ. ಪ್ರತಿ ಹಂತದಲ್ಲಿ ಏನಾಗುತ್ತದೆ?"},
    "time": {"en": "About two minutes left. Make sure you submit what you have.",
             "hi": "लगभग दो मिनट बचे हैं। जो है उसे जमा ज़रूर कीजिए।",
             "kn": "ಸುಮಾರು ಎರಡು ನಿಮಿಷ ಉಳಿದಿದೆ. ಇರುವುದನ್ನು ಸಲ್ಲಿಸಲು ಮರೆಯಬೇಡಿ."},
}

SAY = {
    "hello": {"en": "Hi {name}, I am {iv}. In this technical round you will solve one task: {title}. Read it on the screen. {how} Then I will ask you two or three questions about your own work. Take your time.",
              "hi": "नमस्ते {name}, मैं {iv} हूँ। इस टेक्निकल राउंड में आप एक काम हल करेंगे: {title}। उसे स्क्रीन पर पढ़िए। {how} फिर मैं आपके काम के बारे में दो-तीन सवाल {puchu}। आराम से कीजिए।",
              "kn": "ನಮಸ್ಕಾರ {name}, ನಾನು {iv}. ಈ ತಾಂತ್ರಿಕ ಸುತ್ತಿನಲ್ಲಿ ನೀವು ಒಂದು ಕೆಲಸ ಬಿಡಿಸುತ್ತೀರಿ: {title}. ಅದನ್ನು ಪರದೆಯ ಮೇಲೆ ಓದಿ. {how} ನಂತರ ನಿಮ್ಮ ಕೆಲಸದ ಬಗ್ಗೆ ಎರಡು ಮೂರು ಪ್ರಶ್ನೆ ಕೇಳುತ್ತೇನೆ. ನಿಧಾನವಾಗಿ ಮಾಡಿ."},
    # the middle of the intro, per task kind
    "how_code": {"en": "Write your function, run the sample tests as often as you like, and press Submit when you are ready. More tests stay hidden until then.",
                 "hi": "अपना फ़ंक्शन लिखिए, सैंपल टेस्ट जितनी बार चाहें चलाइए, और तैयार होने पर Submit दबाइए। तब तक कुछ और टेस्ट छिपे रहते हैं।",
                 "kn": "ನಿಮ್ಮ ಫಂಕ್ಷನ್ ಬರೆಯಿರಿ, ಮಾದರಿ ಪರೀಕ್ಷೆಗಳನ್ನು ಎಷ್ಟು ಬಾರಿ ಬೇಕಾದರೂ ಓಡಿಸಿ, ಸಿದ್ಧವಾದಾಗ Submit ಒತ್ತಿ. ಅಲ್ಲಿಯವರೆಗೆ ಇನ್ನಷ್ಟು ಪರೀಕ್ಷೆಗಳು ಗುಪ್ತವಾಗಿರುತ್ತವೆ."},
    "how_logic": {"en": "Work it out step by step, write your reasoning in the working box, give the final answer, and press Submit.",
                  "hi": "इसे कदम दर कदम हल कीजिए, अपना तर्क हल वाले बॉक्स में लिखिए, आख़िरी जवाब दीजिए, और Submit दबाइए।",
                  "kn": "ಹಂತ ಹಂತವಾಗಿ ಲೆಕ್ಕ ಮಾಡಿ, ನಿಮ್ಮ ತರ್ಕವನ್ನು ಲೆಕ್ಕದ ಪೆಟ್ಟಿಗೆಯಲ್ಲಿ ಬರೆಯಿರಿ, ಅಂತಿಮ ಉತ್ತರ ಕೊಡಿ, Submit ಒತ್ತಿ."},
    "how_circuit": {"en": "Choose the values on the bench, measure as often as you like, write your calculation, and press Submit when you are sure.",
                    "hi": "बेंच पर मान चुनिए, जितनी बार चाहें नापिए, अपना हिसाब लिखिए, और पक्का होने पर Submit दबाइए।",
                    "kn": "ಬೆಂಚ್‌ನಲ್ಲಿ ಮೌಲ್ಯಗಳನ್ನು ಆರಿಸಿ, ಎಷ್ಟು ಬಾರಿ ಬೇಕಾದರೂ ಅಳೆಯಿರಿ, ನಿಮ್ಮ ಲೆಕ್ಕ ಬರೆಯಿರಿ, ಖಚಿತವಾದಾಗ Submit ಒತ್ತಿ."},
    "submitted": {"en": "Thanks, I have your submission.", "hi": "धन्यवाद, आपका जवाब मिल गया।", "kn": "ಧನ್ಯವಾದ, ನಿಮ್ಮ ಸಲ್ಲಿಕೆ ಸಿಕ್ಕಿತು."},
    "next": {"en": "Okay.", "hi": "ठीक है।", "kn": "ಸರಿ."},
    "bye": {"en": "That's all for this round. Thank you {name}. Your result is ready.", "hi": "इस राउंड के लिए बस इतना। धन्यवाद {name}। आपका नतीजा तैयार है।",
            "kn": "ಈ ಸುತ್ತಿಗೆ ಇಷ್ಟೇ. ಧನ್ಯವಾದ {name}. ನಿಮ್ಮ ಫಲಿತಾಂಶ ಸಿದ್ಧವಾಗಿದೆ."},
}


# ---------------------------------------------------------------- model help (optional, capped, falls back silently)
def llm_followups(tid, st, sub, lang, persona_name):
    """2 to 3 questions about the candidate's own work, worded by the model. None without a model."""
    if not config.llm_ready():
        return None
    t = TASKS[tid]
    g = st.get("grade") or {}
    out = llm.complete_json_timed(
        f"You are {persona_name}, a fair technical interviewer. The candidate just submitted a hands-on task. "
        "Write exactly 3 short spoken follow-up questions about THEIR submission: one on complexity or method, one on an edge case or a failure "
        "(mention the real failing count if any), one on why they chose this approach or what they would change. Refer to their actual code, "
        "variable names or values. Never reveal a full solution. One or two sentences each, no markdown. "
        f"Write in language code '{lang}' (hi in Devanagari, kn in Kannada script). "
        'Return JSON {"questions": [{"focus": "complexity|edge|approach", "text": "...", "keys": ["3-6 lowercase English words a good answer would mention"]}]}',
        json.dumps({"task": _tr(t["title"], "en"), "statement": serve(tid, st, "en").get("statement"), "kind": t["kind"],
                    "submission": {k: (v[:3000] if isinstance(v, str) else v) for k, v in sub.items() if k in ("code", "code_lang", "answer", "steps", "values")},
                    "result": {"passed": g.get("passed"), "total": g.get("total"), "correctness_why": (g.get("correctness") or {}).get("why"),
                               "approach_why": (g.get("approach") or {}).get("why")}}, ensure_ascii=False)[:7000],
        timeout=8, temperature=0.5)
    qs = [q for q in (out or {}).get("questions", []) if isinstance(q, dict) and isinstance(q.get("text"), str) and 8 < len(q["text"]) < 400]
    if len(qs) < 2:
        return None
    return [{"focus": str(q.get("focus") or "approach")[:20], "text": q["text"].strip(),
             "keys": [str(k).lower()[:30] for k in (q.get("keys") or []) if isinstance(k, str)][:8]} for q in qs[:3]]


def llm_approach(tid, st, sub):
    """Model review of the approach (0-4 + reason). None without a model; the rule score stays as the fallback."""
    if not config.llm_ready():
        return None
    t = TASKS[tid]
    out = llm.complete_json_timed(
        "You review a candidate's solution to a short technical task for a junior hiring round. Rate the APPROACH only (not correctness): "
        "0 none, 1 brute force or confused, 2 works but clearly not the expected method, 3 sound, 4 clean and efficient. "
        "Ground the reason in the submission. Be fair to beginners; never judge language or style of English. "
        'Return JSON {"score": 0-4, "reason": "one sentence"}',
        json.dumps({"task": _tr(t["title"], "en"), "kind": t["kind"],
                    "submission": {k: (v[:3000] if isinstance(v, str) else v) for k, v in sub.items() if k in ("code", "code_lang", "answer", "steps", "values")}},
                   ensure_ascii=False)[:6000], timeout=8, temperature=0.2)
    if out and isinstance(out.get("score"), int) and isinstance(out.get("reason"), str):
        return {"score": max(0, min(4, out["score"])), "reason": out["reason"][:300]}
    return None


REASON_RX = r"because|so that|since|therefore|that is why|which means|क्योंकि|इसलिए|ताकि|ಏಕೆಂದರೆ|ಆದ್ದರಿಂದ"


FOCUS_TERMS = {
    "complexity": ["o(", "linear", "quadratic", "log", "time", "space", "memory", "loop", "pass", "constant", "grows", "slow", "fast"],
    "edge": ["empty", "zero", "negative", "duplicate", "large", "single", "repeat", "null", "none", "missing", "edge", "fail", "case", "huge", "nested"],
    "approach": ["hash", "map", "set", "dict", "sort", "pointer", "stack", "recurs", "loop", "faster", "because", "instead", "chose", "count", "group"],
    "steps": ["first", "then", "step", "rate", "total", "speed", "percent", "divide", "multiply", "add", "per"],
    "check": ["check", "estimate", "reverse", "substitute", "round", "sense", "measure", "meter", "verify"],
    "whatif": ["double", "half", "more", "less", "same", "increase", "decrease", "faster", "slower"],
    "why": ["ohm", "volt", "current", "formula", "calculate", "divide", "resist", "power", "watt", "amp"],
    "risk": ["burn", "hot", "heat", "current", "blow", "drop", "damage", "fire", "melt", "short"],
}
STOP = {"about", "which", "would", "could", "should", "there", "their", "these", "those", "where", "while", "your", "what", "when", "with", "this", "that",
        "have", "from", "into", "does", "make", "work", "code", "solution", "answer", "please", "explain", "walk", "through", "using", "used", "tell"}
CODE_WORDS = {"function", "return", "const", "let", "var", "def", "for", "while", "pass", "None", "True", "False", "else", "elif", "and", "not", "the", "new", "length", "push", "append", "range", "len"}


def relevance(q, answer, work=""):
    """Does the answer address what was asked and refer to the candidate's own work? Explainable, offline.
    Returns (on_question, on_own_work, checked). Non-Latin answers (hi/kn) are not checked here: the model judges them."""
    t = (answer or "").strip()
    latin = sum(c.isascii() and c.isalpha() for c in t)
    if not t or latin < 0.6 * sum(c.isalpha() for c in t):
        return True, True, False
    low = t.lower()
    terms = set(q.get("keys") or []) | set(FOCUS_TERMS.get(q.get("focus") or "", []))
    qwords = {w.lower() for w in re.findall(r"[A-Za-z]{5,}", q.get("text") or "")} - STOP
    hit = lambda k: (k in low) if not k[0].isalpha() else bool(re.search(r"\b" + re.escape(k), low))
    on_q = any(k and hit(k) for k in terms) or any(re.search(r"\b" + w + r"\b", low) for w in qwords) or bool(re.search(r"o\s*\(\s*(n|1|log)", low))
    idents = {w.lower() for w in re.findall(r"[A-Za-z_][A-Za-z0-9_]{2,}", work or "") if w not in CODE_WORDS}
    nums = set(re.findall(r"\d+(?:\.\d+)?", work or ""))
    on_own = any(re.search(r"\b" + re.escape(i) + r"\b", low) for i in idents) or any(n in t for n in nums if len(n) > 1) \
        or bool(re.search(r"\b(my|i)\b.{0,40}\b(code|loop|function|map|stack|list|answer|step|calculation|resistor|fuse|formula)", low))
    return on_q, on_own, True


def score_followup(q, answer, lang, code=""):
    """0-4 on four checks: uses the right terms, gives a reason, refers to their own work, enough depth.
    Relevance gate: an answer that neither addresses the question nor refers to the submitted work scores 0 or 1,
    one that does only one of the two is capped at 2. The model scores instead when configured, under the same cap."""
    t = (answer or "").strip()
    words = len(t.split())
    low = t.lower()
    keys = q.get("keys") or []
    idents = {w for w in re.findall(r"[A-Za-z_][A-Za-z0-9_]{2,}", code or "") if w not in CODE_WORDS}
    crit = {"terms": any(k and k in low for k in keys) or bool(re.search(r"o\s*\(\s*(n|1|log)", low)),
            "reasoning": bool(re.search(REASON_RX, t, re.I)),
            "specific": bool(re.search(r"\d", t)) or any(i.lower() in low for i in idents),
            "depth": words >= 25}
    on_q, on_own, checked = relevance(q, t, code)
    cap, cap_reason = 4, None
    if checked and not on_q and not on_own:
        cap, cap_reason = (1 if crit["reasoning"] else 0), "Off-topic: the answer does not address the question or refer to the submitted work."
    elif checked and not on_q:
        cap, cap_reason = 2, "Partly off-topic: the answer talks about the work but not what was asked."
    elif checked and not on_own:
        cap, cap_reason = 2, "Generic: the answer does not refer to the candidate's own work."
    if words < 4:
        res = {"score": 0, "criteria": {k: False for k in crit}, "reason": "Too short to judge (offline rubric).", "scorer": "offline"}
    else:
        res = {"score": max(1, sum(crit.values())), "criteria": crit,
               "reason": "Shows: " + (", ".join(k for k, v in crit.items() if v) or "a basic attempt") + " (offline rubric).", "scorer": "offline"}
    if config.llm_ready() and words >= 4:
        out = llm.complete_json_timed(
            "Score a candidate's answer to a follow-up question about their own technical work, 0-4: 0 nothing or off-topic, 1 vague or generic, "
            "2 partly right, 3 right with a reason, 4 right, reasoned and specific to their work. The answer must address exactly what the question asks "
            "(the approach, complexity, edge cases or check it names) and refer to the submitted work; an answer about something else, or one that "
            "would fit any task, scores 0 or 1 however well written. Do not judge accent, grammar or language. "
            'Return JSON {"score": 0-4, "relevant": true|false, "reason": "one short sentence"}',
            json.dumps({"question": q["text"], "answer": t[:1500], "their_work": (code or "")[:1500]}, ensure_ascii=False), timeout=6, temperature=0.2)
        if out and isinstance(out.get("score"), int):
            sc = max(0, min(4, out["score"]))
            if out.get("relevant") is False:
                sc = min(sc, 1)
            res = {**res, "score": sc, "reason": str(out.get("reason") or "")[:300], "scorer": f"llm:{config.LLM_PROVIDER}", "offline_score": res["score"]}
    if res["score"] > cap:
        res = {**res, "score": cap, "reason": cap_reason, "capped_from": res["score"]}
    res["relevance"] = {"on_question": on_q, "on_own_work": on_own, "checked": checked}
    return res


def rubric(g, fus):
    corr = (g.get("correctness") or {}).get("score", 0)
    appr = (g.get("approach") or {}).get("score", 0)
    answered = [f for f in fus if f.get("score") is not None]
    expl = round(sum(f["score"] for f in answered) / len(answered), 1) if answered else 0
    overall = round(100 * (0.5 * corr + 0.25 * appr + 0.25 * expl) / 4)
    return {"correctness": corr, "approach": appr, "explanation": expl, "overall": overall,
            "weights": {"correctness": 50, "approach": 25, "explanation": 25},
            "level": min(3, overall // 25), "level_cap": 3}


# integrity: the spoken round's counters plus screen sharing. For human review only, never part of the score.
SCREEN_FIELDS = ("screen_not_monitor", "screen_stopped", "screen_unsupported", "snapshots", "camera_lost")


def integrity_grade(p, base_grade):
    g = base_grade(p) or {}
    p = p or {}
    for k in SCREEN_FIELDS:
        g[k] = max(0, int(p.get(k) or 0))
    g["points"] = g.get("points", 0) + 3 * min(g["screen_not_monitor"], 3) + 3 * min(g["screen_stopped"], 3) + 2 * min(g["camera_lost"], 3)
    g["risk"] = "clear" if g["points"] < 4 else "review" if g["points"] < 12 else "high"
    return g


def safe_args(x):
    """Keep only JSON-like values (the browser sends outputs back)."""
    try:
        return json.loads(json.dumps(x))
    except (TypeError, ValueError):
        return None


def is_finite_num(x):
    return isinstance(x, (int, float)) and math.isfinite(x)
