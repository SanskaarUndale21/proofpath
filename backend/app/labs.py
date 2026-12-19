"""Interactive performance items (not MCQ) + code tracer for visual learning.

Item kinds (all scored right/wrong so they plug into Rasch like any item):
- parsons : drag shuffled lines into the right order (code, SQL, git, process)
- spot    : tap the one wrong row in a table (invoice, data cleaning, tests, outliers)
- bugline : tap the line that causes the bug, given expected vs actual output

Every serve randomises numbers / rows / line ids, so answers can't be shared.
Difficulties are EXPERT SET (not yet calibrated on response data): the "why"
for a level says so. Recalibrate with real responses later (irt.calibrate).
"""
import random
import re
import sys

# ---------------- parsons ----------------
PARSONS = {
    "X101": ("S01", -0.6, {"en": "Arrange the lines: add only the positive numbers, then print the total.",
                           "hi": "लाइनें सही क्रम में लगाइए: सिर्फ़ धनात्मक संख्याएँ जोड़ें, फिर कुल प्रिंट करें।",
                           "kn": "ಸಾಲುಗಳನ್ನು ಸರಿಯಾಗಿ ಜೋಡಿಸಿ: ಧನಾತ್ಮಕ ಸಂಖ್ಯೆಗಳನ್ನು ಮಾತ್ರ ಕೂಡಿಸಿ, ನಂತರ ಮೊತ್ತ ಪ್ರಿಂಟ್ ಮಾಡಿ."},
             ["total = 0", "for n in nums:", "    if n > 0:", "        total += n", "print(total)"]),
    "X102": ("S01", 0.5, {"en": "Arrange the lines into a function that returns the biggest number in a list.",
                          "hi": "लाइनों से ऐसा फ़ंक्शन बनाइए जो सूची की सबसे बड़ी संख्या लौटाए।",
                          "kn": "ಪಟ್ಟಿಯ ಅತಿ ದೊಡ್ಡ ಸಂಖ್ಯೆಯನ್ನು ಹಿಂತಿರುಗಿಸುವ ಫಂಕ್ಷನ್ ಆಗುವಂತೆ ಸಾಲುಗಳನ್ನು ಜೋಡಿಸಿ."},
             ["def biggest(xs):", "    best = xs[0]", "    for x in xs:", "        if x > best:",
              "            best = x", "    return best"]),
    "X103": ("S01", 1.1, {"en": "Arrange the lines to count how many times each word appears.",
                          "hi": "हर शब्द कितनी बार आया, यह गिनने के लिए लाइनें लगाइए।",
                          "kn": "ಪ್ರತಿ ಪದ ಎಷ್ಟು ಬಾರಿ ಬಂದಿದೆ ಎಂದು ಎಣಿಸಲು ಸಾಲುಗಳನ್ನು ಜೋಡಿಸಿ."},
             ["counts = {}", "for w in words:", "    if w not in counts:", "        counts[w] = 0",
              "    counts[w] += 1", "print(counts)"]),
    "X111": ("S05", -0.2, {"en": "Build the SQL: number of PAID orders per city, biggest first.",
                           "hi": "SQL बनाइए: हर शहर में PAID ऑर्डर की गिनती, सबसे ज़्यादा पहले।",
                           "kn": "SQL ರಚಿಸಿ: ಪ್ರತಿ ನಗರದ PAID ಆರ್ಡರ್‌ಗಳ ಸಂಖ್ಯೆ, ಹೆಚ್ಚಿನದು ಮೊದಲು."},
             ["SELECT city, COUNT(*)", "FROM orders", "WHERE status = 'paid'", "GROUP BY city",
              "ORDER BY COUNT(*) DESC"]),
    "X112": ("S05", 0.8, {"en": "Build the SQL: cities whose 2026 sales total is above 50000.",
                          "hi": "SQL बनाइए: वे शहर जिनकी 2026 की कुल बिक्री 50000 से ज़्यादा है।",
                          "kn": "SQL ರಚಿಸಿ: 2026 ರ ಒಟ್ಟು ಮಾರಾಟ 50000 ಮೀರಿದ ನಗರಗಳು."},
             ["SELECT city, SUM(amount)", "FROM orders", "WHERE year = 2026", "GROUP BY city",
              "HAVING SUM(amount) > 50000", "ORDER BY city"]),
    "X121": ("S04", -0.7, {"en": "Put the steps in order: copy a project, change it, share your change.",
                           "hi": "कदम क्रम में लगाइए: प्रोजेक्ट कॉपी करें, बदलें, बदलाव शेयर करें।",
                           "kn": "ಹಂತಗಳನ್ನು ಕ್ರಮದಲ್ಲಿ ಇಡಿ: ಪ್ರಾಜೆಕ್ಟ್ ನಕಲಿಸಿ, ಬದಲಿಸಿ, ಬದಲಾವಣೆ ಹಂಚಿಕೊಳ್ಳಿ."},
             ["git clone <url>", "edit the files", "git add .", "git commit -m \"fix\"", "git push"]),
    "X122": ("S04", 0.4, {"en": "Put the steps in order: fix a bug on your own branch and ask for review.",
                          "hi": "कदम क्रम में लगाइए: अपनी ब्रांच पर बग ठीक करें और रिव्यू माँगें।",
                          "kn": "ಹಂತಗಳನ್ನು ಕ್ರಮದಲ್ಲಿ ಇಡಿ: ನಿಮ್ಮ ಬ್ರಾಂಚ್‌ನಲ್ಲಿ ಬಗ್ ಸರಿಪಡಿಸಿ, ರಿವ್ಯೂ ಕೇಳಿ."},
             ["git checkout -b fix-login", "edit and test the fix", "git add . && git commit -m \"fix login\"",
              "git pull origin main  (solve conflicts)", "git push origin fix-login", "open a pull request"]),
    "X131": ("S20", 0.2, {"en": "Put in order: what happens when you open shop.in in a browser?",
                          "hi": "क्रम में लगाइए: ब्राउज़र में shop.in खोलने पर क्या होता है?",
                          "kn": "ಕ್ರಮದಲ್ಲಿ ಇಡಿ: ಬ್ರೌಸರ್‌ನಲ್ಲಿ shop.in ತೆರೆದಾಗ ಏನಾಗುತ್ತದೆ?"},
             ["You type shop.in", "Browser checks its own cache", "Asks the DNS resolver",
              "Resolver finds the IP address", "Browser connects to that IP", "Server sends the page"]),
    "X141": ("S25", -0.5, {"en": "Put a support ticket's life in order.",
                           "hi": "सपोर्ट टिकट के चरण क्रम में लगाइए।",
                           "kn": "ಸಪೋರ್ಟ್ ಟಿಕೆಟ್‌ನ ಹಂತಗಳನ್ನು ಕ್ರಮದಲ್ಲಿ ಇಡಿ."},
             ["New", "Assigned", "In progress", "Resolved", "Closed"]),
    "X142": ("S23", 0.3, {"en": "A user says 'my printer stopped'. Put your troubleshooting steps in a sensible order.",
                          "hi": "यूज़र कहता है 'प्रिंटर बंद हो गया'। जाँच के कदम सही क्रम में लगाइए।",
                          "kn": "ಬಳಕೆದಾರರು 'ಪ್ರಿಂಟರ್ ನಿಂತಿದೆ' ಎನ್ನುತ್ತಾರೆ. ಪರಿಶೀಲನೆಯ ಹಂತಗಳನ್ನು ಸರಿಯಾದ ಕ್ರಮದಲ್ಲಿ ಇಡಿ."},
             ["Listen and note the exact problem", "Ask what changed recently",
              "Check simple things: power, cable, paper", "Try one fix at a time and test",
              "Confirm with the user it works", "Write what you did in the ticket"]),
    "X151": ("S03", -0.2, {"en": "Arrange the HTML for a page with a heading and a link.",
                           "hi": "हेडिंग और लिंक वाले पेज के लिए HTML क्रम में लगाइए।",
                           "kn": "ಶೀರ್ಷಿಕೆ ಮತ್ತು ಲಿಂಕ್ ಇರುವ ಪುಟಕ್ಕಾಗಿ HTML ಜೋಡಿಸಿ."},
             ["<html>", "  <body>", "    <h1>Tailor Shop</h1>", "    <a href=\"/orders\">Orders</a>",
              "  </body>", "</html>"]),
    "X161": ("S30", 0.6, {"en": "Arrange the parts of a good test case.",
                          "hi": "एक अच्छे टेस्ट केस के हिस्से क्रम में लगाइए।",
                          "kn": "ಒಳ್ಳೆಯ ಟೆಸ್ಟ್ ಕೇಸ್‌ನ ಭಾಗಗಳನ್ನು ಕ್ರಮದಲ್ಲಿ ಇಡಿ."},
             ["ID and short title", "Preconditions (what must be true first)", "Steps to follow",
              "Expected result", "Actual result when run", "Pass or fail"]),
    "X171": ("S26", 0.3, {"en": "A shop owner wants an app. Arrange the steps before building anything.",
                          "hi": "दुकानदार को ऐप चाहिए। कुछ बनाने से पहले के कदम क्रम में लगाइए।",
                          "kn": "ಅಂಗಡಿ ಮಾಲೀಕರಿಗೆ ಆ್ಯಪ್ ಬೇಕು. ಏನನ್ನಾದರೂ ಮಾಡುವ ಮೊದಲು ಹಂತಗಳನ್ನು ಜೋಡಿಸಿ."},
             ["Meet the owner and listen", "Ask what problem it must solve", "List must-haves vs nice-to-haves",
              "Write it down and confirm with the owner", "Sketch screens and get feedback"]),
}

# ---------------- spot the wrong row ----------------
SPOT_HEAD = {
    "S31": {"en": "One row has a wrong total. Tap it.", "hi": "एक पंक्ति का टोटल गलत है। उस पर टैप करें।",
            "kn": "ಒಂದು ಸಾಲಿನ ಮೊತ್ತ ತಪ್ಪಾಗಿದೆ. ಅದನ್ನು ಟ್ಯಾಪ್ ಮಾಡಿ."},
    "S12": {"en": "One customer row needs cleaning before we can use it. Tap it.",
            "hi": "एक ग्राहक पंक्ति को इस्तेमाल से पहले साफ़ करना होगा। उस पर टैप करें।",
            "kn": "ಒಂದು ಗ್ರಾಹಕ ಸಾಲನ್ನು ಬಳಸುವ ಮೊದಲು ಸ್ವಚ್ಛಗೊಳಿಸಬೇಕು. ಅದನ್ನು ಟ್ಯಾಪ್ ಮಾಡಿ."},
    "S10": {"en": "Profit = Sales - Cost. One profit cell is wrong. Tap its row.",
            "hi": "मुनाफ़ा = बिक्री - लागत। एक मुनाफ़ा गलत है। उस पंक्ति पर टैप करें।",
            "kn": "ಲಾಭ = ಮಾರಾಟ - ವೆಚ್ಚ. ಒಂದು ಲಾಭ ತಪ್ಪಾಗಿದೆ. ಆ ಸಾಲನ್ನು ಟ್ಯಾಪ್ ಮಾಡಿ."},
    "S09": {"en": "One test has the wrong expected value. Tap it.",
            "hi": "एक टेस्ट की अपेक्षित वैल्यू गलत है। उस पर टैप करें।",
            "kn": "ಒಂದು ಟೆಸ್ಟ್‌ನ ನಿರೀಕ್ಷಿತ ಮೌಲ್ಯ ತಪ್ಪಾಗಿದೆ. ಅದನ್ನು ಟ್ಯಾಪ್ ಮಾಡಿ."},
    "S11": {"en": "Daily sales for two weeks. Tap the day that is an outlier.",
            "hi": "दो हफ़्तों की रोज़ की बिक्री। जो दिन असामान्य (outlier) है उस पर टैप करें।",
            "kn": "ಎರಡು ವಾರಗಳ ದೈನಂದಿನ ಮಾರಾಟ. ಅಸಾಮಾನ್ಯ (outlier) ದಿನವನ್ನು ಟ್ಯಾಪ್ ಮಾಡಿ."},
}
SPOT = {"X201": ("S31", 0.0, "invoice_easy"), "X202": ("S31", 1.0, "invoice_hard"),
        "X211": ("S12", -0.3, "dirty"), "X221": ("S10", 0.3, "profit"),
        "X231": ("S09", 0.4, "tests_even"), "X232": ("S09", 1.1, "tests_discount"),
        "X241": ("S11", -0.2, "outlier")}

NAMES = ["Asha", "Ravi", "Meena", "Imran", "Kavya", "Suresh", "Fatima", "Arjun", "Divya", "Manoj"]
CITIES = ["Hubballi", "Dharwad", "Belagavi", "Mysuru", "Pune", "Nagpur"]
GOODS = ["Rice 5kg", "Oil 1L", "Soap", "Tea 500g", "Sugar 1kg", "Dal 1kg", "Biscuits", "Salt"]


def _spot(kind, rng):
    if kind.startswith("invoice"):
        rows = []
        for g in rng.sample(GOODS, 5):
            q, p = rng.randint(1, 9), rng.choice([20, 35, 48, 60, 75, 120, 240])
            rows.append([g, q, p, q * p])
        bad = rng.randrange(5)
        if kind == "invoice_easy":
            rows[bad][3] += rng.choice([100, 200, 500])
        else:  # swapped digits or off by a few: needs care
            t = str(rows[bad][3])
            rows[bad][3] = int(t[::-1]) if len(t) > 1 and t != t[::-1] and t[-1] != "0" else rows[bad][3] + rng.choice([2, 3, 9])
        return ["Item", "Qty", "Price", "Total"], rows, bad
    if kind == "dirty":
        rows = []
        for n in rng.sample(NAMES, 6):
            rows.append([n, "9" + "".join(str(rng.randint(0, 9)) for _ in range(9)), rng.choice(CITIES)])
        bad = rng.randrange(6)
        rows[bad][1] = rows[bad][1][:-1 - rng.randint(1, 2)]  # too short
        return ["Name", "Phone", "City"], rows, bad
    if kind == "profit":
        rows = []
        for m in ["Jan", "Feb", "Mar", "Apr", "May"]:
            s = rng.randint(30, 90) * 1000
            c = rng.randint(10, 29) * 1000
            rows.append([m, s, c, s - c])
        bad = rng.randrange(5)
        rows[bad][3] = rows[bad][1] + rows[bad][2]  # added instead of subtracted
        return ["Month", "Sales", "Cost", "Profit"], rows, bad
    if kind == "tests_even":
        nums = rng.sample(range(2, 60), 5)
        rows = [[f"is_even({n})", str(n % 2 == 0)] for n in nums]
        bad = rng.randrange(5)
        rows[bad][1] = str(not (nums[bad] % 2 == 0))
        return ["Call", "Expected"], rows, bad
    if kind == "tests_discount":
        # rule shown in head: 10% off when price is ABOVE 1000
        prices = [500, 1000, 1001, 2000, 1500]
        rng.shuffle(prices)
        rows = [[f"discount({p})", str(round(p * 0.9, 1) if p > 1000 else p)] for p in prices]
        bad = prices.index(1000)
        rows[bad][1] = "900.0"  # classic boundary mistake
        return ["Call (10% off only ABOVE 1000)", "Expected"], rows, bad
    if kind == "outlier":
        base = rng.randint(40, 60)
        vals = [base + rng.randint(-6, 6) for _ in range(14)]
        bad = rng.randrange(14)
        vals[bad] = base * rng.choice([4, 5]) if rng.random() < .6 else max(1, base // 6)
        return ["Day", "Sales"], [[f"Day {i + 1}", v] for i, v in enumerate(vals)], bad
    raise KeyError(kind)


# ---------------- tap the buggy line ----------------
BUG_HEAD = {"en": "This code gives the wrong result. Tap the line that causes the bug.",
            "hi": "यह कोड गलत नतीजा देता है। जिस लाइन से बग है उस पर टैप करें।",
            "kn": "ಈ ಕೋಡ್ ತಪ್ಪು ಫಲಿತಾಂಶ ನೀಡುತ್ತದೆ. ಬಗ್‌ಗೆ ಕಾರಣವಾದ ಸಾಲನ್ನು ಟ್ಯಾಪ್ ಮಾಡಿ."}
BUGS = {
    "X301": ("S07", -0.8, ["def total(xs):", "    s = 1", "    for x in xs:", "        s += x", "    return s"], 1,
             "total([2, 3]) should be 5", "but it returns 6"),
    "X302": ("S07", 0.3, ["def total(xs):", "    s = 0", "    for i in range(1, len(xs)):", "        s += xs[i]", "    return s"], 2,
             "total([4, 5, 6]) should be 15", "but it returns 11"),
    "X303": ("S07", 0.9, ["def has_negative(xs):", "    for x in xs:", "        if x < 0:", "            return True",
                          "        return False"], 4,
             "has_negative([3, -1]) should be True", "but it returns False"),
    "X304": ("S07", 1.3, ["def biggest(xs):", "    best = xs[0]", "    for i in range(len(xs)):", "        if xs[i] > best:",
                          "            best = i", "    return best"], 4,
             "biggest([10, 50, 20]) should be 50", "but it returns 1"),
    "X311": ("S05", 0.6, ["SELECT name", "FROM customers", "WHERE city = 'Hubballi' AND city = 'Pune'", "ORDER BY name"], 2,
             "Should list customers from Hubballi or Pune", "but returns no rows"),
    "X321": ("S03", -0.3, ["<html>", "  <body>", "    <h1>Menu</h1>", "    <a herf=\"/order\">Order now</a>", "  </body>", "</html>"], 3,
             "The 'Order now' link should open /order", "but clicking it does nothing"),
}


def bank():
    """All interactive items as bank entries (same shape as data.item_bank values)."""
    out = {}
    for iid, (s, b, _, _) in PARSONS.items():
        out[iid] = {"id": iid, "skill_id": s, "type": "parsons", "b": b, "prompt": "", "answer": ""}
    for iid, (s, b, _) in SPOT.items():
        out[iid] = {"id": iid, "skill_id": s, "type": "spot", "b": b, "prompt": "", "answer": ""}
    for iid, (s, b, *_r) in BUGS.items():
        out[iid] = {"id": iid, "skill_id": s, "type": "bugline", "b": b, "prompt": "", "answer": ""}
    return out


def present(item, lang, rng):
    iid = item["id"]
    if item["type"] == "parsons":
        s, b, head, lines = PARSONS[iid]
        ids = [f"{rng.getrandbits(24):06x}" for _ in lines]
        order = list(range(len(lines)))
        while order == sorted(order):
            rng.shuffle(order)
        public = {"item_id": iid, "skill_id": s, "kind": "parsons", "head": head.get(lang, head["en"]),
                  "lines": [{"id": ids[i], "text": lines[i]} for i in order]}
        return public, ",".join(ids)
    if item["type"] == "spot":
        s, b, kind = SPOT[iid]
        cols, rows, bad = _spot(kind, rng)
        h = SPOT_HEAD[s]
        return {"item_id": iid, "skill_id": s, "kind": "spot", "head": h.get(lang, h["en"]),
                "columns": cols, "rows": [[str(c) for c in r] for r in rows]}, str(bad)
    if item["type"] == "bugline":
        s, b, lines, bad, expect, actual = BUGS[iid]
        return {"item_id": iid, "skill_id": s, "kind": "bugline", "head": BUG_HEAD.get(lang, BUG_HEAD["en"]),
                "lines": lines, "expected": expect, "actual": actual}, str(bad)
    raise KeyError(item["type"])


# ---------------- code tracer (visual learning) ----------------
# Which visual lab teaches which skill (single source for frontend links)
LAB_FOR = {"S01": "loop_sum", "S06": "find_max", "S07": "loop_sum", "S05": "index", "S20": "dns",
           "S23": "dns", "S22": "dns", "S04": "git"}

TRACE_SNIPPETS = {
    "loop_sum": {"title": "Adding numbers in a loop", "skill": "S01", "params": {"n": (1, 8, 4), "k": (1, 5, 2)},
                 "code": "total = 0\nfor x in range({n}):\n    total = total + x * {k}\nprint(total)"},
    "odd_sum": {"title": "Only odd numbers", "skill": "S01", "params": {"n": (2, 10, 6)},
                "code": "s = 0\nfor i in range({n}):\n    if i % 2 == 1:\n        s = s + i\nprint(s)"},
    "find_max": {"title": "Finding the biggest", "skill": "S06", "params": {"a": (0, 99, 12), "b": (0, 99, 47), "c": (0, 99, 30)},
                 "code": "xs = [{a}, {b}, {c}]\nbest = xs[0]\nfor x in xs:\n    if x > best:\n        best = x\nprint(best)"},
    "count_words": {"title": "Counting with a dictionary", "skill": "S06", "params": {},
                    "code": "words = ['tea', 'rice', 'tea']\ncounts = {}\nfor w in words:\n    counts[w] = counts.get(w, 0) + 1\nprint(counts)"},
}


def trace(snippet_id, params=None):
    """Step-by-step trace of OUR snippet (never user code). params are ints, range checked."""
    sn = TRACE_SNIPPETS[snippet_id]
    vals = {}
    for k, (lo, hi, default) in sn["params"].items():
        v = int((params or {}).get(k, default))
        vals[k] = max(lo, min(hi, v))
    code = re.sub(r"\{(\w+)\}", lambda m: str(vals[m.group(1)]) if m.group(1) in vals else m.group(0), sn["code"])
    steps, out = [], []
    safe = {"range": range, "len": len, "print": lambda *a: out.append(" ".join(map(str, a)))}
    g = {"__builtins__": {}, **safe}

    def tracer(frame, event, arg):
        if frame.f_code.co_filename != "<snippet>":
            return tracer
        if event == "line" and len(steps) < 200:
            v = {k: repr(x) for k, x in frame.f_locals.items() if k not in safe and not k.startswith("__")}
            steps.append({"line": frame.f_lineno, "vars": v, "out": list(out)})
        return tracer

    compiled = compile(code, "<snippet>", "exec")
    sys.settrace(tracer)
    try:
        exec(compiled, g, g)
    finally:
        sys.settrace(None)
    final = {k: repr(x) for k, x in g.items() if k not in safe and not k.startswith("__")}
    steps.append({"line": 0, "vars": final, "out": list(out)})
    return {"id": snippet_id, "title": sn["title"], "skill": sn["skill"], "code": code,
            "params": {k: {"min": lo, "max": hi, "value": vals[k]} for k, (lo, hi, _) in sn["params"].items()},
            "steps": steps}
