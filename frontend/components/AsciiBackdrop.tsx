"use client";

import React, { useEffect, useRef } from "react";

interface AsciiBackdropProps {
  /** Match light (white) vs dark studio contrast */
  theme?: "light" | "dark";
  /** Slightly soften brightness once chat messages are visible */
  subtle?: boolean;
}

type LogoCell = {
  r: number;
  g: number;
  b: number;
  lum: number;
  isLogo: boolean;
};

const KLH_LETTERS = "KLH";
const DENSITY_GLYPHS = ".:=+*#%@";

/**
 * Samples the real `/klh-logo.png` into an offscreen pixel grid and renders the
 * actual KLH University emblem + crimson K/L + prism H as a living, shimmering,
 * mouse-reactive field of colored ASCII characters!
 */
export const AsciiBackdrop: React.FC<AsciiBackdropProps> = ({
  theme = "light",
  subtle = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pointerRef = useRef({ x: -9999, y: -9999, active: false });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    const cellW = 10;
    const cellH = 13;

    let width = 0;
    let height = 0;
    let cols = 0;
    let rows = 0;
    let grid: Array<LogoCell | null> = [];
    let imgLoaded = false;
    let img: HTMLImageElement | null = null;
    let cropBounds = { sx: 0, sy: 0, sw: 1, sh: 1 };

    const sampleLogoIntoGrid = () => {
      if (!img || !imgLoaded || cols <= 0 || rows <= 0) {
        grid = [];
        return;
      }

      const off = document.createElement("canvas");
      off.width = cols;
      off.height = rows;
      const octx = off.getContext("2d", { willReadFrequently: true });
      if (!octx) return;

      // White canvas base so transparent areas resolve cleanly
      octx.fillStyle = "#ffffff";
      octx.fillRect(0, 0, cols, rows);

      // Fit the cropped KLH logo generously across the center of the viewport
      const targetW = cols * 0.84;
      const aspect = (cropBounds.sw / cropBounds.sh) * (cellH / cellW);
      let drawW = targetW;
      let drawH = drawW / aspect;
      if (drawH > rows * 0.56) {
        drawH = rows * 0.56;
        drawW = drawH * aspect;
      }
      const dx = (cols - drawW) / 2;
      const dy = (rows - drawH) / 2 + (subtle ? rows * 0.04 : 0);

      octx.drawImage(
        img,
        cropBounds.sx,
        cropBounds.sy,
        cropBounds.sw,
        cropBounds.sh,
        dx,
        dy,
        drawW,
        drawH,
      );

      const data = octx.getImageData(0, 0, cols, rows).data;
      const nextGrid: Array<LogoCell | null> = new Array(cols * rows).fill(null);

      for (let i = 0; i < cols * rows; i++) {
        const idx = i * 4;
        const r = data[idx];
        const g = data[idx + 1];
        const b = data[idx + 2];
        const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;

        // Treat near-white pixels as background
        if (lum < 0.91) {
          nextGrid[i] = { r, g, b, lum, isLogo: true };
        }
      }
      grid = nextGrid;
    };

    const resize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      const rect = parent.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = Math.max(1, Math.floor(rect.width));
      height = Math.max(1, Math.floor(rect.height));
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.font = '700 10.5px "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textBaseline = "middle";
      ctx.textAlign = "center";
      cols = Math.ceil(width / cellW);
      rows = Math.ceil(height / cellH);
      sampleLogoIntoGrid();
    };

    // Load real KLH logo and auto-crop empty whitespace margins
    const logoImg = new Image();
    logoImg.crossOrigin = "anonymous";
    logoImg.src = "/klh-logo.png";
    logoImg.onload = () => {
      img = logoImg;
      const probe = document.createElement("canvas");
      probe.width = logoImg.naturalWidth;
      probe.height = logoImg.naturalHeight;
      const pctx = probe.getContext("2d", { willReadFrequently: true });
      if (pctx) {
        pctx.fillStyle = "#ffffff";
        pctx.fillRect(0, 0, probe.width, probe.height);
        pctx.drawImage(logoImg, 0, 0);
        const pdata = pctx.getImageData(0, 0, probe.width, probe.height).data;
        let minX = probe.width;
        let minY = probe.height;
        let maxX = 0;
        let maxY = 0;
        for (let y = 0; y < probe.height; y++) {
          for (let x = 0; x < probe.width; x++) {
            const p = (y * probe.width + x) * 4;
            const lum = (pdata[p] + pdata[p + 1] + pdata[p + 2]) / 3;
            if (lum < 238) {
              if (x < minX) minX = x;
              if (x > maxX) maxX = x;
              if (y < minY) minY = y;
              if (y > maxY) maxY = y;
            }
          }
        }
        if (maxX > minX && maxY > minY) {
          cropBounds = {
            sx: Math.max(0, minX - 4),
            sy: Math.max(0, minY - 4),
            sw: Math.min(probe.width - minX, maxX - minX + 8),
            sh: Math.min(probe.height - minY, maxY - minY + 8),
          };
        } else {
          cropBounds = { sx: 0, sy: 0, sw: probe.width, sh: probe.height };
        }
      }
      imgLoaded = true;
      sampleLogoIntoGrid();
      if (reduced) drawFrame(0.8);
    };

    resize();

    const ro = new ResizeObserver(resize);
    if (canvas.parentElement) ro.observe(canvas.parentElement);

    const onMove = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      pointerRef.current = {
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
        active: true,
      };
    };
    const onLeave = () => {
      pointerRef.current.active = false;
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("mouseleave", onLeave);

    const drawFrame = (timeSec: number) => {
      ctx.clearRect(0, 0, width, height);

      const isDark = theme === "dark";
      const px = pointerRef.current.x;
      const py = pointerRef.current.y;
      const pActive = pointerRef.current.active;

      const logoAlphaScale = subtle
        ? isDark
          ? 0.48
          : 0.12
        : isDark
          ? 0.72
          : 0.2;

      const bgAlphaScale = subtle
        ? isDark
          ? 0.14
          : 0.04
        : isDark
          ? 0.22
          : 0.06;

      for (let r = 0; r < rows; r++) {
        const y = r * cellH + cellH * 0.5;
        const ny = r / Math.max(1, rows);

        for (let c = 0; c < cols; c++) {
          const x = c * cellW + cellW * 0.5;
          const cell = grid[r * cols + c];

          // Subtle wave shimmer
          const wave = Math.sin(c * 0.11 + r * 0.09 - timeSec * 1.6);

          // Mouse proximity ripple boost
          let mouseBoost = 0;
          if (pActive) {
            const dist = Math.hypot(x - px, y - py);
            if (dist < 145) {
              const k = 1 - dist / 145;
              mouseBoost = k * k;
            }
          }

          if (cell) {
            // --- Real KLH Logo ASCII pixel! ---
            let rr = cell.r;
            let gg = cell.g;
            let bb = cell.b;

            // Boost very dark pixels (gear crest & text) so they glow crisply on dark studio mode!
            if (isDark) {
              const isGray = Math.abs(rr - gg) < 22 && Math.abs(gg - bb) < 22;
              if (isGray) {
                rr = Math.min(255, rr + 175);
                gg = Math.min(255, gg + 175);
                bb = Math.min(255, bb + 188);
              } else {
                // Brighten crimson & prism H colors richly against #060608
                rr = Math.min(255, Math.round(rr * 1.28 + 38));
                gg = Math.min(255, Math.round(gg * 1.22 + 22));
                bb = Math.min(255, Math.round(bb * 1.24 + 26));
              }
            } else {
              // Pull the logo toward warm taupe so it reads as a paper watermark.
              rr = Math.round(rr * 0.35 + 110 * 0.65);
              gg = Math.round(gg * 0.35 + 92 * 0.65);
              bb = Math.round(bb * 0.35 + 78 * 0.65);
            }

            // Use repeating K-L-H characters with gentle shimmering density swaps
            const shimmer = Math.sin(c * 0.35 - r * 0.25 + timeSec * 2.1);
            let ch: string;
            if (shimmer > 0.86 || mouseBoost > 0.35) {
              ch = DENSITY_GLYPHS[(c + r + Math.floor(timeSec * 3)) % DENSITY_GLYPHS.length];
            } else {
              ch = KLH_LETTERS[(c + r * 2) % 3];
            }

            const darkness = Math.max(0.25, 1 - cell.lum);
            const alpha = Math.min(
              isDark ? 0.96 : 0.28,
              darkness * logoAlphaScale * (0.85 + 0.15 * wave) + mouseBoost * (isDark ? 0.45 : 0.18),
            );

            ctx.fillStyle = `rgba(${rr}, ${gg}, ${bb}, ${alpha.toFixed(3)})`;
            ctx.fillText(ch, x, y);
          } else {
            // --- Subtle ambient repeating "K L H" prism field around the logo ---
            const field =
              Math.sin(c * 0.08 + timeSec * 0.5) * Math.cos(r * 0.1 - timeSec * 0.38);
            if (field < 0.22 && mouseBoost < 0.08) continue;

            const ch = KLH_LETTERS[(c + r) % 3];
            const tint = (c / Math.max(1, cols) + ny * 0.5 + timeSec * 0.03) % 1;
            // KLH crimson vs teal vs amber ambient accents
            let rr = 190;
            let gg = 32;
            let bb = 40;
            if (!isDark) {
              // Single warm tone keeps the light-mode field neutral.
              rr = 150;
              gg = 128;
              bb = 108;
            } else if (tint > 0.66) {
              rr = 0;
              gg = 178;
              bb = 200;
            } else if (tint > 0.33) {
              rr = 230;
              gg = 155;
              bb = 31;
            }
            const alpha = Math.min(
              isDark ? 0.5 : 0.12,
              Math.max(0, field) * bgAlphaScale + mouseBoost * (isDark ? 0.26 : 0.1),
            );
            ctx.fillStyle = `rgba(${rr}, ${gg}, ${bb}, ${alpha.toFixed(3)})`;
            ctx.fillText(ch, x, y);
          }
        }
      }
    };

    if (reduced) {
      drawFrame(0.8);
      return () => {
        ro.disconnect();
        window.removeEventListener("pointermove", onMove);
        document.removeEventListener("mouseleave", onLeave);
      };
    }

    let rafId = 0;
    let lastDraw = 0;
    const startTs = performance.now();

    const loop = (now: number) => {
      if (!document.hidden && now - lastDraw >= 55) {
        lastDraw = now;
        drawFrame((now - startTs) / 1000);
      }
      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("mouseleave", onLeave);
    };
  }, [theme, subtle]);

  return <canvas ref={canvasRef} className="ascii-backdrop" aria-hidden="true" />;
};
