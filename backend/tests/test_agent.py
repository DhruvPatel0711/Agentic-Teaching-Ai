"""Agent graph tests with a scripted fake model: no network, no API quota, and LLM call
logging is stubbed out."""

import uuid

import pytest
from langchain_core.language_models import BaseChatModel
from langchain_core.messages import AIMessage, AIMessageChunk, BaseMessage, HumanMessage
from langchain_core.outputs import ChatGeneration, ChatGenerationChunk, ChatResult
from langgraph.checkpoint.memory import InMemorySaver

from app import llm
from app.agent import runner
from app.agent import tools as agent_tools
from app.agent.graph import build_graph
from app.agent.state import MAX_TOOL_CALLS
from app.rag.answer import Retrieval
from app.rag.search import Hit


class ScriptedModel(BaseChatModel):
    """Replies with the next scripted AIMessage on every call, whatever the prompt."""

    script: list[AIMessage]
    seen_tool_names: list[list[str]] = []

    @property
    def _llm_type(self) -> str:
        return "scripted"

    def bind_tools(self, tools, **kwargs):
        self.seen_tool_names.append([t.name for t in tools])
        return self

    def _next(self) -> AIMessage:
        if not self.script:
            raise RuntimeError("script exhausted")
        return self.script.pop(0)

    def _generate(self, messages, stop=None, run_manager=None, **kwargs) -> ChatResult:
        return ChatResult(generations=[ChatGeneration(message=self._next())])

    def _stream(self, messages: list[BaseMessage], stop=None, run_manager=None, **kwargs):
        msg = self._next()
        chunks = [
            {"name": c["name"], "args": __import__("json").dumps(c["args"]), "id": c["id"],
             "index": i, "type": "tool_call_chunk"}
            for i, c in enumerate(msg.tool_calls)
        ]  # fmt: skip
        yield ChatGenerationChunk(
            message=AIMessageChunk(content=msg.content, tool_call_chunks=chunks)
        )


def call(name: str, **args) -> dict:
    return {"name": name, "args": args, "id": f"call_{uuid.uuid4().hex[:8]}", "type": "tool_call"}


@pytest.fixture
def setup(monkeypatch):
    """Returns (graph, run) where run(script, text) plays one turn with the scripted model."""

    async def no_log(*args, **kwargs):
        pass

    async def fake_titles(only):
        return ["notes.pdf (covers: TCP)"]

    async def fake_allowed(conversation_id):
        return [uuid.uuid4()]  # this conversation has one material

    monkeypatch.setattr(llm, "_log", no_log)
    monkeypatch.setattr(runner, "ready_materials", fake_titles)
    monkeypatch.setattr(runner, "conversation_documents", fake_allowed)
    graph = build_graph(InMemorySaver())
    conv = uuid.uuid4()
    models: list[ScriptedModel] = []

    async def play(script: list[AIMessage], text: str):
        model = ScriptedModel(script=list(script), seen_tool_names=[])
        models.append(model)
        monkeypatch.setattr(llm, "build_model", lambda route: model)
        events: list[dict] = []

        async def emit(e: dict):
            events.append(e)

        result = await runner.run_turn(graph, conv, text, [], emit)
        return result, events, model

    return graph, conv, play


async def test_plain_answer_uses_no_tools_and_streams_text(setup):
    graph, conv, play = setup
    result, events, _ = await play([AIMessage("Hello there!")], "hi")
    assert result.text == "Hello there!"
    assert result.activity == []
    assert [e["type"] for e in events if e["type"] == "token"] == ["token"]


async def test_a_quiz_is_one_card_and_leaves_nothing_pending(setup, monkeypatch):
    graph, conv, play = setup

    async def fake_set(topic, count, difficulty, style, history):
        assert style == "short"
        return [
            {"mode": "short", "question": f"Q{i}", "explanation": "e", "key_points": ["k"]}
            for i in range(5)
        ]  # noqa: E501

    monkeypatch.setattr(agent_tools.cards, "make_quiz_set", fake_set)
    ask = AIMessage("", tool_calls=[call("start_quiz", topic="TCP", format="short")])
    r1, _, m1 = await play([ask, AIMessage("Here is a quiz.")], "quiz me on TCP")
    assert [a["agent"] for a in r1.activity] == ["tutor", "assessor"]
    state = await graph.aget_state({"configurable": {"thread_id": str(conv)}})
    assert state.values.get("pending_question") is None


async def test_tool_traffic_is_removed_from_memory_after_the_turn(setup, monkeypatch):
    graph, conv, play = setup

    async def fake_retrieve(question, history, status, only=None):
        hit = Hit(uuid.uuid4(), uuid.uuid4(), "notes.pdf", "Intro", 3, "SYN starts it.", 0.1)
        return Retrieval(hits=[hit], queries=[["tcp syn"]])

    monkeypatch.setattr(agent_tools, "retrieve", fake_retrieve)
    result, events, _ = await play(
        [AIMessage("", tool_calls=[call("search_materials", question="why syn")]),
         AIMessage("Because of sequence numbers [1].")],
        "why SYN?",
    )  # fmt: skip
    assert result.text == "Because of sequence numbers [1]."
    assert result.sources[0]["n"] == 1 and result.sources[0]["page"] == 3
    assert [a["agent"] for a in result.activity] == ["tutor", "researcher"]
    state = await graph.aget_state({"configurable": {"thread_id": str(conv)}})
    kinds = [m.type for m in state.values["messages"]]
    assert kinds == ["human", "ai"]  # no tool calls or tool results left behind


async def test_a_turn_never_runs_more_than_the_tool_cap(setup):
    graph, conv, play = setup
    # A model that keeps asking for tools, even after none are offered.
    script = [AIMessage("", tool_calls=[call("get_learner_profile")]) for _ in range(12)]
    result, events, model = await play(script, "loop forever")
    ran = [a for a in result.activity if a["text"] == "Checked your learner profile"]
    assert len(ran) <= MAX_TOOL_CALLS
    assert result.text.strip()  # it still ends with an answer for the learner
    assert model.seen_tool_names[-1] == [] or len(model.seen_tool_names) <= MAX_TOOL_CALLS + 1


async def test_a_failed_turn_leaves_the_thread_usable(setup):
    graph, conv, play = setup
    with pytest.raises(RuntimeError):
        # tool call, then the model fails before answering
        await play([AIMessage("", tool_calls=[call("get_learner_profile")])], "hi")
    state = await graph.aget_state({"configurable": {"thread_id": str(conv)}})
    assert state.values.get("messages", []) == []  # half-finished messages were rolled back
    result, _, _ = await play([AIMessage("Back to normal.")], "hello again")
    assert result.text == "Back to normal."


def test_search_tool_is_only_offered_when_materials_exist():
    base = {"messages": [HumanMessage("x")], "sources": [], "steps": 0}
    with_docs = agent_tools.tools_for({**base, "materials": ["a.pdf"], "pending_question": None})
    without = agent_tools.tools_for({**base, "materials": [], "pending_question": None})
    assert "search_materials" in [t.name for t in with_docs]
    assert "search_materials" not in [t.name for t in without]


async def test_sources_are_listed_when_the_model_forgets_to_cite(setup, monkeypatch):
    graph, conv, play = setup

    async def fake_retrieve(question, history, status, only=None):
        hit = Hit(uuid.uuid4(), uuid.uuid4(), "notes.pdf", "Intro", 3, "SYN starts it.", 0.1)
        return Retrieval(hits=[hit], queries=[["tcp syn"]])

    monkeypatch.setattr(agent_tools, "retrieve", fake_retrieve)
    search = AIMessage("", tool_calls=[call("search_materials", question="why syn")])
    result, events, _ = await play([search, AIMessage("Because of sequence numbers.")], "why SYN?")
    assert result.citations_added
    assert result.text.endswith("*Sources consulted:* [1]")
    streamed = "".join(e["text"] for e in events if e["type"] == "token")
    assert streamed.endswith("*Sources consulted:* [1]")  # the learner sees it live too

    search = AIMessage("", tool_calls=[call("search_materials", question="why syn")])
    result, _, _ = await play([search, AIMessage("Because of numbers [1].")], "again")
    assert not result.citations_added and "Sources consulted" not in result.text


async def test_materials_picked_for_a_message_are_the_only_ones_searched(monkeypatch):
    seen: list[list[str]] = []

    async def fake_titles(only):
        seen.append([str(d) for d in only])
        return ["slides.pdf (covers: graphs)"]

    async def chat_materials(conversation_id):
        return [uuid.uuid4(), uuid.uuid4()]

    async def no_log(*args, **kwargs):
        pass

    async def no_hint(content, allowed):
        return None

    monkeypatch.setattr(llm, "_log", no_log)
    monkeypatch.setattr(runner, "ready_materials", fake_titles)
    monkeypatch.setattr(runner, "conversation_documents", chat_materials)
    monkeypatch.setattr(runner, "materials_hint", no_hint)
    model = ScriptedModel(script=[AIMessage("ok")], seen_tool_names=[])
    monkeypatch.setattr(llm, "build_model", lambda route: model)
    picked = uuid.uuid4()

    async def emit(e: dict):
        pass

    graph = build_graph(InMemorySaver())
    await runner.run_turn(graph, uuid.uuid4(), "explain this", [], emit, focus=[picked])
    assert seen == [[str(picked)]]
