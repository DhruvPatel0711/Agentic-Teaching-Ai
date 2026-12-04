"""Embeddings from local Ollama (nomic-embed-text, 768 dimensions)."""

from ollama import AsyncClient

from app.config import settings

EMBED_MODEL = "nomic-embed-text"
BATCH = 16


def _client() -> AsyncClient:
    return AsyncClient(host=settings.ollama_base_url)


async def embed_documents(texts: list[str]) -> list[list[float]]:
    # nomic-embed-text expects a task prefix; document and query prefixes must differ.
    client = _client()
    out: list[list[float]] = []
    for i in range(0, len(texts), BATCH):
        batch = [f"search_document: {t}" for t in texts[i : i + BATCH]]
        resp = await client.embed(model=EMBED_MODEL, input=batch, keep_alive="5m")
        out += [list(e) for e in resp["embeddings"]]
    return out


async def embed_query(text: str) -> list[float]:
    resp = await _client().embed(model=EMBED_MODEL, input=f"search_query: {text}", keep_alive="5m")
    return list(resp["embeddings"][0])
