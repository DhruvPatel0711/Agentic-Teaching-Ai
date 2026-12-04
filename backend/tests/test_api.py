from fastapi.testclient import TestClient

from app.main import app


def test_health():
    assert TestClient(app).get("/health").json() == {"status": "ok"}


def test_ws_rejects_unknown_type_and_empty_message():
    with TestClient(app).websocket_connect("/ws") as ws:
        ws.send_json({"type": "nope", "content": "x"})
        assert ws.receive_json()["type"] == "error"
        ws.send_json({"type": "user_message", "content": "   "})
        assert ws.receive_json()["type"] == "error"
