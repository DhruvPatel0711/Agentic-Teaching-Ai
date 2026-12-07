"""Document API: upload files or URLs, list, delete, and read a cited passage."""

import shutil
import uuid
from datetime import datetime
from urllib.parse import urlparse

from fastapi import APIRouter, BackgroundTasks, File, Form, HTTPException, UploadFile
from pydantic import BaseModel
from sqlalchemy import select

from app.config import ROOT
from app.db import Session
from app.models import Chunk, Conversation, ConversationDocument, Document
from app.rag.ingest import ingest_document
from app.rag.parse import kind_for

router = APIRouter()

UPLOAD_DIR = ROOT / "data" / "uploads"
MAX_BYTES = 50 * 1024 * 1024


class DocumentOut(BaseModel):
    id: uuid.UUID
    kind: str
    title: str
    source: str
    status: str
    error: str | None
    n_chunks: int
    created_at: datetime


class ConversationOut(BaseModel):
    id: uuid.UUID
    title: str


class ChunkOut(BaseModel):
    id: uuid.UUID
    document_id: uuid.UUID
    title: str
    heading_path: str
    page: int | None
    text: str


async def _store(file: UploadFile | None, url: str | None) -> Document:
    """Save an upload or link as a new Document row (not yet attached to any conversation)."""
    if (file is None) == (not url):
        raise HTTPException(422, "send exactly one of: file, url")
    doc_id = uuid.uuid4()

    if url:
        parsed = urlparse(url.strip())
        # Single-user local app, so private addresses are allowed; only http(s) is accepted.
        if parsed.scheme not in ("http", "https") or not parsed.netloc:
            raise HTTPException(422, "url must start with http:// or https://")
        doc = Document(id=doc_id, kind="url", title=url.strip()[:300], source=url.strip()[:1000])
    else:
        assert file is not None
        name = file.filename or "upload"
        kind = kind_for(name)
        if kind is None:
            ext = name[name.rfind(".") :].lower() if "." in name else "this kind of"
            raise HTTPException(
                415,
                f"{ext} files cannot be read. It reads documents (PDF, Word, slides, "
                "spreadsheets, text, web pages, e-books), pictures, audio and video.",
            )
        folder = UPLOAD_DIR / str(doc_id)
        folder.mkdir(parents=True, exist_ok=True)
        # Stored under a generated name; the client's file name is never used as a path.
        stored = folder / f"original{name[name.rfind('.') :].lower()}"
        size = 0
        with stored.open("wb") as out:
            while chunk := await file.read(1024 * 1024):
                size += len(chunk)
                if size > MAX_BYTES:
                    out.close()
                    shutil.rmtree(folder, ignore_errors=True)
                    raise HTTPException(413, "file larger than 50 MB")
                out.write(chunk)
        doc = Document(
            id=doc_id, kind=kind, title=name[:300], source=name[:1000], stored_path=str(stored)
        )

    async with Session() as db:
        db.add(doc)
        await db.commit()
        await db.refresh(doc)
    return doc


@router.post("/api/documents", response_model=DocumentOut, status_code=201)
async def create_document(
    background: BackgroundTasks,
    file: UploadFile | None = File(None),
    url: str | None = Form(None),
):
    """Add to the library only; a conversation gets it through its own materials list."""
    doc = await _store(file, url)
    background.add_task(ingest_document, doc.id)
    return doc


async def _require_conversation(db, conversation_id: uuid.UUID) -> None:
    if await db.get(Conversation, conversation_id) is None:
        raise HTTPException(404, "conversation not found")


@router.get("/api/conversations/{conversation_id}/documents", response_model=list[DocumentOut])
async def conversation_materials(conversation_id: uuid.UUID):
    """The materials this conversation can use."""
    async with Session() as db:
        await _require_conversation(db, conversation_id)
        rows = await db.scalars(
            select(Document)
            .join(ConversationDocument, ConversationDocument.document_id == Document.id)
            .where(ConversationDocument.conversation_id == conversation_id)
            .order_by(ConversationDocument.created_at.desc())
        )
        return list(rows)


@router.post(
    "/api/conversations/{conversation_id}/documents", response_model=DocumentOut, status_code=201
)
async def add_material(
    conversation_id: uuid.UUID,
    background: BackgroundTasks,
    file: UploadFile | None = File(None),
    url: str | None = Form(None),
):
    """Upload a file or link straight into one conversation."""
    async with Session() as db:
        await _require_conversation(db, conversation_id)
    doc = await _store(file, url)
    async with Session() as db:
        db.add(ConversationDocument(conversation_id=conversation_id, document_id=doc.id))
        await db.commit()
    background.add_task(ingest_document, doc.id)
    return doc


@router.put("/api/conversations/{conversation_id}/documents/{document_id}", status_code=204)
async def attach_material(conversation_id: uuid.UUID, document_id: uuid.UUID):
    """Let the conversation use a library document too."""
    async with Session() as db:
        await _require_conversation(db, conversation_id)
        if await db.get(Document, document_id) is None:
            raise HTTPException(404, "document not found")
        if await db.get(ConversationDocument, (conversation_id, document_id)) is None:
            db.add(ConversationDocument(conversation_id=conversation_id, document_id=document_id))
            await db.commit()


@router.delete("/api/conversations/{conversation_id}/documents/{document_id}", status_code=204)
async def detach_material(conversation_id: uuid.UUID, document_id: uuid.UUID):
    """Stop this conversation using a document; it stays in the library."""
    async with Session() as db:
        link = await db.get(ConversationDocument, (conversation_id, document_id))
        if link is not None:
            await db.delete(link)
            await db.commit()


class ConversationIn(BaseModel):
    title: str = "New chat"


@router.post("/api/conversations", response_model=ConversationOut, status_code=201)
async def new_conversation(body: ConversationIn | None = None):
    """An empty conversation, so materials can be added before the first message."""
    async with Session() as db:
        conv = Conversation(title=(body.title if body else "New chat")[:80])
        db.add(conv)
        await db.flush()
        conv.langgraph_thread_id = str(conv.id)
        await db.commit()
        return conv


class ChatRef(BaseModel):
    id: uuid.UUID
    title: str


class LibraryItem(DocumentOut):
    chats: list[ChatRef]


@router.get("/api/library", response_model=list[LibraryItem])
async def library():
    """Every material the tutor can reach, and which conversations may use each."""
    async with Session() as db:
        docs = list(await db.scalars(select(Document).order_by(Document.created_at.desc())))
        rows = (
            await db.execute(
                select(ConversationDocument.document_id, Conversation.id, Conversation.title)
                .join(Conversation, Conversation.id == ConversationDocument.conversation_id)
                .order_by(Conversation.updated_at.desc())
            )
        ).all()
    by_doc: dict[uuid.UUID, list[ChatRef]] = {}
    for doc_id, chat_id, title in rows:
        by_doc.setdefault(doc_id, []).append(ChatRef(id=chat_id, title=title))
    return [
        LibraryItem(
            **DocumentOut.model_validate(d, from_attributes=True).model_dump(),
            chats=by_doc.get(d.id, []),
        )
        for d in docs
    ]


@router.get("/api/documents", response_model=list[DocumentOut])
async def list_documents():
    async with Session() as db:
        return list(await db.scalars(select(Document).order_by(Document.created_at.desc())))


@router.delete("/api/documents/{document_id}", status_code=204)
async def delete_document(document_id: uuid.UUID):
    async with Session() as db:
        doc = await db.get(Document, document_id)
        if doc is None:
            raise HTTPException(404, "document not found")
        await db.delete(doc)
        await db.commit()
    shutil.rmtree(UPLOAD_DIR / str(document_id), ignore_errors=True)


@router.get("/api/chunks/{chunk_id}", response_model=ChunkOut)
async def get_chunk(chunk_id: uuid.UUID):
    async with Session() as db:
        row = (
            await db.execute(
                select(Chunk, Document.title)
                .join(Document, Document.id == Chunk.document_id)
                .where(Chunk.id == chunk_id)
            )
        ).first()
    if row is None:
        raise HTTPException(404, "passage not found")
    chunk, title = row
    return ChunkOut(
        id=chunk.id,
        document_id=chunk.document_id,
        title=title,
        heading_path=chunk.heading_path,
        page=chunk.page,
        text=chunk.text,
    )
