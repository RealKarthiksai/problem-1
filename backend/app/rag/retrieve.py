"""Hybrid retrieval: pgvector cosine search + Postgres full-text search, merged by RRF."""

from __future__ import annotations

import re
from dataclasses import dataclass

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from ..ai.gemini import embed_query
from ..config import get_settings
from ..models import Chunk

RRF_K = 60
_TOKEN_RE = re.compile(r"[A-Za-z0-9]+")


@dataclass
class RetrievedChunk:
    id: int
    page: int
    section: str | None
    content: str
    score: float

    def to_source(self) -> dict:
        return {
            "page": self.page,
            "section": self.section,
            "score": round(self.score, 4),
            "snippet": self.content[:400],
        }


def _or_query(text: str) -> str:
    """Build a websearch_to_tsquery string with OR semantics from alphanumeric tokens."""
    tokens: list[str] = []
    seen: set[str] = set()
    for token in _TOKEN_RE.findall(text.lower()):
        if token in seen or len(token) < 2:
            continue
        seen.add(token)
        tokens.append(token)
    return " or ".join(tokens[:16])


async def retrieve(session: AsyncSession, query: str) -> list[RetrievedChunk]:
    settings = get_settings()
    query = query.strip()
    if not query:
        return []

    query_vector = await embed_query(query)

    # 1) Semantic candidates via pgvector (HNSW cosine index).
    distance = Chunk.embedding.cosine_distance(query_vector).label("distance")
    vector_rows = (
        await session.execute(
            select(Chunk, distance).order_by(distance).limit(settings.vector_candidates)
        )
    ).all()

    # 2) Keyword candidates via Postgres full-text search (GIN index).
    keyword_rows = []
    or_query = _or_query(query)
    if or_query:
        tsquery = func.websearch_to_tsquery("english", or_query)
        rank = func.ts_rank_cd(Chunk.tsv, tsquery).label("rank")
        keyword_rows = (
            await session.execute(
                select(Chunk, rank)
                .where(Chunk.tsv.op("@@")(tsquery))
                .order_by(rank.desc())
                .limit(settings.keyword_candidates)
            )
        ).all()

    # 3) Reciprocal Rank Fusion.
    by_id: dict[int, Chunk] = {}
    scores: dict[int, float] = {}
    for rank_index, (chunk, _distance) in enumerate(vector_rows, start=1):
        by_id[chunk.id] = chunk
        scores[chunk.id] = scores.get(chunk.id, 0.0) + 1.0 / (RRF_K + rank_index)
    for rank_index, (chunk, _rank) in enumerate(keyword_rows, start=1):
        by_id[chunk.id] = chunk
        scores[chunk.id] = scores.get(chunk.id, 0.0) + 1.0 / (RRF_K + rank_index)

    ordered = sorted(scores.items(), key=lambda item: item[1], reverse=True)[: settings.top_k]
    return [
        RetrievedChunk(
            id=chunk_id,
            page=by_id[chunk_id].page,
            section=by_id[chunk_id].section,
            content=by_id[chunk_id].content,
            score=score,
        )
        for chunk_id, score in ordered
    ]
