"""Resume reading: any file in, a structured, reviewable resume out.

1. Text: PDF with layout-aware reading order (pdfplumber words; a vertical gutter splits two-column and sidebar layouts,
   bordered tables are read row by row), pypdf as a fallback, DOCX (paragraphs, tables, text boxes), plain text.
   Scanned PDFs, photos and garbled text go to Gemini vision when a key is set.
2. Structure: sections by heading (English, Hindi, Kannada), then contact (kept private), headline, education,
   experience (role, org, dates, bullets), projects (title, links, stack, bullets), certifications (issuer, id, verify
   link), links by kind, languages spoken.
3. Skills: every mention normalised to the taxonomy (taxonomy aliases plus common names: JS, ReactJS, MySQL...).
   Each skill gets a claimed level 1..4 inferred from where and how it is mentioned (stated level, years, job or
   project use, verbs) with the evidence lines and a confidence. Nothing here is proof: every claim is checked later.
"""
import base64
import datetime as _dt
import io
import json
import re
import unicodedata
from functools import lru_cache

from . import config, data, llm

# ---------- skill names beyond the taxonomy aliases (lowercase alias -> skill ids) ----------
EXTRA = {
    "S01": ["python", "python3", "django", "flask", "fastapi", "jupyter", "numpy"],
    "S02": ["javascript", "js", "es6", "ecmascript", "typescript", "node.js", "nodejs", "node js", "jquery", "vanilla js"],
    "S03": ["html", "html5", "css", "css3", "tailwind", "tailwindcss", "tailwind css", "bootstrap", "sass", "scss", "responsive design"],
    "S04": ["git", "github", "gitlab", "bitbucket", "version control", "git and github"],
    "S05": ["sql", "mysql", "postgresql", "postgres", "sqlite", "pl/sql", "plsql", "t-sql", "ms sql", "mssql", "sql server", "mariadb",
            "dbms", "rdbms", "database design", "database management", "oracle database", "sql queries"],
    "S06": ["data structures", "algorithms", "data structures and algorithms", "dsa", "c++", "cpp"],
    "S07": ["debugging", "debugger", "gdb", "bug fixing"],
    "S08": ["rest api", "rest apis", "restful", "restful apis", "rest", "api", "apis", "json", "graphql", "postman", "api integration"],
    "S09": ["software testing", "unit testing", "pytest", "junit", "selenium", "jest", "manual testing", "automation testing", "test automation", "cypress"],
    "S10": ["excel", "ms excel", "microsoft excel", "advanced excel", "spreadsheets", "google sheets", "vlookup", "pivot tables", "pivot table"],
    "S11": ["statistics", "statistical analysis", "hypothesis testing", "descriptive statistics", "a/b testing"],
    "S12": ["data cleaning", "data wrangling", "data cleansing"],
    "S13": ["data visualization", "data visualisation", "power bi", "powerbi", "tableau", "matplotlib", "seaborn", "plotly", "dashboards", "looker"],
    "S14": ["pandas"],
    "S15": ["machine learning", "ml", "scikit-learn", "sklearn", "scikit learn", "xgboost", "regression models", "classification models"],
    "S16": ["written communication", "report writing", "technical writing", "documentation", "content writing", "business writing"],
    "S17": ["communication skills", "verbal communication", "presentation skills", "public speaking", "presentations"],
    "S18": ["teamwork", "team work", "team player", "collaboration", "team collaboration"],
    "S19": ["time management", "prioritization", "prioritisation", "meeting deadlines"],
    "S20": ["networking", "computer networks", "tcp/ip", "dns", "dhcp", "ccna", "lan/wan", "subnetting", "routing and switching", "network administration"],
    "S21": ["linux", "ubuntu", "bash", "shell scripting", "unix", "command line", "centos"],
    "S22": ["aws", "azure", "gcp", "google cloud", "cloud computing", "docker", "kubernetes", "firebase", "heroku", "ec2", "aws ec2", "aws s3"],
    "S23": ["troubleshooting", "technical support", "it support", "hardware troubleshooting", "desktop support"],
    "S24": ["customer service", "customer support", "customer handling", "client handling", "client relations", "crm"],
    "S25": ["jira", "servicenow", "freshdesk", "zendesk", "ticketing", "ticketing tools"],
    "S26": ["requirement gathering", "requirements gathering", "business analysis", "brd", "user stories", "requirement analysis"],
    "S27": ["process mapping", "flowcharts", "flowcharting", "bpmn", "ms visio", "visio", "process improvement"],
    "S28": ["backend", "back-end", "back end", "backend development", "express", "express.js", "expressjs", "spring boot", "java", "php", "laravel",
            "ruby on rails", "golang", ".net", "asp.net", "c#", "microservices", "django rest framework", "node.js", "nodejs", "fastapi", "flask", "django"],
    "S29": ["react", "react.js", "reactjs", "react js", "next.js", "nextjs", "angular", "angularjs", "vue", "vue.js", "vuejs", "svelte", "frontend",
            "front-end", "front end", "redux", "react native", "flutter", "ui development"],
    "S30": ["test cases", "test case design", "test plans", "test plan", "boundary value analysis", "test scenarios"],
    "S31": ["attention to detail", "detail-oriented", "detail oriented", "eye for detail"],
    "S32": ["problem solving", "problem-solving", "competitive programming", "analytical thinking", "logical thinking"],
    "S34": ["digital design", "verilog", "vhdl", "fpga", "vlsi", "systemverilog", "rtl design"],
    "S35": ["raspberry pi", "esp32", "iot", "internet of things", "embedded"],
    "S36": ["matlab", "signal processing", "dsp"],
    "S54": ["computer vision", "opencv", "nlp", "natural language processing", "transformers", "hugging face"],
    "S55": ["openai api", "langchain", "gemini api", "chatgpt api", "prompting"],
    "S56": ["airflow", "pyspark", "spark", "data engineering"],
    "S57": ["tally erp", "tally prime", "tally erp 9"],
}
# generic words: a skill only when listed as a skill, not when they appear in a sentence ("plantation monitoring", "an API")
GENERIC = {"rest", "api", "apis", "ml", "embedded", "spark", "presentations", "backend", "frontend", "back end", "front end", "documentation",
           "collaboration", "networking", "statistics", "monitoring", "ports", "dose", "contracts", "drafting", "compliance", "banking", "motors",
           "matrix", "matrices", "vectors", "firewall", "passwords", "citation", "ledger", "accounting", "dashboards", "algorithms", "debugging",
           "ticketing", "aptitude", "quant", "percentages", "emi", "rag", "llm", "llms", "chatbot development", "taxation", "drafting", "embedded",
           "dsp", "iot", "json", "excel", "spreadsheets", "flowcharts", "process improvement", "teamwork", "team work", "collaboration", "databases",
           "regression models", "iam", "soc", "psm", "sds", "msds", "kyc", "crm", "brd", "algebra", "probability", "calculus", "safety"}
# in these sections a matched word is not a skill claim (e.g. "Interests: networking events")
NO_SKILL_SECTIONS = {"interests", "contact"}

LEVEL_NAMES = {1: "aware", 2: "working", 3: "strong", 4: "expert"}
EXPLICIT = [(r"expert|mastery|master(?:ed)?|guru", 4), (r"advanced|proficient|strong|hands[- ]on|in[- ]depth", 3),
            (r"intermediate|working knowledge|good|comfortable|competent|moderate", 2),
            (r"beginner|basic|basics|familiar|elementary|learning|novice|exposure|fundamentals|introductory", 1)]
VERB_LEAD = r"\b(led|lead|architected|mentored|taught|trained (?:a |the )?team|owned|headed|spearheaded|designed and led|managed a team)\b"
VERB_BUILD = r"\b(built|build|developed|develop|implemented|deployed|designed|created|wrote|automated|engineered|shipped|integrated|optimi[sz]ed|trained|migrated|reduced|improved|launched|maintained)\b"

SPOKEN = ["English", "Hindi", "Kannada", "Marathi", "Tamil", "Telugu", "Malayalam", "Bengali", "Bangla", "Gujarati", "Punjabi", "Urdu",
          "Odia", "Oriya", "Assamese", "Konkani", "Tulu", "Sanskrit", "Kashmiri", "Sindhi", "Nepali", "Maithili", "Bhojpuri",
          "French", "German", "Spanish", "Japanese", "Mandarin", "Chinese", "Arabic", "Korean", "Russian", "Italian", "Portuguese"]
SPOKEN_NATIVE = {"हिंदी": "Hindi", "हिन्दी": "Hindi", "अंग्रेज़ी": "English", "अंग्रेजी": "English", "मराठी": "Marathi", "कन्नड़": "Kannada",
                 "ಕನ್ನಡ": "Kannada", "ಇಂಗ್ಲಿಷ್": "English", "ಹಿಂದಿ": "Hindi", "తెలుగు": "Telugu", "தமிழ்": "Tamil"}

NATIVE_FUZZY = [(r"ह.?िं?दी|ह\ufffd?\s?दी", "Hindi"), (r"अं.{0,2}ेज़?ी", "English"), (r"ಕನ.{0,3}ಡ", "Kannada"), (r"मराठी", "Marathi")]

SECTIONS = {
    "summary": r"(professional |career |profile )?summary|profile|career objective|objective|about( me)?|professional profile|सारांश|उद्देश्य|परिचय|ಸಾರಾಂಶ|ಉದ್ದೇಶ|ನನ್ನ ಬಗ್ಗೆ",
    "education": r"education(al)?( qualifications?| background| details)?|academic(s| background| details| qualifications?| record)?|qualifications?|शिक्षा|शैक्षणिक योग्यता|शैक्षिक योग्यता|ಶಿಕ್ಷಣ|ಶೈಕ್ಷಣಿಕ ಅರ್ಹತೆ",
    "experience": r"(work |professional |employment |industry |relevant )?experience|work history|employment( history)?|internships?( experience)?|career history|"
                  r"experience (and|&) internships?|अनुभव|कार्य अनुभव|ಅನುಭವ|ಕೆಲಸದ ಅನುಭವ",
    "projects": r"(academic |personal |key |selected |major |college |notable |technical )?projects?( work)?|परियोजनाएँ|परियोजनाएं|परियोजना|प्रोजेक्ट्स?|प्रोजेक्ट|ಯೋಜನೆಗಳು|ಪ್ರಾಜೆಕ್ಟ್‌ಗಳು|ಪ್ರಾಜೆಕ್ಟ್ಗಳು",
    "skills": r"(technical |key |core |professional |it |computer |soft |hard |relevant )?skills?( set| & tools| and tools| summary| & expertise)?|core competencies|competencies|"
              r"technologies|tech stack|tools( and technologies| & technologies)?|technical proficiency|expertise|areas of expertise|skill highlights|"
              r"कौशल|तकनीकी कौशल|कौशल्य|ಕೌಶಲ್ಯಗಳು|ಕೌಶಲ|ಕೌಶಲಗಳು|ತಾಂತ್ರಿಕ ಕೌಶಲ್ಯಗಳು",
    "certifications": r"certifications?|certificates?|licen[cs]es?( (and|&) certifications?)?|courses?( (and|&) certifications?)?|trainings?( (and|&) certifications?)?|"
                      r"online courses|certifications? (and|&) courses|प्रमाणपत्र|सर्टिफिकेशन|सर्टिफ़िकेट|ಪ್ರಮಾಣಪತ್ರಗಳು|ಪ್ರಮಾಣಪತ್ರ",
    "languages": r"languages?( known| spoken)?|spoken languages|भाषाएँ|भाषाएं|भाषा|ಭಾಷೆಗಳು|ಭಾಷೆ",
    "achievements": r"achievements?|awards?( (and|&) achievements?)?|honou?rs( (and|&) awards)?|accomplishments|extra[- ]?curricular( activities)?|"
                    r"positions? of responsibility|activities|leadership( experience)?|volunteering|volunteer experience|hackathons?|उपलब्धियाँ|उपलब्धियां|ಸಾಧನೆಗಳು",
    "contact": r"contact( info(rmation)?| details| me)?|personal (details|information|info)|links|profiles|online presence|socials?|संपर्क|ಸಂಪರ್ಕ",
    "interests": r"interests|hobbies( (and|&) interests)?|शौक|रुचियाँ|ಹವ್ಯಾಸಗಳು",
    "publications": r"publications|research( papers)?|papers",
    "references": r"references|declaration",
}
_SEC_RX = {k: re.compile(r"(?:" + v + r")", re.I) for k, v in SECTIONS.items()}

BULLET = "\u2022\u00b7\u25aa\u25cf\u25e6\u2023\u2219\u25a0\u25a1\u2043\u2013\u2014\u27a4\u25ba\u2713\u2714\u2756\u2605\u2606\u25b8\u25b9\u2192\u21d2\uf0b7\uf0a7"
BULLET_RX = re.compile(r"^\s*(?:[" + BULLET + r"*\-+>]|o\s|\d{1,2}[.)]\s)\s*")
MONTH = r"(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)"
DATE = r"(?:" + MONTH + r"\.?,?\s*'?\d{2,4}|\d{1,2}[/.-]\d{4}|(?:19|20)\d{2})"
RANGE_RX = re.compile(r"(" + DATE + r")\s*(?:-|\u2013|\u2014|to|till|until|\u2192)\s*(" + DATE + r"|present|current|now|till date|ongoing|today|date)", re.I)
YEAR_RX = re.compile(r"(?<!\d)((?:19|20)\d{2})(?!\d)")
EMAIL_RX = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
PHONE_RX = re.compile(r"(?<!\d)(?:\+?91[\s-]?)?(?:\(?0?\)?[\s-]?)?[6-9]\d{2}[\s-]?\d{2}[\s-]?\d{5}(?!\d)|(?<!\d)(?:\+?91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}(?!\d)|\+\d{1,3}[\s-]?\d{3,4}[\s-]?\d{3,4}[\s-]?\d{3,4}")
URL_RX = re.compile(r"(?:https?://|www\.)[^\s|,;<>()\"']+|(?<![@\w.])(?:[a-z0-9-]+\.)+(?:com|in|io|dev|app|me|org|net|ai|co|tech|xyz|site|page|live|online|blog)"
                    r"(?:/[^\s|,;<>()\"']*)?", re.I)
DEGREE_RX = re.compile(r"\b(?:B\.?\s?E\.?|B\.?\s?Tech|M\.?\s?Tech|B\.?\s?Sc|M\.?\s?Sc|B\.?\s?Com|M\.?\s?Com|BCA|MCA|BBA|MBA|B\.?\s?A\.?|M\.?\s?A\.?|Ph\.?\s?D|"
                       r"Diploma|PUC|Pre[- ]University|12th|10th|XII|HSC|SSC|SSLC|Class\s+(?:X|XII|10|12)|Bachelor(?:'s)?|Master(?:'s)?|ITI|LL\.?\s?B|"
                       r"B\.?\s?Pharm|M\.?\s?Pharm|GNM|ANM|MBBS|B\.?\s?Arch|CA Inter|CA Final|Higher Secondary|Secondary School|Intermediate)(?![a-z])|"
                       r"बी\.?\s?टेक|बी\.?\s?ई\.?|बी\.?\s?एससी|बी\.?\s?कॉम|डिप्लोमा|स्नातक|स्नातकोत्तर|बारहवीं|दसवीं|ಡಿಪ್ಲೊಮಾ|ಪದವಿ|ಬಿ\.?ಇ", re.I)
INST_RX = re.compile(r"college|university|institute|institution|school|vidyalaya|polytechnic|academy|\bIIT\b|\bNIT\b|\bIIIT\b|\bVTU\b|mahavidyalaya|"
                     r"vishwavidyalaya|board|campus|विश्वविद्यालय|महाविद्यालय|कॉलेज|संस्थान|ವಿಶ್ವವಿದ್ಯಾಲಯ|ಕಾಲೇಜು", re.I)
SCORE_RX = re.compile(r"(?:CGPA|GPA|SGPA|CPI)\s*[:\-]?\s*\d+(?:\.\d+)?(?:\s*/\s*10)?|\d+(?:\.\d+)?\s*(?:CGPA|GPA)|\d{2}(?:\.\d+)?\s*%", re.I)
ROLE_WORDS = re.compile(r"intern|engineer|developer|analyst|manager|assistant|technician|associate|lead|consultant|teacher|trainee|executive|officer|"
                        r"designer|scientist|architect|administrator|specialist|coordinator|programmer|tester|support|representative|accountant|"
                        r"clerk|operator|supervisor|nurse|chemist|electrician|advocate|apprentice|fellow|freelancer|founder|co-founder|volunteer|"
                        r"head|director|research|tutor|instructor|agent|staff|helper|incharge|in-charge|इंजीनियर|डेवलपर|प्रशिक्षु|सहायक|ಇಂಜಿನಿಯರ್|ಡೆವಲಪರ್", re.I)
ORG_WORDS = re.compile(r"pvt|private|ltd|limited|llp|inc\b|corp|technologies|technology|solutions|labs?\b|systems|services|infotech|software|"
                       r"consulting|bank|hospital|foundation|company|industries|enterprises|group|studio|ventures|electricals|motors|"
                       r"pharma|chemicals|college|university|institute|ngo|startup|agency|associates|traders|clinic|council", re.I)
ISSUERS = ["Coursera", "NPTEL", "Udemy", "edX", "Google", "AWS", "Amazon Web Services", "Microsoft", "Cisco", "Oracle", "IBM", "Meta",
           "Infosys Springboard", "Infosys", "TCS iON", "NSDC", "Skill India", "Simplilearn", "Great Learning", "HackerRank", "LinkedIn Learning",
           "Kaggle", "DeepLearning.AI", "freeCodeCamp", "Salesforce", "Red Hat", "CompTIA", "ISC2", "EC-Council", "Tally", "NIELIT", "Swayam",
           "Udacity", "Datacamp", "DataCamp", "Postman", "MongoDB", "GitHub", "Wadhwani", "AICTE", "IIT Bombay", "IIT Madras", "Spoken Tutorial"]
LINK_KIND = [("github", r"github\.com"), ("linkedin", r"linkedin\.com"), ("kaggle", r"kaggle\.com"), ("leetcode", r"leetcode\.com"),
             ("hackerrank", r"hackerrank\.com"), ("behance", r"behance\.net"), ("dribbble", r"dribbble\.com"), ("codechef", r"codechef\.com"),
             ("medium", r"medium\.com"), ("certificate", r"coursera\.org/(verify|account)|credly\.com|nptel\.ac\.in|udemy\.com/certificate|"
                                                         r"cert|verify|credential|skillindia|learn\.microsoft\.com/.*/credentials"),
             ("demo", r"vercel\.app|netlify\.app|herokuapp\.com|github\.io|onrender\.com|streamlit\.app|pages\.dev|web\.app|firebaseapp\.com")]


# ---------- text extraction ----------
def _norm(s: str) -> str:
    s = unicodedata.normalize("NFKC", s or "")
    s = re.sub(r"\(cid:\d+\)", " ", s)
    s = re.sub(r"[\uf0b7\uf0a7\uf076\uf0d8\uf0fc]", "\u2022", s)              # Symbol and Wingdings bullets
    s = re.sub(r"[\ue000-\uf8ff\u200b\ufeff]", " ", s)             # icon fonts, replacement chars, zero width spaces
    s = re.sub(r"[\U0001F300-\U0001FAFF\u2600-\u27bf\u2b50\u2b06\u2b07\u2934\u2935]", lambda m: m.group(0) if m.group(0) in BULLET else " ", s)
    s = s.replace("\u00a0", " ").replace("\t", " ")
    s = re.sub(r"\u093f([\u0915-\u0939\u0958-\u095f])", "\\1\u093f", s)   # PDF text puts the i-matra before its consonant
    s = s.replace("\x00", "\ufffd")
    return "\n".join(re.sub(r" {2,}", " ", re.sub(r"\s*\(\s*\)", "", l)).rstrip() for l in s.splitlines())


def _kind(raw: bytes, filename: str = "", mime: str = "") -> str:
    f = (filename or "").lower()
    if raw[:5] == b"%PDF-":
        return "pdf"
    if raw[:2] == b"PK" and (f.endswith(".docx") or b"word/" in raw[:4000] or "word" in mime):
        return "docx"
    if raw[:3] == b"\xff\xd8\xff":
        return "jpeg"
    if raw[:8] == b"\x89PNG\r\n\x1a\n":
        return "png"
    if raw[:4] in (b"RIFF",) and raw[8:12] == b"WEBP":
        return "webp"
    return "text"


def _lines_from_words(words, gap_join=14):
    """Words (dicts with x0, x1, top, bottom) -> text lines in reading order. Wide gaps inside a line become ' | '."""
    if not words:
        return []
    words = sorted(words, key=lambda w: (round(w["top"]), w["x0"]))
    rows, cur, top = [], [], None
    for w in sorted(words, key=lambda w: w["top"]):
        h = max(4.0, w["bottom"] - w["top"])
        if cur and abs(w["top"] - top) > h * .45:
            rows.append(cur)
            cur = []
        if not cur:
            top = w["top"]
        cur.append(w)
    if cur:
        rows.append(cur)
    out, prev_bottom, prev_h, prev_cells = [], None, None, None
    for r in rows:
        r.sort(key=lambda w: w["x0"])
        h = max(4.0, sum(w["bottom"] - w["top"] for w in r) / len(r))
        if prev_bottom is not None and r[0]["top"] - prev_bottom > max(h, prev_h) * 1.15:
            out.append("")
            prev_cells = None
        cells, last = [], None
        for w in r:
            if last is not None:
                gap = w["x0"] - last["x1"]
                if gap > max(gap_join, h * 1.6):
                    cells.append([w["x0"], w["text"]])
                else:
                    cells[-1][1] += (" " if gap > .8 else "") + w["text"]
            else:
                cells.append([w["x0"], w["text"]])
            last = w
        merged = _merge_wrapped(prev_cells, cells) if prev_cells else None
        if merged:
            out[-1] = " | ".join(c[1] for c in merged)
            prev_cells = None
        else:
            out.append(" | ".join(c[1] for c in cells))
            prev_cells = cells
        prev_bottom, prev_h = max(w["bottom"] for w in r), h
    return out


def _merge_wrapped(a, b):
    """A strip of cells whose texts wrapped onto a second line (contact strips in designed templates):
    '+91 98290 | Jaipur, | github.com/vikram-' over '77123 | Rajasthan | clouds'. Joined cell by cell, by x position."""
    if len(a) < 3 or len(b) < 3:
        return None
    pairs = []
    for j, y in enumerate(b):   # an icon before a cell's first line shifts it right a little
        near = [i for i, x in enumerate(a) if -3 <= x[0] - y[0] <= 18]
        if near:
            pairs.append((min(near, key=lambda i: abs(a[i][0] - y[0])), j))
    if len(pairs) < 2:
        return None
    if not any(re.search(r"[,\-/\d]$", a[i][1]) and re.match(r"[a-z0-9]", b[j][1]) for i, j in pairs):
        return None
    out = [list(c) for c in a]
    used = set()
    for i, j in pairs:
        sep = "" if out[i][1].endswith(("-", "/")) else " "
        out[i][1] = out[i][1] + sep + b[j][1]
        used.add(j)
    out += [list(c) for j, c in enumerate(b) if j not in used]
    return sorted(out, key=lambda c: c[0])


def _split_columns(words, x0, x1, depth=0):
    """Reading order for one region: find a vertical gutter that splits words into two real columns (each with enough
    text, lines not row-aligned like a table). Full-width lines that cross the gutter stay in place."""
    n = len(words)
    if depth > 2 or n < 40:
        return _lines_from_words(words)
    W = x1 - x0
    lo, hi = int(x0 + .12 * W), int(x0 + .88 * W)
    cover = [0] * (int(x1) + 2)
    for w in words:
        for x in range(max(int(w["x0"]), 0), min(int(w["x1"]) + 1, len(cover))):
            cover[x] += 1
    tol = 1 + int(.02 * n)
    best = None
    x = lo
    while x < hi:
        if cover[x] <= tol:
            s = x
            while x < hi and cover[x] <= tol:
                x += 1
            mid = (s + x) / 2
            width = x - s
            left = [w for w in words if w["x1"] <= mid]
            right = [w for w in words if w["x0"] >= mid]
            if width >= 6 and min(len(left), len(right)) >= max(15, .12 * n):
                if best is None or width > best[0]:
                    best = (width, mid, left, right)
        x += 1
    if not best:
        return _lines_from_words(words)
    _, mid, left, right = best
    # table check: in a table, left cells and right cells sit on the same baselines
    ltops = sorted({round(w["top"]) for w in left})
    rtops = sorted({round(w["top"]) for w in right})
    small, big = (ltops, rtops) if len(ltops) <= len(rtops) else (rtops, ltops)
    aligned = sum(1 for t in small if any(abs(t - u) <= 1.5 for u in big))
    if small and aligned / len(small) > .7 and len(small) >= .6 * len(big):
        return _lines_from_words(words)
    crossing = [w for w in words if w["x0"] < mid < w["x1"]]
    if not crossing:
        return _split_columns(left, x0, mid, depth + 1) + [""] + _split_columns(right, mid, x1, depth + 1)
    # bands: full-width lines (crossing words' rows) cut the page into vertical segments
    bands = sorted({(round(w["top"]), round(w["bottom"])) for w in crossing})
    out, used = [], set()
    ext = set(bands)
    for _ in range(3):   # a wrapped second line of a full-width strip sits right under it, with words on both sides
        for w in words:
            t, b = round(w["top"]), round(w["bottom"])
            if (t, b) in ext:
                continue
            if any(0 <= t - bb < 4 or 0 <= tt - b < 4 for tt, bb in ext):
                row = sorted([x for x in words if abs(x["top"] - w["top"]) < 2], key=lambda x: x["x0"])
                gaps = [q["x0"] - p_["x1"] for p_, q in zip(row, row[1:])]
                if (any(x["x1"] <= mid for x in row) and any(x["x0"] >= mid for x in row)) or (len(row) >= 3 and gaps and max(gaps) > 15):
                    ext.add((t, b))
    bands = sorted(ext)
    cuts = []
    for t, b in bands:   # neighbouring full-width rows form one band (a contact strip that wrapped onto two lines)
        if cuts and t - cuts[-1][1] < 6:
            cuts[-1] = (cuts[-1][0], max(cuts[-1][1], b))
        else:
            cuts.append((t, b))
    y = -1e9
    segs = []
    for t, b in cuts:
        segs.append(("cols", y, t - .5))
        segs.append(("full", t - .5, b + .5))
        y = b + .5
    segs.append(("cols", y, 1e9))
    for kind, a, b in segs:
        ws = [w for w in words if a <= (w["top"] + w["bottom"]) / 2 < b and id(w) not in used]
        for w in ws:
            used.add(id(w))
        if not ws:
            continue
        if kind == "full":
            out += _lines_from_words(ws)
        else:
            lw = [w for w in ws if w["x1"] <= mid]
            rw = [w for w in ws if w["x0"] >= mid]
            mw = [w for w in ws if w not in lw and w not in rw]
            out += _split_columns(lw + mw, x0, mid, depth + 1) + [""] + _split_columns(rw, mid, x1, depth + 1)
    return out


def _pdf_layout(raw: bytes, max_pages=8) -> tuple[str, int]:
    import pdfplumber
    pages_out = []
    with pdfplumber.open(io.BytesIO(raw)) as pdf:
        n = len(pdf.pages)
        for page in pdf.pages[:max_pages]:
            tables = []
            try:
                tables = [t for t in page.find_tables() if len(t.rows) >= 2 and len(t.rows[0].cells) >= 2]
            except Exception:
                tables = []
            words = page.extract_words(x_tolerance=1.5, y_tolerance=2.5, keep_blank_chars=False, use_text_flow=False)
            words = [w for w in words if _norm(w["text"]).strip()]
            for w in words:
                w["text"] = _norm(w["text"]).strip()
            blocks = []   # (top, lines)
            rest = words
            for t in tables:
                x0, top, x1, bottom = t.bbox
                inside = [w for w in rest if x0 - 1 <= w["x0"] and w["x1"] <= x1 + 1 and top - 1 <= w["top"] and w["bottom"] <= bottom + 1]
                if not inside:
                    continue
                ids = {id(w) for w in inside}
                rest = [w for w in rest if id(w) not in ids]
                lines = []
                for row in t.rows:
                    cells = []
                    for cb in row.cells:
                        if not cb:
                            continue
                        cw = [w for w in inside if cb[0] - 1 <= (w["x0"] + w["x1"]) / 2 <= cb[2] + 1 and cb[1] - 1 <= (w["top"] + w["bottom"]) / 2 <= cb[3] + 1]
                        txt = " ".join(l for l in _lines_from_words(cw) if l)
                        if txt:
                            cells.append(txt)
                    if cells:
                        lines.append(" | ".join(cells))
                blocks.append((top, lines + [""]))
            if blocks:   # text above, between and below tables keeps its place
                pieces = []
                edges = sorted(b[0] for b in blocks)
                prev = -1e9
                for (top, lines) in sorted(blocks):
                    seg = [w for w in rest if prev <= w["top"] < top]
                    pieces += _split_columns(seg, 0, float(page.width)) + lines
                    tb = next(t.bbox[3] for t in tables if abs(t.bbox[1] - top) < .01)
                    prev = tb
                pieces += _split_columns([w for w in rest if w["top"] >= prev], 0, float(page.width))
                pages_out.append("\n".join(pieces))
            else:
                pages_out.append("\n".join(_split_columns(rest, 0, float(page.width))))
    return "\n\n".join(pages_out), n


def _pdf_plain(raw: bytes) -> tuple[str, int]:
    from pypdf import PdfReader
    r = PdfReader(io.BytesIO(raw))
    return "\n".join((p.extract_text() or "") for p in r.pages[:8]), len(r.pages)


def _docx_text(raw: bytes) -> str:
    import docx
    from docx.oxml.ns import qn
    d = docx.Document(io.BytesIO(raw))
    out = []

    def para(p):
        t = "".join(x.text or "" for x in p.iter(qn("w:t")))
        if not t.strip():
            return ""
        pr = p.find(qn("w:pPr"))
        listy = pr is not None and (pr.find(qn("w:numPr")) is not None or
                                    any("List" in (s.get(qn("w:val")) or "") for s in pr.iter(qn("w:pStyle"))))
        return ("\u2022 " if listy else "") + t

    try:   # header first: contact lines often live there
        for s in d.sections[:1]:
            for p in s.header.paragraphs:
                if p.text.strip():
                    out.append(p.text)
    except Exception:
        pass

    def walk(el):
        for ch in el.iterchildren():
            tag = ch.tag.split("}")[-1]
            if tag == "p":
                boxes = list(ch.iter(qn("w:txbxContent")))
                if boxes:
                    for b in boxes:
                        walk(b)
                    continue
                t = para(ch)
                out.append(t)
            elif tag == "tbl":
                for row in ch.iter(qn("w:tr")):
                    cells = [c for c in row.iterchildren() if c.tag.split("}")[-1] == "tc"]
                    paras = [[para(p) for p in c.iter(qn("w:p"))] for c in cells]
                    if any(sum(1 for x in ps if x.strip()) > 2 for ps in paras):   # layout table: each cell is a column
                        for ps in paras:
                            out.extend(x for x in ps if x.strip())
                            out.append("")
                    else:
                        cells_t = [" ".join(x for x in ps if x.strip()) for ps in paras]
                        cells_t = [c for c in cells_t if c.strip()]
                        if cells_t:
                            out.append(" | ".join(cells_t))
                out.append("")
            elif tag in ("sdt", "sdtContent", "customXml"):
                walk(ch)
    walk(d.element.body)
    return "\n".join(out)


def _quality(text: str) -> dict:
    words = re.findall(r"[^\W\d_]{2,}", text)
    junk = len(re.findall(r"\(cid:\d+\)|\ufffd", text))
    single = sum(1 for l in text.splitlines() if len(l.strip()) == 1)
    lines = [l for l in text.splitlines() if l.strip()]
    poor = len(words) < 60 or junk > 20 or (lines and single / len(lines) > .3)
    return {"words": len(words), "junk": junk, "poor": bool(poor)}


VISION_PROMPT = ("Transcribe this resume exactly, in natural reading order. If the page has columns or a sidebar, write one column "
                 "fully, then the next. Keep every section heading on its own line, one bullet per line starting with '- ', keep all "
                 "dates, names, links, emails and phone numbers exactly as written, in the original language. Do not summarise or add "
                 "anything. Return JSON {\"text\": \"...\"}.")


def extract_text(raw: bytes, filename: str = "", mime: str = "") -> dict:
    """Any resume file -> {"text", "method", "pages", "quality", "warnings"}."""
    kind = _kind(raw, filename, mime)
    warnings, pages, method, text = [], 1, kind, ""
    if kind == "pdf":
        try:
            text, pages = _pdf_layout(raw)
            method = "pdf-layout"
        except Exception:
            text = ""
        q = _quality(_norm(text))
        if q["poor"]:
            try:
                t2, pages = _pdf_plain(raw)
                if _quality(_norm(t2))["words"] > q["words"] * 1.3:
                    text, method = t2, "pdf-text"
            except Exception:
                pass
    elif kind == "docx":
        text = _docx_text(raw)
    elif kind == "text":
        for enc in ("utf-8", "utf-16", "latin-1"):
            try:
                text = raw.decode(enc)
                break
            except Exception:
                continue
    text = _norm(text)
    q = _quality(text)
    if kind in ("jpeg", "png", "webp") or (kind == "pdf" and q["poor"]):
        mt = {"pdf": "application/pdf", "jpeg": "image/jpeg", "png": "image/png", "webp": "image/webp"}[kind]
        out = llm.read_document(base64.b64encode(raw).decode(), mt, VISION_PROMPT) if config.llm_ready() else None
        vt = (out or {}).get("text") if isinstance(out, dict) else None
        if vt and _quality(_norm(vt))["words"] > q["words"]:
            text, method = _norm(vt), "vision"
            q = _quality(text)
        elif kind in ("jpeg", "png", "webp"):
            warnings.append("photo_needs_online")
        else:
            warnings.append("scanned_pdf")
    if q["poor"] and "scanned_pdf" not in warnings and "photo_needs_online" not in warnings:
        warnings.append("little_text")
    return {"text": text, "method": method, "pages": pages, "quality": q, "warnings": warnings}


# ---------- structure ----------
@lru_cache
def _alias_rx():
    """[(compiled regex, alias, [skill ids])] longest aliases first, so 'react native' wins over 'react'."""
    m = {}
    for sid, s in data.skills().items():
        for name in [s["name"], *s["aliases"]]:
            n = name.strip().lower()
            if len(n) >= 2:
                m.setdefault(n, set()).add(sid)
    for sid, names in EXTRA.items():
        if sid in data.skills():
            for n in names:
                m.setdefault(n.lower(), set()).add(sid)
    out = []
    for n in sorted(m, key=len, reverse=True):
        pre = r"(?<![A-Za-z0-9.+#])" if n[0].isalnum() else r"(?<![A-Za-z0-9])"
        post = r"(?![A-Za-z0-9+#])" if not n.endswith((".js", "js")) else r"(?![A-Za-z0-9])"
        out.append((re.compile(pre + re.escape(n) + post, re.I), n, sorted(m[n])))
    return out


def _matches(text: str, strict: bool = False):
    """[(skill id, alias, start, end)] in a piece of text (links and emails blanked first, same length).
    strict: in running sentences generic words (GENERIC) do not count."""
    t = URL_RX.sub(lambda m: " " * len(m.group(0)), EMAIL_RX.sub(lambda m: " " * len(m.group(0)), text or ""))
    found, taken = [], []
    for rx, alias, sids in _alias_rx():
        if strict and alias in GENERIC:
            continue
        for m in rx.finditer(t):
            if any(a <= m.start() < b or a < m.end() <= b for a, b in taken):
                continue
            taken.append((m.start(), m.end()))
            for s in sids:
                found.append((s, alias, m.start(), m.end()))
    return found


PATTERNS = [(re.compile(r"\bfix(?:ed|ing|es)?\s+(?:\d+\+?\s+)?(?:\w+\s+){0,2}(?:bugs?|defects?|issues)\b", re.I), "S07")]


def skill_ids_in(text: str, strict: bool = False) -> list[tuple[str, str]]:
    """[(skill id, alias)] mentioned in a piece of text."""
    out = [(s, a) for s, a, _x, _y in _matches(text, strict)]
    for rx, sid in PATTERNS:
        m = rx.search(text or "")
        if m and sid in data.skills():
            out.append((sid, m.group(0).lower()))
    return out


def _header(line: str):
    """(section, rest of the line) when the line is a section heading, else None."""
    s = BULLET_RX.sub("", line).strip()
    s = re.sub(r"^[\W_]+|[\s:\-_|.]+$", "", s, flags=re.U) if not re.match(r"^[\u0900-\u0dff]", s) else s.strip(" :-|")
    if not s or len(s) > 60:
        return None
    head, rest = s, ""
    if ":" in s:
        head, rest = s.split(":", 1)
        head = head.strip()
    parts = [p.strip() for p in re.split(r"\s*[/|]\s*", head) if p.strip()] or [head]
    for sec, rx in _SEC_RX.items():
        if any(rx.fullmatch(p) for p in parts):
            if rest.strip() or len(head.split()) <= 6:
                return sec, rest.strip()
    return None


def _sections(lines):
    secs = [("top", [])]
    for l in lines:
        h = _header(l) if l.strip() else None
        if h and not (h[0] == "languages" and secs[-1][0] == "skills" and h[1]):   # "Languages: Python, Java" inside skills stays in skills
            secs.append((h[0], [h[1]] if h[1] else []))
        else:
            secs[-1][1].append(l)
    merged = {}
    for k, ls in secs:
        merged.setdefault(k, []).extend(ls + [""])
    return secs, merged


def _is_bullet(l):
    return bool(BULLET_RX.match(l)) and not re.match(r"^\s*\d{1,2}[/.-]\d{4}", l)


def _clean(l):
    return BULLET_RX.sub("", l).strip(" |:-\u2013")


def _ym(s):
    s = s.strip().lower()
    if re.match(r"present|current|now|till|ongoing|today|date", s):
        d = _dt.date.today()
        return d.year, d.month
    m = re.search(MONTH, s, re.I)
    y = re.search(r"(\d{2,4})\s*$", s)
    if not y:
        return None
    yr = int(y.group(1))
    yr = yr + 2000 if yr < 100 else yr
    mo = 1
    if m:
        mo = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"].index(m.group(0)[:3].lower()) + 1
    else:
        mm = re.match(r"(\d{1,2})[/.-]\d{4}", s)
        if mm:
            mo = max(1, min(12, int(mm.group(1))))
    return yr, mo


def _range(text):
    m = RANGE_RX.search(text or "")
    if not m:
        return None
    a, b = _ym(m.group(1)), _ym(m.group(2))
    months = (b[0] - a[0]) * 12 + (b[1] - a[1]) + 1 if a and b else None
    return {"text": m.group(0).strip(), "months": max(1, months) if months and months < 600 else None}


def _blocks(lines, starter):
    """Split section lines into entries. starter(line, block) -> True when the line opens a new entry."""
    blocks, cur = [], []
    for l in lines:
        if not l.strip():
            if cur and any(_is_bullet(x) for x in cur):
                blocks.append(cur)
                cur = []
            continue
        if cur and starter(l, cur):
            blocks.append(cur)
            cur = []
        cur.append(l)
    if cur:
        blocks.append(cur)
    return [b for b in blocks if any(x.strip() for x in b)]


def _split_head(h):
    parts = [p.strip(" ,|-\u2013") for p in re.split(r"\s+\|\s+|\s+(?:-|\u2013|\u2014)\s+|\s+at\s+|\s+@\s+|,\s+|\s{3,}|\t", h) if p.strip(" ,|-\u2013")]
    return parts


def _experience(lines):
    def starter(l, cur):
        if _is_bullet(l):
            return False
        has_b = any(_is_bullet(x) for x in cur)
        if has_b:
            return True
        if _range(l) and any(_range(x) for x in cur):
            return True
        return False
    out = []
    for b in _blocks(lines, starter):
        heads = [x for x in b if not _is_bullet(x)]
        bullets = [_clean(x) for x in b if _is_bullet(x)]
        if not bullets and len(heads) > 2:   # no bullet marks: first lines are the header, the rest is the description
            k = 2 if not _range(heads[0]) or _range(heads[1]) else 1
            if len(heads) > 2 and _range(heads[2]) and not any(_range(h) for h in heads[:2]):
                k = 3
            heads, bullets = heads[:k], [_clean(x) for x in heads[k:]]
        htxt = " | ".join(heads)
        rg = _range(htxt) or _range(" ".join(b))
        clean = [RANGE_RX.sub("", h) for h in heads]
        parts = [p for h in clean for p in _split_head(h)]
        parts = [p for p in parts if not re.fullmatch(r"(remote|hybrid|on-?site|full[- ]time|part[- ]time|internship)", p, re.I)
                 and not re.fullmatch(r"[A-Z][a-z]+(?:,\s*[A-Z][a-z]+)?", p) or ROLE_WORDS.search(p) or ORG_WORDS.search(p)]
        role = next((p for p in parts if ROLE_WORDS.search(p) and not ORG_WORDS.search(p)), None) or next((p for p in parts if ROLE_WORDS.search(p)), None)
        org = next((p for p in parts if p != role and ORG_WORDS.search(p)), None)
        if not org:
            rest = [p for p in parts if p != role and not re.fullmatch(r"[A-Z][a-z]+", p) and len(p) > 2]
            org = rest[0] if rest else None
        if not role and parts:
            role = parts[0] if parts[0] != org else None
        if not (role or org):
            continue
        out.append({"role": (role or "")[:80], "org": (org or "")[:80], "dates": rg["text"] if rg else "", "months": rg["months"] if rg else None,
                    "bullets": [x for x in bullets if x][:8]})
    return out


def _projects(lines):
    def starter(l, cur):
        if _is_bullet(l):
            return False
        if re.match(r"^\s*(tech|stack|tools|technologies|built with|links?|github|live|demo)\s*[:\-]", l, re.I):
            return False
        if URL_RX.fullmatch(l.strip()) or re.match(r"^\s*(?:(?:github|live|demo|code|link)\s*:?\s*)?(?:https?://|www\.|github\.com)", l, re.I):
            return False
        if any(_is_bullet(x) for x in cur):
            return True
        dated = bool(_range(l) or re.search(r"(?:\||,|\(|\s{2})\s*(?:" + MONTH + r"\.?\s*)?(?:19|20)\d{2}\)?\s*$", l, re.I))
        if dated and len(cur) >= 2:
            return True
        return len(cur) >= 2 and len(l) < 80 and cur[-1].rstrip().endswith(".") and not l.rstrip().endswith(".")
    out = []
    for b in _blocks(lines, starter):
        heads = [x for x in b if not _is_bullet(x)]
        bullets = [_clean(x) for x in b if _is_bullet(x)]
        if not heads:
            heads, bullets = [bullets[0]], bullets[1:]
        title_line = heads[0]
        links = []
        for x in b:
            for u in URL_RX.findall(x):
                links.append(u.rstrip(".,)"))
        title = re.sub(r"(?:https?://|www\.)\S+|\S+\.\S+/\S*", "", title_line)
        title = RANGE_RX.sub("", title)
        title = re.split(r"\s+\|\s+|\s+(?:tech|stack|tools|built with)\s*[:\-]|\s+\((?=[^)]*,)", title, flags=re.I)[0]
        title = re.sub(r"\b(?:github|live|demo|link|code)\s*[:\-]?\s*$", "", title, flags=re.I)
        title = YEAR_RX.sub("", re.sub(MONTH + r"\.?\s*", "", title, flags=re.I)) if re.search(r"\d{4}\s*$", title) else title
        title = title.strip(" |:-\u2013,()")
        if ": " in title:
            a_, b_ = title.split(": ", 1)
            if len(a_.split()) >= 2 and (b_.rstrip().endswith(".") or len(b_.split()) > 8):
                heads = heads[:1] + [b_] + heads[1:]
                title = a_
        stack = []
        for x in b:
            m = re.search(r"(?:tech(?:nologies)?(?: used)?|stack|tools(?: used)?|built with)\s*[:\-]\s*(.+)$", x, re.I)
            if m:
                stack += [s.strip(" .") for s in re.split(r"[,/|;]|\band\b", m.group(1)) if s.strip(" .")]
        pm = re.search(r"\(([^)]*,[^)]*)\)", title_line)
        if pm:
            stack += [s.strip() for s in pm.group(1).split(",") if s.strip()]
        if not stack:
            stack = sorted({a for s, a in skill_ids_in(" ".join(b), strict=True)}, key=str.lower)
        desc = [x for x in heads[1:] if not re.match(r"^\s*(tech|stack|tools|technologies|built with|links?)\s*[:\-]", x, re.I) and not URL_RX.fullmatch(x.strip())]
        if not title:
            continue
        out.append({"title": title[:100], "links": sorted(set(links))[:4], "stack": stack[:10],
                    "bullets": ([_clean(d) for d in desc] + bullets)[:8]})
    return out


def _education(lines):
    out = []
    cur = None
    for l in lines:
        if not l.strip():
            continue
        c = _clean(l)
        if DEGREE_RX.search(c) and not (cur and not cur["degree"]):
            if cur:
                out.append(cur)
            cur = {"degree": "", "institution": "", "year": "", "score": ""}
        if cur is None:
            cur = {"degree": "", "institution": "", "year": "", "score": ""}
        for p in [p for p in re.split(r"\s+\|\s+|,\s+(?=[A-Z])|\s+(?:-|\u2013)\s+", c) if p.strip()]:
            if DEGREE_RX.search(p) and not cur["degree"]:
                cur["degree"] = SCORE_RX.sub("", YEAR_RX.sub("", RANGE_RX.sub("", p))).strip(" ,|-()")
            elif INST_RX.search(p) and not cur["institution"]:
                cur["institution"] = SCORE_RX.sub("", RANGE_RX.sub("", p)).strip(" ,|-()")
        ys = YEAR_RX.findall(c)
        if ys:
            cur["year"] = ys[-1]
        sc = SCORE_RX.search(c)
        if sc and not cur["score"]:
            cur["score"] = sc.group(0).strip()
    if cur and (cur["degree"] or cur["institution"]):
        out.append(cur)
    for e in out:
        for k in ("degree", "institution"):
            e[k] = re.sub(r"\(\s*(?:expected|pursuing)?\s*\)?\s*$|\(\s*\)", "", e[k], flags=re.I).strip(" ,|-(")
    return [e for e in out if e["degree"] or e["institution"]]


def _certs(lines):
    out = []
    for l in lines:
        if not l.strip():
            continue
        c = _clean(l)
        cont = re.match(r"^(credential|certificate|cert|license)?\s*(id|no\.?|number|#)\s*[:#-]|^(verify|verification|link|url)\b", c, re.I) or URL_RX.fullmatch(c)
        if not cont and out and not out[-1]["issuer"] and any(re.fullmatch(re.escape(i), c, re.I) for i in ISSUERS):
            out[-1]["issuer"] = c
            continue
        if cont and out:
            e = out[-1]
        else:
            e = {"name": "", "issuer": "", "id": "", "verify_link": ""}
            out.append(e)
        um = URL_RX.search(c)
        if um and not e["verify_link"]:
            e["verify_link"] = um.group(0).rstrip(".,)")
        im = re.search(r"(?:credential|certificate|cert|license)?\s*(?:id|no\.?|number|#)\s*[:#-]\s*([A-Za-z0-9][A-Za-z0-9-]{4,})", c, re.I)
        if im and not e["id"]:
            e["id"] = im.group(1)
        if not cont:
            name = URL_RX.sub("", c)
            name = re.sub(r"(?:credential|certificate|cert|license)?\s*(?:id|no\.?|number|#)\s*[:#-]\s*[A-Za-z0-9-]+", "", name, flags=re.I)
            name = re.sub(r"\(\s*(?:19|20)\d{2}\s*\)", "", name).strip(" ,|-")
            parts = [x.strip() for x in re.split(r",\s+|\s+\|\s+|\s+-\s+", name) if x.strip()]
            iss = ""
            if len(parts) >= 2 and (any(re.fullmatch(re.escape(i), parts[-1], re.I) for i in ISSUERS)
                                    or re.search(r"association|council|institute|academy|university|foundation|board|society", parts[-1], re.I)):
                iss = parts[-1]
                name = name[:name.rfind(parts[-1])].strip(" ,|-")
            iss = iss or next((i for i in sorted(ISSUERS, key=len, reverse=True) if re.search(r"(?<![A-Za-z])" + re.escape(i) + r"(?![A-Za-z])", name, re.I)), "")
            bm = re.search(r"\b(?:by|from|issued by|via)\s+([A-Z][\w.&]*(?:\s+[A-Z][\w.&]*){0,3})", name)
            e["issuer"] = iss or (bm.group(1) if bm else "")
            name = re.sub(r"\s*(?:\||-|\u2013|,)?\s*(?:issued by|by|from|via)\s+" + re.escape(e["issuer"]) + r".*$", "", name, flags=re.I) if e["issuer"] else name
            name = YEAR_RX.sub("", RANGE_RX.sub("", name)).strip(" |:-\u2013,()")
            e["name"] = name[:120]
    return [e for e in out if e["name"]]


def _links(text):
    t = EMAIL_RX.sub(" ", text)
    seen, out = set(), []
    for u in URL_RX.findall(t):
        u = u.rstrip(".,)")
        if re.fullmatch(r"(?:[a-z0-9-]+\.)+(?:js|py|net|io)", u, re.I) and not re.search(r"\.(?:com|in|dev|app|me|org|ai|co)\b|/", u, re.I):
            if not re.search(r"behance\.net", u, re.I):
                continue   # node.js, socket.io, asp.net are skills, not links
        if not re.match(r"https?://|www\.", u, re.I) and "/" not in u and re.search(r"[A-Z]", u):
            continue   # "Vaakya.ai" in a title is a product name
        key = re.sub(r"^(https?://)?(www\.)?", "", u.lower()).rstrip("/")
        if key in seen or len(key) < 5:
            continue
        seen.add(key)
        kind = next((k for k, rx in LINK_KIND if re.search(rx, key)), "portfolio" if "/" not in key or key.count("/") <= 1 else "other")
        out.append({"kind": kind, "url": u if u.startswith("http") else "https://" + u})
    return out


def _languages(sec_lines, text):
    pool = " ".join(sec_lines) if any(l.strip() for l in sec_lines) else ""
    if not pool:
        m = re.search(r"(?:languages?(?: known| spoken)?|भाषाएँ|भाषा|ಭಾಷೆಗಳು)\s*[:\-]\s*([^\n]+)", text, re.I)
        pool = m.group(1) if m else ""
    found = []
    for name in SPOKEN:
        if re.search(r"(?<![A-Za-z])" + name + r"(?![A-Za-z])", pool, re.I):
            found.append({"Bangla": "Bengali", "Oriya": "Odia", "Mandarin": "Chinese"}.get(name, name))
    for k, v in SPOKEN_NATIVE.items():
        if k in pool:
            found.append(v)
    for rx, v in NATIVE_FUZZY:   # PDF text of Indic scripts can lose a conjunct glyph
        if re.search(rx, pool):
            found.append(v)
    return list(dict.fromkeys(found))


def _contact(lines, text):
    em = EMAIL_RX.search(text)
    ph = PHONE_RX.search(text)
    name = ""
    for l in lines[:12]:
        c = _clean(l)
        c = re.split(r"\s+\|\s+", c)[0].strip()
        if not c or _header(c) or EMAIL_RX.search(c) or re.search(r"\d", c) or URL_RX.search(c):
            continue
        if re.fullmatch(r"(resume|curriculum vitae|cv|bio[- ]?data|रिज्यूमे|बायोडाटा|ಸ್ವವಿವರ)", c, re.I):
            continue
        toks = c.split()
        if 1 < len(toks) <= 4 and not ROLE_WORDS.search(c) and all(re.match(r"^[A-Za-z\u0900-\u0dff][A-Za-z.'\u0900-\u0dff-]*$", t) for t in toks):
            name = " ".join(t.capitalize() if t.isupper() and len(t) > 2 else t for t in toks)
            break
    loc = ""
    for l in lines[:15]:
        for p in re.split(r"\s+\|\s+|\s+\u2022\s+", l):
            p = p.strip()
            if re.fullmatch(r"[A-Z][a-zA-Z]+(?:\s[A-Z][a-zA-Z]+)?,\s*[A-Z][a-zA-Z]+(?:\s[A-Z][a-zA-Z]+)?(?:,\s*India)?", p) and not ROLE_WORDS.search(p):
                loc = p
                break
        if loc:
            break
    return {"name": name, "email": em.group(0) if em else "", "phone": re.sub(r"\s+", " ", ph.group(0)).strip() if ph else "", "location": loc}


def _headline(top_lines, name, summary):
    for l in top_lines[:10]:
        c = _clean(l)
        c2 = re.split(r"\s+\|\s+", c)[0]
        if not c2 or c2 == name or EMAIL_RX.search(c2) or PHONE_RX.search(c2) or URL_RX.search(c2) or _header(c2):
            continue
        if ROLE_WORDS.search(c2) or re.search(r"student|graduate|fresher|enthusiast|professional", c2, re.I):
            return c2[:120]
    if summary:
        h = re.split(r"(?<=[.!?:])\s", summary)[0]
        return h if len(h) <= 120 else h[:120].rsplit(" ", 1)[0]
    return ""


def _skill_list_tokens(lines):
    toks = []
    for l in lines:
        c = _clean(l)
        if not c:
            continue
        c = re.sub(r"^[^:]{2,40}:\s*", "", c)   # "Languages: Python, Java" -> "Python, Java"
        for t in re.split(r"\s*(?:,|;|\||\u2022|\u00b7|/(?!\w*\.js)|\s{2,})\s*", c):
            t = t.strip(" .-()")
            if t and len(t) <= 40:
                toks.append(t)
    return toks


def _explicit_near(seg):
    """A stated level that belongs to the skill named in seg: seg with the skill names removed must be short
    ("Advanced", "Expert in", "(basic)", "4/5", dots), else only a level in brackets counts."""
    rest = seg
    for _s, _a, a, b in sorted(_matches(seg), key=lambda x: -x[2]):
        rest = rest[:a] + " " + rest[b:]
    rest = re.sub(r"\s+", " ", rest).strip(" -:|,")
    if len(rest.split()) <= 3:
        return _explicit_level(rest)
    br = re.findall(r"\(([^)]{1,30})\)", rest)
    for x in br:
        lv = _explicit_level(x)
        if lv:
            return lv
    return None


def _explicit_level(seg):
    s = seg.lower()
    dots = sum(seg.count(c) for c in "\u25cf\u25a0\u2605"), sum(seg.count(c) for c in "\u25cb\u25a1\u2606")
    if sum(dots) >= 3:
        v = dots[0] / sum(dots) * 5
        return 4 if v >= 4.5 else 3 if v >= 3.5 else 2 if v >= 2.5 else 1
    m = re.search(r"(\d(?:\.\d)?)\s*/\s*(5|10)", s)
    if m:
        v = float(m.group(1)) / float(m.group(2)) * 5
        return 4 if v >= 4.5 else 3 if v >= 3.5 else 2 if v >= 2.5 else 1
    for rx, lv in EXPLICIT:
        if re.search(r"\b(?:" + rx + r")\b", s):
            return lv
    return None


def _years(seg):
    m = re.search(r"(\d+(?:\.\d+)?)\s*\+?\s*(?:years?|yrs?)", seg, re.I)
    return float(m.group(1)) if m else None


def infer_skills(merged, experience, projects, text):
    """Every skill mention -> claimed level 1..4, evidence lines, confidence."""
    by = {}

    def hit(sid, where, line, seg=None, months=None, ctx_kind="list"):
        e = by.setdefault(sid, {"ev": [], "kinds": set(), "explicit": None, "years": None, "months": 0, "lead": False, "build": False})
        seg = seg or line
        lv = _explicit_near(seg)
        if lv and (e["explicit"] is None or lv > e["explicit"]):
            e["explicit"] = lv
        y = _years(seg)
        if y and (e["years"] is None or y > e["years"]):
            e["years"] = y
        if months:
            e["months"] += months
        if ctx_kind in ("job", "project") and re.search(VERB_LEAD, line, re.I):
            e["lead"] = ctx_kind == "job" or e["lead"]
        if ctx_kind in ("job", "project") and re.search(VERB_BUILD, line, re.I):
            e["build"] = True
        e["kinds"].add(ctx_kind)
        if len(e["ev"]) < 4 and line.strip() and not any(line.strip()[:80] == x["line"][:80] for x in e["ev"]):
            e["ev"].append({"where": where, "line": line.strip()[:200]})

    def segs(line):
        cells = [c for c in line.split("|") if c.strip()]
        if 1 < len(cells) <= 4 and any(len(c.split()) <= 3 and _explicit_level(c) for c in cells):
            return [re.sub(r"\s*\|\s*", " ", line)]   # table row: "SQL | Advanced"
        return [s for s in re.split(r"\s*(?:,|;|\||(?<=[a-z)])\.\s+)\s*", line) if s.strip()]

    # skills sections: segment-level, so "SQL (Advanced), Python (basic)" gives each its own level
    for sec in ("skills", "summary", "top", "achievements", "certifications", "languages", "publications"):
        for l in merged.get(sec, []):
            if not l.strip():
                continue
            for sg in segs(_clean(l)):
                for sid, _a in skill_ids_in(sg, strict=sec not in ("skills", "languages")):
                    hit(sid, {"skills": "skills", "summary": "summary", "top": "summary", "certifications": "certification",
                              "languages": "skills"}.get(sec, sec), _clean(l), sg, ctx_kind="list" if sec in ("skills", "languages") else "mention")
    for e in experience:
        title = " at ".join(x for x in (e["role"], e["org"]) if x)
        for l in [e["role"]] + e["bullets"]:
            for sid, _a in skill_ids_in(l, strict=True):
                hit(sid, "experience: " + title, l, months=None, ctx_kind="job")
        for sid in {s for l in [e["role"]] + e["bullets"] for s, _ in skill_ids_in(l, strict=True)}:
            if e.get("months"):
                by[sid]["months"] += e["months"]
    for p in projects:
        for l in [p["title"]] + p["bullets"] + [", ".join(p["stack"])]:
            for sid, _a in skill_ids_in(l, strict=l != ", ".join(p["stack"])):
                hit(sid, "project: " + p["title"], l, ctx_kind="project")
    # anything else in the text (unrecognised sections)
    seen = set(by)
    for sec, ls in merged.items():
        if sec in ("skills", "summary", "top", "achievements", "certifications", "languages", "publications", "experience", "projects") or sec in NO_SKILL_SECTIONS:
            continue
        for l in ls:
            for sid, _a in skill_ids_in(l, strict=True):
                if sid not in seen:
                    hit(sid, sec, _clean(l), ctx_kind="mention")
    out = []
    for sid, e in by.items():
        k = e["kinds"]
        yrs = e["years"] or (e["months"] / 12 if e["months"] else None)
        if "job" in k:
            lv = 4 if (e["lead"] or (yrs and yrs >= 3)) else 3
        elif "project" in k:
            lv = 3 if e["build"] or len([x for x in e["ev"] if x["where"].startswith("project")]) >= 2 else 2
        else:
            lv = 2
        if yrs and yrs >= 1 and lv < 3:
            lv = 3
        if e["years"] and e["years"] >= 3:
            lv = 4
        inferred = lv
        if e["explicit"]:
            lv = e["explicit"]
        conf = .9 if e["explicit"] else .8 if len(k & {"job", "project"}) and len(k) >= 2 else .7 if k & {"job", "project"} else .5 if "list" in k else .4
        why = []
        if e["explicit"]:
            why.append(f"stated level: {LEVEL_NAMES[e['explicit']]}")
        if yrs:
            why.append(f"{round(yrs, 1)} years")
        if "job" in k:
            why.append("used in a job or internship")
        if "project" in k:
            why.append("used in a project")
        if e["lead"]:
            why.append("led or taught")
        if k <= {"list", "mention"}:
            why.append("listed only")
        s = data.skills()[sid]
        out.append({"skill_id": sid, "skill": s["name"], "category": s["category"], "claimed_level": int(lv), "inferred_level": inferred,
                    "confidence": conf, "years": round(yrs, 1) if yrs else None, "basis": why, "evidence": e["ev"][:3],
                    "line": e["ev"][0]["line"] if e["ev"] else s["name"], "listed_only": k <= {"list", "mention"}})
    order = {"job": 0, "project": 1}
    return sorted(out, key=lambda x: (-x["claimed_level"], -x["confidence"], x["skill"]))


def _unwrap(lines):
    """Join wrapped lines back: a line that starts in lower case continues the long line above it."""
    out = []
    for l in lines:
        s = l.strip()
        prev = out[-1].rstrip() if out else ""
        if prev and s and prev.endswith("-") and re.match(r"^[a-z0-9]", s) and not _is_bullet(l) and not prev.endswith(" -") \
                and " | " not in s and " | " not in prev and "@" not in s.split()[0]:
            out[-1] = prev + s   # "on-" + "premise", "badges/9f1c2e7a-" + "vikram-ccp"
            continue
        if prev and s and prev.endswith(",") and len(s) < 45 and not _is_bullet(l) and not _header(l) and not _header(prev):
            out[-1] = prev + " " + s
            continue
        if out and s and re.match(r"^[a-z(]", s) and not _is_bullet(l) and len(out[-1].strip()) > 45 and not _header(out[-1]) \
                and not URL_RX.match(s) and not re.search(r"[:|]$", out[-1].strip()):
            out[-1] = out[-1].rstrip() + " " + s
        else:
            out.append(l)
    return out


def parse_text(text: str, use_ai: bool = True) -> dict:
    text = _norm(text)[:30000]
    lines = _unwrap(text.splitlines())
    text = "\n".join(lines)
    secs, merged = _sections(lines)
    top = merged.get("top", [])
    contact = _contact([l for l in lines if l.strip()], text)
    summary = " ".join(_clean(l) for l in merged.get("summary", []) if l.strip())[:600]
    experience = _experience(merged.get("experience", []))
    projects = _projects(merged.get("projects", []))
    education = _education(merged.get("education", []))
    certs = _certs(merged.get("certifications", []))
    if not certs:
        try:
            from . import proof
            certs = [{"name": c[:120], "issuer": "", "id": "", "verify_link": ""} for c in proof.cert_mentions(text)[:6]]
        except Exception:
            certs = []
    links = _links(text)
    langs = _languages(merged.get("languages", []), text)
    skills = infer_skills(merged, experience, projects, text)
    known = {a for s in skills for a in [s["skill"].lower()]}
    other = []
    LEVEL_WORD = re.compile(r"(?i)(beginner|basic|basics|elementary|intermediate|advanced|expert|proficient|fluent|native|good|strong|working|familiar|"
                            r"novice|moderate|excellent|high|medium|low|\d(\.\d)?\s*/\s*\d+|[●○•◦★☆]+)")
    for t in _skill_list_tokens(merged.get("skills", [])):
        if not skill_ids_in(t) and t.lower() not in known and not re.fullmatch(r"[\d\W]+", t) and t not in other and len(other) < 30:
            if not any(re.fullmatch(n, t, re.I) for n in SPOKEN) and not LEVEL_WORD.fullmatch(t):
                other.append(t)
    flags = []
    listed = [s for s in skills if s["listed_only"]]
    if len(skills) >= 12 and len(listed) / max(1, len(skills)) >= .7:
        flags.append("many_listed_unused")
    if not experience and not projects:
        flags.append("no_projects_or_experience")
    out = {"contact": contact, "headline": _headline(top, contact["name"], summary), "summary": summary,
           "education": education, "experience": experience, "projects": projects, "skills": skills, "other_skills": other,
           "certifications": certs, "links": links, "languages": langs, "flags": flags, "via": "rules"}
    if use_ai and config.llm_ready():
        _ai_merge(out, text)
    return out


AI_PROMPT = ("You read resumes in English, Hindi, Kannada or mixed. Return JSON with keys: name, headline, education [{degree, institution, "
             "year, score}], experience [{role, org, dates, bullets}], projects [{title, links, stack, bullets}], certifications [{name, issuer, "
             "id, verify_link}], languages (spoken only), skills [{skill_id, evidence_line, claimed_level}]. claimed_level: 1 mentioned or "
             "basic, 2 coursework or working knowledge, 3 used in a real project or job, 4 expert, led or taught. Use ONLY these skill ids: ")


def _ai_merge(out, text):
    names = {sid: s["name"] for sid, s in data.skills().items()}
    ai = llm.complete_json(AI_PROMPT + json.dumps(names) + ". Quote evidence_line exactly from the resume.", text[:12000])
    if not isinstance(ai, dict):
        return
    out["via"] = "rules+ai"
    low = text.lower()
    for k in ("education", "experience", "projects", "certifications"):
        v = ai.get(k)
        if isinstance(v, list) and len(v) > len(out[k]):
            clean = []
            for e in v[:12]:
                if not isinstance(e, dict):
                    continue
                if k == "experience":
                    rg = _range(str(e.get("dates", "")))
                    clean.append({"role": str(e.get("role") or "")[:80], "org": str(e.get("org") or "")[:80], "dates": str(e.get("dates") or "")[:40],
                                  "months": rg["months"] if rg else None, "bullets": [str(b)[:200] for b in (e.get("bullets") or [])][:8]})
                elif k == "projects":
                    clean.append({"title": str(e.get("title") or "")[:100], "links": [str(x) for x in (e.get("links") or [])][:4],
                                  "stack": [str(x) for x in (e.get("stack") or [])][:10], "bullets": [str(b)[:200] for b in (e.get("bullets") or [])][:8]})
                elif k == "education":
                    clean.append({x: str(e.get(x) or "")[:120] for x in ("degree", "institution", "year", "score")})
                else:
                    clean.append({x: str(e.get(x) or "")[:160] for x in ("name", "issuer", "id", "verify_link")})
            out[k] = [c for c in clean if any(c.values())]
    if not out["headline"] and ai.get("headline"):
        out["headline"] = str(ai["headline"])[:120]
    if not out["contact"]["name"] and ai.get("name") and str(ai["name"]).lower() in low:
        out["contact"]["name"] = str(ai["name"])[:60]
    if isinstance(ai.get("languages"), list):
        for l in ai["languages"]:
            l = str(l).strip().title()
            if l in SPOKEN and l not in out["languages"]:
                out["languages"].append(l)
    have = {s["skill_id"] for s in out["skills"]}
    for c in ai.get("skills") or []:
        if not isinstance(c, dict):
            continue
        sid, line = c.get("skill_id"), str(c.get("evidence_line") or "")
        if sid in names and sid not in have and line and line.lower()[:40] in low:   # only skills the resume really says
            lv = max(1, min(4, int(c.get("claimed_level") or 2)))
            s = data.skills()[sid]
            out["skills"].append({"skill_id": sid, "skill": s["name"], "category": s["category"], "claimed_level": lv, "inferred_level": lv,
                                  "confidence": .6, "years": None, "basis": ["read by AI"], "evidence": [{"where": "ai", "line": line[:200]}],
                                  "line": line[:200], "listed_only": False})
            have.add(sid)


def parse_file(raw: bytes, filename: str = "", mime: str = "", use_ai: bool = True) -> dict:
    ex = extract_text(raw, filename, mime)
    out = parse_text(ex["text"], use_ai) if ex["text"].strip() else {
        "contact": {"name": "", "email": "", "phone": "", "location": ""}, "headline": "", "summary": "", "education": [], "experience": [],
        "projects": [], "skills": [], "other_skills": [], "certifications": [], "links": [], "languages": [], "flags": [], "via": "none"}
    out["meta"] = {k: ex[k] for k in ("method", "pages", "quality", "warnings")}
    out["text"] = ex["text"]
    return out


def verify_plan(parsed: dict, job_skills: dict | None = None) -> list:
    """How each part of the resume will be checked, shown on the review screen before saving."""
    from . import items
    have = {}
    for it in items.all_items().values():
        have.setdefault(it["skill_id"], set()).add(it["type"])
    rows = []
    for s in parsed.get("skills", []):
        kinds = have.get(s["skill_id"], set())
        doing = bool(kinds - {"mcq"})
        method = "test" if kinds else "interview"
        if s["category"] in ("Communication", "Business", "Support") or (s["claimed_level"] >= 3 and not doing):
            method = "test+interview" if kinds else "interview"
        rows.append({"what": "skill", "skill_id": s["skill_id"], "name": s["skill"], "method": method, "minutes": 3 if kinds else 8})
    for p in parsed.get("projects", []):
        gh = any("github.com" in l for l in p.get("links", []))
        rows.append({"what": "project", "name": p["title"], "method": "github+defense" if gh else "link+defense" if p.get("links") else "defense", "minutes": 5})
    for c in parsed.get("certifications", []):
        rows.append({"what": "certificate", "name": c["name"], "method": "issuer_link" if c.get("verify_link") else "upload", "minutes": 1})
    return rows
