import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import { test } from 'node:test';

// Allow Node native TS execution to resolve extensionless relative imports like Next.js/bundler does
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('./') || specifier.startsWith('../')) {
      const parentDir = path.dirname(fileURLToPath(context.parentURL));
      const candidate = path.resolve(parentDir, `${specifier}.ts`);
      if (existsSync(candidate)) {
        return { url: pathToFileURL(candidate).href, shortCircuit: true };
      }
    }
    return nextResolve(specifier, context);
  },
});

const {
  clampProgress,
  createInitialOrbContext,
  mapChatSSEToOrbEvent,
  reduceOrbMachine,
} = await import('../frontend/components/ai-orb/orbStateMachine.ts');

const {
  buildEllipseArcPath,
  buildOrganicBlobPath,
  computePointerGaze,
  pointOnEllipse,
  stepSpring,
} = await import('../frontend/components/ai-orb/orbPhysics.ts');

const { ORB_STATES } = await import('../frontend/components/ai-orb/types.ts');
const { ORB_THEME } = await import('../frontend/components/ai-orb/orbThemes.ts');

test('all 10 states have complete theme metadata and distinct expressions', () => {
  assert.equal(ORB_STATES.length, 10);
  const eyePresets = new Set();
  for (const s of ORB_STATES) {
    const meta = ORB_THEME[s];
    assert.ok(meta, `Missing theme for ${s}`);
    assert.ok(meta.defaultStatusText.length > 0);
    assert.ok(meta.ariaLabel.length > 0);
    eyePresets.add(meta.eyePreset);
  }
  assert.equal(eyePresets.size, 10, 'Every state must have a distinct eye preset');
});

test('starts in idle with clean context', () => {
  const ctx = createInitialOrbContext('idle', 1000);
  assert.equal(ctx.state, 'idle');
  assert.equal(ctx.progress, null);
  assert.equal(ctx.transitionCount, 0);
});

test('handles full KLH voice + RAG SSE lifecycle', () => {
  let ctx = createInitialOrbContext('idle', 0);

  ctx = reduceOrbMachine(ctx, { type: 'START_LISTENING' }, 10);
  assert.equal(ctx.state, 'listening');

  ctx = reduceOrbMachine(ctx, { type: 'STOP_LISTENING' }, 20);
  assert.equal(ctx.state, 'thinking');

  ctx = reduceOrbMachine(ctx, { type: 'SUBMIT_QUERY' }, 30);
  assert.equal(ctx.state, 'searching');
  assert.equal(ctx.progress, null);

  const metaEvent = mapChatSSEToOrbEvent('meta', {
    conversation_id: 7,
    sources: [{ page: 11 }, { page: 14 }],
  });
  assert.ok(metaEvent);
  ctx = reduceOrbMachine(ctx, metaEvent, 40);
  assert.equal(ctx.state, 'processing');
  assert.equal(ctx.sourceCount, 2);
  assert.equal(ctx.progress, 45);

  const tok1 = mapChatSSEToOrbEvent('token', { text: 'Students ' });
  ctx = reduceOrbMachine(ctx, tok1, 50);
  assert.equal(ctx.state, 'generating');
  const p1 = ctx.progress;

  const tok2 = mapChatSSEToOrbEvent('token', { text: 'need 75% [p. 11].' });
  ctx = reduceOrbMachine(ctx, tok2, 60);
  assert.ok(ctx.progress >= p1 && ctx.progress <= 96);

  const doneEvent = mapChatSSEToOrbEvent('done', {}, 'Students need 75% [p. 11].');
  ctx = reduceOrbMachine(ctx, doneEvent, 70);
  assert.equal(ctx.state, 'completed');
  assert.equal(ctx.progress, 100);

  ctx = reduceOrbMachine(ctx, { type: 'COMPLETE_TIMEOUT' }, 80);
  assert.equal(ctx.state, 'idle');
  assert.equal(ctx.progress, null);
});

test('routes NO_ANSWER_TEXT response to clarification state', () => {
  let ctx = createInitialOrbContext('generating', 0);
  const doneEvent = mapChatSSEToOrbEvent(
    'done',
    {},
    'I could not find anything about that in the KLH handbook.',
  );
  ctx = reduceOrbMachine(ctx, doneEvent, 10);
  assert.equal(ctx.state, 'clarification');
  assert.equal(ctx.progress, null);
});

test('handles SSE error and resets cleanly on next query', () => {
  let ctx = createInitialOrbContext('searching', 0);
  const errEvent = mapChatSSEToOrbEvent('error', { error: 'Gemini timeout' });
  ctx = reduceOrbMachine(ctx, errEvent, 10);
  assert.equal(ctx.state, 'error');
  assert.equal(ctx.lastError, 'Gemini timeout');

  ctx = reduceOrbMachine(ctx, { type: 'SUBMIT_QUERY' }, 20);
  assert.equal(ctx.state, 'searching');
  assert.equal(ctx.lastError, null);
});

test('inactivity timeout sleeps only from idle and wakes on activity', () => {
  let busy = createInitialOrbContext('generating', 0);
  busy = reduceOrbMachine(busy, { type: 'INACTIVITY_TIMEOUT' }, 10);
  assert.equal(busy.state, 'generating');

  let idle = createInitialOrbContext('idle', 0);
  idle = reduceOrbMachine(idle, { type: 'INACTIVITY_TIMEOUT' }, 10);
  assert.equal(idle.state, 'sleeping');

  idle = reduceOrbMachine(idle, { type: 'WAKE' }, 20);
  assert.equal(idle.state, 'idle');
});

test('clamps determinate progress safely between 0 and 100', () => {
  assert.equal(clampProgress(-15), 0);
  assert.equal(clampProgress(42.5), 42.5);
  assert.equal(clampProgress(180), 100);
  assert.equal(clampProgress(null), null);
  assert.equal(clampProgress(undefined), null);
  assert.equal(clampProgress(Number.NaN), null);
});

test('physics helpers produce valid SVG paths, bounded gaze, and convergent spring', () => {
  const blob = buildOrganicBlobPath(120, 114, 62, 1.25);
  assert.ok(blob.startsWith('M ') && blob.endsWith('Z') && blob.includes('C '));

  const arc = buildEllipseArcPath(120, 114, 95, 31, 0, 180);
  assert.ok(arc.startsWith('M ') && arc.includes('A '));

  const pt = pointOnEllipse(120, 114, 95, 31, 0);
  assert.equal(Math.round(pt.x), 215);
  assert.equal(Math.round(pt.y), 114);

  const g = computePointerGaze(9999, -9999, 100, 100);
  assert.ok(g.x <= 1 && g.x > 0 && g.y >= -1 && g.y < 0);

  let spring = { value: 0, velocity: 0 };
  for (let i = 0; i < 60; i++) {
    spring = stepSpring(spring, 100, 1 / 60, 180, 18);
  }
  assert.ok(Math.abs(spring.value - 100) < 1.5, `Expected spring near 100, got ${spring.value}`);
});
