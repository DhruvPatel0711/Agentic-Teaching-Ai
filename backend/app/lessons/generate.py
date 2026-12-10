"""Question -> a checked scene built from blocks.

Planner picks the blocks, Visualizer writes the scene from a schema and rules cut to those
blocks, the checker validates it, one repair fixes what it reported, and (for narrated scenes)
a Critic reads the teaching. If nothing valid comes out the caller explains in words.
"""

import json
from dataclasses import dataclass, field
from typing import Literal

from langchain_core.messages import HumanMessage, SystemMessage
from pydantic import BaseModel, Field

from app.lessons.blocks import BLOCKS, compose_prompt, compose_schema, normalize
from app.llm import Route, complete_structured
from app.prompts import load_prompt
from app.scenes import ValidationIssue, validate_scene

MAX_REPAIRS = 1
MIN_STEPS = 3


class Plan(BaseModel):
    blocks: list[Literal["stage", "diagram", "steps", "plot", "calculator", "array", "graph"]] = (
        Field(max_length=3)
    )
    title: str = Field(max_length=80)
    idea: str = Field(max_length=300)


class Critique(BaseModel):
    ok: bool
    problems: list[str] = []


@dataclass
class LessonResult:
    scene: dict | None
    attempts: int = 0
    issues: list[ValidationIssue] = field(default_factory=list)  # left over from the last attempt
    route: Route | None = None
    critic_notes: list[str] = field(default_factory=list)  # problems the critic raised
    blocks: list[str] = field(default_factory=list)  # what the Planner chose


async def plan_visual(topic: str) -> Plan:
    text, digest = load_prompt("compose_plan")
    try:
        plan, _, _ = await complete_structured(
            "lesson_plan",
            [SystemMessage(text), HumanMessage(f"Topic: {topic}")],
            Plan,
            prompt_name="compose_plan",
            prompt_hash=digest,
            agent="planner",
        )
        return plan
    except RuntimeError:  # no plan is better than no answer: a narrated diagram suits most topics
        return Plan(blocks=["stage", "steps"], title=topic[:60], idea=topic)


async def _critique(scene: dict) -> list[str]:
    """Teaching-quality problems found by a second model; empty if sound or if it cannot say."""
    text, digest = load_prompt("lesson_critic")
    try:
        verdict, _, _ = await complete_structured(
            "lesson_critic",
            [SystemMessage(text), HumanMessage(json.dumps(scene))],
            Critique,
            prompt_name="lesson_critic",
            prompt_hash=digest,
            agent="critic",
        )
    except RuntimeError:  # a missing review must not block the lesson
        return []
    return [] if verdict.ok else verdict.problems[:3]


def _issue_text(issues: list[ValidationIssue]) -> str:
    return "\n".join(
        f"- [{i.code}] {i.path}: {i.message}" + (f" Fix: {i.suggestion}" if i.suggestion else "")
        for i in issues
    )


def tidy(scene: dict) -> dict:
    """Fix, without a model call, slips the checker would reject but whose meaning is plain.

    Each case was seen in live runs: elements nested inside `stage`, empty optional formulas
    (Gemini fills every optional field), controls listed in `show` (they are always on screen),
    show actions left with no targets, cues not copied from the narration, and arrows or step
    targets naming parts that were never made (the water cycle, twice in a row).
    """
    stage = scene.get("stage")
    if isinstance(stage, dict):
        for key in ("elements", "relations", "zones"):
            if key in stage and not scene.get(key):
                scene[key] = stage.pop(key)
            else:
                stage.pop(key, None)
    known = {v.get("id") for v in scene.get("variables", []) if isinstance(v, dict)}
    for v in scene.get("variables", []):
        if isinstance(v, dict) and v.get("expression") == "":
            del v["expression"]
        # a start outside its own range ("-1 = not reached" with min 0): widen the range to keep it
        c, start = (
            (v.get("constraints"), v.get("initialValue")) if isinstance(v, dict) else (None, None)
        )
        if isinstance(c, dict) and isinstance(start, (int, float)) and not isinstance(start, bool):
            if isinstance(c.get("min"), (int, float)) and start < c["min"]:
                c["min"] = start
            if isinstance(c.get("max"), (int, float)) and start > c["max"]:
                c["max"] = start
    for e in scene.get("elements", []):
        if isinstance(e, dict) and "stateRef" in e and e["stateRef"] not in known:
            del e["stateRef"]
    controls = {c.get("id") for c in (scene.get("overlays") or {}).get("controls", []) or []}
    elements = {e.get("id") for e in scene.get("elements", []) if isinstance(e, dict)}
    if isinstance(scene.get("relations"), list):
        scene["relations"] = [
            r
            for r in scene["relations"]
            if isinstance(r, dict) and r.get("source") in elements and r.get("target") in elements
        ]
    nameable = elements | {
        x.get("id")
        for key in ("relations", "zones")
        for x in scene.get(key) or []
        if isinstance(x, dict)
    }
    for items in (scene.get("overlays") or {}).values():
        if isinstance(items, list):
            nameable |= {x.get("id") for x in items if isinstance(x, dict)}
    for step in (scene.get("timeline") or {}).get("steps", []):
        narration = step.get("narration", "")
        # camera moves, highlights and notes only touch diagram elements; a plot has none
        cam = step.get("camera")
        if isinstance(cam, dict) and isinstance(cam.get("focus"), list):
            cam["focus"] = [t for t in cam["focus"] if t in elements]
            if not cam["focus"]:
                del cam["focus"]
        kept = []
        for a in step.get("actions", []):
            if a.get("type") in ("show", "hide") and isinstance(a.get("targets"), list):
                a["targets"] = [t for t in a["targets"] if t not in controls and t in nameable]
                if not a["targets"]:
                    continue
            if a.get("type") == "highlight" and isinstance(a.get("targets"), list):
                a["targets"] = [t for t in a["targets"] if t in elements]
                if not a["targets"]:
                    continue
            if a.get("type") == "note" and a.get("target") not in elements:
                continue
            if "cue" in a and a["cue"] not in narration:
                del a["cue"]
            kept.append(a)
        step["actions"] = kept
    return scene


def whole_lesson(scene: dict) -> bool:
    return len((scene.get("timeline") or {}).get("steps", [])) >= MIN_STEPS


def missing_for(blocks: list[str], scene: dict) -> str | None:
    """What a scene of these blocks must contain that the schema alone cannot demand."""
    o = scene.get("overlays") or {}
    # a timeline the plan did not ask for still gets a Play button: it must be a whole lesson too
    if ("steps" in blocks or scene.get("timeline")) and not whole_lesson(scene):
        return "The scene has too few steps. Write 4 to 7 steps."
    if "plot" in blocks and not (o.get("plots") and o.get("controls")):
        return "A plot block needs at least one plot and one slider in overlays."
    if "array" in blocks and not (scene.get("trace", {}).get("kind") == "sort" and o.get("arrays")):
        return "An array block needs a sort trace and an overlays.arrays panel."
    if "graph" in blocks and not (
        scene.get("trace", {}).get("kind") == "graph" and o.get("graphs")
    ):
        return "A graph block needs a graph trace and an overlays.graphs panel."
    if "calculator" in blocks:
        derived = [
            v
            for v in scene.get("variables", [])
            if v.get("role") == "derived" and v.get("expression")
        ]
        if not (o.get("controls") and o.get("metricCards") and derived):
            return (
                "A calculator needs inputs with controls, at least one formula "
                "(a derived variable with an expression) and result cards."
            )
    if ("stage" in blocks or "diagram" in blocks) and not scene.get("elements"):
        return "A stage block needs elements."
    return None


async def generate_visual(topic: str, plan: Plan | None = None) -> LessonResult:
    plan = plan or await plan_visual(topic)
    blocks = normalize(list(plan.blocks))
    system = compose_prompt(blocks)
    repair, repair_hash = load_prompt("lesson_repair")
    messages: list = [
        SystemMessage(system),
        HumanMessage(
            f"Topic: {topic}\nTitle: {plan.title}\nWhat the learner should understand: {plan.idea}"
        ),
    ]
    result = LessonResult(scene=None, blocks=blocks)
    for attempt in range(MAX_REPAIRS + 1):
        scene, route, _ = await complete_structured(
            "lesson_scene",
            messages,
            lambda r: compose_schema(blocks, r.provider),
            prompt_name="compose_scene" if attempt == 0 else "lesson_repair",
            prompt_hash=None if attempt == 0 else repair_hash,
            agent="visualizer",
        )
        scene = tidy(scene)
        if "diagram" in blocks:  # a diagram is drawn flat, whatever the model wrote
            scene["stage"] = {**(scene.get("stage") or {}), "projection": "flat", "grid": False}
        report = await validate_scene(scene)
        result.attempts, result.route, result.issues = attempt + 1, route, report.errors
        notes = _issue_text(report.errors) if not report.ok else ""
        if report.ok:
            gap = missing_for(blocks, scene)
            if gap:
                notes = f"- {gap}"
                result.critic_notes = [notes]
            else:
                result.scene = scene  # valid; accept it unless the critic finds a fixable problem
                if attempt < MAX_REPAIRS and "steps" in blocks:  # the critic reads narration
                    problems = await _critique(scene)
                    notes = "\n".join(f"- {p}" for p in problems)
                    result.critic_notes = problems
        if not notes or attempt == MAX_REPAIRS:
            return result
        # Groq's free tier caps one request at 8,000 tokens a minute: the repair drops the example
        # (the model has its own scene now) and sends that scene without spaces.
        messages = [
            SystemMessage(compose_prompt(blocks, examples=False)),
            messages[1],
            HumanMessage(
                repair.format(issues=notes)
                + "\n\nYour scene:\n"
                + json.dumps(scene, separators=(",", ":"), ensure_ascii=False)
            ),
        ]
    return result


async def generate_lesson(topic: str) -> LessonResult:
    """A narrated diagram, without asking the Planner (kept for simple callers and tests)."""
    return await generate_visual(
        topic, Plan(blocks=["stage", "steps"], title=topic[:60], idea=topic)
    )


__all__ = ["BLOCKS", "LessonResult", "Plan", "generate_lesson", "generate_visual", "plan_visual"]
