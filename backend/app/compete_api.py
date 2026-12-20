"""Routes for the journey stepper, leaderboards, leagues, follows, rank settings, the weekly reset and the recruiter
spotlight. Logic lives in stages.py and compete.py."""
from fastapi import APIRouter, Depends, Header, HTTPException
from pydantic import BaseModel, Field

from . import auth, compete, data, stages

router = APIRouter(prefix="/api")
learner = auth.require("learner")


def _call(fn, *a, **kw):
    try:
        return fn(*a, **kw)
    except KeyError as e:
        raise HTTPException(404, str(e).strip("'"))
    except PermissionError as e:
        raise HTTPException(403, str(e))
    except ValueError as e:
        raise HTTPException(400, str(e))


@router.get("/journey")
def get_journey(u=Depends(learner)):
    """Learn > Prove > Interview > Apply > Hired: each stage's status and %, plus the single next action."""
    return _call(stages.journey, u["learner_id"])


@router.get("/rank/board")
def get_board(board: str = "global", period: str = "week", metric: str = "proof", field: str | None = None,
              role: str | None = None, u=Depends(learner)):
    return _call(compete.board, u["learner_id"], board, period, metric, field, role)


@router.get("/rank/league")
def get_league(u=Depends(learner)):
    return _call(compete.league, u["learner_id"])


class SettingsIn(BaseModel):
    hidden: bool | None = None
    name_mode: str | None = None
    city: str | None = Field(None, max_length=60)
    state: str | None = Field(None, max_length=60)
    institution: str | None = Field(None, max_length=60)
    spotlight: bool | None = None


@router.get("/rank/settings")
def get_settings(u=Depends(learner)):
    return _call(compete.settings, u["learner_id"])


@router.put("/rank/settings")
def put_settings(b: SettingsIn, u=Depends(learner)):
    return _call(compete.set_settings, u["learner_id"], b.model_dump())


class FollowIn(BaseModel):
    handle: str = Field(..., min_length=1, max_length=40)


@router.get("/rank/following")
def get_following(u=Depends(learner)):
    return _call(compete.following, u["learner_id"])


@router.post("/rank/follow")
def post_follow(b: FollowIn, u=Depends(learner)):
    return _call(compete.follow, u["learner_id"], b.handle)


@router.delete("/rank/follow/{handle}")
def delete_follow(handle: str, u=Depends(learner)):
    return _call(compete.unfollow, u["learner_id"], handle)


@router.post("/rank/weekly-reset")
def post_weekly_reset(x_admin_key: str = Header(default=""), authorization: str = Header(default="")):
    """Close last week's leagues (promote top 5, demote bottom 5, badges) and place everyone for this week. Idempotent."""
    from . import legal
    legal._admin(x_admin_key, authorization)
    return compete.weekly_reset()


# ---------------------------------------------------------------- recruiter: Top proven spotlight (opt-in, blind)
@router.get("/hire/talent/spotlight")
def get_spotlight(field: str | None = None, skill: str | None = None, authorization: str = Header(default="")):
    """Browse learners who opted in to the spotlight: most proof earned this month, or the top 10% proven in one skill.
    Blind codes only. It is a way to be found, never a filter on applications."""
    from .hire import core, talent
    cx = core.member(authorization)
    idx = talent.index()
    if skill:
        top = _call(compete.top_proven, skill)
        picks = [(t["lid"], {"level": t["level"], "cohort": t["cohort"]}) for t in top]
    else:
        picks = [(s["lid"], {"month": s["month"], "total": s["total"]}) for s in compete.spotlight(field)]
    picks = [(k, x) for k, x in picks if k in idx][:24]
    al = core.aliases(cx["org_id"], [k for k, _ in picks])
    sk = data.skills()
    reqs = [{"skill_id": skill, "min_level": 1}] if skill else None
    items = [{**talent.card(idx[k], al[k], reqs, None, sk), "spot": x, "can_open": talent.discoverable(idx[k])} for k, x in picks]
    return {"items": items, "skill": skill, "field": field, "days": compete.SPOT_DAYS, "top_pct": compete.TOP_PCT,
            "how": "Learners who chose to be in the spotlight. Ranked by proof points earned from verified evidence in the "
                   "last 30 days (or, for one skill, the top 10% proven in it this month). Never by college, marks, name or XP. "
                   "This is a way to find people, not a gate: applications are never filtered by it."}
