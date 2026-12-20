"""Resume reading: accuracy on the varied corpus (fixtures/resumes, truth.json) and the rules behind it."""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import resume_accuracy as ra  # noqa: E402
from app import resume_parse as rp  # noqa: E402

FIX = Path(__file__).resolve().parent / "fixtures" / "resumes"
_run = []


def _report():
    if not _run:
        _run.append(ra.run(use_ai=False))
    return _run[0]


def _pr(per_kind, kind, field):
    tp, n_p, n_t = per_kind[kind][field]
    return (tp / n_p if n_p else 1.0), (tp / n_t if n_t else 1.0)


def test_corpus_is_varied():
    truth = json.loads((FIX / "truth.json").read_text(encoding="utf-8"))
    kinds = [t["kind"] for t in truth.values()]
    assert len(truth) >= 12 + 5
    assert {"text_pdf", "scanned_pdf", "photo", "docx", "text"} <= set(kinds)
    for f in truth:
        p = (FIX.parents[2].parent / f) if f.startswith("dist/") else (FIX / f)
        assert p.exists(), f


def test_text_pdf_skill_recall_and_fields():
    per_kind, cases = _report()
    rows = ra.table(per_kind)
    print("\n" + "\n".join(f"{k:12s} {f:15s} P={'-' if p is None else f'{p:.0%}'} R={'-' if r is None else f'{r:.0%}'} ({tp}/{n_p}/{n_t})"
                           for k, f, p, r, tp, n_p, n_t in rows))
    p, r = _pr(per_kind, "text_pdf", "skills")
    assert r >= .9 and p >= .85, (p, r)
    for field, need in [("name", .9), ("email", .95), ("phone", .85), ("education", .85), ("experience", .85), ("projects", .8),
                        ("certifications", .8), ("links", .85), ("languages", .85)]:
        p, r = _pr(per_kind, "text_pdf", field)
        assert r >= need and p >= .8, (field, p, r)
    for kind in ("docx", "text"):
        p, r = _pr(per_kind, kind, "skills")
        assert r >= .9 and p >= .85, (kind, p, r)


def test_explicit_levels_are_read():
    per_kind, _ = _report()
    tp, n_p, n_t = [sum(per_kind[k]["levels"][i] for k in per_kind) for i in range(3)]
    assert n_t >= 8 and tp / n_t >= .8


def test_scans_and_photos_need_vision_offline():
    _, cases = _report()
    assert "scanned_pdf" in cases["05_scanned_image.pdf"]["warnings"]
    assert "photo_needs_online" in cases["06_photo_jpg.jpg"]["warnings"]


def test_two_column_reading_order():
    out = rp.parse_file((FIX / "01_two_column.pdf").read_bytes(), "x.pdf", use_ai=False)
    lines = out["text"].splitlines()
    assert "SQL (Advanced)" in [l.strip() for l in lines]   # sidebar line not glued to the main column
    exp = out["experience"][0]
    assert "Quantix" in exp["org"] and "Intern" in exp["role"] and len(exp["bullets"]) == 3 and exp["months"] == 7


def test_aliases_normalise_to_taxonomy():
    out = rp.parse_text("Asha Rao\nSKILLS\nJS, ReactJS, MySQL, Node.js, Power BI, PostgreSQL, C++, Tally Prime, Figma", use_ai=False)
    ids = {s["skill_id"] for s in out["skills"]}
    assert {"S02", "S29", "S05", "S28", "S13", "S06", "S57"} <= ids
    assert "Figma" in out["other_skills"]


def test_generic_words_count_only_in_a_skills_list():
    t = "Ravi Kumar\nPROJECTS\nPlantation monitoring drone\n- Built a drone that flies over farms and sends an API alert.\n"
    assert "S69" not in {s["skill_id"] for s in rp.parse_text(t, use_ai=False)["skills"]}
    t2 = t + "SKILLS\nMonitoring, APIs\n"
    ids = {s["skill_id"] for s in rp.parse_text(t2, use_ai=False)["skills"]}
    assert {"S69", "S08"} <= ids


def test_levels_from_context_with_evidence():
    t = ("Neha Rao\nEXPERIENCE\nData Analyst, Numbers Pvt Ltd (Jan 2020 - Dec 2023)\n- Led a team of 3 analysts writing SQL reports.\n"
         "- Cleaned data in Excel.\nPROJECTS\nShop dashboard\n- Built a Power BI dashboard for a shop.\nSKILLS\nPython (basic), Statistics\n")
    sk = {s["skill_id"]: s for s in rp.parse_text(t, use_ai=False)["skills"]}
    assert sk["S05"]["claimed_level"] == 4 and any("experience" in e["where"] for e in sk["S05"]["evidence"])   # led + 4 years in a job
    assert sk["S13"]["claimed_level"] == 3          # built in a project
    assert sk["S01"]["claimed_level"] == 1 and sk["S01"]["confidence"] >= .9   # stated "basic"
    assert sk["S11"]["claimed_level"] == 2 and sk["S11"]["listed_only"]
    assert sk["S05"]["confidence"] > sk["S11"]["confidence"]


def test_keyword_stuffing_flag_and_contact_private_fields():
    out = rp.parse_file((FIX / "11_keyword_stuffed.pdf").read_bytes(), "x.pdf", use_ai=False)
    assert "many_listed_unused" in out["flags"]
    assert out["contact"]["email"] == "arjun.mehta.tech@example.com"


def test_docx_header_table_and_bullets():
    out = rp.parse_file((FIX / "07_docx.docx").read_bytes(), "x.docx", use_ai=False)
    assert out["meta"]["method"] == "docx"
    assert out["contact"]["email"].startswith("karthik.reddy")
    sk = {s["skill_id"]: s for s in out["skills"]}
    assert sk["S09"]["claimed_level"] == 3 and sk["S05"]["claimed_level"] == 2   # "Manual testing | Advanced", "SQL | Intermediate"


def test_verify_plan_says_how_each_part_is_checked():
    out = rp.parse_file((FIX / "10_long_experienced.pdf").read_bytes(), "x.pdf", use_ai=False)
    plan = rp.verify_plan(out)
    kinds = {p["what"] for p in plan}
    assert kinds == {"skill", "project", "certificate"}
    assert any(p["method"] == "github+defense" for p in plan if p["what"] == "project")
