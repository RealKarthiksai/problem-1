'use client';

import { useCallback, useEffect, useReducer, useRef } from 'react';
import {
  DEFAULT_COMPLETED_RETURN_MS,
  DEFAULT_INACTIVITY_SLEEP_MS,
  createInitialOrbContext,
  mapChatSSEToOrbEvent,
  reduceOrbMachine,
} from './orbStateMachine';
import type { OrbEvent, OrbMachineContext, OrbState } from './types';

export interface UseOrbControllerOptions {
  initialState?: OrbState;
  /** Auto-return from completed -> idle after ms (0 disables) */
  completedReturnMs?: number;
  /** Auto-sleep from idle -> sleeping after ms (0 disables) */
  inactivitySleepMs?: number;
}

/**
 * Event-driven React hook wrapping the AIAssistantOrb finite state machine,
 * auto-return timers, inactivity sleep, and FastAPI POST /api/chat SSE stream connector.
 */
export function useOrbController(options: UseOrbControllerOptions = {}) {
  const {
    initialState = 'idle',
    completedReturnMs = DEFAULT_COMPLETED_RETURN_MS,
    inactivitySleepMs = DEFAULT_INACTIVITY_SLEEP_MS,
  } = options;

  const [context, dispatch] = useReducer(
    (state: OrbMachineContext, event: OrbEvent) => reduceOrbMachine(state, event),
    initialState,
    (s) => createInitialOrbContext(s),
  );

  const accumulatedTextRef = useRef('');

  // Auto-return from completed -> idle after celebratory bounce
  useEffect(() => {
    if (context.state !== 'completed' || completedReturnMs <= 0) return;
    const timer = window.setTimeout(() => {
      dispatch({ type: 'COMPLETE_TIMEOUT' });
    }, completedReturnMs);
    return () => window.clearTimeout(timer);
  }, [context.state, context.enteredAt, completedReturnMs]);

  // Auto-sleep after extended inactivity while idle
  useEffect(() => {
    if (context.state !== 'idle' || inactivitySleepMs <= 0) return;
    const timer = window.setTimeout(() => {
      dispatch({ type: 'INACTIVITY_TIMEOUT' });
    }, inactivitySleepMs);
    return () => window.clearTimeout(timer);
  }, [context.state, context.enteredAt, inactivitySleepMs]);

  const setState = useCallback(
    (state: OrbState, opts?: { label?: string; detail?: string; progress?: number | null }) => {
      dispatch({ type: 'SET_STATE', state, ...opts });
    },
    [],
  );

  const setProgress = useCallback(
    (value: number | null, opts?: { label?: string; detail?: string; state?: OrbState }) => {
      dispatch({ type: 'SET_PROGRESS', value, ...opts });
    },
    [],
  );

  /**
   * Feeds a raw SSE frame from `POST /api/chat` (meta | token | done | error)
   * directly into the orb state machine.
   */
  const handleChatSSEFrame = useCallback(
    (eventName: string, payload: Record<string, unknown> | null | undefined) => {
      if (eventName === 'meta') {
        accumulatedTextRef.current = '';
      }
      if (eventName === 'token' && typeof payload?.text === 'string') {
        accumulatedTextRef.current += payload.text;
      }
      const event = mapChatSSEToOrbEvent(eventName, payload, accumulatedTextRef.current);
      if (event) {
        dispatch(event);
      }
    },
    [],
  );

  const beginQuery = useCallback((label?: string) => {
    accumulatedTextRef.current = '';
    dispatch({ type: 'SUBMIT_QUERY', label });
  }, []);

  const reset = useCallback(() => {
    accumulatedTextRef.current = '';
    dispatch({ type: 'RESET' });
  }, []);

  return {
    ...context,
    dispatch,
    setState,
    setProgress,
    beginQuery,
    handleChatSSEFrame,
    reset,
    isBusy:
      context.state === 'thinking' ||
      context.state === 'searching' ||
      context.state === 'processing' ||
      context.state === 'generating',
  };
}
