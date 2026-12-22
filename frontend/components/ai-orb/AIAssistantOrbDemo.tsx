'use client';

import React, { useState } from 'react';
import { AIAssistantOrb } from './AIAssistantOrb';
import { ORB_THEME } from './orbThemes';
import { ORB_STATES, type OrbState, type OrbVariant } from './types';
import { useOrbController } from './useOrbController';

/**
 * Self-contained React demo screen to test every facial expression,
 * suit vs classic variant, loading progress bar, audio reactivity, and chatbot SSE lifecycle.
 */
export const AIAssistantOrbDemo: React.FC = () => {
  const orb = useOrbController({ initialState: 'idle', inactivitySleepMs: 0 });
  const [variant, setVariant] = useState<OrbVariant>('suit');
  const [size, setSize] = useState(190);
  const [audioLevel, setAudioLevel] = useState(0.4);
  const [manualProgress, setManualProgress] = useState<number | null>(null);

  const runSimulatedRAG = () => {
    orb.beginQuery('Searching KLH handbook…');
    setTimeout(() => {
      orb.handleChatSSEFrame('meta', {
        conversation_id: 1,
        sources: [{ page: 11 }, { page: 14 }, { page: 23 }],
      });
    }, 1500);
    setTimeout(() => orb.handleChatSSEFrame('token', { text: 'Students ' }), 2700);
    setTimeout(() => orb.handleChatSSEFrame('token', { text: 'must maintain ' }), 3300);
    setTimeout(() => orb.handleChatSSEFrame('token', { text: '75% attendance [p. 11].' }), 4000);
    setTimeout(() => orb.handleChatSSEFrame('done', {}), 4800);
  };

  return (
    <div
      style={{
        minHeight: '100vh',
        background: '#080B14',
        color: '#EDF1FF',
        padding: '36px 24px',
        fontFamily: 'Inter, system-ui, sans-serif',
      }}
    >
      <div style={{ maxWidth: 980, margin: '0 auto', display: 'grid', gap: 28 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 16 }}>
          <div>
            <h1 style={{ margin: 0, fontSize: 24, fontWeight: 650 }}>
              AIAssistantOrb — Professional Suit Edition
            </h1>
            <p style={{ margin: '6px 0 0', opacity: 0.7, fontSize: 14 }}>
              10 expressive states, curved miniature university suit, integrated orbital loading bar.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <button
              type="button"
              onClick={() => setVariant((v) => (v === 'suit' ? 'classic' : 'suit'))}
              style={{
                padding: '8px 14px',
                borderRadius: 10,
                border: '1px solid rgba(167,184,255,0.35)',
                background: 'rgba(22,29,56,0.85)',
                color: '#EDF1FF',
                cursor: 'pointer',
              }}
            >
              Variant: {variant === 'suit' ? 'University Suit' : 'Classic Orb'}
            </button>
            <button
              type="button"
              onClick={runSimulatedRAG}
              style={{
                padding: '8px 14px',
                borderRadius: 10,
                border: '1px solid rgba(216,185,121,0.45)',
                background: 'rgba(26,38,72,0.9)',
                color: '#F5E3B8',
                cursor: 'pointer',
              }}
            >
              Simulate KLH Chat Flow
            </button>
          </div>
        </div>

        {/* Hero preview stage */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            minHeight: 320,
            borderRadius: 24,
            border: '1px solid rgba(167,184,255,0.16)',
            background: 'radial-gradient(circle at 50% 45%, rgba(62,80,156,0.22), rgba(9,12,24,0.9) 70%)',
          }}
        >
          <AIAssistantOrb
            state={orb.state}
            size={size}
            variant={variant}
            progress={manualProgress ?? orb.progress}
            statusLabel={orb.statusLabel}
            statusDetail={orb.statusDetail}
            showStatusPill
            audioLevel={audioLevel}
          />
        </div>

        {/* 10 State selector pills */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {ORB_STATES.map((s: OrbState) => {
            const active = orb.state === s;
            return (
              <button
                key={s}
                type="button"
                onClick={() => {
                  setManualProgress(null);
                  orb.setState(s);
                }}
                style={{
                  padding: '8px 13px',
                  borderRadius: 10,
                  border: `1px solid ${active ? ORB_THEME[s].accentHex : 'rgba(167,184,255,0.2)'}`,
                  background: active ? 'rgba(116,138,225,0.24)' : 'rgba(14,19,36,0.75)',
                  color: '#EDF1FF',
                  cursor: 'pointer',
                  fontSize: 13,
                }}
              >
                {ORB_THEME[s].label}
              </button>
            );
          })}
        </div>

        {/* Sliders: size, progress bar, listening audio level */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 16 }}>
          <label style={{ display: 'grid', gap: 6, fontSize: 13, opacity: 0.9 }}>
            Size: {size}px
            <input
              type="range"
              min={28}
              max={260}
              value={size}
              onChange={(e) => setSize(Number(e.target.value))}
            />
          </label>
          <label style={{ display: 'grid', gap: 6, fontSize: 13, opacity: 0.9 }}>
            Orbital Progress: {manualProgress === null ? 'Auto / Indeterminate' : `${manualProgress}%`}
            <input
              type="range"
              min={0}
              max={100}
              value={manualProgress ?? 0}
              onChange={(e) => setManualProgress(Number(e.target.value))}
            />
          </label>
          <label style={{ display: 'grid', gap: 6, fontSize: 13, opacity: 0.9 }}>
            Audio Level (Listening): {Math.round(audioLevel * 100)}%
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(audioLevel * 100)}
              onChange={(e) => setAudioLevel(Number(e.target.value) / 100)}
            />
          </label>
        </div>
      </div>
    </div>
  );
};
