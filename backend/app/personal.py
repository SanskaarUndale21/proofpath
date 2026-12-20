"""Personal context items: questions built from the learner's own resume claims and projects.

A chatbot shown a photo of "In your Shop stock tracker, two cashiers sell the same item at the same moment..." does not
know the learner's project, and the numbers in it are drawn per attempt. With a model available (llm.available()) a
question is written from the claims and projects and checked for shape; otherwise rule based scenarios per skill are
filled with the learner's own project and workplace names. Every personal item has a known answer key and a fixed
difficulty, so it is scored like any other item.
"""
import re

from . import paramitems as P

PERSONAL_B = 0.4


def context(lid):
    """Names the learner wrote themselves: projects, workplaces and the claim line per skill."""
    from . import claims
    ctx = {"projects": [], "places": [], "lines": {}}
    try:
        r = claims.latest_resume(lid) or {}
        for c in r.get("claims") or []:
            ctx["lines"].setdefault(c.get("skill_id"), c.get("line") or "")
            for e in c.get("evidence") or []:
                m = re.search(r"(?:experience|project|projects?)\s*:\s*(.+)", str(e.get("where") or ""), re.I)
                if m:
                    w = m.group(1).strip()
                    place = re.split(r"\s+at\s+", w)[-1] if " at " in w else w
                    (ctx["places"] if "experience" in str(e.get("where")).lower() else ctx["projects"]).append(place[:60])
        for p in claims.list_projects(lid):
            if p.get("source") == "github" and (p.get("report") or {}).get("exists"):
                ctx["projects"].insert(0, p.get("repo") or p.get("name"))
            elif p.get("source") == "link" and (p.get("report") or {}).get("band") == "verified":
                ctx["projects"].append((p.get("report") or {}).get("title") or p.get("name"))
    except Exception:
        pass
    ctx["projects"] = [x for x in dict.fromkeys(ctx["projects"]) if x][:5]
    ctx["places"] = [x for x in dict.fromkeys(ctx["places"]) if x][:5]
    return ctx


def _who(ctx, r):
    if ctx["projects"]:
        return "your project " + r.choice(ctx["projects"])
    if ctx["places"]:
        return "your work at " + r.choice(ctx["places"])
    return None


# Each rule: (ctx-name, rng) -> (question, answer, [3 wrong], why). Numbers are drawn per attempt.
def _sql(w, r):
    q0, a, b = r.randrange(20, 90), r.randrange(2, 9), r.randrange(2, 9)
    return (f"In {w}, two cashiers sell the same item at the same moment. Both read stock {q0}, one sells {a}, the other {b}, "
            f"and each saves its own new stock. Without a transaction or lock, what can end up saved?",
            f"{q0 - a} or {q0 - b}: one sale is lost", [f"{q0 - a - b}, always correct", "an error is always raised", f"{q0}, nothing changes"],
            "Both read the old value, so the second write overwrites the first (a lost update). A transaction, row lock or "
            "UPDATE stock = stock - n fixes it.")


def _py(w, r):
    n = r.randrange(6, 30)
    return (f"In {w}, a loop adds up {n} prices with for i in range(1, {n}) and prices[i]. How many prices are added?",
            str(n - 1), [str(n), str(n - 2), str(n + 1)],
            "range(1, n) gives 1 to n-1, so index 0 is skipped: n-1 prices.")


def _cloud(w, r):
    c, l2 = r.choice([150, 200, 250, 400]), r.randrange(900, 4000, 100)
    return (f"{w[0].upper() + w[1:]} runs on servers that each handle {c} users a second. On a sale day {l2} users a second arrive. "
            f"How many servers must be running at the peak?",
            str(-(-l2 // c)), [str(l2 // c - 1), str(-(-l2 // c) + 3), str(-(-l2 // c) * 2)],
            "Divide the peak load by what one server handles and round up.")


def _trouble(w, r):
    code = r.choice([502, 504])
    return (f"At {w.replace('your work at ', '')}, a client says the site is down. ping works and the browser shows {code}. Where do you look first?",
            "the app server behind the proxy or load balancer", ["the client's Wi-Fi", "the DNS record", "the client's browser cache"],
            f"ping and DNS work, and {code} comes from the proxy: it could not get an answer from the app server behind it.")


def _ticket(w, r):
    n = r.randrange(30, 200)
    return (f"At {w.replace('your work at ', '')} two tickets arrive: P1, the site is down for all {n} clients; P3, one user wants a password reset. "
            "What do you do?",
            "work on P1 first and tell the P3 user when to expect help", ["P3 first because it is quick", "close P3 as a duplicate",
                                                                            "wait for the manager before touching either"],
            "Impact first: an outage for everyone outranks a single user request, and the waiting user is kept informed.")


def _api(w, r):
    s = r.choice([(401, "the request had no valid login token"), (404, "the address or record does not exist"), (429, "too many requests, slow down and retry later"),
                  (500, "the server itself failed while handling it")])
    others = [x for x in ["the request had no valid login token", "the address or record does not exist", "too many requests, slow down and retry later",
                          "the server itself failed while handling it"] if x != s[1]]
    r.shuffle(others)
    return (f"In {w}, a call to your API returns status {s[0]}. What does that tell you?", s[1], others[:3],
            "4xx codes are about the request; 5xx codes are about the server.")


def _test(w, r):
    lo, hi = r.randrange(1, 20), r.randrange(50, 120)
    return (f"In {w}, an age field must accept {lo} to {hi}. Which set of test values checks the boundaries best?",
            f"{lo - 1}, {lo}, {hi}, {hi + 1}", [f"{lo + 5}, {hi - 5}", f"{(lo + hi) // 2} only", f"{lo}, {hi}"],
            "Boundary testing uses just outside and just inside each limit.")


def _data(w, r):
    xs = [r.randrange(20, 40) for _ in range(5)]
    big = r.choice([400, 600, 900])
    vals = xs + [big]
    mean, med = sum(vals) / len(vals), P._median(vals)
    return (f"In {w}, daily orders were {', '.join(map(str, vals))}. To describe a typical day, which number fits better?",
            f"the median, {P.fmt(med)}", [f"the mean, {P.fmt(mean, 1)}", f"the maximum, {big}", f"the sum, {sum(vals)}"],
            "One huge day pulls the mean up; the median is not moved by one outlier.")


def _js(w, r):
    a, b = r.randrange(100, 900, 10), r.randrange(10, 90)
    return (f"In {w}, a form reads two prices from input boxes and shows a + b. The boxes hold {a} and {b}. What is shown?",
            f"{a}{b}", [str(a + b), "NaN", f"{a} {b}"],
            "Input values are strings, so + joins them. Convert with Number() first.")


def _backend(w, r):
    return (f"In {w}, the payment request times out and the phone retries it. How do you stop a double charge?",
            "send an idempotency key and ignore repeats with the same key", ["retry faster", "return 500 on every retry",
                                                                              "ask the customer to pay again"],
            "An idempotency key lets the server recognise the same request and return the first result.")


RULES = {"S05": _sql, "S01": _py, "S07": _py, "S22": _cloud, "S23": _trouble, "S20": _trouble, "S21": _trouble, "S25": _ticket,
         "S24": _ticket, "S08": _api, "S28": _backend, "S09": _test, "S30": _test, "S11": _data, "S13": _data, "S14": _data,
         "S02": _js, "S29": _js}


def _llm(skill_name, ctx, lang):
    from . import llm
    if not llm.available():
        return None
    sys_ = ("You write one multiple choice question that tests a skill, set inside the learner's own project or workplace. "
            "It must need understanding, not recall, and must not be answerable without reading the scenario. "
            'Reply JSON: {"q": str, "answer": str, "wrong": [str, str, str], "why": str}. Plain words, no dashes.')
    user = (f"Skill: {skill_name}. Language: {lang}. Projects: {ctx['projects']}. Workplaces: {ctx['places']}. "
            f"Their resume line: {next(iter(ctx['lines'].values()), '')}")
    j = llm.complete_json(sys_, user)
    try:
        q, a, w = str(j["q"]).strip(), str(j["answer"]).strip(), [str(x).strip() for x in j["wrong"]][:3]
        if len(q) < 20 or len(w) < 3 or a in w or len(set(w)) < 3:
            return None
        return q[:400], a[:120], [x[:120] for x in w], str(j.get("why") or "")[:300]
    except (TypeError, KeyError, ValueError):
        return None


def make(lid, skill_id, lang, seed, n=1):
    """One personal item for this skill, or None when the learner gave nothing to build on.
    Returns (public payload, secret answer, why)."""
    from . import data
    ctx = context(lid)
    r = P.seed_rng(f"{seed}|personal|{skill_id}|{n}")
    w = _who(ctx, r)
    if not w:
        return None
    made, source = None, "rule"
    sk = data.skills().get(skill_id)
    name = sk.get("name") if isinstance(sk, dict) else str(sk or skill_id)
    if ctx["projects"] or ctx["places"]:
        made = _llm(name, ctx, lang)
        source = "llm" if made else "rule"
    if not made:
        rule = RULES.get(skill_id)
        if not rule:
            return None
        made = rule(w, r)
    q, ans, wrong, why = made
    opts = [ans, *wrong[:3]]
    r.shuffle(opts)
    iid = f"PX{skill_id}{n}"
    pub = {"item_id": iid, "skill_id": skill_id, "kind": "mcq", "head": q, "options": opts, "personal": True, "param": True,
           "variant": P.seed_rng(q).randbytes(4).hex()}
    return pub, ans, {"why": why, "source": source, "b": PERSONAL_B}
