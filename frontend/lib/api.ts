/**
 * Resolves the FastAPI backend base URL at request time:
 * - Server runtime (Vercel Services): uses the injected `BACKEND_URL` binding.
 * - Browser client: uses `NEXT_PUBLIC_API_URL` if set, otherwise same-origin `""`
 *   so `/api/*` requests route directly to the `backend` service via `vercel.json`.
 */
export function getApiUrl(): string {
  const raw =
    typeof window === "undefined"
      ? process.env.BACKEND_URL || process.env.NEXT_PUBLIC_API_URL || "http://localhost:8001"
      : process.env.NEXT_PUBLIC_API_URL ?? "";
  return raw.replace(/\/$/, "");
}

export const API_URL = getApiUrl();

export type Source = {
  page: number;
  section: string | null;
  score: number;
  snippet: string;
};

export type Message = {
  id: number;
  role: "user" | "assistant";
  content: string;
  sources: Source[] | null;
  created_at: string;
};

export type Conversation = {
  id: number;
  title: string;
  created_at: string;
  updated_at: string;
};

export type ConversationDetail = Conversation & { messages: Message[] };

export type Health = {
  status: "ok" | "degraded";
  database: { ok: boolean; error: string | null; documents: number; chunks: number };
  gemini: {
    configured: boolean;
    ok: boolean;
    chat_model: string;
    embedding_model: string;
    embedding_dim: number;
    error: string | null;
  } | null;
};

export type HealthOptions = { ai?: boolean; deep?: boolean };

export type ChatMeta = {
  conversation_id: number;
  user_message_id: number;
  sources: Source[];
};

export type ChatDone = { conversation_id: number; message_id: number };

export type ChatHandlers = {
  onMeta: (meta: ChatMeta) => void;
  onToken: (text: string) => void;
  onDone: (done: ChatDone) => void;
  onError: (error: string) => void;
};

async function errorDetail(response: Response): Promise<string> {
  let detail = `${response.status} ${response.statusText}`;
  try {
    const body = (await response.json()) as { detail?: unknown };
    if (body?.detail) {
      detail = typeof body.detail === "string" ? body.detail : JSON.stringify(body.detail);
    }
  } catch {
    // response was not JSON; keep the status line
  }
  return detail;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const baseUrl = getApiUrl();
  let response: Response;
  try {
    response = await fetch(`${baseUrl}${path}`, { ...init, cache: "no-store" });
  } catch {
    const target = baseUrl || "same-origin /api";
    throw new Error(`Cannot reach the API at ${target}. Is the backend running?`);
  }
  if (!response.ok) {
    throw new Error(await errorDetail(response));
  }
  if (response.status === 204) {
    return undefined as T;
  }
  return (await response.json()) as T;
}

export type ErpStatus = {
  connected: boolean;
  pages_read: string[];
  page_count: number;
  synced_at: string | null;
  login_open: boolean;
};

export type ErpChallengeResponse = {
  status: "awaiting_captcha";
  session_id: string;
  captcha_image_b64: string;
  mfa_required?: boolean;
  error?: string;
};

export type ErpConnectedResponse = {
  status: "connected";
  pages_read: string[];
  page_count: number;
  synced_at: string;
};

export type ErpSubmitResponse = ErpChallengeResponse | ErpConnectedResponse;

export const api = {
  health: ({ ai = true, deep = false }: HealthOptions = {}) => {
    const params = new URLSearchParams();
    if (!ai) params.set("ai", "false");
    if (deep) params.set("deep", "true");
    const query = params.toString();
    return request<Health>(query ? `/api/health?${query}` : "/api/health");
  },
  listConversations: () => request<Conversation[]>("/api/conversations"),
  getConversation: (id: number) => request<ConversationDetail>(`/api/conversations/${id}`),
  deleteConversation: (id: number) =>
    request<void>(`/api/conversations/${id}`, { method: "DELETE" }),
  erpStatus: () => request<ErpStatus>("/api/erp/status"),
  erpStart: (payload?: { username?: string; password?: string }) =>
    request<ErpChallengeResponse>("/api/erp/start", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload ?? {}),
    }),
  erpRefresh: (session_id: string) =>
    request<ErpChallengeResponse>("/api/erp/refresh", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ session_id }),
    }),
  erpSubmit: (payload: {
    session_id: string;
    username: string;
    password: string;
    captcha: string;
    mfa_code?: string;
  }) =>
    request<ErpSubmitResponse>("/api/erp/submit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  erpDisconnect: () =>
    request<{ status: string }>("/api/erp/session", { method: "DELETE" }),
};

/** POST /api/chat and dispatch server-sent events until the stream closes. */
export async function streamChat(
  payload: { conversation_id: number | null; message: string },
  handlers: ChatHandlers,
): Promise<void> {
  const baseUrl = getApiUrl();
  let response: Response;
  try {
    response = await fetch(`${baseUrl}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  } catch {
    const target = baseUrl || "same-origin /api";
    handlers.onError(`Cannot reach the API at ${target}. Is the backend running?`);
    return;
  }

  if (!response.ok || !response.body) {
    handlers.onError(await errorDetail(response));
    return;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  const dispatch = (rawEvent: string) => {
    let event = "message";
    const dataLines: string[] = [];
    for (const line of rawEvent.split("\n")) {
      if (line.startsWith("event:")) {
        event = line.slice(6).trim();
      } else if (line.startsWith("data:")) {
        dataLines.push(line.slice(5).trimStart());
      }
    }
    if (dataLines.length === 0) return;
    let data: unknown;
    try {
      data = JSON.parse(dataLines.join("\n"));
    } catch {
      return;
    }
    if (event === "meta") {
      handlers.onMeta(data as ChatMeta);
    } else if (event === "token") {
      handlers.onToken((data as { text: string }).text);
    } else if (event === "done") {
      handlers.onDone(data as ChatDone);
    } else if (event === "error") {
      handlers.onError((data as { error: string }).error);
    }
  };

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, "\n");
    let boundary = buffer.indexOf("\n\n");
    while (boundary !== -1) {
      dispatch(buffer.slice(0, boundary));
      buffer = buffer.slice(boundary + 2);
      boundary = buffer.indexOf("\n\n");
    }
  }
  buffer += decoder.decode().replace(/\r\n/g, "\n");
  if (buffer.trim()) {
    dispatch(buffer);
  }
}
