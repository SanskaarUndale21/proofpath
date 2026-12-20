"""AI coach: one explainable feedback report per learner, built from every piece of evidence we hold.

Two layers:
1. facts(lid): deterministic rules over the DB (evidence, interviews, projects, certificates, hackathons,
   applications, recruiter decisions, gap vs target role). Every item carries `cite` entries
   ({id, kind, at, label}) so each claim points to the record that proves it. Nothing here is generated.
2. words: an LLM (llm.complete_json) may rewrite the headline, the patterns and the sample answer outlines
   from those facts ONLY. Its output is checked (cites must exist) and cached per learner + language keyed by
   a hash of the facts, so a finished interview or challenge changes the hash and refreshes the text.
   With no model the rule text is used as is (offline fallback).

Cache table coach_cache is created here with CREATE TABLE IF NOT EXISTS (works on SQLite and Postgres).
"""
import hashlib
import json
import re

from . import claims, config, data, db, gap, llm, profile

SRC = {"items": "challenge quiz", "sandbox": "job simulation", "task": "challenge task", "interview": "interview", "technical": "technical round", "project": "project defense",
       "seed": "practice check"}
MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
CRIT = {  # rubric criterion -> (missing phrase, present phrase, next time tip)
    "example": ("gave no real example", "gave a real example",
                "Add one real example: something you built, fixed or saw."),
    "reasoning": ("did not say why", "explained why",
                  "Say why, with 'because', and walk through your steps in order."),
    "tradeoff_or_check": ("did not say how you would check it or what could go wrong", "said how you would check the work",
                          "End with how you would check it worked, or what could go wrong."),
    "specific": ("stayed general, with no specific detail", "gave specific details",
                 "Name one specific detail: a number, a tool, a file or a step."),
}
FIX = {  # failed verification check -> how to raise it
    "Owned by the candidate": "Link the repository from your own GitHub account, or add your GitHub user name in the resume.",
    "Original, not a fork": "Start an original repository, or add clear commits of your own on top of the fork.",
    "Candidate wrote most of it": "Commit your own part from your own account so the history shows your work.",
    "Built over time": "Commit regularly over several days instead of one upload.",
    "Explained in a README": "Write a README of 300+ characters: what it does, how to run it, what you learned.",
    "Live demo works": "Deploy a live demo and put the link in the repository homepage field.",
    "Matches claimed skills": "Use the project to show a skill you claim, or claim the skills the code really uses.",
    "Not a common tutorial project": "Add your own feature to the tutorial project and rename it to what it now does.",
    "Lines written by the candidate": "Write and commit more of the code yourself.",
    "Not a one-shot upload": "Push with git, commit by commit, not through the browser upload button.",
    "Meaningful commit messages": "Write commit messages that say what changed, like 'add login form check'.",
    "Has tests": "Add a few tests (a tests folder) that check the main function.",
    "Account history": "Keep using one GitHub account; an older active account counts more.",
    "Link opens": "Fix the link so it opens for anyone, with no login.",
    "Secure link": "Use an https link.",
    "Has real content": "Make the page public and describe the work on it.",
    "Shows hands-on work": "Show your own work on the page: code, screenshots, results.",
    "Candidate named on it": "Put your name on the page, or defend the project to prove it is yours.",
    "Shows a skill": "Say on the page which skills and tools you used.",
    "Readable document": "Upload a clearer copy or the original PDF.",
    "Issued to the candidate": "Use the certificate with your name as it is in your profile.",
    "Known issuer": "Add the issuer's name or a link to the issuer.",
    "Confirmed on the issuer's site": "Add the issuer's verify link (Coursera verify, Credly badge, NPTEL) so we can confirm it.",
    "No signs of editing": "Upload the original file from the issuer, not an edited copy.",
    "Not reused by another account": "Upload only your own certificate.",
    "Issuer page opens": "Fix the verify link so it opens for anyone.",
    "It is a certificate page": "Paste the certificate's own verify page, not a course page.",
}
HACK = re.compile(r"hackathon|hack\b|competition|contest|devpost|unstop|devfolio|kaggle\.com/competitions|"
                  r"hackerearth|codechef|codeforces|smart india|\bsih\b|ideathon|datathon", re.I)
FILLERS = re.compile(r"\b(um+|uh+|erm|like|basically|actually|you know|so yeah|matlab|haan)\b", re.I)


# ---------------- helpers ----------------
def _day(iso):
    try:
        return f"{int(iso[8:10])} {MON[int(iso[5:7]) - 1]}"
    except Exception:
        return ""


def _cite(kind, rid, at, label):
    return {"kind": kind, "id": str(rid), "at": (at or "")[:10], "label": label}


def _words(t):
    return len((t or "").split())


def _short(t, n=220):
    t = re.sub(r"\s+", " ", t or "").strip()
    return t if len(t) <= n else t[:n].rsplit(" ", 1)[0] + "..."


def _sk(sid):
    s = data.skills().get(sid)
    return s["name"] if s else sid


# ---------------- facts ----------------
def _interviews(lid):
    with db.conn() as c:
        rows = [dict(r) for r in c.execute("SELECT * FROM interviews WHERE learner_id=? ORDER BY created_at DESC", (lid,))]
    out = []
    for r in rows:
        st = db.loads(r["state_json"]) or {}
        turns = st.get("turns") or []
        if not turns:
            continue
        day = _day(r["created_at"])
        ts = []
        for i, t in enumerate(turns, 1):
            crit = t.get("criteria") or {}
            ts.append({"n": i, "question": _short(t.get("question"), 300), "answer": t.get("answer") or "", "score": t.get("score", 0),
                       "criteria": {k: crit.get(k) for k in CRIT if k in crit}, "attempt": crit.get("attempt", True) is not False,
                       "kind": t.get("kind"), "mode": t.get("mode"), "ms": t.get("ms") or 0, "task_id": t.get("task_id"),
                       "cite": _cite("interview", f"{r['id']}#{i}", r["created_at"], f"interview {day}, answer {i}")})
        sc = [v["score"] for v in (st.get("task_scores") or {}).values()]
        avg = round(sum(sc) / len(sc), 1) if sc else None
        best = max(ts, key=lambda t: (t["score"], _words(t["answer"])))
        weak = min(ts, key=lambda t: (t["score"], -_words(t["answer"])))
        miss = {k: sum(1 for t in ts if t["attempt"] and t["criteria"].get(k) is False) for k in CRIT}
        wk = max(miss, key=lambda k: miss[k]) if any(miss.values()) else None
        risk = (st.get("integrity") or {}).get("risk")
        out.append({"id": r["id"], "at": r["created_at"], "date": day, "status": r["status"], "lang": st.get("lang"),
                    "job": st.get("job"), "score": avg, "score100": round(avg / 4 * 100) if avg is not None else None,
                    "answers": len(ts), "turns": ts, "best": best, "weak": weak, "weakest_criterion": wk,
                    "weakest_count": miss.get(wk, 0) if wk else 0, "integrity": risk,
                    "cite": _cite("interview", r["id"], r["created_at"], f"interview {day}")})
    return out


def _evidence(lid):
    with db.conn() as c:
        evs = [dict(r) for r in c.execute("SELECT * FROM evidence WHERE learner_id=? ORDER BY id DESC", (lid,))]
    for e in evs:
        e["detail"] = db.loads(e["detail_json"]) or {}
        if isinstance(e["detail"].get("text"), str):
            e["detail"]["text"] = re.sub(r",? ?simulated history", "", e["detail"]["text"])
        lbl = SRC.get(e["source"], e["source"])
        e["cite"] = _cite(e["source"], e["id"], e["created_at"], f"{lbl} {_day(e['created_at'])}, {_sk(e['skill_id'])}")
    return evs


def _challenges(evs, prof, need):
    out = []
    by = {}
    for e in evs:
        if e["source"] in ("items", "sandbox", "task", "seed"):
            by.setdefault(e["skill_id"], []).append(e)
    lv = {s["skill_id"]: s for s in prof["skills"]}
    for sid, lst in sorted(by.items()):
        latest = lst[0]
        d = latest["detail"]
        right, wrong = [], []
        for q in (d.get("quotes") or [])[:1]:
            right.append(f"You wrote: \"{_short(q, 160)}\"")
        if latest["source"] in ("items", "seed") and d.get("text"):
            m = re.match(r"(\d+) of (\d+)", d["text"])
            if m:
                ok, n = int(m.group(1)), int(m.group(2))
                (right if ok * 2 >= n else wrong).append(f"{ok} of {n} questions correct.")
        crit = d.get("criteria") or {}
        for k, (miss, has, _) in CRIT.items():
            if crit.get(k) is True:
                right.append(f"You {has}.")
            elif crit.get(k) is False:
                wrong.append(f"You {miss}.")
        if "capped at level 2" in (d.get("text") or ""):
            wrong.append("Only recall questions so far, so the level stops at 2 until a hands-on task shows more.")
        level = lv.get(sid, {}).get("level", latest["level"])
        n = need.get(sid)
        if n is not None and level < n:
            wrong.append(f"Level {level}, the target role needs {n}.")
        elif n is not None:
            right.append(f"Level {level} meets the role's level {n}.")
        tip = next((CRIT[k][2] for k in CRIT if crit.get(k) is False), None) or (
            "Take the hands-on task for this skill." if latest["source"] in ("items", "seed") else "Re-prove it at the next level.")
        out.append({"skill_id": sid, "skill": _sk(sid), "level": level, "need": n, "source": latest["source"],
                    "went_right": right[:3], "went_wrong": wrong[:3], "next": tip,
                    "practice_only": all(e["source"] == "seed" for e in lst),
                    "attempts": len(lst), "cite": [e["cite"] for e in lst[:2]]})
    out.sort(key=lambda x: (x["need"] is None, (x["level"] - (x["need"] or 0)), x["skill"]))
    return out


def _proj_item(p, kind):
    rep = p["report"] or {}
    bad = [ch for ch in rep.get("checks", []) if ch.get("ok") is False
           or (ch.get("ok") is None and ch["name"] == "Confirmed on the issuer's site")]
    fixes = []
    for ch in bad:
        f = FIX.get(ch["name"]) or (f"Fix the red flag: {ch.get('detail', '')}" if ch["name"] == "Red flag" else f"Fix: {ch['name'].lower()}.")
        if f not in fixes:
            fixes.append(f)
    d = p.get("defense") or {}
    if kind != "certificate" and d.get("score") is None and rep.get("band") != "verified":
        fixes.insert(0, "Defend the project: answer 3 short questions about your own work.")
    elif d.get("score") is not None and d["score"] < 2.5:
        fixes.insert(0, f"Retry the defense (last {d['score']}/4): explain your own code with reasons.")
    at = p.get("created_at") or d.get("at") or ""
    return {"id": p["id"], "name": p["name"], "url": p.get("url"), "kind": rep.get("kind") or "GitHub repository", "band": rep.get("band"),
            "score": rep.get("score"), "defense": d.get("score"), "status": p["status"], "issuer": rep.get("issuer"),
            "lowered_by": [{"check": ch["name"], "detail": _short(ch.get("detail", ""), 140)} for ch in bad][:5],
            "passed": [ch["name"] for ch in rep.get("checks", []) if ch.get("ok") is True][:6],
            "how_to_raise": fixes[:4], "skills": rep.get("skills") or [],
            "confirmed_at_issuer": any(ch["name"] in ("Confirmed on the issuer's site", "Issued to the candidate") and ch.get("ok")
                                       and ch.get("by") == "Issuer site" for ch in rep.get("checks", [])),
            "cite": [_cite("project", p["id"], at, f"{kind} check: {_short(p['name'], 40)}")]}


def _projects(lid):
    proj, hack, cert = [], [], []
    with db.conn() as c:
        made = {r["id"]: r["created_at"] for r in c.execute("SELECT id, created_at FROM projects WHERE learner_id=?", (lid,))}
    for p in claims.list_projects(lid):
        p["created_at"] = made.get(p["id"])
        rep = p["report"] or {}
        hay = " ".join(str(x or "") for x in (p.get("url"), p.get("name"), rep.get("kind"), rep.get("title"), rep.get("description")))
        if HACK.search(hay):
            hack.append(_proj_item(p, "hackathon"))
        elif p.get("source") == "proof":
            cert.append(_proj_item(p, "certificate"))
        else:
            proj.append(_proj_item(p, "project"))
    return proj, hack, cert


def _applications(lid):
    with db.conn() as c:
        apps = [dict(r) for r in c.execute("SELECT * FROM applications WHERE learner_id=? ORDER BY created_at DESC", (lid,))]
        recs = [dict(r) for r in c.execute("SELECT * FROM feedback WHERE learner_id=? ORDER BY id DESC", (lid,))]
        jobs = {}
        for a in apps:
            j = c.execute("SELECT id,title,org,role_id FROM jobs WHERE id=?", (a["job_id"],)).fetchone()
            jobs[a["job_id"]] = dict(j) if j else {"id": a["job_id"], "title": "Job", "org": ""}
    out = []
    for a in apps:
        rep = db.loads(a["report_json"]) or {}
        job = jobs[a["job_id"]]
        rec = next((r for r in recs if job.get("org") and r["org"] == job["org"]), None)
        reasons = (db.loads(rec["reasons_json"]) or []) if rec else []
        rows = (rep.get("skills") or {}).get("rows") or []
        gap_row = next((r for r in rows if r.get("status") != "met"), None)
        proof = rep.get("proof_score")
        if a["stage"] in ("shortlisted", "interview", "offer", "hired"):
            one = "Keep going: prepare for the next stage."
        elif gap_row:
            one = gap_row.get("fix") or f"Prove {gap_row.get('name')}."
        else:
            one = (rep.get("next_steps") or ["Defend your best project."])[0]
        out.append({"id": a["id"], "job": {k: job.get(k) for k in ("id", "title", "org")}, "stage": a["stage"],
                    "proof_score": proof, "recommendation": rep.get("recommendation"), "why": (rep.get("why") or [])[:3],
                    "recruiter": {"decision": rec["decision"], "reasons": [x.get("skill") for x in reasons], "note": rec["note"],
                                  "at": rec["created_at"]} if rec else None,
                    "one_thing": one, "gap_skill": gap_row.get("skill_id") if gap_row else None,
                    "cite": [_cite("application", a["id"], a["updated_at"] or a["created_at"], f"application {_day(a['created_at'])}: {job.get('title')}")]
                    + ([_cite("recruiter", rec["id"], rec["created_at"], f"{rec['org']} decision {_day(rec['created_at'])}")] if rec else [])})
    other = [r for r in recs if not any(o["recruiter"] and o["recruiter"]["at"] == r["created_at"] for o in out)]
    decisions = [{"org": r["org"], "decision": r["decision"], "reasons": [x.get("skill") for x in (db.loads(r["reasons_json"]) or [])],
                  "note": r["note"], "cite": [_cite("recruiter", r["id"], r["created_at"], f"{r['org']} decision {_day(r['created_at'])}")]}
                 for r in other]
    return out, decisions


def _patterns(ivs, evs, chal, proj, hack, apps, decisions=()):
    pats = []
    answers = [t for iv in ivs for t in iv["turns"] if t["attempt"]]
    tasks = [e for e in evs if e["source"] == "task" and (e["detail"].get("criteria") or {})]
    for k, (miss, has, tip) in CRIT.items():
        a_miss = [t for t in answers if t["criteria"].get(k) is False]
        a_has = [t for t in answers if t["criteria"].get(k) is True]
        t_miss = [e for e in tasks if e["detail"]["criteria"].get(k) is False]
        n = len([t for t in answers if k in t["criteria"]]) + len([e for e in tasks if k in e["detail"]["criteria"]])
        m = len(a_miss) + len(t_miss)
        if n >= 2 and m >= 2 and m * 2 >= n:
            where = "interview answers" if not t_miss else "challenge tasks" if not a_miss else "answers and tasks"
            pats.append({"id": f"miss_{k}", "tone": "fix", "weight": m / n + .2,
                         "text": f"In {m} of {n} {where} you {miss}.", "tip": tip,
                         "cite": [t["cite"] for t in a_miss[:4]] + [e["cite"] for e in t_miss[:2]]})
        elif n >= 2 and len(a_has) * 3 >= 2 * n:
            pats.append({"id": f"has_{k}", "tone": "good", "weight": len(a_has) / n,
                         "text": f"In {len(a_has)} of {n} answers you {has}. Keep doing it.", "tip": "",
                         "cite": [t["cite"] for t in a_has[:4]]})
    typed = [t for t in answers if t["mode"] != "voice"]
    if len(typed) >= 3:
        avg = sum(_words(t["answer"]) for t in typed) / len(typed)
        if avg < 20:
            pats.append({"id": "short", "tone": "fix", "weight": .7, "text": f"Your typed answers are short: about {round(avg)} words each.",
                         "tip": "Aim for 3 to 5 sentences: what, why, an example, how you checked.", "cite": [t["cite"] for t in typed[:4]]})
    voice = [t for t in answers if t["mode"] == "voice" and t["ms"] > 3000 and _words(t["answer"]) >= 8]
    if voice:
        wpm = sum(_words(t["answer"]) for t in voice) / (sum(t["ms"] for t in voice) / 60000)
        fill = sum(len(FILLERS.findall(t["answer"])) for t in voice)
        per100 = fill * 100 / max(1, sum(_words(t["answer"]) for t in voice))
        if wpm > 165:
            pats.append({"id": "fast", "tone": "fix", "weight": .6, "text": f"You speak fast: about {round(wpm)} words a minute in spoken answers.",
                         "tip": "Slow down and pause between steps; 120 to 150 words a minute is easy to follow.", "cite": [t["cite"] for t in voice[:3]]})
        if per100 >= 4:
            pats.append({"id": "fillers", "tone": "fix", "weight": .55, "text": f"Many filler words: {fill} in your spoken answers ({round(per100)} per 100 words).",
                         "tip": "Pause silently instead of saying um or basically.", "cite": [t["cite"] for t in voice[:3]]})
    harder = [(iv, t) for iv in ivs for t in iv["turns"] if t["kind"] == "harder"]
    drops = [(iv, t) for iv, t in harder if t["score"] < 3]
    if len(harder) >= 2 and len(drops) * 2 >= len(harder):
        pats.append({"id": "harder", "tone": "fix", "weight": .65, "text": f"Harder follow-up questions lowered your score in {len(drops)} of {len(harder)} cases.",
                     "tip": "For 'what if it fails' questions: say the first thing you would check, and why.", "cite": [t["cite"] for _, t in drops[:3]]})
    capped = [c for c in chal if any("recall questions" in w for w in c["went_wrong"])]
    if capped:
        pats.append({"id": "recall_only", "tone": "fix", "weight": .6,
                     "text": f"{', '.join(c['skill'] for c in capped[:3])}: you know the facts, but no hands-on task yet, so the level stops at 2.",
                     "tip": "Do the task part of the challenge for these skills.", "cite": [x for c in capped[:3] for x in c["cite"][:1]]})
    allp = proj + hack
    rushed = [p for p in allp if any(x["check"] in ("Built over time", "Not a one-shot upload") for x in p["lowered_by"])]
    if rushed:
        pats.append({"id": "one_upload", "tone": "fix", "weight": .55,
                     "text": f"{len(rushed)} of {len(allp)} projects look like one upload, not work built over time.",
                     "tip": FIX["Built over time"], "cite": [p["cite"][0] for p in rushed[:3]]})
    undefended = [p for p in allp if p["defense"] is None and p["band"] != "verified"]
    if len(undefended) >= 2:
        pats.append({"id": "undefended", "tone": "fix", "weight": .5, "text": f"{len(undefended)} projects are not defended yet, so they stay below verified.",
                     "tip": "Defending takes 3 short answers about your own work.", "cite": [p["cite"][0] for p in undefended[:3]]})
    flagged = [iv for iv in ivs if iv["integrity"] in ("review", "high")]
    if flagged:
        pats.append({"id": "integrity", "tone": "fix", "weight": .4,
                     "text": f"{len(flagged)} interview(s) had focus or tab switch signals marked for review. They never fail you, but a clean session reads better.",
                     "tip": "Keep the interview tab in front and the camera on.", "cite": [iv["cite"] for iv in flagged[:3]]})
    nn = [{**a["recruiter"], "cite": a["cite"]} for a in apps if a["recruiter"] and a["recruiter"]["decision"] == "not_now"]
    nn += [d for d in decisions if d["decision"] == "not_now"]
    if nn:
        sk = sorted({s for a in nn for s in a["reasons"] if s})
        pats.append({"id": "not_now", "tone": "fix", "weight": .75,
                     "text": f"{len(nn)} recruiter(s) said not now" + (f", naming {', '.join(sk[:3])}." if sk else "."),
                     "tip": "Prove those skills first, then re-apply.", "cite": [x for a in nn for x in a["cite"]][:4]})
    pats.sort(key=lambda p: (p["tone"] != "fix", -p["weight"]))
    return pats[:6]


def _strengths(ivs, evs, prof, need, proj, hack, cert):
    cands = []
    w = {"interview": 3, "technical": 3, "task": 3, "project": 3, "sandbox": 3, "items": 2, "seed": 1}
    latest = {}
    for e in evs:
        latest.setdefault((e["skill_id"], e["source"]), e)
    for s in prof["skills"]:
        best = max((e for (sid, _), e in latest.items() if sid == s["skill_id"]), key=lambda e: (e["level"], w.get(e["source"], 1), e["id"]), default=None)
        if not best or s["level"] < 2:
            continue
        q = (best["detail"].get("quotes") or [None])[0]
        n = need.get(s["skill_id"])
        cands.append({"score": s["level"] * 10 + w.get(best["source"], 1) * 2 + (5 if n and s["level"] >= n else 0),
                      "title": f"{s['skill']} at level {s['level']}" + (f" (role needs {n})" if n else ""),
                      "detail": _short(best["detail"].get("text", ""), 180), "quote": _short(q, 200) if q else None,
                      "cite": [best["cite"]]})
    for iv in ivs:
        b = iv["best"]
        if b["score"] >= 3:
            cands.append({"score": 30 + b["score"] * 3, "title": f"Strong interview answer ({b['score']}/4)",
                          "detail": _short(b["question"], 140), "quote": _short(b["answer"], 220), "cite": [b["cite"]]})
    for p in proj + hack + cert:
        if p["band"] == "verified" or (p["defense"] or 0) >= 2.5:
            cands.append({"score": 32 + (p["score"] or 0) / 20, "title": f"{p['kind']} verified: {_short(p['name'], 50)} ({p['score']}/100)",
                          "detail": "Passed: " + ", ".join(p["passed"][:3]).lower(), "quote": None, "cite": p["cite"]})
    cands.sort(key=lambda c: -c["score"])
    seen, out = set(), []
    for c in cands:
        if c["title"] in seen:
            continue
        seen.add(c["title"])
        out.append({k: v for k, v in c.items() if k != "score"})
        if len(out) == 3:
            break
    return out


def _sample(iv, lang="en"):
    """Rule outline for the weakest answer of an interview: keeps the learner's own words, adds the missing parts."""
    t = iv["weak"]
    missing = [k for k in CRIT if t["criteria"].get(k) is False] or ([iv["weakest_criterion"]] if iv["weakest_criterion"] else [])
    own = _short(t["answer"], 140)
    steps = [f"Start with a one line answer" + (f", keep your own words: \"{own}\"" if own and t["attempt"] else ".")]
    if "example" in missing or not t["attempt"]:
        steps.append("Give one real example: \"In my project, I ...\" or \"When I saw ...\".")
    if "reasoning" in missing or not t["attempt"]:
        steps.append("Say why: \"I did it this way because ...\".")
    if "specific" in missing:
        steps.append("Add one specific detail: a number, a tool or the exact step.")
    if "tradeoff_or_check" in missing or not t["attempt"]:
        steps.append("Close with the check: \"Then I tested it by ...\" or \"The risk is ..., so I would ...\".")
    if len(steps) == 1:
        steps.append("Go one level deeper: what could fail and what you would check first.")
    return {"question": t["question"], "your_answer": _short(t["answer"], 300), "score": t["score"],
            "missing": [CRIT[k][0] for k in missing if k in CRIT], "outline": steps, "cite": [t["cite"]]}


def _actions(lid, L, g, ivs, chal, proj, hack, cert, apps, pats):
    acts = []
    req = [r for r in g["rows"] if not r["prereq_of"]]
    step = round(100 / max(1, len(req)))
    for r in g["rows"]:
        if r["status"] == "met":
            continue
        sid, have, need_ = r["skill_id"], r["have"], r["need"]
        c = next((x for x in chal if x["skill_id"] == sid), None)
        if r["prereq_of"]:
            imp, eff = 44, f"unlocks {', '.join(r['prereq_of'])}: {sid} level {have} -> {need_}"
        elif r["status"] == "unassessed":
            imp, eff = 50 + need_, f"first proof of {r['skill']}: closes the {sid} gap (level 0 -> {need_}), readiness {g['ready_pct']}% -> {min(100, g['ready_pct'] + step)}%"
        else:
            imp, eff = 52 + need_ - have, f"closes the {sid} gap: level {have} -> {need_}, readiness {g['ready_pct']}% -> {min(100, g['ready_pct'] + step)}%"
        acts.append({"id": f"skill_{sid}", "kind": "challenge", "impact": imp,
                     "title": f"{'Take' if r['status'] == 'unassessed' else 'Prove' if have == 0 else 'Re-prove'} {r['skill']}",
                     "why": f"Your target role needs {r['skill']} at level {need_}; you have {have}." + (f" {c['next']}" if c else ""),
                     "link": f"/l/challenge?skill={sid}", "external": False, "effect": eff,
                     "cite": (c["cite"][:1] if c else [_cite("gap", sid, "", f"role gap: {r['skill']}")])})
        res = sorted((x for x in data.resources() if x["skill_id"] == sid and x.get("url")),
                     key=lambda x: (x["teaches_up_to_level"] < need_, x["language"] != {"hi": "Hindi", "kn": "Kannada"}.get(L["lang"], "English"), x["minutes"]))
        if res and not any(a["kind"] == "learn" for a in acts):
            x = res[0]
            acts.append({"id": f"learn_{sid}", "kind": "learn", "impact": imp - 8, "title": f"Learn: {x['title']}",
                         "why": f"{x.get('provider') or 'Free'} resource, {x['minutes']} min, {x['language']}, teaches {r['skill']} up to level {x['teaches_up_to_level']}.",
                         "link": x["url"], "external": True, "effect": f"prepares {sid} level {have} -> {min(need_, x['teaches_up_to_level'])}",
                         "cite": [_cite("gap", sid, "", f"role gap: {r['skill']}")]})
    if not any(iv["status"] == "done" for iv in ivs):
        acts.append({"id": "interview", "kind": "interview", "impact": 47, "title": "Take the AI interview",
                     "why": (f"You started an interview on {ivs[0]['date']} but did not finish it. " if ivs else "No interview yet. ")
                            + "Recruiters weigh it in every application.",
                     "link": "/l/interview", "external": False, "effect": "adds interview evidence (15% of each application's proof score)",
                     "cite": [iv["cite"] for iv in ivs[:1]] or [_cite("gap", "interview", "", "no interview on record")]})
    else:
        fix = next((p for p in pats if p["id"].startswith("miss_") or p["id"] in ("short", "harder", "fast", "fillers")), None)
        if fix:
            acts.append({"id": "interview_again", "kind": "interview", "impact": 36, "title": "Practice interview: " + fix["tip"].rstrip("."),
                         "why": fix["text"], "link": "/l/interview", "external": False,
                         "effect": "can lift your interview rubric by 1 point per answer", "cite": fix["cite"][:3]})
    for p in sorted(proj + hack, key=lambda p: -(p["score"] or 0)):
        if p["defense"] is None and p["band"] == "needs_defense":
            acts.append({"id": f"defend_{p['id']}", "kind": "defend", "impact": 42, "title": f"Defend {_short(p['name'], 40)}",
                         "why": f"Verification {p['score']}/100 needs a defense to count fully.", "link": "/l/resume", "external": False,
                         "effect": "needs defense -> defended, adds project evidence" + (f" for {', '.join(p['skills'][:3])}" if p["skills"] else ""),
                         "cite": p["cite"]})
            break
    for p in proj + hack:
        if p["band"] == "unverified" and p["how_to_raise"]:
            acts.append({"id": f"raise_{p['id']}", "kind": "project", "impact": 30, "title": f"Raise {_short(p['name'], 40)}",
                         "why": p["how_to_raise"][0], "link": "/l/resume", "external": False,
                         "effect": f"unverified ({p['score']}/100) -> needs defense at 40+", "cite": p["cite"]})
            break
    for c in cert:
        if not c["confirmed_at_issuer"]:
            acts.append({"id": f"cert_{c['id']}", "kind": "certificate", "impact": 22, "title": f"Confirm {_short(c['name'], 40)} at the issuer",
                         "why": next((f for f in c["how_to_raise"] if "verify" in f), "Add the issuer's verify link."), "link": "/l/resume",
                         "external": False, "effect": f"{c['band'].replace('_', ' ')} -> verified when the issuer confirms it", "cite": c["cite"]})
            break
    for a in apps:
        if a["stage"] == "applied" and a["recommendation"] != "shortlist":
            link = f"/l/challenge?skill={a['gap_skill']}" if a["gap_skill"] else "/l/jobs"
            acts.append({"id": f"app_{a['id']}", "kind": "application", "impact": 46 if a["gap_skill"] else 34,
                         "title": f"Move {a['job']['title']} to shortlist", "why": a["one_thing"], "link": link, "external": False,
                         "effect": f"proof score {a['proof_score']} -> shortlist needs 65 and the job's skills", "cite": a["cite"]})
    acts.sort(key=lambda a: -a["impact"])
    out, kinds = [], {}
    for a in acts:   # top 3, at most 2 of one kind, no repeat of the same skill
        if kinds.get(a["kind"], 0) >= 2 or any(a["link"] == o["link"] and not a["external"] for o in out):
            continue
        kinds[a["kind"]] = kinds.get(a["kind"], 0) + 1
        out.append(a)
    for i, a in enumerate(out, 1):
        a["rank"] = i
    return out[:3], out[3:6]


def facts(lid):
    with db.conn() as c:
        r = c.execute("SELECT * FROM learners WHERE id=?", (lid,)).fetchone()
    if not r:
        raise KeyError("learner not found")
    L = dict(r)
    prof = profile.build(lid)
    g = gap.compute({s["skill_id"]: s["level"] for s in prof["skills"]}, L["target_role"])
    need = {x["skill_id"]: x["need"] for x in g["rows"]}
    evs = _evidence(lid)
    ivs = _interviews(lid)
    chal = _challenges(evs, prof, need)
    proj, hack, cert = _projects(lid)
    apps, decisions = _applications(lid)
    pats = _patterns(ivs, evs, chal, proj, hack, apps, decisions)
    strengths = _strengths(ivs, evs, prof, need, proj, hack, cert)
    acts, more = _actions(lid, L, g, ivs, chal, proj, hack, cert, apps, pats)
    for iv in ivs:
        iv["next_time"] = _sample(iv)
        iv["best_answer"] = {"n": iv["best"]["n"], "score": iv["best"]["score"], "quote": _short(iv["best"]["answer"], 260),
                             "question": iv["best"]["question"], "cite": [iv["best"]["cite"]]}
        iv["weakest"] = {"criterion": iv["weakest_criterion"], "text": CRIT[iv["weakest_criterion"]][0] if iv["weakest_criterion"] else None,
                         "count": iv["weakest_count"], "of": iv["answers"]}
        iv["answers_list"] = [{"n": t["n"], "question": t["question"], "answer": _short(t["answer"], 400), "score": t["score"],
                               "missing": [CRIT[k][0] for k in CRIT if t["criteria"].get(k) is False], "cite": [t["cite"]]} for t in iv["turns"]]
        for k in ("turns", "best", "weak", "weakest_criterion", "weakest_count"):
            iv.pop(k, None)
    role = data.roles().get(L["target_role"], {})
    return {"learner_id": lid, "lang": L.get("lang") or "en", "role": {"id": L["target_role"], "title": role.get("title", L["target_role"])},
            "ready_pct": g["ready_pct"], "met": sum(x["status"] == "met" for x in g["rows"] if not x["prereq_of"]),
            "required": sum(1 for x in g["rows"] if not x["prereq_of"]),
            "strengths": strengths, "patterns": pats, "actions": acts, "more_actions": more,
            "interviews": ivs, "challenges": chal, "projects": proj, "hackathons": hack, "certificates": cert,
            "applications": apps, "decisions": decisions}


# ---------------- words: rule text + optional AI rewrite ----------------
def _rule_headline(f):
    gaps = [a for a in f["actions"] if a["kind"] == "challenge"]
    s = f"You meet {f['met']} of {f['required']} skills for {f['role']['title']} ({f['ready_pct']}% ready)."
    if f["strengths"]:
        s += f" Your strongest proof: {f['strengths'][0]['title']}."
    if f["actions"]:
        s += f" Next: {f['actions'][0]['title'].lower()}."
    elif not gaps:
        s += " You are ready to apply."
    return s


LANGS = {"en": "English", "hi": "Hindi (Devanagari script, simple everyday words)", "kn": "Kannada (Kannada script, simple everyday words)"}
SYSTEM = ("You are a kind, direct career coach for entry level job seekers in India. You get FACTS as JSON, built from the "
          "learner's real evidence. Write ONLY what the facts support: never invent a number, skill, project, employer, date or "
          "quote, and do not change any number. Short plain sentences, no em dashes, no emoji, no jargon, sentence case. "
          "Speak to the learner as 'you'. EVERY text field must be written in {lang}; keep skill ids like S05 and quoted learner "
          "words exactly as given. "
          "headline: one or two sentences: where they stand for the role (use ready_pct, met and required) and the single most "
          "important next step (the first of next_actions). "
          "patterns: rewrite each given pattern (same id, same numbers) as one warm sentence plus one concrete tip. "
          "samples: for each interview, a better answer outline for weak_question in 3 to 5 steps. Each step is a sentence the "
          "learner could actually say about THAT question (its topic, not generic advice), reuse words from weak_answer only "
          "if they really answer weak_question (if the answer was off topic, do not reuse it), and add what is missing. "
          'Return JSON {{"headline": str, "patterns": [{{"id": str, "text": str, "tip": str}}], '
          '"samples": [{{"interview_id": str, "outline": [str]}}]}}')


def _ai_input(f):
    return {"role": f["role"]["title"], "ready_pct": f["ready_pct"], "met": f["met"], "required": f["required"],
            "strengths": [{"title": s["title"], "quote": s["quote"]} for s in f["strengths"]],
            "patterns": [{"id": p["id"], "text": p["text"], "tip": p["tip"]} for p in f["patterns"]],
            "next_actions": [{"title": a["title"], "effect": a["effect"]} for a in f["actions"]],
            "interviews": [{"interview_id": iv["id"], "weak_question": iv["next_time"]["question"], "weak_answer": iv["next_time"]["your_answer"],
                            "missing": iv["next_time"]["missing"]} for iv in f["interviews"][:3]]}


def _hash(obj):
    return hashlib.sha256(json.dumps(obj, sort_keys=True, ensure_ascii=False, default=str).encode()).hexdigest()[:24]


def _cache_table():
    with db.conn() as c:
        c.execute("CREATE TABLE IF NOT EXISTS coach_cache(key TEXT PRIMARY KEY, hash TEXT, body TEXT, created_at TEXT)")


def _cache_get(key, h):
    _cache_table()
    with db.conn() as c:
        r = c.execute("SELECT hash, body, created_at FROM coach_cache WHERE key=?", (key,)).fetchone()
    return (db.loads(r["body"]), r["created_at"]) if r and r["hash"] == h else (None, None)


def _cache_put(key, h, body):
    _cache_table()
    with db.conn() as c:
        c.execute("DELETE FROM coach_cache WHERE key=?", (key,))
        c.execute("INSERT INTO coach_cache(key,hash,body,created_at) VALUES(?,?,?,?)", (key, h, db.dumps(body), db.now()))


def _clean(s, n=400):
    if not isinstance(s, str):
        return None
    s = s.replace("\u2014", ", ").replace("\u2013", "-").strip()
    return s[:n] if 3 < len(s) else None


def _ai_words(f, lang):
    inp = _ai_input(f)
    out = llm.complete_json(SYSTEM.format(lang=LANGS.get(lang, "English")), "FACTS:\n" + json.dumps(inp, ensure_ascii=False)[:14000])
    if not isinstance(out, dict):
        return None
    pids = {p["id"] for p in f["patterns"]}
    ivids = {iv["id"] for iv in f["interviews"]}
    words = {"headline": _clean(out.get("headline"), 360), "patterns": {}, "samples": {}}
    for p in out.get("patterns") or []:
        if isinstance(p, dict) and p.get("id") in pids and _clean(p.get("text")):
            words["patterns"][p["id"]] = {"text": _clean(p.get("text"), 300), "tip": _clean(p.get("tip"), 300)}
    for s in out.get("samples") or []:
        if isinstance(s, dict) and s.get("interview_id") in ivids and isinstance(s.get("outline"), list):
            steps = [x for x in (_clean(y, 240) for y in s["outline"][:5]) if x]
            if len(steps) >= 2:
                words["samples"][s["interview_id"]] = steps
    # numbers the model wrote must exist in the facts (guards against invented figures)
    known = set(re.findall(r"\d+", json.dumps(inp, ensure_ascii=False)))
    if words["headline"] and not set(re.findall(r"\d+", words["headline"])) <= known:
        words["headline"] = None
    return words if (words["headline"] or words["patterns"] or words["samples"]) else None


def feedback(lid, refresh=False, lang=None):
    f = facts(lid)
    lang = lang if lang in LANGS else f["lang"]
    f["headline"] = _rule_headline(f)
    words, cached_at, used = None, None, False
    if config.llm_ready():
        h = _hash({"facts": _ai_input(f), "lang": lang})
        key = f"{lid}:{lang}"
        if not refresh:
            words, cached_at = _cache_get(key, h)
        if words is None:
            words = _ai_words(f, lang)
            if words:
                _cache_put(key, h, words)
                cached_at = None
        used = bool(words)
    if words:
        f["headline"] = words.get("headline") or f["headline"]
        for p in f["patterns"]:
            w = (words.get("patterns") or {}).get(p["id"])
            if w:
                p["rule_text"] = p["text"]
                p["text"], p["tip"] = w["text"], w.get("tip") or p["tip"]
        for iv in f["interviews"]:
            s = (words.get("samples") or {}).get(iv["id"])
            if s:
                iv["next_time"]["rule_outline"] = iv["next_time"]["outline"]
                iv["next_time"]["outline"] = s
    f["lang"] = lang
    f["ai"] = {"used": used, "cached": bool(cached_at), "provider": config.LLM_PROVIDER if used else "rules",
               "note": "Written from your evidence only. Every point links to the record it comes from."}
    f["summary"] = {"headline": f["headline"], "ready_pct": f["ready_pct"], "top_action": f["actions"][0] if f["actions"] else None}
    f["at"] = db.now()
    return f
