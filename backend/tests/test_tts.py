import httpx
import pytest

from app import tts
from app.main import app


@pytest.fixture
async def client():
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://t") as c:
        yield c


def test_clean_leaves_only_words():
    assert (
        tts.clean("**Bold** and [a link](http://x.y) with `code` # head")
        == "Bold and a link with code head"
    )


async def test_status_lists_the_voices_and_says_if_the_model_is_there(client):
    body = (await client.get("/api/tts/status")).json()
    assert body["available"] == tts.available() and body["voices"][0]["id"] == "af_heart"


async def test_bad_requests_are_refused_before_any_work(client):
    assert (
        await client.post("/api/tts", json={"text": "", "voice": "af_heart"})
    ).status_code == 422
    assert (await client.post("/api/tts", json={"text": "hi", "speed": 9})).status_code == 422
    if tts.available():
        assert (
            await client.post("/api/tts", json={"text": "hi", "voice": "../../etc"})
        ).status_code == 422
    else:
        assert (await client.post("/api/tts", json={"text": "hi"})).status_code == 503


@pytest.mark.skipif(not tts.available(), reason="the Kokoro model files are not installed")
async def test_a_sentence_becomes_a_wav_and_the_second_ask_is_instant(client):
    body = {"text": "The load balancer picks a server.", "voice": "af_heart", "speed": 1.0}
    first = await client.post("/api/tts", json=body)
    assert first.status_code == 200 and first.content[:4] == b"RIFF" and len(first.content) > 20_000
    import time

    start = time.perf_counter()
    again = await client.post("/api/tts", json=body)
    assert again.content == first.content and time.perf_counter() - start < 0.5
