"""Corrective RAG: rewrite -> search -> grade -> (retry once) -> cited answer."""

import uuid
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field

from langchain_core.messages import BaseMessage, HumanMessage, SystemMessage
from pydantic import BaseModel, Field

from app.db import Session
from app.llm import complete_structured
from app.prompts import load_prompt
from app.rag.search import Hit, search

MAX_SOURCES = 5
GRADE_PREVIEW_CHARS = 600  # grading sees only a preview, to stay inside the 8K tokens/min budget
Status = Callable[[str], Awaitable[None]]


class Queries(BaseModel):
    queries: list[str] = Field(min_length=1, max_length=4)


class Relevant(BaseModel):
    relevant: list[int] = Field(description="Numbers of the passages that help answer")


@dataclass
class Retrieval:
    hits: list[Hit]
    queries: list[list[str]] = field(default_factory=list)  # one list per attempt


async def retrieve(
    question: str,
    history: list[BaseMessage],
    status: Status,
    only: list[uuid.UUID] | None = None,
) -> Retrieval:
    out = Retrieval(hits=[])
    recent = "\n".join(
        f"{m.type}: {str(m.content)[:300]}" for m in history[-4:-1]
    )  # excludes the question itself
    for attempt in range(2):
        await status("Searching your materials…" if attempt == 0 else "Trying other wording…")
        queries = await _rewrite(question, recent, out.queries)
        out.queries.append(queries)
        async with Session() as db:
            candidates = await search(db, queries, limit=8, only=only)
        if not candidates:
            continue
        relevant = await _grade(question, candidates)
        if relevant:
            out.hits = relevant[:MAX_SOURCES]
            return out
    return out  # nothing relevant after two attempts


async def _rewrite(question: str, recent: str, earlier: list[list[str]]) -> list[str]:
    text, digest = load_prompt("rag_rewrite")
    note = ""
    if earlier:
        note = "\n\nEarlier queries that found nothing relevant:\n" + "\n".join(
            f"- {q}" for qs in earlier for q in qs
        )
    context = f"Conversation so far:\n{recent}\n\n" if recent else ""
    result, _, _ = await complete_structured(
        "rag_rewrite",
        [SystemMessage(text), HumanMessage(f"{context}Question: {question}{note}")],
        Queries,
        prompt_name="rag_rewrite",
        prompt_hash=digest,
        agent="researcher",
    )
    return [q.strip() for q in result.queries if q.strip()][:4]


async def _grade(question: str, candidates: list[Hit]) -> list[Hit]:
    text, digest = load_prompt("rag_grade")
    passages = "\n\n".join(
        f"[{i}] {h.text[:GRADE_PREVIEW_CHARS]}" for i, h in enumerate(candidates, start=1)
    )
    result, _, _ = await complete_structured(
        "rag_grade",
        [SystemMessage(text), HumanMessage(f"Question: {question}\n\nPassages:\n{passages}")],
        Relevant,
        prompt_name="rag_grade",
        prompt_hash=digest,
        agent="researcher",
    )
    keep = {n for n in result.relevant if 1 <= n <= len(candidates)}
    return [h for i, h in enumerate(candidates, start=1) if i in keep]


def answer_messages(
    question: str, history: list[BaseMessage], hits: list[Hit]
) -> tuple[list[BaseMessage], str]:
    """Build the answer prompt: system rules, prior chat, then question plus numbered sources."""
    text, digest = load_prompt("rag_answer")
    if hits:
        blocks = []
        for n, h in enumerate(hits, start=1):
            where = " > ".join(x for x in (h.title, h.heading_path) if x)
            if h.page is not None:
                where += f" (page {h.page})"
            blocks.append(f"[{n}] {where}\n{h.text}")
        sources = "\n\n".join(blocks)
    else:
        sources = "(no sources found)"
    messages: list[BaseMessage] = [SystemMessage(text), *history[:-1]]
    messages.append(HumanMessage(f"Sources:\n{sources}\n\nQuestion: {question}"))
    return messages, digest
