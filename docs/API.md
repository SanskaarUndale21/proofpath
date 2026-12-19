# API contract

Base: `http://localhost:8000/api`. JSON everywhere. Models live in `backend/app/schemas.py` (source of truth). Interactive docs: `http://localhost:8000/docs`.

Change a route or field? Update `schemas.py` + this file in the same PR and tell the team.

`lang` is always one of `en`, `hi`, `kn`. Levels are integers 0 to 4 (see `ps3_mock_kit/skills/levels.md`).

## Meta

| Method | Path | Returns |
|---|---|---|
| GET | `/health` | `{ok, llm_provider, llm_ready}` |
| GET | `/meta` | `{skills: Skill[], roles: Role[], langs: string[]}` |

## Learners

| Method | Path | Body | Returns |
|---|---|---|---|
| GET | `/learners/demo` | | `LearnerSummary[]` (the 120 mock learners, no college/marks) |
| POST | `/learners` | `NewLearner` | `{learner_id}` |
| GET | `/learners/{id}/profile` | | `Profile` |

```json
// NewLearner
{"display_name": "Asha", "lang": "kn", "target_role": "J04",
 "weekly_hours": 6, "connectivity": "patchy", "device": "basic smartphone"}

// Profile
{"learner_id": "u_...", "display_name": "Asha", "target_role": "J04",
 "skills": [SkillLevel], "history": [{"at": "2026-12-20T10:00:00Z", "levels": {"S01": 2}}]}

// SkillLevel
{"skill_id": "S01", "skill": "Python", "level": 3, "confidence": "high",
 "why": [Evidence], "summary": "7 of 9 code items, ability 1.12, band 0.9 to 1.9"}

// Evidence
{"source": "items" | "task" | "seed", "detail": "...", "level": 3,
 "quotes": ["..."], "at": "..."}
```

## Assessment

| Method | Path | Body | Returns |
|---|---|---|---|
| POST | `/assess/start` | `{learner_id, role_id, lang}` | `{session_id, item: Item, progress}` |
| POST | `/assess/{sid}/answer` | `Answer` | `{correct, item: Item or null, progress, done}` |
| GET | `/assess/{sid}/tasks` | | `Task[]` |
| POST | `/assess/{sid}/task` | `TaskAnswer` | `TaskScore` |
| POST | `/assess/{sid}/finish` | | `Profile` |

```json
// Item (never contains the answer)
{"item_id": "I014", "skill_id": "S01", "kind": "predict_output" | "mcq",
 "head": "Python ಕೋಡ್: ...", "code": "print(sum(...))", "options": ["..."]}

// Answer
{"item_id": "I014", "answer": "420", "ms": 41000, "paste": false, "tab_switches": 0}

// Task
{"task_id": "P4", "kind": "bug_report", "skills": ["S16","S31"], "prompt": "...", "code": null}

// TaskAnswer
{"task_id": "P4", "text": "...", "mode": "text" | "voice", "lang": "kn",
 "ms": 180000, "paste": false}

// TaskScore
{"score": 3, "criteria": {"correct": true, "reason_or_example": true, "tradeoff_or_check": false},
 "quotes": ["..."], "reason": "Correct and clear with an example...",
 "scorer": "llm:gemini" | "offline", "offline_score": 3, "needs_review": false}
```

`progress` = `{"answered": 5, "max": 14, "skills": {"S01": {"theta": 0.4, "se": 0.6}}}`

## Gap and roadmap

| Method | Path | Returns |
|---|---|---|
| GET | `/learners/{id}/gap?role=J04` | `Gap` |
| GET | `/learners/{id}/roadmap?role=J04` | `Roadmap` |

```json
// Gap
{"role_id": "J04", "ready_pct": 60,
 "rows": [{"skill_id": "S31", "skill": "Attention to detail", "have": 1, "need": 3,
           "status": "gap" | "met" | "unassessed", "prereq_of": []}]}

// Roadmap
{"weeks": [{"week": 1, "minutes": 360,
  "items": [{"resource_id": "R012", "title": "...", "skill_id": "S31", "minutes": 45,
             "language": "Kannada", "data_use": "low", "why": "Kannada, low data, teaches to level 3"}],
  "checkpoint": "Retake S31 bug report task"}]}
```

## Credentials

| Method | Path | Body | Returns |
|---|---|---|---|
| GET | `/issuer` | | `{id, name, public_key_b64}` |
| POST | `/learners/{id}/credential` | | `Credential` (signed, see ARCHITECTURE section 6) |
| GET | `/credentials/{cid}` | | `Credential` |
| GET | `/learners/{id}/credentials` | | `Credential[]` (oldest first = growth chain) |
| POST | `/verify` | `{credential}` | `{valid, checks: [{name, ok, detail}]}` |

## Recruiter

| Method | Path | Body | Returns |
|---|---|---|---|
| GET | `/recruiter/queries` | | kit sample needs |
| POST | `/recruiter/search` | `Search` | `{parsed, results: Candidate[]}` |

```json
// Search
{"need_text": "QA tester, can write clear bug reports", "skills": null,
 "languages": null, "blind": true, "limit": 20}

// Candidate (blind)
{"learner_id": "L044", "alias": "Candidate 7", "match": 0.86,
 "skills": [{"skill_id": "S31", "level": 3}], "languages": ["Kannada"],
 "growth": [+1 levels last 60 days], "credential_id": "..."}
```

## Fairness

| Method | Path | Returns |
|---|---|---|
| GET | `/fairness/report` | `{probes, agreement, dif, claimed_vs_proven}` |

```json
{"probes": [{"set": "PR01", "scores": {"Asha": 4, "Kunal": 4}, "spread": 0}],
 "agreement": {"exact": 0.73, "within_1": 1.0, "by_lang": {"en": 0.8, "hi": 0.67}},
 "dif": [{"item_id": "I014", "flag": false, "detail": "..."}],
 "claimed_vs_proven": {"claimed_but_unproven_pct": 41}}
```
