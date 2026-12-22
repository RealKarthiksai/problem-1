"""Human-in-the-loop KLH New ERP session router.

Security & safety guarantees:
- The CAPTCHA image is NEVER analyzed by OCR, vision AI, or any automated solver.
  It is forwarded verbatim as base64 PNG to the user, who reads and types it themselves.
- Credentials are never logged, never saved to the database, and never sent to any LLM.
- Each login session is isolated by `session_id` so two tabs never kill each other's browser.
- The headless Chromium browser closes immediately after reading the relevant pages.
- Extracted page text is held strictly in process memory until cleared/re-synced.
"""

from __future__ import annotations

import asyncio
import base64
import logging
import re
import time
import uuid
from datetime import datetime, timezone
from typing import Any
from urllib.parse import urljoin, urlparse

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

router = APIRouter(prefix="/api/erp", tags=["erp"])
logger = logging.getLogger("klh.erp")

ERP_BASE_URL = "https://newerp.kluniversity.in/"
ERP_HOST = urlparse(ERP_BASE_URL).netloc
SESSION_TTL_SECONDS = 300.0  # clean up abandoned login browsers after 5 minutes
MAX_ACTIVE_SESSIONS = 4

RELEVANT_KEYWORDS = (
    "attendance",
    "timetable",
    "time table",
    "time_table",
    "schedule",
    "period",
    "course",
    "academic",
    "marks",
    "grade",
    "cgpa",
    "sgpa",
    "result",
    "exam",
    "hall",
    "fee",
    "profile",
    "student",
    "calendar",
    "counsell",
)
SKIP_KEYWORDS = ("logout", "signout", "sign out", "delete", "pay now", "payment", "change password")

_erp_sessions: dict[str, dict[str, Any]] = {}
_erp_snapshot: dict[str, Any] = {
    "connected": False,
    "pages": [],       # list[{"title": str, "url": str, "text": str}]
    "synced_at": None,
}


def get_erp_context_text(max_chars: int = 18000) -> str:
    """Return formatted personal ERP snapshot text for chat prompts, or empty string."""
    if not _erp_snapshot["connected"] or not _erp_snapshot["pages"]:
        return ""
    blocks: list[str] = []
    used = 0
    for item in _erp_snapshot["pages"]:
        header = f"[ERP Page: {item['title']} | URL: {item['url']}]"
        body = (item["text"] or "").strip()
        if not body:
            continue
        remaining = max_chars - used - len(header) - 4
        if remaining <= 120:
            break
        snippet = body[:remaining]
        blocks.append(f"{header}\n{snippet}")
        used += len(header) + len(snippet) + 4
    return "\n\n".join(blocks)


def _clean_text(text: str, limit: int = 4000) -> str:
    lines = [re.sub(r"\s+", " ", ln).strip() for ln in (text or "").splitlines()]
    lines = [ln for ln in lines if ln]
    joined = "\n".join(lines)
    return joined[:limit]


async def _close_session(session_id: str) -> None:
    ctx = _erp_sessions.pop(session_id, None)
    if not ctx:
        return
    for key, method in (("context", "close"), ("browser", "close"), ("playwright", "stop")):
        obj = ctx.get(key)
        ctx[key] = None
        if obj is not None:
            try:
                await getattr(obj, method)()
            except Exception:
                pass


async def _prune_stale_sessions() -> None:
    now = time.monotonic()
    expired = [
        sid for sid, ctx in _erp_sessions.items()
        if now - float(ctx.get("created_at", now)) > SESSION_TTL_SECONDS
    ]
    for sid in expired:
        await _close_session(sid)
    # Keep memory bounded
    while len(_erp_sessions) >= MAX_ACTIVE_SESSIONS:
        oldest_sid = min(_erp_sessions, key=lambda s: float(_erp_sessions[s].get("created_at", 0)))
        await _close_session(oldest_sid)


async def _capture_captcha_b64(page) -> str:
    """Screenshot ONLY the raw ERP CAPTCHA image element so the human user can read it."""
    locator = page.locator("#loginFormCaptcha-image")
    try:
        await locator.wait_for(state="visible", timeout=10000)
        png_bytes = await locator.screenshot(type="png")
    except Exception:
        form_loc = page.locator("#login-form")
        png_bytes = await form_loc.screenshot(type="png")
    return base64.b64encode(png_bytes).decode("ascii")


async def _is_login_form_visible(page) -> bool:
    try:
        return await page.locator("#loginFormCaptcha").is_visible(timeout=1500)
    except Exception:
        return False


async def _extract_login_error(page) -> str | None:
    try:
        texts = await page.locator(".help-block, .invalid-feedback, .alert-danger").all_inner_texts()
        cleaned = [re.sub(r"\s+", " ", t).strip() for t in texts if t and t.strip()]
        return cleaned[0][:220] if cleaned else None
    except Exception:
        return None


async def _read_relevant_erp_pages(page, max_pages: int = 8) -> list[dict[str, str]]:
    """After authenticated login, read dashboard + top relevant academic pages (read-only)."""
    visited: set[str] = set()
    results: list[dict[str, str]] = []

    async def capture_current(fallback_title: str) -> None:
        url = page.url
        if url in visited:
            return
        visited.add(url)
        try:
            title = (await page.title()).strip() or fallback_title
        except Exception:
            title = fallback_title
        try:
            raw_text = await page.evaluate("() => document.body ? document.body.innerText : ''")
        except Exception:
            raw_text = ""
        text = _clean_text(raw_text, limit=3500)
        if text:
            results.append({"title": title, "url": url, "text": text})

    await asyncio.sleep(0.8)
    await capture_current("ERP Dashboard")

    try:
        raw_links: list[dict[str, str]] = await page.evaluate(
            """() => Array.from(document.querySelectorAll('a[href]')).map(a => ({
                text: (a.innerText || a.getAttribute('title') || '').trim(),
                href: a.getAttribute('href') || ''
            }))"""
        )
    except Exception:
        raw_links = []

    candidates: list[tuple[int, str, str]] = []
    seen_hrefs: set[str] = set()
    for link in raw_links:
        href = (link.get("href") or "").strip()
        label = re.sub(r"\s+", " ", (link.get("text") or "").strip())
        if not href or href.startswith(("#", "javascript:", "mailto:")):
            continue
        full_url = urljoin(page.url, href)
        parsed = urlparse(full_url)
        if parsed.netloc != ERP_HOST or full_url in visited or full_url in seen_hrefs:
            continue
        haystack = f"{label} {href}".lower()
        if any(skip in haystack for skip in SKIP_KEYWORDS):
            continue
        if "site/login" in haystack or "site%2flogin" in haystack:
            continue
        score = sum(1 for kw in RELEVANT_KEYWORDS if kw in haystack)
        if score <= 0:
            continue
        if "attendance" in haystack:
            score += 4
        if "timetable" in haystack or "time table" in haystack or "schedule" in haystack:
            score += 4
        seen_hrefs.add(full_url)
        candidates.append((score, label or parsed.path, full_url))

    candidates.sort(key=lambda item: item[0], reverse=True)

    for _score, label, target_url in candidates[: max_pages - 1]:
        try:
            await page.goto(target_url, wait_until="domcontentloaded", timeout=15000)
            await asyncio.sleep(0.5)
            if await _is_login_form_visible(page):
                break
            await capture_current(label)
        except Exception as exc:
            logger.debug("Skipping ERP page %s: %s", target_url, exc)
            continue

    return results


class ErpStartRequest(BaseModel):
    username: str = Field(default="", max_length=120)
    password: str = Field(default="", max_length=200)


class ErpSessionRequest(BaseModel):
    session_id: str = Field(min_length=4, max_length=64)


class ErpSubmitRequest(BaseModel):
    session_id: str = Field(min_length=4, max_length=64)
    username: str = Field(min_length=1, max_length=120)
    password: str = Field(min_length=1, max_length=200)
    captcha: str = Field(min_length=1, max_length=40)
    mfa_code: str = Field(default="", max_length=20)


@router.get("/status")
async def erp_status() -> dict[str, Any]:
    return {
        "connected": bool(_erp_snapshot["connected"]),
        "pages_read": [p["title"] for p in _erp_snapshot["pages"]],
        "page_count": len(_erp_snapshot["pages"]),
        "synced_at": _erp_snapshot["synced_at"],
        "login_open": len(_erp_sessions) > 0,
    }


@router.post("/start")
async def erp_start(payload: ErpStartRequest | None = None) -> dict[str, Any]:
    try:
        from playwright.async_api import async_playwright
    except ImportError as exc:
        raise HTTPException(
            status_code=501,
            detail="Playwright is only available on the local backend environment.",
        ) from exc

    await _prune_stale_sessions()
    pw = await async_playwright().start()
    try:
        browser = await pw.chromium.launch(headless=True)
        context = await browser.new_context(viewport={"width": 1280, "height": 840})
        page = await context.new_page()
        await page.goto(ERP_BASE_URL, wait_until="domcontentloaded", timeout=25000)

        await page.locator("#loginFormCaptcha-image").wait_for(state="visible", timeout=15000)
        await asyncio.sleep(0.35)

        if payload and payload.username.strip():
            await page.locator("#loginFormUserNameID").fill(payload.username.strip())
        if payload and payload.password:
            await page.locator("#loginFormPasswordID").fill(payload.password)

        captcha_b64 = await _capture_captcha_b64(page)
        session_id = uuid.uuid4().hex[:16]

        _erp_sessions[session_id] = {
            "playwright": pw,
            "browser": browser,
            "context": context,
            "page": page,
            "lock": asyncio.Lock(),
            "created_at": time.monotonic(),
        }

        mfa_visible = False
        try:
            mfa_visible = await page.locator("#loginFormQRCodeID").is_visible(timeout=400)
        except Exception:
            pass

        return {
            "status": "awaiting_captcha",
            "session_id": session_id,
            "captcha_image_b64": captcha_b64,
            "mfa_required": mfa_visible,
        }
    except Exception as exc:
        await pw.stop()
        raise HTTPException(
            status_code=502,
            detail=f"Could not open KLH ERP login page: {exc}",
        ) from exc


@router.post("/refresh")
async def erp_refresh(payload: ErpSessionRequest) -> dict[str, Any]:
    ctx = _erp_sessions.get(payload.session_id)
    if not ctx:
        raise HTTPException(status_code=404, detail="ERP login session expired. Please reopen.")
    async with ctx["lock"]:
        page = ctx["page"]
        try:
            await page.locator("#loginFormCaptcha-image").click(timeout=5000)
            await asyncio.sleep(0.75)
            captcha_b64 = await _capture_captcha_b64(page)
            ctx["created_at"] = time.monotonic()
            return {
                "status": "awaiting_captcha",
                "session_id": payload.session_id,
                "captcha_image_b64": captcha_b64,
            }
        except Exception as exc:
            raise HTTPException(status_code=502, detail=f"Could not refresh CAPTCHA: {exc}") from exc


@router.post("/submit")
async def erp_submit(payload: ErpSubmitRequest) -> dict[str, Any]:
    ctx = _erp_sessions.get(payload.session_id)
    if not ctx:
        raise HTTPException(status_code=404, detail="ERP login session expired. Please reopen.")

    async with ctx["lock"]:
        page = ctx["page"]
        try:
            await page.locator("#loginFormUserNameID").fill(payload.username.strip())
            await page.locator("#loginFormPasswordID").fill(payload.password)
            await page.locator("#loginFormCaptcha").fill(payload.captcha.strip())

            mfa_loc = page.locator("#loginFormQRCodeID")
            try:
                if await mfa_loc.is_visible(timeout=400) and payload.mfa_code.strip():
                    await mfa_loc.fill(payload.mfa_code.strip())
            except Exception:
                pass

            await page.locator('button[name="login-button"]').click(timeout=8000)
            try:
                await page.wait_for_load_state("networkidle", timeout=9000)
            except Exception:
                await asyncio.sleep(2.0)

            still_login = await _is_login_form_visible(page)
            if still_login:
                err_msg = (
                    await _extract_login_error(page)
                    or "Login failed — please check the code and credentials."
                )
                mfa_visible = False
                try:
                    mfa_visible = await mfa_loc.is_visible(timeout=400)
                except Exception:
                    pass
                captcha_b64 = await _capture_captcha_b64(page)
                ctx["created_at"] = time.monotonic()
                return {
                    "status": "awaiting_captcha",
                    "session_id": payload.session_id,
                    "error": err_msg,
                    "captcha_image_b64": captcha_b64,
                    "mfa_required": mfa_visible,
                }

            pages = await _read_relevant_erp_pages(page, max_pages=8)
            synced_at = datetime.now(timezone.utc).isoformat()
            _erp_snapshot.update(connected=True, pages=pages, synced_at=synced_at)

            await _close_session(payload.session_id)
            return {
                "status": "connected",
                "pages_read": [p["title"] for p in pages],
                "page_count": len(pages),
                "synced_at": synced_at,
            }
        except HTTPException:
            raise
        except Exception as exc:
            await _close_session(payload.session_id)
            raise HTTPException(
                status_code=502,
                detail=f"ERP sign-in failed unexpectedly: {exc}",
            ) from exc


@router.delete("/session")
async def erp_disconnect() -> dict[str, Any]:
    for sid in list(_erp_sessions.keys()):
        await _close_session(sid)
    _erp_snapshot.update(connected=False, pages=[], synced_at=None)
    return {"status": "disconnected"}
