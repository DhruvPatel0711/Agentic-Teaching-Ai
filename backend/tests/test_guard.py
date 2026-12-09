import httpx
import pytest
from starlette.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from app import guard
from app.main import app
from app.rag.parse import parse_url


def test_only_pages_on_this_machine_count_as_local():
    assert guard.local_origin(None)  # scripts and tests send no Origin
    assert guard.local_origin("http://localhost:5173") and guard.local_origin(
        "http://127.0.0.1:8000"
    )
    assert not guard.local_origin("https://evil.example") and not guard.local_origin("null")


@pytest.fixture
async def client():
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://t") as c:
        yield c


async def test_another_website_cannot_upload_or_change_anything(client):
    files = {"file": ("x.txt", b"hello", "text/plain")}
    r = await client.post("/api/documents", files=files, headers={"origin": "https://evil.example"})
    assert r.status_code == 403
    r = await client.post("/api/documents", files=files, headers={"sec-fetch-site": "cross-site"})
    assert r.status_code == 403
    assert (
        await client.get("/health", headers={"origin": "https://evil.example"})
    ).status_code == 200


def test_another_website_cannot_open_the_chat_socket():
    with TestClient(app) as c, pytest.raises(WebSocketDisconnect):
        with c.websocket_connect("/ws", headers={"origin": "https://evil.example"}) as ws:
            ws.receive_json()


def test_the_tutor_cannot_fetch_this_machine_even_through_a_redirect(monkeypatch):
    with pytest.raises(ValueError, match="this computer"):
        parse_url("http://127.0.0.1:8000/api/conversations", public_only=True)
    with pytest.raises(ValueError, match="this computer"):
        parse_url("http://localhost/x", public_only=True)
    assert not guard.public_host("192.168.1.10") and not guard.public_host("169.254.169.254")
    seen = []
    monkeypatch.setattr(guard, "public_host", lambda h: seen.append(h) or h == "public.example")
    hooks_ok = guard.check_public_url("https://public.example/page") is None
    assert hooks_ok and seen == ["public.example"]
