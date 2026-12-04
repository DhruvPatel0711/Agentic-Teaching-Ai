"""Model routing: each task has an ordered list of models; fall back on failure; log every call."""

import time
from collections.abc import AsyncIterator, Callable
from dataclasses import dataclass, field
from typing import cast

from langchain_core.language_models import BaseChatModel
from langchain_core.messages import AIMessageChunk, BaseMessage
from pydantic import BaseModel

from app.config import settings
from app.db import Session
from app.models import LlmCall


@dataclass(frozen=True)
class Route:
    provider: str  # groq | gemini | ollama
    model: str


# Per-task routing table (design.md §6.2, §8). First entry is primary.
_BIG = [
    Route("groq", "openai/gpt-oss-120b"),
    Route("gemini", "gemini-3.5-flash"),
    Route("ollama", "qwen3:4b"),
]
# A smaller Groq model for helper calls: rate limits are counted per model, so this keeps
# query rewriting and grading from eating the chat model's token budget. Measured on Groq
# (6 structured-output calls each): gpt-oss-20b 6/6, qwen3.8-27b 5/6 with function calling
# and 0/6 with json_schema, so qwen is not used for structured output.
_HELPER = [
    Route("groq", "openai/gpt-oss-20b"),
    Route("gemini", "gemini-3.5-flash"),
    Route("ollama", "qwen3:4b"),
]
ROUTES: dict[str, list[Route]] = {
    "tutor_chat": _BIG,
    "rag_answer": _BIG,
    "rag_rewrite": _HELPER,
    "rag_grade": _HELPER,
}


def build_model(route: Route) -> BaseChatModel:
    """Create the chat model; raises if the provider is not configured."""
    if route.provider == "groq":
        if not settings.groq_api_key:
            raise RuntimeError("GROQ_API_KEY is not set")
        from langchain_groq import ChatGroq

        return ChatGroq(model=route.model, api_key=settings.groq_api_key, max_retries=0)
    if route.provider == "gemini":
        if not settings.gemini_api_key:
            raise RuntimeError("GEMINI_API_KEY is not set")
        from langchain_google_genai import ChatGoogleGenerativeAI

        # thinking_budget=0: Gemini 3.5 otherwise spends hundreds of hidden tokens (6-80 s)
        # even on trivial chat. Lesson planning in M4 can raise it per task.
        return ChatGoogleGenerativeAI(
            model=route.model,
            google_api_key=settings.gemini_api_key,
            max_retries=0,
            thinking_budget=0,
        )
    if route.provider == "ollama":
        from langchain_ollama import ChatOllama

        return ChatOllama(model=route.model, base_url=settings.ollama_base_url)
    raise ValueError(f"unknown provider {route.provider}")


@dataclass
class StreamResult:
    """Filled in while streaming; read after the stream ends."""

    route: Route | None = None
    fallback_used: bool = False
    text: str = ""
    errors: list[str] = field(default_factory=list)


async def stream_chat(
    task: str,
    messages: list[BaseMessage],
    result: StreamResult,
    *,
    prompt_name: str | None = None,
    prompt_hash: str | None = None,
    agent: str | None = None,
    build: Callable[[Route], BaseChatModel] = build_model,
) -> AsyncIterator[str]:
    """Yield text chunks from the first route that works.

    A route is abandoned only if it fails before its first token; once text has been
    sent to the learner, switching models would garble the reply, so errors then propagate.
    """
    log_input = [{"role": m.type, "content": m.content} for m in messages]
    for i, route in enumerate(ROUTES[task]):
        start = time.perf_counter()
        full: AIMessageChunk | None = None
        error: str | None = None
        try:
            model = build(route)
            async for chunk in model.astream(messages):
                if not isinstance(chunk, AIMessageChunk):
                    continue
                full = chunk if full is None else full + chunk
                text = chunk.text if isinstance(chunk.text, str) else chunk.text()
                if text:
                    if result.route is None:
                        result.route, result.fallback_used = route, i > 0
                    result.text += text
                    yield text
        except Exception as e:  # noqa: BLE001 - any provider failure triggers fallback
            error = f"{type(e).__name__}: {e}"[:2000]
            result.errors.append(f"{route.provider}/{route.model}: {error}")
            if result.route is not None:  # failed mid-stream: cannot switch silently
                await _log(
                    task,
                    agent,
                    route,
                    prompt_name,
                    prompt_hash,
                    log_input,
                    result.text,
                    full,
                    start,
                    i > 0,
                    error,
                )
                raise
        await _log(
            task,
            agent,
            route,
            prompt_name,
            prompt_hash,
            log_input,
            result.text if result.route == route else None,
            full,
            start,
            i > 0,
            error,
        )
        if result.route is not None:
            return
    raise RuntimeError("all models failed: " + " | ".join(result.errors))


async def complete_structured[T: BaseModel](
    task: str,
    messages: list[BaseMessage],
    schema: type[T],
    *,
    prompt_name: str | None = None,
    prompt_hash: str | None = None,
    agent: str | None = None,
    build: Callable[[Route], BaseChatModel] = build_model,
) -> tuple[T, Route, bool]:
    """Call the first route that returns output matching `schema`.

    Returns (parsed result, route used, whether a fallback route was used).
    """
    log_input = [{"role": m.type, "content": m.content} for m in messages]
    errors: list[str] = []
    for i, route in enumerate(ROUTES[task]):
        start = time.perf_counter()
        raw = None
        parsed: T | None = None
        error: str | None = None
        try:
            model = build(route).with_structured_output(
                schema, method="json_schema", include_raw=True
            )
            out = cast(dict, await model.ainvoke(messages))  # include_raw=True -> dict
            raw = out.get("raw")
            if out.get("parsing_error") or out.get("parsed") is None:
                raise ValueError(f"unparseable output: {out.get('parsing_error')}")
            parsed = out["parsed"]
        except Exception as e:  # noqa: BLE001 - any provider failure triggers fallback
            error = f"{type(e).__name__}: {e}"[:2000]
            errors.append(f"{route.provider}/{route.model}: {error}")
        await _log(
            task, agent, route, prompt_name, prompt_hash, log_input,
            parsed.model_dump_json() if parsed else None, raw, start, i > 0, error,
        )  # fmt: skip
        if parsed is not None:
            return parsed, route, i > 0
    raise RuntimeError("all models failed: " + " | ".join(errors))


async def _log(
    task,
    agent,
    route,
    prompt_name,
    prompt_hash,
    log_input,
    output,
    full,
    start,
    fallback_used,
    error,
) -> None:
    usage = getattr(full, "usage_metadata", None) or {}
    async with Session() as db:
        db.add(
            LlmCall(
                task=task,
                agent=agent,
                provider=route.provider,
                model=route.model,
                prompt_name=prompt_name,
                prompt_hash=prompt_hash,
                input=log_input,
                output=output,
                tokens_in=usage.get("input_tokens"),
                tokens_out=usage.get("output_tokens"),
                latency_ms=int((time.perf_counter() - start) * 1000),
                fallback_used=fallback_used,
                error=error,
            )
        )
        await db.commit()
