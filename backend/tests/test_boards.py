import json
import uuid

import httpx
import pytest

from app import boards as boards_api
from app.board_doc import BoardError, check
from app.main import app

SCENE = json.loads(
    (
        boards_api.__file__
        and __import__("pathlib").Path(__file__).parents[2]
        / "frontend/src/fixtures/scenes/dns-lesson.json"
    ).read_text(encoding="utf-8")
)


def block(i: str, type_: str = "note", **data):
    return {"id": i, "type": type_, "x": 0, "y": 0, "w": 300, "h": 200, "data": data}


@pytest.fixture
async def client():
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://t") as c:
        yield c


@pytest.fixture
async def board(client):
    b = (await client.post("/api/boards", json={"title": "Test board"})).json()
    yield b
    await client.delete(f"/api/boards/{b['id']}")


def test_the_document_rules_catch_broken_boards():
    ok = {
        "blocks": [block("a", text="hi"), block("b")],
        "edges": [{"id": "e", "source": "a", "target": "b"}],
    }
    assert len(check(ok).blocks) == 2
    for bad, why in [
        ({"blocks": [block("a"), block("a")]}, "share an id"),
        (
            {"blocks": [block("a")], "edges": [{"id": "e", "source": "a", "target": "zz"}]},
            "does not exist",
        ),
        ({"blocks": [{**block("a"), "parent": "nope"}]}, "frame"),
        ({"blocks": [block("a", "note", text="x" * 20_001)]}, "longer"),
        ({"blocks": [block("a", "material")]}, "document_id"),
        ({"blocks": [block("a", "nonsense")]}, "type"),
        ({"schemaVersion": 9}, "format"),
    ]:
        with pytest.raises(BoardError, match=why):
            check(bad)


async def test_a_board_saves_with_versions_and_refuses_a_stale_save(client, board):
    doc = {
        "view": {"x": 10, "y": 5, "zoom": 1.2},
        "blocks": [block("n1", text="hello")],
        "edges": [],
    }
    saved = await client.put(
        f"/api/boards/{board['id']}",
        json={"version": board["version"], "doc": doc, "title": "Renamed"},
    )
    assert saved.status_code == 200 and saved.json()["version"] == board["version"] + 1
    again = (await client.get(f"/api/boards/{board['id']}")).json()
    assert again["doc"]["blocks"][0]["data"]["text"] == "hello" and again["title"] == "Renamed"
    stale = await client.put(
        f"/api/boards/{board['id']}", json={"version": board["version"], "doc": doc}
    )
    assert stale.status_code == 409
    listed = (await client.get("/api/boards")).json()
    mine = next(b for b in listed if b["id"] == board["id"])
    assert mine["blocks"][0]["type"] == "note"


async def test_scene_blocks_are_checked_and_bad_ones_refused(client, board):
    good = {"blocks": [block("s1", "scene", scene=SCENE)]}
    r = await client.put(
        f"/api/boards/{board['id']}", json={"version": board["version"], "doc": good}
    )
    assert r.status_code == 200, r.text
    bad = {"blocks": [block("s1", "scene", scene={"nope": True})]}
    r2 = await client.put(
        f"/api/boards/{board['id']}", json={"version": r.json()["version"], "doc": bad}
    )
    assert r2.status_code == 422


async def test_material_blocks_become_the_chats_materials(client, board):
    up = await client.post(
        "/api/documents", files={"file": ("b.txt", b"Board material.", "text/plain")}
    )
    doc_id = up.json()["id"]
    try:
        with_file = {"blocks": [block("m1", "material", document_id=doc_id)]}
        r = await client.put(
            f"/api/boards/{board['id']}", json={"version": board["version"], "doc": with_file}
        )
        conv = board["conversation_id"]
        assert [
            d["id"] for d in (await client.get(f"/api/conversations/{conv}/documents")).json()
        ] == [doc_id]
        await client.put(
            f"/api/boards/{board['id']}",
            json={"version": r.json()["version"], "doc": {"blocks": []}},
        )
        assert (await client.get(f"/api/conversations/{conv}/documents")).json() == []
        ghost = {"blocks": [block("m2", "material", document_id=str(uuid.uuid4()))]}
        cur = (await client.get(f"/api/boards/{board['id']}")).json()["version"]
        assert (
            await client.put(f"/api/boards/{board['id']}", json={"version": cur, "doc": ghost})
        ).status_code == 422
    finally:
        await client.delete(f"/api/documents/{doc_id}")


async def test_deleting_a_board_deletes_its_chat(client):
    b = (await client.post("/api/boards", json={"title": "Gone"})).json()
    assert (await client.delete(f"/api/boards/{b['id']}")).status_code == 204
    assert (await client.get(f"/api/boards/{b['id']}")).status_code == 404
    assert (
        await client.get(f"/api/conversations/{b['conversation_id']}/documents")
    ).status_code == 404
