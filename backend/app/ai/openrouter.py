"""Thin async streaming wrapper around the OpenRouter Chat Completions API."""

from __future__ import annotations

import json
from collections.abc import AsyncIterator

import httpx

from ..config import get_settings

OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions"


class OpenRouterError(RuntimeError):
    """Raised when OpenRouter is not configured or a request fails."""


async def stream_chat(
    system_instruction: str,
    history: list[dict[str, str]],
    user_text: str,
) -> AsyncIterator[str]:
    """Yield answer text chunks from OpenRouter SSE stream."""
    settings = get_settings()
    if not settings.openrouter_api_key:
        raise OpenRouterError("OPENROUTER_API_KEY is not configured in backend/.env")

    messages: list[dict[str, str]] = [{"role": "system", "content": system_instruction}]
    for item in history:
        content = (item.get("content") or "").strip()
        if not content:
            continue
        role = "assistant" if item.get("role") == "assistant" else "user"
        messages.append({"role": role, "content": content[:4000]})
    messages.append({"role": "user", "content": user_text})

    headers = {
        "Authorization": f"Bearer {settings.openrouter_api_key}",
        "Content-Type": "application/json",
        "X-Title": "KLH Handbook AI",
    }
    body = {
        "model": settings.openrouter_chat_model,
        "messages": messages,
        "temperature": 0.2,
        "max_tokens": 1200,
        "stream": True,
    }

    try:
        async with httpx.AsyncClient(timeout=httpx.Timeout(60.0, connect=10.0)) as client:
            async with client.stream("POST", OPENROUTER_URL, headers=headers, json=body) as resp:
                if resp.status_code != 200:
                    raw = (await resp.aread()).decode("utf-8", errors="replace")[:400]
                    raise OpenRouterError(f"OpenRouter HTTP {resp.status_code}: {raw}")

                async for line in resp.aiter_lines():
                    if not line or not line.startswith("data:"):
                        continue
                    payload = line[5:].strip()
                    if payload == "[DONE]":
                        break
                    try:
                        chunk = json.loads(payload)
                    except json.JSONDecodeError:
                        continue
                    choices = chunk.get("choices") or []
                    if not choices:
                        continue
                    delta = choices[0].get("delta") or {}
                    text = delta.get("content")
                    if text:
                        yield text
    except OpenRouterError:
        raise
    except Exception as exc:  # noqa: BLE001
        raise OpenRouterError(f"OpenRouter chat request failed: {exc}") from exc
