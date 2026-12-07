import uuid

import httpx
import pytest

from app.db import Session
from app.main import app
from app.models import Conversation
from app.rag.search import search


@pytest.fixture
async def client():
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://t") as c:
        yield c


async def test_materials_belong_to_one_conversation(client):
    a = (await client.post("/api/conversations")).json()["id"]
    b = (await client.post("/api/conversations")).json()["id"]
    doc = await client.post(
        f"/api/conversations/{a}/documents",
        files={"file": ("note.txt", b"Photosynthesis turns light into sugar.", "text/plain")},
    )
    assert doc.status_code == 201
    doc_id = doc.json()["id"]
    try:
        mine = (await client.get(f"/api/conversations/{a}/documents")).json()
        assert [d["id"] for d in mine] == [doc_id]
        assert (await client.get(f"/api/conversations/{b}/documents")).json() == []  # not shared

        assert (await client.put(f"/api/conversations/{b}/documents/{doc_id}")).status_code == 204
        assert len((await client.get(f"/api/conversations/{b}/documents")).json()) == 1

        await client.delete(f"/api/conversations/{a}/documents/{doc_id}")  # detach only
        assert (await client.get(f"/api/conversations/{a}/documents")).json() == []
        library = (await client.get("/api/documents")).json()
        assert doc_id in [d["id"] for d in library]  # still in the library
        listed = [c["id"] for c in (await client.get("/api/conversations")).json()]
        assert b in listed and a not in listed  # b holds a file; a is empty again, so hidden
    finally:
        await client.delete(f"/api/documents/{doc_id}")
        for cid in (a, b):
            async with Session() as db:
                conv = await db.get(Conversation, uuid.UUID(cid))
                if conv:
                    await db.delete(conv)
                    await db.commit()


async def test_search_with_no_allowed_documents_finds_nothing():
    async with Session() as db:
        assert await search(db, ["anything"], only=[]) == []


async def test_unknown_conversation_is_404(client):
    assert (await client.get(f"/api/conversations/{uuid.uuid4()}/documents")).status_code == 404


async def test_library_lists_every_material_with_the_chats_using_it(client):
    a = (await client.post("/api/conversations")).json()["id"]
    doc = await client.post(
        f"/api/conversations/{a}/documents",
        files={"file": ("lib.txt", b"Mitochondria make energy.", "text/plain")},
    )
    doc_id = doc.json()["id"]
    try:
        items = (await client.get("/api/library")).json()
        mine = next(i for i in items if i["id"] == doc_id)
        assert [c["id"] for c in mine["chats"]] == [a] and mine["title"] == "lib.txt"
    finally:
        await client.delete(f"/api/documents/{doc_id}")
        async with Session() as db:
            conv = await db.get(Conversation, uuid.UUID(a))
            if conv:
                await db.delete(conv)
                await db.commit()
