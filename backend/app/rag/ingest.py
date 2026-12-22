"""PDF extraction, section-aware chunking and ingestion into Postgres.

Usage (from backend/):
    uv run python -m app.rag.ingest                 # ingests ../data/klh_handbook.pdf
    uv run python -m app.rag.ingest path/to/file.pdf
"""

from __future__ import annotations

import argparse
import asyncio
import hashlib
import re
from dataclasses import dataclass
from pathlib import Path

import pymupdf
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from ..ai.gemini import embed_documents
from ..config import get_settings
from ..db import SessionLocal, init_db
from ..models import Chunk, Document

# Typography rules for the KLH handbook: body text is ~9.8-10pt Times, section
# headings are ~9pt embedded font, running headers/footers are 7pt.
HEADER_FOOTER_MAX_SIZE = 7.6
SECTION_HEADING_MIN_SIZE = 8.4
SECTION_HEADING_MAX_SIZE = 9.5
BIG_HEADING_MIN_SIZE = 11.5
MAX_HEADING_CHARS = 90

_ALNUM = re.compile(r"[A-Za-z0-9]")
_NUMERIC_LABEL = re.compile(r"^(?:[0-9]+|[ivxlcdm]+|PO(?:/PSO)?|PEOs?|PSOs?|PO\d+|PSO\d+)$", re.I)


@dataclass
class TextBlock:
    page: int
    section: str | None
    text: str


@dataclass
class ChunkData:
    index: int
    page: int
    section: str | None
    content: str


def _clean_text(text: str) -> str:
    text = text.replace("\u00ad", "").replace("\ufffd", "")
    text = text.replace("\u200b", "").replace("\ufeff", "")
    return re.sub(r"\s+", " ", text).strip()


def _is_heading(text: str, size: float) -> bool:
    if SECTION_HEADING_MIN_SIZE <= size <= SECTION_HEADING_MAX_SIZE:
        if len(text) > MAX_HEADING_CHARS or not text[:1].isupper():
            return False
        if text.endswith((".", ",", ";")):
            return False
        if _NUMERIC_LABEL.match(text):
            return False
        return True
    return size >= BIG_HEADING_MIN_SIZE and len(text) <= 120


def _join_lines(lines: list[str]) -> str:
    out = ""
    for line in lines:
        if not out:
            out = line
        elif out.endswith("-") and len(out) >= 2 and out[-2].isalpha() and line[:1].islower():
            out = out + line  # keep the hyphen ("extra-" + "curricular" -> "extra-curricular")
        else:
            out = out + " " + line
    return out


def _extract_page(
    page: pymupdf.Page, page_no: int, current_section: str | None
) -> tuple[list[TextBlock], str | None]:
    """Turn one PDF page into paragraphs tagged with the active section heading."""
    out: list[TextBlock] = []

    for block in page.get_text("dict").get("blocks", []):
        paragraph: list[str] = []

        def flush() -> None:
            nonlocal paragraph
            if paragraph:
                text = _clean_text(_join_lines(paragraph))
                if text:
                    out.append(TextBlock(page=page_no, section=current_section, text=text))
                paragraph = []

        for line in block.get("lines", []):
            spans = [s for s in line.get("spans", []) if s.get("text", "").strip()]
            if not spans:
                continue
            text = _clean_text("".join(s["text"] for s in spans))
            if not text:
                continue
            size = max(float(s.get("size", 0.0)) for s in spans)
            if size <= HEADER_FOOTER_MAX_SIZE:
                continue  # running header / footer / page number
            if not _ALNUM.search(text):
                flush()  # bullet glyph or decorative character ends the paragraph
                continue
            if _is_heading(text, size):
                flush()
                if len(text) <= MAX_HEADING_CHARS:
                    current_section = text
                continue
            paragraph.append(text)
        flush()

    return out, current_section


def _tail_overlap(text: str, max_chars: int) -> str:
    if max_chars <= 0 or not text:
        return ""
    if len(text) <= max_chars:
        return text
    tail = text[-max_chars:]
    cut = tail.find(" ")
    if cut != -1 and cut < len(tail) - 1:
        tail = tail[cut + 1 :]
    return tail.lstrip()


def _split_long_text(text: str, max_chars: int, overlap_chars: int) -> list[str]:
    """Split an oversized paragraph into <= max_chars windows on sentence/word boundaries."""
    if len(text) <= max_chars:
        return [text]

    windows: list[str] = []
    current = ""
    for part in re.split(r"(?<=[.!?])\s+", text):
        part = part.strip()
        if not part:
            continue
        if len(part) > max_chars:
            if current:
                windows.append(current)
                current = ""
            buf = ""
            for word in part.split():
                if buf and len(buf) + 1 + len(word) > max_chars:
                    windows.append(buf)
                    buf = word
                else:
                    buf = f"{buf} {word}".strip()
            if buf:
                windows.append(buf)
            continue
        if current and len(current) + 1 + len(part) > max_chars:
            windows.append(current)
            current = part
        else:
            current = f"{current} {part}".strip()
    if current:
        windows.append(current)
    if len(windows) <= 1:
        return windows or [text[:max_chars]]

    result = [windows[0]]
    for prev, nxt in zip(windows, windows[1:]):
        overlap = _tail_overlap(prev, overlap_chars)
        result.append(f"{overlap} {nxt}".strip() if overlap else nxt)
    return result


def chunk_blocks(blocks: list[TextBlock], max_chars: int, overlap_chars: int) -> list[ChunkData]:
    """Pack paragraphs into chunks. Chunks never cross a page or section boundary."""
    chunks: list[ChunkData] = []
    cur_parts: list[str] = []
    cur_len = 0
    cur_page: int | None = None
    cur_section: str | None = None

    def flush() -> None:
        nonlocal cur_parts, cur_len
        if not cur_parts:
            return
        content = "\n".join(cur_parts).strip()
        if content:
            chunks.append(
                ChunkData(index=len(chunks), page=cur_page or 0, section=cur_section, content=content)
            )
        cur_parts, cur_len = [], 0

    for block in blocks:
        text = block.text.strip()
        if not text:
            continue

        same_scope = block.page == cur_page and block.section == cur_section
        if cur_parts and not same_scope:
            flush()
        if not cur_parts:
            cur_page, cur_section = block.page, block.section

        if len(text) > max_chars:
            flush()
            for window in _split_long_text(text, max_chars, overlap_chars):
                cur_parts, cur_len = [window], len(window)
                flush()
            cur_page, cur_section = block.page, block.section
            continue

        candidate_len = cur_len + len(text) + (1 if cur_parts else 0)
        if cur_parts and candidate_len > max_chars:
            prev_content = "\n".join(cur_parts)
            flush()
            cur_page, cur_section = block.page, block.section
            overlap = _tail_overlap(prev_content, overlap_chars) if same_scope else ""
            if overlap and len(overlap) + 1 + len(text) <= max_chars + overlap_chars:
                cur_parts, cur_len = [overlap, text], len(overlap) + 1 + len(text)
            else:
                cur_parts, cur_len = [text], len(text)
        else:
            cur_parts.append(text)
            cur_len = candidate_len

    flush()
    return _merge_tiny_chunks(chunks, min_chars=120, max_chars=max_chars + overlap_chars)


def _merge_tiny_chunks(chunks: list[ChunkData], min_chars: int, max_chars: int) -> list[ChunkData]:
    """Fold fragments (table labels, stray titles) into the next chunk on the same page."""
    if not chunks:
        return chunks
    merged: list[ChunkData] = []
    carry: ChunkData | None = None
    for chunk in chunks:
        if carry is not None:
            if carry.page == chunk.page and len(carry.content) + 1 + len(chunk.content) <= max_chars:
                chunk = ChunkData(
                    index=chunk.index,
                    page=chunk.page,
                    section=chunk.section,
                    content=carry.content + "\n" + chunk.content,
                )
                carry = None
            else:
                merged.append(carry)
                carry = None
        if len(chunk.content) < min_chars:
            carry = chunk
        else:
            merged.append(chunk)
    if carry is not None:
        merged.append(carry)
    return [
        ChunkData(index=index, page=c.page, section=c.section, content=c.content)
        for index, c in enumerate(merged)
    ]


def extract_chunks(pdf_bytes: bytes, max_chars: int, overlap_chars: int) -> tuple[list[ChunkData], int]:
    doc = pymupdf.open(stream=pdf_bytes, filetype="pdf")
    try:
        if doc.needs_pass:
            raise ValueError("The PDF is password protected.")
        blocks: list[TextBlock] = []
        current_section: str | None = None
        for page_no, page in enumerate(doc, start=1):
            page_blocks, current_section = _extract_page(page, page_no, current_section)
            blocks.extend(page_blocks)
        page_count = doc.page_count
    finally:
        doc.close()

    if not blocks:
        raise ValueError("No readable text was found in the PDF (scanned PDFs are not supported).")
    return chunk_blocks(blocks, max_chars=max_chars, overlap_chars=overlap_chars), page_count


async def ingest_pdf(
    session: AsyncSession,
    data: bytes,
    *,
    filename: str,
    title: str | None = None,
    save_dir: Path | None = None,
) -> Document:
    """Extract -> embed -> store. Replaces any existing document with the same sha256 or filename."""
    settings = get_settings()
    filename = Path(filename).name
    title = (title or Path(filename).stem).strip() or "Document"

    chunks, page_count = extract_chunks(data, settings.chunk_max_chars, settings.chunk_overlap_chars)
    vectors = await embed_documents([c.content for c in chunks], title)
    sha256 = hashlib.sha256(data).hexdigest()

    existing = (
        await session.execute(
            select(Document).where(or_(Document.sha256 == sha256, Document.filename == filename))
        )
    ).scalars().all()
    for old in existing:
        await session.delete(old)
    if existing:
        await session.flush()

    if save_dir is not None:
        save_dir.mkdir(parents=True, exist_ok=True)
        safe_name = re.sub(r"[^A-Za-z0-9._-]+", "_", filename).strip("._") or "document.pdf"
        (save_dir / safe_name).write_bytes(data)

    document = Document(
        filename=filename,
        title=title,
        sha256=sha256,
        page_count=page_count,
        chunk_count=len(chunks),
    )
    session.add(document)
    await session.flush()
    session.add_all(
        Chunk(
            document_id=document.id,
            chunk_index=chunk.index,
            page=chunk.page,
            section=chunk.section,
            content=chunk.content,
            embedding=vector,
        )
        for chunk, vector in zip(chunks, vectors)
    )
    await session.commit()
    await session.refresh(document)
    return document


async def _cli_ingest(path: Path, title: str | None) -> None:
    settings = get_settings()
    if not path.exists():
        raise SystemExit(f"PDF not found: {path}")
    await init_db()
    data = path.read_bytes()
    chunks, pages = extract_chunks(data, settings.chunk_max_chars, settings.chunk_overlap_chars)
    sections = sorted({c.section for c in chunks if c.section})
    print(f"PDF: {path.name} | pages: {pages} | chunks: {len(chunks)} | sections: {len(sections)}")
    async with SessionLocal() as session:
        document = await ingest_pdf(session, data, filename=path.name, title=title)
    print(
        f"Ingested document #{document.id} '{document.title}' "
        f"({document.page_count} pages, {document.chunk_count} chunks)"
    )


def main() -> None:
    parser = argparse.ArgumentParser(description="Ingest a PDF into the KLH handbook RAG store.")
    parser.add_argument("pdf", nargs="?", default=None, help="PDF path (default: data/klh_handbook.pdf)")
    parser.add_argument("--title", default=None, help="Document title used for embeddings")
    args = parser.parse_args()
    settings = get_settings()
    path = Path(args.pdf).resolve() if args.pdf else (settings.data_dir / "klh_handbook.pdf")
    default_title = (
        "KLH Academic Handbook (B.Tech AI & DS, Y25)"
        if path.name.lower() == "klh_handbook.pdf"
        else path.stem
    )
    asyncio.run(_cli_ingest(path, args.title or default_title))


if __name__ == "__main__":
    main()
