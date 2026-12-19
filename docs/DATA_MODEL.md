# Data model (SQLite)

File: `backend/proofpath.db` (git ignored, rebuilt by seed). Schema in `backend/app/db.py`.

```mermaid
erDiagram
  learners ||--o{ sessions : takes
  learners ||--o{ evidence : earns
  learners ||--o{ credentials : holds
  sessions ||--o{ responses : has
  learners {
    text id PK
    text display_name
    text lang
    text target_role
    int weekly_hours
    text connectivity
    text device
    int is_mock
    text meta_json "claimed skills, artefacts (mock only)"
    text created_at
  }
  sessions {
    text id PK
    text learner_id FK
    text role_id
    text lang
    text state_json "theta per skill, served items, secret answers"
    text status "active|done"
    text created_at
  }
  responses {
    int id PK
    text session_id FK
    text item_id
    text skill_id
    real b
    int correct
    int ms
    text flags_json
    text created_at
  }
  evidence {
    int id PK
    text learner_id FK
    text skill_id
    text source "items|task|seed"
    int level
    text detail_json "theta, se, rubric, quotes, scorer"
    text created_at
  }
  credentials {
    text id PK
    text learner_id FK
    text hash "sha256 of signed json"
    text prev_hash
    text json
    text created_at
  }
```

## Rules

- College tier, marks, gender from the kit are stored ONLY in `meta_json` of mock learners for the fairness report. They are never passed to `scorer.py`, `recruiter.py` ranking, or the credential.
- Secret answers for served variants live in `sessions.state_json`, never in API responses.
- Evidence is append only. Profile level = combine all evidence for the skill (latest weighted). History = credential chain.
