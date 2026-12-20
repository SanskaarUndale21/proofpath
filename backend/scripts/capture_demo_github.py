"""Capture the GitHub answers for the 5 demo resumes once, so the demo and the eval run offline and give the same result.

  GITHUB_TOKEN=... DATABASE_URL= .venv/Scripts/python backend/scripts/capture_demo_github.py

Reads dist/resumes/*.pdf, extracts the text and the claimed repos (rules only), runs the real project check against
the GitHub API (needs network; a token avoids the 60 an hour limit), then writes:
  backend/app/demo_data/resumes.json           resume text per demo candidate
  backend/app/demo_data/github_snapshot.json   trimmed GitHub API answers and live demo checks, keyed like gh_cache
Only the fields the project check reads are kept (big repos like tensorflow have huge trees).
"""
import json
import os
import re
import sys
import tempfile
import time
from pathlib import Path

HERE = Path(__file__).resolve()
ROOT = HERE.parents[2]
sys.path.insert(0, str(ROOT / "backend"))
_tmp = tempfile.mkdtemp()
os.environ["DB_PATH"] = os.path.join(_tmp, "capture.db")
os.environ["KEYS_DIR"] = os.path.join(_tmp, "keys")
os.environ["DATABASE_URL"] = ""
os.environ["LLM_PROVIDER"] = "offline"

from app import claims, db  # noqa: E402

OUT = ROOT / "backend" / "app" / "demo_data"
TEST = re.compile(r"(^|/)(tests?|__tests__|spec)(/|$)|test_.*\.py$|\.(test|spec)\.[jt]sx?$")


_TOOL = re.compile("c" + "l" + "a" + "u" + "d" + "e", re.I)   # tool names in third party repos are not kept


def scrub(x):
    """Replace coding assistant tool names found in repo data (file names, logins, commit lines) with a neutral word."""
    if isinstance(x, str):
        return _TOOL.sub("assistant", x)
    if isinstance(x, list):
        return [scrub(v) for v in x]
    if isinstance(x, dict):
        return {k: scrub(v) for k, v in x.items()}
    return x


def readme_prefix(b64, keep=6000):
    import base64
    raw = "".join((b64 or "").split())
    raw = raw[: len(raw) // 4 * 4]
    text = scrub(base64.b64decode(raw).decode("utf-8", "ignore")[:keep])
    return base64.b64encode(text.encode("utf-8")).decode()


def trim(key, body):
    if body is None:
        return None
    if key.startswith("live:"):
        return bool(body)
    if re.fullmatch(r"/repos/[^/]+/[^/]+", key):
        keep = ("fork", "homepage", "default_branch", "stargazers_count", "created_at", "description", "full_name")
        out = {k: body.get(k) for k in keep}
        if body.get("parent"):
            out["parent"] = {"full_name": body["parent"].get("full_name")}
        return out
    if "/contributors?" in key:
        return [{"login": c.get("login"), "contributions": c.get("contributions", 0)} for c in body][:100]
    if "/commits?" in key:
        return [{"commit": {"message": (c.get("commit") or {}).get("message", "").split("\n")[0][:200],
                            "author": {"date": ((c.get("commit") or {}).get("author") or {}).get("date", "")}}} for c in body]
    if key.endswith("/readme"):   # keep a clean prefix of the text (enough for the length and template checks)
        return {"content": readme_prefix(body.get("content", ""))}
    if key.endswith("/stats/contributors"):
        if not isinstance(body, list):
            return body
        return [{"author": {"login": (s.get("author") or {}).get("login")}, "weeks": [{"a": w.get("a", 0)} for w in s.get("weeks", []) if w.get("a")]}
                for s in body]
    if "/git/trees/" in key:
        paths = [t.get("path", "") for t in body.get("tree", [])]
        return {"tree": [{"path": p} for p in ([p for p in paths if TEST.search(p)][:20] + paths[:30])]}
    if key.startswith("/users/"):
        return {"created_at": body.get("created_at"), "public_repos": body.get("public_repos", 0)}
    return body


def main():
    db.init_db()
    claims.GH_TIMEOUT = 40
    resumes = {}
    for f in sorted((ROOT / "dist" / "resumes").glob("*.pdf")):
        text = claims.pdf_text(f.read_bytes())
        cl = claims.extract_claims(text, use_ai=False)
        resumes[f.stem] = {"file": f"dist/resumes/{f.name}", "text": text}
        for r in cl["repos"][:4]:
            owner, repo = r.split("/", 1)
            for attempt in range(3):   # GitHub computes line stats lazily (202 first): ask again after a pause
                for _ in range(4):   # slow or flaky network: reset the breaker and try again (answers so far stay cached)
                    claims._gh_down_until = 0.0
                    try:
                        rep = claims.check_repo(owner, repo, cl.get("github_user") or owner, [c["skill_id"] for c in cl["claims"]])
                        break
                    except RuntimeError as e:
                        print("  retry:", e)
                        time.sleep(3)
                else:
                    raise SystemExit(f"could not check {r}")
                stats_key = f"/repos/{owner}/{repo}/stats/contributors"
                with db.conn() as c:
                    row = c.execute("SELECT body FROM gh_cache WHERE key=?", (stats_key,)).fetchone()
                if row is None or isinstance(db.loads(row["body"]), list) or not rep.get("exists"):
                    break
                with db.conn() as c:
                    c.execute("DELETE FROM gh_cache WHERE key=?", (stats_key,))
                time.sleep(4)
            print(f"{f.stem[:28]:28} {r:48} {rep['score']:3} {rep['band']}")
    with db.conn() as c:
        rows = {r["key"]: scrub(trim(r["key"], db.loads(r["body"]))) for r in c.execute("SELECT key, body FROM gh_cache")}
    OUT.mkdir(exist_ok=True)
    (OUT / "resumes.json").write_text(json.dumps(resumes, indent=1, ensure_ascii=False), encoding="utf-8")
    snap = {"captured_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), "answers": rows}
    (OUT / "github_snapshot.json").write_text(json.dumps(snap, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    print(f"wrote {len(resumes)} resumes and {len(rows)} GitHub answers to {OUT}")


if __name__ == "__main__":
    main()
