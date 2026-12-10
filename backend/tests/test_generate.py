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


async def test_a_repair_drops_the_example_to_stay_under_the_rate_limit(monkeypatch):
    bad = _fixture("quadratic-explorer")
    bad["overlays"]["plots"][0]["curves"][0]["expression"] = "a*x^2 + q*x"
    script = Script(bad, _fixture("quadratic-explorer"))
    monkeypatch.setattr(generate, "complete_structured", script)
    await generate_visual("parabolas", Plan(blocks=["plot"], title="t", idea="i"))
    first, repair = script.seen[0][1][0].content, script.seen[1][1][0].content
    assert "Example of a valid scene" in first and "Example of a valid scene" not in repair
    assert '", "' not in script.seen[1][1][-1].content  # the scene is sent without spaces


def test_tidy_fixes_plain_slips_and_the_scene_then_checks():
    scene = _fixture("dns-lesson")
    scene["stage"]["elements"] = scene.pop("elements")  # nested by mistake
    scene["variables"][0]["expression"] = ""  # an empty optional field
    scene["elements"] = []
    scene["overlays"] = {**(scene.get("overlays") or {}), "controls": []}
    step = scene["timeline"]["steps"][0]
    step["actions"].append({"type": "show", "targets": []})
    step["actions"].append(
        {
            "type": "highlight",
            "targets": [scene["stage"]["elements"][0]["id"]],
            "cue": "words not said",
        }
    )
    out = generate.tidy(scene)
    assert out["elements"] and "elements" not in out["stage"]
    assert "expression" not in out["variables"][0]
    assert all(
        a.get("targets") for a in out["timeline"]["steps"][0]["actions"] if a["type"] == "show"
    )
    assert "cue" not in out["timeline"]["steps"][0]["actions"][-1]


async def test_a_tidied_scene_passes_the_checker():
    scene = _fixture("dns-lesson")
    scene["stage"]["elements"] = scene.pop("elements")
    report = await validate_scene(generate.tidy(scene))
    assert report.ok, report.errors


def test_tidy_drops_camera_highlight_and_note_aimed_at_things_that_are_not_elements():
    scene = _fixture("quadratic-explorer")  # a plot: no diagram elements
    scene["timeline"] = {
        "steps": [
            {
                "id": "s1",
                "title": "t",
                "narration": "n",
                "camera": {"zoom": 1.1, "focus": ["quadPlot"]},
                "actions": [
                    {"type": "highlight", "targets": ["quadPlot"]},
                    {"type": "note", "target": "quadPlot", "title": "x", "lines": []},
                    {"type": "set", "variable": "a", "value": 2},
                ],
            }
        ]
    }
    step = generate.tidy(scene)["timeline"]["steps"][0]
    assert "focus" not in step["camera"] and step["camera"]["zoom"] == 1.1
    assert [a["type"] for a in step["actions"]] == ["set"]


def test_tidy_widens_a_range_to_keep_a_start_value_outside_it():
    scene = _fixture("quadratic-explorer")
    scene["variables"].append(
        {
            "id": "dist",
            "type": "integer",
            "initialValue": -1,
            "role": "input",
            "constraints": {"min": 0, "max": 10},
        }
    )  # noqa: E501
    out = generate.tidy(scene)["variables"][-1]
    assert out["constraints"] == {"min": -1, "max": 10} and out["initialValue"] == -1


def test_tidy_drops_arrows_and_step_targets_naming_parts_never_made():
    scene = _fixture("photosynthesis")
    scene["relations"].append(
        {"id": "ghost", "source": "chloro", "target": "roots", "direction": "directed"}
    )
    scene["timeline"]["steps"][0]["actions"][0]["targets"].append("evaporation")
    tidied = generate.tidy(scene)
    assert "ghost" not in [r["id"] for r in tidied["relations"]]
    assert "evaporation" not in tidied["timeline"]["steps"][0]["actions"][0]["targets"]
    assert "leafZone" in tidied["timeline"]["steps"][0]["actions"][0]["targets"]  # zones stay
