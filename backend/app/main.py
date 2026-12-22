"""FastAPI entrypoint: KLH Handbook Assistant API."""

from __future__ import annotations

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from .ai.gemini import GeminiError
from .config import get_settings
from .db import engine, init_db
from .routers import chat, conversations, documents, erp, health

logger = logging.getLogger("klh")
settings = get_settings()


@asynccontextmanager
async def lifespan(_: FastAPI):
    try:
        await init_db()
        logger.info("Database ready (pgvector enabled, tables ensured).")
    except Exception as exc:  # noqa: BLE001
        logger.warning("Database init failed at startup (is `docker compose up -d` running?): %s", exc)
    yield
    await engine.dispose()


app = FastAPI(
    title="KLH Handbook Assistant API",
    description="RAG chat over the KLH Academic Handbook (B.Tech AI & DS, Y25).",
    version="0.1.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(health.router)
app.include_router(documents.router)
app.include_router(conversations.router)
app.include_router(chat.router)
app.include_router(erp.router)


@app.exception_handler(GeminiError)
async def gemini_error_handler(_: Request, exc: GeminiError) -> JSONResponse:
    return JSONResponse(status_code=502, content={"detail": str(exc)})


@app.get("/")
async def root() -> dict:
    return {
        "name": "KLH Handbook Assistant API",
        "version": "0.1.0",
        "docs": "/docs",
        "health": "/api/health",
    }


def main() -> None:
    """`uv run python -m app.main` starts the dev server on API_PORT (default 8001)."""
    import uvicorn

    uvicorn.run("app.main:app", host="127.0.0.1", port=settings.api_port, reload=False)


if __name__ == "__main__":
    main()
