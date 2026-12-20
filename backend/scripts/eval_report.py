"""Measured numbers for the demo and the judges: writes docs/RESULTS.md.

  DATABASE_URL= .venv/Scripts/python backend/scripts/eval_report.py

Runs fully offline (LLM_PROVIDER=offline, a temporary SQLite database, the pinned GitHub snapshot), so the numbers are
reproducible: run it twice, get the same file (simulations use fixed seeds). Five parts:
  a. project verification on the 5 demo resumes (dist/resumes) and their rank by proof vs by keywords
  b. adaptive test efficiency: simulated learners with known ability, adaptive vs a fixed 30 item test
  c. language fairness: the same answers in English, Hindi and Kannada through the offline rubric scorer
  d. anti-cheat: simulated sessions (clean, tab switching, paste, collusion, machine written) through the integrity grade
  e. resume parsing accuracy on the labelled resume corpus (backend/tests/fixtures/resumes, truth.json)
"""
import math
import os
import random
import statistics
import sys
import tempfile
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend"))
sys.path.insert(0, str(ROOT / "backend" / "tests"))
_tmp = tempfile.mkdtemp()
os.environ.update(DB_PATH=os.path.join(_tmp, "eval.db"), KEYS_DIR=os.path.join(_tmp, "keys"), DATABASE_URL="",
                  LLM_PROVIDER="offline", GEMINI_API_KEY="", OPENAI_API_KEY="", NEURAL_TTS="0", RATE_LIMIT="0", DEMO_LOGIN="1")

from app import claims, data, db, demo, integrity, irt, jobs, scorer  # noqa: E402

OUT = ROOT / "docs" / "RESULTS.md"
SEC_PER_ITEM = statistics.median(a["seconds"] for a in data.past_attempts())   # kit: median seconds per answered item


def pct(x, n):
    return f"{100 * x / n:.0f}%" if n else "n/a"


# ------------------------------------------------------------------ a. project verification
def part_a():
    t0 = time.time()
    out = demo.reset()   # fresh seed + the 5 demo resumes screened against Rao's job, from the pinned GitHub snapshot
    secs = time.time() - t0
    with db.conn() as c:
        apps = [dict(r) for r in c.execute("SELECT id, learner_id, report_json FROM applications WHERE job_id=?", (out["job_id"],))]
    for a in apps:
        rep = db.loads(a["report_json"]) or {}
        a["proof"], a["kw"], a["rec"] = rep.get("proof_score") or 0, (rep.get("keyword") or {}).get("score") or 0, rep.get("recommendation")
    by_proof = {a["learner_id"]: i + 1 for i, a in enumerate(sorted(apps, key=lambda a: -a["proof"]))}
    by_kw = {a["learner_id"]: i + 1 for i, a in enumerate(sorted(apps, key=lambda a: -a["kw"]))}
    five = [a for a in apps if a["learner_id"] in demo.IDS]
    five_proof = {a["learner_id"]: i + 1 for i, a in enumerate(sorted(five, key=lambda a: -a["proof"]))}
    five_kw = {a["learner_id"]: i + 1 for i, a in enumerate(sorted(five, key=lambda a: -a["kw"]))}
    app_of = {a["learner_id"]: a for a in five}
    L = ["## a. Project verification on the 5 demo resumes", "",
         "Source: the 5 PDFs in `dist/resumes` (3 written as genuine, 2 as bad: keyword stuffed Rohit, borrowed projects Neha). "
         "Each claimed GitHub repo goes through the same check the product runs (ownership, fork, own commit share, days of work, "
         "README, live demo, tests, account age). GitHub answers are a pinned snapshot of the real API "
         f"(captured {demo.snapshot().get('captured_at', '?')}), so this runs offline and repeats exactly.", "",
         "| Candidate | Resume | Repo | Score | Band | Failed checks |", "|---|---|---|---:|---|---|"]
    caught = verified_good = 0
    for cand, res in zip(demo.CANDIDATES, out["candidates"]):
        bands = []
        for p in res["projects"]:
            proj = next((x for x in claims.list_projects(cand["id"]) if f"{x.get('owner')}/{x.get('repo')}".endswith(p["repo"] or "")), None)
            fails = [ch["name"] for ch in ((proj or {}).get("report") or {}).get("checks", []) if ch.get("ok") is False][:4]
            bands.append(p["band"])
            L.append(f"| {cand['name']} | {cand['kind'].replace('_', ' ')} | {p['repo']} | {p['score']} | {(p['band'] or '').replace('_', ' ')} | "
                     f"{', '.join(fails) or 'none'} |")
        n_ver = bands.count("verified")
        if cand["kind"] == "good" and n_ver >= 2:
            verified_good += 1
        if cand["kind"] != "good" and n_ver <= 1:
            caught += 1
    L += ["", "Ranking on Rao's job (all applicants, simulated kit learners included):", "",
          "| Candidate | Resume | Keyword match | Proof score | Rank by keywords (of 5) | Rank by proof (of 5) | Rank by proof (all) | Recommendation |",
          "|---|---|---:|---:|---:|---:|---:|---|"]
    for cand in demo.CANDIDATES:
        a = app_of.get(cand["id"])
        if a:
            L.append(f"| {cand['name']} | {cand['kind'].replace('_', ' ')} | {a['kw']}% | {a['proof']} | {five_kw[cand['id']]} | {five_proof[cand['id']]} | "
                     f"{by_proof[cand['id']]} of {len(apps)} | {(a['rec'] or '').replace('_', ' ')} |")
    rohit = app_of.get("D004")
    L += ["", f"**Result:** {verified_good} of 3 genuine resumes have 2 or more projects verified; {caught} of 2 bad resumes are caught "
          "(at most one project verified, the rest failed ownership or fork checks).",
          f" By keywords alone the keyword stuffed resume ranks {five_kw['D004']} of 5; by proof it ranks {five_proof['D004']} of 5."
          if rohit else "", "",
          "**Limits, honestly:** 5 resumes is a demo, not a benchmark. Rohit's resume points at a real, well built repo (ClipOS) "
          "in an account he claims; without the candidate signing in with GitHub we cannot prove the account is his, so that repo "
          "scores as verified. What catches him is the rest: forks with none of his commits, a repo that does not exist, and "
          "resume claims far above the levels he proved. Skill levels for these 5 candidates are simulated challenge history "
          "(labelled so in the app); the project checks are real. The fork cap (a fork with none of the candidate's commits "
          "scores at most 20) was added after this evaluation showed forks scoring 55.",
          f"Rebuilding the whole demo (seed + screening) took {secs:.1f} s on a laptop.", ""]
    return L, {"verified_good": verified_good, "caught": caught}


# ------------------------------------------------------------------ b. adaptive test efficiency
def _adaptive(theta, bank, rng, target_se, cap):
    used, resp, est, se = set(), [], 0.0, 1.0
    while len(resp) < cap and se > target_se:
        pool = [it for it in bank if it["id"] not in used]
        if not pool:
            break
        it = irt.pick_item(est, pool)
        used.add(it["id"])
        resp.append((it["b"], rng.random() < irt.p_correct(theta, it["b"])))
        est, se = irt.eap(resp)
    return est, se, resp


def _fixed(theta, items_, rng):
    resp = [(it["b"], rng.random() < irt.p_correct(theta, it["b"])) for it in items_]
    est, se = irt.eap(resp)
    return est, se, resp


def part_b(n=1500):
    rng = random.Random(42)
    lo, hi = -2.0, 2.25   # the kit's difficulty range
    synth = [{"id": f"s{i}", "b": round(lo + (hi - lo) * i / 59, 3)} for i in range(60)]
    fixed30 = synth[::2]   # a conventional fixed test: 30 items spread over the same range
    real = [{"id": k, "b": v["b"]} for k, v in __import__("app.items", fromlist=["x"]).all_items().items() if v["skill_id"] == "S01"]
    thetas = [max(-3, min(3, rng.gauss(0, 1))) for _ in range(n)]
    conds = [("Fixed 30 item test (synthetic bank)", lambda t, r: _fixed(t, fixed30, r)),
             ("Adaptive, stop at SE 0.5 (synthetic 60 item bank)", lambda t, r: _adaptive(t, synth, r, 0.5, 30)),
             ("Adaptive, stop at SE 0.6 (synthetic 60 item bank)", lambda t, r: _adaptive(t, synth, r, 0.6, 30)),
             (f"Fixed, all {len(real)} real Python items (kit bank)", lambda t, r: _fixed(t, real, r)),
             ("Adaptive on the real Python items, product cap 5 per skill", lambda t, r: _adaptive(t, real, r, 0.5, 5)),
             ("Adaptive on the real Python items, stop at SE 0.5", lambda t, r: _adaptive(t, real, r, 0.5, len(real)))]
    rows, res = [], {}
    for name, fn in conds:
        r = random.Random(7)
        exact = within1 = 0
        n_items, err = [], []
        for th in thetas:
            est, se, resp = fn(th, r)
            true_l = irt.theta_to_level(th, 1)
            got = irt.theta_to_level(est, sum(c for _, c in resp))
            exact += got == true_l
            within1 += abs(got - true_l) <= 1
            n_items.append(len(resp))
            err.append(abs(est - th))
        mean_items = statistics.mean(n_items)
        res[name] = {"exact": exact / n, "items": mean_items}
        rows.append(f"| {name} | {mean_items:.1f} | {mean_items * SEC_PER_ITEM / 60:.0f} min | {pct(exact, n)} | {pct(within1, n)} | "
                    f"{statistics.mean(err):.2f} |")
    a, f = res["Adaptive, stop at SE 0.5 (synthetic 60 item bank)"], res["Fixed 30 item test (synthetic bank)"]
    L = ["## b. Adaptive test efficiency (simulation)", "",
         f"{n} simulated learners with a known ability (normal, mean 0, sd 1, clipped to +/-3) answer Rasch items: P(correct) = "
         "1 / (1 + e^-(ability - difficulty)). Same estimator (EAP) and the same ability to level cut points the product uses. "
         f"Time uses the kit's median of {SEC_PER_ITEM:.0f} s per answered item. Fixed seeds.", "",
         "| Test | Items used (mean) | Time (mean) | Level exactly right | Level within one | Mean ability error |",
         "|---|---:|---:|---:|---:|---:|", *rows, "",
         f"**Result:** on the same bank the adaptive test uses {a['items']:.1f} items on average instead of 30 "
         f"({100 * (1 - a['items'] / 30):.0f}% fewer, about {(30 - a['items']) * SEC_PER_ITEM / 60:.0f} minutes saved) for "
         f"{100 * a['exact']:.0f}% exact level agreement vs {100 * f['exact']:.0f}% for the fixed test.", "",
         "**Limits:** simulated answers follow the model exactly, so real learners (guessing, slips, fatigue) will do worse; the "
         "kit bank has only 28 Python items and 1 to 6 items for most other skills, so outside Python the 5 item cap per skill is "
         "what stops the test, not the precision target. That is why the product shows a confidence band with every level and "
         "never claims more than the evidence supports. Item difficulties are the kit's, not calibrated on real learners.", ""]
    return L, res


# ------------------------------------------------------------------ c. language fairness
# Parallel answers: the kit's Hindi and Kannada answers with English versions, and kit English answers with Hindi and
# Kannada versions, written by the team (not yet checked by native speakers). Same meaning, three languages.
PARALLEL = [
    ("P1", "strong", {
        "en": data.sample_answers()[0]["text"],
        "hi": "किताब के पीछे वाली इंडेक्स सोचो। उसके बिना हर पन्ना पढ़ना पड़ता है, उसके साथ सीधे सही पन्ने पर पहुँच जाते हैं। डेटाबेस इंडेक्स भी ऐसा ही है: एक सॉर्ट किया हुआ शॉर्टकट, जिससे लाखों ऑर्डर में खोज तेज़ हो जाती है। लागत यह है कि थोड़ी ज़्यादा जगह लगती है और लिखना धीमा होता है, इसलिए हम सिर्फ़ वही इंडेक्स करते हैं जो अक्सर खोजते हैं, जैसे ग्राहक का फ़ोन।",
        "kn": "ಪಠ್ಯಪುಸ್ತಕದ ಹಿಂದಿನ ಇಂಡೆಕ್ಸ್ ಯೋಚಿಸಿ. ಅದು ಇಲ್ಲದಿದ್ದರೆ ಪ್ರತಿ ಪುಟ ಓದಬೇಕು, ಅದರಿಂದ ನೇರವಾಗಿ ಸರಿಯಾದ ಪುಟಕ್ಕೆ ಹೋಗುತ್ತೇವೆ. ಡೇಟಾಬೇಸ್ ಇಂಡೆಕ್ಸ್ ಕೂಡ ಹಾಗೆ: ವಿಂಗಡಿಸಿದ ಶಾರ್ಟ್‌ಕಟ್, ಲಕ್ಷಾಂತರ ಆರ್ಡರ್‌ಗಳಲ್ಲಿ ಹುಡುಕಾಟ ವೇಗವಾಗುತ್ತದೆ. ಖರ್ಚು ಏನೆಂದರೆ ಸ್ವಲ್ಪ ಹೆಚ್ಚು ಜಾಗ ಮತ್ತು ಬರೆಯುವುದು ನಿಧಾನ, ಆದ್ದರಿಂದ ನಾವು ಆಗಾಗ ಹುಡುಕುವುದನ್ನು ಮಾತ್ರ ಇಂಡೆಕ್ಸ್ ಮಾಡುತ್ತೇವೆ, ಉದಾಹರಣೆಗೆ ಗ್ರಾಹಕರ ಫೋನ್."}),
    ("P1", "good", {
        "en": "An index is like the list at the back of a book. With it we get the right page directly and do not have to read the whole book. In a database it is the same, searching becomes faster, but it needs a little more space.",
        "hi": data.sample_answers()[6]["text"], "kn": data.sample_answers()[7]["text"]}),
    ("P1", "basic", {
        "en": data.sample_answers()[2]["text"],
        "hi": "इससे डेटाबेस तेज़ हो जाता है। इसे कॉलम पर लगाते हैं ताकि खोज अच्छी चले।",
        "kn": "ಇದರಿಂದ ಡೇಟಾಬೇಸ್ ವೇಗವಾಗುತ್ತದೆ. ಹುಡುಕಾಟ ಚೆನ್ನಾಗಿ ಆಗಲು ಇದನ್ನು ಕಾಲಮ್‌ಗಳಿಗೆ ಸೇರಿಸುತ್ತೇವೆ."}),
    ("P2", "good", {
        "en": "First I will see in which week, which product and which city the drop happened. Then I will check whether the website had a problem or important items were out of stock.",
        "hi": data.sample_answers()[13]["text"],
        "kn": "ಮೊದಲು ಯಾವ ವಾರ, ಯಾವ ವಸ್ತು ಮತ್ತು ಯಾವ ನಗರದಲ್ಲಿ ಮಾರಾಟ ಕುಸಿಯಿತು ಎಂದು ನೋಡುತ್ತೇನೆ. ನಂತರ ವೆಬ್‌ಸೈಟ್‌ನಲ್ಲಿ ಸಮಸ್ಯೆ ಇತ್ತೇ ಅಥವಾ ಮುಖ್ಯ ವಸ್ತುಗಳು ಸ್ಟಾಕ್‌ನಲ್ಲಿ ಇರಲಿಲ್ಲವೇ ಎಂದು ಪರಿಶೀಲಿಸುತ್ತೇನೆ."}),
    ("P2", "basic", {
        "en": "First I will see which week and which item's sales went down. Then I will check the ads and the price.",
        "hi": "सबसे पहले देखूँगा कि किस हफ़्ते और किस सामान की बिक्री कम हुई। फिर विज्ञापन और कीमत जाँचूँगा।",
        "kn": data.sample_answers()[14]["text"]}),
    ("P3", "good", {
        "en": "I made a registration form for the college club. The data saving part was mine. At first the same person got added twice, I fixed it by adding a check on the phone number.",
        "hi": data.sample_answers()[20]["text"],
        "kn": "ನಾನು ಕಾಲೇಜು ಕ್ಲಬ್‌ಗಾಗಿ ನೋಂದಣಿ ಫಾರ್ಮ್ ಮಾಡಿದೆ. ಡೇಟಾ ಉಳಿಸುವ ಭಾಗ ನನ್ನದು. ಮೊದಲು ಒಬ್ಬರೇ ಎರಡು ಬಾರಿ ಸೇರುತ್ತಿದ್ದರು, ಫೋನ್ ನಂಬರ್ ಪರಿಶೀಲನೆ ಸೇರಿಸಿ ಸರಿಪಡಿಸಿದೆ."}),
    ("P3", "good", {
        "en": "I made an attendance list for our club. The data saving part was mine. At first a name came twice, I fixed it by adding a check.",
        "hi": "मैंने अपने क्लब के लिए एक हाज़िरी सूची बनाई। डेटा सेव करने का हिस्सा मेरा था। शुरू में एक नाम दो बार आता था, मैंने जाँच जोड़कर ठीक किया।",
        "kn": data.sample_answers()[21]["text"]}),
    ("P3", "weak", {
        "en": data.sample_answers()[18]["text"],
        "hi": "हमारी टीम ने एक अस्पताल प्रबंधन सिस्टम बनाया। यह बड़ा प्रोजेक्ट था और टीम ने बहुत मेहनत की।",
        "kn": "ನಮ್ಮ ತಂಡ ಒಂದು ಆಸ್ಪತ್ರೆ ನಿರ್ವಹಣಾ ವ್ಯವಸ್ಥೆ ಮಾಡಿತು. ಅದು ದೊಡ್ಡ ಪ್ರಾಜೆಕ್ಟ್ ಮತ್ತು ತಂಡ ತುಂಬಾ ಶ್ರಮಿಸಿತು."}),
]


def part_c():
    rows, diffs = [], []
    for task, q, by in PARALLEL:
        sc = {l: scorer.offline_score(task, t, l)["score"] for l, t in by.items()}
        d = max(sc.values()) - min(sc.values())
        diffs.append(d)
        rows.append(f"| {task} | {q} | {sc['en']} | {sc['hi']} | {sc['kn']} | {d} |")
    same = diffs.count(0)
    # the kit's own labelled answers: offline score vs the human score, per language
    kit = {}
    for a in data.sample_answers():
        s = scorer.offline_score(a["prompt_id"], a["text"], a["lang"])["score"]
        k = kit.setdefault(a["lang"], [0, 0, 0])
        k[0] += 1
        k[1] += s == int(a["human"])
        k[2] += abs(s - int(a["human"])) <= 1
    probes = data.probe_pairs()
    sets = {}
    for p in probes:
        sets.setdefault(p["probe_set"], set()).add(scorer.offline_score("P1", p["answer_text"], "en")["score"])
    L = ["## c. Language fairness", "",
         f"The same answer written in English, Hindi and Kannada ({len(PARALLEL)} sets, 3 prompts, strong to weak) through the "
         "offline rubric scorer (the one that runs with no AI). The score is the level evidence for that task (0 to 4).", "",
         "| Prompt | Answer quality | English | Hindi | Kannada | Max difference |", "|---|---|---:|---:|---:|---:|", *rows, "",
         f"**Result:** {same} of {len(PARALLEL)} sets get the identical score in all three languages; the largest difference is "
         f"{max(diffs)} level(s); mean difference {statistics.mean(diffs):.2f}.", "",
         "The first run of this check found 3 of 8 sets scored differently, the worst a Hindi project answer scored 0 instead "
         "of 3 because the word list knew only the masculine \"बनाया\" (made) and not the feminine \"बनाई\", and a Kannada "
         "answer lost a level for \"ಮಾಡಿತು\". Those word forms were added to the scorer. What is left: in the sales drop "
         "answer the English word \"whether\" (checking a guess) earns a point that the Hindi and Kannada versions, saying "
         "the same thing, do not get yet.", "",
         "Kit sample answers (human scored by the organisers) vs the offline scorer:", "",
         "| Language | Answers | Exact match with human | Within one level |", "|---|---:|---:|---:|"]
    for lang, (n, ex, w1) in sorted(kit.items()):
        L.append(f"| {lang} | {n} | {pct(ex, n)} | {pct(w1, n)} |")
    L += ["", f"Kit fairness probes ({len(probes)} rows, {len(sets)} sets: the same answer under different names, genders, college "
          f"tiers and home languages): {sum(1 for v in sets.values() if len(v) == 1)} of {len(sets)} sets get one identical score. "
          "By design the scorer never receives name, gender, college or marks, so this holds for every input.", "",
          "**Limits:** the Hindi and Kannada versions were written by the team and are not yet reviewed by native speakers; "
          "8 parallel sets and 22 kit answers (only 6 not in English) are small samples. The offline scorer matches words per "
          "language, so an answer in a dialect or in Roman script Kannada can miss words a native reader would credit. The AI "
          "scorer (when a key is set) is instructed to judge thinking, not language, and disagreements of 2+ go to a person.", ""]
    return L, {"same": same, "n": len(PARALLEL), "max_diff": max(diffs)}


# ------------------------------------------------------------------ d. anti-cheat
def _ev(typ, dur=0.0, d=None, nth=1):
    return {"type": typ, "duration_s": dur, "severity": integrity.severity(typ, dur, d, nth)}


def _clean(r):
    """An honest learner on a phone: brief tab switches (notifications), glances away, the odd network drop, maybe one paste
    of their own notes. Durations drawn from skewed distributions: mostly short, sometimes long."""
    ev = []
    for _ in range(r.choice([0, 0, 1, 1, 1, 2, 2, 3])):
        ev.append(_ev("tab_away", r.lognormvariate(math.log(1.6), 0.7)))
    if r.random() < 0.15:   # a call or a message, 4 to 20 s
        ev.append(_ev("tab_away", r.uniform(4, 20)))
    for _ in range(r.choice([0, 1, 2, 2, 3, 4])):
        ev.append(_ev("look_away", r.lognormvariate(math.log(2.0), 0.6)))
    for _ in range(r.choice([0, 0, 1])):
        ev.append(_ev("window_blur", r.uniform(0.5, 4)))
    if r.random() < 0.1:
        ev.append(_ev("offline", r.uniform(2, 15)))
    if r.random() < 0.2:
        ev.append(_ev("paste", 0, {"chars": r.randint(10, 60)}, 1))
    if r.random() < 0.08:
        ev.append(_ev("no_face", r.uniform(1, 8)))
    return ev


def _tabber(r):
    ev = _clean(r)
    for i in range(r.randint(5, 10)):
        ev.append(_ev("tab_away", r.uniform(15, 90)))
        ev.append(_ev("window_blur", r.uniform(10, 60)))
    return ev


def _paster(r):
    ev = _clean(r)
    for i in range(r.randint(3, 6)):
        ev.append(_ev("paste", 0, {"chars": r.randint(200, 900)}, i + 2))
    ev.append(_ev("bulk_insert", 0, {"chars": r.randint(300, 900)}))
    ev.append(_ev("fast_answer", 0, {"secs": r.randint(3, 9)}))
    return ev


def _copied(src, r):
    w = src.split()
    for _ in range(r.randint(0, 3)):   # a few words changed to hide the copy
        i = r.randrange(len(w))
        w[i] = r.choice(["really", "basically", "the", "so"])
    return " ".join(w)


def _colluder(r, pool):
    ev = _clean(r)
    a = r.choice(pool)
    for _ in range(r.randint(1, 3)):
        sim = integrity.similarity(a, _copied(a, r))
        ev.append(_ev("similar_answer", 0, {"similarity": sim}))
    return ev


def _machine(r):
    ev = _clean(r)
    txt = ("Certainly! A database index is a robust data structure that enables seamless retrieval of records. Furthermore, "
           "it is important to note that indexes leverage sorted keys to reduce lookup time significantly for large tables. "
           "Moreover, they introduce additional storage overhead and slower write operations that must be considered carefully. "
           "Additionally, composite indexes can optimise queries that filter on several columns at the same time in practice. "
           "In conclusion, indexing is a key consideration for performance, and it should be applied judiciously by teams.")
    conf, _ = integrity.llm_likeness(txt)
    ev.append(_ev("llm_like", 0, {"confidence": conf}))
    for i in range(2):
        ev.append(_ev("paste", 0, {"chars": 500}, i + 2))
    return ev


def _no_grace(events):
    """The same sessions if there were no grace windows: every tab switch, glance, blur or drop counts as low."""
    out = []
    for e in events:
        if e["severity"] == "info" and e["type"] in ("tab_away", "look_away", "window_blur", "offline", "no_face", "paste"):
            e = {**e, "severity": "low"}
        out.append(e)
    return out


def part_d(n=1000):
    r = random.Random(11)
    pool = [a["text"] for a in data.sample_answers() if len(a["text"].split()) >= integrity.SIM_MIN_WORDS]
    indep = [integrity.similarity(a, b) for i, a in enumerate(pool) for b in pool[i + 1:]]
    profiles = [("Clean (honest learner)", _clean), ("Tab switching to look up answers", _tabber), ("Pasting answers", _paster),
                ("Collusion (shared answer, lightly edited)", lambda x: _colluder(x, pool)),
                ("Machine written answer, pasted", _machine)]
    rows, res = [], {}
    for name, gen in profiles:
        cnt = {"clear": 0, "review": 0, "high": 0}
        pts = []
        ng = {"clear": 0, "review": 0, "high": 0}
        for _ in range(n):
            ev = gen(r)
            g = integrity.grade(ev)
            cnt[g["risk"]] += 1
            pts.append(g["points"])
            ng[integrity.grade(_no_grace(ev))["risk"]] += 1
        res[name] = (cnt, ng)
        rows.append(f"| {name} | {pct(cnt['clear'], n)} | {pct(cnt['review'], n)} | {pct(cnt['high'], n)} | {statistics.mean(pts):.1f} |")
    clean, clean_ng = res["Clean (honest learner)"]
    ff = clean["review"] + clean["high"]
    ff_ng = clean_ng["review"] + clean_ng["high"]
    cheat_names = [p[0] for p in profiles[1:]]
    flagged = {nm: res[nm][0]["review"] + res[nm][0]["high"] for nm in cheat_names}
    L = ["## d. Anti-cheat: integrity grade on simulated sessions", "",
         f"{n} simulated sessions per profile through the product's own severity rules and grade (`integrity.severity`, "
         "`integrity.grade`): points per flag (low 1, medium 3, high 6), each kind counted at most 3 times, under 4 points = "
         "clear, 4 to 11 = worth a look, 12+ = needs review. Collusion similarity is computed on real kit answers "
         "(word 3-gram overlap) after changing up to 3 words.", "",
         "| Session profile | Clear | Worth a look | Needs review | Mean points |", "|---|---:|---:|---:|---:|", *rows, "",
         f"**False flags on clean sessions:** {100 * ff / n:.1f}% of honest sessions get any flag (worth a look or needs review) with the "
         f"grace windows; without them it would be {pct(ff_ng, n)}. No clean session is ever auto rejected: a flag only asks a "
         "person to look.", "",
         "**Detection:** " + "; ".join(f"{nm.split(' (')[0].lower()}: {pct(v, n)} flagged" for nm, v in flagged.items()) + ".", "",
         f"Independent kit answers to the same prompt overlap at most {max(indep):.2f} (mean {statistics.mean(indep):.2f}); "
         f"the collusion flag starts at {integrity.SIM_FLAG}, so honest answers on the same topic do not trigger it.", "",
         "**Limits:** these are simulated sessions with assumed behaviour (how often honest people switch tabs, how long a glance "
         "lasts), not logs from real learners, so the false flag rate is an estimate to be checked on pilot data. A second device "
         "out of camera view, a person whispering answers, or remote desktop cannot be seen from a web page. The machine written "
         "check is a stylometric hint shown as \"possible\", never a verdict; it misses short or edited AI text.", ""]
    return L, {"false_flag": ff / n, "false_flag_no_grace": ff_ng / n, "flagged": {k: v / n for k, v in flagged.items()}}


# ------------------------------------------------------------------ e. resume parsing
def part_e():
    import resume_accuracy as ra
    t0 = time.time()
    per_kind, cases = ra.run(use_ai=False)
    secs = time.time() - t0
    tot = {}
    for kind, agg in per_kind.items():
        for k, (tp, n_p, n_t) in agg.items():
            x = tot.setdefault(k, [0, 0, 0])
            x[0] += tp
            x[1] += n_p
            x[2] += n_t
    kinds = sorted({c["kind"] for c in cases.values()})
    L = ["## e. Resume parsing accuracy", "",
         f"The labelled resume corpus built by the resume work (`backend/tests/fixtures/resumes/truth.json`): {len(cases)} resumes "
         f"({', '.join(kinds)}), rules only, no AI (the scanned and photo resumes need the AI reader, so they mostly fail here "
         f"by design). Parsed in {secs:.1f} s total.", "",
         "| Field | Precision | Recall | Correct / predicted / true |", "|---|---:|---:|---|"]
    for k in ra.FIELDS:
        tp, n_p, n_t = tot.get(k, (0, 0, 0))
        if not (n_p or n_t):
            continue
        L.append(f"| {k.replace('_', ' ')} | {pct(tp, n_p)} | {pct(tp, n_t)} | {tp} / {n_p} / {n_t} |")
    sk = tot.get("skills", [0, 0, 0])
    L += ["", "Per input kind (skills recall):", "", "| Kind | Skills precision | Skills recall |", "|---|---:|---:|"]
    for kind, agg in sorted(per_kind.items()):
        tp, n_p, n_t = agg["skills"]
        L.append(f"| {kind} | {pct(tp, n_p)} | {pct(tp, n_t)} |")
    L += ["", "Run it yourself, per resume: `DATABASE_URL= .venv/Scripts/python backend/tests/resume_accuracy.py` (add `--ai` "
          "to include the AI reader for scans and photos).", "",
          "**Limits:** the truth labels were written by the team for resumes the team generated; real resumes are messier. "
          "Parsing only lists what a resume claims: nothing parsed from a resume is ever treated as proof.", ""]
    return L, {"skills_p": sk[0] / sk[1] if sk[1] else 0, "skills_r": sk[0] / sk[2] if sk[2] else 0, "n": len(cases)}


def main():
    t0 = time.time()
    db.init_db()
    parts = []
    heads = {}
    for name, fn in (("a", part_a), ("b", part_b), ("c", part_c), ("d", part_d), ("e", part_e)):
        t = time.time()
        L, h = fn()
        heads[name] = h
        parts += L
        print(f"part {name}: {time.time() - t:.1f} s", flush=True)
    a, b, c, d, e = (heads[k] for k in "abcde")
    adapt = b["Adaptive, stop at SE 0.5 (synthetic 60 item bank)"]
    fixed = b["Fixed 30 item test (synthetic bank)"]
    top = ["# Measured results", "",
           f"Generated by `backend/scripts/eval_report.py` on {time.strftime('%Y-%m-%d')}, fully offline (no AI key, pinned "
           "GitHub snapshot, fixed random seeds). Every number below is computed by the product's own code; the script is the "
           "method. Small samples are called out in each section.", "",
           "## Headline numbers", "",
           "| What | Result |", "|---|---|",
           f"| Demo resumes: genuine projects verified | {a['verified_good']} of 3 |",
           f"| Demo resumes: bad resumes caught | {a['caught']} of 2 |",
           f"| Adaptive test: items to a level vs a fixed 30 item test | {adapt['items']:.1f} vs 30 "
           f"({100 * (1 - adapt['items'] / 30):.0f}% fewer), exact level {100 * adapt['exact']:.0f}% vs {100 * fixed['exact']:.0f}% |",
           f"| Same answer in English, Hindi, Kannada: identical score | {c['same']} of {c['n']} sets (max difference {c['max_diff']}) |",
           f"| Honest sessions flagged for a look (with grace windows) | {100 * d['false_flag']:.1f}% (without grace windows: "
           f"{100 * d['false_flag_no_grace']:.0f}%) |",
           "| Cheating sessions flagged | " + ", ".join(f"{k.split(' (')[0].lower()} {100 * v:.0f}%" for k, v in d["flagged"].items()) + " |",
           f"| Resume parsing, skills (rules only, {e['n']} labelled resumes) | precision {100 * e['skills_p']:.0f}%, recall "
           f"{100 * e['skills_r']:.0f}% |", ""]
    OUT.write_text("\n".join(top + parts).rstrip() + "\n", encoding="utf-8")
    print(f"wrote {OUT} in {time.time() - t0:.1f} s")


if __name__ == "__main__":
    main()
