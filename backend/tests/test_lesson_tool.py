import json

from app.agent import tools
from app.agent.tools import ToolContext, run_tool
from app.lessons import blocks
from app.lessons.generate import LessonResult, Plan, missing_for


def _ctx(events, state=None):
    return ToolContext(state=state or {}, emit=events.append)  # ty: ignore[invalid-argument-type]


# ---- the create_visual tool --------------------------------------------------------------


async def test_create_visual_emits_the_scene_and_remembers_its_elements(monkeypatch):
    scene = {"elements": [{"id": "a", "label": "A"}], "timeline": {"steps": [{}, {}, {}]}}

    async def fake(topic):
        return LessonResult(scene=scene, attempts=2, blocks=["stage", "steps"])

    monkeypatch.setattr(tools, "generate_visual", fake)
    events: list[dict] = []
    out = await run_tool("create_visual", {"topic": "tcp"}, _ctx(events))
    assert {"type": "lesson", "scene": scene} in events
    assert out.updates == {"lesson_elements": [{"id": "a", "label": "A"}], "lesson_steps": True}
    activity = " ".join(e.get("text", "") for e in events)
    assert "stage + steps" in activity and "after one fix" in activity  # the plan is visible


async def test_failed_visual_falls_back_to_words(monkeypatch):
    async def fake(topic):
        return LessonResult(scene=None, attempts=2, blocks=["plot"])

    monkeypatch.setattr(tools, "generate_visual", fake)
    events: list[dict] = []
    out = await run_tool("create_visual", {"topic": "x"}, _ctx(events))
    assert not any(e["type"] == "lesson" for e in events)
    assert "in words" in out.content


async def test_highlight_only_accepts_known_elements():
    state = {"lesson_elements": [{"id": "a", "label": "Server A"}]}
    events: list[dict] = []
    out = await run_tool("highlight_in_lesson", {"ids": ["a", "zzz"]}, _ctx(events, state))
    assert {"type": "highlight", "ids": ["a"]} in events
    bad = await run_tool("highlight_in_lesson", {"ids": ["zzz"]}, _ctx(events, state))
    assert "Valid ids" in bad.content and "Highlighted" in out.content


# ---- blocks: what the model is shown depends on what the question needs --------------------


def _props(blocks_):
    return blocks.compose_schema(blocks_, "groq")["properties"]


def test_each_block_brings_only_its_own_parts():
    diagram = _props(["stage", "steps"])
    assert "timeline" in diagram and "trace" not in diagram
    assert set(diagram["overlays"]["properties"]) == {"labels", "statuses", "metricCards"}
    sorting = _props(["array"])
    assert "trace" in sorting and "timeline" not in sorting
    assert sorting["elements"]["maxItems"] == 0  # no stage, so no elements
    assert set(sorting["overlays"]["properties"]) == {
        "arrays",
        "lists",
        "codes",
        "workCharts",
        "controls",
        "metricCards",
    }
    graph = _props(["graph"])
    assert (
        "graphs" in graph["overlays"]["properties"]
        and "arrays" not in graph["overlays"]["properties"]
    )


def test_blocks_combine_and_steps_never_stand_alone():
    both = _props(["steps", "plot", "array"])
    assert "timeline" in both and "trace" in both
    assert {"plots", "arrays"} <= set(both["overlays"]["properties"])
    assert blocks.normalize(["steps"]) == ["stage", "steps"]
    assert blocks.normalize(["nonsense"]) == ["stage", "steps"]
    assert blocks.normalize(["graph", "plot", "plot"]) == ["plot", "graph"]


def test_variable_roles_are_only_offered_where_derived_numbers_exist():
    plain = blocks.compose_schema(["stage", "steps"])["$defs"]["variable"]["properties"]
    assert "role" not in plain and "expression" not in plain
    math = blocks.compose_schema(["plot"])["$defs"]["variable"]["properties"]
    assert "role" in math and "expression" in math


def test_schema_stays_small_enough_for_the_free_tier():
    for combo in (["stage", "steps"], ["plot"], ["array"], ["graph"], ["steps", "plot", "array"]):
        tokens = len(json.dumps(blocks.compose_schema(combo), separators=(",", ":"))) // 4
        assert tokens < 3200, (combo, tokens)


def test_prompt_has_only_the_rules_and_examples_of_the_chosen_blocks():
    diagram = blocks.compose_prompt(["stage", "steps"])
    assert "Block stage" in diagram and "Block steps" in diagram
    assert "Block plot" not in diagram and "Block array" not in diagram
    assert "How your browser finds a website" in diagram  # the DNS example
    sorting = blocks.compose_prompt(["array"])
    assert "Block array" in sorting and "bubble" in sorting and "Block stage" not in sorting
    mixed = blocks.compose_prompt(["steps", "plot", "array"])
    assert "Why sorting gets expensive" in mixed  # the mixed example shows blocks composing


def test_every_block_example_exists_and_is_json():
    for b in blocks.BLOCKS.values():
        if b.example:
            json.loads((blocks.FIXTURES / f"{b.example}.json").read_text(encoding="utf-8"))
    json.loads((blocks.FIXTURES / f"{blocks.MIXED_EXAMPLE}.json").read_text(encoding="utf-8"))


# ---- what the schema cannot demand ------------------------------------------------------------


def test_missing_parts_are_named_for_the_repair():
    assert "too few steps" in missing_for(["steps"], {"timeline": {"steps": [{}]}})
    # a one-step timeline the plan never asked for would still show Play and stop at once
    one_step = {"elements": [{}], "timeline": {"steps": [{}]}}
    assert "too few steps" in missing_for(["stage"], one_step)
    assert "plot" in missing_for(["plot"], {"overlays": {}})
    assert "sort trace" in missing_for(["array"], {"overlays": {"arrays": [{}]}})
    assert "graph trace" in missing_for(["graph"], {"trace": {"kind": "sort"}})
    assert missing_for(["array"], {"trace": {"kind": "sort"}, "overlays": {"arrays": [{}]}}) is None
    assert Plan(blocks=["plot"], title="t", idea="i").blocks == ["plot"]
    calc = {"overlays": {"controls": [{}], "metricCards": [{}]}, "variables": [{"role": "input"}]}
    assert "formula" in missing_for(["calculator"], calc)  # results must be formulas, not numbers
    calc["variables"].append({"role": "derived", "expression": "m*12"})
    assert missing_for(["calculator"], calc) is None


def test_a_diagram_is_its_own_picture_with_figures_and_never_also_a_stage():
    assert blocks.normalize(["stage", "diagram", "steps"]) == ["diagram", "steps"]
    diagram = _props(["diagram", "steps"])
    assert "timeline" in diagram and "zones" in diagram
    variants = blocks.compose_schema(["diagram"], "groq")["$defs"]["entity"]["properties"][
        "variant"
    ]
    assert "figure" in variants["enum"]
    assert "photosynthesis" in blocks.compose_prompt(["diagram", "steps"])
    assert blocks.kit_for(["diagram", "steps"]) == "science"


def test_a_calculator_gets_inputs_formulas_chart_and_table_but_no_stage():
    calc = _props(["calculator"])
    assert calc["elements"]["maxItems"] == 0
    assert set(calc["overlays"]["properties"]) == {"plots", "tables", "controls", "metricCards"}
    assert (
        "expression"
        in blocks.compose_schema(["calculator"], "groq")["$defs"]["variable"]["properties"]
    )


# ---- detours: extra steps inside the lesson ------------------------------------------


async def test_insert_steps_adds_validated_steps_and_only_known_highlights():
    state = {"lesson_elements": [{"id": "root", "label": "Root server"}], "lesson_steps": True}
    events: list[dict] = []
    out = await run_tool(
        "insert_steps",
        {
            "steps": [
                {
                    "title": "Why the root?",
                    "narration": "It knows who runs .com.",
                    "highlight": ["root", "ghost"],
                },
                {"title": "", "narration": "x"},
            ]
        },
        _ctx(events, state),
    )
    sent = next(e for e in events if e["type"] == "insert_steps")["steps"]
    assert len(sent) == 1  # the empty one is dropped
    assert sent[0]["actions"] == [
        {"type": "highlight", "targets": ["root"]}
    ]  # the unknown id is dropped
    assert sent[0]["id"].startswith("d") and "added" in out.content


async def test_insert_steps_without_content_is_refused():
    events: list[dict] = []
    out = await run_tool("insert_steps", {"steps": []}, _ctx(events, {"lesson_steps": True}))
    assert "needs steps" in out.content and not events


def test_detours_are_offered_only_while_a_lesson_with_steps_is_on_screen():
    names = lambda s: {t.name for t in tools.tools_for(s)}  # noqa: E731
    base = {"materials": [], "pending_question": None}
    assert "insert_steps" not in names({**base, "lesson_steps": False})
    assert "insert_steps" in names({**base, "lesson_steps": True})
    assert "highlight_in_lesson" not in names({**base, "lesson_elements": []})


def test_the_tutor_is_told_exactly_what_a_visual_offers():
    from app.agent.tools import on_screen

    lesson = json.loads((blocks.FIXTURES / "dns-lesson.json").read_text(encoding="utf-8"))
    said = on_screen(lesson)
    assert "6 narrated steps" in said and "no sliders or input fields" in said
    calc = json.loads((blocks.FIXTURES / "sip-calculator.json").read_text(encoding="utf-8"))
    said = on_screen(calc)
    assert "Years (slider)" in said and "Monthly investment" in said and "no steps" in said
