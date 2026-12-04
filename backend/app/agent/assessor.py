"""The Assessor: writes quiz questions and grades the learner's answers."""

from typing import Literal

from langchain_core.messages import BaseMessage, HumanMessage, SystemMessage
from pydantic import BaseModel, Field

from app.llm import complete_structured
from app.prompts import load_prompt


class Question(BaseModel):
    question: str
    key_points: list[str] = Field(min_length=1, max_length=5)


class Grade(BaseModel):
    verdict: Literal["correct", "partially_correct", "incorrect"]
    feedback: str
    misconception: str | None = None


def _transcript(history: list[BaseMessage], limit: int = 6) -> str:
    lines = [f"{m.type}: {str(m.content)[:400]}" for m in history[-limit:]]
    return "\n".join(lines)


async def make_question(topic: str, difficulty: str, history: list[BaseMessage]) -> Question:
    text, digest = load_prompt("assessor_question")
    context = _transcript(history)
    prompt = f"Topic: {topic}\nDifficulty: {difficulty}"
    if context:
        prompt += f"\n\nRecent conversation (for the learner's level):\n{context}"
    result, _, _ = await complete_structured(
        "assess",
        [SystemMessage(text), HumanMessage(prompt)],
        Question,
        prompt_name="assessor_question",
        prompt_hash=digest,
        agent="assessor",
    )
    return result


async def grade_answer(question: str, key_points: list[str], answer: str) -> Grade:
    text, digest = load_prompt("assessor_grade")
    points = "\n".join(f"- {p}" for p in key_points)
    prompt = (
        f"Question: {question}\n\nKey points a good answer contains:\n{points}\n\n"
        f"Learner's answer:\n{answer}"
    )
    result, _, _ = await complete_structured(
        "assess",
        [SystemMessage(text), HumanMessage(prompt)],
        Grade,
        prompt_name="assessor_grade",
        prompt_hash=digest,
        agent="assessor",
    )
    return result
