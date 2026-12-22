import { ORB_THEME } from './orbThemes';
import type { OrbEvent, OrbMachineContext, OrbState } from './types';

/** Matches NO_ANSWER_TEXT in backend/app/routers/chat.py */
export const KLH_NO_ANSWER_MARKER = 'could not find anything about that in the klh handbook';

export const DEFAULT_COMPLETED_RETURN_MS = 2600;
export const DEFAULT_INACTIVITY_SLEEP_MS = 60000;

export function clampProgress(value: number | null | undefined): number | null {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return null;
  }
  return Math.max(0, Math.min(100, value));
}

export function createInitialOrbContext(
  initialState: OrbState = 'idle',
  now: number = Date.now(),
): OrbMachineContext {
  return {
    state: initialState,
    previousState: initialState,
    progress: null,
    statusLabel: ORB_THEME[initialState].defaultStatusText,
    statusDetail: '',
    tokenCount: 0,
    sourceCount: 0,
    lastError: null,
    transitionCount: 0,
    enteredAt: now,
  };
}

function transition(
  ctx: OrbMachineContext,
  nextState: OrbState,
  patch: Partial<OrbMachineContext>,
  now: number,
): OrbMachineContext {
  const changed = nextState !== ctx.state;
  return {
    ...ctx,
    previousState: changed ? ctx.state : ctx.previousState,
    state: nextState,
    statusLabel: patch.statusLabel ?? ORB_THEME[nextState].defaultStatusText,
    statusDetail: patch.statusDetail ?? (changed ? '' : ctx.statusDetail),
    progress: patch.progress !== undefined ? clampProgress(patch.progress) : ctx.progress,
    tokenCount: patch.tokenCount ?? ctx.tokenCount,
    sourceCount: patch.sourceCount ?? ctx.sourceCount,
    lastError: patch.lastError !== undefined ? patch.lastError : ctx.lastError,
    transitionCount: changed ? ctx.transitionCount + 1 : ctx.transitionCount,
    enteredAt: changed ? now : ctx.enteredAt,
  };
}

export function reduceOrbMachine(
  ctx: OrbMachineContext,
  event: OrbEvent,
  now: number = Date.now(),
): OrbMachineContext {
  switch (event.type) {
    case 'SET_STATE':
      return transition(
        ctx,
        event.state,
        {
          statusLabel: event.label,
          statusDetail: event.detail,
          progress: event.progress !== undefined ? event.progress : null,
          lastError: event.state === 'error' ? ctx.lastError : null,
        },
        now,
      );

    case 'START_LISTENING':
      return transition(
        ctx,
        'listening',
        {
          statusLabel: event.label ?? 'Listening to voice input…',
          statusDetail: '',
          progress: null,
          lastError: null,
        },
        now,
      );

    case 'STOP_LISTENING':
      if (ctx.state !== 'listening') return ctx;
      return transition(
        ctx,
        'thinking',
        {
          statusLabel: 'Understanding your question…',
          progress: null,
        },
        now,
      );

    case 'SUBMIT_QUERY':
      return transition(
        ctx,
        'searching',
        {
          statusLabel: event.label ?? 'Searching KLH handbook…',
          statusDetail: 'Hybrid vector + keyword search',
          progress: null,
          tokenCount: 0,
          sourceCount: 0,
          lastError: null,
        },
        now,
      );

    case 'SSE_META': {
      const count = event.sources?.length ?? 0;
      const detail =
        count > 0
          ? `Found ${count} handbook ${count === 1 ? 'excerpt' : 'excerpts'}`
          : 'No matching excerpts yet';
      return transition(
        ctx,
        'processing',
        {
          statusLabel: count > 0 ? 'Processing retrieved pages…' : 'Checking fallback guidance…',
          statusDetail: detail,
          sourceCount: count,
          progress: count > 0 ? 45 : 60,
        },
        now,
      );
    }

    case 'SSE_TOKEN': {
      const nextCount = ctx.tokenCount + 1;
      // Smooth soft-asymptotic determinate hint during streaming when total length is unknown
      const streamedProgress = Math.min(96, 52 + Math.round(44 * (1 - Math.exp(-nextCount / 18))));
      return transition(
        ctx,
        'generating',
        {
          statusLabel: 'Generating grounded answer…',
          statusDetail:
            ctx.sourceCount > 0 ? `Citing from ${ctx.sourceCount} handbook sources` : '',
          tokenCount: nextCount,
          progress: streamedProgress,
        },
        now,
      );
    }

    case 'SSE_DONE': {
      const textLower = (event.fullText ?? '').toLowerCase();
      const needsClarification =
        event.needsClarification === true || textLower.includes(KLH_NO_ANSWER_MARKER);

      if (needsClarification) {
        return transition(
          ctx,
          'clarification',
          {
            statusLabel: 'Need a bit more context',
            statusDetail: 'Try specifying the semester or section',
            progress: null,
          },
          now,
        );
      }

      return transition(
        ctx,
        'completed',
        {
          statusLabel: 'Answer ready!',
          statusDetail:
            ctx.sourceCount > 0 ? `Grounded in ${ctx.sourceCount} sources` : 'Completed',
          progress: 100,
        },
        now,
      );
    }

    case 'SET_PROGRESS': {
      const clamped = clampProgress(event.value);
      const nextState = event.state ?? (clamped === 100 ? 'completed' : ctx.state);
      return transition(
        ctx,
        nextState,
        {
          progress: clamped,
          statusLabel: event.label ?? ctx.statusLabel,
          statusDetail: event.detail ?? (clamped !== null ? `${Math.round(clamped)}% complete` : ''),
        },
        now,
      );
    }

    case 'ERROR':
      return transition(
        ctx,
        'error',
        {
          statusLabel: 'Could not complete request',
          statusDetail: event.message ?? 'Please try again',
          lastError: event.message ?? 'Unknown error',
          progress: null,
        },
        now,
      );

    case 'CLARIFY':
      return transition(
        ctx,
        'clarification',
        {
          statusLabel: event.message ?? 'Could you clarify that?',
          statusDetail: '',
          progress: null,
        },
        now,
      );

    case 'COMPLETE_TIMEOUT':
      if (ctx.state !== 'completed') return ctx;
      return transition(
        ctx,
        'idle',
        {
          progress: null,
          statusDetail: '',
        },
        now,
      );

    case 'INACTIVITY_TIMEOUT':
      if (ctx.state !== 'idle') return ctx;
      return transition(
        ctx,
        'sleeping',
        {
          progress: null,
          statusDetail: '',
        },
        now,
      );

    case 'WAKE':
      if (ctx.state !== 'sleeping') return ctx;
      return transition(
        ctx,
        'idle',
        {
          progress: null,
          statusDetail: '',
        },
        now,
      );

    case 'RESET':
      return createInitialOrbContext('idle', now);

    default:
      return ctx;
  }
}

/**
 * Adapter for FastAPI POST /api/chat SSE events (`meta`, `token`, `done`, `error`).
 * Translates raw SSE frames directly into OrbEvent objects.
 */
export function mapChatSSEToOrbEvent(
  eventName: string,
  payload: Record<string, unknown> | null | undefined,
  accumulatedText = '',
): OrbEvent | null {
  switch (eventName) {
    case 'meta':
      return {
        type: 'SSE_META',
        sources: Array.isArray(payload?.sources) ? (payload.sources as any) : [],
        conversationId:
          typeof payload?.conversation_id === 'number' ? payload.conversation_id : undefined,
      };
    case 'token':
      return {
        type: 'SSE_TOKEN',
        text: typeof payload?.text === 'string' ? payload.text : '',
      };
    case 'done':
      return {
        type: 'SSE_DONE',
        fullText: accumulatedText,
      };
    case 'error':
      return {
        type: 'ERROR',
        message: typeof payload?.error === 'string' ? payload.error : 'Stream interrupted',
      };
    default:
      return null;
  }
}
