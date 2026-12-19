"""Resume claims and project verification.

Resume: text from PDF (pypdf) or paste -> claimed skills (taxonomy aliases, plus Gemini when available) and links.
Claims are never trusted: each becomes a "claimed, not proven" item with a 3 minute check.

Projects: GitHub public API signals scored 0-100 (owner match, fork, own commit share, timeline spread,
README, live demo, language fit, template clone penalty). Then "project defense": questions generated from
the repo's own files; answers graded and recorded as low-confidence 'project' evidence (capped at level 3).
Nothing auto-rejects: the score bands are verified / needs defense / unverified.
"""
import base64
import io
import json
import os
import re
import time

import httpx

from . import config, data, db, llm

GH = "https://api.github.com"
TTL = 24 * 3600
TEMPLATE = re.compile(r"(todo|to-do|netflix|amazon|spotify|youtube|instagram|twitter|whatsapp)[-_ ]?clone|^(todo[-_ ]?app|weather[-_ ]?app|calculator|"
                      r"tic[-_ ]?tac[-_ ]?toe|portfolio|my[-_ ]?portfolio|hello[-_ ]?world|first[-_ ]?project|test|demo)$", re.I)
# languages and the taxonomy skills they are evidence for
LANG_SKILL = {"Python": "S01", "JavaScript": "S02", "TypeScript": "S02", "HTML": "S03", "CSS": "S03", "SCSS": "S03", "Vue": "S29", "Svelte": "S29",
              "Jupyter Notebook": "S14", "Shell": "S21", "Dockerfile": "S22", "HCL": "S22", "PLpgSQL": "S05", "TSQL": "S05",
              "Java": "S28", "Go": "S28", "PHP": "S28", "Ruby": "S28", "Kotlin": "S28", "C#": "S28", "C": "S06", "C++": "S06", "Dart": "S29"}


# ---------- resume ----------
def pdf_text(raw: bytes) -> str:
    from pypdf import PdfReader
    r = PdfReader(io.BytesIO(raw))
    return "\n".join((p.extract_text() or "") for p in r.pages[:6])


def _alias_index():
    idx = []
    for sid, s in data.skills().items():
        for name in [s["name"], *s["aliases"]]:
            n = name.strip().lower()
            if len(n) >= 2:
                idx.append((re.compile(r"(?<![a-z0-9])" + re.escape(n) + r"(?![a-z0-9])", re.I), sid))
    return idx


def extract_claims(text: str, use_ai: bool = True) -> dict:
    text = text[:20000]
    lines = [l.strip() for l in text.splitlines() if l.strip()]
    found = {}
    for rx, sid in _alias_index():
        for l in lines:
            if rx.search(l):
                found.setdefault(sid, l[:160])
                break
    via = "dictionary"
    if use_ai and config.llm_ready():
        names = {sid: s["name"] for sid, s in data.skills().items()}
        out = llm.complete_json(
            "You read resumes. Return JSON {\"claims\":[{\"skill_id\":..., \"evidence_line\":..., \"claimed_level\":1-4}]}. "
            "Use ONLY these skill ids: " + json.dumps(names) + ". claimed_level: 1 mentioned, 2 used in coursework, "
            "3 used in a real project or job, 4 expert or taught it. Quote the resume line as evidence_line.",
            text[:8000])
        if out and isinstance(out.get("claims"), list):
            via = "dictionary+ai"
            for c in out["claims"]:
                sid = c.get("skill_id")
                if sid in names:
                    found.setdefault(sid, str(c.get("evidence_line", ""))[:160])
    levels = {}
    for sid, line in found.items():   # what a resume line implies, conservatively
        levels[sid] = 3 if re.search(r"intern|built|developed|deployed|led|project|implemented|worked", line, re.I) else 2
    gh = sorted(set(re.findall(r"github\.com/([A-Za-z0-9-]+/[A-Za-z0-9_.-]+)", text)))
    users = sorted(set(re.findall(r"github\.com/([A-Za-z0-9-]+)(?![/A-Za-z0-9-])", text)))
    links = sorted(set(u.rstrip(".,)") for u in re.findall(r"https?://[^\s)>\]]+", text)) - {f"https://github.com/{x}" for x in gh})
    return {"claims": [{"skill_id": s, "skill": data.skills()[s]["name"], "line": l, "claimed_level": levels[s]} for s, l in found.items()],
            "repos": [r.removesuffix(".git") for r in gh], "github_user": users[0] if users else (gh[0].split("/")[0] if gh else None),
            "links": links[:10], "via": via}


def save_resume(lid: str, text: str, use_ai: bool = True) -> dict:
    cl = extract_claims(text, use_ai)
    with db.conn() as c:
        c.execute("INSERT INTO resumes(learner_id,text,claims_json,created_at) VALUES(?,?,?,?)", (lid, text[:20000], db.dumps(cl), db.now()))
    return cl


def latest_resume(lid: str) -> dict | None:
    with db.conn() as c:
        r = c.execute("SELECT claims_json, text, created_at FROM resumes WHERE learner_id=? ORDER BY id DESC LIMIT 1", (lid,)).fetchone()
    return {**db.loads(r["claims_json"]), "text": r["text"], "at": r["created_at"]} if r else None


def claims_status(lid: str) -> list:
    """Claimed vs proven, for the learner and (blind) for recruiters."""
    from . import profile
    res = latest_resume(lid)
    if not res:
        return []
    lv = profile.levels(lid)
    out = []
    for c in res["claims"]:
        have = lv.get(c["skill_id"])
        st = "unproven" if have is None else "proven" if have >= c["claimed_level"] else "below_claim"
        out.append({**c, "proven_level": have, "status": st})
    return sorted(out, key=lambda x: ["below_claim", "unproven", "proven"].index(x["status"]))


# ---------- GitHub ----------
def _gh(path: str, raw=False):
    key = path
    with db.conn() as c:
        hit = c.execute("SELECT body, fetched_at FROM gh_cache WHERE key=?", (key,)).fetchone()
    if hit and time.time() - float(hit["fetched_at"]) < TTL:
        return db.loads(hit["body"])
    h = {"Accept": "application/vnd.github+json", "User-Agent": "proofpath-verifier"}
    tok = os.getenv("GITHUB_TOKEN")
    if tok:
        h["Authorization"] = "Bearer " + tok
    r = httpx.get(GH + path, headers=h, timeout=10, follow_redirects=True)
    if r.status_code == 404:
        body = None
    elif r.status_code in (403, 429):
        raise RuntimeError("GitHub rate limit reached. Try again in a few minutes.")
    else:
        r.raise_for_status()
        body = r.json()
    with db.conn() as c:
        c.execute("INSERT INTO gh_cache(key,body,fetched_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET body=excluded.body, fetched_at=excluded.fetched_at",
                  (key, db.dumps(body), time.time()))
    return body


def parse_repo(url: str):
    m = re.search(r"github\.com/([A-Za-z0-9-]+)/([A-Za-z0-9_.-]+)", url or "")
    if not m:
        m = re.fullmatch(r"\s*([A-Za-z0-9-]+)/([A-Za-z0-9_.-]+)\s*", url or "")
    return (m.group(1), m.group(2).removesuffix(".git")) if m else None


def _live(url: str) -> bool:
    try:
        r = httpx.get(url, timeout=5, follow_redirects=True)
        return r.status_code < 400
    except Exception:
        return False


def check_repo(owner: str, repo: str, claimed_user: str | None, claimed_skills=()) -> dict:
    meta = _gh(f"/repos/{owner}/{repo}")
    if not meta:
        return {"exists": False, "score": 0, "band": "unverified", "checks": [{"name": "Repository exists", "ok": False, "detail": "Not found or private."}]}
    user = (claimed_user or owner).lower()
    contrib = _gh(f"/repos/{owner}/{repo}/contributors?per_page=100") or []
    total = sum(c.get("contributions", 0) for c in contrib) or 1
    mine = sum(c.get("contributions", 0) for c in contrib if (c.get("login") or "").lower() == user)
    share = mine / total
    commits = _gh(f"/repos/{owner}/{repo}/commits?author={user}&per_page=100") or []
    days = sorted({(c.get("commit", {}).get("author", {}) or {}).get("date", "")[:10] for c in commits} - {""})
    langs = _gh(f"/repos/{owner}/{repo}/languages") or {}
    readme = _gh(f"/repos/{owner}/{repo}/readme")
    rtext = ""
    if readme and readme.get("content"):
        try:
            rtext = base64.b64decode(readme["content"]).decode("utf-8", "ignore")
        except Exception:
            rtext = ""
    default_readme = "create-react-app" in rtext.lower() or "getting started with create react app" in rtext.lower()
    live = _live(meta["homepage"]) if meta.get("homepage") else None
    lang_skills = sorted({LANG_SKILL[l] for l in langs if l in LANG_SKILL})
    fit = bool(set(lang_skills) & set(claimed_skills)) if claimed_skills else bool(lang_skills)
    template = bool(TEMPLATE.search(repo))

    # deeper contribution signals
    msgs = [(c.get("commit", {}) or {}).get("message", "").split("\n")[0] for c in commits]
    uploads = sum(1 for m in msgs if re.match(r"(add|upload) files via upload|create .* via upload", m, re.I))
    lazy = sum(1 for m in msgs if re.fullmatch(r"\s*(update|updated|fix|changes|commit|wip|first commit|initial commit|add files|\.|final|done)?\s*([a-z0-9_.-]*\.[a-z]+)?\s*", m, re.I))
    msg_ok = len(msgs) >= 3 and lazy / len(msgs) <= .5
    stats = _gh(f"/repos/{owner}/{repo}/stats/contributors")
    lines_mine = lines_all = 0
    top_week = 0
    if isinstance(stats, list):
        for st in stats:
            add = sum(w.get("a", 0) for w in st.get("weeks", []))
            lines_all += add
            if ((st.get("author") or {}).get("login") or "").lower() == user:
                lines_mine = add
                top_week = max((w.get("a", 0) for w in st.get("weeks", [])), default=0)
    line_share = lines_mine / lines_all if lines_all else None
    bulk = bool(lines_mine and top_week / lines_mine > .9 and len(days) <= 2)
    tree = _gh(f"/repos/{owner}/{repo}/git/trees/{meta.get('default_branch', 'main')}?recursive=1") or {}
    paths = [t.get("path", "") for t in tree.get("tree", [])] if isinstance(tree, dict) else []
    has_tests = any(re.search(r"(^|/)(tests?|__tests__|spec)(/|$)|test_.*\.py$|\.(test|spec)\.[jt]sx?$", p_) for p_ in paths)
    acct = _gh(f"/users/{user}") or {}
    acct_days = None
    if acct.get("created_at"):
        import datetime as _dt
        acct_days = (_dt.datetime.now(_dt.timezone.utc) - _dt.datetime.fromisoformat(acct["created_at"].replace("Z", "+00:00"))).days

    owner_ok = owner.lower() == user
    s = 25 * owner_ok
    s += 15 if not meta.get("fork") else round(15 * share)
    s += round(20 * min(1, share / .6))
    s += round(15 * min(len(days), 10) / 10)
    s += 10 if len(rtext) > 300 and not default_readme else 0
    s += 10 if live else 0
    s += 5 if fit else 0
    s -= 15 if template else 0
    s -= 15 if uploads and uploads >= len(msgs) / 2 else 0     # code dropped in through the browser, no history
    s -= 10 if bulk else 0
    s += 5 if msg_ok else 0
    s += 5 if has_tests else 0
    if line_share is not None and line_share < .2 and not owner_ok:
        s = min(s, 25)
    if mine == 0 and not owner_ok:
        s = min(s, 15)   # not their account and not one commit by them: not their work
    s = max(0, min(100, s))
    band = "verified" if s >= 70 else "needs_defense" if s >= 40 else "unverified"
    span = f"{days[0]} to {days[-1]}" if days else "no dated commits"
    checks = [
        {"name": "Owned by the candidate", "ok": owner_ok, "detail": f"Repository owner is {owner}" + ("" if owner_ok else f", resume says {claimed_user}")},
        {"name": "Original, not a fork", "ok": not meta.get("fork"), "detail": "Forked from " + (meta.get("parent", {}) or {}).get("full_name", "another repo") if meta.get("fork") else "Created in this account"},
        {"name": "Candidate wrote most of it", "ok": share >= .6, "detail": f"{mine} of {total} commits ({round(share * 100)}%) by {user}"},
        {"name": "Built over time", "ok": len(days) >= 3, "detail": f"Commits on {len(days)} different day(s), {span}" + (". One-day uploads can mean copied code." if len(days) < 2 else "")},
        {"name": "Explained in a README", "ok": len(rtext) > 300 and not default_readme, "detail": "Default template README" if default_readme else f"{len(rtext)} characters"},
        {"name": "Live demo works", "ok": live, "detail": meta.get("homepage") or "No demo link"},
        {"name": "Matches claimed skills", "ok": fit, "detail": ", ".join(f"{k} {round(v * 100 / max(1, sum(langs.values())))}%" for k, v in list(langs.items())[:4]) or "No code detected"},
        {"name": "Not a common tutorial project", "ok": not template, "detail": "Name matches a common tutorial or clone project" if template else "Unique project name"},
        {"name": "Lines written by the candidate", "ok": None if line_share is None else line_share >= .5,
         "detail": f"{lines_mine} of {lines_all} added lines ({round(line_share * 100)}%)" if line_share is not None else "GitHub is still computing line stats; check again later"},
        {"name": "Not a one-shot upload", "ok": None if not msgs else not (bulk or uploads >= max(1, len(msgs) / 2)),
         "detail": f"{uploads} commit(s) uploaded through the browser" if uploads else "Over 90% of the code landed in one week" if bulk else "Code grew commit by commit"},
        {"name": "Meaningful commit messages", "ok": msg_ok, "detail": f"{len(msgs) - lazy} of {len(msgs)} messages describe the change" if msgs else "No commits by the candidate"},
        {"name": "Has tests", "ok": has_tests, "detail": "Test files found" if has_tests else "No test files"},
        {"name": "Account history", "ok": None if acct_days is None else acct_days >= 90,
         "detail": f"GitHub account {acct_days} days old, {acct.get('public_repos', 0)} public repos" if acct_days is not None else "Account not found"},
    ]
    for c_ in checks:
        c_.setdefault("by", "GitHub")
    return {"exists": True, "score": s, "band": band, "checks": checks, "languages": langs, "skills": lang_skills,
            "commits": mine, "days": len(days), "stars": meta.get("stargazers_count", 0), "created": (meta.get("created_at") or "")[:10],
            "default_branch": meta.get("default_branch", "main"), "description": meta.get("description") or ""}


def add_project(lid: str, url: str, github_user: str | None = None) -> dict:
    res = latest_resume(lid) or {}
    claimed = [c["skill_id"] for c in res.get("claims", [])]
    pr = parse_repo(url) if "github.com" in (url or "") or not re.search(r"\.[a-z]{2,}", url or "") else None
    if pr:
        owner, repo = pr
        rep = check_repo(owner, repo, github_user or res.get("github_user") or owner, claimed)
        rep["method"] = "github"
    else:
        from . import proof
        if proof.is_cert_link(url):
            return add_cert_link(lid, url)
        if not re.search(r"[a-z0-9-]+\.[a-z]{2,}", url or "", re.I):
            raise ValueError("Paste a project link: GitHub, Kaggle, a live site, Behance, Play Store and so on")
        rep = proof.check_link(lid, url, claimed)
        owner, repo = "link", (rep["host"] + urlparse_path(url))[:80]
    with db.conn() as c:
        old = c.execute("SELECT id FROM projects WHERE learner_id=? AND owner=? AND repo=?", (lid, owner, repo)).fetchone()
        if old:
            c.execute("UPDATE projects SET report_json=?, url=? WHERE id=?", (db.dumps(rep), url, old["id"]))
            pid = old["id"]
        else:
            c.execute("INSERT INTO projects(learner_id,url,owner,repo,report_json,defense_json,status,created_at) VALUES(?,?,?,?,?,?,?,?)",
                      (lid, url, owner, repo, db.dumps(rep), db.dumps(None), rep["band"], db.now()))
            pid = c.execute("SELECT id FROM projects WHERE learner_id=? AND owner=? AND repo=?", (lid, owner, repo)).fetchone()["id"]
    return get_project(pid)


def urlparse_path(url):
    from urllib.parse import urlparse
    p = urlparse(url if "://" in url else "https://" + url).path.rstrip("/")
    return p if p else ""


def add_proof(lid: str, b64: str, mime: str, filename: str, note: str = "") -> dict:
    from . import proof
    rep = proof.check_document(lid, b64, mime, filename, note)
    key = "sha256:" + rep["digest"]
    with db.conn() as c:
        old = c.execute("SELECT id FROM projects WHERE learner_id=? AND url=?", (lid, key)).fetchone()
        if old:
            c.execute("UPDATE projects SET report_json=? WHERE id=?", (db.dumps(rep), old["id"]))
            pid = old["id"]
        else:
            c.execute("INSERT INTO projects(learner_id,url,owner,repo,report_json,defense_json,status,created_at) VALUES(?,?,?,?,?,?,?,?)",
                      (lid, key, "proof", (rep["title"] or filename)[:80], db.dumps(rep), db.dumps(None), rep["band"], db.now()))
            pid = c.execute("SELECT id FROM projects WHERE learner_id=? AND url=?", (lid, key)).fetchone()["id"]
    return get_project(pid)


def add_cert_link(lid: str, url: str) -> dict:
    from . import proof
    rep = proof.check_cert_link(lid, url)
    with db.conn() as c:
        old = c.execute("SELECT id FROM projects WHERE learner_id=? AND url=?", (lid, url)).fetchone()
        if old:
            c.execute("UPDATE projects SET report_json=? WHERE id=?", (db.dumps(rep), old["id"]))
            pid = old["id"]
        else:
            c.execute("INSERT INTO projects(learner_id,url,owner,repo,report_json,defense_json,status,created_at) VALUES(?,?,?,?,?,?,?,?)",
                      (lid, url, "proof", (rep["title"] or url)[:80], db.dumps(rep), db.dumps(None), rep["band"], db.now()))
            pid = c.execute("SELECT id FROM projects WHERE learner_id=? AND url=?", (lid, url)).fetchone()["id"]
    return get_project(pid)


def get_project(pid) -> dict:
    with db.conn() as c:
        r = c.execute("SELECT * FROM projects WHERE id=?", (pid,)).fetchone()
    if not r:
        raise KeyError("project not found")
    d = db.loads(r["defense_json"]) or {}
    return {"id": r["id"], "learner_id": r["learner_id"], "url": None if r["owner"] == "proof" else r["url"],
            "name": r["repo"] if r["owner"] in ("link", "proof") else f"{r['owner']}/{r['repo']}", "repo": r["repo"], "source": r["owner"] if r["owner"] in ("link", "proof") else "github",
            "report": db.loads(r["report_json"]), "status": r["status"],
            "defense": {k: d.get(k) for k in ("questions", "score", "grades", "at")} if d else None}


def list_projects(lid: str) -> list:
    with db.conn() as c:
        ids = [r["id"] for r in c.execute("SELECT id FROM projects WHERE learner_id=? ORDER BY id DESC", (lid,))]
    return [get_project(i) for i in ids]


# ---------- project defense ----------
CODE_EXT = (".py", ".js", ".jsx", ".ts", ".tsx", ".java", ".c", ".cpp", ".go", ".rb", ".php", ".sql", ".kt", ".dart", ".ipynb")


def _files(owner, repo, branch):
    tree = _gh(f"/repos/{owner}/{repo}/git/trees/{branch}?recursive=1") or {}
    fs = [t for t in tree.get("tree", []) if t.get("type") == "blob" and t["path"].endswith(CODE_EXT)
          and not re.search(r"(node_modules|dist|build|vendor|\.min\.|test|migrations|__init__)", t["path"], re.I)]
    fs.sort(key=lambda t: -min(t.get("size", 0), 12000))   # substantial files first
    picked = []
    for t in fs[:3]:
        try:
            r = httpx.get(f"https://raw.githubusercontent.com/{owner}/{repo}/{branch}/{t['path']}", timeout=8)
            if r.status_code == 200:
                picked.append({"path": t["path"], "code": r.text[:3500]})
        except Exception:
            pass
    return picked


def _fallback_questions(files):
    qs = []
    for f in files[:3]:
        names = re.findall(r"(?:def|function|class)\s+([A-Za-z_][A-Za-z0-9_]*)", f["code"])
        if names:
            qs.append({"q": f"In {f['path']}, what does {names[0]} do, and what would break if you removed it?", "file": f["path"], "key": names[:4]})
        else:
            qs.append({"q": f"Walk me through what {f['path']} is responsible for in your project.", "file": f["path"], "key": []})
    qs.append({"q": "What was the hardest bug you hit in this project, and how did you find and fix it?", "file": None, "key": []})
    return qs[:3]


def defense_start(pid) -> dict:
    with db.conn() as c:
        r = c.execute("SELECT * FROM projects WHERE id=?", (pid,)).fetchone()
    if not r:
        raise KeyError("project not found")
    rep = db.loads(r["report_json"]) or {}
    files = ([{"path": rep.get("kind", "proof"), "code": rep.get("context", "")}] if r["owner"] in ("link", "proof")
             else _files(r["owner"], r["repo"], rep.get("default_branch", "main")))
    qs = None
    if files and config.llm_ready():
        out = llm.complete_json(
            "You verify that a candidate really did the work they submitted (code, a project page, a certificate or a report). "
            "From the material below, write 3 short questions only the person who did it could answer easily: why a specific "
            "choice was made, what a named part does, what they would change, what they learned in a named module. Mention "
            "the exact name of the part. Return JSON {\"questions\":[{\"q\":...,\"file\":...,\"key\":[identifiers]}]}",
            json.dumps(files)[:11000])
        if isinstance(out, list):
            out = {"questions": out}
        if out and isinstance(out.get("questions"), list) and out["questions"]:
            qs = [{"q": str(x.get("q", ""))[:300], "file": x.get("file"), "key": [str(k) for k in (x.get("key") or [])][:5]} for x in out["questions"][:3]]
    qs = qs or _fallback_questions(files) if files else qs or _fallback_questions([])
    d = {"questions": qs, "files": files}
    with db.conn() as c:
        c.execute("UPDATE projects SET defense_json=? WHERE id=?", (db.dumps(d), pid))
    return {"project_id": pid, "questions": [{"q": q["q"], "file": q["file"]} for q in qs]}


def defense_answer(pid, answers: list[str]) -> dict:
    with db.conn() as c:
        r = c.execute("SELECT * FROM projects WHERE id=?", (pid,)).fetchone()
    if not r:
        raise KeyError("project not found")
    d = db.loads(r["defense_json"]) or {}
    qs = d.get("questions") or []
    if not qs:
        raise ValueError("start the defense first")
    grades = None
    if config.llm_ready():
        out = llm.complete_json(
            "Grade whether each answer shows the candidate understands their own code. 0 no idea or generic, 1 vague, "
            "2 partly right, 3 correct and specific, 4 correct with reasons and details. Be fair to simple English, Hindi or "
            "Kannada and to short answers. Return JSON {\"grades\":[{\"score\":0-4,\"reason\":...}]} in the same order.",
            json.dumps({"files": d.get("files", []), "qa": [{"q": q["q"], "answer": a} for q, a in zip(qs, answers)]})[:12000])
        if isinstance(out, list):
            out = {"grades": out}
        if out and isinstance(out.get("grades"), list) and len(out["grades"]) >= len(qs):
            grades = [{"score": max(0, min(4, int(g.get("score", 0)))), "reason": str(g.get("reason", ""))[:200]} for g in out["grades"][:len(qs)]]
    if not grades:   # offline rule: mentions the right identifiers, explains with a reason, enough detail
        grades = []
        for q, a in zip(qs, answers):
            a = a or ""
            hit = sum(1 for k in q.get("key", []) if k and k.lower() in a.lower())
            sc = min(4, (hit > 0) + (len(a.split()) >= 15) + bool(re.search(r"because|so that|otherwise|instead|क्योंकि|ಏಕೆಂದರೆ", a, re.I)) + (hit > 1))
            grades.append({"score": sc, "reason": "Checked for the code's own names, reasons and detail (offline grader)."})
    score = round(sum(g["score"] for g in grades) / len(grades), 1)
    rep = db.loads(r["report_json"]) or {}
    status = "defended" if score >= 2.5 else "needs_review"
    d.update({"answers": answers, "grades": grades, "score": score, "at": db.now()})
    with db.conn() as c:
        c.execute("UPDATE projects SET defense_json=?, status=? WHERE id=?", (db.dumps(d), status, pid))
        lvl = min(3, round(score))
        if status == "defended":
            for sid in rep.get("skills", []):
                c.execute("INSERT INTO evidence(learner_id,skill_id,source,level,detail_json,created_at) VALUES(?,?,?,?,?,?)",
                          (r["learner_id"], sid, "project", lvl, db.dumps({
                              "text": f"Defended own project {r['repo']}: verification {rep.get('score')}/100, defense {score}/4.",
                              "quotes": [a[:140] for a in answers if a][:2], "project_id": pid}), db.now()))
    return {"project_id": pid, "score": score, "status": status, "grades": grades}


def blind_projects(lid: str) -> list:
    """Recruiter view: no repo names or URLs (they reveal identity), only what was verified."""
    out = []
    for p in list_projects(lid):
        rep = p["report"] or {}
        out.append({"band": rep.get("band"), "score": rep.get("score"), "status": p["status"], "kind": rep.get("kind") or "GitHub repository",
                    "method": rep.get("method", "github"), "languages": list((rep.get("languages") or {}).keys())[:4],
                    "commits": rep.get("commits"), "days": rep.get("days"),
                    "checks": [{"name": c["name"], "ok": c["ok"], "by": c.get("by", "GitHub")} for c in rep.get("checks", [])],   # details name the account
                    "defense": (p["defense"] or {}).get("score")})
    return out
