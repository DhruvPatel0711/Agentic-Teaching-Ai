"""Interactive cards shown in the chat: quiz questions, choices, practice sets, worked maths and
documents. The Tutor creates them through tools; the learner answers them in the page, and these
routes check and remember the answers without another trip through the Tutor."""

import re
import uuid
from typing import Literal

from fastapi import APIRouter, HTTPException, Response
from langchain_core.messages import BaseMessage, HumanMessage, SystemMessage
from pydantic import BaseModel, Field
from sqlalchemy import select

from app import memory
from app.agent import assessor
from app.db import Session
from app.exports import FORMATS, render, slides_to_markdown
from app.llm import complete_structured
from app.mathsolve import same_answer
from app.models import Message
from app.prompts import load_prompt

router = APIRouter()


# ---- writing the content --------------------------------------------------------------------


class ChoiceQuestion(BaseModel):
    question: str
    options: list[str] = Field(min_length=4, max_length=4)
    correct_index: int = Field(ge=0, le=3)
    explanation: str
    key_points: list[str] = Field(min_length=1, max_length=4)


class SetQuestion(BaseModel):
    kind: Literal["choice", "short"]
    question: str
    options: list[str] = Field(max_length=4)
    correct_index: int = Field(ge=0, le=3)
    explanation: str
    key_points: list[str] = Field(min_length=1, max_length=3)


QUIZ_MIN, QUIZ_MAX = 5, 8


class QuizSet(BaseModel):
    questions: list[SetQuestion] = Field(min_length=QUIZ_MIN, max_length=QUIZ_MAX)


class Problem(BaseModel):
    question: str
    hints: list[str] = Field(min_length=1, max_length=3)
    answer: str
    explanation: str


class PracticeSet(BaseModel):
    problems: list[Problem] = Field(min_length=2, max_length=6)


class Document(BaseModel):
    markdown: str


class Slide(BaseModel):
    title: str
    bullets: list[str] = Field(min_length=1, max_length=6)
    notes: str = ""


class Deck(BaseModel):
    slides: list[Slide] = Field(min_length=3, max_length=12)


def _transcript(history: list[BaseMessage], limit: int = 10, chars: int = 900) -> str:
    return "\n".join(f"{m.type}: {str(m.content)[:chars]}" for m in history[-limit:])


async def make_choice_question(
    topic: str, difficulty: str, history: list[BaseMessage]
) -> ChoiceQuestion:
    text, digest = load_prompt("assessor_choice")
    prompt = f"Topic: {topic}\nDifficulty: {difficulty}"
    if history:
        prompt += (
            f"\n\nRecent conversation (for the learner's level):\n{_transcript(history, 6, 400)}"
        )
    result, _, _ = await complete_structured(
        "assess",
        [SystemMessage(text), HumanMessage(prompt)],
        ChoiceQuestion,
        prompt_name="assessor_choice",
        prompt_hash=digest,
        agent="assessor",
    )
    return result


async def make_quiz_set(
    topic: str, count: int, difficulty: str, style: str, history: list[BaseMessage]
) -> list[dict]:
    """A quiz of `count` questions written in one call, as card questions (choice ones checked)."""
    text, digest = load_prompt("assessor_quiz")
    count = max(QUIZ_MIN, min(QUIZ_MAX, count))
    prompt = (
        f"Topic: {topic}\nNumber of questions: {count}\nKind: {style}\nDifficulty: {difficulty}"
    )
    if history:
        prompt += (
            f"\n\nRecent conversation (for the learner's level):\n{_transcript(history, 6, 400)}"
        )
    result, _, _ = await complete_structured(
        "assess",
        [SystemMessage(text), HumanMessage(prompt)],
        QuizSet,
        prompt_name="assessor_quiz",
        prompt_hash=digest,
        agent="assessor",
    )
    out = []
    for q in result.questions:
        choice = q.kind == "choice" and len(q.options) == 4
        item = {
            "mode": "choice" if choice else "short",
            "question": q.question,
            "explanation": q.explanation,
            "key_points": q.key_points,
        }
        if choice:
            item |= {"options": q.options, "correct_index": q.correct_index}
        out.append(item)
    return out


async def make_practice(
    topic: str, count: int, difficulty: str, history: list[BaseMessage]
) -> PracticeSet:
    text, digest = load_prompt("practice")
    prompt = f"Topic: {topic}\nNumber of problems: {count}\nStarting difficulty: {difficulty}"
    if history:
        prompt += (
            f"\n\nRecent conversation (for the learner's level):\n{_transcript(history, 6, 400)}"
        )
    result, _, _ = await complete_structured(
        "assess",
        [SystemMessage(text), HumanMessage(prompt)],
        PracticeSet,
        prompt_name="practice",
        prompt_hash=digest,
        agent="assessor",
    )
    return result


async def write_document(
    brief: str, fmt: str, history: list[BaseMessage], materials: str = ""
) -> tuple[str, str | None, list[dict] | None]:
    """(markdown, None, None) for a document, or (markdown outline, None, slides) for a deck."""
    deck = fmt == "pptx"
    name = "deck" if deck else "document"
    text, digest = load_prompt(name)
    prompt = f"What to write: {brief}"
    if history:
        prompt += f"\n\nThe conversation so far:\n{_transcript(history)}"
    if materials:
        prompt += f"\n\nThe learner's materials:\n{materials[:6000]}"
    schema = Deck if deck else Document
    result, _, _ = await complete_structured(
        "write",
        [SystemMessage(text), HumanMessage(prompt)],
        schema,
        prompt_name=name,
        prompt_hash=digest,
        agent="writer",
    )
    if isinstance(result, Deck):
        slides = [s.model_dump() for s in result.slides]
        return slides_to_markdown("", slides).lstrip("# \n"), None, slides
    return result.markdown, None, None


def new_card(kind: str, **fields) -> dict:
    return {"id": uuid.uuid4().hex[:10], "kind": kind, **fields}


# ---- answers from the page ------------------------------------------------------------------


class RecordIn(BaseModel):
    topic: str
    verdict: Literal["correct", "partially_correct", "incorrect"]
    misconception: str | None = None
    conversation_id: uuid.UUID | None = None


@router.post("/api/cards/record", status_code=204)
async def record(body: RecordIn):
    """A multiple-choice answer was checked in the page; remember it in the learner's profile."""
    try:
        await memory.record_quiz(body.topic, body.verdict, body.misconception, body.conversation_id)
    except Exception:  # noqa: BLE001 - remembering is a bonus, never block the learner
        pass


class ShortIn(BaseModel):
    question: str
    key_points: list[str]
    answer: str = Field(min_length=1, max_length=4000)
    topic: str
    conversation_id: uuid.UUID | None = None


@router.post("/api/cards/grade-short")
async def grade_short(body: ShortIn):
    grade = await assessor.grade_answer(body.question, body.key_points, body.answer)
    try:
        await memory.record_quiz(
            body.topic, grade.verdict, grade.misconception, body.conversation_id
        )
    except Exception:  # noqa: BLE001
        pass
    return grade.model_dump()


class SetAnswer(BaseModel):
    question: str = Field(max_length=2000)
    key_points: list[str] = Field(max_length=5)
    answer: str = Field(max_length=4000)


class SetGradeIn(BaseModel):
    topic: str
    answers: list[SetAnswer] = Field(min_length=1, max_length=QUIZ_MAX)
    conversation_id: uuid.UUID | None = None


class SetGrades(BaseModel):
    grades: list[assessor.Grade]


@router.post("/api/cards/grade-set")
async def grade_set(body: SetGradeIn):
    """The written answers of a quiz, graded together in one call when the learner submits."""
    text, digest = load_prompt("assessor_grade_set")
    prompt = "\n\n".join(
        f"Answer {i + 1}\nQuestion: {a.question}\nKey points: {'; '.join(a.key_points)}\n"
        f"Learner's answer: {a.answer.strip() or '(left empty)'}"
        for i, a in enumerate(body.answers)
    )
    try:
        result, _, _ = await complete_structured(
            "assess",
            [SystemMessage(text), HumanMessage(prompt)],
            SetGrades,
            prompt_name="assessor_grade_set",
            prompt_hash=digest,
            agent="assessor",
        )
    except RuntimeError as e:
        raise HTTPException(503, f"Could not grade right now: {e}") from e
    grades = result.grades[: len(body.answers)]
    if len(grades) < len(body.answers):
        raise HTTPException(503, "The grader skipped some answers. Try again.")
    for g in grades:
        try:
            await memory.record_quiz(body.topic, g.verdict, g.misconception, body.conversation_id)
        except Exception:  # noqa: BLE001 - remembering is a bonus
            pass
    return {"grades": [g.model_dump() for g in grades]}


class CheckIn(BaseModel):
    answer: str = Field(max_length=200)
    expected: str = Field(max_length=200)


@router.post("/api/cards/check")
async def check(body: CheckIn):
    return {"correct": same_answer(body.answer, body.expected)}


class CardsIn(BaseModel):
    cards: list[dict]


@router.put("/api/messages/{message_id}/cards", status_code=204)
async def save_cards(message_id: uuid.UUID, body: CardsIn):
    """Keep the cards as the learner left them (answers given, hints opened)."""
    async with Session() as db:
        message = await db.scalar(select(Message).where(Message.id == message_id))
        if message is None or message.cards is None:
            raise HTTPException(404, "no cards on that message")
        message.cards = body.cards
        await db.commit()


@router.get("/api/files/{file_id}/{name}")
async def download_file(file_id: str, name: str):
    """A file a skill made. Only names inside that export's own folder can be fetched."""
    from fastapi.responses import FileResponse

    from app.skills import EXPORTS_DIR

    folder = (EXPORTS_DIR / file_id).resolve()
    path = (folder / name).resolve()
    if not re.fullmatch(r"[a-f0-9]{12}", file_id) or path.parent != folder or not path.is_file():
        raise HTTPException(404, "file not found")
    return FileResponse(path, filename=path.name)


# ---- files ----------------------------------------------------------------------------------


class ExportIn(BaseModel):
    format: str
    title: str = Field(max_length=200)
    markdown: str = Field(default="", max_length=100_000)
    slides: list[dict] | None = None


@router.post("/api/exports")
async def export(body: ExportIn):
    if body.format not in FORMATS:
        raise HTTPException(422, f"format must be one of {', '.join(FORMATS)}")
    data = render(body.format, body.title, body.markdown, body.slides)
    ext, mime = FORMATS[body.format]
    safe = "".join(c if c.isalnum() or c in " -_" else "" for c in body.title).strip() or "document"
    return Response(
        data,
        media_type=mime,
        headers={"Content-Disposition": f'attachment; filename="{safe[:60]}.{ext}"'},
    )
