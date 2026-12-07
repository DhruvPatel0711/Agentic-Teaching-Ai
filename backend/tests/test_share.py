import json

import httpx
import pytest

from app import share
from app.main import app

FIXTURE = share.ROOT / "frontend" / "src" / "fixtures" / "scenes" / "dns-lesson.json"


@pytest.fixture
async def client():
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://t") as c:
        yield c


@pytest.mark.skipif(not share.TEMPLATE.exists(), reason="run npm run build:share first")
async def test_a_valid_scene_becomes_one_self_contained_page(client):
    scene = json.loads(FIXTURE.read_text(encoding="utf-8"))
    r = await client.post("/api/scenes/share", json={"scene": scene})
    assert r.status_code == 200 and ".html" in r.headers["content-disposition"]
    page = r.text
    assert (
        scene["metadata"]["title"].split(":")[0] in page
        and '<script type="application/json" id="scene-data">' in page
    )
    assert (
        "http://" not in page.split('id="scene-data"')[0].split("<style>")[0]
    )  # nothing fetched from the net
    assert "__TUTOR_PAYLOAD__" not in page and "__TUTOR_TITLE__" not in page
    assert (
        page.count('"schemaVersion":"1.0.0"') == 1
    )  # the scene goes in once, never into the script


@pytest.mark.skipif(not share.TEMPLATE.exists(), reason="run npm run build:share first")
async def test_a_scene_cannot_break_out_of_its_script_tag(client):
    scene = json.loads(FIXTURE.read_text(encoding="utf-8"))
    scene["metadata"]["title"] = "</script><script>alert(1)</script>"
    page = share.render_page(scene)
    data = page.split('id="scene-data">')[1].split("</script>")[0]
    assert "<" not in data and json.loads(data.replace("\u003c", "<").replace("\u003e", ">"))
    assert "<script>alert(1)</script>" not in page


async def test_an_invalid_scene_is_refused(client):
    r = await client.post("/api/scenes/share", json={"scene": {"nope": 1}})
    assert r.status_code in (422, 503)
