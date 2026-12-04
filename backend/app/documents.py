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
from app.models import Chunk, Document
from app.rag.ingest import ingest_document
from app.rag.parse import SUPPORTED, kind_for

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


class ChunkOut(BaseModel):
    id: uuid.UUID
    document_id: uuid.UUID
    title: str
    heading_path: str
    page: int | None
    text: str


@router.post("/api/documents", response_model=DocumentOut, status_code=201)
async def create_document(
    background: BackgroundTasks,
    file: UploadFile | None = File(None),
    url: str | None = Form(None),
):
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
            allowed = ", ".join(sorted(SUPPORTED))
            raise HTTPException(415, f"unsupported file type; allowed: {allowed}")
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
    background.add_task(ingest_document, doc_id)
    return doc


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
