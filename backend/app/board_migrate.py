"""Turn a chat into a board: each question and answer become notes, the answer's cards and visual
sit to its right, and the chat's materials go in a frame on the left. Messages are not touched."""

import uuid

from sqlalchemy import select

from app.board_doc import check
from app.db import Session
from app.models import Board, BoardSnapshot, Conversation, ConversationDocument, Document, Message
from app.review import sync_cards
from app.scenes import validate_scene

CARD_TYPES = {"quiz", "practice", "choices", "math", "document", "file"}
SIZES = {
    "quiz": (600, 720), "practice": (600, 600), "choices": (520, 220), "math": (560, 520),
    "document": (560, 480), "file": (380, 110), "scene": (680, 560),
}  # fmt: skip
GAP = 60
OLD_SCENE = (
    "*This visual was made in an older format and cannot be shown here. It is still in the chat.*"
)


def _id(prefix: str) -> str:
    return f"{prefix}_{uuid.uuid4().hex[:8]}"


def _answer_height(text: str) -> int:
    lines = sum(max(1, len(line) // 60 + 1) for line in text.split("\n"))
    return max(160, min(900, 60 + lines * 24))


def turns(messages: list[dict], y: int, x0: int = 0) -> tuple[list[dict], list[dict], int]:
    """One block per question and answer (the question on top), what the answer made to its right.

    `messages` are dicts with role, content, cards, lesson and (optionally) id. Returns the blocks,
    the connectors and the y below the last row.
    """
    blocks, edges = [], []
    question = None
    for m in messages:
        if m["role"] == "user":
            question = m["content"][:2000]
            continue
        h = _answer_height(m["content"]) + (24 * (len(question or "") // 60 + 1) if question else 0)
        data = {"text": m["content"][:20_000], "format": "markdown", "role": "answer"}
        if question:
            data["question"] = question
        if m.get("id"):
            data["message_id"] = str(m["id"])
        a = {"id": _id("a"), "type": "note", "x": x0, "y": y, "w": 480, "h": min(h, 900), "by": "tutor", "data": data}  # fmt: skip  # noqa: E501
        blocks.append(a)
        made = []
        if m.get("lesson"):
            made.append(("scene", {"scene": m["lesson"]}, "shows"))
        for card in m.get("cards") or []:
            kind = card.get("kind")
            if kind in CARD_TYPES:
                made.append(
                    (kind, {"card": card}, "quiz for" if kind in ("quiz", "practice") else "shows")
                )
        mx, row_h = a["x"] + a["w"] + GAP, a["h"]
        for kind, data, label in made:
            w, hh = SIZES[kind]
            b = {"id": _id("b"), "type": kind, "x": mx, "y": y, "w": w, "h": hh, "by": "tutor", "data": data}  # fmt: skip  # noqa: E501
            blocks.append(b)
            edges.append({"id": _id("e"), "source": a["id"], "target": b["id"], "label": label, "by": "tutor"})  # fmt: skip  # noqa: E501
            mx += w + GAP
            row_h = max(row_h, hh)
        y += row_h + 80
        question = None
    return blocks, edges, y


def layout(messages: list[dict], materials: list[tuple[str, str]]) -> dict:
    """Blocks and connectors for a chat. `messages` are dicts with role, content, cards, lesson."""
    blocks, edges = [], []
    if materials:
        fx, fy = -460, 0
        inner = []
        for i, (doc_id, title) in enumerate(materials):
            b = {"id": _id("m"), "type": "material", "x": fx + 40, "y": fy + 70 + i * 130, "w": 340, "h": 110, "data": {"document_id": doc_id, "title": title}}  # fmt: skip  # noqa: E501
            inner.append(b)
        h = 70 + len(materials) * 130 + 20
        blocks.append(
            {
                "id": _id("f"),
                "type": "frame",
                "x": fx,
                "y": fy,
                "w": 420,
                "h": h,
                "data": {"title": "Materials"},
            }
        )
        blocks.extend(inner)
    turn_blocks, turn_edges, _ = turns(messages, 0)
    blocks += turn_blocks
    edges += turn_edges
    return {
        "schemaVersion": 1,
        "view": {"x": 0, "y": 0, "zoom": 1},
        "blocks": blocks,
        "edges": edges,
    }


async def board_for_chat(conversation_id: uuid.UUID) -> tuple[Board, bool]:
    """The chat's board, made now if it has none. Returns (board, created)."""
    async with Session() as db:
        existing = await db.scalar(select(Board).where(Board.conversation_id == conversation_id))
        if existing:
            await _add_new_turns(db, existing)
            return existing, False
        conv = await db.get(Conversation, conversation_id)
        if conv is None:
            raise LookupError("conversation not found")
        rows = list(
            await db.scalars(
                select(Message)
                .where(Message.conversation_id == conversation_id)
                .order_by(Message.created_at)
            )
        )
        mats = (
            await db.execute(
                select(Document.id, Document.title)
                .join(ConversationDocument, ConversationDocument.document_id == Document.id)
                .where(ConversationDocument.conversation_id == conversation_id)
            )
        ).all()
        doc = layout(
            [
                {
                    "role": r.role,
                    "content": r.content,
                    "cards": r.cards,
                    "lesson": r.lesson,
                    "id": r.id,
                }  # fmt: skip  # noqa: E501
                for r in rows
            ],
            [(str(i), t) for i, t in mats],
        )
        for b in doc[
            "blocks"
        ]:  # visuals made before a later checker rule changed are left out, not broken
            if b["type"] == "scene" and not (await validate_scene(b["data"]["scene"])).ok:
                b["type"], b["w"], b["h"] = "note", 420, 120
                b["data"] = {
                    "text": OLD_SCENE,
                    "format": "markdown",
                }
        valid = check(doc).model_dump()
        board = Board(conversation_id=conversation_id, title=conv.title[:200] or "Chat", doc=valid)
        db.add(board)
        await db.flush()
        db.add(BoardSnapshot(board_id=board.id, reason="migration", doc=valid))
        await sync_cards(db, board.id, check(valid))
        await db.commit()
        await db.refresh(board)
        return board, True


async def _add_new_turns(db, board: Board) -> None:
    """Turns asked in the chat view since the board was made go below what is on the board."""
    doc = board.doc
    known = {b["data"].get("message_id") for b in doc["blocks"]}
    rows = list(
        await db.scalars(
            select(Message)
            .where(Message.conversation_id == board.conversation_id)
            .order_by(Message.created_at)
        )
    )
    fresh: list[dict] = []
    pending_question = None
    for r in rows:
        if r.role == "user":
            pending_question = r
        elif str(r.id) not in known:
            if pending_question is not None:
                fresh.append({"role": "user", "content": pending_question.content})
            fresh.append({"role": r.role, "content": r.content, "cards": r.cards, "lesson": r.lesson, "id": r.id})  # fmt: skip  # noqa: E501
            pending_question = None
        else:
            pending_question = None
    if not fresh:
        return
    bottom = max((b["y"] + b["h"] for b in doc["blocks"] if b["type"] != "frame"), default=-80) + 80
    left = min((b["x"] for b in doc["blocks"] if b["type"] == "note"), default=0)
    blocks, edges, _ = turns(fresh, bottom, left)
    for b in blocks:
        if b["type"] == "scene" and not (await validate_scene(b["data"]["scene"])).ok:
            b["type"], b["w"], b["h"] = "note", 420, 120
            b["data"] = {"text": OLD_SCENE, "format": "markdown"}
    valid = check({**doc, "blocks": doc["blocks"] + blocks, "edges": doc["edges"] + edges})
    board.doc = valid.model_dump()
    board.version += 1
    await sync_cards(db, board.id, valid)
    await db.commit()
    await db.refresh(board)


async def chats_without_boards() -> list[uuid.UUID]:
    async with Session() as db:
        has_board = select(Board.conversation_id)
        with_messages = select(Message.conversation_id).distinct()
        return list(
            await db.scalars(
                select(Conversation.id)
                .where(Conversation.id.in_(with_messages), Conversation.id.not_in(has_board))
                .order_by(Conversation.updated_at.desc())
            )
        )
