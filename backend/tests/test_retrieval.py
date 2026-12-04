"""Integration: ingest the small corpus with the real pipeline (Postgres + Ollama) and measure
retrieval. Skipped when Ollama is not running. No LLM API quota is used."""

import json
import uuid
from pathlib import Path

import httpx
import pytest
from sqlalchemy import select

from app.config import settings
from app.db import Session
from app.models import Chunk, Document
from app.rag.ingest import ingest_document
from app.rag.search import search

CORPUS = Path(__file__).parent / "corpus"
QUESTIONS = json.loads((CORPUS / "questions.json").read_text(encoding="utf-8"))
TOP = 5


def _ollama_up() -> bool:
    try:
        return httpx.get(f"{settings.ollama_base_url}/api/tags", timeout=2).is_success
    except httpx.HTTPError:
        return False


pytestmark = pytest.mark.skipif(not _ollama_up(), reason="Ollama is not running")


@pytest.fixture(scope="module")
async def corpus():
    ids: dict[str, uuid.UUID] = {}
    async with Session() as db:
        for path in sorted(CORPUS.glob("*.md")):
            doc = Document(kind="text", title=f"__test__{path.stem}", source=path.name,
                           stored_path=str(path))  # fmt: skip
            db.add(doc)
            await db.flush()
            ids[path.stem] = doc.id
        await db.commit()
    for doc_id in ids.values():
        await ingest_document(doc_id)
    yield ids
    async with Session() as db:
        for doc_id in ids.values():
            doc = await db.get(Document, doc_id)
            if doc:
                await db.delete(doc)
        await db.commit()


async def _ranks(corpus: dict[str, uuid.UUID], mode: str) -> list[int | None]:
    """1-based rank of the expected passage for each question (None if not in the top results)."""
    ranks: list[int | None] = []
    for item in QUESTIONS:
        async with Session() as db:
            found = await search(db, [item["q"]], limit=TOP, mode=mode)  # type: ignore[arg-type]
        rank = next(
            (
                i
                for i, h in enumerate(found, start=1)
                if h.document_id == corpus[item["doc"]] and h.heading_path.endswith(item["heading"])
            ),
            None,
        )
        ranks.append(rank)
    return ranks


def _hit_at(ranks: list[int | None], k: int) -> float:
    return sum(1 for r in ranks if r is not None and r <= k) / len(ranks)


async def test_corpus_ingests_with_headings_and_embeddings(corpus):
    async with Session() as db:
        for doc_id in corpus.values():
            doc = await db.get(Document, doc_id)
            assert doc and doc.status == "ready", doc and doc.error
        rows = list(await db.scalars(select(Chunk).where(Chunk.document_id == corpus["history"])))
    assert len(rows) >= 8
    assert any(c.heading_path.endswith("The Reign of Terror") for c in rows)
    assert all(len(c.embedding) == 768 for c in rows)


async def test_hybrid_retrieval_finds_the_right_passage(corpus):
    ranks = {m: await _ranks(corpus, m) for m in ("vector", "fts", "hybrid")}
    print(f"\nquestions: {len(QUESTIONS)}")
    for mode, r in ranks.items():
        h1, h3, h5 = (_hit_at(r, k) for k in (1, 3, 5))
        print(f"  {mode:7} hit@1={h1:.2f} hit@3={h3:.2f} hit@5={h5:.2f}")
        misses = [QUESTIONS[i]["q"] for i, x in enumerate(r) if x is None]
        if misses:
            print(f"          missed in top {TOP}: {misses}")
    hybrid = _hit_at(ranks["hybrid"], TOP)
    assert hybrid >= 0.8
    assert hybrid >= max(_hit_at(ranks["vector"], TOP), _hit_at(ranks["fts"], TOP))
