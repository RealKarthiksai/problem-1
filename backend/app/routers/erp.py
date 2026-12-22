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
from datetime import datetime, timedelta, timezone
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
SKIP_KEYWORDS = (
    "logout", "signout", "sign out", "delete", "pay now", "payment", "change password",
    # action / irrelevant pages: never open tests, exams, registrations or forms that submit
    "take_test", "takeexam", "psycometric", "hostelenrollment", "bedregistration",
    "create", "feedback", "registration", "apply", "quiz",
)
IST = timezone(timedelta(hours=5, minutes=30))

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
    # Keep table cells apart ("Mon | 09:00 | AI&DS ...") instead of merging them.
    lines = [
        re.sub(r"\s+", " ", re.sub(r"\t+", " | ", ln)).strip(" |")
        for ln in (text or "").splitlines()
    ]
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


def _current_term() -> tuple[str, list[str]]:
    """Academic year label (e.g. '2026-2027') and semesters to try, most likely first.

    KL's academic year starts in June/July: Jul-Dec is the Odd Sem, Jan-May the Even Sem.
    """
    now = datetime.now(IST)
    start = now.year if now.month >= 6 else now.year - 1
    sems = ["Odd Sem", "Even Sem"] if now.month >= 6 else ["Even Sem", "Odd Sem"]
    return f"{start}-{start + 1}", sems


async def _body_text(page) -> str:
    try:
        return await page.evaluate("() => document.body ? document.body.innerText : ''")
    except Exception:
        return ""


def _strip_menu(text: str, menu_lines: set[str]) -> str:
    """Drop the ERP's side menu / theme picker lines, which repeat on every page."""
    kept = [
        ln for ln in _clean_text(text, limit=200_000).splitlines()
        if ln not in menu_lines and not ln.startswith("»")
    ]
    return "\n".join(kept)


# Pages whose data only appears after choosing Academic Year + Semester and pressing Search.
# (route fragment, title, year <select>, semester <select>, form, AJAX url fragment, result box)
_SEARCH_PAGES: tuple[tuple[str, str, str, str, str, str | None, str | None], ...] = (
    (
        "universitymasteracademictimetableview",
        "My Timetable",
        "#universitymasteracademictimetableview-academicyear",
        "#universitymasteracademictimetableview-semesterid",
        "form:has(#universitymasteracademictimetableview-academicyear)",
        None,
        None,
    ),
    (
        "studentdailyattendance",
        "Attendance Register",
        "#dynamicmodel-academicyear",
        "#dynamicmodel-semesterid",
        "#student-attendance-register",
        "courselist",
        "#get-list",
    ),
)


async def _read_search_page(page, url: str, spec, menu_lines: set[str]) -> str:
    """Fill Academic Year + Semester on a search page, submit, and return the result text."""
    _frag, _title, year_sel, sem_sel, form_sel, ajax_marker, result_sel = spec
    year_label, sems = _current_term()
    best = ""
    for sem in sems:
        await page.goto(url, wait_until="domcontentloaded", timeout=20000)
        if await _is_login_form_visible(page):
            return best
        before = _strip_menu(await _body_text(page), menu_lines)
        try:
            await page.select_option(year_sel, label=year_label, timeout=8000)
            await page.select_option(sem_sel, label=sem, timeout=8000)
        except Exception as exc:
            logger.debug("ERP search form not fillable at %s: %s", url, exc)
            return best
        submit = page.locator(f"{form_sel} button[type=submit]").first
        try:
            if ajax_marker:
                async with page.expect_response(lambda r: ajax_marker in r.url, timeout=25000):
                    await submit.click(timeout=8000)
            else:
                await submit.click(timeout=8000)
        except Exception as exc:
            logger.debug("ERP search submit issue at %s: %s", url, exc)
        try:
            await page.wait_for_load_state("networkidle", timeout=12000)
        except Exception:
            pass
        await asyncio.sleep(0.8)

        raw = ""
        if result_sel:
            try:
                raw = await page.locator(result_sel).first.inner_text(timeout=4000)
            except Exception:
                raw = ""
        if not raw.strip():
            raw = await _body_text(page)
        text = _strip_menu(raw, menu_lines)
        # Remove the form's own text (dropdown option lists) so only results remain.
        form_lines = set(before.splitlines())
        result = "\n".join(ln for ln in text.splitlines() if ln not in form_lines)
        result = f"Academic year {year_label}, {sem}:\n{result}".strip()
        if len(result) > len(best):
            best = result
        if len(result) > 200:  # real data found; no need to try the other semester
            break
    return best[:9000]


async def _read_relevant_erp_pages(page, max_pages: int = 10) -> list[dict[str, str]]:
    """After authenticated login, read dashboard + the student's academic pages (read-only)."""
    results: list[dict[str, str]] = []
    await asyncio.sleep(0.8)

    dashboard_url = page.url
    dashboard_raw = await _body_text(page)
    # Everything up to the welcome line is the side menu; it repeats on every page.
    menu_lines: set[str] = set()
    for ln in _clean_text(dashboard_raw, limit=200_000).splitlines():
        if ln.lower().startswith("welcome"):
            break
        menu_lines.add(ln)
    dash_text = _strip_menu(dashboard_raw, menu_lines)
    if dash_text:
        results.append({"title": "ERP Dashboard", "url": dashboard_url, "text": dash_text[:2000]})

    try:
        raw_links: list[dict[str, str]] = await page.evaluate(
            """() => Array.from(document.querySelectorAll('a[href]')).map(a => ({
                text: (a.innerText || a.getAttribute('title') || '').trim(),
                href: a.getAttribute('href') || ''
            }))"""
        )
    except Exception:
        raw_links = []

    search_targets: dict[str, str] = {}
    candidates: list[tuple[int, str, str]] = []
    seen: set[str] = {dashboard_url}
    for link in raw_links:
        href = (link.get("href") or "").strip()
        label = re.sub(r"\s+", " ", (link.get("text") or "").strip()).lstrip("» ").strip()
        if not href or href.startswith(("#", "javascript:", "mailto:")):
            continue
        full_url = urljoin(page.url, href)
        if urlparse(full_url).netloc != ERP_HOST or full_url in seen:
            continue
        seen.add(full_url)
        haystack = f"{label} {href}".lower()
        if any(skip in haystack for skip in SKIP_KEYWORDS):
            continue
        if "site/login" in haystack or "site%2flogin" in haystack:
            continue
        spec = next((s for s in _SEARCH_PAGES if s[0] in href.lower()), None)
        if spec:
            search_targets.setdefault(spec[0], full_url)
            continue
        score = sum(1 for kw in RELEVANT_KEYWORDS if kw in haystack)
        if score > 0:
            candidates.append((score, label or urlparse(full_url).path, full_url))

    # 1) Timetable and attendance: fill their search forms for the current term.
    for spec in _SEARCH_PAGES:
        url = search_targets.get(spec[0])
        if not url:
            continue
        try:
            text = await _read_search_page(page, url, spec, menu_lines)
            if text:
                results.append({"title": spec[1], "url": url, "text": text})
        except Exception as exc:
            logger.debug("ERP search page %s failed: %s", url, exc)

    # 2) Other plain pages (CGPA, internals, profile, ...), best keyword match first.
    candidates.sort(key=lambda item: item[0], reverse=True)
    for _score, label, target_url in candidates:
        if len(results) >= max_pages:
            break
        try:
            await page.goto(target_url, wait_until="domcontentloaded", timeout=15000)
            await asyncio.sleep(0.5)
            if await _is_login_form_visible(page):
                break
            text = _strip_menu(await _body_text(page), menu_lines)
            if len(text) > 40:
                results.append({"title": label, "url": page.url, "text": text[:3500]})
        except Exception as exc:
            logger.debug("Skipping ERP page %s: %s", target_url, exc)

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


async def _finish_sync(page, session_id: str) -> dict[str, Any]:
    """Logged in: read the relevant pages, store the snapshot, close the browser."""
    pages = await _read_relevant_erp_pages(page, max_pages=10)
    synced_at = datetime.now(timezone.utc).isoformat()
    _erp_snapshot.update(connected=True, pages=pages, synced_at=synced_at)
    await _close_session(session_id)
    return {
        "status": "connected",
        "pages_read": [p["title"] for p in pages],
        "page_count": len(pages),
        "synced_at": synced_at,
    }


@router.post("/submit")
async def erp_submit(payload: ErpSubmitRequest) -> dict[str, Any]:
    ctx = _erp_sessions.get(payload.session_id)
    if not ctx:
        raise HTTPException(status_code=404, detail="ERP login session expired. Please reopen.")

    async with ctx["lock"]:
        page = ctx["page"]
        try:
            # A previous submit may have finished logging in after we reported back
            # (the ERP submits asynchronously). If so, just read the pages now.
            if not await _is_login_form_visible(page):
                return await _finish_sync(page, payload.session_id)

            username = payload.username.strip()
            user_loc = page.locator("#loginFormUserNameID")
            # The ERP makes the username read-only once it knows MFA is required.
            if await user_loc.get_attribute("readonly") is None:
                if (await user_loc.input_value()).strip() != username:
                    await user_loc.fill(username)

            # The ERP's beforeSubmit handler defers the real submit until its MFA
            # lookup (site/get-stakeholder-id) has finished. Run that lookup ourselves
            # and wait for it, so the click below submits straight away.
            lookup_done = await page.evaluate(
                "() => typeof isMfaFired !== 'undefined' && isMfaFired === 1"
            )
            if not lookup_done:
                try:
                    async with page.expect_response(
                        lambda r: "get-stakeholder-id" in r.url, timeout=15000
                    ):
                        await page.evaluate("() => onUserNameChange()")
                    await asyncio.sleep(0.3)
                except Exception:
                    logger.debug("ERP MFA lookup did not answer in time")

            await page.locator("#loginFormPasswordID").fill(payload.password)
            await page.locator("#loginFormCaptcha").fill(payload.captcha.strip())

            mfa_loc = page.locator("#loginFormQRCodeID")
            mfa_needed = await page.evaluate(
                "() => typeof isrMfa !== 'undefined' && isrMfa === true"
            )
            if mfa_needed:
                if not payload.mfa_code.strip():
                    ctx["created_at"] = time.monotonic()
                    return {
                        "status": "awaiting_captcha",
                        "session_id": payload.session_id,
                        "error": "Your account needs an MFA code. Enter the 6-digit code and sign in again.",
                        "captcha_image_b64": await _capture_captcha_b64(page),
                        "mfa_required": True,
                    }
                await mfa_loc.fill(payload.mfa_code.strip())

            # The form posts via pjax (XHR) to site/login; wait for that POST itself
            # rather than guessing with a load-state timeout.
            def _is_login_post(r) -> bool:
                return r.request.method == "POST" and (
                    "site%2Flogin" in r.url or "site/login" in r.url
                )

            try:
                async with page.expect_response(_is_login_post, timeout=20000):
                    await page.locator('button[name="login-button"]').click(timeout=8000)
            except Exception:
                # No POST: the ERP's own client-side check (e.g. wrong code) blocked it.
                pass
            try:
                await page.wait_for_load_state("networkidle", timeout=10000)
            except Exception:
                pass
            await asyncio.sleep(1.0)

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

            return await _finish_sync(page, payload.session_id)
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
