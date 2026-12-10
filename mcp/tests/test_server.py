import json

import httpx
import pytest
from mcp import Client

import aurora_mcp

pytestmark = pytest.mark.anyio


@pytest.fixture
def anyio_backend():
    return "asyncio"


def fake(status: int, body: object):
    return lambda method, path, **kw: httpx.Response(status, json=body)


async def test_the_tools_and_the_schema_are_offered():
    async with Client(aurora_mcp.server) as c:
        names = {t.name for t in (await c.list_tools()).tools}
        assert names == {"draw_scene", "list_visuals", "get_visual", "get_template"}
        schema = await c.read_resource("aurora://scene-schema")
        assert '"$schema"' in schema.contents[0].text


async def test_a_template_is_a_whole_scene():
    async with Client(aurora_mcp.server) as c:
        got = await c.call_tool("get_template", {"kind": "lesson"})
        scene = json.loads(got.content[0].text)
        assert scene["metadata"]["title"] and scene["elements"] and scene["timeline"]["steps"]


async def test_a_saved_scene_comes_back_with_a_link(monkeypatch):
    monkeypatch.setattr(aurora_mcp, "_api", fake(201, {"id": "abc", "title": "DNS"}))
    async with Client(aurora_mcp.server) as c:
        got = await c.call_tool("draw_scene", {"scene": {"metadata": {"title": "DNS"}}})
        assert not got.is_error
        assert json.loads(got.content[0].text)["url"].endswith("/#/lab/saved/abc")


async def test_a_refused_scene_says_what_to_fix_so_claude_can_retry(monkeypatch):
    issues = [
        {"path": "elements[2].variant", "message": "must be one of block, machine", "fix": "use machine"},
        {"path": "timeline.steps", "message": "The scene has too few steps.", "fix": None},
    ]
    monkeypatch.setattr(aurora_mcp, "_api", fake(422, {"detail": {"issues": issues}}))
    async with Client(aurora_mcp.server) as c:
        got = await c.call_tool("draw_scene", {"scene": {}})
        text = got.content[0].text
        assert got.is_error
        assert "1. elements[2].variant: must be one of block, machine Fix: use machine" in text
        assert "2. timeline.steps" in text and "call draw_scene again" in text


async def test_aurora_not_running_is_said_plainly(monkeypatch):
    monkeypatch.setattr(aurora_mcp, "API", "http://127.0.0.1:9")  # nothing listens there
    async with Client(aurora_mcp.server) as c:
        got = await c.call_tool("list_visuals", {})
        assert got.is_error and "not running" in got.content[0].text


async def test_every_call_is_logged_with_its_result_or_error(monkeypatch, tmp_path):
    log = tmp_path / "calls.jsonl"
    monkeypatch.setattr(aurora_mcp, "LOG", str(log))
    monkeypatch.setattr(
        aurora_mcp, "_api", fake(422, {"detail": {"issues": [{"path": "x", "message": "bad", "fix": None}]}})
    )
    async with Client(aurora_mcp.server) as c:
        await c.call_tool("get_template", {"kind": "algorithm"})
        await c.call_tool("draw_scene", {"scene": {"a": 1}})
    first, second = [json.loads(line) for line in log.read_text(encoding="utf-8").splitlines()]
    assert first["tool"] == "get_template" and first["args"] == {"kind": "algorithm"} and "result" in first
    assert second["tool"] == "draw_scene" and second["args"] == {"scene": {"a": 1}}
    assert "x: bad" in second["error"] and second["ms"] >= 0


async def test_a_message_that_names_its_place_is_not_prefixed_twice(monkeypatch):
    issue = {
        "path": "elements[5]",
        "message": "elements[5]: must have required property 'label'",
        "fix": None,
    }
    monkeypatch.setattr(aurora_mcp, "_api", fake(422, {"detail": {"issues": [issue]}}))
    async with Client(aurora_mcp.server) as c:
        text = (await c.call_tool("draw_scene", {"scene": {}})).content[0].text
        assert "1. elements[5]: must have required property 'label'" in text
