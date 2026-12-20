"""Hiring product: recruiter, placement cell and the learner mirror of the pipeline.

Each module under hire/ exports `router = APIRouter(prefix="/api/hire")` and may export `seed_demo(ctx)`.
Imports are tolerant: a missing or broken package module never stops the API from starting (it is logged)."""
import importlib
import logging

from fastapi import APIRouter

log = logging.getLogger("hire")

# Foundation first, then the packages: A jobspec, pipeline; B dossier; C comms, schedule, outcome, my; D team, home;
# E talent, campus; F insights
MODULES = ["apps", "jobspec", "assist", "pipeline", "dossier", "comms", "schedule", "outcome", "my", "team", "home", "talent", "campus", "insights", "techround"]
SEED_ORDER = ["jobspec", "pipeline", "dossier", "comms", "schedule", "outcome", "team", "talent", "campus", "insights"]

router = APIRouter()
loaded = {}
for _m in MODULES:
    try:
        _mod = importlib.import_module(f"{__name__}.{_m}")
    except ModuleNotFoundError as e:
        if e.name != f"{__name__}.{_m}":
            log.exception("hire.%s failed to import", _m)
        continue
    except Exception:
        log.exception("hire.%s failed to import", _m)
        continue
    loaded[_m] = _mod
    if getattr(_mod, "router", None) is not None:
        router.include_router(_mod.router)
