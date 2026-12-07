# One live tutor turn over the WebSocket, for manual checks: uv run python ../evals/live_turn.py "question" [image.png]
import asyncio, json, sys, base64
import websockets
async def ask(text, images=None, conv=None, timeout=300):
    async with websockets.connect("ws://localhost:8000/ws", max_size=None) as ws:
        msg = {"type": "user_message", "content": text}
        if images: msg["images"] = images
        if conv: msg["conversation_id"] = conv
        await ws.send(json.dumps(msg))
        out = {"tokens": "", "cards": [], "activity": [], "conv": None, "model": None, "error": None}
        while True:
            e = json.loads(await asyncio.wait_for(ws.recv(), timeout))
            t = e["type"]
            if t == "token": out["tokens"] += e["text"]
            elif t == "card": out["cards"].append(e["card"])
            elif t == "activity": out["activity"].append(e["text"])
            elif t == "conversation": out["conv"] = e["id"]
            elif t == "model": out["model"] = e["model"]
            elif t == "error": out["error"] = e["message"]; return out
            elif t == "message_done": return out
async def main():
    q = sys.argv[1]
    img = None
    if len(sys.argv) > 2:
        data = base64.b64encode(open(sys.argv[2], "rb").read()).decode()
        img = [{"mime": "image/png", "data": data}]
    r = await ask(q, img)
    print(json.dumps({"model": r["model"], "error": r["error"], "activity": r["activity"], "cards": [{k: c.get(k) for k in ("kind", "name", "format", "title", "question", "operation", "result_text")} for c in r["cards"]], "answer": r["tokens"][:600], "conv": r["conv"]}, indent=1, ensure_ascii=False))
asyncio.run(main())
