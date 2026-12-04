from fastapi import FastAPI

from app.chat import router as chat_router
from app.documents import router as documents_router

app = FastAPI(title="Tutor")
app.include_router(chat_router)
app.include_router(documents_router)


@app.get("/health")
async def health():
    return {"status": "ok"}
