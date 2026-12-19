"""Verification pipeline for proof that is not a GitHub repo: project links and uploaded documents.

Every item gets a score 0-100, a band (verified / needs_defense / unverified) and a list of checks, each saying
HOW it was checked ("by": live check, AI reading, issuer site, duplicate scan, your answers). AI reading is
advisory: a band never rests on the model alone, it needs a signal we measured (page live, name match, issuer
verify page, file not reused). Defended items become evidence (see claims.defense_answer)."""
import base64
import hashlib
import html
import io
import re
from urllib.parse import urlparse

import httpx

from . import config, db, llm

UA = {"User-Agent": "Mozilla/5.0 ProofPath-verifier"}
KNOWN = {  # host: (kind, what it proves)
    "kaggle.com": ("Kaggle notebook", "data work"), "huggingface.co": ("Hugging Face model or space", "ML work"),
    "gitlab.com": ("GitLab repository", "code"), "bitbucket.org": ("Bitbucket repository", "code"),
    "behance.net": ("Behance portfolio", "design"), "dribbble.com": ("Dribbble portfolio", "design"),
    "figma.com": ("Figma file", "design"), "colab.research.google.com": ("Colab notebook", "code"),
    "tableau.com": ("Tableau dashboard", "analytics"), "public.tableau.com": ("Tableau dashboard", "analytics"),
    "play.google.com": ("Play Store app", "shipped app"), "apps.apple.com": ("App Store app", "shipped app"),
    "vercel.app": ("Live web app", "shipped web app"), "netlify.app": ("Live web app", "shipped web app"),
    "github.io": ("Live web page", "shipped web page"), "medium.com": ("Article", "writing"),
    "linkedin.com": ("LinkedIn post", "self-reported"), "drive.google.com": ("Google Drive file", "self-hosted file"),
}
ISSUERS = re.compile(r"coursera|nptel|swayam|edx|udemy|google|microsoft|aws|amazon|cisco|ibm|oracle|nasscom|skill india|nsdc|"
                     r"icai|nism|aicte|infosys|tcs|wipro|hackerrank|linkedin learning|meta|salesforce|red hat|comptia", re.I)
VERIFY_URL = re.compile(r"https?://[^\s\"'<>]*(verify|verification|certificate|credential|cert)[^\s\"'<>]*", re.I)


def _band(s):
    return "verified" if s >= 70 else "needs_defense" if s >= 40 else "unverified"


def _fetch(url: str):
    try:
        r = httpx.get(url, timeout=8, follow_redirects=True, headers=UA)
        return r.status_code, str(r.url), r.text[:400_000] if "text" in r.headers.get("content-type", "") else ""
    except Exception:
        return None, url, ""


def _text(htm: str) -> tuple[str, str]:
    title = html.unescape((re.search(r"<title[^>]*>(.*?)</title>", htm, re.S | re.I) or [None, ""])[1]).strip()
    body = re.sub(r"<(script|style|noscript)[^>]*>.*?</\1>", " ", htm, flags=re.S | re.I)
    body = html.unescape(re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", body))).strip()
    return title[:160], body[:6000]


def _ai_judge(kind: str, content: str, learner: dict, claimed: list) -> dict | None:
    return llm.complete_json(
        "You check proof that a job candidate in India submitted. Read the content and answer honestly. "
        "Return JSON {\"what\": one line saying what this is, \"real_work\": true if it shows real hands-on work and not a "
        "template, placeholder, login page or generic page, \"names_candidate\": true if the candidate's name appears as author "
        "or recipient, \"skills\": [skill names shown], \"red_flags\": [short strings], \"summary\": one plain sentence}",
        f"Kind: {kind}\nCandidate name: {learner.get('display_name')}\nCandidate claims: {', '.join(claimed) or 'none'}\n\n{content[:7000]}")


def _learner(lid):
    with db.conn() as c:
        r = c.execute("SELECT * FROM learners WHERE id=?", (lid,)).fetchone()
    return dict(r) if r else {}


def _name_in(name: str, text: str) -> bool:
    parts = [p for p in re.split(r"\s+", (name or "").lower()) if len(p) > 2]
    return bool(parts) and any(p in text.lower() for p in parts)


def _skills_from(names) -> list:
    from .claims import _alias_index
    idx, out = _alias_index(), set()
    for n in names or []:
        for rx, sid in idx:
            if rx.search(str(n)):
                out.add(sid)
    return sorted(out)


def check_link(lid: str, url: str, claimed=()) -> dict:
    if not re.match(r"https?://", url):
        url = "https://" + url.strip()
    host = (urlparse(url).hostname or "").removeprefix("www.")
    kind, proves = next(((k, p) for h, (k, p) in KNOWN.items() if host == h or host.endswith("." + h)), ("Website", "a live project"))
    status, final, htm = _fetch(url)
    title, body = _text(htm) if htm else ("", "")
    learner = _learner(lid)
    live = status is not None and status < 400
    https = final.startswith("https://")
    substantial = len(body) > 600 and not re.search(r"sign in to continue|log in to continue|page not found|404", body[:400], re.I)
    login_wall = bool(re.search(r"sign in|log in|request access", body[:600], re.I)) and len(body) < 1500
    ai = _ai_judge(kind, f"URL: {final}\nTitle: {title}\n\n{body}", learner, list(claimed)) if live and body else None
    ai = ai if isinstance(ai, dict) else None
    named = _name_in(learner.get("display_name", ""), body) or bool(ai and ai.get("names_candidate"))
    real = bool(ai.get("real_work")) if ai else substantial
    skills = _skills_from((ai or {}).get("skills")) or []

    shown = skills or (ai or {}).get("skills") or []
    s = 30 * live + 5 * https + 20 * substantial + 15 * named + 20 * real + 10 * bool(shown)
    if login_wall:
        s = min(s, 35)
    checks = [
        {"name": "Link opens", "ok": live, "by": "Live check", "detail": f"HTTP {status}" if status else "Could not reach the page"},
        {"name": "Secure link", "ok": https, "by": "Live check", "detail": final[:90]},
        {"name": "Has real content", "ok": substantial and not login_wall, "by": "Live check",
         "detail": "Behind a login, reviewers cannot see it" if login_wall else f"{len(body)} characters of content" if body else "Empty page"},
        {"name": "Shows hands-on work", "ok": real if (ai or body) else None, "by": "AI reading" if ai else "Rule check",
         "detail": (ai or {}).get("summary") or ("Enough content to review" if substantial else "Too little to judge")},
        {"name": "Candidate named on it", "ok": named, "by": "AI reading" if ai else "Text match",
         "detail": "Name found on the page" if named else "Name not found; defend it to prove it is yours"},
        {"name": "Shows a skill", "ok": bool(shown), "by": "AI reading" if ai else "Rule check",
         "detail": ", ".join((ai or {}).get("skills", [])[:5]) or "No skills detected"},
    ]
    for f in (ai or {}).get("red_flags", [])[:3]:
        checks.append({"name": "Red flag", "ok": False, "by": "AI reading", "detail": str(f)[:140]})
    return {"exists": live, "kind": kind, "proves": proves, "score": max(0, min(100, s)), "band": _band(s), "checks": checks,
            "skills": skills, "title": title or host, "description": (ai or {}).get("what") or title, "host": host,
            "context": f"{title}\n{body}"[:6000], "method": "link"}


def check_document(lid: str, b64: str, mime: str, filename: str, note: str = "") -> dict:
    raw = base64.b64decode(b64)
    if len(raw) > 4_000_000:
        raise ValueError("File is over 4 MB")
    digest = hashlib.sha256(raw).hexdigest()
    learner = _learner(lid)
    with db.conn() as c:
        dup = c.execute("SELECT learner_id FROM projects WHERE owner='proof' AND url=? AND learner_id<>?", ("sha256:" + digest, lid)).fetchone()
    text = ""
    if "pdf" in mime:
        try:
            from pypdf import PdfReader
            text = " ".join((p.extract_text() or "") for p in PdfReader(io.BytesIO(raw)).pages[:4])[:6000]
        except Exception:
            text = ""
    ai = llm.read_document(b64, mime, (
        "This is a document a job candidate in India uploaded as proof (certificate, internship letter, project report, "
        "marksheet, award). Read it. Return JSON {\"type\": kind of document, \"issuer\": organisation, \"recipient\": name "
        "on it, \"date\": date issued or empty, \"title\": course or project or role, \"skills\": [skills it shows], "
        "\"verify_url\": any verification link or empty, \"credential_id\": any certificate id or empty, "
        "\"edited_signs\": [visible signs of editing such as mismatched fonts, misaligned text, pasted names], \"summary\": one plain sentence}"))
    info = ai if isinstance(ai, dict) else {}
    ai = ai if isinstance(ai, dict) else None
    recipient = info.get("recipient") or ""
    named = _name_in(learner.get("display_name", ""), recipient or text)
    issuer = info.get("issuer") or (ISSUERS.search(text).group(0) if ISSUERS.search(text) else "")
    vurl = info.get("verify_url") or (VERIFY_URL.search(text).group(0) if VERIFY_URL.search(text) else "")
    at_source = None
    if vurl:
        st, _, page = _fetch(vurl if vurl.startswith("http") else "https://" + vurl)
        at_source = bool(st and st < 400 and (_name_in(learner.get("display_name", ""), page) or (info.get("credential_id") or "~") in page))
    edited = [str(x)[:120] for x in (info.get("edited_signs") or [])][:3]
    readable = bool(ai) or len(text) > 80
    known = bool(issuer and ISSUERS.search(issuer))
    skills = _skills_from(info.get("skills")) or _skills_from([text[:2000]])

    s = 15 * readable + 20 * named + 10 * known + 35 * bool(at_source) + 10 * bool(info.get("credential_id")) + 10 * (not edited)
    if dup:
        s = min(s, 10)
    if edited:
        s = min(s, 45)
    if at_source is None:
        s = min(s, 65)   # nothing to check against the issuer: it can at best need a defense
    checks = [
        {"name": "Readable document", "ok": readable, "by": "AI reading" if ai else "Text extraction",
         "detail": info.get("summary") or (f"{len(text)} characters of text" if text else "Could not read it; upload a clearer copy")},
        {"name": "Issued to the candidate", "ok": named, "by": "AI reading" if ai else "Text match",
         "detail": f"Name on it: {recipient}" if recipient else ("Name found" if named else "Candidate name not found")},
        {"name": "Known issuer", "ok": known if issuer else None, "by": "AI reading" if ai else "Text match", "detail": issuer or "Issuer not identified"},
        {"name": "Confirmed on the issuer's site", "ok": at_source, "by": "Issuer site",
         "detail": (vurl[:90] + (" shows this certificate" if at_source else " did not confirm it")) if vurl else "No verification link on the document"},
        {"name": "No signs of editing", "ok": not edited, "by": "AI reading" if ai else "Not checked", "detail": "; ".join(edited) or "None seen"},
        {"name": "Not reused by another account", "ok": not dup, "by": "Duplicate scan", "detail": "Same file uploaded by another account" if dup else "Unique file"},
    ]
    return {"exists": True, "kind": info.get("type") or "Document", "score": max(0, min(100, s)), "band": _band(s), "checks": checks,
            "skills": skills, "title": info.get("title") or filename, "description": info.get("summary") or note,
            "issuer": issuer, "date": info.get("date"), "digest": digest,
            "context": f"{info}\n{text}"[:6000], "method": "document"}


CERT_HOSTS = re.compile(r"coursera\.org/(verify|account/accomplishments)|credly\.com/badges|nptel\.ac\.in|onlinecourses\.nptel|"
                        r"learn\.microsoft\.com/.*/(transcript|credentials)|skillshop|cloud\.google\.com/.*certif|"
                        r"udemy\.com/certificate|hackerrank\.com/certificates|freecodecamp\.org/certification|"
                        r"linkedin\.com/learning/certificates|edx\.org|swayam|credential\.net|accredible|certificate", re.I)
CERT_PHRASE = re.compile(r"(certified|certification|certificate|nptel|coursera|udemy|credly|swayam|elite|topper)[^\n]{0,80}", re.I)


def is_cert_link(url: str) -> bool:
    return bool(CERT_HOSTS.search(url or ""))


def check_cert_link(lid: str, url: str) -> dict:
    """A certificate given as a link (in the resume or pasted): open the issuer's page and confirm it names the candidate."""
    if not re.match(r"https?://", url):
        url = "https://" + url.strip()
    host = (urlparse(url).hostname or "").removeprefix("www.")
    status, final, htm = _fetch(url)
    title, body = _text(htm) if htm else ("", "")
    learner = _learner(lid)
    live = status is not None and status < 400
    named = _name_in(learner.get("display_name", ""), body)
    issuer_ok = bool(ISSUERS.search(host + " " + title))
    ai = llm.complete_json(
        "This page should be a certificate or badge verification page. Return JSON {\"is_certificate\": true or false, "
        "\"recipient\": name shown, \"issuer\": organisation, \"title\": course or badge, \"skills\": [skills], \"summary\": one sentence}",
        f"URL: {final}\nTitle: {title}\n\n{body[:5000]}") if live and body else None
    ai = ai if isinstance(ai, dict) else None
    is_cert = bool(ai.get("is_certificate")) if ai else bool(re.search(r"certif|badge|completed|accomplish", body[:3000], re.I))
    named = named or bool(ai and _name_in(learner.get("display_name", ""), ai.get("recipient") or ""))
    s = 25 * live + 20 * is_cert + 35 * named + 20 * issuer_ok
    checks = [
        {"name": "Issuer page opens", "ok": live, "by": "Issuer site", "detail": f"HTTP {status}" if status else "Could not reach the page"},
        {"name": "It is a certificate page", "ok": is_cert, "by": "AI reading" if ai else "Text match", "detail": (ai or {}).get("summary") or title or host},
        {"name": "Issued to the candidate", "ok": named, "by": "Issuer site",
         "detail": f"Name on page: {(ai or {}).get('recipient')}" if ai and ai.get("recipient") else ("Name found on the issuer page" if named else "Candidate name not on the page")},
        {"name": "Known issuer", "ok": issuer_ok, "by": "Rule check", "detail": (ai or {}).get("issuer") or host},
    ]
    return {"exists": live, "kind": "Certificate (issuer link)", "score": max(0, min(100, s)), "band": _band(s), "checks": checks,
            "skills": _skills_from((ai or {}).get("skills")), "title": (ai or {}).get("title") or title or host,
            "issuer": (ai or {}).get("issuer") or host, "description": (ai or {}).get("summary") or title,
            "context": f"{title}\n{body}"[:6000], "method": "cert_link", "host": host}


def cert_mentions(text: str) -> list:
    """Certificates written in a resume without a link or file: listed as claimed, not verified."""
    return sorted({m.group(0).strip()[:100] for m in CERT_PHRASE.finditer(text or "")})[:8]
