"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { AsciiBackdrop } from "@/components/AsciiBackdrop";
import { AIAssistantOrb, CursorBlobPet, useOrbController } from "@/components/ai-orb";
import {
  IconArrowUp,
  IconCheck,
  IconChevronDown,
  IconChevronRight,
  IconCopy,
  IconMenu,
  IconPlus,
  IconSearch,
  IconTrash,
  IconX,
} from "@/components/Icons";
import { MessageContent } from "@/components/MessageContent";
import { useAppTheme } from "@/components/ThemeProvider";
import { api, streamChat, type Conversation, type Source } from "@/lib/api";

type UiMessage = {
  id: number | string;
  role: "user" | "assistant";
  content: string;
  sources?: Source[] | null;
};

export default function ChatPage() {
  const { theme } = useAppTheme();
  const orb = useOrbController({
    initialState: "idle",
    completedReturnMs: 2600,
    inactivitySleepMs: 60000,
  });

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [activeId, setActiveId] = useState<number | null>(null);
  const [messages, setMessages] = useState<UiMessage[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [openSourcesFor, setOpenSourcesFor] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [highlightedSource, setHighlightedSource] = useState<{
    msgKey: string;
    page: number;
  } | null>(null);

  const bottomRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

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
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, sending]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
  }, [input]);

  const filteredConversations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter((c) => c.title.toLowerCase().includes(q));
  }, [conversations, searchQuery]);

  const newChat = () => {
    setActiveId(null);
    setMessages([]);
    setError(null);
    setSidebarOpen(false);
    orb.reset();
    textareaRef.current?.focus();
  };

  const openConversation = async (id: number) => {
    setError(null);
    setSidebarOpen(false);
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
      orb.setState("idle");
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

  const copyMessage = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(key);
      window.setTimeout(() => setCopiedId((prev) => (prev === key ? null : prev)), 1500);
    } catch {
      // clipboard unavailable (e.g. insecure context); ignore
    }
  };

  const send = async (overrideText?: string) => {
    const text = (overrideText ?? input).trim();
    if (!text || sending) return;

    const tempUserId = `tmp-u-${Date.now()}`;
    const tempAssistantId = `tmp-a-${Date.now()}`;
    setSending(true);
    setError(null);
    setInput("");
    orb.beginQuery("Searching handbook…");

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
            orb.handleChatSSEFrame("meta", {
              conversation_id: meta.conversation_id,
              sources: meta.sources,
            });
            setMessages((prev) =>
              prev.map((m) =>
                m.id === tempAssistantId ? { ...m, sources: meta.sources } : m,
              ),
            );
          },
          onToken: (piece) => {
            orb.handleChatSSEFrame("token", { text: piece });
            setMessages((prev) =>
              prev.map((m) =>
                m.id === tempAssistantId ? { ...m, content: m.content + piece } : m,
              ),
            );
          },
          onDone: (done) => {
            orb.handleChatSSEFrame("done", {
              conversation_id: done.conversation_id,
              message_id: done.message_id,
            });
            setMessages((prev) =>
              prev.map((m) =>
                m.id === tempAssistantId ? { ...m, id: done.message_id } : m,
              ),
            );
          },
          onError: (message) => {
            setError(message);
            orb.handleChatSSEFrame("error", { error: message });
          },
        },
      );
    } catch (e) {
      const msg = (e as Error).message;
      setError(msg);
      orb.dispatch({ type: "ERROR", message: msg });
    } finally {
      setSending(false);
      void refreshConversations();
    }
  };

  const handleCitation = (msgKey: string, page: number) => {
    setOpenSourcesFor((prev) => ({ ...prev, [msgKey]: true }));
    setHighlightedSource({ msgKey, page });
    window.setTimeout(() => {
      setHighlightedSource((prev) =>
        prev?.msgKey === msgKey && prev.page === page ? null : prev,
      );
    }, 2200);
  };

  const hasMessages = messages.length > 0;

  return (
    <div className="chat-shell">
      <aside
        className={`chat-sidebar ${sidebarOpen ? "chat-sidebar--open" : ""}`}
        aria-label="Conversation history"
      >
        <div className="sidebar-head">
          <button
            type="button"
            className="btn btn-primary"
            style={{ width: "100%" }}
            onClick={newChat}
            disabled={sending}
          >
            <IconPlus size={14} />
            New chat
          </button>
          <div className="sidebar-search-wrap">
            <span className="sidebar-search-icon">
              <IconSearch size={13} />
            </span>
            <input
              type="search"
              className="sidebar-search"
              placeholder="Search conversations…"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              aria-label="Search conversations"
            />
          </div>
        </div>

        <div className="sidebar-label">History</div>
        <div className="conv-list">
          {filteredConversations.length === 0 ? (
            <div style={{ padding: "8px 10px", fontSize: 12, color: "var(--ink-4)" }}>
              {searchQuery ? "No matching conversations." : "No conversations yet."}
            </div>
          ) : (
            filteredConversations.map((conv) => (
              <div
                key={conv.id}
                className={`conv-row ${activeId === conv.id ? "conv-row--active" : ""}`}
              >
                <button
                  type="button"
                  className="conv-open"
                  onClick={() => void openConversation(conv.id)}
                  disabled={sending}
                >
                  <span className="conv-title">{conv.title}</span>
                  <span className="conv-date">
                    {new Date(conv.updated_at).toLocaleDateString(undefined, {
                      month: "short",
                      day: "numeric",
                    })}
                  </span>
                </button>
                <button
                  type="button"
                  className="conv-del"
                  onClick={() => void removeConversation(conv.id)}
                  disabled={sending}
                  aria-label={`Delete ${conv.title}`}
                  title="Delete conversation"
                >
                  <IconTrash size={13} />
                </button>
              </div>
            ))
          )}
        </div>
      </aside>

      <section className="chat-main">
        <AsciiBackdrop theme={theme} subtle={hasMessages} />
        <div className={`chat-scroll ${!hasMessages ? "chat-scroll--empty" : ""}`}>
          <div className="chat-inner">
            <button
              type="button"
              className="btn btn-sm mobile-toggle"
              onClick={() => setSidebarOpen((v) => !v)}
              style={{ alignSelf: "flex-start" }}
            >
              {sidebarOpen ? <IconX size={14} /> : <IconMenu size={14} />}
              History
            </button>

            {error && (
              <div className="alert alert-error" role="alert">
                <span>{error}</span>
                <button
                  type="button"
                  className="btn btn-icon btn-ghost"
                  onClick={() => setError(null)}
                  aria-label="Dismiss error"
                >
                  <IconX size={14} />
                </button>
              </div>
            )}

            {!hasMessages && (
              <div className="empty-state">
                <div className="orb-pedestal mobile-only-orb">
                  <AIAssistantOrb
                    state={orb.state}
                    size={128}
                    variant="suit"
                    surfaceTheme={theme}
                    progress={orb.progress}
                    statusLabel={orb.statusLabel}
                    statusDetail={orb.statusDetail}
                    showStatusPill={orb.state !== "idle" || orb.progress !== null}
                    onPoke={() => orb.setState("completed")}
                  />
                </div>

                <h1 className="hero-title">Ask the KLH handbook.</h1>
              </div>
            )}

            {messages.map((message, index) => {
              const msgKey = String(message.id);
              const isLast =
                message.role === "assistant" && index === messages.length - 1;
              const sources = message.sources ?? [];
              const showSources = Boolean(openSourcesFor[msgKey]);

              if (message.role === "user") {
                return (
                  <div key={msgKey} className="msg-block">
                    <div className="msg-user">{message.content}</div>
                  </div>
                );
              }

              return (
                <div key={msgKey} className="msg-block">
                  <article className="msg-assistant">
                    <div className="msg-assistant-head">
                      <span className="msg-assistant-id">
                        <AIAssistantOrb
                          state={isLast && sending ? orb.state : "idle"}
                          size={24}
                          variant="suit"
                          surfaceTheme={theme}
                          progress={isLast && sending ? orb.progress : null}
                          interactive={false}
                          showShadow={false}
                        />
                        KLH AI
                      </span>
                      <span className="msg-assistant-meta">
                        {sources.length > 0 && <span>{sources.length} sources</span>}
                        {message.content && (
                          <button
                            type="button"
                            className="btn btn-icon btn-ghost"
                            onClick={() => void copyMessage(msgKey, message.content)}
                            title="Copy answer"
                            aria-label="Copy answer"
                            style={{ width: 24, height: 24 }}
                          >
                            {copiedId === msgKey ? (
                              <IconCheck size={12} />
                            ) : (
                              <IconCopy size={12} />
                            )}
                          </button>
                        )}
                      </span>
                    </div>

                    <div className="msg-assistant-body">
                      {message.content ? (
                        <MessageContent
                          text={message.content}
                          onCitationClick={(page) => handleCitation(msgKey, page)}
                        />
                      ) : (
                        <span style={{ fontSize: 13, color: "var(--ink-3)" }}>
                          {isLast && sending ? orb.statusLabel : ""}
                        </span>
                      )}
                    </div>

                    {sources.length > 0 && (
                      <div className="sources-bar">
                        <button
                          type="button"
                          className="sources-toggle"
                          onClick={() =>
                            setOpenSourcesFor((prev) => ({
                              ...prev,
                              [msgKey]: !prev[msgKey],
                            }))
                          }
                        >
                          <span>
                            {showSources ? "Hide sources" : "Show sources"} ({sources.length})
                          </span>
                          {showSources ? (
                            <IconChevronDown size={13} />
                          ) : (
                            <IconChevronRight size={13} />
                          )}
                        </button>

                        {showSources && (
                          <div className="sources-grid">
                            {sources.map((src, sIdx) => {
                              const hl =
                                highlightedSource?.msgKey === msgKey &&
                                highlightedSource.page === src.page;
                              return (
                                <div
                                  key={`${msgKey}-s-${sIdx}`}
                                  className={`source-cell ${hl ? "source-cell--hl" : ""}`}
                                >
                                  <div className="source-top">
                                    <span className="source-page">p. {src.page}</span>
                                    {src.section && (
                                      <span className="source-sec">{src.section}</span>
                                    )}
                                  </div>
                                  {src.snippet && (
                                    <div className="source-snip">{src.snippet}</div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}
                  </article>
                </div>
              );
            })}

            <div ref={bottomRef} />
          </div>
        </div>

        <div className="composer-dock">
          <form
            className="composer-box"
            onSubmit={(event) => {
              event.preventDefault();
              void send();
            }}
          >
            <textarea
              ref={textareaRef}
              className="composer-input"
              value={input}
              rows={1}
              placeholder="Ask a question about the handbook…"
              disabled={sending}
              aria-label="Your question"
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void send();
                }
              }}
            />

            <div className="composer-bar">
              <span className="composer-hint">
                Enter to send · Shift+Enter for a new line
              </span>
              <div className="composer-actions">
                <button
                  type="submit"
                  className="btn btn-icon btn-primary"
                  disabled={sending || !input.trim()}
                  title="Send question"
                  aria-label="Send question"
                >
                  <IconArrowUp size={15} />
                </button>
              </div>
            </div>
          </form>
        </div>
      </section>

      {/* Cursor-following mascot */}
      <CursorBlobPet
        state={orb.state}
        progress={orb.progress}
        statusLabel={orb.statusLabel}
        surfaceTheme={theme}
        size={82}
        enabled
        onWake={() => orb.setState("idle")}
        onSleep={() => orb.setState("sleeping")}
      />
    </div>
  );
}
