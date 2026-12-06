"""Router tests use fake models, so they never touch the network or API quota."""

from langchain_core.language_models.fake_chat_models import GenericFakeChatModel
from langchain_core.messages import AIMessage, HumanMessage

from app import llm
from app.llm import Route, StreamResult, stream_chat


class Boom(GenericFakeChatModel):
    def _stream(self, *a, **k):
        raise RuntimeError("provider down")


def fake_ok(text: str):
    return GenericFakeChatModel(messages=iter([AIMessage(content=text)]))


async def test_falls_back_when_primary_fails(monkeypatch):
    logged = []

    async def fake_log(*args):
        logged.append(args)

    monkeypatch.setattr(llm, "_log", fake_log)
    monkeypatch.setitem(llm.ROUTES, "t", [Route("groq", "a"), Route("gemini", "b")])

    def build(route):
        return Boom(messages=iter([])) if route.provider == "groq" else fake_ok("hello world")

    result = StreamResult()
    chunks = [c async for c in stream_chat("t", [HumanMessage("hi")], result, build=build)]
    assert "".join(chunks) == "hello world"
    assert result.route == Route("gemini", "b")
    assert result.fallback_used is True
    assert len(logged) == 2  # the failed attempt and the successful one are both logged


async def test_all_routes_failing_raises(monkeypatch):
    async def fake_log(*args):
        pass

    monkeypatch.setattr(llm, "_log", fake_log)
    monkeypatch.setitem(llm.ROUTES, "t", [Route("groq", "a")])
    result = StreamResult()
    try:
        _ = [
            c
            async for c in stream_chat(
                "t", [HumanMessage("hi")], result, build=lambda r: Boom(messages=iter([]))
            )
        ]
    except RuntimeError as e:
        assert "all models failed" in str(e)
    else:
        raise AssertionError("expected RuntimeError")


def test_scene_and_helper_routes_ask_for_low_reasoning_but_chat_does_not():
    from app.llm import ROUTES

    assert ROUTES["lesson_scene"][0].reasoning == "low"
    assert (
        ROUTES["lesson_plan"][0].reasoning == "low"
        and ROUTES["lesson_critic"][0].reasoning == "low"
    )
    assert ROUTES["tutor_agent"][0].reasoning is None  # the Tutor keeps its default depth
    assert ROUTES["tutor_agent"][0] != ROUTES["lesson_scene"][0]  # and routes stay distinct values
