import React from 'react';
import { buildEllipseArcPath, pointOnEllipse } from './orbPhysics';
import type { OrbStateMeta } from './types';

interface OrbRingsProps {
  idPrefix: string;
  layer: 'back' | 'front';
  meta: OrbStateMeta;
  timeSec: number;
  /** Determinate 0–100 progress, or null when indeterminate/idle */
  progress: number | null;
  /** Whether to show active loading arc (indeterminate or determinate) */
  loading: boolean;
  /** Audio energy 0..1 when listening */
  audioLevel?: number;
  microMode?: boolean;
  /** Optimize ring, bead, and particle contrast for light (white) vs dark surfaces */
  isLight?: boolean;
}

const CX = 120;
const CY = 114;
const RX = 95;
const RY = 31;

/**
 * Depth-sorted orbital ring system (back half behind sphere, front half in front)
 * with an integrated Work-in-Progress / loading bar curved seamlessly onto the orbit.
 */
export const OrbRings: React.FC<OrbRingsProps> = ({
  idPrefix,
  layer,
  meta,
  timeSec,
  progress,
  loading,
  audioLevel = 0,
  microMode = false,
  isLight = true,
}) => {
  const isBack = layer === 'back';
  const tilt = meta.orbitTiltDeg + Math.sin(timeSec * 0.45) * 2.2;
  const arcGradId = `${idPrefix}-progress-grad`;
  const cometGlowId = `${idPrefix}-comet-glow`;

  const ringStrokeColor = isLight ? '#9E4046' : '#E5B8BC';
  const ringStrokeOpacity =
    meta.state === 'sleeping' ? (isLight ? 0.24 : 0.22) : isLight ? 0.44 : 0.4;
  const baseRingPath = isBack
    ? buildEllipseArcPath(CX, CY, RX, RY, 180, 360)
    : buildEllipseArcPath(CX, CY, RX, RY, 0, 180);

  // Orbiting moon beads driven smoothly by state speed
  const omega = (360 / meta.orbitSpeedSec) * timeSec;
  const moon1Angle = ((omega + 135) % 360 + 360) % 360;
  const moon2Angle = ((omega * 0.65 + 310) % 360 + 360) % 360;

  const moon1InBack = moon1Angle >= 180 && moon1Angle < 360;
  const moon2InBack = moon2Angle >= 180 && moon2Angle < 360;

  const moon1Pt = pointOnEllipse(CX, CY, RX, RY, moon1Angle);
  const moon2Pt = pointOnEllipse(CX, CY, RX, RY, moon2Angle);

  // Active progress / loading arc segments clipped cleanly to back or front layer
  const isDeterminate = progress !== null && progress >= 0;
  const showArc = loading || isDeterminate || meta.showIndeterminateByDefault || meta.state === 'completed';

  const renderProgressSegments = () => {
    if (!showArc) return null;

    const intervals: Array<{ start: number; end: number }> = [];
    let leadAngle: number | null = null;

    if (isDeterminate) {
      const pct = Math.max(0, Math.min(100, progress!));
      if (pct <= 0.1) return null;
      // Start from front-left (165°) so user immediately sees progress fill across the front first!
      const startDeg = 165;
      const sweep = (pct / 100) * 360;
      const endDeg = startDeg + sweep;
      leadAngle = ((endDeg % 360) + 360) % 360;

      // Split into front [0,180] and back [180,360] pieces cleanly
      for (let cursor = startDeg; cursor < endDeg; ) {
        const mod = ((cursor % 360) + 360) % 360;
        const inFront = mod < 180;
        const segBoundary = inFront ? 180 : 360;
        const step = Math.min(endDeg - cursor, segBoundary - mod);
        if ((inFront && !isBack) || (!inFront && isBack)) {
          intervals.push({ start: mod, end: mod + step });
        }
        cursor += step;
      }
    } else if (meta.state === 'completed') {
      intervals.push(isBack ? { start: 180, end: 360 } : { start: 0, end: 180 });
    } else if (meta.arcSweepDeg > 0) {
      const sweep = meta.arcSweepDeg;
      const startDeg = (((360 / meta.arcSpeedSec) * timeSec) % 360 + 360) % 360;
      const endDeg = startDeg + sweep;
      leadAngle = ((endDeg % 360) + 360) % 360;

      for (let cursor = startDeg; cursor < endDeg; ) {
        const mod = ((cursor % 360) + 360) % 360;
        const inFront = mod < 180;
        const segBoundary = inFront ? 180 : 360;
        const step = Math.min(endDeg - cursor, segBoundary - mod);
        if ((inFront && !isBack) || (!inFront && isBack)) {
          intervals.push({ start: mod, end: mod + step });
        }
        cursor += step;
      }
    }

    const leadInThisLayer =
      leadAngle !== null && ((isBack && leadAngle >= 180) || (!isBack && leadAngle < 180));
    const leadPt = leadAngle !== null ? pointOnEllipse(CX, CY, RX, RY, leadAngle) : null;

    return (
      <g className="ai-orb-progress-arc">
        {intervals.map((seg, idx) => (
          <path
            key={idx}
            d={buildEllipseArcPath(CX, CY, RX, RY, seg.start, seg.end)}
            fill="none"
            stroke={`url(#${arcGradId})`}
            strokeWidth={microMode ? 4.2 : 3.2}
            strokeLinecap="round"
            opacity={meta.state === 'completed' ? 0.85 : isBack ? 0.6 : 0.96}
          />
        ))}
        {leadInThisLayer && leadPt && !microMode && (
          <g transform={`translate(${leadPt.x.toFixed(2)}, ${leadPt.y.toFixed(2)})`}>
            <circle r="8.5" fill={`url(#${cometGlowId})`} opacity="0.85" />
            <circle r="3.4" fill={isLight ? '#9E0B0F' : '#FFFFFF'} />
          </g>
        )}
      </g>
    );
  };

  // Secondary faint tilted ring visible during thinking/searching/processing
  const showSecondary = meta.secondaryRingOpacity > 0.14 && !microMode;
  const secondaryPath = isBack
    ? buildEllipseArcPath(CX, CY, RX * 0.82, RY * 1.48, 180, 360)
    : buildEllipseArcPath(CX, CY, RX * 0.82, RY * 1.48, 0, 180);

  // Delicate ambient floating dust particles
  const particles = !microMode
    ? Array.from({ length: meta.particleCount }, (_, idx) => {
        const seedAngle = (idx * 71 + timeSec * meta.particleSpeed * 38) % 360;
        const inBack = seedAngle >= 180;
        if (inBack !== isBack) return null;
        const radialBoost = 1.04 + (idx % 3) * 0.08 + (meta.state === 'listening' ? audioLevel * 0.09 : 0);
        const pt = pointOnEllipse(CX, CY, RX * radialBoost, RY * (1.2 + (idx % 2) * 0.35), seedAngle);
        const yDrift = Math.sin(timeSec * 1.8 + idx * 1.7) * 6;
        const r = idx % 3 === 0 ? 2.1 : 1.3;
        return (
          <circle
            key={idx}
            cx={pt.x}
            cy={pt.y + yDrift}
            r={r}
            fill={
              idx % 3 === 0
                ? '#00A8C0'
                : idx % 2 === 0
                  ? '#E69B1F'
                  : meta.accentHex
            }
            opacity={meta.state === 'sleeping' ? 0.25 : 0.48 + 0.35 * Math.sin(timeSec * 2.3 + idx)}
          />
        );
      })
    : null;

  return (
    <g className={`ai-orb-rings ai-orb-rings--${layer}`}>
      <defs>
        <linearGradient id={arcGradId} x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#9E0B0F" />
          <stop offset="55%" stopColor={isLight ? '#D1193E' : meta.accentHex} />
          <stop
            offset="100%"
            stopColor={
              meta.state === 'completed' || (progress ?? 0) >= 98
                ? '#E69B1F'
                : isLight
                  ? '#00A8C0'
                  : '#FFE08A'
            }
          />
        </linearGradient>
        <radialGradient id={cometGlowId}>
          <stop offset="0%" stopColor={isLight ? '#B8141A' : '#FFFFFF'} stopOpacity={isLight ? '0.72' : '0.95'} />
          <stop offset="45%" stopColor={meta.accentHex} stopOpacity="0.45" />
          <stop offset="100%" stopColor={meta.accentHex} stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* Secondary angled orbit for searching/processing depth */}
      {showSecondary && (
        <g transform={`rotate(${(tilt * -1.45).toFixed(2)} ${CX} ${CY})`}>
          <path
            d={secondaryPath}
            fill="none"
            stroke={isLight ? '#009EB6' : meta.accentHex}
            strokeWidth="1.05"
            strokeDasharray={meta.state === 'processing' ? '5 6' : undefined}
            opacity={isBack ? meta.secondaryRingOpacity * 0.6 : meta.secondaryRingOpacity}
          />
        </g>
      )}

      {/* Primary tilted orbital ring + integrated loading/progress arc */}
      <g transform={`rotate(${tilt.toFixed(2)} ${CX} ${CY})`}>
        <path
          d={baseRingPath}
          fill="none"
          stroke={ringStrokeColor}
          strokeWidth={microMode ? 1.8 : 1.25}
          strokeDasharray={meta.state === 'clarification' ? '4 5' : undefined}
          opacity={isBack ? ringStrokeOpacity * 0.55 : ringStrokeOpacity}
        />

        {renderProgressSegments()}

        {/* Primary pearl moon bead (KLH Crimson) */}
        {moon1InBack === isBack && (
          <g transform={`translate(${moon1Pt.x.toFixed(2)}, ${moon1Pt.y.toFixed(2)})`}>
            <circle
              r={microMode ? 4.4 : 6.4}
              fill={`url(#${cometGlowId})`}
              opacity={isBack ? 0.35 : 0.72}
            />
            <circle
              r={microMode ? 3.2 : 4.6}
              fill={isBack ? (isLight ? '#C9565B' : '#EB9BA0') : isLight ? '#A81014' : '#F8CFD1'}
              stroke={isLight ? '#FFFFFF' : undefined}
              strokeWidth={isLight ? 1 : undefined}
              opacity={meta.state === 'sleeping' ? 0.45 : isBack ? 0.72 : 0.96}
            />
          </g>
        )}

        {/* Secondary tiny moon bead (KLH geometric H teal) */}
        {!microMode && moon2InBack === isBack && (
          <circle
            cx={moon2Pt.x}
            cy={moon2Pt.y}
            r={isBack ? 1.9 : 2.6}
            fill={isLight ? '#00A8C0' : '#38D6EB'}
            opacity={meta.state === 'sleeping' ? 0.3 : isBack ? 0.56 : 0.9}
          />
        )}

        {particles}
      </g>
    </g>
  );
};
