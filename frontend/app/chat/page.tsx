"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { AsciiBackdrop } from "@/components/AsciiBackdrop";
import { AIAssistantOrb, CursorBlobPet, useOrbController } from "@/components/ai-orb";
import {
  IconArrowUp,
  IconCheck,
  IconChevronDown,
  IconChevronRight,
  IconCopy,
  IconFileText,
  IconLock,
  IconMenu,
  IconMoon,
  IconPanelLeft,
  IconSearch,
  IconSquarePen,
  IconSun,
  IconTrash,
  IconX,
} from "@/components/Icons";
import { ErpLoginWidget } from "@/components/ErpLoginWidget";
import { MessageContent } from "@/components/MessageContent";
import { PasswordVault } from "@/components/PasswordVault";
import { useAppTheme } from "@/components/ThemeProvider";
import { api, streamChat, type Conversation, type ErpStatus, type Source } from "@/lib/api";

const PERSONAL_ERP_QUERY_RE =
  /\b(my|mine)\s+(attendance|timetable|time\s*table|schedule|next\s+period|period|class|classes|marks|grades?|cgpa|sgpa|results?|hall\s*ticket|fees?|due|dues|courses?|backlogs?|credits?|profile|mentor)\b|\bnext\s+period\b/i;

type UiMessage = {
  id: number | string;
  role: "user" | "assistant";
  content: string;
  sources?: Source[] | null;
};

export default function ChatPage() {
  const { theme, toggleTheme } = useAppTheme();
  const orb = useOrbController({
    initialState: "idle",
    completedReturnMs: 2600,
    inactivitySleepMs: 60000,
  });

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [vaultOpen, setVaultOpen] = useState(false);
  const [vaultCount, setVaultCount] = useState(0);
  const [erpStatus, setErpStatus] = useState<ErpStatus | null>(null);
  const [erpModalOpen, setErpModalOpen] = useState(false);
  const [pendingErpQuestion, setPendingErpQuestion] = useState<string | null>(null);
  const [workspaceOpen, setWorkspaceOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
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
  const searchInputRef = useRef<HTMLInputElement>(null);

  const refreshConversations = useCallback(async () => {
    try {
      setConversations(await api.listConversations());
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    void refreshConversations();
    api
      .erpStatus()
      .then(setErpStatus)
      .catch(() => setErpStatus(null));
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

  const send = async (overrideText?: string, skipErpPrompt = false) => {
    const text = (overrideText ?? input).trim();
    if (!text || sending) return;

    // Auto-open compact inline ERP login modal when asking for personal data while disconnected
    if (!skipErpPrompt && PERSONAL_ERP_QUERY_RE.test(text)) {
      // Re-check live: the backend keeps the ERP snapshot in memory only, so a
      // restart drops it while this page still shows the old "synced" badge.
      const live = await api.erpStatus().catch(() => null);
      setErpStatus(live);
      if (!live?.connected) {
        setPendingErpQuestion(text);
        setErpModalOpen(true);
        return;
      }
    }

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

  const toggleSearch = () => {
    setSearchOpen((prev) => {
      const next = !prev;
      if (next) {
        window.setTimeout(() => searchInputRef.current?.focus(), 20);
      } else {
        setSearchQuery("");
      }
      return next;
    });
  };

  const askHandbookTip = () => {
    setSidebarOpen(false);
    setInput("Summarize the attendance, grading, and promotion rules from the handbook.");
    window.setTimeout(() => textareaRef.current?.focus(), 20);
  };

  const hasMessages = messages.length > 0;

  return (
    <div className={`chat-shell ${sidebarCollapsed ? "chat-shell--collapsed" : ""}`}>
      <AsciiBackdrop theme={theme} subtle={hasMessages} />
      <aside
        className={`chat-sidebar ${sidebarOpen ? "chat-sidebar--open" : ""}`}
        aria-label="Conversation history"
      >
        {/* Top brand bar: logo on left, search + collapse on right */}
        <div className="sb-topbar">
          <Link href="/chat" className="sb-brand" onClick={newChat} aria-label="KLH Handbook AI home">
            <img
              src="/klh-mark-light.png"
              alt="KLH University"
              width={64}
              height={19}
              className="brand-logo-img brand-logo-light"
            />
            <img
              src="/klh-mark-dark.png"
              alt="KLH University"
              width={64}
              height={19}
              className="brand-logo-img brand-logo-dark"
              aria-hidden="true"
            />
          </Link>
          <div className="sb-topbar-actions">
            <button
              type="button"
              className={`sb-icon-btn ${searchOpen ? "sb-icon-btn--active" : ""}`}
              onClick={toggleSearch}
              title="Search chats"
              aria-label="Search chats"
              aria-pressed={searchOpen}
            >
              <IconSearch size={17} />
            </button>
            <button
              type="button"
              className="sb-icon-btn sb-collapse-btn"
              onClick={() => setSidebarCollapsed(true)}
              title="Collapse sidebar"
              aria-label="Collapse sidebar"
            >
              <IconPanelLeft size={17} />
            </button>
            <button
              type="button"
              className="sb-icon-btn sb-close-mobile"
              onClick={() => setSidebarOpen(false)}
              title="Close sidebar"
              aria-label="Close sidebar"
            >
              <IconX size={17} />
            </button>
          </div>
        </div>

        {/* Inline search input (shown when search icon is toggled) */}
        {searchOpen && (
          <div className="sb-search-wrap">
            <div className="sidebar-search-wrap">
              <span className="sidebar-search-icon">
                <IconSearch size={14} />
              </span>
              <input
                ref={searchInputRef}
                type="search"
                className="sidebar-search"
                placeholder="Search chats…"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="Search conversations"
              />
            </div>
          </div>
        )}

        {/* Primary Menu (kept minimal: New chat + Handbook) */}
        <nav className="sb-menu" aria-label="Sidebar menu">
          <button
            type="button"
            className={`sb-menu-item sb-menu-item--new ${activeId === null && !searchOpen ? "sb-menu-item--active" : ""}`}
            onClick={newChat}
            disabled={sending}
          >
            <IconSquarePen size={16} />
            <span className="sb-menu-text">New chat</span>
          </button>

          <button
            type="button"
            className="sb-menu-item"
            onClick={askHandbookTip}
            disabled={sending}
          >
            <IconFileText size={16} />
            <span className="sb-menu-text">Handbook</span>
          </button>

          <button
            type="button"
            className={`sb-menu-item ${vaultOpen ? "sb-menu-item--active" : ""}`}
            onClick={() => setVaultOpen((v) => !v)}
            aria-expanded={vaultOpen}
          >
            <IconLock size={16} />
            <span className="sb-menu-text">Passwords</span>
            {vaultCount > 0 && <span className="sb-count-badge">{vaultCount}</span>}
          </button>
        </nav>

        {/* Scrollable compartment: Recents OR Passwords Vault */}
        <div className="sb-scroll">
          {vaultOpen ? (
            <PasswordVault onCountChange={setVaultCount} />
          ) : (
            <>
              <div className="sb-section-label">Recents</div>
              <div className="conv-list">
                {filteredConversations.length === 0 ? (
                  <div className="sb-empty">
                    {searchQuery ? "No matching chats." : "No chats yet."}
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
            </>
          )}
        </div>

        {/* Bottom bar: KLH Handbook identity + theme toggle */}
        <div className="sb-footer">
          {workspaceOpen && (
            <div className="sb-ws-popover" role="region" aria-label="Workspace details">
              <div className="sb-ws-meta-row">
                <span>Source</span>
                <span className="mono">Academic PDF</span>
              </div>
              <div className="sb-ws-meta-row">
                <span>Citations</span>
                <span className="mono">Page-linked</span>
              </div>
              <div className="sb-ws-meta-row">
                <span>Chats</span>
                <span className="mono">{conversations.length}</span>
              </div>
            </div>
          )}

          <div className="sb-footer-row">
            <button
              type="button"
              className="sb-workspace"
              onClick={() => setWorkspaceOpen((v) => !v)}
              aria-expanded={workspaceOpen}
            >
              <span className="sb-avatar" aria-hidden="true">KL</span>
              <span className="sb-ws-info">
                <span className="sb-ws-name">KLH Handbook</span>
                <span className="sb-ws-sub">B.Tech AI &amp; DS · Y25</span>
              </span>
            </button>
          </div>
        </div>
      </aside>

      {sidebarOpen && (
        <div
          className="sb-backdrop"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      <section className="chat-main">
        {/* Top-right compact theme switch */}
        <button
          type="button"
          className={`theme-toggle ${theme === "dark" ? "theme-toggle--dark" : ""}`}
          onClick={toggleTheme}
          role="switch"
          aria-checked={theme === "dark"}
          aria-label={theme === "light" ? "Switch to dark mode" : "Switch to light mode"}
          title={theme === "light" ? "Switch to dark mode" : "Switch to light mode"}
        >
          <span className="theme-toggle-thumb" aria-hidden="true" />
          <span className="theme-toggle-slot theme-toggle-sun" aria-hidden="true">
            <IconSun size={13} />
          </span>
          <span className="theme-toggle-slot theme-toggle-moon" aria-hidden="true">
            <IconMoon size={13} />
          </span>
        </button>

        {/* Minimal floating top bar when sidebar is collapsed (desktop) or on mobile */}
        <div className={`main-topbar ${sidebarCollapsed ? "main-topbar--show" : ""}`}>
          <button
            type="button"
            className="sb-icon-btn main-expand-btn"
            onClick={() => setSidebarCollapsed(false)}
            title="Expand sidebar"
            aria-label="Expand sidebar"
          >
            <IconPanelLeft size={16} />
          </button>
          <button
            type="button"
            className="sb-icon-btn mobile-toggle"
            onClick={() => setSidebarOpen((v) => !v)}
            title="Open menu"
            aria-label="Open menu"
          >
            <IconMenu size={16} />
          </button>
          <img
            src="/klh-mark-light.png"
            alt="KLH University"
            width={60}
            height={18}
            className="brand-logo-img brand-logo-light main-topbar-logo"
          />
          <img
            src="/klh-mark-dark.png"
            alt="KLH University"
            width={60}
            height={18}
            className="brand-logo-img brand-logo-dark main-topbar-logo"
            aria-hidden="true"
          />
          <span className="main-topbar-title">Handbook AI</span>
        </div>

        <div className={`chat-scroll ${!hasMessages ? "chat-scroll--empty" : ""}`}>
          <div className="chat-inner">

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
              <div className="composer-erp-row">
                {erpStatus?.connected ? (
                  <button
                    type="button"
                    className="erp-pill erp-pill--on"
                    onClick={() => void api.erpDisconnect().then(() => setErpStatus({ connected: false, pages_read: [], page_count: 0, synced_at: null, login_open: false }))}
                    title={`Synced pages: ${erpStatus.pages_read.join(", ")}. Click to disconnect.`}
                  >
                    <span className="dot dot--ok" />
                    ERP synced · {erpStatus.page_count} pages
                  </button>
                ) : (
                  <button
                    type="button"
                    className="erp-pill"
                    onClick={() => {
                      setPendingErpQuestion(null);
                      setErpModalOpen(true);
                    }}
                  >
                    <IconLock size={11} />
                    Connect ERP
                  </button>
                )}
                <span className="composer-hint">
                  Enter to send · Shift+Enter for a new line
                </span>
              </div>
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

      {/* Compact inline human-in-the-loop ERP Login & CAPTCHA modal */}
      <ErpLoginWidget
        open={erpModalOpen}
        pendingQuestion={pendingErpQuestion}
        onClose={() => {
          setErpModalOpen(false);
          setPendingErpQuestion(null);
        }}
        onOrbState={(s) => orb.setState(s)}
        onConnected={(info) => {
          setErpStatus({
            connected: true,
            pages_read: info.pages_read,
            page_count: info.page_count,
            synced_at: info.synced_at,
            login_open: false,
          });
          setErpModalOpen(false);
          const q = pendingErpQuestion;
          setPendingErpQuestion(null);
          if (q) {
            void send(q, true);
          }
        }}
      />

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
