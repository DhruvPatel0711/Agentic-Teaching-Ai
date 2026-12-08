"""Model routing: each task has an ordered list of models; fall back on failure; log every call."""

import asyncio
import json
import re
import time
from collections.abc import AsyncIterator, Callable
from dataclasses import dataclass, field
from typing import cast

from langchain_core.language_models import BaseChatModel
from langchain_core.messages import AIMessage, AIMessageChunk, BaseMessage
from pydantic import BaseModel

from app.config import settings
from app.db import Session
from app.models import LlmCall

FIRST_TOKEN_TIMEOUT = 45  # seconds a streaming model may stay silent before the next is tried
CALL_TIMEOUT = (
    90  # seconds; a provider that hangs (seen: Gemini under load, 300 s) must not stall a turn
)


@dataclass(frozen=True)
class Route:
    provider: str  # groq | gemini | ollama
    model: str
    reasoning: str | None = (
        None  # gpt-oss only: "low" | "medium" | "high"; fewer hidden tokens when low
    )


# Per-task routing table: the first route is tried first, the rest are fallbacks.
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
    Route("groq", "openai/gpt-oss-20b", reasoning="low"),
    Route("gemini", "gemini-3.5-flash"),
    Route("ollama", "qwen3:4b"),
]
# Writing a scene from rules and an example needs little hidden reasoning; the checker catches
# mistakes. Measured: scene calls spent about 1,400 output tokens each, mostly reasoning.
_SCENE = [
    Route("groq", "openai/gpt-oss-120b", reasoning="low"),
    Route("gemini", "gemini-3.5-flash"),
    Route("ollama", "qwen3:4b"),
]
# A message with a picture needs a model that can see. Gemini first; the Groq model is a last
# resort and may not accept images (not verified live).
_VISION = [
    Route("gemini", "gemini-3.5-flash"),
    Route("gemini", "gemini-3.1-flash-lite"),
    Route("groq", "qwen/qwen3.8-27b"),
]
ROUTES: dict[str, list[Route]] = {
    "tutor_vision": _VISION,
    "tutor_chat": _BIG,
    "tutor_agent": _BIG,
    "write": _BIG,  # documents and slide decks: long output, quality matters
    "assess": _HELPER,  # own rate-limit bucket: the Tutor already uses the big model
    "rag_answer": _BIG,
    "rag_rewrite": _HELPER,
    "rag_grade": _HELPER,
    "lesson_scene": _SCENE,
    "lesson_critic": _HELPER,
    "lesson_plan": _HELPER,
    # measured: qwen3:4b on this PC needed over 90 s for one reflection, the helper models 3 s
    "memory": _HELPER,
}


def build_model(route: Route) -> BaseChatModel:
    """Create the chat model; raises if the provider is not configured."""
    if route.provider == "groq":
        if not settings.groq_api_key:
            raise RuntimeError("GROQ_API_KEY is not set")
        from langchain_groq import ChatGroq

        effort = {"reasoning_effort": route.reasoning} if route.reasoning else {}
        return ChatGroq(model=route.model, api_key=settings.groq_api_key, max_retries=0, **effort)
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


MAX_RETRY_WAIT = 60.0  # a per-minute window always resets within a minute; seen: "try again in 20.3s"


def short_wait(error: str | None) -> float | None:
    """Seconds to wait when a provider says a per-minute limit resets soon; None otherwise
    (a daily limit, or any other error, goes straight to the next route)."""
    if not error or "429" not in error or "per day" in error:
        return None
    m = re.search(r"try again in (?:(\d+)m)?([\d.]+)s", error)
    if not m:
        return None
    seconds = int(m.group(1) or 0) * 60 + float(m.group(2))
    return seconds + 0.5 if seconds <= MAX_RETRY_WAIT else None


@dataclass
class StreamResult:
    """Filled in while streaming; read after the stream ends."""

    route: Route | None = None
    fallback_used: bool = False
    text: str = ""
    message: AIMessageChunk | None = None  # the complete reply, including any tool calls
    errors: list[str] = field(default_factory=list)


def _describe(messages: list[BaseMessage]) -> list[dict]:
    """JSON-safe copy of the prompt for the call log, including tool calls."""
    out = []
    for m in messages:
        item: dict = {"role": m.type, "content": m.content}
        if isinstance(m, AIMessage) and m.tool_calls:
            item["tool_calls"] = [{"name": t["name"], "args": t["args"]} for t in m.tool_calls]
        out.append(item)
    return out


def _output_log(text: str, message: AIMessageChunk | None) -> str | None:
    calls = [f"{t['name']}({t['args']})" for t in (message.tool_calls if message else [])]
    if calls:
        suffix = "[tool calls] " + "; ".join(calls)
        text = f"{text}\n{suffix}" if text else suffix
    return text or None


async def stream_chat(
    task: str,
    messages: list[BaseMessage],
    result: StreamResult,
    *,
    prompt_name: str | None = None,
    prompt_hash: str | None = None,
    agent: str | None = None,
    tools: list | None = None,
    build: Callable[[Route], BaseChatModel] | None = None,
) -> AsyncIterator[str]:
    """Yield text chunks from the first route that works; with `tools`, the model may call them.

    A route is abandoned only if it fails before its first token or tool call; once output
    has been sent, switching models would garble the reply, so errors then propagate.
    The complete reply (including tool calls) ends up in `result.message`.
    """
    log_input = _describe(messages)
    attempts = [(i, r) for i, r in enumerate(ROUTES[task])]
    retried: set[int] = set()
    while attempts:
        i, route = attempts.pop(0)
        start = time.perf_counter()
        full: AIMessageChunk | None = None
        error: str | None = None
        try:
            model = (build or build_model)(route)
            if tools:
                model = model.bind_tools(tools)
            stream = model.astream(messages).__aiter__()
            while True:
                try:  # a provider that is silent for too long is abandoned before any output
                    chunk = await asyncio.wait_for(
                        anext(stream), None if result.route else FIRST_TOKEN_TIMEOUT
                    )
                except StopAsyncIteration:
                    break
                if not isinstance(chunk, AIMessageChunk):
                    continue
                full = chunk if full is None else full + chunk
                text = chunk.text if isinstance(chunk.text, str) else chunk.text()
                if (text or chunk.tool_call_chunks) and result.route is None:
                    result.route, result.fallback_used = route, i > 0
                if text:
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
                    _output_log(result.text, full),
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
            _output_log(result.text, full) if result.route == route else None,
            full,
            start,
            i > 0,
            error,
        )
        if result.route is not None:
            result.message = full
            return
        wait = short_wait(error)
        if wait is not None and i not in retried:
            # a per-minute limit that frees up within seconds: waiting beats a slower, weaker model
            retried.add(i)
            await asyncio.sleep(wait)
            attempts.insert(0, (i, route))
    raise RuntimeError("all models failed: " + " | ".join(result.errors))


async def complete_structured[T: BaseModel](
    task: str,
    messages: list[BaseMessage],
    schema: type[T]
    | dict
    | Callable[[Route], dict],  # or a JSON Schema (per route); result is then a dict
    *,
    prompt_name: str | None = None,
    prompt_hash: str | None = None,
    agent: str | None = None,
    build: Callable[[Route], BaseChatModel] | None = None,
) -> tuple[T, Route, bool]:
    """Call the first route that returns output matching `schema`.

    Returns (parsed result, route used, whether a fallback route was used).
    """
    log_input = [{"role": m.type, "content": m.content} for m in messages]
    errors: list[str] = []
    attempts = list(enumerate(ROUTES[task]))
    retried: set[int] = set()
    while attempts:
        i, route = attempts.pop(0)
        start = time.perf_counter()
        raw = None
        parsed: T | None = None
        error: str | None = None
        try:
            wanted = schema(route) if callable(schema) and not isinstance(schema, type) else schema
            model = (build or build_model)(route).with_structured_output(
                wanted,  # ty: ignore[invalid-argument-type]
                method="json_schema",
                include_raw=True,
            )
            out = cast(
                dict, await asyncio.wait_for(model.ainvoke(messages), CALL_TIMEOUT)
            )  # include_raw=True -> dict
            raw = out.get("raw")
            if out.get("parsing_error") or out.get("parsed") is None:
                raise ValueError(f"unparseable output: {out.get('parsing_error')}")
            parsed = out["parsed"]
        except Exception as e:  # noqa: BLE001 - any provider failure triggers fallback
            error = f"{type(e).__name__}: {e}"[:2000]
            errors.append(f"{route.provider}/{route.model}: {error}")
        await _log(
            task, agent, route, prompt_name, prompt_hash, log_input,
            _dump(parsed),
            raw, start, i > 0, error,
        )  # fmt: skip
        if parsed is not None:
            return parsed, route, i > 0
        wait = short_wait(error)
        if wait is not None and i not in retried:
            retried.add(i)
            await asyncio.sleep(wait)
            attempts.insert(0, (i, route))
    raise RuntimeError("all models failed: " + " | ".join(errors))


def _dump(parsed) -> str | None:
    if parsed is None:
        return None
    return json.dumps(parsed) if isinstance(parsed, dict) else parsed.model_dump_json()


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
