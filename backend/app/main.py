from fastapi import FastAPI

from app.chat import router as chat_router

app = FastAPI(title="Tutor")
app.include_router(chat_router)


@app.get("/health")
async def health():
    return {"status": "ok"}
