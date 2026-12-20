"""Re-verify every learning resource URL and report dead ones.

Reads backend/content/resources_curated.csv, backend/content/resources.csv and the lesson notes
(backend/content/lessons/*.json, their "sources" lists). Network heavy: run by hand, never in the test suite.

    .venv/Scripts/python backend/scripts/check_links.py              # table of problems, exit 1 if any dead
    .venv/Scripts/python backend/scripts/check_links.py --all        # every URL with its status
    .venv/Scripts/python backend/scripts/check_links.py --json out.json

Status per URL:
  ok        HTTP 200 (after redirects) and not bounced to a site homepage
  home      redirected to the site homepage (the deep page is gone)
  dead      HTTP 404 / 410 / 5xx or the host does not answer
  blocked   HTTP 401 / 403 / 429 / 999: the site refuses scripts, check it in a browser

It also lists the links learners reported broken (link_reports in the app database, the same DATABASE_URL or local
SQLite the API uses). A resource 3 or more different learners reported is hidden in the app until its link is fixed.
"""
import argparse
import csv
import json
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import Request, urlopen

CONTENT = Path(__file__).resolve().parents[1] / "content"
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36"
BLOCKED = {401, 403, 429, 999}


def collect():
    """[(url, where)] from every content file that carries links."""
    out = []
    for name in ("resources_curated.csv", "resources.csv"):
        p = CONTENT / name
        if p.exists():
            with open(p, encoding="utf-8", newline="") as f:
                for r in csv.DictReader(f):
                    u = (r.get("url") or "").strip()
                    if u:
                        out.append((u, f"{name}:{r['resource_id']}:{r['skill_id']}"))
    for p in sorted((CONTENT / "lessons").glob("S*.json")):
        d = json.loads(p.read_text(encoding="utf-8"))
        for s in d.get("sources", []):
            u = s["url"] if isinstance(s, dict) else s
            out.append((u, f"lessons/{p.name}"))
    return out


def _home(u):
    s = urlsplit(u)
    return s.path in ("", "/") and not s.query


def check(url, timeout=20):
    last = None
    for attempt in range(2):
        try:
            req = Request(url, headers={"User-Agent": UA, "Accept": "text/html,*/*;q=0.8", "Accept-Language": "en-IN,en;q=0.8"})
            with urlopen(req, timeout=timeout) as r:
                final = r.geturl()
                code = r.status
            if code >= 400:
                return "dead", code, final
            if _home(final) and not _home(url) and urlsplit(final).netloc.split(".")[-2:] == urlsplit(url).netloc.split(".")[-2:]:
                return "home", code, final
            return "ok", code, final
        except HTTPError as e:
            if e.code in BLOCKED:
                return "blocked", e.code, url
            last = ("dead", e.code, url)
            if e.code < 500:
                return last
        except (URLError, TimeoutError, OSError) as e:
            last = ("dead", 0, f"{url} ({getattr(e, 'reason', e)})")
        time.sleep(1 + attempt)
    return last


def reported():
    """[{resource_id, skill_id, url, reports, reasons, notes, last}] from the app database, [] if it cannot be read."""
    try:
        sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
        from app import learn
        return learn.open_reports()
    except Exception as e:  # no database here: the URL check still runs
        print(f"(learner reports not read: {e})")
        return []


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--all", action="store_true", help="print every URL, not only problems")
    ap.add_argument("--json", help="write results to this JSON file")
    ap.add_argument("--workers", type=int, default=12)
    a = ap.parse_args(argv)
    links = collect()
    where = {}
    for u, w in links:
        where.setdefault(u, []).append(w)
    urls = sorted(where)
    with ThreadPoolExecutor(a.workers) as ex:
        res = dict(zip(urls, ex.map(check, urls)))
    counts = {}
    rows = []
    for u in urls:
        st, code, final = res[u]
        counts[st] = counts.get(st, 0) + 1
        rows.append({"url": u, "status": st, "code": code, "final": final, "used_in": where[u]})
        if a.all or st != "ok":
            print(f"{st:8} {code:>3}  {u}  -> {final if final != u else ''}  [{', '.join(where[u][:3])}]")
    print(f"\n{len(urls)} unique URLs: " + ", ".join(f"{k} {v}" for k, v in sorted(counts.items())))
    reps = reported()
    if reps:
        print("\nReported by learners (hidden in the app at 3 or more):")
        for r in reps:
            st = res.get(r["url"], ("not checked",))[0]
            why = ", ".join(f"{k} {v}" for k, v in r["reasons"].items())
            print(f"  {r['reports']:>3}x  {r['resource_id']:7} {r['skill_id']:4} {st:8} {r['url']}  ({why})")
    if a.json:
        Path(a.json).write_text(json.dumps({"links": rows, "reported": reps}, indent=1), encoding="utf-8")
    return 1 if counts.get("dead") or counts.get("home") else 0


if __name__ == "__main__":
    sys.exit(main())
