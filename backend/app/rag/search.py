"""Hybrid retrieval: pgvector similarity + Postgres full-text, fused with Reciprocal Rank Fusion."""

import re
import uuid
from dataclasses import dataclass
from typing import Literal

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Chunk, Document
from app.rag.embed import embed_query

RRF_K = 60  # standard constant from the original RRF paper
CANDIDATES = 20  # per query and per method, before fusion

Mode = Literal["hybrid", "vector", "fts"]


@dataclass
class Hit:
    chunk_id: uuid.UUID
    document_id: uuid.UUID
    title: str
    heading_path: str
    page: int | None
    text: str
    score: float


def _or_query(text: str) -> str | None:
    """OR together the words of a question. Stop words are dropped by the 'english' config.

    Words are restricted to [A-Za-z0-9] so user text can never form tsquery syntax.
    """
    words = re.findall(r"[A-Za-z0-9]+", text)
    return " | ".join(words) if words else None


async def _vector_ranking(
    db: AsyncSession, query: str, only: list[uuid.UUID] | None
) -> list[uuid.UUID]:
    qvec = await embed_query(query)
    stmt = select(Chunk.id).order_by(Chunk.embedding.cosine_distance(qvec)).limit(CANDIDATES)
    if only is not None:
        stmt = stmt.where(Chunk.document_id.in_(only))
    rows = await db.scalars(stmt)
    return list(rows)


async def _fts_ranking(
    db: AsyncSession, query: str, only: list[uuid.UUID] | None
) -> list[uuid.UUID]:
    tsq = _or_query(query)
    if tsq is None:
        return []
    q = func.to_tsquery("english", tsq)
    stmt = (
        select(Chunk.id)
        .where(Chunk.tsv.op("@@")(q))
        .order_by(func.ts_rank_cd(Chunk.tsv, q).desc())
        .limit(CANDIDATES)
    )
    if only is not None:
        stmt = stmt.where(Chunk.document_id.in_(only))
    rows = await db.scalars(stmt)
    return list(rows)


def rrf(rankings: list[list[uuid.UUID]], k: int = RRF_K) -> dict[uuid.UUID, float]:
    """score(d) = sum over rankings of 1 / (k + rank(d)), rank starting at 1."""
    scores: dict[uuid.UUID, float] = {}
    for ranking in rankings:
        for rank, chunk_id in enumerate(ranking, start=1):
            scores[chunk_id] = scores.get(chunk_id, 0.0) + 1.0 / (k + rank)
    return scores


async def search(
    db: AsyncSession,
    queries: list[str],
    *,
    limit: int = 8,
    mode: Mode = "hybrid",
    only: list[uuid.UUID] | None = None,  # restrict to these documents (None = all)
) -> list[Hit]:
    if only is not None and not only:
        return []
    rankings: list[list[uuid.UUID]] = []
    for q in queries:
        if mode in ("hybrid", "vector"):
            rankings.append(await _vector_ranking(db, q, only))
        if mode in ("hybrid", "fts"):
            rankings.append(await _fts_ranking(db, q, only))
    scores = rrf(rankings)
    top = sorted(scores, key=lambda cid: scores[cid], reverse=True)[:limit]
    if not top:
        return []
    rows = (
        await db.execute(
            select(Chunk, Document.title)
            .join(Document, Document.id == Chunk.document_id)
            .where(Chunk.id.in_(top))
        )
    ).all()
    by_id = {c.id: (c, title) for c, title in rows}
    return [
        Hit(
            chunk_id=cid,
            document_id=by_id[cid][0].document_id,
            title=by_id[cid][1],
            heading_path=by_id[cid][0].heading_path,
            page=by_id[cid][0].page,
            text=by_id[cid][0].text,
            score=scores[cid],
        )
        for cid in top
        if cid in by_id
    ]
