"""The learner profile: read it, edit it, forget parts of it (everything the Tutor remembers)."""

import uuid
from typing import Literal

from fastapi import APIRouter, BackgroundTasks, HTTPException
from pydantic import BaseModel, Field

from app import memory
from app.db import Session

router = APIRouter()


class TopicOut(BaseModel):
    name: str
    mastery: float
    evidence: int
    last_seen: str | None


class MisconceptionOut(BaseModel):
    id: str
    topic: str
    text: str
    seen: str | None


class ProfileOut(BaseModel):
    level_notes: str
    goals: str
    topics: list[TopicOut]
    misconceptions: list[MisconceptionOut]
    interests: list[str]
    name: str
    style: str
    language: str
    about: list[str]  # the tutor's notes on how the learner learns


class ProfileIn(BaseModel):
    level_notes: str | None = Field(default=None, max_length=500)
    goals: str | None = Field(default=None, max_length=500)
    interests: list[str] | None = Field(default=None, max_length=memory.MAX_INTERESTS)
    name: str | None = Field(default=None, max_length=60)
    style: Literal["", "brief", "balanced", "thorough"] | None = None
    language: str | None = Field(default=None, max_length=40)
    about: list[str] | None = Field(
        default=None, max_length=memory.MAX_ABOUT
    )  # edit or clear notes


class TopicIn(BaseModel):
    mastery: float = Field(ge=0, le=1)


def _out(p) -> ProfileOut:
    topics = [
        TopicOut(
            name=n,
            mastery=t.get("mastery", 0.3),
            evidence=t.get("evidence", 0),
            last_seen=t.get("last_seen"),
        )
        for n, t in sorted(
            (p.topics or {}).items(), key=lambda kv: kv[1].get("last_seen", ""), reverse=True
        )
    ]
    return ProfileOut(
        level_notes=p.level_notes or "",
        goals=p.goals or "",
        topics=topics,
        misconceptions=[MisconceptionOut(**{"seen": None, **m}) for m in (p.misconceptions or [])],
        interests=list(p.interests or []),
        name=p.name or "",
        style=p.style or "",
        language=p.language or "",
        about=[n for n in (p.about or "").split(chr(10)) if n.strip()],
    )


@router.get("/api/profile", response_model=ProfileOut)
async def read_profile():
    async with Session() as db:
        profile = await memory.get_profile(db)
        await db.commit()
        return _out(profile)


@router.put("/api/profile", response_model=ProfileOut)
async def edit_profile(body: ProfileIn):
    async with Session() as db:
        profile = await memory.get_profile(db)
        if body.level_notes is not None:
            profile.level_notes = body.level_notes.strip()
        if body.goals is not None:
            profile.goals = body.goals.strip()
        if body.interests is not None:
            profile.interests = [
                i for i in dict.fromkeys(memory._name(x) for x in body.interests) if i
            ]
        if body.name is not None:
            profile.name = body.name.strip()
        if body.style is not None:
            profile.style = body.style
        if body.language is not None:
            profile.language = body.language.strip()
        if body.about is not None:
            profile.about = chr(10).join(" ".join(n.split())[:200] for n in body.about if n.strip())
        await db.commit()
        return _out(profile)


@router.put("/api/profile/topics/{name}", response_model=ProfileOut)
async def set_topic(name: str, body: TopicIn):
    async with Session() as db:
        profile = await memory.get_profile(db)
        topics = dict(profile.topics or {})
        key = memory._name(name)
        if key not in topics:
            raise HTTPException(404, "no such topic")
        topics[key] = {**topics[key], "mastery": round(body.mastery, 3)}
        profile.topics = topics
        await db.commit()
        return _out(profile)


@router.delete("/api/profile/topics/{name}", response_model=ProfileOut)
async def forget_topic(name: str):
    async with Session() as db:
        profile = await memory.get_profile(db)
        topics = dict(profile.topics or {})
        topics.pop(memory._name(name), None)
        profile.topics = topics
        await db.commit()
        return _out(profile)


@router.delete("/api/profile/misconceptions/{item_id}", response_model=ProfileOut)
async def forget_misconception(item_id: str):
    async with Session() as db:
        profile = await memory.get_profile(db)
        profile.misconceptions = [m for m in (profile.misconceptions or []) if m["id"] != item_id]
        await db.commit()
        return _out(profile)


async def _reflect_quietly(conversation_id: uuid.UUID) -> None:
    try:
        await memory.reflect(conversation_id)
    except Exception:  # noqa: BLE001 - the keeper is a bonus; a failure must never reach the learner
        pass


@router.post("/api/conversations/{conversation_id}/reflect", status_code=202)
async def reflect(conversation_id: uuid.UUID, background: BackgroundTasks):
    """Ask the Memory keeper to read this conversation (safe to call twice)."""
    background.add_task(_reflect_quietly, conversation_id)
    return {"status": "scheduled"}
