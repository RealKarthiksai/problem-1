"""POST /api/chat — retrieve handbook context, stream a grounded Gemini answer as SSE."""

from __future__ import annotations

import json
from datetime import datetime, timezone

from fastapi import APIRouter, HTTPException
from fastapi.responses import StreamingResponse
from sqlalchemy import func, select

from ..ai.gemini import GeminiError, stream_chat as gemini_stream_chat
from ..ai.openrouter import OpenRouterError, stream_chat as openrouter_stream_chat
from ..config import get_settings
from ..db import SessionLocal
from ..models import Chunk, Conversation, Message
from ..rag.prompt import SYSTEM_INSTRUCTION, build_user_prompt
from ..rag.retrieve import retrieve
from ..schemas import ChatRequest
from .erp import get_erp_context_text

router = APIRouter(prefix="/api", tags=["chat"])

NO_ANSWER_TEXT = "I could not find anything about that in the KLH handbook."


def _sse(event: str, data: dict) -> str:
    return f"event: {event}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"


def _make_title(message: str, limit: int = 60) -> str:
    title = " ".join(message.split())
    return title if len(title) <= limit else title[: limit - 1].rstrip() + "…"


@router.post("/chat")
async def chat(payload: ChatRequest) -> StreamingResponse:
    settings = get_settings()
    question = payload.message

    async with SessionLocal() as session:
        if payload.conversation_id is not None:
            conversation = await session.get(Conversation, payload.conversation_id)
            if conversation is None:
                raise HTTPException(status_code=404, detail="Conversation not found.")
        else:
            conversation = Conversation(title=_make_title(question))
            session.add(conversation)
            await session.flush()

        chunk_count = (
            await session.execute(select(func.count()).select_from(Chunk))
        ).scalar_one()
        if chunk_count == 0:
            raise HTTPException(
                status_code=409,
                detail="No handbook content is ingested yet. Upload a PDF on the Documents page or run the ingest script.",
            )

        user_message = Message(conversation_id=conversation.id, role="user", content=question)
        session.add(user_message)
        conversation.updated_at = datetime.now(timezone.utc)
        await session.commit()
        await session.refresh(user_message)

        # Prior turns only (oldest -> newest), excluding the message just saved.
        history_rows = (
            await session.execute(
                select(Message)
                .where(Message.conversation_id == conversation.id, Message.id != user_message.id)
                .order_by(Message.id.desc())
                .limit(settings.history_max_messages)
            )
        ).scalars().all()
        history = [
            {"role": message.role, "content": message.content}
            for message in reversed(history_rows)
        ]

        try:
            retrieved = await retrieve(session, question)
        except GeminiError as exc:
            raise HTTPException(status_code=502, detail=str(exc)) from exc

        sources = [item.to_source() for item in retrieved]
        conversation_id = conversation.id
        user_message_id = user_message.id

    async def event_stream():
        yield _sse(
            "meta",
            {
                "conversation_id": conversation_id,
                "user_message_id": user_message_id,
                "sources": sources,
            },
        )
        answer = ""
        try:
            erp_context = get_erp_context_text()
            if not retrieved and not erp_context:
                answer = NO_ANSWER_TEXT
                yield _sse("token", {"text": answer})
            else:
                prompt = build_user_prompt(question, retrieved, erp_context=erp_context)
                chat_iter = (
                    openrouter_stream_chat(SYSTEM_INSTRUCTION, history, prompt)
                    if settings.openrouter_api_key
                    else gemini_stream_chat(SYSTEM_INSTRUCTION, history, prompt)
                )
                async for piece in chat_iter:
                    answer += piece
                    yield _sse("token", {"text": piece})

            async with SessionLocal() as session:
                assistant_message = Message(
                    conversation_id=conversation_id,
                    role="assistant",
                    content=answer,
                    sources=sources,
                )
                session.add(assistant_message)
                conversation_row = await session.get(Conversation, conversation_id)
                if conversation_row is not None:
                    conversation_row.updated_at = datetime.now(timezone.utc)
                await session.commit()
                await session.refresh(assistant_message)
                assistant_message_id = assistant_message.id

            yield _sse(
                "done",
                {"conversation_id": conversation_id, "message_id": assistant_message_id},
            )
        except (GeminiError, OpenRouterError) as exc:
            yield _sse("error", {"error": str(exc), "conversation_id": conversation_id})
        except Exception as exc:  # noqa: BLE001
            yield _sse(
                "error",
                {"error": f"Unexpected server error: {exc}", "conversation_id": conversation_id},
            )

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache, no-transform",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )
