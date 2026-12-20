"""API contract. Source of truth for request/response shapes (see docs/API.md).
Change here + docs/API.md in the same PR."""
from typing import Any, Literal, Optional

from pydantic import BaseModel, Field

Lang = Literal["en", "hi", "kn"]


# ---------- meta ----------
class Skill(BaseModel):
    id: str
    name: str
    category: str
    prereqs: list[str] = []
    aliases: list[str] = []


class RoleReq(BaseModel):
    skill_id: str
    min_level: int


class Role(BaseModel):
    role_id: str
    title: str
    required_skills: list[RoleReq]
    jd_text: str = ""


class CareerField(BaseModel):
    id: str
    name: str
    icon: str
    description: str = ""
    categories: list[str] = []
    role_ids: list[str] = []


class Meta(BaseModel):
    skills: list[Skill]
    roles: list[Role]
    langs: list[str]
    fields: list[CareerField] = []


# ---------- learners ----------
class NewLearner(BaseModel):
    display_name: str = Field(min_length=1, max_length=40)
    lang: Lang = "en"
    target_role: str
    weekly_hours: int = Field(default=6, ge=1, le=60)
    connectivity: Literal["stable", "patchy", "daily data limit"] = "patchy"
    device: str = "basic smartphone"


class LearnerSummary(BaseModel):
    learner_id: str
    display_name: str
    lang: str
    target_role: str
    device: str
    connectivity: str


class Evidence(BaseModel):
    source: Literal["items", "task", "seed", "interview", "interactive", "sandbox", "technical"]
    detail: str
    level: int
    quotes: list[str] = []
    at: str = ""


class SkillLevel(BaseModel):
    skill_id: str
    skill: str
    level: int = Field(ge=0, le=4)
    confidence: Literal["low", "medium", "high"] = "low"
    summary: str = ""
    why: list[Evidence] = []
    provisional: bool = False  # thin evidence: few answers or wide error band


class HistoryPoint(BaseModel):
    at: str
    levels: dict[str, int]


class Profile(BaseModel):
    learner_id: str
    display_name: str
    target_role: str
    skills: list[SkillLevel]
    history: list[HistoryPoint] = []
    integrity: dict = {}
    delta: dict | None = None


# ---------- assessment ----------
class StartReq(BaseModel):
    learner_id: str
    role_id: str
    lang: Lang = "en"
    skills: list[str] | None = None  # re-prove mode: short check on these skills
    sim: bool = False  # Sandbox: only job simulations for those skills
    task: str | None = None  # Sandbox case question: just this open task


class Item(BaseModel):
    """predict_output: code -> type output | mcq: options | parsons: lines[{id,text}] -> answer "id,id,.."
    spot: columns + rows -> answer row index | bugline: lines[str] + expected/actual -> answer line index
    sort: buckets[str] + cards[{id,text}] -> answer "id:bucket,..." sorted by id
    slider: given + label/unit/min/max/step (+look) -> answer the number"""
    item_id: str
    skill_id: str
    kind: Literal["predict_output", "mcq", "parsons", "spot", "bugline", "sort", "slider", "fixline", "livechart", "livelog", "hotspot"]
    head: str
    code: Optional[str] = None
    options: Optional[list[str]] = None
    lines: Optional[list[Any]] = None
    columns: Optional[list[str]] = None
    rows: Optional[list[list[str]]] = None
    expected: Optional[str] = None
    actual: Optional[str] = None
    buckets: Optional[list[str]] = None
    cards: Optional[list[Any]] = None
    given: Optional[str] = None
    label: Optional[str] = None
    unit: Optional[str] = None
    min: Optional[float] = None
    max: Optional[float] = None
    step: Optional[float] = None
    look: Optional[str] = None
    visual: Optional[dict] = None     # what the spoken stage animates (bars, line, table, log, code, bits, wave, circuit)
    variant: Optional[str] = None     # short code of the generated parameters (shown in the watermark, traceable)
    param: Optional[bool] = None      # generated from a template for this learner and attempt
    personal: Optional[bool] = None   # built from the learner's own resume or projects


class SkillProgress(BaseModel):
    theta: float
    se: float
    n: int


class Progress(BaseModel):
    answered: int
    max: int
    skills: dict[str, SkillProgress] = {}


class StartResp(BaseModel):
    session_id: str
    item: Optional[Item]
    progress: Progress


class Answer(BaseModel):
    item_id: str
    answer: str
    ms: int = 0                       # from when the item rendered or finished playing on the device
    paste: bool = False
    tab_switches: int = 0
    listen_ms: int = 0
    idle_ms: int = 0                  # longest stretch with no touch, key or pointer while the item was up
    away_ms: int = 0                  # time the tab or window was not in front
    resume_ms: Optional[int] = None   # from coming back (after a pause or being away) to answering
    delivery: str = "video"           # video | audio | text
    hearing: bool = False
    extra_time: bool = False


class InteractiveRun(BaseModel):
    task_id: str


class InteractiveAnswer(BaseModel):
    """What the learner built: a graph, an order, flow links, a number, a tapped line and fix, or a written answer.
    The server grades it; the client never sends a verdict."""
    task_id: str
    answer: dict = {}
    ms: int = 0
    paste: bool = False
    tab_switches: int = 0
    runs: int = 0
    offline: bool = False


class AnswerResp(BaseModel):
    correct: bool
    item: Optional[Item]
    progress: Progress
    done: bool
    explain: Optional[str] = None  # how to solve the item just answered (field items)
    xp: int = 0  # effort points earned by this answer (never affects the level)
    probe: Optional[dict] = None  # explain-why follow up: {probe_id, item_id, head}; answered at /assess/{sid}/probe


class Task(BaseModel):
    task_id: str
    kind: str
    skills: list[str]
    prompt: str
    code: Optional[str] = None


class TaskAnswer(BaseModel):
    task_id: str
    text: str = Field(max_length=4000)
    mode: Literal["text", "voice"] = "text"
    lang: Lang = "en"
    ms: int = 0
    paste: bool = False


class TaskScore(BaseModel):
    score: int = Field(ge=0, le=4)
    criteria: dict[str, bool] = {}
    quotes: list[str] = []
    reason: str = ""
    scorer: str = "offline"
    offline_score: Optional[int] = None
    needs_review: bool = False


# ---------- gap / roadmap ----------
class GapRow(BaseModel):
    skill_id: str
    skill: str
    have: int
    need: int
    status: Literal["met", "gap", "unassessed"]
    prereq_of: list[str] = []


class Gap(BaseModel):
    role_id: str
    ready_pct: int
    rows: list[GapRow]


class RoadmapItem(BaseModel):
    resource_id: str
    title: str
    skill_id: str
    minutes: int
    language: str
    data_use: str
    why: str
    url: str = ""
    provider: str = ""
    kind: str = ""
    note: str = ""
    level: int | None = None
    done: bool = False
    requested_by: str | None = None


class Week(BaseModel):
    week: int
    minutes: int
    items: list[RoadmapItem]
    checkpoint: str = ""


class Roadmap(BaseModel):
    role_id: str
    weeks: list[Week]


# ---------- credentials ----------
class VerifyReq(BaseModel):
    credential: dict


class Check(BaseModel):
    name: str
    ok: bool
    detail: str = ""


class VerifyResp(BaseModel):
    valid: bool
    checks: list[Check]


# ---------- recruiter ----------
class Search(BaseModel):
    need_text: Optional[str] = None
    skills: Optional[list[RoleReq]] = None
    languages: Optional[list[str]] = None
    blind: bool = True
    limit: int = Field(default=20, ge=1, le=100)


class CandSkill(BaseModel):
    skill_id: str
    min_level: int
    level: int = 0
    met: bool = False


class Candidate(BaseModel):
    learner_id: str
    alias: str
    match: float
    skills: list[CandSkill]
    languages: list[str] = []
    growth: int = 0
    credential_id: Optional[str] = None
    display_name: Optional[str] = None  # only when blind=False


class SearchResp(BaseModel):
    parsed: dict
    results: list[Candidate]
    no_proof_yet_for: list[str] = []
