"""Run one learner message through the graph and stream what happens."""

import re
import uuid
from collections import defaultdict
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field

from langchain_core.messages import BaseMessage, HumanMessage, RemoveMessage
from sqlalchemy import func, select

from app import memory
from app.agent.text import normalize_citations
from app.db import Session
from app.models import Chunk, ConversationDocument, Document
from app.rag.embed import embed_query

Emit = Callable[[dict], Awaitable[None]]


@dataclass
class TurnResult:
    text: str = ""
    sources: list[dict] = field(default_factory=list)
    activity: list[dict] = field(default_factory=list)
    cards: list[dict] = field(default_factory=list)  # quiz, practice, maths, document cards
    lesson: dict | None = None  # scene the Visualizer built for this reply
    provider: str | None = None
    model: str | None = None
    fallback_used: bool = False
    citations_added: bool = False  # the model forgot to cite, so we listed the sources


async def conversation_documents(conversation_id: uuid.UUID) -> list[uuid.UUID]:
    """The materials this conversation may use."""
    async with Session() as db:
        return list(
            await db.scalars(
                select(ConversationDocument.document_id).where(
                    ConversationDocument.conversation_id == conversation_id
                )
            )
        )


async def ready_materials(only: list[uuid.UUID]) -> list[str]:
    """One line per ready document: its title and the section headings it covers, so the Tutor
    can tell whether a question is about something the learner uploaded."""
    async with Session() as db:
        titles = list(
            await db.scalars(
                select(Document.title)
                .where(Document.status == "ready", Document.id.in_(only))
                .order_by(Document.title)
            )
        )
        rows = (
            await db.execute(
                select(Document.title, Chunk.heading_path, func.min(Chunk.ordinal))
                .join(Chunk, Chunk.document_id == Document.id)
                .where(Document.status == "ready", Document.id.in_(only), Chunk.heading_path != "")
                .group_by(Document.title, Chunk.heading_path)
                .order_by(Document.title, func.min(Chunk.ordinal))
                .limit(400)
            )
        ).all()
    topics: dict[str, list[str]] = defaultdict(list)
    for title, path, _ in rows:
        name = path.split(" > ")[-1]
        if name not in topics[title] and len(topics[title]) < 12:
            topics[title].append(name)
    return [f"{t} (covers: {', '.join(topics[t])})" if topics[t] else t for t in titles]


MATCH_DISTANCE = 0.35  # cosine distance; measured: covered questions 0.20-0.34, others 0.37+


async def materials_hint(question: str, only: list[uuid.UUID]) -> str | None:
    """If the question closely matches something the learner uploaded, say where.

    Models sometimes answer from memory even though the learner's own notes cover the
    question. This costs one local embedding and tells the Tutor to look first.
    """
    try:
        vector = await embed_query(question[:2000])
    except Exception:  # noqa: BLE001 - Ollama may be off; the Tutor can still decide alone
        return None
    distance = Chunk.embedding.cosine_distance(vector)
    async with Session() as db:
        row = (
            await db.execute(
                select(Document.title, Chunk.heading_path, distance.label("d"))
                .join(Document, Document.id == Chunk.document_id)
                .where(Chunk.document_id.in_(only))
                .order_by(distance)
                .limit(1)
            )
        ).first()
    if row is None or row.d > MATCH_DISTANCE:
        return None
    where = " > ".join(x for x in (row.title, row.heading_path.split(" > ")[-1]) if x)
    return (
        "The learner's materials appear to cover this question "
        f"(closest section: {where}). Call search_materials first, then answer from the "
        "passages and cite them."
    )


def human_message(content: str, images: list[dict]) -> HumanMessage:
    """The learner's message; with pictures it carries them as image parts next to the text."""
    if not images:
        return HumanMessage(content)
    parts: list = [{"type": "text", "text": content}]
    parts += [
        {"type": "image_url", "image_url": {"url": f"data:{i['mime']};base64,{i['data']}"}}
        for i in images
    ]
    return HumanMessage(content=parts)


async def run_turn(
    graph,
    conversation_id: uuid.UUID,
    content: str,
    history: list[BaseMessage],
    emit: Emit,
    images: list[dict] | None = None,
    board: dict | None = None,
    focus: list[uuid.UUID] | None = None,
) -> TurnResult:
    """`history` holds earlier messages from the database; it only seeds a thread that has no
    checkpoint yet (for example a conversation from before the graph existed)."""
    config = {"configurable": {"thread_id": str(conversation_id)}, "recursion_limit": 30}
    snapshot = await graph.aget_state(config)
    before = snapshot.values.get("messages") if snapshot.values else None
    seed = [] if before else history
    known_ids = {m.id for m in before or []}

    # materials picked for this message narrow the search to them; otherwise all of the chat's
    allowed = focus or await conversation_documents(conversation_id)
    materials = await ready_materials(allowed) if allowed else []
    turn_input = {
        "messages": [*seed, human_message(content, images or [])],
        "sources": [],
        "steps": 0,
        "materials": materials,
        "document_ids": [str(d) for d in allowed],
        "profile": await memory.profile_summary(),
        "conversation_id": str(conversation_id),
        "hint": await materials_hint(content, allowed) if materials else None,
        "board": board,
    }
    result = TurnResult()
    segment = ""  # text of the Tutor call in progress; a tool call after it discards it
    try:
        async for event in graph.astream(turn_input, config, stream_mode="custom"):
            kind = event.get("type")
            if kind == "token":
                segment += event["text"]
            elif kind == "reset":
                segment = ""
            elif kind == "activity":
                result.activity.append({"agent": event["agent"], "text": event["text"]})
            elif kind == "lesson":
                result.lesson = event["scene"]
            elif kind == "card":
                result.cards.append(event["card"])
            elif kind == "sources":
                result.sources = event["items"]
            elif kind == "model":
                result.provider = event["provider"]
                result.model = event["model"]
                result.fallback_used = event["fallback_used"]
            await emit(event)
    except Exception:
        await _rollback(graph, config, known_ids)
        raise
    result.text = normalize_citations(segment)
    if result.sources and not re.search(r"\[\d{1,2}\]", result.text):
        # The answer used the Researcher's passages but cites none: list them so they are clickable.
        numbers = " ".join(f"[{s['n']}]" for s in result.sources)
        suffix = f"\n\n*Sources consulted:* {numbers}"
        await emit({"type": "token", "text": suffix})
        result.text += suffix
        result.citations_added = True
    return result


async def _rollback(graph, config: dict, known_ids: set) -> None:
    """After a failed turn, drop its half-finished messages so the thread stays valid
    (a tool call without its tool result would make every later model call fail)."""
    try:
        snapshot = await graph.aget_state(config)
        added = [m for m in snapshot.values.get("messages", []) if m.id not in known_ids]
        if added:
            await graph.aupdate_state(
                config, {"messages": [RemoveMessage(id=m.id) for m in added if m.id]}
            )
    except Exception:  # noqa: BLE001 - best effort; the original error is what matters
        pass
