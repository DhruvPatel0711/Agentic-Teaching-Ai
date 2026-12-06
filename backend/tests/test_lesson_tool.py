from app.agent import tools
from app.agent.tools import ToolContext, run_tool
from app.lessons.generate import LessonResult
from app.lessons.schema import lesson_schema


def _ctx(events):
    return ToolContext(state={}, emit=events.append)  # ty: ignore[invalid-argument-type]


async def test_create_lesson_emits_the_scene(monkeypatch):
    scene = {"timeline": {"steps": [{}, {}, {}]}, "elements": [{"id": "a", "label": "A"}]}

    async def fake(topic):
        return LessonResult(scene=scene, attempts=2)

    monkeypatch.setattr(tools, "generate_lesson", fake)
    events: list[dict] = []
    out = await run_tool("create_lesson", {"topic": "tcp"}, _ctx(events))
    assert {"type": "lesson", "scene": scene} in events
    assert "3-step" in out.content
    assert any("after one fix" in e.get("text", "") for e in events)


async def test_failed_lesson_falls_back_to_words(monkeypatch):
    async def fake(topic):
        return LessonResult(scene=None, attempts=2)

    monkeypatch.setattr(tools, "generate_lesson", fake)
    events: list[dict] = []
    out = await run_tool("create_lesson", {"topic": "tcp"}, _ctx(events))
    assert not any(e["type"] == "lesson" for e in events)
    assert "in words" in out.content


def test_lesson_schema_is_smaller_and_self_contained():
    s = lesson_schema("groq")
    assert "simulation" not in s["properties"]
    assert "timeline" in s["required"]
    assert "step" in s["$defs"]


async def test_highlight_only_accepts_known_elements():
    state = {"lesson_elements": [{"id": "a", "label": "Server A"}]}
    events: list[dict] = []
    ctx = ToolContext(state=state, emit=events.append)  # ty: ignore[invalid-argument-type]
    out = await run_tool("highlight_in_lesson", {"ids": ["a", "zzz"]}, ctx)
    assert {"type": "highlight", "ids": ["a"]} in events
    bad = await run_tool("highlight_in_lesson", {"ids": ["zzz"]}, ctx)
    assert "Valid ids" in bad.content and "Highlighted" in out.content
