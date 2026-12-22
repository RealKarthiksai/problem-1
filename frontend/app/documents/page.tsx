"use client";

import { useCallback, useEffect, useState } from "react";

import { api, type DocumentSummary, type Health } from "@/lib/api";

export default function DocumentsPage() {
  const [documents, setDocuments] = useState<DocumentSummary[]>([]);
  const [health, setHealth] = useState<Health | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setDocuments(await api.listDocuments());
    } catch (e) {
      setError((e as Error).message);
    }
    try {
      setHealth(await api.health());
    } catch {
      setHealth(null);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const upload = async () => {
    if (!file || busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const document = await api.uploadDocument(file);
      setNotice(
        `Ingested "${document.title}": ${document.page_count} pages, ${document.chunk_count} chunks.`,
      );
      setFile(null);
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id: number) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await api.deleteDocument(id);
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <h2>Documents</h2>
      {error && (
        <p role="alert">
          <strong>Error:</strong> {error}
        </p>
      )}
      {notice && <p>{notice}</p>}

      <section>
        <h3>System status</h3>
        {health ? (
          <ul>
            <li>Overall: {health.status}</li>
            <li>
              Database: {health.database.ok ? "ok" : `error - ${health.database.error}`} (
              {health.database.documents} documents, {health.database.chunks} chunks)
            </li>
            <li>
              Gemini: {health.gemini.ok ? "ok" : `error - ${health.gemini.error}`} (chat:{" "}
              {health.gemini.chat_model}, embeddings: {health.gemini.embedding_model},{" "}
              {health.gemini.embedding_dim} dims)
            </li>
          </ul>
        ) : (
          <p>Health check failed: cannot reach the API or database.</p>
        )}
      </section>

      <hr />

      <section>
        <h3>Ingested documents</h3>
        {documents.length === 0 ? (
          <p>No documents ingested yet. Upload the KLH handbook PDF below.</p>
        ) : (
          <table border={1} cellPadding={4}>
            <thead>
              <tr>
                <th>ID</th>
                <th>Filename</th>
                <th>Title</th>
                <th>Pages</th>
                <th>Chunks</th>
                <th>Ingested at</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {documents.map((document) => (
                <tr key={document.id}>
                  <td>{document.id}</td>
                  <td>{document.filename}</td>
                  <td>{document.title}</td>
                  <td>{document.page_count}</td>
                  <td>{document.chunk_count}</td>
                  <td>{new Date(document.created_at).toLocaleString()}</td>
                  <td>
                    <button
                      type="button"
                      onClick={() => void remove(document.id)}
                      disabled={busy}
                    >
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <hr />

      <section>
        <h3>Upload a PDF</h3>
        <p>
          The file is extracted, chunked, embedded with Gemini and stored in Postgres.
          Uploading a PDF with the same filename or identical content replaces it.
        </p>
        <input
          type="file"
          accept="application/pdf,.pdf"
          onChange={(event) => setFile(event.target.files?.[0] ?? null)}
          disabled={busy}
        />{" "}
        <button type="button" onClick={() => void upload()} disabled={!file || busy}>
          {busy ? "Ingesting..." : "Upload & ingest"}
        </button>
      </section>
    </div>
  );
}
