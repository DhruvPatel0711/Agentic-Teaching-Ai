import json

import pytest

from app.lessons import generate
from app.lessons.blocks import FIXTURES
from app.lessons.generate import Plan, generate_visual
from app.scenes import ValidationReport, validate_scene

pytestmark = pytest.mark.anyio


def _fixture(name):
    return json.loads((FIXTURES / f"{name}.json").read_text(encoding="utf-8"))


class Script:
    """Stands in for the model: returns the scenes in order and records what it was shown."""

    def __init__(self, *scenes):
        self.scenes = list(scenes)
        self.seen = []

    async def __call__(self, task, messages, schema, **kw):
        self.seen.append(
            (
                task,
                messages,
                schema(type("R", (), {"provider": "groq"}))
                if callable(schema) and not isinstance(schema, type)
                else None,
            )
        )
        if task == "lesson_critic":
            return generate.Critique(ok=True), None, False
        return self.scenes.pop(0), None, False


@pytest.fixture
def anyio_backend():
    return "asyncio"


async def test_a_valid_scene_is_returned_after_one_attempt(monkeypatch):
    script = Script(_fixture("quadratic-explorer"))
    monkeypatch.setattr(generate, "complete_structured", script)
    result = await generate_visual("parabolas", Plan(blocks=["plot"], title="t", idea="i"))
    assert result.scene and result.attempts == 1 and result.blocks == ["plot"]
    task, messages, schema = script.seen[0]
    assert "Block plot" in messages[0].content and "Block array" not in messages[0].content
    assert (
        "plots" in schema["properties"]["overlays"]["properties"]
        and "timeline" not in schema["properties"]
    )


async def test_an_invalid_scene_is_repaired_once_using_the_checker_report(monkeypatch):
    bad = _fixture("quadratic-explorer")
    bad["overlays"]["plots"][0]["curves"][0]["expression"] = "a*x^2 + q*x"
    script = Script(bad, _fixture("quadratic-explorer"))
    monkeypatch.setattr(generate, "complete_structured", script)
    result = await generate_visual("parabolas", Plan(blocks=["plot"], title="t", idea="i"))
    assert result.scene and result.attempts == 2
    repair_prompt = script.seen[1][1][-1].content
    assert (
        "UNKNOWN_VARIABLE" in repair_prompt and "q" in repair_prompt
    )  # the model is told what was wrong


async def test_two_bad_scenes_give_up_instead_of_looping(monkeypatch):
    bad = _fixture("quadratic-explorer")
    bad["overlays"]["plots"][0]["xMin"] = 99
    monkeypatch.setattr(generate, "complete_structured", Script(bad, bad))
    result = await generate_visual("parabolas", Plan(blocks=["plot"], title="t", idea="i"))
    assert result.scene is None and result.attempts == 2 and result.issues


async def test_a_scene_missing_what_the_blocks_need_is_sent_back(monkeypatch):
    thin = _fixture("quadratic-explorer")
    del thin["overlays"]["controls"]
    monkeypatch.setattr(
        generate, "complete_structured", Script(thin, _fixture("quadratic-explorer"))
    )
    result = await generate_visual("parabolas", Plan(blocks=["plot"], title="t", idea="i"))
    assert result.scene and result.attempts == 2


async def test_the_mixed_example_validates_so_it_is_safe_to_show_the_model():
    report: ValidationReport = await validate_scene(_fixture("sorting-cost-lesson"))
    assert report.ok and report.issues == []
