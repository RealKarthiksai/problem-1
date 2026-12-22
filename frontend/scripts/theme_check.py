"""Visual and computed-style check of /chat in light and dark themes.

Usage: backend/.venv/Scripts/python.exe frontend/scripts/theme_check.py <tag> [out_dir]
Needs a dev server on http://localhost:3000. Writes chat-<theme>-<tag>.png and
chat-<theme>-<tag>.json into out_dir (default: <tmp>/theme_check).
"""

import hashlib
import json
import re
import sys
import tempfile
from pathlib import Path

from playwright.sync_api import sync_playwright

URL = "http://localhost:3000/chat"
SELECTORS = [
    ".chat-shell", ".chat-sidebar", ".sb-menu-item--new", ".hero-title",
    ".alert-error", ".composer-box", ".composer-bar", ".composer-hint",
    ".theme-toggle", ".empty-state",
]
PROPS = ["color", "backgroundColor", "borderColor", "boxShadow", "backgroundImage"]
WATERMARK_RGB = (110, 92, 78)
WATERMARK_ALPHA = 0.28


def parse_rgba(css: str) -> tuple[float, float, float, float]:
    nums = [float(n) for n in re.findall(r"[\d.]+", css)]
    return nums[0], nums[1], nums[2], nums[3] if len(nums) > 3 else 1.0


def over(fg: tuple, bg: tuple) -> tuple[float, float, float]:
    a = fg[3]
    return tuple(fg[i] * a + bg[i] * (1 - a) for i in range(3))


def luminance(rgb: tuple) -> float:
    def ch(c: float) -> float:
        c /= 255
        return c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4
    r, g, b = (ch(c) for c in rgb[:3])
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def ratio(a: tuple, b: tuple) -> float:
    la, lb = sorted((luminance(a), luminance(b)), reverse=True)
    return round((la + 0.05) / (lb + 0.05), 2)


def style_of(page, selector: str) -> dict | None:
    return page.evaluate(
        """([sel, props]) => {
            const el = document.querySelector(sel);
            if (!el) return null;
            const cs = getComputedStyle(el);
            return Object.fromEntries(props.map(p => [p, cs[p]]));
        }""",
        [selector, PROPS],
    )


def resolve_color(page, expr: str) -> str:
    return page.evaluate(
        """(expr) => {
            const el = document.createElement('div');
            el.style.color = expr;
            document.body.appendChild(el);
            const c = getComputedStyle(el).color;
            el.remove();
            return c;
        }""",
        expr,
    )


def run_theme(browser, theme: str, tag: str, out: Path) -> dict:
    ctx = browser.new_context(viewport={"width": 1440, "height": 900}, reduced_motion="reduce")
    ctx.add_init_script(f"localStorage.setItem('klh-theme', '{theme}')")
    page = ctx.new_page()
    page.route("**/api/**", lambda route: route.abort())
    page.goto(URL, wait_until="domcontentloaded")
    page.wait_for_selector(".hero-title", timeout=15000)
    page.wait_for_timeout(1200)
    try:
        page.wait_for_selector(".alert-error", timeout=3000)
    except Exception:
        box = page.query_selector(".composer-input")
        if box:
            box.fill("test")
            box.press("Enter")
            try:
                page.wait_for_selector(".alert-error", timeout=5000)
            except Exception:
                pass
    page.wait_for_timeout(500)

    report: dict = {"theme": theme, "styles": {s: style_of(page, s) for s in SELECTORS}}
    data_url = page.evaluate("document.querySelector('canvas.ascii-backdrop')?.toDataURL() ?? ''")
    report["canvas_sha256"] = hashlib.sha256(data_url.encode()).hexdigest()

    h1 = page.query_selector(".hero-title")
    if h1:
        bb = h1.bounding_box()
        x, y = bb["x"] + bb["width"] / 2, bb["y"] + bb["height"] + 70
        report["elements_at_point"] = page.evaluate(
            """([x, y]) => document.elementsFromPoint(x, y).map(e =>
                e.tagName.toLowerCase() + (e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\\s+/).join('.') : ''))""",
            [x, y],
        )
    report["broken_imgs"] = page.evaluate(
        "[...document.querySelectorAll('img')].filter(i => i.naturalWidth === 0).map(i => i.src)"
    )

    canvas_bg = parse_rgba(resolve_color(page, "var(--bg-canvas)"))[:3]
    wm = (*WATERMARK_RGB, WATERMARK_ALPHA)
    wm_bg = over(wm, (*canvas_bg, 1.0))
    ratios = {}
    for name, sel in (("hero-title", ".hero-title"), ("composer-hint", ".composer-hint")):
        st = report["styles"].get(sel)
        if st:
            fg = parse_rgba(st["color"])
            ratios[name] = {
                "vs_bg_canvas": ratio(over(fg, canvas_bg), canvas_bg),
                "vs_watermarked": ratio(over(fg, wm_bg), wm_bg),
            }
    alert = report["styles"].get(".alert-error")
    if alert:
        bg = over(parse_rgba(alert["backgroundColor"]), canvas_bg)
        fg = parse_rgba(alert["color"])
        ratios["alert-error"] = {"text_vs_bg": ratio(over(fg, bg), bg)}
    report["wcag"] = ratios

    page.screenshot(path=str(out / f"chat-{theme}-{tag}.png"))
    (out / f"chat-{theme}-{tag}.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    ctx.close()
    return report


def main() -> None:
    tag = sys.argv[1] if len(sys.argv) > 1 else "base"
    out = Path(sys.argv[2]) if len(sys.argv) > 2 else Path(tempfile.gettempdir()) / "theme_check"
    out.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        for theme in ("light", "dark"):
            rep = run_theme(browser, theme, tag, out)
            print(f"[{theme}] canvas={rep['canvas_sha256'][:12]} wcag={json.dumps(rep['wcag'])}")
            print(f"[{theme}] at-point={rep.get('elements_at_point')} broken-imgs={rep['broken_imgs']}")
        browser.close()
    print(f"output: {out}")


if __name__ == "__main__":
    main()
