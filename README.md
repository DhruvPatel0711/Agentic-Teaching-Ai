# Aurora

**An AI tutor that runs on your own computer and draws what it explains.** Ask about binary search, DNS or a quadratic and it answers from your own notes with citations, builds an interactive visual you can step through, quizzes you one question at a time and brings the questions back just before you would forget them. Free models only (Groq, Gemini, a local Ollama as the last resort); your chats and files stay in a local Postgres.

[![Aurora in 20 seconds: it draws, quizzes, sees what you circle and puts it all on a whiteboard. Click to watch.](assets/screens/launch-poster.jpg)](assets/aurora-launch.mp4)

**▶ [Watch the 20-second video](assets/aurora-launch.mp4)**: diagrams that draw themselves, quizzes, circling what confuses you, the whiteboard.

![A chat with an interactive visual beside it](assets/screens/chat-split-dark.png)

| | |
|---|---|
| ![The DNS scene stepping through](assets/screens/scene-steps.gif) | ![The same scene in light](assets/screens/scene-light.png) |
| **Visuals**: a scene engine draws isometric diagrams from a JSON Schema the model writes, checked before it reaches you; narrated steps, voice, captions | **Two colours on black and white**: four palettes, light and dark |
| ![One question at a time](assets/screens/quiz-dark.png) | ![On a phone](assets/screens/phone-dark.png) |
| **Quizzes** one question at a time: right or wrong at once, *Explain this*, *Next*; spaced review (FSRS) | **On your phone** over the same Wi-Fi, with a QR code and an off switch |

## What it does

- **An agent, not one prompt.** A LangGraph tutor decides when to search your materials, make a quiz, solve maths, read a link or draw a visual; a collapsible line under each answer shows the steps it took.
- **Your materials.** PDFs, slides, spreadsheets, e-books, web pages, pictures (described by a vision model), audio and video (local Whisper). Split by heading, embedded locally (`nomic-embed-text`), searched with pgvector plus full-text search merged by Reciprocal Rank Fusion. Type `@` to point a question at one file.
- **Visuals.** The model writes a scene (elements, relations, zones, steps, variables); a JSON Schema plus cross-reference checks (Ajv, shared by browser and backend) reject a broken one before it is shown, and the model gets the errors to fix. Isometric or flat, narrated, shareable as one offline HTML file.
- **Draw and ask.** Circle or point at part of a visual, a picture or a blank page and ask about it. `evals/doodle.py` checks the marks mean something to the model: three vision models each named the marked item in 6 of 6 test pictures.
- **Boards.** Any chat opens as an infinite canvas (React Flow) of notes, visuals, quizzes and files, with undo, restore points and export.
- **Learning loop.** Quizzes and practice become flashcards scheduled with FSRS; the tutor offers a short review when you open a chat.
- **Free-tier friendly.** Calls are paced against Groq's per-minute token limit, fall back to Gemini and then Ollama, and are logged in `llm_calls`.
- **What leaves your computer**: your messages, attached pictures and the passages quoted from your files go to the model that answers (Groq, or Google Gemini as the fallback; local Ollama sends nothing). Chats, boards, files and your profile stay in the local Postgres database; a daily dump goes to `backups/`.

**Checked by** 145 backend tests, 279 frontend unit tests, 24 Playwright browser tests (with axe accessibility checks), CI on every push, and evals that run the real models (16 lesson topics, the doodle check).

**Stack**: FastAPI, LangGraph, PostgreSQL + pgvector, React 19 + Vite + TypeScript, React Flow, KaTeX, Kokoro (local voice), Whisper. MIT licence.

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

## Use it from Claude (MCP)

`mcp/` is an MCP server that lets Claude draw with Aurora's scene engine, and needs only Node 20+: no Python, no database, no running app. Claude says what a diagram shows (parts, links, steps, narration); the server checks it with the app's own rules, and:

- **plays it inside the chat** in apps that show MCP Apps (Claude Desktop, claude.ai): steps, narration and turning, in the conversation;
- **saves it as one HTML file** in `~/Aurora/visuals/` that opens in any browser, offline (this is what you get in Claude Code, which runs in a terminal).

A scene with problems is not saved; Claude gets each problem and how to fix it, and tries again. A calculator also answers in words: its exact results (and a short table) come back as text, worked out by Aurora's engine, so a chat that cannot show sliders still gets the right numbers; the model writes formulas and never does the arithmetic.

Each lesson speaks in Aurora's voice (Kokoro, `af_heart`), and only that voice: the narration is spoken once when the diagram is drawn and kept inside it (about 50 KB per step as MP3), so it sounds the same in any browser, offline, and in the chat; no robotic browser voice ever stands in. The voice comes from a running Aurora (`AURORA_API_URL`) when there is one, otherwise from Kokoro inside the server, which downloads its model once (about 330 MB, into `~/Aurora/models`) and voices a five-step lesson in about 15 seconds on a laptop CPU. `AURORA_VOICE=off` makes silent diagrams.

| Tool | What it does |
|---|---|
| `draw_scene` | check a scene, play it in the chat, save it as a file |
| `get_template` | a working example to start from: `lesson`, `comparison`, `process` (a flat science diagram), `explorer`, `algorithm`, `calculator` (an SIP) or `probability` |
| `calculate` | exact results from a saved calculator for the learner's own numbers, without drawing |
| `list_visuals`, `get_visual` | find a saved diagram, open it to change it |

It is published on npm as [`aurora-mcp`](https://www.npmjs.com/package/aurora-mcp). Add it to Claude Code:

```powershell
claude mcp add aurora --scope user -- npx -y aurora-mcp
```

or to Claude Desktop's `claude_desktop_config.json`: `{ "mcpServers": { "aurora": { "command": "npx", "args": ["-y", "aurora-mcp"] } } }`. To run it from this repository instead: `npm ci --prefix frontend; npm ci --prefix mcp; npm run build --prefix mcp`, then point the command at `mcp/dist/server.js`. For a one-click Claude Desktop install, pack it as an MCP Bundle with `npx @anthropic-ai/mcpb pack mcp` (the manifest is `mcp/manifest.json`).

Every tool call is written to `~/Aurora/logs/mcp-calls.jsonl` (one JSON line: time, tool, arguments, result or error, milliseconds), for finding problems later. Settings: `AURORA_HOME` (where diagrams and the log go), `AURORA_MCP_LOG` (`off` turns the log off), `AURORA_API_URL` (a running Aurora, e.g. `http://localhost:8000`, to also save each diagram in its library). Tests: `cd mcp; npm test`.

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
backend/    FastAPI app: chat, documents, boards, review, devices; RAG (app/rag), agent (app/agent), lessons, prompts, migrations, tests
frontend/   React + Vite + TypeScript: chat, boards, the scene engine (src/engine, src/lab), e2e tests
mcp/        the MCP server for Claude: draws with the scene engine, plays in the chat (Node only)
evals/      scripted conversations, lesson topics and the doodle check, against the real models
assets/     README screenshots (frontend/scripts/screens.mjs makes them)
```
