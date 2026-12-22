from fastapi import APIRouter
from sqlalchemy import func, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from ..ai.gemini import verify_gemini
from ..db import engine
from ..models import Chunk, Document

router = APIRouter(prefix="/api", tags=["health"])


@router.get("/health")
async def health(deep: bool = False, ai: bool = True) -> dict:
    """Report database, Gemini and ingestion status.

    - `?ai=false` skips the live Gemini probe (cheap; used by the UI status badge).
    - `?deep=true` bypasses the 60s Gemini probe cache.
    """
    database: dict[str, object] = {"ok": False, "error": None, "documents": 0, "chunks": 0}
    try:
        async with AsyncSession(engine) as session:
            await session.execute(text("SELECT 1"))
            database["documents"] = (
                await session.execute(select(func.count()).select_from(Document))
            ).scalar_one()
            database["chunks"] = (
                await session.execute(select(func.count()).select_from(Chunk))
            ).scalar_one()
            database["ok"] = True
    except Exception as exc:  # noqa: BLE001
        database["error"] = str(exc).replace("\n", " ")[:300]

    gemini = await verify_gemini(force=deep) if ai else None
    ai_ok = True if gemini is None else bool(gemini.get("ok"))
    overall = "ok" if database["ok"] and ai_ok else "degraded"
    return {"status": overall, "database": database, "gemini": gemini}
