from pathlib import Path

from fastapi import APIRouter, Depends, File, HTTPException, Response, UploadFile
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..ai.gemini import GeminiError
from ..config import get_settings
from ..db import get_session
from ..models import Document
from ..rag.ingest import ingest_pdf
from ..schemas import DocumentOut

router = APIRouter(prefix="/api/documents", tags=["documents"])

MAX_UPLOAD_BYTES = 25 * 1024 * 1024  # 25 MB


@router.get("", response_model=list[DocumentOut])
async def list_documents(session: AsyncSession = Depends(get_session)) -> list[Document]:
    rows = await session.execute(select(Document).order_by(Document.created_at.desc(), Document.id.desc()))
    return list(rows.scalars().all())


@router.post("", response_model=DocumentOut, status_code=201)
async def upload_document(
    file: UploadFile = File(...),
    session: AsyncSession = Depends(get_session),
) -> Document:
    """Upload a PDF, extract + embed + store it. Replaces a document with the same filename or content."""
    filename = Path(file.filename or "document.pdf").name
    if not filename.lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Only PDF files are supported.")
    data = await file.read()
    if not data:
        raise HTTPException(status_code=400, detail="The uploaded file is empty.")
    if len(data) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="PDF is larger than the 25 MB limit.")
    if not data.startswith(b"%PDF"):
        raise HTTPException(status_code=400, detail="The uploaded file is not a valid PDF.")

    settings = get_settings()
    try:
        document = await ingest_pdf(
            session,
            data,
            filename=filename,
            title=Path(filename).stem,
            save_dir=settings.upload_dir,
        )
    except GeminiError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return document


@router.delete("/{document_id}", status_code=204)
async def delete_document(document_id: int, session: AsyncSession = Depends(get_session)) -> Response:
    document = await session.get(Document, document_id)
    if document is None:
        raise HTTPException(status_code=404, detail="Document not found.")
    await session.delete(document)
    await session.commit()
    return Response(status_code=204)
