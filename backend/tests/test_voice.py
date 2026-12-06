import pytest
from fastapi.testclient import TestClient

from app import voice
from app.main import app


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setattr(voice.settings, "groq_api_key", "test-key")
    return TestClient(app)


def _post(client, data=b"abc", kind="audio/webm"):
    return client.post("/api/transcribe", files={"file": ("speech.webm", data, kind)})


def test_returns_the_transcript(client, monkeypatch):
    async def fake(audio, filename, content_type):
        assert audio == b"abc" and content_type == "audio/webm"
        return "hello tutor"

    monkeypatch.setattr(voice, "transcribe", fake)
    assert _post(client).json() == {"text": "hello tutor"}


def test_codec_suffix_is_accepted(client, monkeypatch):
    async def fake(*_):
        return "ok"

    monkeypatch.setattr(voice, "transcribe", fake)
    assert _post(client, kind="audio/webm;codecs=opus").status_code == 200


def test_rejects_wrong_type_empty_and_huge(client, monkeypatch):
    assert _post(client, kind="text/plain").status_code == 415
    assert _post(client, data=b"").status_code == 400
    monkeypatch.setattr(voice, "MAX_BYTES", 2)
    assert _post(client, data=b"abc").status_code == 413


def test_needs_a_key(monkeypatch):
    monkeypatch.setattr(voice.settings, "groq_api_key", "")
    assert _post(TestClient(app)).status_code == 503
