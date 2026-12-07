"""Spaced review: quiz and practice blocks on boards become flashcards. The page schedules them
with FSRS (ts-fsrs) and stores each card's state here; this module only keeps cards in step with
the boards and serves the ones that are due."""

import uuid
from datetime import UTC, datetime

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from sqlalchemy import delete, func, select

from app.board_doc import BoardDoc
from app.db import Session
from app.models import Board, Flashcard

router = APIRouter()
DUE_LIMIT = 50


def cards_in(doc: BoardDoc) -> list[tuple[str, int, str, str, str]]:
    """(block id, item, front, back, topic) for every reviewable thing on a board."""
    out = []
    for b in doc.blocks:
        card = b.data.get("card") if isinstance(b.data, dict) else None
        if not isinstance(card, dict):
            continue
        topic = str(card.get("topic", ""))[:200]
        if b.type == "quiz" and isinstance(card.get("questions"), list):
            for i, q in enumerate(card["questions"][:20]):
                if not isinstance(q, dict) or not q.get("question"):
                    continue
                if q.get("mode") == "choice" and q.get("options"):
                    j = q.get("correct_index", 0)
                    right = q["options"][j] if 0 <= j < len(q["options"]) else ""
                    back = f"{right}\n\n{q.get('explanation', '')}".strip()
                else:
                    back = "\n".join(f"- {p}" for p in q.get("key_points", []))
                out.append((b.id, i, str(q["question"]), back, topic))
        elif b.type == "quiz" and card.get("question"):
            if card.get("mode") == "choice" and card.get("options"):
                i = card.get("correct_index", 0)
                right = card["options"][i] if 0 <= i < len(card["options"]) else ""
                back = f"{right}\n\n{card.get('explanation', '')}".strip()
            else:
                back = "\n".join(f"- {p}" for p in card.get("key_points", []))
            out.append((b.id, 0, str(card["question"]), back, topic))
        elif b.type == "practice":
            for i, p in enumerate(card.get("problems", [])[:20]):
                if p.get("question") and p.get("answer"):
                    back = f"{p['answer']}\n\n{p.get('explanation', '')}".strip()
                    out.append((b.id, i, str(p["question"]), back, topic))
    return out


async def sync_cards(db, board_id: uuid.UUID, doc: BoardDoc) -> None:
    """Add new cards, update changed text, drop cards whose block is gone; review state is kept."""
    wanted = {(bid, item): (front, back, topic) for bid, item, front, back, topic in cards_in(doc)}
    existing = {
        (c.block_id, c.item): c
        for c in await db.scalars(select(Flashcard).where(Flashcard.board_id == board_id))
    }
    for key, (front, back, topic) in wanted.items():
        card = existing.get(key)
        if card is None:
            db.add(
                Flashcard(
                    board_id=board_id,
                    block_id=key[0],
                    item=key[1],
                    front=front,
                    back=back,
                    topic=topic,
                )
            )
        else:
            card.front, card.back, card.topic = front, back, topic
    for key, card in existing.items():
        if key not in wanted:
            await db.delete(card)


class CardOut(BaseModel):
    id: uuid.UUID
    board_id: uuid.UUID
    board_title: str
    front: str
    back: str
    topic: str
    state: dict | None
    due: datetime


@router.get("/api/review/due", response_model=list[CardOut])
async def due_cards():
    now = datetime.now(UTC)
    async with Session() as db:
        rows = (
            await db.execute(
                select(Flashcard, Board.title)
                .join(Board, Board.id == Flashcard.board_id)
                .where(Flashcard.due <= now)
                .order_by(Flashcard.due)
                .limit(DUE_LIMIT)
            )
        ).all()
    return [
        CardOut(
            id=c.id,
            board_id=c.board_id,
            board_title=t,
            front=c.front,
            back=c.back,
            topic=c.topic,
            state=c.state,
            due=c.due,
        )
        for c, t in rows
    ]


@router.get("/api/review/count")
async def due_count() -> dict:
    async with Session() as db:
        n = await db.scalar(
            select(func.count()).select_from(Flashcard).where(Flashcard.due <= datetime.now(UTC))
        )
        total = await db.scalar(select(func.count()).select_from(Flashcard))
    return {"due": n or 0, "total": total or 0}


class Reviewed(BaseModel):
    state: dict
    due: datetime


@router.put("/api/review/{card_id}", status_code=204)
async def reviewed(card_id: uuid.UUID, body: Reviewed):
    """Store the FSRS state the page computed after the learner rated a card."""
    async with Session() as db:
        card = await db.get(Flashcard, card_id)
        if card is None:
            raise HTTPException(404, "card not found")
        card.state = body.state
        card.due = body.due if body.due.tzinfo else body.due.replace(tzinfo=UTC)
        await db.commit()


async def drop_board(db, board_id: uuid.UUID) -> None:
    await db.execute(delete(Flashcard).where(Flashcard.board_id == board_id))
