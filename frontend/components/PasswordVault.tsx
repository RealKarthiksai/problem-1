"use client";

import { useEffect, useState } from "react";

import {
  IconCheck,
  IconCopy,
  IconExternalLink,
  IconEye,
  IconEyeOff,
  IconPlus,
  IconTrash,
} from "@/components/Icons";

export type VaultEntry = {
  id: string;
  label: string;
  url: string;
  username: string;
  password: string;
};

const STORAGE_KEY = "klh-password-vault-v1";
export const KLH_ERP_URL = "https://newerp.kluniversity.in/";

const DEFAULT_ENTRIES: VaultEntry[] = [
  {
    id: "klh-newerp",
    label: "KLH New ERP",
    url: KLH_ERP_URL,
    username: "",
    password: "",
  },
];

function loadEntries(): VaultEntry[] {
  if (typeof window === "undefined") return DEFAULT_ENTRIES;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_ENTRIES;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return DEFAULT_ENTRIES;
    return parsed as VaultEntry[];
  } catch {
    return DEFAULT_ENTRIES;
  }
}

interface PasswordVaultProps {
  onCountChange?: (filledCount: number) => void;
}

/**
 * Browser-local Passwords compartment inside the chat sidebar.
 * Pre-configured for https://newerp.kluniversity.in/ — credentials stay strictly
 * in this browser's localStorage and are never transmitted to AI models or chat APIs.
 */
export function PasswordVault({ onCountChange }: PasswordVaultProps) {
  const [entries, setEntries] = useState<VaultEntry[]>(DEFAULT_ENTRIES);
  const [hydrated, setHydrated] = useState(false);
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);

  useEffect(() => {
    const loaded = loadEntries();
    setEntries(loaded);
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
    } catch {
      // ignore storage quota errors
    }
    const filled = entries.filter((e) => e.username.trim() || e.password.trim()).length;
    onCountChange?.(filled);
  }, [entries, hydrated, onCountChange]);

  const updateField = (id: string, field: keyof VaultEntry, value: string) => {
    setEntries((prev) =>
      prev.map((entry) => (entry.id === id ? { ...entry, [field]: value } : entry)),
    );
  };

  const addEntry = () => {
    const id = `vault-${Date.now()}`;
    setEntries((prev) => [
      ...prev,
      { id, label: "New Portal", url: "https://", username: "", password: "" },
    ]);
  };

  const removeEntry = (id: string) => {
    if (id === "klh-newerp") {
      // Keep the primary ERP card, just clear its credentials
      setEntries((prev) =>
        prev.map((e) => (e.id === id ? { ...e, username: "", password: "" } : e)),
      );
      return;
    }
    setEntries((prev) => prev.filter((e) => e.id !== id));
  };

  const markSaved = (id: string) => {
    setSavedId(id);
    window.setTimeout(() => setSavedId((prev) => (prev === id ? null : prev)), 1400);
  };

  const copyValue = async (key: string, value: string) => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1400);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="vault-panel" role="region" aria-label="Passwords vault">
      <div className="vault-header">
        <span className="sb-section-label" style={{ padding: 0 }}>
          Passwords
        </span>
        <button
          type="button"
          className="vault-add-btn"
          onClick={addEntry}
          title="Add credential"
          aria-label="Add password entry"
        >
          <IconPlus size={13} />
          Add
        </button>
      </div>

      <p className="vault-note">
        Saved locally in this browser only. Never sent to chat or AI models.
      </p>

      <div className="vault-list">
        {entries.map((entry) => {
          const isShown = Boolean(revealed[entry.id]);
          const isErp = entry.id === "klh-newerp";
          const safeHref = /^https?:\/\//i.test(entry.url) ? entry.url : "";

          return (
            <div key={entry.id} className="vault-card">
              <div className="vault-card-top">
                {isErp ? (
                  <span className="vault-card-title">{entry.label}</span>
                ) : (
                  <input
                    type="text"
                    className="vault-title-input"
                    value={entry.label}
                    onChange={(e) => updateField(entry.id, "label", e.target.value)}
                    aria-label="Portal name"
                  />
                )}
                <div className="vault-card-actions">
                  {safeHref && (
                    <a
                      href={safeHref}
                      target="_blank"
                      rel="noreferrer"
                      className="vault-mini-btn"
                      title={`Open ${entry.url}`}
                      aria-label={`Open ${entry.label}`}
                    >
                      <IconExternalLink size={12} />
                    </a>
                  )}
                  <button
                    type="button"
                    className="vault-mini-btn vault-mini-btn--danger"
                    onClick={() => removeEntry(entry.id)}
                    title={isErp ? "Clear ERP credentials" : "Delete entry"}
                    aria-label={isErp ? "Clear ERP credentials" : `Delete ${entry.label}`}
                  >
                    <IconTrash size={12} />
                  </button>
                </div>
              </div>

              {!isErp ? (
                <input
                  type="url"
                  className="vault-input vault-input--url"
                  placeholder="https://portal.example.com"
                  value={entry.url}
                  onChange={(e) => updateField(entry.id, "url", e.target.value)}
                  aria-label="Portal URL"
                />
              ) : (
                <a
                  href={KLH_ERP_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="vault-erp-link"
                >
                  newerp.kluniversity.in
                </a>
              )}

              <div className="vault-field">
                <input
                  type="text"
                  className="vault-input"
                  placeholder="Roll No / Username"
                  value={entry.username}
                  onChange={(e) => updateField(entry.id, "username", e.target.value)}
                  autoComplete="off"
                  spellCheck={false}
                  aria-label={`${entry.label} username`}
                />
                <button
                  type="button"
                  className="vault-mini-btn"
                  onClick={() => void copyValue(`${entry.id}-u`, entry.username)}
                  disabled={!entry.username}
                  title="Copy username"
                  aria-label="Copy username"
                >
                  {copiedKey === `${entry.id}-u` ? (
                    <IconCheck size={12} />
                  ) : (
                    <IconCopy size={12} />
                  )}
                </button>
              </div>

              <div className="vault-field">
                <input
                  type={isShown ? "text" : "password"}
                  className="vault-input"
                  placeholder="Password"
                  value={entry.password}
                  onChange={(e) => updateField(entry.id, "password", e.target.value)}
                  autoComplete="new-password"
                  aria-label={`${entry.label} password`}
                />
                <button
                  type="button"
                  className="vault-mini-btn"
                  onClick={() =>
                    setRevealed((prev) => ({ ...prev, [entry.id]: !prev[entry.id] }))
                  }
                  title={isShown ? "Hide password" : "Show password"}
                  aria-label={isShown ? "Hide password" : "Show password"}
                >
                  {isShown ? <IconEyeOff size={12} /> : <IconEye size={12} />}
                </button>
                <button
                  type="button"
                  className="vault-mini-btn"
                  onClick={() => void copyValue(`${entry.id}-p`, entry.password)}
                  disabled={!entry.password}
                  title="Copy password"
                  aria-label="Copy password"
                >
                  {copiedKey === `${entry.id}-p` ? (
                    <IconCheck size={12} />
                  ) : (
                    <IconCopy size={12} />
                  )}
                </button>
              </div>

              <button
                type="button"
                className="vault-save-btn"
                onClick={() => markSaved(entry.id)}
              >
                {savedId === entry.id ? (
                  <>
                    <IconCheck size={12} /> Saved locally
                  </>
                ) : (
                  "Save"
                )}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
