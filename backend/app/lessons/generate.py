"""Topic -> a checked lesson scene: write, check, repair once; else give up (caller uses text)."""

import json
from dataclasses import dataclass, field

from langchain_core.messages import HumanMessage, SystemMessage

from app.lessons.schema import lesson_schema
from app.llm import Route, complete_structured
from app.prompts import load_prompt
from app.scenes import ValidationIssue, validate_scene

MAX_REPAIRS = 1


@dataclass
class LessonResult:
    scene: dict | None
    attempts: int = 0
    issues: list[ValidationIssue] = field(default_factory=list)  # left over from the last attempt
    route: Route | None = None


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
        if report.ok:
            result.scene = scene
            return result
        messages = [
            *messages[:2],
            HumanMessage(
                repair.format(issues=_issue_text(report.errors))
                + "\n\nYour scene:\n"
                + json.dumps(scene)
            ),
        ]
    return result
