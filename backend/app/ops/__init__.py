"""Operations: observability (Sentry, JSON request logs with request ids, friendly errors, overall rate limit) and
provider status for /api/health.

main.py calls install(app) once (middleware). Tables from the removed billing, admin and
analytics features (bill_*, content_overrides, question_reports, org_verifications, admin_audit, events, ops_meta)
are no longer created or read; an older database that still has them keeps working, nothing drops them."""
import logging

log = logging.getLogger("ops")


def install(app):
    from . import observe
    observe.install(app)


def health_extra():
    from . import observe
    return observe.health_extra()
