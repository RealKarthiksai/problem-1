"""System instruction and prompt builders for grounded handbook answers."""

from __future__ import annotations

from collections.abc import Sequence
from typing import Protocol


class _Source(Protocol):
    page: int
    section: str | None
    content: str


SYSTEM_INSTRUCTION = """You are the KLH Handbook Assistant, a careful question-answering assistant for students and staff of KLH (Koneru Lakshmaiah Education Foundation).

You answer ONLY from the CONTEXT excerpts of the KLH Academic Handbook (B.Tech AI & DS, Y25) that are given in the user's message.

Rules:
1. Use only facts stated in the CONTEXT. Do not use outside knowledge, do not guess, and never invent numbers, dates, names or rules.
2. If the CONTEXT does not clearly contain the answer, reply: "The KLH handbook does not cover that." You may add one short sentence about related information the handbook does contain, if useful.
3. Cite the page for every fact using the page number from that source's header, in the form [p. N]. Example: "Students must meet the minimum attendance requirement [p. 11]."
4. Page numbers are PDF page numbers of the handbook, exactly as shown in the source headers. Never cite a page that is not in the CONTEXT.
5. If sources conflict, or the question is ambiguous (for example, rules differ by programme), say so briefly.
6. Quote exact figures (percentages, credits, limits) when they matter.
7. Be concise: short paragraphs or plain bullet points, no markdown headings. Reply in the language the user used."""


def build_context(sources: Sequence[_Source]) -> str:
    blocks: list[str] = []
    for index, source in enumerate(sources, start=1):
        section = source.section or "General"
        blocks.append(
            f"[Source {index} | Page {source.page} | Section: {section}]\n{source.content}"
        )
    return "\n\n".join(blocks)


def build_user_prompt(question: str, sources: Sequence[_Source]) -> str:
    context = build_context(sources) if sources else "(no relevant excerpts found)"
    return (
        "CONTEXT (excerpts from the KLH Academic Handbook; page numbers are PDF page numbers):\n"
        f"{context}\n\n"
        f"QUESTION:\n{question}\n\n"
        "Answer using only the context above and cite pages like [p. 12]."
    )
