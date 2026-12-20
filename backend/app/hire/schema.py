"""Tables for the hiring product (recruiter + placement cell + the learner mirror). Same style as db.TABLES:
{AUTO} placeholder, TEXT / INT / REAL only, JSON as TEXT, timestamps as ISO text from db.now().
No ALTER TABLE on existing tables: extra job fields live in job_specs. Owner: Foundation."""

TABLES = [
    ("orgs", """id TEXT PRIMARY KEY, name TEXT, kind TEXT, meta_json TEXT, created_at TEXT"""),
    ("org_members", """user_id TEXT PRIMARY KEY, org_id TEXT, team_role TEXT, display_name TEXT, created_at TEXT"""),
    ("aliases", """org_id TEXT, learner_id TEXT, alias TEXT, created_at TEXT"""),
    ("learner_institution", """learner_id TEXT PRIMARY KEY, org_id TEXT, batch TEXT, branch TEXT, created_at TEXT"""),
    ("consents", """id {AUTO}, learner_id TEXT, purpose TEXT, granted INT, at TEXT"""),
    ("job_specs", """job_id TEXT PRIMARY KEY, org_id TEXT, kind TEXT, work_mode TEXT, openings INT, pay TEXT, deadline TEXT,
      weights_json TEXT, knockouts_json TEXT, proxies_json TEXT, proof_json TEXT, team_json TEXT, sla_json TEXT, status TEXT,
      close_reason TEXT, closed_at TEXT, post_id TEXT, updated_at TEXT"""),
    ("app_snapshots", """id {AUTO}, app_id TEXT, cycle INT, resume_id INT, resume_text TEXT, claims_json TEXT,
      knockout_json TEXT, source TEXT, at TEXT"""),
    ("app_events", """id {AUTO}, app_id TEXT, job_id TEXT, org_id TEXT, cycle INT, from_stage TEXT, to_stage TEXT,
      reason_code TEXT, note TEXT, actor_kind TEXT, actor_id TEXT, override INT DEFAULT 0, at TEXT"""),
    ("reveals", """id {AUTO}, app_id TEXT, org_id TEXT, by_user TEXT, reason_code TEXT, note TEXT, at TEXT"""),
    ("score_overrides", """id {AUTO}, app_id TEXT, target TEXT, from_value REAL, to_value REAL, reason TEXT, by_user TEXT, at TEXT,
      active INT DEFAULT 1"""),
    ("score_votes", """id {AUTO}, app_id TEXT, target TEXT, vote TEXT, by_user TEXT, at TEXT"""),
    ("flag_reviews", """id {AUTO}, app_id TEXT, flag_key TEXT, status TEXT, note TEXT, by_user TEXT, at TEXT"""),
    ("proof_requests", """id {AUTO}, app_id TEXT, skill_id TEXT, kind TEXT, status TEXT, by_user TEXT, at TEXT, done_at TEXT"""),
    ("scorecards", """id TEXT PRIMARY KEY, app_id TEXT, interviewer_id TEXT, ratings_json TEXT, recommendation TEXT, notes TEXT,
      status TEXT, assigned_by TEXT, created_at TEXT, submitted_at TEXT"""),
    ("comments", """id {AUTO}, app_id TEXT, org_id TEXT, author_id TEXT, body TEXT, mentions_json TEXT, at TEXT"""),
    ("notifications", """id {AUTO}, user_id TEXT, kind TEXT, text TEXT, link TEXT, read INT DEFAULT 0, at TEXT"""),
    ("share_links", """token TEXT PRIMARY KEY, app_id TEXT, by_user TEXT, expires_at TEXT, verdict TEXT, note TEXT, viewed_at TEXT,
      at TEXT"""),
    ("schedules", """id TEXT PRIMARY KEY, app_id TEXT, job_id TEXT, token TEXT, interviewers_json TEXT, minutes INT, mode TEXT,
      place TEXT, note TEXT, status TEXT, slot_id INT, reschedules INT DEFAULT 0, by_user TEXT, at TEXT"""),
    ("slots", """id {AUTO}, schedule_id TEXT, start_at TEXT, status TEXT"""),
    ("templates", """id {AUTO}, org_id TEXT, key TEXT, name TEXT, lang TEXT, channel TEXT, body TEXT, updated_at TEXT"""),
    ("messages", """id {AUTO}, org_id TEXT, job_id TEXT, app_id TEXT, learner_id TEXT, sender_kind TEXT, sender_id TEXT,
      channel TEXT, template_key TEXT, kind TEXT, title TEXT, body TEXT, lang TEXT, action_json TEXT, status TEXT, at TEXT,
      read_at TEXT"""),
    ("rejections", """id {AUTO}, app_id TEXT, cycle INT, reason_code TEXT, strengths_json TEXT, gaps_json TEXT, path_json TEXT,
      note TEXT, reapply_when_json TEXT, by_user TEXT, at TEXT"""),
    ("offers", """id TEXT PRIMARY KEY, app_id TEXT, pay TEXT, start_date TEXT, location TEXT, reply_by TEXT, note TEXT, status TEXT,
      decline_reason TEXT, by_user TEXT, at TEXT, answered_at TEXT"""),
    ("pools", """id TEXT PRIMARY KEY, org_id TEXT, name TEXT, description TEXT, by_user TEXT, created_at TEXT"""),
    ("pool_members", """id {AUTO}, pool_id TEXT, learner_id TEXT, source_app_id TEXT, tags_json TEXT, note TEXT, by_user TEXT,
      at TEXT"""),
    ("searches", """id TEXT PRIMARY KEY, org_id TEXT, user_id TEXT, name TEXT, query_json TEXT, frequency TEXT, last_run_at TEXT,
      seen_json TEXT, created_at TEXT"""),
    ("search_hits", """id {AUTO}, search_id TEXT, learner_id TEXT, why TEXT, seen INT DEFAULT 0, at TEXT"""),
    ("invites", """id TEXT PRIMARY KEY, org_id TEXT, job_id TEXT, learner_id TEXT, by_user TEXT, note TEXT, status TEXT, at TEXT,
      answered_at TEXT"""),
    ("drives", """id TEXT PRIMARY KEY, org_id TEXT, title TEXT, job_ids_json TEXT, institutions_json TEXT, eligibility_json TEXT,
      timeline_json TEXT, capacity INT, status TEXT, by_user TEXT, created_at TEXT"""),
    ("drive_students", """id {AUTO}, drive_id TEXT, learner_id TEXT, institution_id TEXT, status TEXT, by_user TEXT, at TEXT"""),
    ("audit_log", """id {AUTO}, org_id TEXT, actor_id TEXT, actor_name TEXT, action TEXT, job_id TEXT, app_id TEXT, subject TEXT,
      detail_json TEXT, at TEXT"""),
    ("data_requests", """id {AUTO}, learner_id TEXT, org_id TEXT, kind TEXT, status TEXT, at TEXT, done_at TEXT"""),
    # technical round (hire/techround.py): one hands-on task + follow-ups; snapshots are low-res frames about every 20 s
    ("tech_rounds", """id TEXT PRIMARY KEY, learner_id TEXT, app_id TEXT, job_id TEXT, org_id TEXT, task_id TEXT, kind TEXT, status TEXT,
      lang TEXT, state_json TEXT, invited_by TEXT, note TEXT, overall INT, created_at TEXT, started_at TEXT, finished_at TEXT"""),
    ("tech_snaps", """id {AUTO}, round_id TEXT, t INT, screen TEXT, cam TEXT, surface TEXT, counts_json TEXT, at TEXT"""),
]

INDEXES = [
    "CREATE INDEX IF NOT EXISTS hx_ev_app ON app_events(app_id)",
    "CREATE INDEX IF NOT EXISTS hx_ev_job ON app_events(job_id)",
    "CREATE INDEX IF NOT EXISTS hx_msg_learner ON messages(learner_id)",
    "CREATE INDEX IF NOT EXISTS hx_msg_app ON messages(app_id)",
    "CREATE INDEX IF NOT EXISTS hx_audit_org ON audit_log(org_id, at)",
    "CREATE INDEX IF NOT EXISTS hx_notif_user ON notifications(user_id, read)",
    "CREATE INDEX IF NOT EXISTS hx_snap_app ON app_snapshots(app_id)",
    "CREATE INDEX IF NOT EXISTS hx_rev_app ON reveals(app_id)",
    "CREATE UNIQUE INDEX IF NOT EXISTS hx_alias_ol ON aliases(org_id, learner_id)",
    "CREATE UNIQUE INDEX IF NOT EXISTS hx_alias_oa ON aliases(org_id, alias)",
    "CREATE INDEX IF NOT EXISTS hx_tech_app ON tech_rounds(app_id)",
    "CREATE INDEX IF NOT EXISTS hx_tech_learner ON tech_rounds(learner_id)",
    "CREATE INDEX IF NOT EXISTS hx_tsnap_round ON tech_snaps(round_id)",
]
# may fail on an old local DB that already holds duplicates; the seed never makes them and jobs.apply checks first
SOFT_INDEXES = ["CREATE UNIQUE INDEX IF NOT EXISTS hx_app_job_learner ON applications(job_id, learner_id)"]

# every table the hiring seed may clear (learner data such as consents and learner_institution included)
ALL = [t for t, _ in TABLES]


def create(c, auto):
    for name, cols in TABLES:
        c.execute(f"CREATE TABLE IF NOT EXISTS {name}({cols.replace('{AUTO}', auto)})")
    for sql in INDEXES:
        c.execute(sql)


def create_soft(conn):
    """Each soft index in its own transaction (a failed statement aborts a Postgres transaction)."""
    for sql in SOFT_INDEXES:
        try:
            with conn() as c:
                c.execute(sql)
        except Exception:   # duplicates in an old DB: the app-level check in jobs.apply still holds
            pass
