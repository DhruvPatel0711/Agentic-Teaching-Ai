"""Topic -> a checked lesson scene: write, check, repair once; else give up (caller uses text)."""

import json
from dataclasses import dataclass, field

from langchain_core.messages import HumanMessage, SystemMessage
from pydantic import BaseModel

from app.lessons.schema import lesson_schema
from app.llm import Route, complete_structured
from app.prompts import load_prompt
from app.scenes import ValidationIssue, validate_scene

MAX_REPAIRS = 1
MIN_STEPS = 3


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


async def generate_lesson(topic: str) -> LessonResult:
    system, system_hash = load_prompt("lesson_scene")
    repair, repair_hash = load_prompt("lesson_repair")
    messages: list = [SystemMessage(system), HumanMessage(f"Topic: {topic}")]
    result = LessonResult(scene=None)
    for attempt in range(MAX_REPAIRS + 1):
        scene, route, _ = await complete_structured(
            "lesson_scene",
            messages,
            lambda r: lesson_schema(r.provider),
            prompt_name="lesson_scene" if attempt == 0 else "lesson_repair",
            prompt_hash=system_hash if attempt == 0 else repair_hash,
            agent="visualizer",
        )
        report = await validate_scene(scene)
        result.attempts, result.route, result.issues = attempt + 1, route, report.errors
        notes = _issue_text(report.errors) if not report.ok else ""
        if report.ok:
            steps = len(scene["timeline"]["steps"])
            if steps < MIN_STEPS:  # too thin to be a lesson
                notes = f"- The lesson has only {steps} step(s). Write 4 to 7 steps."
                result.critic_notes = [notes]
            else:
                result.scene = scene  # valid; accept it unless the critic finds a fixable problem
                if attempt < MAX_REPAIRS:
                    problems = await _critique(scene)
                    notes = "\n".join(f"- {p}" for p in problems)
                    result.critic_notes = problems
        if not notes or attempt == MAX_REPAIRS:
            return result
        messages = [
            *messages[:2],
            HumanMessage(repair.format(issues=notes) + "\n\nYour scene:\n" + json.dumps(scene)),
        ]
    return result
