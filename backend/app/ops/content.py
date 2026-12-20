"""Content overrides: admins edit, add and disable questions, tasks, tracks and resources without touching the
files in backend/content or the mock kit. The files stay the base; rows in content_overrides sit on top.

How each kind is applied
  question  items.all_items() returns an ItemBank: edits merged in, added questions included, disabled ones hidden
            from every loop (so no new learner is ever served them) but still found by id, so a running session or an
            old response that points at them never breaks.
  task      items.TASKS is changed in place (other modules hold a reference to it); a disabled task keeps its entry,
            marked disabled, and items.tasks_for_role skips it.
  track     data.fields() carries edits and a disabled flag; the track list hides a disabled track from anyone not in it.
  resource  data.resources() carries edits, added rows, and drops disabled rows.

Overrides are cached in process and re-read at most every REFRESH seconds, or at once after an admin write here."""
import copy
import threading
import time

from .. import db
from . import schema

KINDS = ("question", "task", "track", "resource")
REFRESH = 30.0
EDITABLE = {
    "question": {"prompt", "prompt_hi", "prompt_kn", "answer", "options", "b", "skill_id"},
    "task": {"en", "hi", "kn", "kind", "skills"},
    "track": {"name", "description", "icon"},
    "resource": {"title", "url", "skill_id", "minutes", "teaches_up_to_level", "provider", "kind", "why", "language", "cost"},
}

_lock = threading.Lock()
_state = {"key": None, "at": 0.0, "stamp": 0, "rows": {k: {} for k in KINDS}}
_cache = {}


class ItemBank(dict):
    """dict of every question by id. Iteration, len and `in` skip disabled ids; [] and .get() still find them."""

    def __init__(self, base, hidden=()):
        super().__init__(base)
        self.hidden = frozenset(hidden)

    def _vis(self):
        return [k for k in dict.keys(self) if k not in self.hidden]

    def __iter__(self):
        return iter(self._vis())

    def keys(self):
        return self._vis()

    def values(self):
        return [dict.__getitem__(self, k) for k in self._vis()]

    def items(self):
        return [(k, dict.__getitem__(self, k)) for k in self._vis()]

    def __len__(self):
        return len(self._vis())

    def __contains__(self, k):
        return dict.__contains__(self, k) and k not in self.hidden


def _load(force=False):
    key = schema._key()
    now = time.time()
    if not force and _state["key"] == key and now - _state["at"] < REFRESH:
        return _state
    with _lock:
        rows = {k: {} for k in KINDS}
        try:
            schema.ensure()
            with db.conn() as c:
                for r in c.execute("SELECT kind, ref_id, data_json, disabled, added FROM content_overrides"):
                    if r["kind"] in rows:
                        rows[r["kind"]][r["ref_id"]] = {"data": db.loads(r["data_json"]) or {}, "disabled": bool(r["disabled"]),
                                                        "added": bool(r["added"])}
        except Exception:
            rows = _state["rows"] if _state["key"] == key else rows
        if rows != _state["rows"] or _state["key"] != key:
            _state["stamp"] += 1
            _task_apply(rows["task"])
        _state.update({"key": key, "at": now, "rows": rows})
    return _state


def invalidate():
    _load(force=True)


def overrides(kind):
    return _load()["rows"].get(kind, {})


def _cached(kind, base, build):
    st = _load()
    hit = _cache.get(kind)
    if hit and hit[0] is base and hit[1] == st["stamp"]:
        return hit[2]
    out = build(st["rows"][kind])
    _cache[kind] = (base, st["stamp"], out)
    return out


def questions(base):
    def build(rows):
        merged = dict(base)
        hidden = set()
        for ref, o in rows.items():
            if o["added"]:
                merged[ref] = {"id": ref, "type": "mcq", "source": "admin", "b": 0.0, **o["data"], "edited": True}
            elif ref in base and o["data"]:
                merged[ref] = {**base[ref], **o["data"], "edited": True}
            if o["disabled"]:
                hidden.add(ref)
        for it in merged.values():
            if "b" in it:
                try:
                    it["b"] = float(it["b"])
                except (TypeError, ValueError):
                    it["b"] = 0.0
        return ItemBank(merged, hidden)
    return _cached("question", base, build)


def fields(base):
    def build(rows):
        out = []
        for f in base:
            o = rows.get(f["id"])
            out.append({**f, **(o["data"] if o else {}), "disabled": bool(o and o["disabled"])} if o else f)
        return out
    return _cached("track", base, build)


def resources(base):
    def build(rows):
        out = []
        for r in base:
            o = rows.get(r["resource_id"])
            if o and o["disabled"]:
                continue
            out.append({**r, **o["data"]} if o else r)
        for ref, o in rows.items():
            if o["added"] and not o["disabled"]:
                d = {"why": "", "provider": "", "kind": "article", "type": "article", "language": "English", "data_use": "low", "cost": "free",
                     "note": "added by admin", "teaches_up_to_level": 1, "minutes": 10, **o["data"], "resource_id": ref}
                d["minutes"], d["teaches_up_to_level"] = int(d["minutes"]), int(d["teaches_up_to_level"])
                out.append(d)
        return out
    return _cached("resource", base, build)


_TASK_BASE = {}


def _task_apply(rows):
    """items.TASKS is shared by reference across modules: restore the base copy, then apply the overrides in place."""
    from .. import items
    T = items.TASKS
    if not _TASK_BASE:
        _TASK_BASE.update(copy.deepcopy(T))
    for k in list(T):
        if k not in _TASK_BASE:
            del T[k]
    for k, v in _TASK_BASE.items():
        T[k] = copy.deepcopy(v)
    for ref, o in rows.items():
        if o["added"]:
            T[ref] = {"skills": [], "kind": "explain", "en": "", "hi": "", "kn": "", **o["data"]}
        elif ref in T:
            T[ref].update(o["data"])
        if o["disabled"] and ref in T:
            T[ref]["disabled"] = True


# ---------------------------------------------------------------- admin side
def base_rows(kind):
    """The rows an admin sees, base merged with overrides, with flags. Never includes answer keys for other kinds."""
    from .. import data, items
    rows = overrides(kind)
    out = []
    if kind == "question":
        bank = items.all_items()
        for ref, it in dict.items(bank):
            o = rows.get(ref)
            out.append({"id": ref, "skill_id": it.get("skill_id"), "type": it.get("type"), "prompt": it.get("prompt", ""),
                        "answer": it.get("answer"), "options": it.get("options") or items.MCQ.get(ref, {}).get("opts"),
                        "b": it.get("b"), "source": it.get("source") or ("admin" if o and o["added"] else "kit"),
                        "editable": _q_editable(ref, it), "disabled": bool(o and o["disabled"]), "edited": bool(o and o["data"]),
                        "added": bool(o and o["added"])})
    elif kind == "task":
        _load()
        for ref, t in items.TASKS.items():
            o = rows.get(ref)
            out.append({"id": ref, "kind": t.get("kind"), "skills": t.get("skills"), "en": t.get("en", ""), "hi": t.get("hi", ""),
                        "kn": t.get("kn", ""), "field": t.get("field"), "editable": True, "disabled": bool(t.get("disabled")),
                        "edited": bool(o and o["data"]), "added": bool(o and o["added"])})
    elif kind == "track":
        for f in data.fields():
            o = rows.get(f["id"])
            out.append({"id": f["id"], "name": f["name"], "description": f.get("description", ""), "icon": f.get("icon"),
                        "roles": len(f.get("role_ids", [])), "editable": True, "disabled": bool(f.get("disabled")),
                        "edited": bool(o and o["data"]), "added": False})
    elif kind == "resource":
        seen = set()
        for r in data.resources():
            seen.add(r["resource_id"])
            o = rows.get(r["resource_id"])
            out.append({**{k: r.get(k) for k in ("title", "url", "skill_id", "minutes", "teaches_up_to_level", "provider", "kind", "why")},
                        "id": r["resource_id"], "editable": True, "disabled": False, "edited": bool(o and o["data"]),
                        "added": bool(o and o["added"])})
        for ref, o in rows.items():
            if o["disabled"] and ref not in seen:
                out.append({**o["data"], "id": ref, "editable": True, "disabled": True, "edited": bool(o["data"]), "added": o["added"]})
    return out


def _q_editable(ref, it):
    """Text edits reach learners only for plain multiple choice questions; others can be disabled or re-rated."""
    from .. import fielditems, simitems
    if it.get("type") != "mcq" or fielditems.is_field(ref) or simitems.is_own(ref):
        return ["b", "skill_id"]
    return sorted(EDITABLE["question"])


def clean(kind, data, adding=False):
    if kind not in KINDS:
        raise ValueError("unknown content kind")
    allowed = EDITABLE[kind]
    out = {k: v for k, v in (data or {}).items() if k in allowed}
    for k, v in list(out.items()):
        if isinstance(v, str):
            out[k] = v.strip()[:4000]
    if kind == "question":
        if "options" in out:
            opts = [str(o).strip()[:300] for o in (out["options"] or []) if str(o).strip()]
            if len(opts) < 2:
                raise ValueError("A question needs at least 2 options")
            out["options"] = opts[:6]
        if "b" in out:
            try:
                out["b"] = max(-4.0, min(4.0, float(out["b"])))
            except (TypeError, ValueError):
                raise ValueError("Difficulty is a number from -4 to 4")
        if adding:
            for k in ("skill_id", "prompt", "answer", "options"):
                if not out.get(k):
                    raise ValueError(f"A new question needs {k}")
        if out.get("options") and out.get("answer") and out["answer"] not in out["options"]:
            raise ValueError("The answer must be one of the options")
    if kind == "task" and "skills" in out:
        out["skills"] = [str(s).strip() for s in out["skills"] if str(s).strip()][:6]
    if kind == "task" and adding and not (out.get("en") and out.get("skills")):
        raise ValueError("A new task needs English text and at least one skill")
    if kind == "resource":
        if "url" in out and out["url"] and not out["url"].startswith("https://"):
            raise ValueError("Links must start with https://")
        for k in ("minutes", "teaches_up_to_level"):
            if k in out:
                try:
                    out[k] = int(out[k])
                except (TypeError, ValueError):
                    raise ValueError(f"{k} must be a whole number")
        if adding and not (out.get("title") and out.get("url") and out.get("skill_id")):
            raise ValueError("A new resource needs a title, a link and a skill")
    if "skill_id" in out:
        from .. import data as d
        if out["skill_id"] not in d.skills():
            raise ValueError("Unknown skill")
    return out


def write(kind, ref, data=None, disabled=None, added=False, by=""):
    schema.ensure()
    with db.conn() as c:
        cur = c.execute("SELECT * FROM content_overrides WHERE kind=? AND ref_id=?", (kind, ref)).fetchone()
        d = (db.loads(cur["data_json"]) or {}) if cur else {}
        if data:
            d.update(data)
        dis = int(cur["disabled"]) if cur else 0
        if disabled is not None:
            dis = 1 if disabled else 0
        add = int(cur["added"]) if cur else (1 if added else 0)
        c.execute("DELETE FROM content_overrides WHERE kind=? AND ref_id=?", (kind, ref))
        c.execute("INSERT INTO content_overrides(kind,ref_id,data_json,disabled,added,by_user,updated_at) VALUES(?,?,?,?,?,?,?)",
                  (kind, ref, db.dumps(d), dis, add, by, db.now()))
    invalidate()


def revert(kind, ref):
    schema.ensure()
    with db.conn() as c:
        c.execute("DELETE FROM content_overrides WHERE kind=? AND ref_id=? AND added=0", (kind, ref))
    invalidate()


def exists(kind, ref):
    return any(r["id"] == ref for r in base_rows(kind))
