export { AIAssistantOrb } from './AIAssistantOrb';
export { AIAssistantOrbDemo } from './AIAssistantOrbDemo';
export { CursorBlobPet } from './CursorBlobPet';
export { OrbCompanion } from './OrbCompanion';
export { OrbFace } from './OrbFace';
export { OrbRings } from './OrbRings';
export { OrbSuitLayer } from './OrbSuitLayer';
export {
  DEFAULT_COMPLETED_RETURN_MS,
  DEFAULT_INACTIVITY_SLEEP_MS,
  KLH_NO_ANSWER_MARKER,
  clampProgress,
  createInitialOrbContext,
  mapChatSSEToOrbEvent,
  reduceOrbMachine,
} from './orbStateMachine';
export { ORB_BODY_PALETTE, ORB_SUIT_PALETTE, ORB_THEME } from './orbThemes';
export { ORB_RANDOM_MOODS, ORB_STATES } from './types';
export { useOrbController } from './useOrbController';
export type {
  AIAssistantOrbProps,
  ChatSourceMeta,
  OrbAnchorName,
  OrbCompanionProps,
  OrbEvent,
  OrbGaze,
  OrbMachineContext,
  OrbMood,
  OrbProgressOptions,
  OrbState,
  OrbStateMeta,
  OrbThemeMode,
  OrbTrackingMode,
  OrbVariant,
} from './types';
