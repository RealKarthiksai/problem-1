"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { api, streamChat, type Conversation, type Source } from "@/lib/api";

type UiMessage = {
  id: number | string;
  role: "user" | "assistant";
  content: string;
  sources?: Source[] | null;
};

export default function ChatPage() {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeId, setActiveId] = useState<number | null>(null);
  const [messages, setMessages] = useState<UiMessage[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  const refreshConversations = useCallback(async () => {
    try {
      setConversations(await api.listConversations());
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    void refreshConversations();
  }, [refreshConversations]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: "end" });
  }, [messages]);

  const newChat = () => {
    setActiveId(null);
    setMessages([]);
    setError(null);
  };

  const openConversation = async (id: number) => {
    setError(null);
    try {
      const detail = await api.getConversation(id);
      setActiveId(detail.id);
      setMessages(
        detail.messages.map((m) => ({
          id: m.id,
          role: m.role,
          content: m.content,
          sources: m.sources,
        })),
      );
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const removeConversation = async (id: number) => {
    try {
      await api.deleteConversation(id);
      if (activeId === id) {
        setActiveId(null);
        setMessages([]);
      }
      await refreshConversations();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const send = async () => {
    const text = input.trim();
    if (!text || sending) return;

    const tempUserId = `tmp-user-${Date.now()}`;
    const tempAssistantId = `tmp-assistant-${Date.now()}`;
    setSending(true);
    setError(null);
    setInput("");
    setMessages((prev) => [
      ...prev,
      { id: tempUserId, role: "user", content: text },
      { id: tempAssistantId, role: "assistant", content: "", sources: [] },
    ]);

    try {
      await streamChat(
        { conversation_id: activeId, message: text },
        {
          onMeta: (meta) => {
            setActiveId(meta.conversation_id);
            setMessages((prev) =>
              prev.map((m) =>
                m.id === tempAssistantId ? { ...m, sources: meta.sources } : m,
              ),
            );
          },
          onToken: (piece) => {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === tempAssistantId ? { ...m, content: m.content + piece } : m,
              ),
            );
          },
          onDone: (done) => {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === tempAssistantId ? { ...m, id: done.message_id } : m,
              ),
            );
          },
          onError: (message) => {
            setError(message);
          },
        },
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSending(false);
      void refreshConversations();
    }
  };

  return (
    <div>
      {error && (
        <p role="alert">
          <strong>Error:</strong> {error}
        </p>
      )}

      <section>
        <h2>Conversations</h2>
        <button type="button" onClick={newChat} disabled={sending}>
          New chat
        </button>
        <ul>
          {conversations.length === 0 && <li>No conversations yet.</li>}
          {conversations.map((conversation) => (
            <li key={conversation.id}>
              {activeId === conversation.id ? (
                <strong>{conversation.title}</strong>
              ) : (
                <button
                  type="button"
                  onClick={() => void openConversation(conversation.id)}
                  disabled={sending}
                >
                  {conversation.title}
                </button>
              )}{" "}
              <button
                type="button"
                onClick={() => void removeConversation(conversation.id)}
                disabled={sending}
                aria-label={`Delete conversation ${conversation.title}`}
              >
                Delete
              </button>
            </li>
          ))}
        </ul>
      </section>

      <hr />

      <section>
        <h2>Messages</h2>
        {messages.length === 0 && (
          <p>
            Ask a question about the KLH Academic Handbook (attendance, credits, grading,
            exams, plagiarism policy, and so on). Answers come only from the handbook and
            cite PDF page numbers.
          </p>
        )}
        {messages.map((message) => (
          <article key={message.id}>
            <p>
              <strong>{message.role === "user" ? "You" : "Assistant"}:</strong>
            </p>
            <div style={{ whiteSpace: "pre-wrap" }}>
              {message.content ||
                (message.role === "assistant" && sending ? "(thinking...)" : "")}
            </div>
            {message.role === "assistant" &&
              message.sources &&
              message.sources.length > 0 && (
                <details>
                  <summary>Sources ({message.sources.length})</summary>
                  <ol>
                    {message.sources.map((source, index) => (
                      <li key={index}>
                        p. {source.page}
                        {source.section ? ` - ${source.section}` : ""} (score{" "}
                        {source.score.toFixed(3)})
                      </li>
                    ))}
                  </ol>
                </details>
              )}
          </article>
        ))}
        <div ref={bottomRef} />

        <form
          onSubmit={(event) => {
            event.preventDefault();
            void send();
          }}
        >
          <textarea
            value={input}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                void send();
              }
            }}
            rows={3}
            cols={90}
            placeholder="Ask about the KLH handbook..."
            disabled={sending}
            aria-label="Your question"
          />
          <br />
          <button type="submit" disabled={sending || !input.trim()}>
            {sending ? "Answering..." : "Send"}
          </button>
        </form>
      </section>
    </div>
  );
}
