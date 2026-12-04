# Tutor

A local, single-user AI 1-on-1 tutor. Design: `docs/design.md`. Plan and acceptance criteria: `docs/implementation-plan.md`. Research: `docs/research/`.

## One-time setup

- PostgreSQL 18 with pgvector, and a `tutor` database (see `docs/implementation-plan.md` §1).
- Copy `.env.example` to `.env` and fill in the keys and `DATABASE_URL`.
- Backend: `cd backend && uv sync && uv run alembic upgrade head`
- Frontend: `cd frontend && npm install`

## Run

```powershell
cd backend; uv run uvicorn app.main:app --reload --reload-dir app --reload-dir prompts   # http://127.0.0.1:8000
cd frontend; npm run dev                           # http://localhost:5173
```

Open http://localhost:5173. The Vite dev server proxies `/api`, `/ws` and `/health` to the backend.

## Checks

```powershell
cd backend; uv run ruff check .; uv run ruff format --check .; uv run ty check app; uv run pytest
cd frontend; npm run lint; npm run typecheck; npm test
```
