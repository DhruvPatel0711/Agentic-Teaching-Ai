"""Chat API: REST for history, WebSocket for streaming replies."""

import uuid
from datetime import datetime

from fastapi import APIRouter, HTTPException, WebSocket, WebSocketDisconnect
from langchain_core.messages import AIMessage, BaseMessage, HumanMessage, SystemMessage
from pydantic import BaseModel, ValidationError
from sqlalchemy import func, select

from app.db import Session
from app.llm import StreamResult, stream_chat
from app.models import Conversation, Message
from app.prompts import load_prompt
from app.rag.answer import answer_messages, retrieve

router = APIRouter()

MAX_MESSAGE_CHARS = 20_000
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
    created_at: datetime


class UserMessageIn(BaseModel):
    type: str
    content: str
    conversation_id: uuid.UUID | None = None
    use_materials: bool = False  # M2 replaces this switch with the tutor deciding


@router.get("/api/conversations", response_model=list[ConversationOut])
async def list_conversations():
    async with Session() as db:
        rows = await db.scalars(select(Conversation).order_by(Conversation.updated_at.desc()))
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
            await _answer(ws, msg.conversation_id, content, msg.use_materials)
    except WebSocketDisconnect:
        pass


async def _answer(
    ws: WebSocket, conversation_id: uuid.UUID | None, content: str, use_materials: bool
) -> None:
    async with Session() as db:
        conv = await db.get(Conversation, conversation_id) if conversation_id else None
        if conv is None:
            conv = Conversation(title=content[:80])
            db.add(conv)
        db.add(Message(conversation=conv, role="user", content=content))
        await db.commit()
        history = list(
            await db.scalars(
                select(Message)
                .where(Message.conversation_id == conv.id)
                .order_by(Message.created_at.desc())
                .limit(HISTORY_MESSAGES)
            )
        )[::-1]
        conv_id = conv.id
    await ws.send_json({"type": "conversation", "id": str(conv_id)})

    history_lc: list[BaseMessage] = [
        HumanMessage(m.content) if m.role == "user" else AIMessage(m.content) for m in history
    ]
    sources: list[dict] | None = None
    result = StreamResult()
    try:
        if use_materials:

            async def status(text: str) -> None:
                await ws.send_json({"type": "status", "text": text})

            found = await retrieve(content, history_lc, status)
            sources = [
                {
                    "n": n,
                    "chunk_id": str(h.chunk_id),
                    "document_id": str(h.document_id),
                    "title": h.title,
                    "heading_path": h.heading_path,
                    "page": h.page,
                }
                for n, h in enumerate(found.hits, start=1)
            ]
            await ws.send_json({"type": "sources", "items": sources})
            lc, prompt_hash = answer_messages(content, history_lc, found.hits)
            task, prompt_name, agent = "rag_answer", "rag_answer", "researcher"
        else:
            system, prompt_hash = load_prompt("tutor")
            lc = [SystemMessage(system), *history_lc]
            task, prompt_name, agent = "tutor_chat", "tutor", "tutor"
        async for text in stream_chat(
            task, lc, result, prompt_name=prompt_name, prompt_hash=prompt_hash, agent=agent
        ):
            await ws.send_json({"type": "token", "text": text})
    except Exception as e:  # noqa: BLE001 - report to the learner, keep the socket open
        await ws.send_json({"type": "error", "message": f"The tutor could not answer: {e}"})
        if not result.text:
            return

    async with Session() as db:
        reply = Message(
            conversation_id=conv_id,
            role="assistant",
            content=result.text,
            agent="researcher" if use_materials else "tutor",
            sources=sources,
            provider=result.route.provider if result.route else None,
            model=result.route.model if result.route else None,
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
