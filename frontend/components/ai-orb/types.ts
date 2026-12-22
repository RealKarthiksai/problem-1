export type OrbState =
  | 'idle'
  | 'listening'
  | 'thinking'
  | 'searching'
  | 'processing'
  | 'generating'
  | 'completed'
  | 'error'
  | 'clarification'
  | 'sleeping';

export const ORB_STATES: readonly OrbState[] = [
  'idle',
  'listening',
  'thinking',
  'searching',
  'processing',
  'generating',
  'completed',
  'error',
  'clarification',
  'sleeping',
] as const;

/** Viral / trending desktop-pet micro-expressions layered cleanly over idle roaming */
export type OrbMood =
  | 'none'
  | 'wink'
  | 'excited'
  | 'surprised'
  | 'smirk'
  | 'sleepy_yawn'
  | 'blush'
  | 'curious_tilt'
  | 'starstruck'
  | 'giggle'
  | 'side_eye';

export const ORB_RANDOM_MOODS: readonly Exclude<OrbMood, 'none'>[] = [
  'wink',
  'excited',
  'surprised',
  'smirk',
  'sleepy_yawn',
  'blush',
  'curious_tilt',
  'starstruck',
  'giggle',
  'side_eye',
] as const;

export type OrbVariant = 'suit' | 'classic';

export type OrbThemeMode = 'light' | 'dark';

export type OrbTrackingMode = 'pointer' | 'caret' | 'auto' | 'none';

export type OrbAnchorName =
  | 'hero'
  | 'composer'
  | 'streaming'
  | 'documents'
  | 'dock'
  | (string & {});

export interface OrbGaze {
  /** Normalized -1..1 horizontal gaze offset */
  x: number;
  /** Normalized -1..1 vertical gaze offset */
  y: number;
}

export interface OrbProgressOptions {
  /** 0..100 for determinate loading arc; null/undefined for indeterminate */
  value?: number | null;
  /** Force indeterminate spinner sweep even in calm states */
  indeterminate?: boolean;
  /** Optional concise step caption shown inside the status pill */
  label?: string;
  /** Optional sub-caption (e.g., "8 handbook excerpts") */
  detail?: string;
}

export interface OrbStateMeta {
  state: OrbState;
  label: string;
  defaultStatusText: string;
  ariaLabel: string;
  accentHex: string;
  accentSoftHex: string;
  glowOpacity: number;
  orbitSpeedSec: number;
  orbitTiltDeg: number;
  secondaryRingOpacity: number;
  particleSpeed: number;
  particleCount: number;
  breathAmp: number;
  deformAmp: number;
  floatAmpPx: number;
  floatSpeedSec: number;
  showIndeterminateByDefault: boolean;
  arcSweepDeg: number;
  arcSpeedSec: number;
  glyph: 'sparkle' | 'question' | 'sleep' | 'alert' | 'wave' | 'scan' | 'none';
  eyePreset:
    | 'relaxed'
    | 'attentive'
    | 'upward'
    | 'curious'
    | 'focused'
    | 'friendly'
    | 'happy'
    | 'confused'
    | 'clarify'
    | 'sleeping';
  headTiltDeg: number;
}

export interface AIAssistantOrbProps {
  /** Active facial expression & motion state */
  state?: OrbState;
  /** Rendered square dimension in px (scales cleanly 20px–400px+) */
  size?: number;
  /** Visual edition: professional university suit or classic glossy orb */
  variant?: OrbVariant;
  /** Surface theme optimization for crisp contrast on white or dark backgrounds */
  surfaceTheme?: OrbThemeMode;
  /** Determinate loading percentage (0–100); omit or null for indeterminate */
  progress?: number | null;
  /** Explicitly toggle active loading ring overlay */
  loading?: boolean;
  /** Optional caption shown when showStatusPill is enabled */
  statusLabel?: string;
  /** Optional secondary detail line inside status pill */
  statusDetail?: string;
  /** Show compact frosted-glass WIP/loading pill under or beside the orb */
  showStatusPill?: boolean;
  /** Pill placement relative to the orb */
  pillPlacement?: 'bottom' | 'right';
  /** Normalized microphone energy (0–1) for audio-reactive listening pulse */
  audioLevel?: number;
  /** Override facial expression with a playful trending desktop-pet mood */
  mood?: OrbMood;
  /** External controlled gaze vector (-1..1); overrides internal pointer tracking */
  gaze?: OrbGaze;
  /** Enable hover curiosity, click-to-poke squish, and pointer gaze tracking */
  interactive?: boolean;
  /** Gaze tracking strategy when interactive is enabled */
  trackingMode?: OrbTrackingMode;
  /** Render the subtle hovering ground shadow ellipse */
  showShadow?: boolean;
  /** Override OS prefers-reduced-motion */
  reducedMotion?: boolean;
  /** Optional callback fired when user clicks/pokes the orb */
  onPoke?: () => void;
  className?: string;
  style?: React.CSSProperties;
}

export interface OrbCompanionProps extends Omit<AIAssistantOrbProps, 'style'> {
  /** Active named DOM anchor matching data-orb-anchor="<name>" */
  anchor?: OrbAnchorName;
  /** Horizontal pixel offset from anchor target */
  offsetX?: number;
  /** Vertical pixel offset from anchor target */
  offsetY?: number;
  /** Automatically track active input/textarea caret when typing */
  trackTextCaret?: boolean;
  /** Automatically dim into sleeping after inactivity ms (0 disables) */
  sleepAfterMs?: number;
  /** Hide companion smoothly when true */
  hidden?: boolean;
  /** Callback when companion enters/exits sleep automatically */
  onStateRequest?: (nextState: OrbState) => void;
}

export interface ChatSourceMeta {
  page: number;
  section?: string | null;
  score?: number;
  snippet?: string;
}

export type OrbEvent =
  | { type: 'SET_STATE'; state: OrbState; label?: string; detail?: string; progress?: number | null }
  | { type: 'START_LISTENING'; label?: string }
  | { type: 'STOP_LISTENING' }
  | { type: 'SUBMIT_QUERY'; label?: string }
  | { type: 'SSE_META'; sources?: ChatSourceMeta[]; conversationId?: number }
  | { type: 'SSE_TOKEN'; text: string }
  | { type: 'SSE_DONE'; fullText?: string; needsClarification?: boolean }
  | { type: 'SET_PROGRESS'; value: number | null; label?: string; detail?: string; state?: OrbState }
  | { type: 'ERROR'; message?: string }
  | { type: 'CLARIFY'; message?: string }
  | { type: 'COMPLETE_TIMEOUT' }
  | { type: 'INACTIVITY_TIMEOUT' }
  | { type: 'WAKE' }
  | { type: 'RESET' };

export interface OrbMachineContext {
  state: OrbState;
  previousState: OrbState;
  progress: number | null;
  statusLabel: string;
  statusDetail: string;
  tokenCount: number;
  sourceCount: number;
  lastError: string | null;
  transitionCount: number;
  enteredAt: number;
}
