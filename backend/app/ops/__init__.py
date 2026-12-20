"""Operations: billing (Razorpay), admin console, first-party analytics and the public impact numbers, observability.

main.py calls install(app) once (routers + middleware) and boot() at startup (tables, demo admin, demo rows)."""
import logging

log = logging.getLogger("ops")


def install(app):
    from . import admin, analytics, billing, observe
    observe.install(app)
    for r in (billing.router, admin.router, analytics.router):
        app.include_router(r)


def boot():
    """Idempotent startup work. Never stops the API from starting."""
    try:
        from . import admin, analytics, billing, common, content, schema
        schema.ensure()
        common.ensure_admin_user()
        billing.ensure()
        admin.seed_demo()
        content.invalidate()
        analytics.sync_funnel()
    except Exception:
        log.exception("ops boot failed")


def health_extra():
    from . import observe
    return observe.health_extra()
