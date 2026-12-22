'use client';

import React, { useEffect, useRef, useState } from 'react';
import { AIAssistantOrb } from './AIAssistantOrb';
import { clamp, computePointerGaze, estimateInputCaretPoint, stepSpring, type SpringState } from './orbPhysics';
import { ORB_RANDOM_MOODS, type OrbGaze, type OrbMood, type OrbState, type OrbThemeMode } from './types';

interface CursorBlobPetProps {
  /** Active functional chatbot state (locks mood to real AI activity when not idle) */
  state?: OrbState;
  /** Determinate loading progress (0–100) during streaming/embedding */
  progress?: number | null;
  /** Optional short caption shown beside the pet when busy */
  statusLabel?: string;
  /** Surface contrast theme */
  surfaceTheme?: OrbThemeMode;
  /** Rendered size in px */
  size?: number;
  /** Enable mouse following */
  enabled?: boolean;
  /** Callback when user wakes pet from sleep */
  onWake?: () => void;
  /** Callback when pet wants to sleep after inactivity */
  onSleep?: () => void;
}

const MOOD_CAPTIONS: Record<Exclude<OrbMood, 'none'>, string> = {
  wink: ';)',
  excited: 'yay!',
  surprised: 'woah!',
  smirk: 'heh',
  sleepy_yawn: 'yawn…',
  blush: 'hi!',
  curious_tilt: 'hmm?',
  starstruck: 'oooh!',
  giggle: 'hehe',
  side_eye: '...',
};

/**
 * Interactive desktop-pet AI blob that smoothly follows your mouse pointer across
 * the whole viewport, squishes/tilts with velocity, reacts to hovers & fast flicks,
 * peeks at text carets while typing, and fires random viral trending expressions!
 */
export const CursorBlobPet: React.FC<CursorBlobPetProps> = ({
  state = 'idle',
  progress = null,
  statusLabel,
  surfaceTheme = 'light',
  size = 82,
  enabled = true,
  onWake,
  onSleep,
}) => {
  const [pos, setPos] = useState({ x: 0, y: 0, tilt: 0, scaleX: 1, scaleY: 1, ready: false });
  const [gaze, setGaze] = useState<OrbGaze>({ x: 0, y: 0 });
  const [mood, setMood] = useState<OrbMood>('none');
  const [bubble, setBubble] = useState<string | null>(null);
  const [trail, setTrail] = useState<Array<{ id: number; x: number; y: number; size: number }>>([]);

  const xSpring = useRef<SpringState>({ value: 240, velocity: 0 });
  const ySpring = useRef<SpringState>({ value: 180, velocity: 0 });
  const pointerRef = useRef({ x: 240, y: 180, lastX: 240, lastY: 180, movedAt: Date.now() });
  const caretRef = useRef<{ x: number; y: number } | null>(null);
  const moodTimeoutRef = useRef<number | null>(null);
  const trailIdRef = useRef(0);
  const lastTrailAtRef = useRef(0);
  const lastSpeedReactRef = useRef(0);
  const lastHoverReactRef = useRef(0);
  const initRef = useRef(false);
  const sleepingSentRef = useRef(false);
  const stateRef = useRef(state);
  stateRef.current = state;

  const flashMood = (nextMood: Exclude<OrbMood, 'none'>, durationMs = 2400, showText = false) => {
    if (stateRef.current !== 'idle') return;
    setMood(nextMood);
    if (showText) setBubble(MOOD_CAPTIONS[nextMood]);
    if (moodTimeoutRef.current !== null) window.clearTimeout(moodTimeoutRef.current);
    moodTimeoutRef.current = window.setTimeout(() => {
      setMood('none');
      setBubble(null);
    }, durationMs);
  };

  // Global mouse, hover, keyboard caret, and inactivity tracking
  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return;

    const handlePointerMove = (e: PointerEvent) => {
      const now = Date.now();
      const pr = pointerRef.current;
      const dist = Math.hypot(e.clientX - pr.lastX, e.clientY - pr.lastY);
      const dt = Math.max(16, now - pr.movedAt);
      const speed = dist / dt; // px / ms

      pr.lastX = pr.x;
      pr.lastY = pr.y;
      pr.x = e.clientX;
      pr.y = e.clientY;
      pr.movedAt = now;

      if (sleepingSentRef.current) {
        sleepingSentRef.current = false;
        onWake?.();
      }

      // Fast mouse flick -> playful surprised/excited zoomie reaction!
      if (speed > 2.4 && now - lastSpeedReactRef.current > 2600 && stateRef.current === 'idle') {
        lastSpeedReactRef.current = now;
        flashMood(Math.random() < 0.5 ? 'surprised' : 'excited', 1400, true);
      }

      // Emit subtle floating trail dots on brisk motion
      if (speed > 0.7 && now - lastTrailAtRef.current > 75) {
        lastTrailAtRef.current = now;
        const id = ++trailIdRef.current;
        const bx = xSpring.current.value + size / 2;
        const by = ySpring.current.value + size / 2;
        setTrail((prev) => [...prev.slice(-5), { id, x: bx, y: by, size: 4 + (id % 3) * 2 }]);
        window.setTimeout(() => {
          setTrail((prev) => prev.filter((item) => item.id !== id));
        }, 480);
      }
    };

    const handlePointerOver = (e: PointerEvent) => {
      const now = Date.now();
      const target = e.target as HTMLElement | null;
      if (!target || stateRef.current !== 'idle' || now - lastHoverReactRef.current < 3200) return;
      if (target.closest('button, a, [role="button"]')) {
        lastHoverReactRef.current = now;
        const curiousSet: Array<Exclude<OrbMood, 'none'>> = ['curious_tilt', 'smirk', 'wink', 'side_eye'];
        const pick = curiousSet[Math.floor(Math.random() * curiousSet.length)];
        flashMood(pick, 1600, false);
      }
    };

    const handleCaret = () => {
      pointerRef.current.movedAt = Date.now();
      const active = document.activeElement;
      if (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement) {
        caretRef.current = estimateInputCaretPoint(active);
      } else {
        caretRef.current = null;
      }
    };

    const handleBlur = () => {
      caretRef.current = null;
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('pointerover', handlePointerOver, { passive: true });
    window.addEventListener('keydown', handleCaret, { passive: true });
    window.addEventListener('input', handleCaret, { passive: true });
    window.addEventListener('focusin', handleCaret, { passive: true });
    window.addEventListener('focusout', handleBlur, { passive: true });

    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerover', handlePointerOver);
      window.removeEventListener('keydown', handleCaret);
      window.removeEventListener('input', handleCaret);
      window.removeEventListener('focusin', handleCaret);
      window.removeEventListener('focusout', handleBlur);
    };
  }, [enabled, size, onWake]);

  // Random viral desktop-pet micro-expressions while chilling!
  useEffect(() => {
    if (!enabled || state !== 'idle') {
      if (state !== 'idle') {
        setMood('none');
        setBubble(null);
      }
      return;
    }

    let timer = 0;
    const scheduleNext = () => {
      const delay = 3600 + Math.random() * 3800;
      timer = window.setTimeout(() => {
        if (stateRef.current === 'idle' && !document.hidden) {
          const idleMs = Date.now() - pointerRef.current.movedAt;
          if (idleMs > 45000 && !sleepingSentRef.current) {
            sleepingSentRef.current = true;
            onSleep?.();
          } else {
            const pick = ORB_RANDOM_MOODS[Math.floor(Math.random() * ORB_RANDOM_MOODS.length)];
            flashMood(pick, 2300, Math.random() < 0.45);
          }
        }
        scheduleNext();
      }, delay);
    };
    scheduleNext();
    return () => window.clearTimeout(timer);
  }, [enabled, state, onSleep]);

  // Smooth spring-physics cursor follow loop
  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return;
    if (!initRef.current) {
      xSpring.current.value = window.innerWidth - size - 48;
      ySpring.current.value = window.innerHeight - size - 110;
      pointerRef.current.x = xSpring.current.value;
      pointerRef.current.y = ySpring.current.value;
      initRef.current = true;
    }

    let rafId = 0;
    let lastTs = performance.now();

    const tick = (now: number) => {
      const dt = Math.min((now - lastTs) / 1000, 0.05);
      lastTs = now;

      if (!document.hidden) {
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const focusPt = caretRef.current ?? pointerRef.current;

        // Float intelligently offset from cursor so the pet NEVER blocks clicks or reading
        const offsetRight = focusPt.x < vw - size - 90;
        const targetX = clamp(
          offsetRight ? focusPt.x + 28 : focusPt.x - size - 22,
          12,
          vw - size - 12,
        );
        const targetY = clamp(
          focusPt.y > size + 64 ? focusPt.y - size * 0.85 : focusPt.y + 34,
          60,
          vh - size - 16,
        );

        // Soft organic chase spring (slightly softer when sleeping)
        const stiff = stateRef.current === 'sleeping' ? 28 : 95;
        const damp = stateRef.current === 'sleeping' ? 12 : 14;
        xSpring.current = stepSpring(xSpring.current, targetX, dt, stiff, damp);
        ySpring.current = stepSpring(ySpring.current, targetY, dt, stiff, damp);

        const speed = Math.hypot(xSpring.current.velocity, ySpring.current.velocity);
        const tilt = clamp(xSpring.current.velocity * 0.022, -16, 16);
        const stretch = clamp(speed * 0.00026, 0, 0.14);

        const cx = xSpring.current.value + size / 2;
        const cy = ySpring.current.value + size / 2;
        setGaze(computePointerGaze(focusPt.x, focusPt.y, cx, cy, 180));

        setPos({
          x: xSpring.current.value,
          y: ySpring.current.value,
          tilt,
          scaleX: 1 + stretch,
          scaleY: 1 - stretch * 0.65,
          ready: true,
        });
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [enabled, size]);

  if (!enabled || !pos.ready) return null;

  const isBusy =
    state === 'searching' ||
    state === 'processing' ||
    state === 'generating' ||
    state === 'thinking' ||
    state === 'listening';

  const handleBoop = () => {
    const boopPool: Array<Exclude<OrbMood, 'none'>> = [
      'wink',
      'excited',
      'giggle',
      'blush',
      'starstruck',
      'surprised',
    ];
    const pick = boopPool[Math.floor(Math.random() * boopPool.length)];
    flashMood(pick, 2000, true);
  };

  return (
    <>
      {/* Subtle fading sparkle trail dots during fast cursor swipes */}
      {trail.map((dot) => (
        <span
          key={dot.id}
          aria-hidden="true"
          className="cursor-pet-trail"
          style={{
            left: dot.x,
            top: dot.y,
            width: dot.size,
            height: dot.size,
            background: dot.id % 2 === 0 ? '#B8141A' : '#00A8C0',
          }}
        />
      ))}

      {/* The live mouse-following suited blob companion */}
      <div
        className="cursor-pet-root"
        style={{
          transform: `translate3d(${pos.x.toFixed(1)}px, ${pos.y.toFixed(1)}px, 0) rotate(${pos.tilt.toFixed(1)}deg) scale(${pos.scaleX.toFixed(3)}, ${pos.scaleY.toFixed(3)})`,
        }}
        title="Boop me!"
      >
        {(bubble || (isBusy && statusLabel)) && (
          <div
            className="cursor-pet-bubble"
            style={{
              background:
                surfaceTheme === 'dark' ? 'rgba(14,14,19,0.92)' : 'rgba(255,255,255,0.95)',
              color: surfaceTheme === 'dark' ? '#fafafa' : '#09090b',
              borderColor: surfaceTheme === 'dark' ? '#272733' : '#e4e4e7',
            }}
          >
            {isBusy ? statusLabel : bubble}
          </div>
        )}
        <AIAssistantOrb
          state={state}
          mood={mood}
          size={size}
          variant="suit"
          surfaceTheme={surfaceTheme}
          progress={progress}
          gaze={gaze}
          trackingMode="none"
          showShadow={false}
          onPoke={handleBoop}
        />
      </div>
    </>
  );
};
