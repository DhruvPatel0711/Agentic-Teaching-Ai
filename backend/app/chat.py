"""Chat API: REST for history, WebSocket for streaming replies."""

import re
import uuid
from datetime import datetime

from fastapi import APIRouter, HTTPException, WebSocket, WebSocketDisconnect
from langchain_core.messages import AIMessage, BaseMessage, HumanMessage
from pydantic import BaseModel, Field, ValidationError
from sqlalchemy import exists, func, select

from app import board_context
from app.agent.runner import run_turn
from app.board_doc import check
from app.db import Session
from app.guard import device_allowed, local_origin
from app.models import Board, Conversation, ConversationDocument, Document, Message
from app.scenes import validate_scene

router = APIRouter()

MAX_MESSAGE_CHARS = 20_000
MAX_IMAGES = 3
MAX_IMAGE_CHARS = 2_500_000  # base64 text per picture (about 1.8 MB); the page shrinks them first
IMAGE_TYPES = {"image/jpeg", "image/png", "image/webp"}
HISTORY_MESSAGES = 30  # shortcut: last N messages only; summarise older history in M6


class ConversationOut(BaseModel):
    id: uuid.UUID
    title: str
    updated_at: datetime


class MessageOut(BaseModel):
    id: uuid.UUID
    role: str
    content: str
    provider: str | None
    model: str | None
    fallback_used: bool
    sources: list[dict] | None
    activity: list[dict] | None
    lesson: dict | None
    images: list[dict] | None
    cards: list[dict] | None
    created_at: datetime


class ImageIn(BaseModel):
    mime: str
    data: str  # base64, no prefix


class UserMessageIn(BaseModel):
    type: str
    content: str
    images: list[ImageIn] = []
    # materials picked for this one message (@ or the + menu): the answer reads only these
    documents: list[uuid.UUID] = Field(default=[], max_length=10)
    conversation_id: uuid.UUID | None = None
    board_id: uuid.UUID | None = None  # asked from a board: its blocks are context
    selected: list[str] = []
    center: tuple[float, float] | None = None


@router.get("/api/conversations", response_model=list[ConversationOut])
async def list_conversations():
    async with Session() as db:
        # A chat made only so materials could be added is hidden until it has a message or a file.
        has_message = exists().where(Message.conversation_id == Conversation.id)
        has_file = exists().where(ConversationDocument.conversation_id == Conversation.id)
        rows = await db.scalars(
            select(Conversation)
            .where(has_message | has_file)
            .order_by(Conversation.updated_at.desc())
        )
        return list(rows)


@router.get("/api/conversations/{conversation_id}/messages", response_model=list[MessageOut])
async def list_messages(conversation_id: uuid.UUID):
    async with Session() as db:
        if await db.get(Conversation, conversation_id) is None:
            raise HTTPException(404, "conversation not found")
        rows = await db.scalars(
            select(Message)
            .where(Message.conversation_id == conversation_id)
            .order_by(Message.created_at)
        )
        return list(rows)


@router.websocket("/ws")
async def chat_socket(ws: WebSocket):
    if not local_origin(ws.headers.get("origin")) or not device_allowed(ws):
        await ws.close(code=1008)  # a page on another website: refused before anything is read
        return
    await ws.accept()
    try:
        while True:
            try:
                msg = UserMessageIn.model_validate(await ws.receive_json())
            except (ValidationError, ValueError) as e:
                await ws.send_json({"type": "error", "message": f"bad message: {e}"})
                continue
            if msg.type != "user_message":
                await ws.send_json({"type": "error", "message": f"unknown type {msg.type}"})
                continue
            content = msg.content.strip()
            if not content or len(content) > MAX_MESSAGE_CHARS:
                await ws.send_json({"type": "error", "message": "message empty or too long"})
                continue
            images = [i.model_dump() for i in msg.images]
            if len(images) > MAX_IMAGES or any(
                i["mime"] not in IMAGE_TYPES
                or len(i["data"]) > MAX_IMAGE_CHARS
                or not re.fullmatch(r"[A-Za-z0-9+/=]+", i["data"])
                for i in images
            ):
                await ws.send_json(
                    {"type": "error", "message": "Pictures must be jpeg, png or webp, up to three."}
                )
                continue
            board = None
            if msg.board_id:
                board = await _board_for_turn(msg.board_id, msg.selected[:50], msg.center)
                if board is None:
                    await ws.send_json({"type": "error", "message": "That board does not exist."})
                    continue
                await ws.send_json({"type": "board_context", "seen": board["seen"]})
            conversation_id = uuid.UUID(board["conversation_id"]) if board else msg.conversation_id
            await _answer(ws, conversation_id, content, images, board, msg.documents)
    except WebSocketDisconnect:
        pass


async def _board_for_turn(
    board_id: uuid.UUID, selected: list[str], center: tuple[float, float] | None
) -> dict | None:
    async with Session() as db:
        board = await db.get(Board, board_id)
    if board is None:
        return None
    doc = check(board.doc)
    context, seen = board_context.build(doc, selected, center)
    return {
        "id": str(board.id),
        "conversation_id": str(board.conversation_id),
        "blocks": {b.id: b.type for b in doc.blocks},
        "context": context,
        "seen": seen,
    }


async def _answer(
    ws: WebSocket,
    conversation_id: uuid.UUID | None,
    content: str,
    images: list[dict] | None = None,
    board: dict | None = None,
    documents: list[uuid.UUID] | None = None,
) -> None:
    async with Session() as db:
        conv = await db.get(Conversation, conversation_id) if conversation_id else None
        if conv is None:
            conv = Conversation(title=content[:80])
            db.add(conv)
            await db.flush()
            conv.langgraph_thread_id = str(conv.id)
        if conv.title == "New chat":  # made empty so materials could be added first
            conv.title = content[:80]
        db.add(Message(conversation=conv, role="user", content=content, images=images or None))
        picked = list(await db.scalars(select(Document.id).where(Document.id.in_(documents or []))))
        for did in picked:  # a material picked for a message joins the chat's materials
            if await db.get(ConversationDocument, (conv.id, did)) is None:
                db.add(ConversationDocument(conversation_id=conv.id, document_id=did))
        await db.commit()
        rows = list(
            await db.scalars(
                select(Message)
                .where(Message.conversation_id == conv.id)
                .order_by(Message.created_at.desc())
                .limit(HISTORY_MESSAGES)
            )
        )[::-1]
        conv_id = conv.id
    await ws.send_json({"type": "conversation", "id": str(conv_id)})

    # Earlier messages, without the one just saved: they only seed a thread with no checkpoint.
    history: list[BaseMessage] = [
        HumanMessage(m.content) if m.role == "user" else AIMessage(m.content) for m in rows[:-1]
    ]
    try:
        result = await run_turn(
            ws.app.state.graph,
            conv_id,
            content,
            history,
            ws.send_json,
            images or [],
            board,
            focus=picked,
        )
    except Exception as e:  # noqa: BLE001 - report to the learner, keep the socket open
        await ws.send_json({"type": "error", "message": f"The tutor could not answer: {e}"})
        return
    if not result.text.strip():
        await ws.send_json({"type": "error", "message": "The tutor gave no answer. Try again."})
        return

    async with Session() as db:
        reply = Message(
            conversation_id=conv_id,
            role="assistant",
            content=result.text,
            agent="tutor",
            sources=result.sources or None,
            activity=result.activity or None,
            lesson=result.lesson,
            cards=result.cards or None,
            provider=result.provider,
            model=result.model,
            fallback_used=result.fallback_used,
        )
        db.add(reply)
        conv = await db.get(Conversation, conv_id)
        if conv:
            conv.updated_at = func.now()
        await db.commit()
    await ws.send_json(
        {
            "type": "message_done",
            "message_id": str(reply.id),
            "provider": reply.provider,
            "model": reply.model,
            "fallback_used": reply.fallback_used,
        }
    )


class LessonIn(BaseModel):
    scene: dict


@router.put("/api/messages/{message_id}/lesson", status_code=204)
async def save_lesson(message_id: uuid.UUID, body: LessonIn):
    """Keep a lesson as the learner left it (for example with detour steps added)."""
    report = await validate_scene(body.scene)
    if not report.ok:
        raise HTTPException(422, "That scene does not pass the checker.")
    async with Session() as db:
        message = await db.get(Message, message_id)
        if message is None or message.lesson is None:
            raise HTTPException(404, "no lesson on that message")
        message.lesson = body.scene
        await db.commit()
