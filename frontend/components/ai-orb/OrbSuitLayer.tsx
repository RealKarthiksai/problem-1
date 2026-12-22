import React from 'react';
import { ORB_SUIT_PALETTE } from './orbThemes';

interface OrbSuitLayerProps {
  /** Stable unique prefix for SVG gradient IDs */
  idPrefix: string;
  /** Subtle parallax shift driven by gaze vector (-1..1) */
  offsetX?: number;
  offsetY?: number;
  /** Simplify ultra-fine stitches at tiny sizes (<= 44px) */
  microMode?: boolean;
  /** Dim slightly while sleeping */
  dimmed?: boolean;
}

/**
 * Miniature tailored university suit integrated directly onto the curved lower
 * hemisphere of the spherical blob (strictly no torso, arms, or legs).
 */
export const OrbSuitLayer: React.FC<OrbSuitLayerProps> = ({
  idPrefix,
  offsetX = 0,
  offsetY = 0,
  microMode = false,
  dimmed = false,
}) => {
  const blazerGradId = `${idPrefix}-blazer`;
  const lapelLeftGradId = `${idPrefix}-lapel-l`;
  const lapelRightGradId = `${idPrefix}-lapel-r`;
  const shirtGradId = `${idPrefix}-shirt`;
  const tieGradId = `${idPrefix}-tie`;
  const goldGradId = `${idPrefix}-gold`;

  const tx = offsetX * 2.2;
  const ty = offsetY * 1.4;

  return (
    <g
      className="ai-orb-suit"
      transform={`translate(${tx.toFixed(2)}, ${ty.toFixed(2)})`}
      style={{ opacity: dimmed ? 0.78 : 1, transition: 'opacity 320ms ease' }}
    >
      <defs>
        <radialGradient id={blazerGradId} cx="42%" cy="18%" r="76%">
          <stop offset="0%" stopColor={ORB_SUIT_PALETTE.blazerHighlight} />
          <stop offset="52%" stopColor={ORB_SUIT_PALETTE.blazerMid} />
          <stop offset="100%" stopColor={ORB_SUIT_PALETTE.blazerDark} />
        </radialGradient>

        <linearGradient id={lapelLeftGradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#223E73" />
          <stop offset="100%" stopColor={ORB_SUIT_PALETTE.blazerDark} />
        </linearGradient>

        <linearGradient id={lapelRightGradId} x1="100%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#1D3562" />
          <stop offset="100%" stopColor={ORB_SUIT_PALETTE.blazerDark} />
        </linearGradient>

        <linearGradient id={shirtGradId} x1="50%" y1="0%" x2="50%" y2="100%">
          <stop offset="0%" stopColor={ORB_SUIT_PALETTE.shirtLight} />
          <stop offset="100%" stopColor={ORB_SUIT_PALETTE.shirtShadow} />
        </linearGradient>

        <linearGradient id={tieGradId} x1="30%" y1="0%" x2="80%" y2="100%">
          <stop offset="0%" stopColor={ORB_SUIT_PALETTE.tieLight} />
          <stop offset="50%" stopColor={ORB_SUIT_PALETTE.tieMid} />
          <stop offset="100%" stopColor={ORB_SUIT_PALETTE.tieDark} />
        </linearGradient>

        <linearGradient id={goldGradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor={ORB_SUIT_PALETTE.goldLight} />
          <stop offset="55%" stopColor={ORB_SUIT_PALETTE.goldMid} />
          <stop offset="100%" stopColor={ORB_SUIT_PALETTE.goldDark} />
        </linearGradient>
      </defs>

      {/* Soft contact shadow cast onto the lower orb hemisphere */}
      <path
        d="M 52 135 C 76 146, 102 151, 120 151 C 138 151, 164 146, 188 135 L 188 148 L 52 148 Z"
        fill="rgba(16, 28, 56, 0.28)"
      />

      {/* Main curved navy blazer band wrapping the bottom sphere */}
      <path
        d="M 50 137 C 72 149, 97 154, 120 154 C 143 154, 168 149, 190 137 L 194 188 L 46 188 Z"
        fill={`url(#${blazerGradId})`}
      />

      {/* Subtle spherical specular fabric ridge along the blazer top edge */}
      {!microMode && (
        <path
          d="M 54 139.2 C 74 150.2, 98 154.6, 120 154.6 C 142 154.6, 166 150.2, 186 139.2"
          fill="none"
          stroke="rgba(182, 206, 255, 0.22)"
          strokeWidth="1.2"
          strokeLinecap="round"
        />
      )}

      {/* White curved shirt V-front */}
      <path
        d="M 97 148.5 C 107 151.5, 114 152.2, 120 152.2 C 126 152.2, 133 151.5, 143 148.5 L 125.5 184 L 114.5 184 Z"
        fill={`url(#${shirtGradId})`}
      />

      {/* Left crisp folded white shirt collar wing */}
      <path
        d="M 95.5 147.5 L 119.5 154.2 L 107.2 162.8 L 93.2 151.8 Z"
        fill={ORB_SUIT_PALETTE.shirtLight}
        stroke="rgba(148, 168, 206, 0.45)"
        strokeWidth="0.7"
        strokeLinejoin="round"
      />

      {/* Right crisp folded white shirt collar wing */}
      <path
        d="M 144.5 147.5 L 120.5 154.2 L 132.8 162.8 L 146.8 151.8 Z"
        fill="#EEF2FA"
        stroke="rgba(148, 168, 206, 0.45)"
        strokeWidth="0.7"
        strokeLinejoin="round"
      />

      {/* Left curved notched blazer lapel */}
      <path
        d="M 95 146.8 L 115.5 178.5 L 100.5 178.5 L 84 155.5 L 91.5 153 L 86 146 Z"
        fill={`url(#${lapelLeftGradId})`}
        stroke={ORB_SUIT_PALETTE.lapelEdge}
        strokeWidth={microMode ? 0.55 : 0.8}
        strokeLinejoin="round"
      />

      {/* Right curved notched blazer lapel */}
      <path
        d="M 145 146.8 L 124.5 178.5 L 139.5 178.5 L 156 155.5 L 148.5 153 L 154 146 Z"
        fill={`url(#${lapelRightGradId})`}
        stroke={ORB_SUIT_PALETTE.lapelEdge}
        strokeWidth={microMode ? 0.55 : 0.8}
        strokeLinejoin="round"
      />

      {/* Tie shadow underneath knot */}
      <path
        d="M 115.5 157.5 L 124.5 157.5 L 127.5 178 L 120 183 L 112.5 178 Z"
        fill="rgba(10, 19, 38, 0.24)"
        transform="translate(0.9, 1.2)"
      />

      {/* Muted steel-blue silk necktie blade */}
      <path
        d="M 116.2 158 L 123.8 158 L 126.4 176.5 L 120 182.2 L 113.6 176.5 Z"
        fill={`url(#${tieGradId})`}
      />

      {/* Subtle diagonal silk sheen on tie */}
      {!microMode && (
        <path
          d="M 117.2 162.5 L 123.2 160 M 115.6 168.5 L 124.5 164.8 M 115 174 L 125.1 169.8"
          stroke="rgba(196, 218, 255, 0.26)"
          strokeWidth="0.9"
          strokeLinecap="round"
        />
      )}

      {/* Tailored Windsor tie knot */}
      <path
        d="M 115.2 152.6 Q 120 151.4 124.8 152.6 L 123.4 159.2 Q 120 160.2 116.6 159.2 Z"
        fill={`url(#${tieGradId})`}
        stroke="rgba(205, 224, 255, 0.22)"
        strokeWidth="0.6"
      />

      {/* Subtle champagne-gold university shield lapel pin (blob's left chest) */}
      <g transform="translate(141.5, 160.5) rotate(-14)">
        <path
          d="M 0 -3.2 L 2.8 -2.1 L 2.4 1.3 C 2.1 2.7 1 3.7 0 4.2 C -1 3.7 -2.1 2.7 -2.4 1.3 L -2.8 -2.1 Z"
          fill={`url(#${goldGradId})`}
          stroke="rgba(255, 245, 216, 0.65)"
          strokeWidth="0.45"
        />
        {!microMode && (
          <path
            d="M 0 -1.6 L 0 2.2 M -1.3 -0.1 L 1.3 -0.1"
            stroke="rgba(90, 66, 24, 0.65)"
            strokeWidth="0.55"
            strokeLinecap="round"
          />
        )}
      </g>

      {/* Tiny crisp folded pocket square edge on blazer chest */}
      {!microMode && (
        <g transform="translate(151, 171.5) rotate(-15)">
          <path
            d="M -6.5 1.8 L -2.2 -1.6 L 0.5 0.6 L 3.8 -1.8 L 6.5 1.8 Z"
            fill="#ECF1FB"
            opacity="0.9"
          />
          <line
            x1="-7"
            y1="2.2"
            x2="7"
            y2="2.2"
            stroke="rgba(16, 30, 58, 0.7)"
            strokeWidth="1.2"
            strokeLinecap="round"
          />
        </g>
      )}
    </g>
  );
};
