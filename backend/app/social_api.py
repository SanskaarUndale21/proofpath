"""Routes for the social feed (/api/social/...). Logic lives in social.py. Reports are a backend flag (three hold a post); there is no admin UI.

  GET    /api/social/feed?mode=top|latest&cursor=&limit=&kind=&author=&saved=1   one small page + next cursor
  GET    /api/social/side                     left card, jobs for you, leaderboard mini, who to follow, needs your attention
  GET    /api/social/me      PUT /api/social/me    feed identity and proof post opt-in
  POST   /api/social/preview                  link preview card for the composer
  POST   /api/social/posts                    new post (learner post, company or placement cell update, mentor tip)
  GET    /api/social/posts/{id}   DELETE /api/social/posts/{id}
  POST   /api/social/posts/{id}/react         {kind: like|celebrate|insightful}; same kind again takes it back
  GET    /api/social/posts/{id}/comments   POST (body, parent_id)   DELETE /api/social/comments/{id}
  POST   /api/social/posts/{id}/save | /hide
  POST   /api/social/follow                   {handle | org_id, on}
  POST   /api/social/report                   {post_id | comment_id, reason, note}
"""
from fastapi import APIRouter, Depends, Header, HTTPException
from pydantic import BaseModel, Field

from . import auth, social

router = APIRouter()


def _call(fn, *a, **kw):
    try:
        return fn(*a, **kw)
    except KeyError as e:
        raise HTTPException(404, str(e).strip("'\""))
    except PermissionError as e:
        raise HTTPException(403, str(e))
    except ValueError as e:
        raise HTTPException(400, str(e))


@router.get("/api/social/feed")
def get_feed(mode: str = "top", cursor: int = 0, limit: int = social.PAGE, kind: str | None = None, author: str | None = None,
             saved: bool = False, authorization: str = Header(default="")):
    u = auth.maybe_user(authorization)
    if saved and not u:
        raise HTTPException(401, "login required")
    return _call(social.feed, u, mode, cursor, limit, kind, author, saved)


@router.get("/api/social/side")
def get_side(authorization: str = Header(default="")):
    u = auth.maybe_user(authorization)
    out = {"suggestions": social.suggestions(u)}
    if u:
        out.update({"me": social.me(u), "jobs": social.jobs_for(u), "leaderboard": social.leaderboard(u), "attention": social.attention(u)})
    return out


@router.get("/api/social/me")
def get_me(u=Depends(auth.current_user)):
    return social.me(u)


class SettingsIn(BaseModel):
    show_name: bool | None = None
    headline: str | None = Field(None, max_length=120)
    auto_proof: bool | None = None
    auto_kinds: dict | None = None
    show_institution: bool | None = None


@router.put("/api/social/me")
def put_me(b: SettingsIn, u=Depends(auth.current_user)):
    return _call(social.save_settings, u, b.model_dump())


class PreviewIn(BaseModel):
    url: str = Field(..., min_length=3, max_length=400)


@router.post("/api/social/preview")
def post_preview(b: PreviewIn, u=Depends(auth.current_user)):
    return _call(social.preview, b.url)


class PostIn(BaseModel):
    body: str = Field("", max_length=3000)
    link: str | None = Field(None, max_length=400)
    tags: list[str] = []


@router.post("/api/social/posts")
def create_post(b: PostIn, u=Depends(auth.current_user)):
    return _call(social.create, u, b.body, b.link, b.tags)


@router.get("/api/social/posts/{pid}")
def get_post(pid: str, authorization: str = Header(default="")):
    return _call(social.get, pid, auth.maybe_user(authorization))


@router.delete("/api/social/posts/{pid}")
def delete_post(pid: str, u=Depends(auth.current_user)):
    return _call(social.delete, pid, u)


class ReactIn(BaseModel):
    kind: str = "like"


@router.post("/api/social/posts/{pid}/react")
def react(pid: str, b: ReactIn, u=Depends(auth.current_user)):
    return _call(social.react, pid, u, b.kind)


@router.get("/api/social/posts/{pid}/comments")
def get_comments(pid: str, authorization: str = Header(default="")):
    return _call(social.comments, pid, auth.maybe_user(authorization))


class CommentIn(BaseModel):
    body: str = Field(..., max_length=1200)
    parent_id: str | None = None


@router.post("/api/social/posts/{pid}/comments")
def add_comment(pid: str, b: CommentIn, u=Depends(auth.current_user)):
    return _call(social.comment, pid, u, b.body, b.parent_id)


@router.delete("/api/social/comments/{cid}")
def del_comment(cid: str, u=Depends(auth.current_user)):
    return _call(social.delete_comment, cid, u)


class OnIn(BaseModel):
    on: bool | None = None


@router.post("/api/social/posts/{pid}/save")
def save(pid: str, b: OnIn = OnIn(), u=Depends(auth.current_user)):
    return _call(social.save, pid, u, b.on)


@router.post("/api/social/posts/{pid}/hide")
def hide(pid: str, b: OnIn = OnIn(), u=Depends(auth.current_user)):
    return _call(social.hide, pid, u, True if b.on is None else b.on)


class FollowIn(BaseModel):
    handle: str | None = Field(None, max_length=40)
    org_id: str | None = Field(None, max_length=60)
    on: bool = True


@router.post("/api/social/follow")
def follow(b: FollowIn, u=Depends(auth.current_user)):
    return _call(social.follow, u, b.handle, b.org_id, b.on)


class ReportIn(BaseModel):
    post_id: str | None = None
    comment_id: str | None = None
    reason: str = "other"
    note: str = Field("", max_length=500)


@router.post("/api/social/report")
def report(b: ReportIn, u=Depends(auth.current_user)):
    return _call(social.report, u, b.reason, b.note, b.post_id, b.comment_id)
