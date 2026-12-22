'use client';

import React, { useEffect, useRef, useState } from 'react';
import { AIAssistantOrb } from './AIAssistantOrb';
import { computePointerGaze, estimateInputCaretPoint, stepSpring, type SpringState } from './orbPhysics';
import type { OrbCompanionProps, OrbGaze, OrbState } from './types';

/**
 * Floating website-roaming wrapper for <AIAssistantOrb />.
 * - Glides smoothly between named DOM anchors (`data-orb-anchor="<name>"`) using spring physics.
 * - Tracks the user's pointer OR text caret inside focused <input>/<textarea> fields.
 * - Tilts subtly into horizontal motion velocity during page transitions.
 * - Supports automatic inactivity sleeping and instant wake on interaction.
 */
export const OrbCompanion: React.FC<OrbCompanionProps> = ({
  anchor = 'dock',
  offsetX = 0,
  offsetY = 0,
  trackTextCaret = true,
  sleepAfterMs = 60000,
  hidden = false,
  state = 'idle',
  size = 104,
  onStateRequest,
  className = '',
  ...orbProps
}) => {
  const [pos, setPos] = useState({ x: 0, y: 0, ready: false, travelTilt: 0 });
  const [gaze, setGaze] = useState<OrbGaze>({ x: 0, y: 0 });

  const xSpring = useRef<SpringState>({ value: 0, velocity: 0 });
  const ySpring = useRef<SpringState>({ value: 0, velocity: 0 });
  const targetRef = useRef({ x: 0, y: 0 });
  const lastActivityRef = useRef(Date.now());
  const caretTargetRef = useRef<{ x: number; y: number } | null>(null);
  const pointerTargetRef = useRef<{ x: number; y: number } | null>(null);
  const initializedRef = useRef(false);

  // Measure target anchor element or fall back cleanly to bottom-right floating dock
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const measure = () => {
      const selector = `[data-orb-anchor="${anchor}"]`;
      const targetEl = anchor !== 'dock' ? document.querySelector<HTMLElement>(selector) : null;
      const pad = 22;

      if (targetEl) {
        const rect = targetEl.getBoundingClientRect();
        targetRef.current = {
          x: Math.max(pad, Math.min(window.innerWidth - size - pad, rect.right - size * 0.45 + offsetX)),
          y: Math.max(pad, Math.min(window.innerHeight - size - pad, rect.top - size * 0.35 + offsetY)),
        };
      } else {
        targetRef.current = {
          x: window.innerWidth - size - pad + offsetX,
          y: window.innerHeight - size - pad + offsetY,
        };
      }

      if (!initializedRef.current) {
        xSpring.current.value = targetRef.current.x;
        ySpring.current.value = targetRef.current.y;
        initializedRef.current = true;
        setPos({ x: targetRef.current.x, y: targetRef.current.y, ready: true, travelTilt: 0 });
      }
    };

    measure();
    window.addEventListener('resize', measure, { passive: true });
    window.addEventListener('scroll', measure, { passive: true });
    return () => {
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure);
    };
  }, [anchor, offsetX, offsetY, size]);

  // Listen to pointer movement, keyboard input, and caret position for interactive life
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const markActive = () => {
      lastActivityRef.current = Date.now();
      if (state === 'sleeping') {
        onStateRequest?.('idle');
      }
    };

    const handlePointerMove = (e: PointerEvent) => {
      pointerTargetRef.current = { x: e.clientX, y: e.clientY };
      lastActivityRef.current = Date.now();
      if (state === 'sleeping') {
        onStateRequest?.('idle');
      }
    };

    const handleCaretEvent = () => {
      markActive();
      if (!trackTextCaret) return;
      const active = document.activeElement;
      if (
        active instanceof HTMLInputElement ||
        active instanceof HTMLTextAreaElement
      ) {
        caretTargetRef.current = estimateInputCaretPoint(active);
      } else {
        caretTargetRef.current = null;
      }
    };

    const handleBlur = () => {
      caretTargetRef.current = null;
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('keydown', handleCaretEvent, { passive: true });
    window.addEventListener('keyup', handleCaretEvent, { passive: true });
    window.addEventListener('input', handleCaretEvent, { passive: true });
    window.addEventListener('focusin', handleCaretEvent, { passive: true });
    window.addEventListener('focusout', handleBlur, { passive: true });

    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('keydown', handleCaretEvent);
      window.removeEventListener('keyup', handleCaretEvent);
      window.removeEventListener('input', handleCaretEvent);
      window.removeEventListener('focusin', handleCaretEvent);
      window.removeEventListener('focusout', handleBlur);
    };
  }, [trackTextCaret, state, onStateRequest]);

  // Automatic sleep timer when idle for sleepAfterMs
  useEffect(() => {
    if (!sleepAfterMs || sleepAfterMs <= 0 || state !== 'idle') return;
    const id = window.setInterval(() => {
      if (Date.now() - lastActivityRef.current >= sleepAfterMs) {
        onStateRequest?.('sleeping');
      }
    }, 2000);
    return () => window.clearInterval(id);
  }, [sleepAfterMs, state, onStateRequest]);

  // Smooth spring glide loop
  useEffect(() => {
    if (typeof window === 'undefined') return;
    let rafId = 0;
    let lastTs = performance.now();

    const tick = (now: number) => {
      const dt = Math.min((now - lastTs) / 1000, 0.05);
      lastTs = now;

      if (!document.hidden && initializedRef.current) {
        xSpring.current = stepSpring(xSpring.current, targetRef.current.x, dt, 130, 17);
        ySpring.current = stepSpring(ySpring.current, targetRef.current.y, dt, 130, 17);

        const travelTilt = Math.max(-12, Math.min(12, xSpring.current.velocity * 0.018));
        const cx = xSpring.current.value + size / 2;
        const cy = ySpring.current.value + size / 2;

        const lookPt = caretTargetRef.current ?? pointerTargetRef.current;
        if (lookPt && state !== 'sleeping') {
          setGaze(computePointerGaze(lookPt.x, lookPt.y, cx, cy));
        }

        setPos({
          x: xSpring.current.value,
          y: ySpring.current.value,
          ready: true,
          travelTilt,
        });
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [size, state]);

  if (hidden || !pos.ready) return null;

  return (
    <div
      className={`ai-orb-companion ${className}`}
      style={{
        transform: `translate3d(${pos.x.toFixed(1)}px, ${pos.y.toFixed(1)}px, 0) rotate(${pos.travelTilt.toFixed(2)}deg)`,
      }}
      data-orb-active-anchor={anchor}
    >
      <AIAssistantOrb
        {...orbProps}
        state={state as OrbState}
        size={size}
        gaze={orbProps.gaze ?? gaze}
        trackingMode="none"
      />
    </div>
  );
};
