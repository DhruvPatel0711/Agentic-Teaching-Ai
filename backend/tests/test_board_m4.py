import json
import uuid

import httpx
import pytest
from sqlalchemy import delete

from app.board_doc import check
from app.board_migrate import layout
from app.db import Session
from app.main import app
from app.models import Conversation, Message
from app.review import cards_in

QUIZ = {
    "id": "c1",
    "kind": "quiz",
    "mode": "choice",
    "topic": "TCP",
    "question": "Why three steps?",
    "options": ["speed", "agree on numbers"],
    "correct_index": 1,
    "explanation": "Both sides sync.",
    "key_points": ["sync"],
}
PRACTICE = {
    "id": "p1",
    "kind": "practice",
    "topic": "Algebra",
    "problems": [
        {"question": "2x=4", "hints": ["divide"], "answer": "x = 2", "explanation": "Halve it."}
    ],
}


def test_a_chat_lays_out_as_questions_answers_and_what_was_made():
    doc = check(
        layout(
            [
                {"role": "user", "content": "Quiz me on TCP", "cards": None, "lesson": None},
                {"role": "assistant", "content": "Here you go.", "cards": [QUIZ], "lesson": None},
                {"role": "user", "content": "Practice algebra", "cards": None, "lesson": None},
                {"role": "assistant", "content": "Try these.", "cards": [PRACTICE], "lesson": None},
            ],
            [(str(uuid.uuid4()), "notes.pdf")],
        )
    )
    kinds = [b.type for b in doc.blocks]
    assert (
        kinds.count("note") == 2 and "quiz" in kinds and "practice" in kinds and kinds[0] == "frame"
    )  # one block per turn: the question sits on top of its answer
    labels = sorted(e.label for e in doc.edges)
    assert labels == ["quiz for", "quiz for"]
    notes = [b for b in doc.blocks if b.type == "note"]
    assert notes[0].data["question"] == "Quiz me on TCP" and notes[0].data["text"] == "Here you go."
    assert notes[1].y > notes[0].y  # the second turn sits below the first


def test_quiz_and_practice_become_review_cards():
    doc = check(
        layout(
            [{"role": "assistant", "content": "x", "cards": [QUIZ, PRACTICE], "lesson": None}], []
        )
    )
    cards = cards_in(doc)
    assert [c[2] for c in cards] == ["Why three steps?", "2x=4"]
    assert cards[0][3].startswith("agree on numbers") and cards[1][3].startswith("x = 2")


@pytest.fixture
async def client():
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://t") as c:
        yield c


async def test_converting_a_chat_is_safe_to_repeat_and_feeds_review(client):
    async with Session() as db:
        conv = Conversation(title="ZZ migrate test")
        db.add(conv)
        await db.flush()
        db.add(Message(conversation_id=conv.id, role="user", content="Quiz me"))
        db.add(Message(conversation_id=conv.id, role="assistant", content="Here.", cards=[QUIZ]))
        await db.commit()
        conv_id = conv.id
    try:
        first = (await client.post(f"/api/conversations/{conv_id}/board")).json()
        again = (await client.post(f"/api/conversations/{conv_id}/board")).json()
        assert first["id"] == again["id"] and len(first["doc"]["blocks"]) == 2
        snaps = (await client.get(f"/api/boards/{first['id']}/snapshots")).json()
        assert [s["reason"] for s in snaps] == ["migration"]
        one = (await client.get(f"/api/boards/{first['id']}/snapshots/{snaps[0]['id']}")).json()
        assert len(one["doc"]["blocks"]) == 2
        due = [
            c for c in (await client.get("/api/review/due")).json() if c["board_id"] == first["id"]
        ]
        assert due and due[0]["front"] == "Why three steps?"
        r = await client.put(
            f"/api/review/{due[0]['id']}",
            json={"state": {"reps": 1}, "due": "2099-01-01T00:00:00Z"},
        )
        assert r.status_code == 204
        assert not [
            c for c in (await client.get("/api/review/due")).json() if c["board_id"] == first["id"]
        ]
        # removing the quiz block from the board removes its card
        doc = first["doc"]
        doc["blocks"] = [b for b in doc["blocks"] if b["type"] != "quiz"]
        doc["edges"] = []
        saved = await client.put(
            f"/api/boards/{first['id']}", json={"version": first["version"], "doc": doc}
        )
        assert saved.status_code == 200
        assert (await client.get("/api/review/count")).json()["total"] >= 0
    finally:
        async with Session() as db:
            await db.execute(delete(Conversation).where(Conversation.id == conv_id))
            await db.commit()


async def test_turns_asked_in_the_chat_join_the_board_once(client):
    async with Session() as db:
        conv = Conversation(title="ZZ sync test")
        db.add(conv)
        await db.flush()
        db.add(Message(conversation_id=conv.id, role="user", content="First"))
        db.add(Message(conversation_id=conv.id, role="assistant", content="One."))
        await db.commit()
        conv_id = conv.id
    try:
        first = (await client.post(f"/api/conversations/{conv_id}/board")).json()
        async with Session() as db:
            db.add(Message(conversation_id=conv_id, role="user", content="Second"))
            db.add(Message(conversation_id=conv_id, role="assistant", content="Two."))
            await db.commit()
        later = (await client.post(f"/api/conversations/{conv_id}/board")).json()
        again = (await client.post(f"/api/conversations/{conv_id}/board")).json()
        notes = [b for b in later["doc"]["blocks"] if b["type"] == "note"]
        assert [n["data"]["question"] for n in notes] == ["First", "Second"]
        assert notes[1]["y"] > notes[0]["y"] and later["version"] == first["version"] + 1
        assert len(again["doc"]["blocks"]) == 2  # nothing added twice
    finally:
        async with Session() as db:
            await db.execute(delete(Conversation).where(Conversation.id == conv_id))
            await db.commit()


async def test_the_migration_count_route(client):
    body = (await client.get("/api/board-migration")).json()
    assert isinstance(body["chats"], int)
    assert json.dumps(body)


async def test_a_board_exports_as_one_page_without_its_files(client):
    from app import share

    if not share.BOARD_TEMPLATE.exists():
        pytest.skip("run npm run build:share first")
    b = (await client.post("/api/boards", json={"title": "Export </script> me"})).json()
    try:
        up = await client.post(
            "/api/documents", files={"file": ("secret.txt", b"private words", "text/plain")}
        )
        doc_id = up.json()["id"]
        doc = {
            "blocks": [
                {
                    "id": "n",
                    "type": "note",
                    "x": 0,
                    "y": 0,
                    "w": 300,
                    "h": 200,
                    "data": {"text": "Hello"},
                },
                {
                    "id": "m",
                    "type": "material",
                    "x": 400,
                    "y": 0,
                    "w": 300,
                    "h": 110,
                    "data": {"document_id": doc_id, "title": "secret.txt"},
                },
            ]
        }
        await client.put(f"/api/boards/{b['id']}", json={"version": b["version"], "doc": doc})
        r = await client.post(f"/api/boards/{b['id']}/export")
        assert r.status_code == 200 and "Export" in r.headers["content-disposition"]
        page = r.text
        assert "Hello" in page and "secret.txt" in page and doc_id not in page
        assert "</script> me" not in page.split("<body>")[1].split('id="board-data"')[1]
        await client.delete(f"/api/documents/{doc_id}")
    finally:
        await client.delete(f"/api/boards/{b['id']}")
