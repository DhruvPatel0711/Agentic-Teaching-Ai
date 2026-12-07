import io

import pytest
from fastapi.testclient import TestClient

from app import cards
from app.agent import tools
from app.exports import blocks, render
from app.main import app

MD = (
    "## Intro\n\nSome **bold** text.\n\n- one\n- two\n\n1. first\n\n"
    "| a | b |\n|---|---|\n| 1 | 2 |\n\n```\ncode\n```\n"
)


def test_blocks_read_the_markdown_we_ask_models_for():
    kinds = [b.kind for b in blocks(MD)]
    assert kinds == ["h2", "p", "li", "li", "oli", "table", "code"]


@pytest.mark.parametrize(
    "fmt,magic", [("docx", b"PK"), ("pptx", b"PK"), ("pdf", b"%PDF"), ("markdown", b"#")]
)
def test_every_format_renders_a_real_file(fmt, magic):
    slides = [{"title": "One", "bullets": ["a ≤ b", "π ≈ 3.14"], "notes": "n"}]
    data = render(fmt, "Notes ≤ π", MD, slides)
    assert data.startswith(magic) and len(data) > 100


def test_docx_and_pptx_content_survive():
    from docx import Document
    from pptx import Presentation

    doc = Document(io.BytesIO(render("docx", "My guide", MD)))
    assert "Intro" in [p.text for p in doc.paragraphs]
    deck = Presentation(io.BytesIO(render("pptx", "Deck", "", [{"title": "S1", "bullets": ["x"]}])))
    assert len(deck.slides) == 2


def test_export_and_check_routes():
    c = TestClient(app)
    r = c.post("/api/exports", json={"format": "pdf", "title": "A: b/c", "markdown": MD})
    assert r.status_code == 200 and r.content.startswith(b"%PDF")
    assert "A bc.pdf" in r.headers["content-disposition"]
    assert c.post("/api/exports", json={"format": "exe", "title": "x"}).status_code == 422
    ok = c.post("/api/cards/check", json={"answer": "x = 3", "expected": "3"}).json()
    assert ok == {"correct": True}


async def test_solve_math_tool_emits_a_card_and_refuses_code():
    seen: list[dict] = []
    ctx = tools.ToolContext({"messages": []}, seen.append)  # ty: ignore[invalid-argument-type]
    out = await tools.run_tool("solve_math", {"operation": "solve", "expression": "x^2-4=0"}, ctx)
    assert "x = -2" in out.content and any(e.get("type") == "card" for e in seen)
    bad = await tools.run_tool(
        "solve_math", {"operation": "evaluate", "expression": "__import__('os')"}, ctx
    )
    assert "Could not compute" in bad.content


async def test_quiz_tool_makes_one_card_of_five_or_more_questions(monkeypatch):
    asked = {}

    async def fake(topic, count, difficulty, style, history):
        asked.update(count=count, style=style)
        q = {"mode": "choice", "question": "Why?", "options": ["a", "b", "c", "d"]}
        return [{**q, "correct_index": 2, "explanation": "e", "key_points": ["k"]}] * 5

    monkeypatch.setattr(cards, "make_quiz_set", fake)
    seen: list[dict] = []
    ctx = tools.ToolContext({"messages": []}, seen.append)  # ty: ignore[invalid-argument-type]
    out = await tools.run_tool("start_quiz", {"topic": "t", "format": "mixed"}, ctx)
    card = next(e["card"] for e in seen if e.get("type") == "card")
    assert card["kind"] == "quiz" and len(card["questions"]) == 5
    assert asked == {"count": 5, "style": "mixed"}
    assert out.updates["pending_question"] is None


async def test_a_quiz_set_keeps_choice_answers_checked_and_short_ones_open(monkeypatch):
    async def fake(task, messages, schema, **kw):
        qs = [
            cards.SetQuestion(
                kind="choice",
                question=f"Q{i}",
                options=["a", "b", "c", "d"],
                correct_index=1,
                explanation="e",
                key_points=["k"],
            )  # noqa: E501
            for i in range(4)
        ]
        qs.append(
            cards.SetQuestion(
                kind="short",
                question="Why?",
                options=[],
                correct_index=0,
                explanation="e",
                key_points=["k"],
            )
        )  # noqa: E501
        return cards.QuizSet(questions=qs), None, False

    monkeypatch.setattr(cards, "complete_structured", fake)
    out = await cards.make_quiz_set("t", 3, "easy", "mixed", [])
    assert [q["mode"] for q in out] == ["choice"] * 4 + ["short"]
    assert out[0]["correct_index"] == 1 and "options" not in out[4]
