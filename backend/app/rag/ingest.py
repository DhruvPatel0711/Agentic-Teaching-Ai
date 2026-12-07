"""Background ingestion: parse -> chunk -> embed -> store. Updates Document.status."""

import asyncio
import logging
import uuid
from pathlib import Path

from app.db import Session
from app.models import Chunk, Document
from app.rag.chunk import chunk_sections
from app.rag.embed import embed_documents
from app.rag.media import describe_image
from app.rag.parse import parse_file, parse_url

log = logging.getLogger(__name__)


async def ingest_document(document_id: uuid.UUID) -> None:
    try:
        async with Session() as db:
            doc = await db.get(Document, document_id)
            if doc is None:
                return
            kind, source, stored = doc.kind, doc.source, doc.stored_path

        if kind == "url":
            title, sections = await asyncio.to_thread(parse_url, source)
        elif kind == "image":
            assert stored is not None
            seen, sections = await describe_image(Path(stored))
            title = f"{seen} (picture)"
        else:
            assert stored is not None
            title = None
            sections = await asyncio.to_thread(parse_file, Path(stored), kind)

        chunks = chunk_sections(sections)
        if not chunks:
            raise ValueError(
                "no readable text found (scanned PDFs need OCR, which is not supported)"
            )

        # The heading path is part of what the chunk is about, so embed it with the text.
        embeddings = await embed_documents(
            [f"{c.heading_path}\n{c.text}" if c.heading_path else c.text for c in chunks]
        )

        async with Session() as db:
            doc = await db.get(Document, document_id)
            if doc is None:  # deleted while ingesting
                return
            if title:
                doc.title = title[:300]
            db.add_all(
                Chunk(
                    document_id=document_id,
                    ordinal=i,
                    heading_path=c.heading_path,
                    page=c.page,
                    text=c.text,
                    token_count=c.token_count,
                    embedding=e,
                )
                for i, (c, e) in enumerate(zip(chunks, embeddings, strict=True))
            )
            doc.n_chunks = len(chunks)
            doc.status = "ready"
            await db.commit()
    except Exception as e:  # noqa: BLE001 - any failure is shown to the user on the document
        log.exception("ingestion failed for %s", document_id)
        async with Session() as db:
            doc = await db.get(Document, document_id)
            if doc is not None:
                doc.status = "failed"
                # our own checks say what is wrong in plain words; anything else keeps its type
                doc.error = (str(e) if isinstance(e, ValueError) else f"{type(e).__name__}: {e}")[
                    :1000
                ]
                await db.commit()
