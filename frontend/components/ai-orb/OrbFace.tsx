import React from 'react';
import { ORB_BODY_PALETTE } from './orbThemes';
import type { OrbMood, OrbStateMeta } from './types';

interface OrbFaceProps {
  meta: OrbStateMeta;
  /** Optional viral desktop-pet micro-expression override */
  mood?: OrbMood;
  /** Gaze offset in px already scaled from spring (-9..9, -7..7) */
  gazeX: number;
  gazeY: number;
  /** 0 = open, 1 = fully closed blink */
  blink: number;
  /** Continuous elapsed seconds for subtle living eye micro-motion */
  timeSec: number;
  /** Audio energy 0..1 when listening */
  audioLevel?: number;
  /** Larger stroke contrast for tiny avatar sizes */
  microMode?: boolean;
  /** Vertical face shift (classic orb sits slightly lower; suited orb sits cleanly above collar) */
  faceCenterY?: number;
}

export const OrbFace: React.FC<OrbFaceProps> = ({
  meta,
  mood = 'none',
  gazeX,
  gazeY,
  blink,
  timeSec,
  audioLevel = 0,
  microMode = false,
  faceCenterY = 104,
}) => {
  const preset = meta.eyePreset;
  const activeMood: OrbMood =
    preset === 'relaxed' || preset === 'happy' ? mood : 'none';

  // Natural gentle autonomous scanning/looking movements layered onto user gaze
  let autoX = 0;
  let autoY = 0;
  if (activeMood === 'side_eye') {
    autoX = 8.2;
    autoY = -0.8;
  } else if (activeMood === 'smirk') {
    autoX = 4.2;
    autoY = -1.2;
  } else if (preset === 'upward') {
    autoX = 4.5 + Math.sin(timeSec * 1.1) * 2.2;
    autoY = -6.5 + Math.cos(timeSec * 0.85) * 1.2;
  } else if (preset === 'curious') {
    autoX = Math.sin(timeSec * 2.5) * 6.5;
    autoY = -1.5 + Math.cos(timeSec * 1.8) * 1.8;
  } else if (preset === 'friendly') {
    autoX = Math.sin(timeSec * 1.5) * 2.2;
    autoY = Math.sin(timeSec * 2.8) * 1.0;
  } else if (preset === 'clarify') {
    autoX = 3.2;
    autoY = -2.0;
  }

  const gx = gazeX + autoX;
  const gy = gazeY + autoY;

  // Slight spherical foreshortening so eyes look wrapped around a 3D ball
  const leftScaleX = 1 - Math.max(0, -gx) * 0.012;
  const rightScaleX = 1 - Math.max(0, gx) * 0.012;

  // Vertical squash for natural blinking (suppressed on arc/closed/mood eyes)
  const isArcEyes =
    preset === 'happy' ||
    preset === 'sleeping' ||
    activeMood === 'excited' ||
    activeMood === 'blush' ||
    activeMood === 'giggle';
  const openFactor = isArcEyes ? 1 : Math.max(0.08, 1 - blink * 0.92);

  // Spacing mirrors reference images closely (friendly close-set eyes)
  const eyeOffsetX = 16.5;
  const leftCx = 120 - eyeOffsetX + gx;
  const rightCx = 120 + eyeOffsetX + gx;
  const cy = faceCenterY + gy;

  // Shared dark charcoal fill matching the attached orb references
  const eyeFill = ORB_BODY_PALETTE.eyeDark;
  const strokeW = microMode ? 5.6 : 4.8;

  const renderEye = (side: 'left' | 'right') => {
    const x = side === 'left' ? leftCx : rightCx;
    const sX = side === 'left' ? leftScaleX : rightScaleX;

    // --- Trending Desktop-Pet Micro-Expressions ---
    if (activeMood === 'wink') {
      if (side === 'right') {
        // Iconic cheeky '<' wink from panel 7 of reference sheet!
        return (
          <path
            d={`M ${(x + 6.5).toFixed(2)} ${(cy - 6.8).toFixed(2)} L ${(x - 5.5).toFixed(2)} ${cy.toFixed(2)} L ${(x + 6.5).toFixed(2)} ${(cy + 6.8).toFixed(2)}`}
            fill="none"
            stroke={eyeFill}
            strokeWidth={strokeW}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        );
      }
      return (
        <g transform={`translate(${x.toFixed(2)}, ${cy.toFixed(2)}) rotate(-5) scale(${sX.toFixed(3)}, ${openFactor.toFixed(3)})`}>
          <rect x={-5.5} y={-9.6} width={11} height={19.2} rx={5.5} fill={eyeFill} />
          {!microMode && <ellipse cx={-2} cy={-4.6} rx={1.8} ry={2.6} fill={ORB_BODY_PALETTE.eyeHighlight} />}
        </g>
      );
    }

    if (activeMood === 'excited') {
      // Viral '> <' joyful squint from panel 3 of reference sheet!
      const pathD =
        side === 'left'
          ? `M ${(x - 6.5).toFixed(2)} ${(cy - 6.5).toFixed(2)} L ${(x + 5.5).toFixed(2)} ${cy.toFixed(2)} L ${(x - 6.5).toFixed(2)} ${(cy + 6.5).toFixed(2)}`
          : `M ${(x + 6.5).toFixed(2)} ${(cy - 6.5).toFixed(2)} L ${(x - 5.5).toFixed(2)} ${cy.toFixed(2)} L ${(x + 6.5).toFixed(2)} ${(cy + 6.5).toFixed(2)}`;
      return (
        <path
          d={pathD}
          fill="none"
          stroke={eyeFill}
          strokeWidth={strokeW}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      );
    }

    if (activeMood === 'surprised') {
      // Wide glossy O O eyes
      return (
        <g transform={`translate(${x.toFixed(2)}, ${cy.toFixed(2)}) scale(${sX.toFixed(3)}, ${openFactor.toFixed(3)})`}>
          <circle r={7.4} fill={eyeFill} />
          {!microMode && <circle cx={-2.2} cy={-2.5} r={2.3} fill="rgba(255,255,255,0.6)" />}
          {!microMode && <circle cx={2.4} cy={2.6} r={1.0} fill="rgba(255,255,255,0.35)" />}
        </g>
      );
    }

    if (activeMood === 'starstruck') {
      // Sparkling 4-point star glint inside glossy round eyes!
      return (
        <g transform={`translate(${x.toFixed(2)}, ${cy.toFixed(2)}) scale(${sX.toFixed(3)}, ${openFactor.toFixed(3)})`}>
          <circle r={8.0} fill={eyeFill} />
          <path
            d="M 0 -5.2 Q 0.9 -0.9 5.2 0 Q 0.9 0.9 0 5.2 Q -0.9 0.9 -5.2 0 Q -0.9 -0.9 0 -5.2 Z"
            fill="#F6E2A8"
            transform={`rotate(${(Math.sin(timeSec * 4) * 10).toFixed(1)})`}
          />
        </g>
      );
    }

    if (activeMood === 'blush' || activeMood === 'giggle') {
      const bounce = activeMood === 'giggle' ? Math.sin(timeSec * 16) * 1.4 : 0;
      return (
        <path
          d={`M ${(x - 8.5).toFixed(2)} ${(cy + 2.8 + bounce).toFixed(2)} Q ${x.toFixed(2)} ${(cy - 8.8 + bounce).toFixed(2)} ${(x + 8.5).toFixed(2)} ${(cy + 2.8 + bounce).toFixed(2)}`}
          fill="none"
          stroke={eyeFill}
          strokeWidth={strokeW}
          strokeLinecap="round"
        />
      );
    }

    if (activeMood === 'sleepy_yawn') {
      return (
        <g transform={`translate(${x.toFixed(2)}, ${(cy + 2).toFixed(2)}) scale(${sX.toFixed(3)}, 1)`}>
          <path
            d="M -7.5 -2 Q 0 1 7.5 -2 L 7.5 1.8 Q 0 5.5 -7.5 1.8 Z"
            fill={eyeFill}
            opacity="0.86"
          />
        </g>
      );
    }

    if (activeMood === 'side_eye') {
      // Iconic trending deadpan flat-top side-eye!
      return (
        <g transform={`translate(${x.toFixed(2)}, ${cy.toFixed(2)}) scale(${sX.toFixed(3)}, ${openFactor.toFixed(3)})`}>
          <rect x={-5.8} y={-4.6} width={11.6} height={11.2} rx={4.5} fill={eyeFill} />
          <line x1={-7.5} y1={-5.0} x2={7.5} y2={-5.0} stroke={eyeFill} strokeWidth={2.8} strokeLinecap="round" />
          {!microMode && <circle cx={2.2} cy={0.5} r={1.6} fill="rgba(255,255,255,0.45)" />}
        </g>
      );
    }

    if (activeMood === 'smirk') {
      const h = side === 'left' ? 12.2 : 16.5;
      const tilt = side === 'left' ? 8 : -10;
      return (
        <g transform={`translate(${x.toFixed(2)}, ${cy.toFixed(2)}) rotate(${tilt}) scale(${sX.toFixed(3)}, ${openFactor.toFixed(3)})`}>
          <rect x={-5.2} y={-h / 2} width={10.4} height={h} rx={5.2} fill={eyeFill} />
          {!microMode && <ellipse cx={1.4} cy={-h * 0.22} rx={1.6} ry={2.2} fill={ORB_BODY_PALETTE.eyeHighlight} />}
        </g>
      );
    }

    if (activeMood === 'curious_tilt') {
      const r = side === 'left' ? 4.4 : 7.2;
      return (
        <g transform={`translate(${x.toFixed(2)}, ${(cy + (side === 'left' ? 1.5 : -1)).toFixed(2)}) scale(${sX.toFixed(3)}, ${openFactor.toFixed(3)})`}>
          <circle r={r} fill={eyeFill} />
          {!microMode && <circle cx={-1.6} cy={-1.8} r={r * 0.28} fill="rgba(255,255,255,0.42)" />}
        </g>
      );
    }

    if (preset === 'happy') {
      // Iconic thick joyful upward arcs (∩ ∩) from reference panels 2 & 6
      return (
        <path
          d={`M ${(x - 9).toFixed(2)} ${(cy + 3).toFixed(2)} Q ${x.toFixed(2)} ${(cy - 9.5).toFixed(2)} ${(x + 9).toFixed(2)} ${(cy + 3).toFixed(2)}`}
          fill="none"
          stroke={eyeFill}
          strokeWidth={strokeW}
          strokeLinecap="round"
        />
      );
    }

    if (preset === 'sleeping') {
      // Soft closed downward curved arcs (︶ ︶) from reference panel 9
      return (
        <path
          d={`M ${(x - 8.5).toFixed(2)} ${(cy + 1.5).toFixed(2)} Q ${x.toFixed(2)} ${(cy + 8.5).toFixed(2)} ${(x + 8.5).toFixed(2)} ${(cy + 1.5).toFixed(2)}`}
          fill="none"
          stroke={eyeFill}
          strokeWidth={microMode ? 4.8 : 4.0}
          strokeLinecap="round"
          opacity={0.82}
        />
      );
    }

    if (preset === 'confused') {
      // Concerned tilted asymmetric eyes matching panel 4
      const tilt = side === 'left' ? 18 : -16;
      const h = side === 'left' ? 14 : 11;
      const w = side === 'left' ? 10.5 : 9.8;
      return (
        <g transform={`translate(${x.toFixed(2)}, ${cy.toFixed(2)}) rotate(${tilt}) scale(${sX.toFixed(3)}, ${openFactor.toFixed(3)})`}>
          <rect
            x={-w / 2}
            y={-h / 2}
            width={w}
            height={h}
            rx={w / 2}
            fill={eyeFill}
          />
          {!microMode && openFactor > 0.45 && (
            <ellipse cx={-1.6} cy={-2.5} rx={1.6} ry={1.8} fill={ORB_BODY_PALETTE.eyeHighlight} />
          )}
        </g>
      );
    }

    if (preset === 'clarify') {
      // Curious look: one wide eye, one slightly narrowed eye
      const h = side === 'left' ? 13.5 : 19.5;
      const w = side === 'left' ? 10.5 : 11.4;
      const yShift = side === 'left' ? 1.4 : -1.0;
      const tilt = side === 'left' ? 6 : -6;
      return (
        <g transform={`translate(${x.toFixed(2)}, ${(cy + yShift).toFixed(2)}) rotate(${tilt}) scale(${sX.toFixed(3)}, ${openFactor.toFixed(3)})`}>
          <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={w / 2} fill={eyeFill} />
          {!microMode && openFactor > 0.45 && (
            <ellipse cx={-1.8} cy={-h * 0.22} rx={1.7} ry={2.4} fill={ORB_BODY_PALETTE.eyeHighlight} />
          )}
        </g>
      );
    }

    if (preset === 'focused') {
      // Focused narrowed horizontal-leaning pills during processing
      const w = 11.5;
      const h = 11.2;
      const tilt = side === 'left' ? 6 : -6;
      return (
        <g transform={`translate(${x.toFixed(2)}, ${cy.toFixed(2)}) rotate(${tilt}) scale(${sX.toFixed(3)}, ${openFactor.toFixed(3)})`}>
          <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={w / 2} fill={eyeFill} />
          {!microMode && openFactor > 0.45 && (
            <ellipse cx={-2} cy={-1.8} rx={1.7} ry={1.4} fill={ORB_BODY_PALETTE.eyeHighlight} />
          )}
        </g>
      );
    }

    if (preset === 'attentive') {
      // Slightly wider attentive oval eyes reactive to voice input
      const boost = 1 + audioLevel * 0.18;
      const w = 11.6 * boost;
      const h = 21.5 * boost;
      return (
        <g transform={`translate(${x.toFixed(2)}, ${cy.toFixed(2)}) rotate(${side === 'left' ? -3 : -2}) scale(${sX.toFixed(3)}, ${openFactor.toFixed(3)})`}>
          <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={w / 2} fill={eyeFill} />
          {!microMode && openFactor > 0.4 && (
            <ellipse cx={-2.1} cy={-h * 0.24} rx={2.0} ry={2.9} fill={ORB_BODY_PALETTE.eyeHighlight} />
          )}
        </g>
      );
    }

    // Default signature pill eyes (idle / upward / curious / friendly)
    const isCurious = preset === 'curious';
    const isFriendly = preset === 'friendly';
    const w = isCurious ? (side === 'right' ? 11.2 : 10.2) : 10.8;
    const h = isCurious
      ? side === 'right'
        ? 19.5
        : 17.0
      : isFriendly
        ? 17.6
        : preset === 'upward'
          ? 18.2
          : 19.2;
    const tilt = preset === 'relaxed' ? -7 : preset === 'upward' ? -5 : isFriendly ? -2 : 0;

    return (
      <g
        transform={`translate(${x.toFixed(2)}, ${cy.toFixed(2)}) rotate(${tilt}) scale(${sX.toFixed(3)}, ${openFactor.toFixed(3)})`}
      >
        <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={w / 2} fill={eyeFill} />
        {!microMode && openFactor > 0.45 && (
          <ellipse
            cx={-1.9}
            cy={-h * 0.24}
            rx={1.7}
            ry={2.6}
            fill={ORB_BODY_PALETTE.eyeHighlight}
          />
        )}
      </g>
    );
  };

  // Minimal expressive eyebrows (kept ultra-clean so character never feels cartoonish)
  const renderBrows = () => {
    if (microMode || preset === 'relaxed' || preset === 'sleeping') return null;

    const browColor = 'rgba(20, 24, 46, 0.72)';
    const bw = 2.4;

    if (preset === 'clarify') {
      return (
        <g fill="none" stroke={browColor} strokeWidth={bw} strokeLinecap="round">
          <path d={`M ${(leftCx - 7).toFixed(2)} ${(cy - 14.5).toFixed(2)} Q ${leftCx.toFixed(2)} ${(cy - 12.5).toFixed(2)} ${(leftCx + 7).toFixed(2)} ${(cy - 14.5).toFixed(2)}`} />
          <path d={`M ${(rightCx - 7.5).toFixed(2)} ${(cy - 19).toFixed(2)} Q ${rightCx.toFixed(2)} ${(cy - 24.5).toFixed(2)} ${(rightCx + 7.5).toFixed(2)} ${(cy - 18).toFixed(2)}`} />
        </g>
      );
    }

    if (preset === 'confused') {
      return (
        <g fill="none" stroke={browColor} strokeWidth={bw} strokeLinecap="round">
          <path d={`M ${(leftCx - 7.5).toFixed(2)} ${(cy - 12.5).toFixed(2)} Q ${leftCx.toFixed(2)} ${(cy - 17).toFixed(2)} ${(leftCx + 7).toFixed(2)} ${(cy - 15).toFixed(2)}`} />
          <path d={`M ${(rightCx - 7).toFixed(2)} ${(cy - 15).toFixed(2)} Q ${rightCx.toFixed(2)} ${(cy - 17).toFixed(2)} ${(rightCx + 7.5).toFixed(2)} ${(cy - 11.5).toFixed(2)}`} />
        </g>
      );
    }

    if (preset === 'focused') {
      return (
        <g fill="none" stroke={browColor} strokeWidth={bw} strokeLinecap="round">
          <line x1={leftCx - 6.8} y1={cy - 12.5} x2={leftCx + 6.5} y2={cy - 10.6} />
          <line x1={rightCx - 6.5} y1={cy - 10.6} x2={rightCx + 6.8} y2={cy - 12.5} />
        </g>
      );
    }

    if (preset === 'attentive' || preset === 'happy') {
      const lift = preset === 'happy' ? -14.5 : -17.5 - audioLevel * 2.5;
      return (
        <g fill="none" stroke={browColor} strokeWidth={2.0} strokeLinecap="round" opacity={preset === 'happy' ? 0.5 : 0.7}>
          <path d={`M ${(leftCx - 6).toFixed(2)} ${(cy + lift + 2).toFixed(2)} Q ${leftCx.toFixed(2)} ${(cy + lift - 2.5).toFixed(2)} ${(leftCx + 6).toFixed(2)} ${(cy + lift + 2).toFixed(2)}`} />
          <path d={`M ${(rightCx - 6).toFixed(2)} ${(cy + lift + 2).toFixed(2)} Q ${rightCx.toFixed(2)} ${(cy + lift - 2.5).toFixed(2)} ${(rightCx + 6).toFixed(2)} ${(cy + lift + 2).toFixed(2)}`} />
        </g>
      );
    }

    if (preset === 'upward' || preset === 'curious') {
      return (
        <g fill="none" stroke={browColor} strokeWidth={2.0} strokeLinecap="round" opacity={0.62}>
          <path d={`M ${(leftCx - 6).toFixed(2)} ${(cy - 15).toFixed(2)} Q ${leftCx.toFixed(2)} ${(cy - 18.2).toFixed(2)} ${(leftCx + 6).toFixed(2)} ${(cy - 15.5).toFixed(2)}`} />
          <path d={`M ${(rightCx - 6).toFixed(2)} ${(cy - 16.5).toFixed(2)} Q ${rightCx.toFixed(2)} ${(cy - 20.5).toFixed(2)} ${(rightCx + 6).toFixed(2)} ${(cy - 16).toFixed(2)}`} />
        </g>
      );
    }

    // Friendly (generating)
    return (
      <g fill="none" stroke={browColor} strokeWidth={1.8} strokeLinecap="round" opacity={0.46}>
        <path d={`M ${(leftCx - 5.5).toFixed(2)} ${(cy - 14.5).toFixed(2)} Q ${leftCx.toFixed(2)} ${(cy - 17).toFixed(2)} ${(leftCx + 5.5).toFixed(2)} ${(cy - 14.5).toFixed(2)}`} />
        <path d={`M ${(rightCx - 5.5).toFixed(2)} ${(cy - 14.5).toFixed(2)} Q ${rightCx.toFixed(2)} ${(cy - 17).toFixed(2)} ${(rightCx + 5.5).toFixed(2)} ${(cy - 14.5).toFixed(2)}`} />
      </g>
    );
  };

  // Very minimal restrained mouth keeping the refined Nosy/Orbit identity
  const renderMouth = () => {
    if (microMode) return null;
    const mx = 120 + gx * 0.82;
    const my = cy + 16.5;
    const mouthColor = 'rgba(20, 25, 48, 0.72)';

    if (activeMood === 'surprised' || activeMood === 'sleepy_yawn') {
      return (
        <ellipse
          cx={mx}
          cy={my + 1.5}
          rx={activeMood === 'sleepy_yawn' ? 4.4 : 3.4}
          ry={activeMood === 'sleepy_yawn' ? 5.8 : 4.6}
          fill={mouthColor}
          opacity={0.82}
        />
      );
    }
    if (activeMood === 'blush') {
      return (
        <path
          d={`M ${(mx - 6).toFixed(2)} ${my.toFixed(2)} Q ${(mx - 3).toFixed(2)} ${(my + 4).toFixed(2)} ${mx.toFixed(2)} ${my.toFixed(2)} Q ${(mx + 3).toFixed(2)} ${(my + 4).toFixed(2)} ${(mx + 6).toFixed(2)} ${my.toFixed(2)}`}
          fill="none"
          stroke={mouthColor}
          strokeWidth="2.0"
          strokeLinecap="round"
        />
      );
    }
    if (activeMood === 'smirk') {
      return (
        <path
          d={`M ${(mx - 5).toFixed(2)} ${(my + 1.6).toFixed(2)} Q ${(mx + 2).toFixed(2)} ${(my + 2.4).toFixed(2)} ${(mx + 7.5).toFixed(2)} ${(my - 2.6).toFixed(2)}`}
          fill="none"
          stroke={mouthColor}
          strokeWidth="2.2"
          strokeLinecap="round"
        />
      );
    }
    if (activeMood === 'side_eye') {
      return (
        <line
          x1={mx - 4.8}
          y1={my + 1}
          x2={mx + 5.2}
          y2={my + 1}
          stroke={mouthColor}
          strokeWidth="2.0"
          strokeLinecap="round"
        />
      );
    }
    if (activeMood === 'excited' || activeMood === 'giggle' || activeMood === 'starstruck') {
      return (
        <path
          d={`M ${(mx - 6.5).toFixed(2)} ${(my - 1).toFixed(2)} Q ${mx.toFixed(2)} ${(my + 7.2).toFixed(2)} ${(mx + 6.5).toFixed(2)} ${(my - 1).toFixed(2)}`}
          fill="none"
          stroke={mouthColor}
          strokeWidth="2.4"
          strokeLinecap="round"
        />
      );
    }
    if (activeMood === 'wink') {
      return (
        <path
          d={`M ${(mx - 5.2).toFixed(2)} ${(my - 0.5).toFixed(2)} Q ${(mx + 1).toFixed(2)} ${(my + 5.2).toFixed(2)} ${(mx + 6).toFixed(2)} ${(my - 1.5).toFixed(2)}`}
          fill="none"
          stroke={mouthColor}
          strokeWidth="2.2"
          strokeLinecap="round"
        />
      );
    }

    if (preset === 'happy') {
      return (
        <path
          d={`M ${(mx - 6.5).toFixed(2)} ${(my - 1).toFixed(2)} Q ${mx.toFixed(2)} ${(my + 6.5).toFixed(2)} ${(mx + 6.5).toFixed(2)} ${(my - 1).toFixed(2)}`}
          fill="none"
          stroke={mouthColor}
          strokeWidth="2.3"
          strokeLinecap="round"
        />
      );
    }
    if (preset === 'attentive') {
      const rx = 2.6 + audioLevel * 1.4;
      const ry = 2.6 + audioLevel * 2.1;
      return <ellipse cx={mx} cy={my + 1} rx={rx} ry={ry} fill={mouthColor} opacity={0.78} />;
    }
    if (preset === 'confused') {
      return (
        <path
          d={`M ${(mx - 6).toFixed(2)} ${(my + 1.5).toFixed(2)} Q ${(mx - 2).toFixed(2)} ${(my - 2).toFixed(2)} ${mx.toFixed(2)} ${(my + 1).toFixed(2)} T ${(mx + 6).toFixed(2)} ${(my + 0.5).toFixed(2)}`}
          fill="none"
          stroke={mouthColor}
          strokeWidth="2.0"
          strokeLinecap="round"
        />
      );
    }
    if (preset === 'clarify') {
      return (
        <path
          d={`M ${(mx - 4.5).toFixed(2)} ${(my + 1.5).toFixed(2)} Q ${(mx + 1).toFixed(2)} ${(my + 0.5).toFixed(2)} ${(mx + 5).toFixed(2)} ${(my - 1.5).toFixed(2)}`}
          fill="none"
          stroke={mouthColor}
          strokeWidth="2.0"
          strokeLinecap="round"
        />
      );
    }
    if (preset === 'focused') {
      return (
        <line
          x1={mx - 4.2}
          y1={my + 0.8}
          x2={mx + 4.2}
          y2={my + 0.8}
          stroke={mouthColor}
          strokeWidth="2.0"
          strokeLinecap="round"
          opacity={0.7}
        />
      );
    }
    if (preset === 'upward') {
      return (
        <circle cx={mx + 2.5} cy={my + 1} r={2.1} fill={mouthColor} opacity={0.55} />
      );
    }
    if (preset === 'friendly') {
      const talk = Math.abs(Math.sin(timeSec * 5.2)) * 1.4;
      return (
        <path
          d={`M ${(mx - 5.2).toFixed(2)} ${(my - 0.5).toFixed(2)} Q ${mx.toFixed(2)} ${(my + 4.2 + talk).toFixed(2)} ${(mx + 5.2).toFixed(2)} ${(my - 0.5).toFixed(2)}`}
          fill="none"
          stroke={mouthColor}
          strokeWidth="2.1"
          strokeLinecap="round"
          opacity={0.78}
        />
      );
    }
    if (preset === 'sleeping') {
      return (
        <path
          d={`M ${(mx - 3).toFixed(2)} ${(my + 1).toFixed(2)} Q ${mx.toFixed(2)} ${(my + 2.6).toFixed(2)} ${(mx + 3).toFixed(2)} ${(my + 1).toFixed(2)}`}
          fill="none"
          stroke={mouthColor}
          strokeWidth="1.6"
          strokeLinecap="round"
          opacity={0.48}
        />
      );
    }
    // Gentle minimal resting smile (idle / curious)
    return (
      <path
        d={`M ${(mx - 4.2).toFixed(2)} ${(my - 0.2).toFixed(2)} Q ${mx.toFixed(2)} ${(my + 2.6).toFixed(2)} ${(mx + 4.2).toFixed(2)} ${(my - 0.2).toFixed(2)}`}
        fill="none"
        stroke={mouthColor}
        strokeWidth="1.8"
        strokeLinecap="round"
        opacity={0.44}
      />
    );
  };

  return (
    <g className="ai-orb-face">
      {/* Subtle warm cheek glow on completed, blush, wink, excited, starstruck, giggle */}
      {(preset === 'happy' ||
        activeMood === 'blush' ||
        activeMood === 'wink' ||
        activeMood === 'excited' ||
        activeMood === 'starstruck' ||
        activeMood === 'giggle') &&
        !microMode && (
          <g opacity={activeMood === 'blush' ? 0.78 : 0.45}>
            <ellipse cx={leftCx - 9} cy={cy + 9} rx={7.2} ry={3.8} fill="#F49AC2" />
            <ellipse cx={rightCx + 9} cy={cy + 9} rx={7.2} ry={3.8} fill="#F49AC2" />
          </g>
        )}
      {renderBrows()}
      {renderEye('left')}
      {renderEye('right')}
      {renderMouth()}
    </g>
  );
};
