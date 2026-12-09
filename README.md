# Tutor

A local, single-user AI tutor you can talk to. Upload your own study material (PDFs, slides, notes, web pages) and the tutor answers from it with clickable citations, quizzes you, and grades your answers.

**Status:** work in progress. Chat, document search and the tutoring agent work; animated lessons are planned. There is no licence yet, so all rights are reserved until one is added.

## What it does

- **Streaming chat** with Markdown, code highlighting and LaTeX maths.
- **Your materials**: upload PDF, DOCX, PPTX, TXT, MD or HTML files, or paste a link. They are split by heading, embedded locally (Ollama `nomic-embed-text`) and stored in Postgres with pgvector.
- **Hybrid search**: vector similarity plus full-text search, merged with Reciprocal Rank Fusion. Questions are rewritten, results are graded, and the search retries once with different wording.
- **An agent, not a single prompt**: the tutor is a LangGraph agent that decides for itself when to search your materials (Researcher), write or grade a quiz question (Assessor), or read a link. A collapsible line under each answer shows the steps it took.
- **Memory**: conversation state is checkpointed in Postgres, so a quiz question survives restarts.
- **Free-tier friendly**: Groq `gpt-oss-120b` first, Gemini as fallback, local Ollama as the last resort. Every model call is logged in the `llm_calls` table.
- **What leaves your computer**: your messages, attached pictures and the passages quoted from your files go to the model that answers (Groq, or Google Gemini as the fallback; local Ollama sends nothing). Chats, boards, files and your profile stay in the local Postgres database; a daily dump goes to `backups/`.

## Requirements

- Python 3.12 with [uv](https://docs.astral.sh/uv/), Node.js 20 or newer
- PostgreSQL 16 or newer with the [pgvector](https://github.com/pgvector/pgvector) extension
- [Ollama](https://ollama.com) with `nomic-embed-text` (`ollama pull nomic-embed-text`); optionally `qwen3:4b` as an offline fallback
- Free API keys from [Groq](https://console.groq.com) and [Google AI Studio](https://aistudio.google.com)

## Setup

1. **Database.** Install pgvector (on Windows it is built from source; see its README), then, as a superuser:

   ```sql
   CREATE ROLE tutor LOGIN PASSWORD 'choose-a-password';
   CREATE DATABASE tutor OWNER tutor;
   \c tutor
   CREATE EXTENSION vector;
   ```

2. **Settings.** Copy `.env.example` to `.env` and fill in the keys and `DATABASE_URL`. `.env` is git-ignored.
3. **Backend.** `cd backend`, then `uv sync` and `uv run alembic upgrade head`.
4. **Frontend.** `cd frontend`, then `npm install`.
5. **Scene checker.** `cd frontend`, then `npm run build:validator`. The backend runs this Node command to check scenes with exactly the rules the browser uses (its tests skip themselves until it is built).
6. **Share page** (optional). `cd frontend`, then `npm run build:share`. A scene can then be saved as one HTML file that opens offline.
7. **Natural voice** (optional). Download `kokoro-v1.0.onnx` (about 325 MB) and `voices-v1.0.bin` (about 28 MB) from the [kokoro-onnx releases](https://github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.0) into `data/models/`. The page then offers a voice picker; without the files it keeps using the browser's own voice. On an NVIDIA card the backend uses CUDA automatically (about 3x faster than real time); otherwise the CPU is about 2x slower than real time.
8. **PDF and Excel values** (optional). Install [LibreOffice](https://www.libreoffice.org) (`winget install TheDocumentFoundation.LibreOffice`). PDF export and calculated Excel totals need it.

## Run

Backend (http://127.0.0.1:8000):

```powershell
cd backend
uv run uvicorn app.main:app --reload --reload-dir app --reload-dir prompts --loop asyncio:SelectorEventLoop
```

The `--loop` option is needed on Windows only (the Postgres driver cannot use the default event loop there); on macOS and Linux leave it out.

Frontend (http://localhost:5173, proxies `/api` and `/ws` to the backend):

```powershell
cd frontend
npm run dev
```

## Checks

```powershell
cd backend; uv run ruff check .; uv run ruff format --check .; uv run ty check app; uv run pytest
cd frontend; npm run lint; npm run typecheck; npm test
npm run bench   # benchmarks A to F (jsdom)
npm run e2e     # browser tests with Playwright, using the Edge you already have (start `npm run dev` first)
```

The retrieval tests need Ollama running; they skip themselves otherwise.

## Evals

`evals/` holds 10 scripted conversations that run against the real models (this uses free-tier quota) and save a report in `evals/reports/`:

```powershell
cd backend; uv run python ../evals/run.py
```

## Layout

```
backend/    FastAPI app: chat and document API, RAG pipeline (app/rag), agent (app/agent), prompts, migrations, tests
frontend/   React + Vite + TypeScript chat UI
evals/      scripted conversations and the runner
```
