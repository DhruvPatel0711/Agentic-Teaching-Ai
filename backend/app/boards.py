"""Boards API: one canvas per chat, saved whole with a version number."""

import uuid
from datetime import datetime, timedelta

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import delete, select

from app.board_doc import BoardError, check, empty_doc, materials, scene_digests
from app.db import Session
from app.models import Board, BoardSnapshot, Conversation, ConversationDocument, Document
from app.review import sync_cards
from app.scenes import validate_scene

router = APIRouter()


class BoardSummary(BaseModel):
    id: uuid.UUID
    title: str
    conversation_id: uuid.UUID
    updated_at: datetime
    blocks: list[dict]  # id, type, x, y, w, h only: enough to draw a preview


class BoardOut(BaseModel):
    id: uuid.UUID
    title: str
    conversation_id: uuid.UUID
    version: int
    doc: dict


class NewBoard(BaseModel):
    title: str = Field(default="Untitled board", max_length=200)


class SaveBoard(BaseModel):
    version: int
    doc: dict
    title: str | None = Field(default=None, max_length=200)


def _out(b: Board) -> BoardOut:
    return BoardOut(
        id=b.id, title=b.title, conversation_id=b.conversation_id, version=b.version, doc=b.doc
    )


@router.get("/api/boards", response_model=list[BoardSummary])
async def list_boards():
    async with Session() as db:
        rows = list(await db.scalars(select(Board).order_by(Board.updated_at.desc())))
    keys = ("id", "type", "x", "y", "w", "h")
    return [
        BoardSummary(
            id=b.id,
            title=b.title,
            conversation_id=b.conversation_id,
            updated_at=b.updated_at,
            blocks=[{k: blk.get(k) for k in keys} for blk in b.doc.get("blocks", [])[:200]],
        )  # fmt: skip
        for b in rows
    ]


@router.post("/api/boards", response_model=BoardOut, status_code=201)
async def create_board(body: NewBoard | None = None):
    """A new board with its own chat behind it (the chat holds the tutor's history)."""
    title = (body.title if body else "Untitled board").strip() or "Untitled board"
    async with Session() as db:
        conv = Conversation(title=title[:80])
        db.add(conv)
        await db.flush()
        conv.langgraph_thread_id = str(conv.id)
        board = Board(conversation_id=conv.id, title=title, doc=empty_doc())
        db.add(board)
        await db.commit()
        await db.refresh(board)
        return _out(board)


@router.get("/api/boards/{board_id}", response_model=BoardOut)
async def get_board(board_id: uuid.UUID):
    async with Session() as db:
        board = await db.get(Board, board_id)
    if board is None:
        raise HTTPException(404, "board not found")
    return _out(board)


@router.put("/api/boards/{board_id}", response_model=BoardOut)
async def save_board(board_id: uuid.UUID, body: SaveBoard):
    """Save the whole document. A stale version is refused (another tab saved in between)."""
    try:
        doc = check(body.doc)
    except BoardError as e:
        raise HTTPException(422, str(e)) from e
    async with Session() as db:
        board = await db.get(Board, board_id, with_for_update=True)
        if board is None:
            raise HTTPException(404, "board not found")
        if body.version != board.version:
            raise HTTPException(409, "This board changed in another tab.")
        old = check(board.doc)
        # only scenes that are new or changed go through the scene checker
        before = scene_digests(old)
        for block_id, digest in scene_digests(doc).items():
            if before.get(block_id) != digest:
                scene = next(b for b in doc.blocks if b.id == block_id).data["scene"]
                report = await validate_scene(scene)
                if not report.ok:
                    raise HTTPException(422, f"Scene block {block_id} does not pass the checker.")
        await _sync_materials(db, board.conversation_id, materials(old), materials(doc))
        await sync_cards(db, board.id, doc)
        board.doc = doc.model_dump()
        board.version += 1
        if body.title:
            board.title = body.title.strip() or board.title
        await db.commit()
        await db.refresh(board)
        return _out(board)


async def _sync_materials(
    db, conversation_id: uuid.UUID, before: set[str], after: set[str]
) -> None:
    """Material blocks are how a board's chat gets its materials: add and remove links to match.
    Only the difference to the last save is applied, so links made elsewhere are left alone."""
    for doc_id in after - before:
        did = uuid.UUID(doc_id)
        if await db.get(Document, did) is None:
            raise HTTPException(
                422, "A material block points at a file that is not in the library."
            )
        if await db.get(ConversationDocument, (conversation_id, did)) is None:
            db.add(ConversationDocument(conversation_id=conversation_id, document_id=did))
    for doc_id in before - after:
        await db.execute(
            delete(ConversationDocument).where(
                ConversationDocument.conversation_id == conversation_id,
                ConversationDocument.document_id == uuid.UUID(doc_id),
            )
        )


@router.delete("/api/boards/{board_id}", status_code=204)
async def delete_board(board_id: uuid.UUID):
    """Deleting a board deletes its chat too; library files stay."""
    async with Session() as db:
        board = await db.get(Board, board_id)
        if board is None:
            return
        conv = await db.get(Conversation, board.conversation_id)
        await db.delete(board)
        if conv is not None:
            await db.delete(conv)
        await db.commit()


KEEP_RECENT = 50
KEEP_DAYS = 30


class SnapshotIn(BaseModel):
    reason: str = Field(pattern=r"^(tutor|timer|manual|migration)$")
    doc: dict


class SnapshotOut(BaseModel):
    id: uuid.UUID
    reason: str
    created_at: datetime
    blocks: int


@router.post("/api/boards/{board_id}/snapshots", response_model=SnapshotOut, status_code=201)
async def create_snapshot(board_id: uuid.UUID, body: SnapshotIn):
    """A restore point. Kept: the newest 50, plus the first of each day for 30 days."""
    try:
        doc = check(body.doc)
    except BoardError as e:
        raise HTTPException(422, str(e)) from e
    async with Session() as db:
        if await db.get(Board, board_id) is None:
            raise HTTPException(404, "board not found")
        snap = BoardSnapshot(board_id=board_id, reason=body.reason, doc=doc.model_dump())
        db.add(snap)
        await db.flush()
        rows = list(
            await db.scalars(
                select(BoardSnapshot)
                .where(BoardSnapshot.board_id == board_id)
                .order_by(BoardSnapshot.created_at.desc())
            )
        )
        days: set = set()
        cutoff = datetime.now() - timedelta(days=KEEP_DAYS)
        for i, row in enumerate(rows):
            day = row.created_at.date() if row.created_at else None
            keep = i < KEEP_RECENT or (
                row.created_at and row.created_at > cutoff and day not in days
            )
            if day is not None:
                days.add(day)
            if not keep:
                await db.delete(row)
        await db.commit()
        await db.refresh(snap)
        return SnapshotOut(
            id=snap.id, reason=snap.reason, created_at=snap.created_at, blocks=len(doc.blocks)
        )


@router.get("/api/boards/{board_id}/snapshots", response_model=list[SnapshotOut])
async def list_snapshots(board_id: uuid.UUID):
    async with Session() as db:
        rows = list(
            await db.scalars(
                select(BoardSnapshot)
                .where(BoardSnapshot.board_id == board_id)
                .order_by(BoardSnapshot.created_at.desc())
            )
        )
    return [
        SnapshotOut(
            id=r.id, reason=r.reason, created_at=r.created_at, blocks=len(r.doc.get("blocks", []))
        )
        for r in rows
    ]


@router.get("/api/board-migration")
async def migration_status() -> dict:
    """How many chats have no board yet."""
    from app.board_migrate import chats_without_boards

    return {"chats": len(await chats_without_boards())}


@router.post("/api/board-migration")
async def migrate_all() -> dict:
    """A board for every chat that has none. Safe to repeat: chats with a board are skipped."""
    from app.board_migrate import board_for_chat, chats_without_boards

    made = failed = 0
    for conv_id in await chats_without_boards():
        try:
            _, created = await board_for_chat(conv_id)
            made += created
        except (BoardError, LookupError):
            failed += 1
    return {"made": made, "failed": failed}


@router.post("/api/conversations/{conversation_id}/board", response_model=BoardOut)
async def board_for_conversation(conversation_id: uuid.UUID):
    """The board of a chat, made from its messages the first time."""
    from app.board_migrate import board_for_chat

    try:
        board, _ = await board_for_chat(conversation_id)
    except LookupError as e:
        raise HTTPException(404, str(e)) from e
    except BoardError as e:
        raise HTTPException(422, f"This chat could not become a board: {e}") from e
    return _out(board)


@router.get("/api/boards/{board_id}/snapshots/{snapshot_id}")
async def get_snapshot(board_id: uuid.UUID, snapshot_id: uuid.UUID):
    async with Session() as db:
        snap = await db.get(BoardSnapshot, snapshot_id)
    if snap is None or snap.board_id != board_id:
        raise HTTPException(404, "restore point not found")
    return {
        "id": str(snap.id),
        "reason": snap.reason,
        "created_at": snap.created_at,
        "doc": snap.doc,
    }
