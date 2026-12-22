'use client';

import React, { useEffect, useId, useRef, useState } from 'react';
import { OrbFace } from './OrbFace';
import {
  buildOrganicBlobPath,
  clamp,
  computePointerGaze,
  stepSpring,
  type SpringState,
} from './orbPhysics';
import { OrbRings } from './OrbRings';
import { OrbSuitLayer } from './OrbSuitLayer';
import { ORB_BODY_PALETTE, ORB_THEME } from './orbThemes';
import type { AIAssistantOrbProps } from './types';
import './ai-orb.css';

const CX = 120;
const CY = 114;
const BASE_R = 62;

/**
 * Reusable glossy AI mascot + thinking orb with curved miniature university suit,
 * 10 expressive animation states, depth-sorted orbital rings, and integrated progress bar.
 */
export const AIAssistantOrb: React.FC<AIAssistantOrbProps> = ({
  state = 'idle',
  size = 132,
  variant = 'suit',
  surfaceTheme = 'light',
  progress = null,
  loading = false,
  statusLabel,
  statusDetail,
  showStatusPill = false,
  pillPlacement = 'bottom',
  audioLevel = 0,
  mood = 'none',
  gaze,
  interactive = true,
  trackingMode = 'auto',
  showShadow = true,
  reducedMotion: reducedMotionProp,
  onPoke,
  className = '',
  style,
}) => {
  const reactId = useId();
  const idPrefix = `ai-orb-${reactId.replace(/:/g, '')}`;
  const meta = ORB_THEME[state] ?? ORB_THEME.idle;
  const microMode = size <= 44;
  const isLight = surfaceTheme === 'light';

  const rootRef = useRef<HTMLDivElement | null>(null);
  const [prefersReduced, setPrefersReduced] = useState(false);

  // Detect OS reduced motion preference safely on client
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setPrefersReduced(mq.matches);
    const handler = (e: MediaQueryListEvent) => setPrefersReduced(e.matches);
    mq.addEventListener?.('change', handler);
    return () => mq.removeEventListener?.('change', handler);
  }, []);

  const reducedMotion = reducedMotionProp ?? prefersReduced;

  // Live animation frame state kept in refs to avoid high-churn allocations
  const [frame, setFrame] = useState({
    timeSec: 0,
    gazeX: 0,
    gazeY: 0,
    blink: 0,
    bobX: 0,
    bobY: 0,
    tiltDeg: meta.headTiltDeg,
    scaleX: 1,
    scaleY: 1,
    hovered: false,
  });

  const targetGazeRef = useRef({ x: 0, y: 0 });
  const pointerClientRef = useRef<{ x: number; y: number } | null>(null);
  const gazeXSpring = useRef<SpringState>({ value: 0, velocity: 0 });
  const gazeYSpring = useRef<SpringState>({ value: 0, velocity: 0 });
  const tiltSpring = useRef<SpringState>({ value: meta.headTiltDeg, velocity: 0 });
  const pokeSpring = useRef<SpringState>({ value: 0, velocity: 0 });
  const hoverRef = useRef(false);
  const blinkTimerRef = useRef({ nextAt: 2.8, startedAt: -1, doubleNext: false });
  const errorShakeRef = useRef(0);
  const prevStateRef = useRef(state);
  const visibleRef = useRef(true);

  // Trigger brief expressive reaction on state change
  useEffect(() => {
    if (prevStateRef.current !== state) {
      if (state === 'completed') {
        pokeSpring.current.velocity += 2.6;
      } else if (state === 'error') {
        errorShakeRef.current = 0.45;
      } else if (state === 'clarification') {
        pokeSpring.current.velocity += 1.0;
      }
      prevStateRef.current = state;
    }
  }, [state]);

  // Track pointer globally when interactive & tracking enabled
  useEffect(() => {
    if (!interactive || gaze || trackingMode === 'none' || trackingMode === 'caret') return;
    if (typeof window === 'undefined') return;

    const handleMove = (e: PointerEvent) => {
      pointerClientRef.current = { x: e.clientX, y: e.clientY };
    };
    window.addEventListener('pointermove', handleMove, { passive: true });
    return () => window.removeEventListener('pointermove', handleMove);
  }, [interactive, gaze, trackingMode]);

  // Pause animation when orb is scrolled offscreen
  useEffect(() => {
    const el = rootRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(
      (entries) => {
        visibleRef.current = entries.some((entry) => entry.isIntersecting);
      },
      { threshold: 0.05 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // Main lightweight requestAnimationFrame physics loop
  useEffect(() => {
    if (reducedMotion) {
      setFrame({
        timeSec: 0,
        gazeX: (gaze?.x ?? 0) * 6,
        gazeY: (gaze?.y ?? 0) * 4.5,
        blink: 0,
        bobX: 0,
        bobY: 0,
        tiltDeg: meta.headTiltDeg,
        scaleX: 1,
        scaleY: 1,
        hovered: hoverRef.current,
      });
      return;
    }

    let rafId = 0;
    let lastTs = performance.now();
    let elapsed = 0;

    const tick = (now: number) => {
      const dt = Math.min((now - lastTs) / 1000, 0.05);
      lastTs = now;

      if (!document.hidden && visibleRef.current) {
        elapsed += dt;

        // Compute desired gaze vector
        if (gaze) {
          targetGazeRef.current = { x: clamp(gaze.x, -1, 1), y: clamp(gaze.y, -1, 1) };
        } else if (
          interactive &&
          pointerClientRef.current &&
          rootRef.current &&
          state !== 'sleeping'
        ) {
          const rect = rootRef.current.getBoundingClientRect();
          const cx = rect.left + rect.width / 2;
          const cy = rect.top + rect.height / 2;
          targetGazeRef.current = computePointerGaze(
            pointerClientRef.current.x,
            pointerClientRef.current.y,
            cx,
            cy,
          );
        } else {
          targetGazeRef.current = { x: 0, y: 0 };
        }

        const gTargetX = targetGazeRef.current.x * 7.8;
        const gTargetY = targetGazeRef.current.y * 5.6;

        gazeXSpring.current = stepSpring(gazeXSpring.current, gTargetX, dt, 150, 17);
        gazeYSpring.current = stepSpring(gazeYSpring.current, gTargetY, dt, 150, 17);

        const desiredTilt = meta.headTiltDeg + targetGazeRef.current.x * 4.2;
        tiltSpring.current = stepSpring(tiltSpring.current, desiredTilt, dt, 120, 14);
        pokeSpring.current = stepSpring(pokeSpring.current, 0, dt, 260, 12);

        // 10 distinct cycling idle animations when chilling in idle state!
        let bobX = 0;
        let bobY = Math.sin((elapsed * Math.PI * 2) / meta.floatSpeedSec) * meta.floatAmpPx;
        let idleTiltExtra = 0;
        let idleScaleX = 0;
        let idleScaleY = 0;
        let idleLookX = 0;
        let idleLookY = 0;

        if (state === 'idle') {
          const cycleSlot = Math.floor(elapsed / 6.5) % 10;
          const localT = elapsed % 6.5;

          if (cycleSlot === 0) {
            // 1. float_breathe — serene float + gentle breathing
            bobY = Math.sin((elapsed * Math.PI * 2) / 4.4) * 5.5;
          } else if (cycleSlot === 1) {
            // 2. curious_peek — leans left/right peering around curiously
            const sway = Math.sin(localT * 1.9);
            bobX = sway * 8;
            bobY = Math.abs(sway) * -2.8;
            idleTiltExtra = sway * 8.5;
            idleLookX = sway * 3.8;
            idleLookY = -1.2;
          } else if (cycleSlot === 2) {
            // 3. happy_bob — playful double-hop bounce & wiggle
            const hop = Math.abs(Math.sin(localT * 3.6));
            bobY = -hop * 10.5;
            idleTiltExtra = Math.sin(localT * 3.6) * 6;
            idleScaleX = (1 - hop) * 0.055;
            idleScaleY = -(1 - hop) * 0.05;
          } else if (cycleSlot === 3) {
            // 4. figure_eight — graceful infinity loop drift
            bobX = Math.sin(localT * 1.55) * 9.5;
            bobY = Math.sin(localT * 3.1) * 4.8;
            idleTiltExtra = Math.cos(localT * 1.55) * 5.5;
          } else if (cycleSlot === 4) {
            // 5. spin_hop — energetic cute tilt-hop wobble
            const pulse = Math.max(0, Math.sin(localT * 2.6));
            bobY = -pulse * 9;
            idleTiltExtra = Math.sin(localT * 5.2) * 10 * pulse;
            idleScaleX = pulse * 0.04;
            idleScaleY = pulse * 0.04;
          } else if (cycleSlot === 5) {
            // 6. jelly_wobble — squishy alternating squash & stretch
            const w = Math.sin(localT * 5.5) * Math.exp(-((localT % 2.2) * 0.9));
            idleScaleX = w * 0.07;
            idleScaleY = -w * 0.07;
            bobY = Math.sin((elapsed * Math.PI * 2) / 3.6) * 4;
          } else if (cycleSlot === 6) {
            // 7. look_around — eyes scan left, right and up while head follows slightly
            const scan = Math.sin(localT * 1.3);
            idleLookX = scan * 5.5;
            idleLookY = Math.sin(localT * 0.65) * -2.5;
            idleTiltExtra = scan * 3.5;
            bobY = Math.sin((elapsed * Math.PI * 2) / 4.4) * 4;
          } else if (cycleSlot === 7) {
            // 8. shimmy — quick happy side-to-side dance
            bobX = Math.sin(localT * 9) * 4.5;
            bobY = -Math.abs(Math.sin(localT * 4.5)) * 3;
            idleTiltExtra = Math.sin(localT * 9) * 5;
          } else if (cycleSlot === 8) {
            // 9. stretch_up — slow rise tall, hold, then settle back
            const rise = Math.sin(Math.min(localT / 6.5, 1) * Math.PI);
            idleScaleY = rise * 0.07;
            idleScaleX = -rise * 0.04;
            bobY = -rise * 7;
          } else {
            // 10. lazy_roll — slow sleepy roll side to side with a drift
            bobX = Math.sin(localT * 0.9) * 6;
            idleTiltExtra = Math.sin(localT * 0.9) * 13;
            bobY = Math.sin((elapsed * Math.PI * 2) / 5.2) * 3.5;
          }
        }

        // Natural randomized blinking
        let blink = 0;
        const bt = blinkTimerRef.current;
        if (elapsed >= bt.nextAt && bt.startedAt < 0) {
          bt.startedAt = elapsed;
        }
        if (bt.startedAt >= 0) {
          const bElapsed = elapsed - bt.startedAt;
          const duration = 0.16;
          if (bElapsed <= duration) {
            blink = Math.sin((bElapsed / duration) * Math.PI);
          } else {
            bt.startedAt = -1;
            if (bt.doubleNext) {
              bt.doubleNext = false;
              bt.nextAt = elapsed + 0.14;
            } else {
              bt.doubleNext = Math.random() < 0.22;
              bt.nextAt = elapsed + 2.4 + Math.random() * 2.8;
            }
          }
        }

        // Error brief horizontal wobble decay
        let wobbleX = 0;
        if (errorShakeRef.current > 0) {
          errorShakeRef.current = Math.max(0, errorShakeRef.current - dt);
          wobbleX = Math.sin(errorShakeRef.current * 44) * errorShakeRef.current * 9;
        }

        const poke = pokeSpring.current.value;
        const audioScale = state === 'listening' ? audioLevel * 0.065 : 0;
        const scaleX = 1 + poke * 0.08 + audioScale + idleScaleX + (hoverRef.current ? 0.025 : 0);
        const scaleY = 1 - poke * 0.065 + audioScale + idleScaleY + (hoverRef.current ? 0.025 : 0);

        setFrame({
          timeSec: elapsed,
          gazeX: gazeXSpring.current.value + wobbleX + idleLookX,
          gazeY: gazeYSpring.current.value + idleLookY,
          blink,
          bobX,
          bobY,
          tiltDeg: tiltSpring.current.value + idleTiltExtra,
          scaleX,
          scaleY,
          hovered: hoverRef.current,
        });
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [reducedMotion, state, meta.floatSpeedSec, meta.floatAmpPx, meta.headTiltDeg, interactive, gaze, audioLevel]);

  const handlePoke = () => {
    if (!interactive) return;
    pokeSpring.current.velocity += 2.8;
    onPoke?.();
  };

  const blobPath = buildOrganicBlobPath(CX, CY, BASE_R, frame.timeSec, {
    breathAmp: meta.breathAmp + (state === 'listening' ? audioLevel * 0.03 : 0),
    deformAmp: meta.deformAmp,
    scaleX: frame.scaleX,
    scaleY: frame.scaleY,
  });

  const clipId = `${idPrefix}-blob-clip`;
  const bodyGradId = `${idPrefix}-body-grad`;
  const auraGradId = `${idPrefix}-aura-grad`;
  const glossGradId = `${idPrefix}-gloss-grad`;
  const rimGradId = `${idPrefix}-rim-grad`;

  const clampedProgress =
    progress !== null && progress !== undefined && !Number.isNaN(progress)
      ? Math.max(0, Math.min(100, progress))
      : null;

  const isLoading = loading || meta.showIndeterminateByDefault || clampedProgress !== null;
  const shadowScale = 1 - frame.bobY * 0.02;
  const shadowOpacity = isLight
    ? state === 'sleeping'
      ? 0.14
      : 0.24 - frame.bobY * 0.01
    : state === 'sleeping'
      ? 0.24
      : 0.42 - frame.bobY * 0.015;

  const effectiveLabel = statusLabel ?? meta.defaultStatusText;

  // Status glyphs echoing the attached reference grid + viral mood pops
  const renderGlyph = () => {
    if (microMode) return null;

    if (state === 'idle' && mood !== 'none') {
      if (mood === 'wink' || mood === 'blush') {
        const beat = 1 + Math.sin(frame.timeSec * 6) * 0.1;
        return (
          <g transform={`translate(184, 58) scale(${beat.toFixed(2)})`}>
            <path
              d="M 0 6 C -8 1 -11 -6 -5.5 -9 C -2.2 -10.5 0 -7.5 0 -6 C 0 -7.5 2.2 -10.5 5.5 -9 C 11 -6 8 1 0 6 Z"
              fill={mood === 'blush' ? '#F472B6' : isLight ? '#E0569C' : '#F49AC2'}
            />
          </g>
        );
      }
      if (mood === 'excited') {
        return (
          <g stroke={isLight ? '#4F64C4' : '#E3E8FF'} strokeWidth="3.2" strokeLinecap="round">
            <line x1="176" y1="64" x2="188" y2="50" />
            <line x1="184" y1="74" x2="198" y2="66" />
          </g>
        );
      }
      if (mood === 'surprised') {
        return (
          <text
            x="182"
            y="62"
            fill={isLight ? '#D9467A' : '#F9A8D4'}
            fontSize="28"
            fontWeight="800"
            fontFamily="ui-rounded, Inter, system-ui, sans-serif"
          >
            !
          </text>
        );
      }
      if (mood === 'curious_tilt') {
        return (
          <text
            x="179"
            y="63"
            fill={isLight ? '#5E53B8' : '#C4B5FD'}
            fontSize="28"
            fontWeight="700"
            fontFamily="ui-rounded, Inter, system-ui, sans-serif"
            transform="rotate(10 185 52)"
          >
            ?
          </text>
        );
      }
      if (mood === 'starstruck') {
        const s = 0.92 + Math.sin(frame.timeSec * 5) * 0.16;
        return (
          <g transform={`translate(185, 56) scale(${s.toFixed(2)})`}>
            <path
              d="M 0 -12 Q 1.8 -1.8 12 0 Q 1.8 1.8 0 12 Q -1.8 1.8 -12 0 Q -1.8 -1.8 0 -12 Z"
              fill={isLight ? '#C99F45' : '#F6E2A8'}
            />
          </g>
        );
      }
    }

    if (meta.glyph === 'none') return null;

    if (meta.glyph === 'sparkle') {
      const pulse = 0.85 + Math.sin(frame.timeSec * 3.1) * 0.16;
      const color =
        state === 'completed'
          ? isLight
            ? '#C99F45'
            : '#F3DFAC'
          : isLight
            ? '#6D7FDA'
            : '#D5D9FF';
      return (
        <g
          transform={`translate(185, 58) scale(${pulse.toFixed(3)})`}
          className="ai-orb-glyph"
        >
          <path
            d="M 0 -10.5 Q 1.6 -1.6 10.5 0 Q 1.6 1.6 0 10.5 Q -1.6 1.6 -10.5 0 Q -1.6 -1.6 0 -10.5 Z"
            fill={color}
          />
          {state === 'completed' && (
            <path
              d="M -20 -18 Q -19 -13.5 -14.5 -13 Q -19 -12.5 -20 -8 Q -21 -12.5 -25.5 -13 Q -21 -13.5 -20 -18 Z"
              fill={isLight ? '#8E9CE6' : '#FFFFFF'}
              opacity="0.9"
            />
          )}
        </g>
      );
    }

    if (meta.glyph === 'question') {
      return (
        <text
          x="178"
          y="64"
          fill={isLight ? '#5E53B8' : '#D4CEFF'}
          fontSize="30"
          fontWeight="700"
          fontFamily="ui-rounded, 'SF Pro Rounded', Inter, system-ui, sans-serif"
          style={{
            transformOrigin: '185px 52px',
            transform: `rotate(${(8 + Math.sin(frame.timeSec * 2.2) * 4).toFixed(1)}deg)`,
          }}
        >
          ?
        </text>
      );
    }

    if (meta.glyph === 'alert') {
      return (
        <text
          x="182"
          y="64"
          fill={isLight ? '#BA4E78' : '#F0B8CC'}
          fontSize="28"
          fontWeight="700"
          fontFamily="ui-rounded, Inter, system-ui, sans-serif"
        >
          !
        </text>
      );
    }

    if (meta.glyph === 'sleep') {
      const drift = (frame.timeSec * 8) % 18;
      return (
        <g
          fill={isLight ? '#6572AC' : '#9DA8DA'}
          fontFamily="ui-rounded, Inter, system-ui, sans-serif"
          fontWeight="700"
        >
          <text x="166" y={70 - drift * 0.65} fontSize="14" opacity={0.75 - drift * 0.025}>
            z
          </text>
          <text x="180" y={56 - drift * 0.5} fontSize="20" opacity={0.9 - drift * 0.03}>
            Z
          </text>
        </g>
      );
    }

    if (meta.glyph === 'wave') {
      const wavePulse = 0.5 + audioLevel * 0.5;
      return (
        <g
          fill="none"
          stroke={isLight ? '#4888D6' : '#9AD0FF'}
          strokeWidth="2.4"
          strokeLinecap="round"
        >
          <path d="M 192 98 Q 200 114 192 130" opacity={0.35 + wavePulse * 0.4} />
          <path d="M 201 90 Q 212 114 201 138" opacity={0.2 + wavePulse * 0.45} />
          <path d="M 48 98 Q 40 114 48 130" opacity={0.35 + wavePulse * 0.4} />
        </g>
      );
    }

    if (meta.glyph === 'scan') {
      const angle = frame.timeSec * 140;
      return (
        <g transform={`translate(184, 58) rotate(${angle.toFixed(1)})`} opacity="0.88">
          <circle
            r="7"
            fill="none"
            stroke={isLight ? '#3B82D6' : '#8AD0FF'}
            strokeWidth="2"
            strokeDasharray="16 8"
          />
          <circle r="2.2" fill={isLight ? '#3049A8' : '#FFFFFF'} />
        </g>
      );
    }

    return null;
  };

  return (
    <div
      ref={rootRef}
      className={`ai-orb-root ai-orb-root--${pillPlacement} ai-orb-root--${surfaceTheme} ${interactive ? 'ai-orb-root--interactive' : ''} ${className}`}
      style={style}
      role="status"
      aria-live="polite"
      aria-label={
        clampedProgress !== null
          ? `${meta.ariaLabel}, ${Math.round(clampedProgress)}%`
          : meta.ariaLabel
      }
      aria-valuenow={clampedProgress !== null ? Math.round(clampedProgress) : undefined}
      onMouseEnter={() => {
        hoverRef.current = true;
      }}
      onMouseLeave={() => {
        hoverRef.current = false;
      }}
      onClick={interactive ? handlePoke : undefined}
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 240 240"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="ai-orb-svg"
        style={{ overflow: 'visible' }}
      >
        <defs>
          <clipPath id={clipId}>
            <path d={blobPath} />
          </clipPath>

          {/* Soft ambient halo glow behind orb */}
          <radialGradient id={auraGradId} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor={meta.accentHex} stopOpacity={meta.glowOpacity * 0.45} />
            <stop offset="56%" stopColor="#FFFFFF" stopOpacity={meta.glowOpacity * 0.22} />
            <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
          </radialGradient>

          {/* Signature glossy pure-white spherical gradient */}
          <radialGradient id={bodyGradId} cx="36%" cy="24%" r="76%">
            <stop offset="0%" stopColor={ORB_BODY_PALETTE.highlight} />
            <stop offset="30%" stopColor={ORB_BODY_PALETTE.pearl} />
            <stop offset="60%" stopColor={ORB_BODY_PALETTE.lavender} />
            <stop offset="84%" stopColor={ORB_BODY_PALETTE.periwinkle} />
            <stop offset="100%" stopColor={ORB_BODY_PALETTE.skyBlue} />
          </radialGradient>

          {/* Studio upper-left gloss crescent */}
          <linearGradient id={glossGradId} x1="20%" y1="0%" x2="80%" y2="85%">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.62" />
            <stop offset="48%" stopColor="#FFFFFF" stopOpacity="0.1" />
            <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
          </linearGradient>

          {/* Delicate rim highlight */}
          <linearGradient id={rimGradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={isLight ? '#E4E4E7' : '#FFFFFF'} stopOpacity={isLight ? '0.6' : '0.85'} />
            <stop offset="50%" stopColor={isLight ? '#D4D4D8' : '#F4F4F5'} stopOpacity={isLight ? '0.45' : '0.4'} />
            <stop offset="100%" stopColor={isLight ? '#A1A1AA' : '#E4E4E7'} stopOpacity={isLight ? '0.5' : '0.55'} />
          </linearGradient>
        </defs>

        {/* 1. Ambient soft aura */}
        <circle cx={CX} cy={CY} r={104} fill={`url(#${auraGradId})`} />

        {/* 2. Soft floor hover shadow */}
        {showShadow && (
          <ellipse
            cx={CX}
            cy={204}
            rx={52 * shadowScale}
            ry={9.5 * shadowScale}
            fill="rgba(42, 46, 108, 0.55)"
            opacity={shadowOpacity}
            style={{ filter: 'blur(7px)' }}
          />
        )}

        {/* 3. Listening concentric acoustic ripple rings */}
        {state === 'listening' && !microMode && (
          <g className="ai-orb-audio-ripples">
            <circle
              cx={CX}
              cy={CY}
              r={BASE_R + 14 + audioLevel * 18 + Math.sin(frame.timeSec * 5) * 4}
              fill="none"
              stroke="#8EC5FF"
              strokeWidth="1.5"
              opacity={0.28 + audioLevel * 0.3}
            />
          </g>
        )}

        {/* Main floating group */}
        <g transform={`translate(${frame.bobX.toFixed(2)}, ${frame.bobY.toFixed(2)})`}>
          {/* 4. Back half of orbital rings & rear moons */}
          <OrbRings
            idPrefix={`${idPrefix}-back`}
            layer="back"
            meta={meta}
            timeSec={frame.timeSec}
            progress={clampedProgress}
            loading={isLoading}
            audioLevel={audioLevel}
            microMode={microMode}
            isLight={isLight}
          />

          {/* 5. Sphere body + clipped curved suit + expressive face */}
          <g transform={`rotate(${frame.tiltDeg.toFixed(2)} ${CX} ${CY})`}>
            <path d={blobPath} fill={`url(#${bodyGradId})`} />

            {/* Subtle internal ambient shading for plump 3D sphere depth */}
            <path
              d={blobPath}
              fill="none"
              stroke={`url(#${rimGradId})`}
              strokeWidth={microMode ? 2.4 : 2.0}
            />

            {/* Clipped surface layer — physically moves & deforms with sphere! */}
            <g clipPath={`url(#${clipId})`}>
              {/* Expressive face — sits cleanly in unobstructed upper hemisphere */}
              <OrbFace
                meta={meta}
                mood={mood}
                gazeX={frame.gazeX}
                gazeY={frame.gazeY}
                blink={frame.blink}
                timeSec={frame.timeSec}
                audioLevel={audioLevel}
                microMode={microMode}
                faceCenterY={variant === 'suit' ? 102 : 112}
              />

              {/* Curved miniature university suit overlay */}
              {variant === 'suit' && (
                <OrbSuitLayer
                  idPrefix={idPrefix}
                  offsetX={frame.gazeX / 8}
                  offsetY={frame.gazeY / 8}
                  microMode={microMode}
                  dimmed={state === 'sleeping'}
                />
              )}

              {/* Subtle glossy studio specular highlight across top-left curve */}
              <ellipse
                cx={98}
                cy={76}
                rx={34}
                ry={18}
                transform="rotate(-24 98 76)"
                fill={`url(#${glossGradId})`}
              />
            </g>
          </g>

          {/* 6. Front half of orbital rings, front moons & live progress comet */}
          <OrbRings
            idPrefix={`${idPrefix}-front`}
            layer="front"
            meta={meta}
            timeSec={frame.timeSec}
            progress={clampedProgress}
            loading={isLoading}
            audioLevel={audioLevel}
            microMode={microMode}
            isLight={isLight}
          />

          {/* 7. Signature floating status glyph (✦ / ? / zZ / ! / scan / wave) */}
          {renderGlyph()}
        </g>
      </svg>

      {/* Optional compact frosted Work-in-Progress / loading bar pill */}
      {showStatusPill && (
        <div className="ai-orb-pill" style={{ borderColor: meta.accentSoftHex }}>
          <div className="ai-orb-pill__row">
            <span
              className="ai-orb-pill__dot"
              style={{
                backgroundColor: meta.accentHex,
                boxShadow: `0 0 8px ${meta.accentHex}`,
              }}
            />
            <span className="ai-orb-pill__label">{effectiveLabel}</span>
            {clampedProgress !== null && (
              <span className="ai-orb-pill__pct">{Math.round(clampedProgress)}%</span>
            )}
          </div>
          {statusDetail && <div className="ai-orb-pill__detail">{statusDetail}</div>}
          {(isLoading || clampedProgress !== null) && state !== 'sleeping' && (
            <div className="ai-orb-pill__track">
              <div
                className={`ai-orb-pill__fill ${clampedProgress === null ? 'ai-orb-pill__fill--indeterminate' : ''}`}
                style={{
                  width: clampedProgress !== null ? `${clampedProgress}%` : undefined,
                  background: `linear-gradient(90deg, #98B2FF, ${meta.accentHex}, ${state === 'completed' ? '#F3DFAC' : '#FFFFFF'})`,
                }}
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
};
