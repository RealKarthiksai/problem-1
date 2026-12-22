export interface SpringState {
  value: number;
  velocity: number;
}

export function stepSpring(
  current: SpringState,
  target: number,
  dtSec: number,
  stiffness = 180,
  damping = 18,
): SpringState {
  const clampedDt = Math.min(Math.max(dtSec, 0.001), 0.05);
  const force = (target - current.value) * stiffness;
  const accel = force - current.velocity * damping;
  const velocity = current.velocity + accel * clampedDt;
  const value = current.value + velocity * clampedDt;
  return { value, velocity };
}

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

/**
 * Generates a smooth, organic closed SVG path around (cx, cy) using
 * 3 low-order harmonic waves combined with subtle breathing & squash/stretch.
 */
export function buildOrganicBlobPath(
  cx: number,
  cy: number,
  baseRadius: number,
  timeSec: number,
  opts: {
    breathAmp?: number;
    deformAmp?: number;
    scaleX?: number;
    scaleY?: number;
    points?: number;
  } = {},
): string {
  const {
    breathAmp = 0.022,
    deformAmp = 0.01,
    scaleX = 1,
    scaleY = 1,
    points = 18,
  } = opts;

  const breath = 1 + Math.sin(timeSec * 1.6) * breathAmp;
  const pts: Array<{ x: number; y: number }> = [];

  for (let i = 0; i < points; i++) {
    const angle = (i / points) * Math.PI * 2;
    const harmonic =
      Math.sin(angle * 2 + timeSec * 1.3) * 0.45 +
      Math.cos(angle * 3 - timeSec * 1.7) * 0.35 +
      Math.sin(angle * 4 + timeSec * 0.9) * 0.2;
    const r = baseRadius * breath * (1 + harmonic * deformAmp);
    pts.push({
      x: cx + Math.cos(angle) * r * scaleX,
      y: cy + Math.sin(angle) * r * scaleY,
    });
  }

  // Catmull-Rom -> cubic Bezier closed loop for silky organic contour
  let d = '';
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];

    const c1x = p1.x + (p2.x - p0.x) / 6;
    const c1y = p1.y + (p2.y - p0.y) / 6;
    const c2x = p2.x - (p3.x - p1.x) / 6;
    const c2y = p2.y - (p3.y - p1.y) / 6;

    if (i === 0) {
      d += `M ${p1.x.toFixed(2)} ${p1.y.toFixed(2)} `;
    }
    d += `C ${c1x.toFixed(2)} ${c1y.toFixed(2)}, ${c2x.toFixed(2)} ${c2y.toFixed(2)}, ${p2.x.toFixed(2)} ${p2.y.toFixed(2)} `;
  }
  return d + 'Z';
}

/**
 * Generates an SVG elliptical arc path for orbital rings & progress bar.
 * Angles are in degrees, where 0° is rightmost (3 o'clock) and 90° is bottom-front (6 o'clock).
 */
export function buildEllipseArcPath(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  startDeg: number,
  endDeg: number,
): string {
  const sweep = endDeg - startDeg;
  if (Math.abs(sweep) <= 0.01) return '';
  if (Math.abs(sweep) >= 359.9) {
    return (
      `M ${(cx - rx).toFixed(2)} ${cy.toFixed(2)} ` +
      `A ${rx.toFixed(2)} ${ry.toFixed(2)} 0 1 0 ${(cx + rx).toFixed(2)} ${cy.toFixed(2)} ` +
      `A ${rx.toFixed(2)} ${ry.toFixed(2)} 0 1 0 ${(cx - rx).toFixed(2)} ${cy.toFixed(2)}`
    );
  }
  const sRad = (startDeg * Math.PI) / 180;
  const eRad = (endDeg * Math.PI) / 180;
  const x1 = cx + rx * Math.cos(sRad);
  const y1 = cy + ry * Math.sin(sRad);
  const x2 = cx + rx * Math.cos(eRad);
  const y2 = cy + ry * Math.sin(eRad);
  const largeArc = Math.abs(sweep) > 180 ? 1 : 0;
  const dir = sweep >= 0 ? 1 : 0;
  return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${rx.toFixed(2)} ${ry.toFixed(2)} 0 ${largeArc} ${dir} ${x2.toFixed(2)} ${y2.toFixed(2)}`;
}

export function pointOnEllipse(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  angleDeg: number,
): { x: number; y: number } {
  const rad = (angleDeg * Math.PI) / 180;
  return {
    x: cx + rx * Math.cos(rad),
    y: cy + ry * Math.sin(rad),
  };
}

/**
 * Estimates normalized pointer gaze (-1..1) from viewport pointer to orb center.
 */
export function computePointerGaze(
  pointerX: number,
  pointerY: number,
  orbCenterX: number,
  orbCenterY: number,
  maxRadiusPx = 280,
): { x: number; y: number } {
  const dx = pointerX - orbCenterX;
  const dy = pointerY - orbCenterY;
  const dist = Math.hypot(dx, dy);
  if (dist < 1) return { x: 0, y: 0 };
  const strength = Math.tanh(dist / maxRadiusPx);
  return {
    x: clamp((dx / dist) * strength, -1, 1),
    y: clamp((dy / dist) * strength, -1, 1),
  };
}

/**
 * Approximates horizontal caret position inside an active <input> or <textarea>.
 */
export function estimateInputCaretPoint(
  el: HTMLInputElement | HTMLTextAreaElement,
): { x: number; y: number } | null {
  const rect = el.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return null;
  const value = el.value ?? '';
  const caretIdx = el.selectionStart ?? value.length;
  const style = window.getComputedStyle(el);
  const fontSize = parseFloat(style.fontSize) || 14;
  const avgCharWidth = fontSize * 0.56;
  const paddingLeft = parseFloat(style.paddingLeft) || 12;

  if (el.tagName === 'TEXTAREA') {
    const before = value.slice(0, caretIdx);
    const lines = before.split('\n');
    const lastLine = lines[lines.length - 1] ?? '';
    const lineHeight = parseFloat(style.lineHeight) || fontSize * 1.45;
    const x = clamp(
      rect.left + paddingLeft + lastLine.length * avgCharWidth - el.scrollLeft,
      rect.left + 8,
      rect.right - 8,
    );
    const y = clamp(
      rect.top + (lines.length - 0.5) * lineHeight - el.scrollTop,
      rect.top + 8,
      rect.bottom - 8,
    );
    return { x, y };
  }

  const x = clamp(
    rect.left + paddingLeft + caretIdx * avgCharWidth - el.scrollLeft,
    rect.left + 8,
    rect.right - 8,
  );
  return { x, y: rect.top + rect.height / 2 };
}
