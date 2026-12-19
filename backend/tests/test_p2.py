"""P2 proof checks: scorer agreement, probe fairness, DIF shape, recruiter blindness."""
from app import data, fairness, recruiter, scorer, seed


def test_scorer_agreement_targets():
    a = fairness.agreement()
    assert a["within_1"] >= 0.9
    assert a["exact"] >= 0.7


def test_probe_spread_is_zero():
    assert all(p["spread"] == 0 for p in fairness.probes())


def test_scorer_never_sees_identity():
    # score() and offline_score() accept only task_id, text, lang
    import inspect
    assert list(inspect.signature(scorer.offline_score).parameters) == ["task_id", "text", "lang"]


def test_no_attempt_scores_zero():
    assert scorer.offline_score("P1", "I do not know.", "en")["score"] == 0


def test_dif_reports_reliability():
    for r in fairness.dif():
        assert {"item_id", "log_odds_ratio", "reliable", "flagged"} <= set(r)
        assert not r["flagged"] or r["reliable"]


def test_recruiter_blind_and_language_filter():
    seed.run()
    for q in data.recruiter_queries():
        res = recruiter.search(q["need"], limit=5)
        for x in res["results"]:
            assert x["display_name"] is None and x["alias"].startswith("Candidate")
            assert not {"college_tier", "gender", "marks_percent"} & set(x)
    kn = recruiter.search("Data analyst, Hindi or Kannada", limit=50)["results"]
    assert kn and all({"Hindi", "Kannada"} & set(x["languages"]) for x in kn)
