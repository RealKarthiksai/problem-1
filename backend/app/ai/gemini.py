"""Thin async wrapper around the Google Gemini API (chat + embeddings)."""

from __future__ import annotations

import asyncio
import math
import re
import time
from collections.abc import AsyncIterator
from functools import lru_cache
from typing import Awaitable, Callable, TypeVar

from google import genai
from google.genai import types

from ..config import get_settings

T = TypeVar("T")
_RETRY_DELAY_RE = re.compile(r"retryDelay['\"]?\s*:\s*['\"](\d+(?:\.\d+)?)s")


class GeminiError(RuntimeError):
    """Raised when Gemini is not configured or an API call fails."""


_TRANSIENT_RE = re.compile(
    r"RESOURCE_EXHAUSTED|UNAVAILABLE|INTERNAL|DEADLINE_EXCEEDED|overloaded|high demand|\b(?:429|500|503|504)\b"
)


def _is_transient(exc: Exception) -> bool:
    return bool(_TRANSIENT_RE.search(str(exc)))


def _retry_delay(exc: Exception, attempt: int) -> float:
    match = _RETRY_DELAY_RE.search(str(exc))
    if match:
        return min(float(match.group(1)) + 1.0, 60.0)
    return min(2.0 * (attempt + 1), 10.0)


async def _call_with_retry(
    factory: Callable[[], Awaitable[T]], what: str, max_attempts: int = 4
) -> T:
    """Run a Gemini request, retrying transient 429/5xx responses with backoff."""
    last_exc: Exception | None = None
    for attempt in range(max_attempts):
        try:
            return await factory()
        except Exception as exc:  # noqa: BLE001
            last_exc = exc
            if not _is_transient(exc) or attempt == max_attempts - 1:
                break
            await asyncio.sleep(_retry_delay(exc, attempt))
    raise GeminiError(f"{what} failed: {_short(last_exc)}") from last_exc


@lru_cache(maxsize=4)
def _make_client(api_key: str) -> genai.Client:
    return genai.Client(api_key=api_key)


def get_client() -> genai.Client:
    settings = get_settings()
    if not settings.gemini_api_key:
        raise GeminiError("GEMINI_API_KEY is not configured in backend/.env")
    return _make_client(settings.gemini_api_key)


def _short(exc: Exception, limit: int = 400) -> str:
    text = str(exc).replace("\n", " ").strip()
    return text[:limit]


# ---------------------------------------------------------------------------
# Embeddings
# ---------------------------------------------------------------------------


def _is_legacy_embedding_model(model: str) -> bool:
    """gemini-embedding-001 / text-embedding-* use task_type instead of prompt prefixes."""
    return model.startswith("gemini-embedding-001") or model.startswith("text-embedding")


def _format_document(title: str, text: str) -> str:
    # Format recommended by the Gemini Embedding 2 docs for retrieval documents.
    return f"title: {title} | text: {text}"


def _format_query(text: str) -> str:
    # Format recommended by the Gemini Embedding 2 docs for question-answering queries.
    return f"task: question answering | query: {text}"


def _normalize(vector: list[float]) -> list[float]:
    norm = math.sqrt(sum(v * v for v in vector)) or 1.0
    return [v / norm for v in vector]


async def embed_documents(texts: list[str], doc_title: str) -> list[list[float]]:
    """Embed document chunks; returns one vector per input, in order."""
    if not texts:
        return []
    settings = get_settings()
    client = get_client()
    model = settings.gemini_embedding_model
    dim = settings.embedding_dim
    legacy = _is_legacy_embedding_model(model)
    vectors: list[list[float]] = []
    batch_size = 64  # keeps free-tier request counts low while staying under per-request limits

    for start in range(0, len(texts), batch_size):
        batch = texts[start : start + batch_size]

        async def _request(batch: list[str] = batch) -> types.EmbedContentResponse:
            if legacy:
                return await client.aio.models.embed_content(
                    model=model,
                    contents=batch,
                    config=types.EmbedContentConfig(
                        task_type="RETRIEVAL_DOCUMENT", output_dimensionality=dim
                    ),
                )
            contents = [
                types.Content(
                    role="user",
                    parts=[types.Part.from_text(text=_format_document(doc_title, text))],
                )
                for text in batch
            ]
            return await client.aio.models.embed_content(
                model=model,
                contents=contents,
                config=types.EmbedContentConfig(output_dimensionality=dim),
            )

        result = await _call_with_retry(_request, "Gemini embedding request")
        embeddings = result.embeddings or []
        if len(embeddings) != len(batch):
            raise GeminiError(
                f"Gemini returned {len(embeddings)} embeddings for {len(batch)} chunks"
            )
        for embedding in embeddings:
            values = list(embedding.values or [])
            if len(values) != dim:
                raise GeminiError(
                    f"Gemini returned a {len(values)}-dim vector, expected {dim}. "
                    "Check EMBEDDING_DIM / GEMINI_EMBEDDING_MODEL and re-ingest."
                )
            if legacy and dim != 3072:
                values = _normalize(values)
            vectors.append(values)

    return vectors


async def embed_query(text: str) -> list[float]:
    """Embed a single search query."""
    settings = get_settings()
    client = get_client()
    model = settings.gemini_embedding_model
    dim = settings.embedding_dim
    legacy = _is_legacy_embedding_model(model)

    async def _request() -> types.EmbedContentResponse:
        if legacy:
            return await client.aio.models.embed_content(
                model=model,
                contents=text,
                config=types.EmbedContentConfig(
                    task_type="RETRIEVAL_QUERY", output_dimensionality=dim
                ),
            )
        return await client.aio.models.embed_content(
            model=model,
            contents=_format_query(text),
            config=types.EmbedContentConfig(output_dimensionality=dim),
        )

    result = await _call_with_retry(_request, "Gemini embedding request")
    embeddings = result.embeddings or []
    if not embeddings:
        raise GeminiError("Gemini returned no embedding for the query")
    values = list(embeddings[0].values or [])
    if len(values) != dim:
        raise GeminiError(
            f"Gemini returned a {len(values)}-dim query vector, expected {dim}. "
            "Check EMBEDDING_DIM / GEMINI_EMBEDDING_MODEL and re-ingest."
        )
    if legacy and dim != 3072:
        values = _normalize(values)
    return values


# ---------------------------------------------------------------------------
# Chat
# ---------------------------------------------------------------------------


async def stream_chat(
    system_instruction: str,
    history: list[dict[str, str]],
    user_text: str,
) -> AsyncIterator[str]:
    """Yield answer text chunks from Gemini.

    history: [{"role": "user" | "assistant", "content": str}, ...] oldest first.
    """
    settings = get_settings()
    client = get_client()

    contents: list[types.Content] = []
    for item in history:
        content = (item.get("content") or "").strip()
        if not content:
            continue
        role = "model" if item.get("role") == "assistant" else "user"
        contents.append(types.Content(role=role, parts=[types.Part.from_text(text=content[:4000])]))
    contents.append(types.Content(role="user", parts=[types.Part.from_text(text=user_text)]))

    try:
        async def _open_stream() -> AsyncIterator[types.GenerateContentResponse]:
            return await client.aio.models.generate_content_stream(
                model=settings.gemini_chat_model,
                contents=contents,
                config=types.GenerateContentConfig(
                    system_instruction=system_instruction,
                    temperature=0.2,
                    max_output_tokens=2048,
                ),
            )

        stream = await _call_with_retry(_open_stream, "Gemini chat request")
        async for chunk in stream:
            text = getattr(chunk, "text", None)
            if text:
                yield text
    except GeminiError:
        raise
    except Exception as exc:  # noqa: BLE001
        raise GeminiError(f"Gemini chat request failed: {_short(exc)}") from exc


# ---------------------------------------------------------------------------
# Health check (cached so /api/health does not burn quota)
# ---------------------------------------------------------------------------

_CHECK_TTL_SECONDS = 60.0
_check_cache: dict[str, object] = {"at": 0.0, "result": None}


async def verify_gemini(force: bool = False) -> dict[str, object]:
    """Prove the key, embedding model and chat model all work (cached 60s)."""
    settings = get_settings()
    now = time.monotonic()
    cached = _check_cache.get("result")
    if cached is not None and not force and now - float(_check_cache["at"]) < _CHECK_TTL_SECONDS:
        return cached  # type: ignore[return-value]

    info: dict[str, object] = {
        "configured": bool(settings.gemini_api_key),
        "ok": False,
        "chat_model": settings.gemini_chat_model,
        "embedding_model": settings.gemini_embedding_model,
        "embedding_dim": settings.embedding_dim,
        "error": None,
    }

    if not settings.gemini_api_key:
        info["error"] = "GEMINI_API_KEY is not set in backend/.env"
        _check_cache.update(at=now, result=info)
        return info

    try:
        client = get_client()

        async def _embed_ping() -> types.EmbedContentResponse:
            return await client.aio.models.embed_content(
                model=settings.gemini_embedding_model,
                contents="health check",
                config=types.EmbedContentConfig(output_dimensionality=settings.embedding_dim),
            )

        async def _chat_ping() -> types.GenerateContentResponse:
            return await client.aio.models.generate_content(
                model=settings.gemini_chat_model,
                contents="Reply with the single word: ok",
                config=types.GenerateContentConfig(max_output_tokens=256, temperature=0),
            )

        embed = await _call_with_retry(_embed_ping, "Gemini health check (embeddings)")
        embeddings = embed.embeddings or []
        if not embeddings or len(embeddings[0].values or []) != settings.embedding_dim:
            raise GeminiError("embedding model returned an unexpected vector size")
        reply = await _call_with_retry(_chat_ping, "Gemini health check (chat)")
        if getattr(reply, "text", None) is None:
            raise GeminiError("chat model returned an empty response")
        info["ok"] = True
    except Exception as exc:  # noqa: BLE001
        info["error"] = _short(exc, 600)

    _check_cache.update(at=time.monotonic(), result=info)
    return info
