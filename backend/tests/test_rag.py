from app.config import get_settings
from app.rag.ingest import TextBlock, chunk_blocks, extract_chunks
from app.rag.prompt import build_context, build_user_prompt
from app.rag.retrieve import RetrievedChunk, _or_query


def test_handbook_extracts_sectioned_chunks():
    settings = get_settings()
    pdf = settings.data_dir / "klh_handbook.pdf"
    assert pdf.exists(), "data/klh_handbook.pdf is missing"

    chunks, pages = extract_chunks(
        pdf.read_bytes(), settings.chunk_max_chars, settings.chunk_overlap_chars
    )
    assert pages == 28
    assert len(chunks) >= 100
    assert [c.index for c in chunks] == list(range(len(chunks)))
    assert all(1 <= c.page <= pages for c in chunks)
    assert all(c.content.strip() for c in chunks)
    assert max(len(c.content) for c in chunks) <= settings.chunk_max_chars + settings.chunk_overlap_chars

    sections = {c.section for c in chunks if c.section}
    assert "Attendance requirements leading to promotion" in sections
    assert "Grading Process" in sections
    assert "Plagiarism Penalty Policy" in sections

    full_text = "\n".join(c.content for c in chunks)
    assert "85% attendance is required for course promotion" in full_text
    # Running headers/footers must not end up in chunks.
    assert "Koneru Lakshmaiah Education Foundation (Deemed to be University)" not in full_text
    assert "Y25: B.Tech. - Artificial Intelligence and Data Science" not in full_text


def test_chunks_never_cross_pages_or_sections():
    blocks = [
        TextBlock(page=1, section="A", text="Alpha " * 60),
        TextBlock(page=1, section="A", text="Beta " * 60),
        TextBlock(page=1, section="B", text="Gamma text."),
        TextBlock(page=2, section="B", text="Delta text."),
    ]
    chunks = chunk_blocks(blocks, max_chars=400, overlap_chars=60)
    assert chunks
    assert all(c.page in (1, 2) for c in chunks)
    assert any(c.page == 1 and c.section == "B" and "Gamma" in c.content for c in chunks)
    assert any(c.page == 2 and c.section == "B" and "Delta" in c.content for c in chunks)
    assert not any(c.page == 2 and "Gamma" in c.content for c in chunks)
    assert not any(c.section == "A" and "Gamma" in c.content for c in chunks)


def test_prompt_builders_include_page_and_section():
    sources = [
        RetrievedChunk(
            id=1,
            page=11,
            section="Attendance requirements leading to promotion",
            content="Minimum Attendance: 85% attendance is required.",
            score=0.03,
        )
    ]
    context = build_context(sources)
    assert "[Source 1 | Page 11 | Section: Attendance requirements leading to promotion]" in context
    prompt = build_user_prompt("What is the attendance rule?", sources)
    assert "85% attendance is required." in prompt
    assert "What is the attendance rule?" in prompt
    assert "QUESTION:" in prompt


def test_or_query_dedupes_and_drops_short_tokens():
    query = _or_query("What is the attendance requirement, requirement? a b 85%")
    assert query.startswith("what or is or the or attendance")
    assert query.count("requirement") == 1
    assert "85" in query.split(" or ")
    assert "a" not in query.split(" or ")
    assert "b" not in query.split(" or ")
