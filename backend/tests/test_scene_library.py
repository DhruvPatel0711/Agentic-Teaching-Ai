import json

import httpx
import pytest
from sqlalchemy import delete

from app import scene_library
from app.db import Session
from app.main import app
from app.models import SavedScene

SCENE = json.loads(
    (
        scene_library.__file__
        and __import__("pathlib").Path(__file__).parents[2]
        / "frontend/src/fixtures/scenes/dns-lesson.json"
    ).read_text(encoding="utf-8")
)


@pytest.fixture
async def clean():
    async with Session() as db:
        await db.execute(delete(SavedScene).where(SavedScene.title.like("ZZ test%")))
        await db.commit()
    yield
    async with Session() as db:
        await db.execute(delete(SavedScene).where(SavedScene.title.like("ZZ test%")))
        await db.commit()


async def test_a_built_scene_is_kept_once_and_found_by_its_topic(clean):
    scene = {
        **SCENE,
        "metadata": {**SCENE["metadata"], "title": "ZZ test How a quantum router works"},
    }
    first = await scene_library.remember(scene)
    assert await scene_library.remember(scene) == first  # same scene, saved once
    assert await scene_library.find("quantum router") == scene
    assert await scene_library.find("how a quantum router works") == scene  # filler words ignored
    assert (
        await scene_library.find("quantum router cache invalidation") is None
    )  # an extra idea: not the same scene
    assert await scene_library.find("how does it work") is None  # nothing specific to match
    short = {"metadata": {"title": "ZZ test Quantum tunnel"}, "timeline": {"steps": [{}]}}
    await scene_library.remember(short)
    assert await scene_library.find("quantum tunnel") is None  # a lesson cut short is made again


async def test_saved_scenes_can_be_listed_opened_and_deleted(clean):
    scene = {**SCENE, "metadata": {**SCENE["metadata"], "title": "ZZ test listing"}}
    sid = str(await scene_library.remember(scene))
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://t") as c:
        assert sid in [x["id"] for x in (await c.get("/api/scenes")).json()]
        assert (await c.get(f"/api/scenes/{sid}")).json()["scene"]["metadata"][
            "title"
        ] == "ZZ test listing"
        assert (await c.delete(f"/api/scenes/{sid}")).status_code == 204
        assert (await c.get(f"/api/scenes/{sid}")).status_code == 404


async def test_a_scene_without_a_title_is_not_kept():
    assert await scene_library.remember({"elements": [], "timeline": {}}) is None


async def test_a_scene_from_outside_is_checked_then_kept(clean):
    good = {**SCENE, "metadata": {**SCENE["metadata"], "title": "ZZ test from outside"}}
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://t") as c:
        made = await c.post("/api/scenes", json={"scene": good})
        assert made.status_code == 201
        assert (await c.get(f"/api/scenes/{made.json()['id']}")).status_code == 200
        bad = {**good, "elements": [*good["elements"], {"id": "x", "type": "entity"}]}
        refused = await c.post("/api/scenes", json={"scene": bad})
        assert refused.status_code == 422
        issues = refused.json()["detail"]["issues"]
        assert issues and all(i["message"] for i in issues)  # each says what is wrong
