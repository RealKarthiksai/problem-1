"use client";

import { useEffect, useRef, useState } from "react";

import { IconEye, IconEyeOff, IconLock, IconX } from "@/components/Icons";
import { api, type ErpConnectedResponse } from "@/lib/api";

const VAULT_KEY = "klh-password-vault-v1";

function readSavedErpCreds(): { username: string; password: string } {
  if (typeof window === "undefined") return { username: "", password: "" };
  try {
    const raw = window.localStorage.getItem(VAULT_KEY);
    if (!raw) return { username: "", password: "" };
    const list = JSON.parse(raw);
    if (!Array.isArray(list)) return { username: "", password: "" };
    const entry = list.find((item: { id?: string }) => item?.id === "klh-newerp");
    return {
      username: typeof entry?.username === "string" ? entry.username : "",
      password: typeof entry?.password === "string" ? entry.password : "",
    };
  } catch {
    return { username: "", password: "" };
  }
}

interface ErpLoginWidgetProps {
  open: boolean;
  pendingQuestion?: string | null;
  onClose: () => void;
  onConnected: (info: ErpConnectedResponse) => void;
  onOrbState?: (state: "searching" | "processing" | "completed" | "error" | "idle") => void;
}

/**
 * Compact inline human-in-the-loop login modal for https://newerp.kluniversity.in/.
 * Displays the raw ERP CAPTCHA image so the user reads and types it themselves,
 * then auto-closes once authenticated and relevant academic pages are read.
 */
export function ErpLoginWidget({
  open,
  pendingQuestion,
  onClose,
  onConnected,
  onOrbState,
}: ErpLoginWidgetProps) {
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [captchaImg, setCaptchaImg] = useState<string | null>(null);
  const [mfaRequired, setMfaRequired] = useState(false);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [captcha, setCaptcha] = useState("");
  const [mfaCode, setMfaCode] = useState("");
  const [showPwd, setShowPwd] = useState(false);
  const [phase, setPhase] = useState<"loading" | "ready" | "submitting">("loading");
  const [error, setError] = useState<string | null>(null);
  const captchaRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;

    let cancelled = false;
    const saved = readSavedErpCreds();
    setUsername(saved.username);
    setPassword(saved.password);
    setCaptcha("");
    setMfaCode("");
    setError(null);
    setSessionId(null);
    setCaptchaImg(null);
    setMfaRequired(false);
    setPhase("loading");
    onOrbState?.("searching");

    api
      .erpStart({ username: saved.username, password: saved.password })
      .then((res) => {
        if (cancelled) return;
        setSessionId(res.session_id);
        setCaptchaImg(res.captcha_image_b64);
        setMfaRequired(Boolean(res.mfa_required));
        setPhase("ready");
        onOrbState?.("idle");
        window.setTimeout(() => captchaRef.current?.focus(), 60);
      })
      .catch((err: Error) => {
        if (cancelled) return;
        setError(err.message);
        setPhase("ready");
        onOrbState?.("error");
      });

    return () => {
      cancelled = true;
    };
  }, [open]);

  if (!open) return null;

  const refreshCaptcha = async () => {
    if (!sessionId || phase === "submitting") return;
    setPhase("loading");
    setError(null);
    try {
      const res = await api.erpRefresh(sessionId);
      setCaptchaImg(res.captcha_image_b64);
      setCaptcha("");
      setPhase("ready");
      window.setTimeout(() => captchaRef.current?.focus(), 40);
    } catch (err) {
      setError((err as Error).message);
      setPhase("ready");
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sessionId || !username.trim() || !password || !captcha.trim() || phase !== "ready") {
      return;
    }
    setPhase("submitting");
    setError(null);
    onOrbState?.("processing");

    try {
      const res = await api.erpSubmit({
        session_id: sessionId,
        username: username.trim(),
        password,
        captcha: captcha.trim(),
        mfa_code: mfaCode.trim(),
      });

      if (res.status === "connected") {
        onOrbState?.("completed");
        onConnected(res);
        return;
      }

      setCaptchaImg(res.captcha_image_b64);
      setMfaRequired(Boolean(res.mfa_required));
      setCaptcha("");
      setError(res.error ?? "Invalid CAPTCHA or credentials — try again.");
      setPhase("ready");
      onOrbState?.("error");
      window.setTimeout(() => captchaRef.current?.focus(), 50);
    } catch (err) {
      setError((err as Error).message);
      setPhase("ready");
      onOrbState?.("error");
    }
  };

  return (
    <div
      className="erp-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="KLH New ERP Sign-In"
      onClick={(e) => {
        if (e.target === e.currentTarget && phase !== "submitting") onClose();
      }}
    >
      <div className="erp-modal">
        <div className="erp-modal-head">
          <div className="erp-modal-title">
            <IconLock size={14} />
            <span>KLH New ERP</span>
            <span className="erp-host-tag">newerp.kluniversity.in</span>
          </div>
          <button
            type="button"
            className="sb-icon-btn"
            onClick={onClose}
            disabled={phase === "submitting"}
            aria-label="Close ERP login"
          >
            <IconX size={15} />
          </button>
        </div>

        <form className="erp-form" onSubmit={handleSubmit}>
          {pendingQuestion && (
            <p className="erp-context-note">
              Enter the code below to sign in and read your ERP data for:
              <span> “{pendingQuestion}”</span>
            </p>
          )}

          {error && (
            <div className="erp-error" role="alert">
              {error}
            </div>
          )}

          <label className="erp-label">
            <span>Roll No / Username</span>
            <input
              type="text"
              className="erp-input"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="e.g. 2510030215"
              autoComplete="username"
              disabled={phase === "submitting"}
              required
            />
          </label>

          <label className="erp-label">
            <span>Password</span>
            <div className="erp-pwd-row">
              <input
                type={showPwd ? "text" : "password"}
                className="erp-input"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="ERP password"
                autoComplete="current-password"
                disabled={phase === "submitting"}
                required
              />
              <button
                type="button"
                className="vault-mini-btn"
                onClick={() => setShowPwd((v) => !v)}
                aria-label={showPwd ? "Hide password" : "Show password"}
              >
                {showPwd ? <IconEyeOff size={13} /> : <IconEye size={13} />}
              </button>
            </div>
          </label>

          <div className="erp-captcha-block">
            <div className="erp-captcha-head">
              <span>Verification code (enter manually)</span>
              <button
                type="button"
                className="vault-add-btn"
                onClick={() => void refreshCaptcha()}
                disabled={!sessionId || phase === "submitting" || phase === "loading"}
              >
                Refresh
              </button>
            </div>

            <div className="erp-captcha-stage">
              {captchaImg ? (
                <img
                  src={`data:image/png;base64,${captchaImg}`}
                  alt="ERP verification code"
                  className="erp-captcha-img"
                />
              ) : (
                <span className="mono erp-captcha-loading">
                  {phase === "loading" ? "Loading ERP login page…" : "No image available"}
                </span>
              )}
            </div>

            <input
              ref={captchaRef}
              type="text"
              className="erp-input erp-captcha-input"
              value={captcha}
              onChange={(e) => setCaptcha(e.target.value)}
              placeholder="Type the characters you see"
              autoComplete="off"
              spellCheck={false}
              disabled={!sessionId || phase !== "ready"}
              required
            />
          </div>

          {mfaRequired && (
            <label className="erp-label">
              <span>MFA Code</span>
              <input
                type="text"
                className="erp-input"
                value={mfaCode}
                onChange={(e) => setMfaCode(e.target.value)}
                placeholder="Enter MFA code"
                autoComplete="one-time-code"
                disabled={phase === "submitting"}
              />
            </label>
          )}

          <div className="erp-actions">
            <span className="erp-hint">
              {phase === "submitting"
                ? "Signing in & reading pages…"
                : "Browser closes automatically after sync"}
            </span>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={!sessionId || !username.trim() || !password || !captcha.trim() || phase !== "ready"}
            >
              {phase === "submitting" ? "Syncing…" : "Sign in & sync"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
