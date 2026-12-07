"""The tutoring graph: Tutor (supervisor) <-> tools, then cleanup.

    START -> tutor --tool calls--> tools --> tutor ... --no tool calls--> finalize -> END

The Tutor is an LLM that decides which specialist to call (Researcher, Assessor, page reader).
A turn may use at most MAX_TOOL_CALLS tool calls; after that the Tutor must answer.
"""

from langchain_core.messages import (
    AIMessage,
    AnyMessage,
    BaseMessage,
    HumanMessage,
    RemoveMessage,
    SystemMessage,
    ToolMessage,
)
from langgraph.config import get_stream_writer
from langgraph.graph import END, START, StateGraph

from app import skills as skill_lib
from app.agent.state import MAX_TOOL_CALLS, TutorState
from app.agent.tools import ToolContext, run_tool, tools_for
from app.llm import StreamResult, stream_chat
from app.prompts import load_prompt

HISTORY_MESSAGES = 20  # messages of earlier conversation sent to the model each call


def _system_prompt(base: str, state: TutorState) -> str:
    parts: list[str] = [base]
    if state["materials"]:
        listing = "\n".join(f"- {m}" for m in state["materials"][:15])
        parts.append(f"Learner's uploaded materials, with the topics each covers:\n{listing}")
    else:
        parts.append("The learner has not uploaded any materials, so there is nothing to search.")
    if state.get("profile"):
        parts.append(
            "What you know about this learner (they can edit it; use it quietly to pitch your "
            "explanations and examples, never recite it):\n" + state["profile"]
        )
    listing = skill_lib.catalog(skill_lib.discover())
    if listing:
        parts.append(listing)
    hint = state.get("hint")
    if hint and state["steps"] == 0:
        parts.append(hint)
    board = state.get("board")
    if board:
        parts.append(
            "You are answering on the learner's board, a canvas of blocks. Your written reply "
            "streams into a note block beside their question automatically, and any visual, quiz, "
            "practice set, worked maths or file you make appears as a block next to it, joined by "
            "a connector. Keep replies short and well structured, since they live on a canvas. To "
            "change the board itself (add a note, rewrite a note, move or delete a block, connect "
            "blocks, group blocks into a named frame), call board_ops with block ids from the "
            "outline. Do not paste board contents back.\n\n" + board["context"]
        )
    elements = state.get("lesson_elements")
    if elements:
        listing = "; ".join(f"{e['id']} = {e['label']}" for e in elements)
        parts.append(f"A lesson is on the learner's screen. Its element ids: {listing}.")
    pending = state.get("pending_question")
    if pending:
        parts.append(
            "A quiz question is waiting for the learner's answer:\n"
            f"{pending['question']}\n"
            "If their message attempts an answer, call grade_answer with it. "
            "If they ask something else instead, deal with that first."
        )
    return "\n\n".join(parts)


def _has_image(message: AnyMessage) -> bool:
    return isinstance(message.content, list) and any(
        isinstance(p, dict) and p.get("type") == "image_url" for p in message.content
    )


def _text_only(message: AnyMessage) -> AnyMessage:
    """An earlier learner message that had pictures: keep its words, say a picture was there."""
    if not _has_image(message):
        return message
    text = " ".join(
        p.get("text", "")
        for p in message.content
        if isinstance(p, dict) and p.get("type") == "text"
    )
    return HumanMessage(f"{text}\n[The learner attached a picture earlier in the conversation.]")


def _trim(messages: list[AnyMessage]) -> list[AnyMessage]:
    """Last HISTORY_MESSAGES messages, starting at a learner message. Only the newest learner
    message keeps its pictures: sending old ones again would cost tokens on every turn."""
    recent = messages[-HISTORY_MESSAGES:]
    first_human = next((i for i, m in enumerate(recent) if isinstance(m, HumanMessage)), 0)
    recent = recent[first_human:]
    last_human = max((i for i, m in enumerate(recent) if isinstance(m, HumanMessage)), default=-1)
    return [m if i >= last_human else _text_only(m) for i, m in enumerate(recent)]


async def tutor(state: TutorState) -> dict:
    write = get_stream_writer()
    base, digest = load_prompt("tutor")
    trimmed = _trim(state["messages"])
    last_human = next((m for m in reversed(trimmed) if isinstance(m, HumanMessage)), None)
    seeing = last_human is not None and _has_image(
        last_human
    )  # the whole tool loop stays on a model that sees
    prompt: list[BaseMessage] = [
        SystemMessage(_system_prompt(base, state)),
        *trimmed,
    ]
    tools = tools_for(state) if state["steps"] < MAX_TOOL_CALLS else None

    result = StreamResult()
    async for text in stream_chat(
        "tutor_vision" if seeing else "tutor_agent",
        prompt,
        result,
        prompt_name="tutor",
        prompt_hash=digest,
        agent="tutor",
        tools=tools,
    ):
        write({"type": "token", "text": text})

    calls = list(result.message.tool_calls) if result.message else []
    if tools is None and calls:
        # The tool budget is spent, so none were offered; ignore a model that calls anyway.
        calls = []
        if not result.text.strip():
            result.text = "I could not finish that. Please ask again, maybe more simply."
            write({"type": "token", "text": result.text})
    if result.route:
        write(
            {
                "type": "model",
                "provider": result.route.provider,
                "model": result.route.model,
                "fallback_used": result.fallback_used,
            }
        )
    if calls and result.text:
        write({"type": "reset"})  # text said before a tool call is not the final answer
    return {"messages": [AIMessage(content=result.text, tool_calls=calls)]}


def after_tutor(state: TutorState) -> str:
    last = state["messages"][-1]
    return "tools" if isinstance(last, AIMessage) and last.tool_calls else "finalize"


async def tools(state: TutorState) -> dict:
    write = get_stream_writer()
    last = state["messages"][-1]
    assert isinstance(last, AIMessage)
    steps = state["steps"]
    sources = state["sources"]
    pending = state.get("pending_question")
    elements = state.get("lesson_elements") or []
    has_steps = bool(state.get("lesson_steps"))
    board = state.get("board")
    results: list[ToolMessage] = []
    for call in last.tool_calls:
        if steps >= MAX_TOOL_CALLS:
            content = "Tool limit for this message reached. Answer now with what you have."
        else:
            # Each call sees what the previous call in this message changed.
            view: TutorState = {
                **state,
                "steps": steps,
                "sources": sources,
                "pending_question": pending,
                "lesson_elements": elements,
                "lesson_steps": has_steps,
                "board": board,
            }
            outcome = await run_tool(call["name"], call["args"], ToolContext(view, write))
            content = outcome.content
            sources = outcome.updates.get("sources", sources)
            if "pending_question" in outcome.updates:
                pending = outcome.updates["pending_question"]
            elements = outcome.updates.get("lesson_elements", elements)
            has_steps = outcome.updates.get("lesson_steps", has_steps)
            board = outcome.updates.get("board", board)
        steps += 1
        results.append(
            ToolMessage(content=content, tool_call_id=call["id"] or "", name=call["name"])
        )
    return {
        "messages": results,
        "steps": steps,
        "sources": sources,
        "pending_question": pending,
        "lesson_elements": elements,
        "lesson_steps": has_steps,
        "board": board,
    }


async def finalize(state: TutorState) -> dict:
    """Keep only the learner's message and the final answer; drop this turn's tool traffic."""
    messages = state["messages"]
    last_human = max(i for i, m in enumerate(messages) if isinstance(m, HumanMessage))
    scratch = messages[last_human + 1 : -1]
    return {"messages": [RemoveMessage(id=m.id) for m in scratch if m.id]}


def build_graph(checkpointer):
    g = StateGraph(TutorState)  # ty: ignore[invalid-argument-type]
    g.add_node("tutor", tutor)
    g.add_node("tools", tools)
    g.add_node("finalize", finalize)
    g.add_edge(START, "tutor")
    g.add_conditional_edges("tutor", after_tutor, {"tools": "tools", "finalize": "finalize"})
    g.add_edge("tools", "tutor")
    g.add_edge("finalize", END)
    return g.compile(checkpointer=checkpointer)
