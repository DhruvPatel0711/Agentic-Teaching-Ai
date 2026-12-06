"""The backend runs the browser's own scene checker. These tests need Node and a built checker
(`cd frontend && npm run build:validator`); they skip themselves otherwise."""

import json
import shutil
from pathlib import Path

import pytest

from app.config import ROOT
from app.scenes import (
    DEFAULT_VALIDATOR,
    SCHEMA_FILE,
    SceneValidatorError,
    schema_for,
    validate_scene,
)

SCENES = ROOT / "frontend" / "src" / "fixtures" / "scenes"
GOOD = json.loads((SCENES / "queueing-poc.json").read_text(encoding="utf-8"))
BROKEN = json.loads((SCENES / "broken-poc.json").read_text(encoding="utf-8"))
EXPECTED = json.loads((SCENES / "broken-poc.expected.json").read_text(encoding="utf-8"))

needs_checker = pytest.mark.skipif(
    shutil.which("node") is None or not DEFAULT_VALIDATOR.is_file(),
    reason="needs Node and `npm run build:validator`",
)


@needs_checker
async def test_a_good_scene_passes():
    report = await validate_scene(GOOD)
    assert report.ok and report.issues == []


@needs_checker
async def test_backend_reports_exactly_what_the_browser_reports_for_the_broken_scene():
    report = await validate_scene(BROKEN)
    assert not report.ok
    assert [{"code": i.code, "path": i.path} for i in report.issues] == EXPECTED
    # the issues carry what an AI repair step needs
    cycle = next(i for i in report.issues if i.code == "EXPR_CYCLE")
    assert "load" in cycle.message and cycle.suggestion


@needs_checker
async def test_text_input_and_bad_json_are_handled():
    assert (await validate_scene(json.dumps(GOOD))).ok
    report = await validate_scene("{ not json")
    assert [i.code for i in report.errors] == ["JSON_PARSE"]


@needs_checker
async def test_an_unknown_field_is_named_in_the_issue():
    scene = json.loads(json.dumps(GOOD))
    scene["elements"][0]["colour"] = "red"
    report = await validate_scene(scene)
    assert report.errors[0].code == "SCHEMA"
    assert "colour" in report.errors[0].message


async def test_a_missing_checker_is_a_clear_error_not_a_crash(tmp_path: Path):
    with pytest.raises(SceneValidatorError, match="npm run build:validator"):
        await validate_scene(GOOD, validator=tmp_path / "nope.mjs")


def test_provider_schemas():
    full = json.loads(SCHEMA_FILE.read_text(encoding="utf-8"))
    assert schema_for("groq") == full and schema_for("ollama") == full  # accepted as written
    gemini = json.dumps(schema_for("gemini"))
    for dropped in ("maxItems", "minItems", "pattern", "discriminator", "exclusiveMinimum"):
        assert dropped not in gemini
    for kept in ('"$defs"', '"oneOf"', '"const"', '"enum"', '"required"'):
        assert kept in gemini  # the structure that matters stays
    assert "maxItems" in json.dumps(full)  # and the original was not changed


DNS = json.loads((SCENES / "dns-lesson.json").read_text(encoding="utf-8"))


@needs_checker
async def test_the_dns_lesson_passes_and_a_bad_step_is_explained():
    assert (await validate_scene(DNS)).ok
    broken = json.loads(json.dumps(DNS))
    broken["timeline"]["steps"][1]["actions"].append({"type": "show", "targets": ["askRoot"]})
    broken["timeline"]["steps"][2]["actions"].append(
        {"type": "set", "variable": "asked", "value": 99}
    )
    report = await validate_scene(broken)
    assert {(i.code, i.path.split(".actions")[0]) for i in report.errors} == {
        ("UNKNOWN_TARGET", "timeline.steps[1]"),
        ("BAD_RANGE", "timeline.steps[2]"),
    }
    hint = next(i for i in report.errors if i.code == "UNKNOWN_TARGET")
    assert "appear by themselves" in hint.message  # tells the author how to fix it


@needs_checker
@pytest.mark.parametrize("name", ["load-balancer-lesson", "latency-lesson"])
async def test_the_other_lesson_fixtures_pass_in_the_backend_too(name):
    report = await validate_scene(json.loads((SCENES / f"{name}.json").read_text(encoding="utf-8")))
    assert report.ok and report.issues == []


@needs_checker
async def test_the_quadratic_explorer_passes_in_the_backend_too():
    report = await validate_scene(
        json.loads((SCENES / "quadratic-explorer.json").read_text(encoding="utf-8"))
    )
    assert report.ok and report.issues == []


@needs_checker
async def test_the_sorting_fixture_passes_and_a_bad_list_is_refused():
    scene = json.loads((SCENES / "bubble-sort.json").read_text(encoding="utf-8"))
    assert (await validate_scene(scene)).ok
    scene["trace"]["values"] = [5]
    assert not (await validate_scene(scene)).ok


@needs_checker
@pytest.mark.parametrize(
    "name", ["graph-bfs", "graph-dijkstra", "tree-inorder", "sorting-cost-lesson"]
)
async def test_the_graph_fixtures_pass_in_the_backend_too(name):
    report = await validate_scene(json.loads((SCENES / f"{name}.json").read_text(encoding="utf-8")))
    assert report.ok and report.issues == []
