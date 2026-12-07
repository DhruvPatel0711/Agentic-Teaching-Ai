"""What the Tutor remembers about the learner.

Two sources feed one editable profile:
- quiz results are recorded as they happen, by plain rules (no model);
- a Memory keeper reads a finished conversation and notes topics, struggles and interests.
The learner can read and edit everything (see profile.py), and the Tutor reads it at the start of
every turn, so an edit changes the next session.
"""

import uuid
from datetime import UTC, datetime
from typing import Literal

from langchain_core.messages import HumanMessage, SystemMessage
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import Session
from app.llm import complete_structured
from app.models import Conversation, LearnerProfile, Message, Observation
from app.prompts import load_prompt

MAX_MISCONCEPTIONS = 20
MAX_INTERESTS = 10
MAX_TOPICS = 60
VERDICT_SCORE = {"correct": 1.0, "partly_correct": 0.5, "incorrect": 0.0}
SIGNAL_NUDGE = {"covered": 0.0, "struggled": -0.15, "mastered": 0.15}


MAX_ABOUT = 6  # notes kept on how the learner learns; the oldest goes first


class TopicNote(BaseModel):
    name: str = Field(max_length=80)
    signal: Literal["covered", "struggled", "mastered"]


class MisconceptionNote(BaseModel):
    topic: str = Field(max_length=80)
    text: str = Field(max_length=240)


class Reflection(BaseModel):
    topics: list[TopicNote] = Field(default_factory=list, max_length=6)
    misconceptions: list[MisconceptionNote] = Field(default_factory=list, max_length=4)
    interests: list[str] = Field(default_factory=list, max_length=4)
    level_note: str = Field(default="", max_length=200)
    learner_note: str = Field(default="", max_length=200)


def _now() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


def _name(text: str) -> str:
    return " ".join(text.lower().split())[:80]


def update_mastery(old: float | None, score: float) -> float:
    """A running estimate: a new result counts for 40%, the past for 60%. Unknown starts at 0.5."""
    base = 0.5 if old is None else old
    return round(min(1.0, max(0.0, 0.6 * base + 0.4 * score)), 3)


def _touch(
    profile: LearnerProfile, topic: str, mastery: float | None = None, nudge: float = 0.0
) -> None:
    topics = dict(profile.topics or {})
    name = _name(topic)
    if not name:
        return
    entry = dict(topics.get(name) or {"mastery": 0.3, "evidence": 0})
    if mastery is not None:
        entry["mastery"] = mastery
    else:
        entry["mastery"] = round(min(1.0, max(0.0, entry["mastery"] + nudge)), 3)
    entry["evidence"] = int(entry.get("evidence", 0)) + 1
    entry["last_seen"] = _now()
    topics[name] = entry
    if len(topics) > MAX_TOPICS:  # forget the stalest
        oldest = min(topics, key=lambda k: topics[k].get("last_seen", ""))
        topics.pop(oldest)
    profile.topics = topics


def _add_misconception(profile: LearnerProfile, topic: str, text: str) -> bool:
    text = " ".join(text.split())
    items = list(profile.misconceptions or [])
    if not text or any(_name(m["text"]) == _name(text) for m in items):
        return False
    items.append(
        {"id": str(uuid.uuid4()), "topic": _name(topic), "text": text[:240], "seen": _now()}
    )
    profile.misconceptions = items[-MAX_MISCONCEPTIONS:]
    return True


def apply_reflection(profile: LearnerProfile, r: Reflection) -> None:
    """Merge what the Memory keeper noticed into the profile. Pure: no database, no model."""
    for t in r.topics:
        _touch(profile, t.name, nudge=SIGNAL_NUDGE[t.signal])
    for m in r.misconceptions:
        _add_misconception(profile, m.topic, m.text)
    mine = [i for i in (profile.interests or [])]
    for i in r.interests:
        n = _name(i)
        if n and n not in mine:
            mine.append(n)
    profile.interests = mine[-MAX_INTERESTS:]
    if r.level_note.strip() and not (profile.level_notes or "").strip():
        profile.level_notes = r.level_note.strip()  # never overwrite what the learner wrote
    note = " ".join(r.learner_note.split())
    if note:
        notes = [n for n in (profile.about or "").split("\n") if n.strip() and n != note]
        profile.about = "\n".join([*notes, note][-MAX_ABOUT:])


async def get_profile(db: AsyncSession) -> LearnerProfile:
    profile = await db.get(LearnerProfile, 1)
    if profile is None:
        profile = LearnerProfile(
            id=1,
            level_notes="",
            goals="",
            topics={},
            misconceptions=[],
            interests=[],
            name="",
            style="",
            language="",
            about="",
        )
        db.add(profile)
        await db.flush()
    return profile


def _band(mastery: float) -> str:
    return "confident" if mastery >= 0.7 else "learning" if mastery >= 0.4 else "new or shaky"


STYLES = {
    "brief": "Keep answers short: the key idea first, a few sentences, no long lists.",
    "balanced": "",
    "thorough": "Give full explanations: build the idea step by step with an example.",
}


def summary(profile: LearnerProfile) -> str:
    """A short text for the Tutor's instructions; empty when nothing is known."""
    lines: list[str] = []
    if (profile.name or "").strip():
        lines.append(f"Call the learner: {profile.name.strip()}")
    if STYLES.get(profile.style or ""):
        lines.append(f"Answer style: {STYLES[profile.style]}")
    if (profile.language or "").strip():
        lines.append(f"Answer in: {profile.language.strip()}")
    if (profile.about or "").strip():
        lines.append("How they learn: " + " ".join(profile.about.split("\n")))
    if (profile.level_notes or "").strip():
        lines.append(f"Level: {profile.level_notes.strip()}")
    if (profile.goals or "").strip():
        lines.append(f"Goals: {profile.goals.strip()}")
    topics = sorted(
        (profile.topics or {}).items(), key=lambda kv: kv[1].get("last_seen", ""), reverse=True
    )[:8]
    if topics:
        lines.append(
            "Topics so far: " + "; ".join(f"{n} ({_band(t['mastery'])})" for n, t in topics)
        )
    mis = (profile.misconceptions or [])[-5:]
    if mis:
        lines.append(
            "Past misconceptions to watch for: "
            + "; ".join(f"{m['text']} [{m['topic']}]" for m in mis)
        )
    if profile.interests:
        lines.append("Interests (use for examples): " + ", ".join(profile.interests[-6:]))
    return "\n".join(lines)


async def profile_summary() -> str:
    async with Session() as db:
        return summary(await get_profile(db))


async def record_quiz(
    topic: str, verdict: str, misconception: str | None, conversation_id: uuid.UUID | None = None
) -> None:
    """A graded answer: update the topic's mastery and keep the evidence."""
    score = VERDICT_SCORE.get(verdict)
    if score is None:
        return
    async with Session() as db:
        profile = await get_profile(db)
        old = (profile.topics or {}).get(_name(topic), {}).get("mastery")
        _touch(profile, topic, mastery=update_mastery(old, score))
        db.add(
            Observation(
                conversation_id=conversation_id,
                kind="quiz",
                topic=_name(topic),
                detail=verdict,
                score=score,
            )
        )
        if misconception and _add_misconception(profile, topic, misconception):
            db.add(
                Observation(
                    conversation_id=conversation_id,
                    kind="misconception",
                    topic=_name(topic),
                    detail=misconception,
                )
            )
        await db.commit()


async def reflect(conversation_id: uuid.UUID) -> str:
    """Read a conversation the keeper has not read yet and update the profile."""
    async with Session() as db:
        conv = await db.get(Conversation, conversation_id)
        if conv is None:
            return "missing"
        rows = list(
            await db.scalars(
                select(Message)
                .where(Message.conversation_id == conversation_id)
                .order_by(Message.created_at)
            )
        )
        if len(rows) < 2 or len(rows) <= conv.reflected_count:
            return "nothing new"
        count = len(rows)
        transcript = "\n".join(
            f"{'Learner' if m.role == 'user' else 'Tutor'}: {m.content[:600]}" for m in rows[-30:]
        )
    system, digest = load_prompt("memory_keeper")
    async with Session() as db:
        known = summary(await get_profile(db)) or "(nothing yet)"
    result, _, _ = await complete_structured(
        "memory",
        [
            SystemMessage(system),
            HumanMessage(f"What is already known:\n{known}\n\nConversation:\n{transcript}"),
        ],
        Reflection,
        prompt_name="memory_keeper",
        prompt_hash=digest,
        agent="memory",
    )
    async with Session() as db:
        profile = await get_profile(db)
        apply_reflection(profile, result)
        for t in result.topics:
            db.add(
                Observation(
                    conversation_id=conversation_id,
                    kind="topic",
                    topic=_name(t.name),
                    detail=t.signal,
                )
            )
        for m in result.misconceptions:
            db.add(
                Observation(
                    conversation_id=conversation_id,
                    kind="misconception",
                    topic=_name(m.topic),
                    detail=m.text,
                )
            )
        for i in result.interests:
            db.add(
                Observation(conversation_id=conversation_id, kind="interest", topic=None, detail=i)
            )
        conv = await db.get(Conversation, conversation_id)
        if conv:
            conv.reflected_count = count
        await db.commit()
    return "updated"
