# KLH Handbook Assistant

A RAG chat app over the **KLH Academic Handbook (B.Tech AI & DS, Y25)**. Ask questions about
attendance, credits, grading, exams or malpractice rules; answers are generated only from the
handbook and cite PDF page numbers. Conversations are saved in Postgres.

- **Frontend:** Next.js 16 (App Router, TypeScript), plain CSS in `app/globals.css`, light/dark theme
- **Backend:** FastAPI (Python 3.12, uv)
- **Database:** Postgres 17 + pgvector (Docker)
- **AI:** Google Gemini — `gemini-3.8-flash` (chat) and `gemini-embedding-2` (768-dim embeddings)

## Architecture

```
problem-1/
  data/klh_handbook.pdf        # source document (28 pages)
  docker-compose.yml           # Postgres + pgvector on host port 5433
  backend/
    app/
      main.py                  # FastAPI app, CORS, routers, startup init_db
      config.py                # settings from backend/.env
      db.py / models.py        # async SQLAlchemy, pgvector column, generated tsvector
      schemas.py               # Pydantic request/response types
      ai/gemini.py             # embeddings, streaming chat, retries, health probe
      rag/ingest.py            # PDF extraction, section-aware chunking, embedding, storage (CLI)
      rag/retrieve.py          # pgvector cosine + Postgres full-text, merged with RRF
      rag/prompt.py            # grounded-answer system prompt + context builder
      routers/                 # health, documents, conversations, chat (SSE)
    tests/test_rag.py          # offline unit tests (chunking, prompt, query builder)
  frontend/
    app/layout.tsx             # fonts, metadata, ThemeProvider + AppShell
    app/chat/page.tsx          # conversation sidebar, streamed chat, sources panel
    app/globals.css            # theme tokens + all component styles
    components/AppShell.tsx    # header, status badge, theme toggle
    components/MessageContent.tsx  # paragraphs, lists, bold, clickable [p. N] citations
    components/ThemeProvider.tsx   # light/dark theme persisted in localStorage
    components/Icons.tsx       # inline SVG icons
    lib/api.ts                 # typed API client + SSE parser
```

### How a question is answered

1. **Ingest** (`python -m app.rag.ingest`, or `POST /api/documents`): PyMuPDF extracts text per page;
   running headers/footers (7 pt) are dropped, 9 pt section headings are tracked, paragraphs are
   reflowed, then packed into chunks of up to 950 chars (130-char overlap). A chunk never crosses a
   page or section boundary, so each chunk's page/section metadata is exact. Chunks are embedded with
   `gemini-embedding-2` (768 dims, `task: question answering` / `title: ... | text: ...` prompt format)
   and stored in `chunks.embedding vector(768)` with an HNSW cosine index. A generated `tsvector`
   column + GIN index powers keyword search. Re-ingesting the same content/filename replaces it.
2. **Retrieve:** the question is embedded, top 20 vector matches and top 20 full-text matches are
   merged with Reciprocal Rank Fusion, and the top 8 chunks become context.
3. **Answer:** `POST /api/chat` saves the user message, retrieves context, and streams Gemini tokens
   back as Server-Sent Events (`meta` → `token`... → `done`, or `error`). The system prompt forces the
   model to use only the retrieved excerpts, cite pages as `[p. N]`, and say
   "The KLH handbook does not cover that." otherwise. The assistant message + sources are persisted.

## Prerequisites

- Docker (running)
- Python 3.12 via [uv](https://docs.astral.sh/uv/)
- Node.js 20+ and npm
- A Gemini API key from <https://aistudio.google.com/apikey>

## Quick start

### 1. Database

```bash
docker compose up -d
# Postgres + pgvector is now on localhost:5433 (db=klh user=klh password=klh)
```

### 2. Backend

```bash
cd backend
cp .env.example .env        # PowerShell: Copy-Item .env.example .env
# put your key in backend/.env -> GEMINI_API_KEY=...
uv sync
uv run python -m app.rag.ingest    # ingests ../data/klh_handbook.pdf (~137 chunks)
uv run uvicorn app.main:app --host 127.0.0.1 --port 8001
```

- `uv run python -m app.rag.ingest path/to/other.pdf` ingests another text PDF (chunking heuristics
  are tuned to this handbook's typography; see Notes).
- Port **8001** is the default because 8000 may already be in use; change `API_PORT` in `.env` and
  `NEXT_PUBLIC_API_URL` in `frontend/.env.local` together if you prefer another port.

### 3. Frontend

```bash
cd frontend
cp .env.example .env.local  # NEXT_PUBLIC_API_URL=http://localhost:8001
npm install
npm run dev                 # http://localhost:3000 -> redirects to /chat
```

Open <http://localhost:3000/chat> and ask e.g. *"What is the minimum attendance requirement to be
promoted in a course?"*. PDFs are ingested with the CLI above or `POST /api/documents`.

## API

| Method | Path                         | Description                                                              |
| ------ | ---------------------------- | ------------------------------------------------------------------------ |
| GET    | `/api/health`                | DB + Gemini status and doc/chunk counts. `?ai=false` skips the Gemini probe (cheap DB-only check); `?deep=true` bypasses the 60 s probe cache |
| GET    | `/api/documents`             | List ingested documents                                                  |
| POST   | `/api/documents`             | Multipart `file` (PDF, ≤ 25 MB): extract, embed, store                   |
| DELETE | `/api/documents/{id}`        | Delete a document and its chunks                                         |
| GET    | `/api/conversations`         | List conversations (newest first)                                        |
| POST   | `/api/conversations`         | Create an empty conversation                                             |
| GET    | `/api/conversations/{id}`    | Conversation with all messages + sources                                 |
| DELETE | `/api/conversations/{id}`    | Delete a conversation and its messages                                   |
| POST   | `/api/chat`                  | `{conversation_id?: number, message: string}` → SSE stream               |

SSE events from `POST /api/chat`:

```
event: meta   data: {"conversation_id": 1, "user_message_id": 1, "sources": [{"page": 11, "section": "...", "score": 0.03, "snippet": "..."}]}
event: token  data: {"text": "Minimum attendance is 85% [p. 11]."}
event: done   data: {"conversation_id": 1, "message_id": 2}
event: error  data: {"error": "...", "conversation_id": 1}
```

Interactive docs: <http://localhost:8001/docs>.

## Configuration (`backend/.env`)

| Variable                 | Default                                                | Notes                                        |
| ------------------------ | ------------------------------------------------------ | -------------------------------------------- |
| `GEMINI_API_KEY`         | —                                                      | Required                                     |
| `GEMINI_CHAT_MODEL`      | `gemini-3.8-flash`                                     | Any chat model available to your key         |
| `GEMINI_EMBEDDING_MODEL` | `gemini-embedding-2`                                   | `gemini-embedding-001` is also supported     |
| `EMBEDDING_DIM`          | `768`                                                  | 768/1536/3072; changing it requires a fresh chunks table + re-ingest |
| `DATABASE_URL`           | `postgresql+asyncpg://klh:klh@localhost:5433/klh`      | Matches `docker-compose.yml`                 |
| `DATA_DIR`               | `../data` (resolved to `problem-1/data`)               | PDFs + `uploads/`                            |
| `API_PORT`               | `8001`                                                 | Used by `python -m app.main`                 |
| `CORS_ORIGINS`           | `http://localhost:3000,http://127.0.0.1:3000`          | Comma separated                              |
| `CHUNK_MAX_CHARS` / `CHUNK_OVERLAP_CHARS` | `950` / `130`                         | Re-ingest after changing                    |
| `VECTOR_CANDIDATES` / `KEYWORD_CANDIDATES` / `TOP_K` | `20` / `20` / `8`       | Retrieval tuning                             |
| `HISTORY_MAX_MESSAGES`   | `8`                                                    | Previous messages sent to Gemini as history  |

Frontend: `NEXT_PUBLIC_API_URL` in `frontend/.env.local` (default `http://localhost:8001`).

## Tests

```bash
cd backend
uv run pytest
```

## Notes / limits

- No authentication; single handbook domain. The UI is a single chat page (conversation history,
  streamed answers, sources and clickable `[p. N]` citations, light/dark theme).
- Ingestion chunking is tuned to this handbook's typography (font sizes, heading styles); other
  PDFs with different layouts may chunk poorly.
- Text PDFs only — scanned/image PDFs are rejected by the extractor.
- Free-tier Gemini keys can return `429`/`503`; calls are retried with backoff before failing. The
  UI header polls a DB-only health check (`?ai=false`), so it does not consume Gemini quota.
- The `gemini-helium` model is listed for this key's tier but returned quota errors, so
  `gemini-3.8-flash` is the default.
- `.env` files are gitignored and hold the API key; never commit them.
