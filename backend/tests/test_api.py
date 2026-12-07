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


def test_ws_rejects_bad_pictures():
    with TestClient(app).websocket_connect("/ws") as ws:
        ws.send_json(
            {
                "type": "user_message",
                "content": "hi",
                "images": [{"mime": "image/gif", "data": "AAAA"}],
            }
        )
        assert "Pictures must be" in ws.receive_json()["message"]
        ws.send_json(
            {
                "type": "user_message",
                "content": "hi",
                "images": [{"mime": "image/png", "data": "<script>"}],
            }
        )
        assert "Pictures must be" in ws.receive_json()["message"]
        too_many = [{"mime": "image/png", "data": "AAAA"}] * 4
        ws.send_json({"type": "user_message", "content": "hi", "images": too_many})
        assert "Pictures must be" in ws.receive_json()["message"]
