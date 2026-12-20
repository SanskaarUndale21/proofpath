"""Opportunity feed: recruiters post jobs, internships and opportunities; learners apply in place.
A job or internship post creates a job behind it, so applying runs the verification pipeline in jobs.py
and the post shows how many applicants were verified."""
import uuid

from . import db, jobs

KINDS = ("job", "internship", "opportunity", "update")


def create(u, kind, title, body, role_id=None, location="", pay="", deadline=""):
    if kind not in KINDS:
        raise ValueError("bad kind")
    if not title.strip() or not body.strip():
        raise ValueError("Add a title and details")
    job_id = None
    if kind in ("job", "internship"):
        if not role_id:
            raise ValueError("Pick the role so applicants can be checked against its skills")
        job_id = jobs.create_job(u, title, role_id, location, body)["id"]
    pid = "post_" + uuid.uuid4().hex[:10]
    with db.conn() as c:
        c.execute("INSERT INTO posts(id,author_id,org,kind,title,body,location,pay,deadline,job_id,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)",
                  (pid, u["id"], u.get("org") or "", kind, title[:140], body[:4000], location[:80], pay[:60], deadline[:20], job_id, db.now()))
    return get(pid, u)


def get(pid, viewer=None):
    with db.conn() as c:
        r = c.execute("SELECT * FROM posts WHERE id=?", (pid,)).fetchone()
        if not r:
            raise KeyError("post not found")
        likes = c.execute("SELECT COUNT(*) AS n FROM post_likes WHERE post_id=?", (pid,)).fetchone()["n"]
        liked = bool(viewer and c.execute("SELECT 1 FROM post_likes WHERE post_id=? AND user_id=?", (pid, viewer["id"])).fetchone())
        author = c.execute("SELECT handle, org FROM users WHERE id=?", (r["author_id"],)).fetchone()
        mine = None
        if viewer and viewer.get("role") == "learner" and r["job_id"]:
            a = c.execute("SELECT id, stage FROM applications WHERE job_id=? AND learner_id=?", (r["job_id"], viewer["learner_id"])).fetchone()
            mine = dict(a) if a else None
    out = {k: r[k] for k in ("id", "kind", "title", "body", "location", "pay", "deadline", "job_id", "created_at", "org")}
    out.update({"likes": likes, "liked": liked, "author": author["handle"] if author else None,
                "mine": viewer is not None and viewer["id"] == r["author_id"], "application": mine})
    if r["job_id"]:
        j = jobs.get_job(r["job_id"])
        out["job"] = {"skills": j["skills"], "applicants": j["applicants"], "role_id": j["role_id"]}
    return out


def list_posts(viewer=None, kind=None, limit=50):
    with db.conn() as c:
        q = "SELECT id FROM posts" + (" WHERE kind=?" if kind else "") + " ORDER BY created_at DESC LIMIT ?"
        ids = [r["id"] for r in c.execute(q, (kind, limit) if kind else (limit,))]
    return [get(i, viewer) for i in ids]


def like(pid, u):
    with db.conn() as c:
        if c.execute("SELECT 1 FROM post_likes WHERE post_id=? AND user_id=?", (pid, u["id"])).fetchone():
            c.execute("DELETE FROM post_likes WHERE post_id=? AND user_id=?", (pid, u["id"]))
        else:
            c.execute("INSERT INTO post_likes(post_id,user_id,created_at) VALUES(?,?,?)", (pid, u["id"], db.now()))
    return get(pid, u)


def invites(lid):
    """Applications that need the learner now (answer an offer, pick a time, take the AI interview, read feedback,
    re-apply): next-action cards at the top of the learner's feed. Built by the learner mirror (hire/my.py)."""
    from .hire import my
    return [{"id": s["id"], "stage": s["stage"], "title": s["job"]["title"], "org": s["job"]["org"], "next_action": s["next_action"],
             "unread": s["unread"]} for s in my.next_actions(lid)]
