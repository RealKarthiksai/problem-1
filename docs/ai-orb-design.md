# AI Assistant Orb — Professional Suit Edition
## Design, Motion & Integration Architecture

> **Status:** Standalone design & drop-in module (zero-conflict with in-progress `frontend/` and `backend/`).
> **Location:** `frontend/components/ai-orb/` (React/TS drop-in) + `orb-preview/index.html` (zero-build live preview).
> **Primary Visual Inspiration:** Notion AI's Nosy (expressive personality) × Orbit (Rest / Listen / Think) × KLH Academic Suit Edition (deep navy tailored blazer, white collar, muted blue tie, champagne-gold shield pin curving directly on the lower hemisphere of the glossy white-lavender-blue spherical blob).

---

## 1. Visual Identity & Strict Suit Constraints

### Preserved Original Silhouette
- Compact, glossy, slightly organic spherical blob (`viewBox="0 0 240 240"`, center `(120, 114)`, radius `62`).
- Upper ~68% hemisphere: pearlescent white highlight (`#FFFFFF`) blending smoothly through pale lavender (`#DCD6FF`) and periwinkle (`#A4B6FF`) into sky-blue (`#6E96F8`), soft inner rim glow, translucent upper-left studio specular crescent, resting above a soft indigo floor shadow (`cy=204`).
- **NO** human torso, arms, legs, neck, or humanoid proportions.

### Miniature Tailored University Suit (Curved Sphere Overlay)
- Rendered **inside the live blob `<clipPath>`** so it breathes, squishes, tilts, and deforms naturally with the sphere.
- Covers **only the lower ~32% front hemisphere** (`y ≈ 134–178`), keeping the face completely unobstructed.
- Components:
  1. **Deep Navy Blazer** (`#0B152A` → `#172B52` → `#0E1B36`) with curved spherical edge shading and faint top seam shadow.
  2. **Crisp White Shirt Collar & V-Front** (`#F6F8FD` with `#C7D3EA` soft fold shadow).
  3. **Muted Steel-Blue / Navy Silk Necktie** (`#315288` → `#192F57`) with Windsor knot, silk sheen highlight, and tapered blade following the sphere's curve.
  4. **Tiny Notched Lapels** with delicate silver stitching rim (`rgba(216, 228, 255, 0.32)`).
  5. **Subtle Champagne-Gold Shield Pin** (`#D8B979` → `#F4E1B2`) on the viewer's right lapel (blob's left chest) + restrained breast pocket square glint.

### Rendering Engine Choice: Layered SVG + CSS + rAF Spring Physics
| Candidate | Verdict | Rationale |
|---|---|---|
| **Rive** | Deferred | Requires external `.riv` binary asset & `@rive-app/react-canvas` runtime; harder to iterate with zero-dep drop-in while frontend is still being built. |
| **Three.js / WebGL** | Rejected | Heavy bundle, overkill for a 24–240px floating UI companion, crisp lapel/collar lines soften on DPR scaling. |
| **Layered SVG + CSS + `rAF` physics** | **Selected** | Zero external dependencies beyond `react`, razor-sharp at every size (24px→400px), true transparent background, depth-sorted back/front orbital rings, spherical `<clipPath>` contour deformation, exact SVG arc loading/progress ring, tiny CPU/GPU footprint, effortless `prefers-reduced-motion` support. |

---

## 2. The 10 Expressive States

| State | Facial Expression | Orbital Ring & Particles | Loading Ring Behavior | Typical KLH Chatbot Trigger |
|---|---|---|---|---|
| `idle` | Relaxed tilted pill eyes, faint calm smile | Slow gentle orbit (`12s`), calm sparkle `✦` | Hidden (or subtle thin track) | Ready / inactive |
| `listening` | Attentive wider oval eyes, soft lifted brows, subtle `o` | Audio-reactive breathing ripples (`audioLevel` 0–1) | Soft pulsing perimeter arc | User mic active / voice input |
| `thinking` | Pill eyes looking up-right, thoughtful shifted brows | Elevated tilt, faster orbit (`5.2s`) | Smooth calm indeterminate arc | User submitted prompt, embedding query |
| `searching` | Curious scanning eyes left↔right, raised brow | Dual rings accelerate (`2.8s`), particles circulate briskly | Brisk indeterminate dual-comet arc | Hybrid pgvector + Postgres FTS retrieval |
| `processing` | Focused slightly narrowed eyes, gentle knit brows | Slight organic deformation & pulse, crisp ticks | Focused progress arc (determinate or pulsed) | SSE `meta` received, preparing prompt/context |
| `generating` | Friendly focused arched eyes, warm subtle smile | Rhythmic gentle energy pulses, flowing beads | Smooth steady arc / streaming progress | SSE `token` chunks streaming |
| `completed` | Happy thick curved arc eyes (`∩ ∩`), cheek tint | Celebratory bounce, ring settles with gold shimmer | Full 100% ring flash → fades out | SSE `done` received (auto-returns to `idle` after 2.6s) |
| `error` | Concerned uneven angled eyes, wavy tiny mouth | Brief organic wobble/distortion, subtle `!` glyph | Brief crimson-violet stalled arc | HTTP / Gemini / SSE `error` |
| `clarification` | One eyebrow raised, asymmetric curious eyes, tilt | Gentle tilted orbit, crisp floating `?` glyph | Soft paused dashed arc | `NO_ANSWER_TEXT` or ambiguous handbook query |
| `sleeping` | Closed downward curved eyes (`︶ ︶`), calm dim glow | Very slow drift (`22s`), rising `z Z` glyphs | Hidden | Extended inactivity (default 60s) |

---

## 3. Work-in-Progress / Loading Bar Architecture

`<AIAssistantOrb />` doubles as a living progress indicator without adding a clunky separate spinner:
- **Determinate mode** (`progress={0..100}`): renders an elliptical SVG progress arc directly along the tilted primary orbital ring with rounded caps, gradient stroke (lavender → sky-blue → champagne-gold near 100%), and a glowing leading comet bead placed at the exact parametric angle `(cx + rx·cos(θ), cy + ry·sin(θ))`.
- **Indeterminate mode** (`loading={true}` or active working states with `progress={undefined}`): renders a smooth chasing tapered arc whose angular speed and sweep length adapt to the current state (`thinking` calm → `searching` brisk → `processing` rhythmic → `generating` flowing).
- **Optional WIP Pill** (built into `<OrbCompanion />` and `<AIAssistantOrb showStatusPill />`): compact frosted glass capsule displaying current status label, optional step counter (e.g., `"Reading 8 handbook excerpts"`), slim linear progress bar, and percentage readout (`64%`).

---

## 4. Website Roaming & Interactive Behaviors (`OrbCompanion`)

1. **Declarative Anchor Roaming** (`data-orb-anchor="hero" | "composer" | "streaming" | "documents" | "dock"`):
   - Companion glides smoothly between anchor rects using damped spring physics (`stiffness`, `damping`), tilting slightly along its horizontal velocity vector and shedding subtle soft particles during longer hops.
2. **Pointer Gaze Tracking**:
   - Eyes, subtle brows, head tilt, and suit parallax smoothly track the mouse cursor via `requestAnimationFrame` with clamped spherical foreshortening (zero React re-renders per mouse move).
3. **Text-Caret Peeking**:
   - When the user focuses an `<input>` or `<textarea>` and types, the orb watches the estimated horizontal caret position inside the active field, blinking attentively and hopping to `thinking` on submit.
4. **Click-to-Poke & Hover Curiosity**:
   - Hover lifts gaze & sparkle gently; clicking triggers a tactile squash-and-stretch spring bounce with a cheerful quick blink.
5. **Lifecycle Safety**:
   - Respects `prefers-reduced-motion: reduce`.
   - Pauses `rAF` loop automatically when `document.hidden` is true or element scrolls offscreen (`IntersectionObserver`).
   - Supports full size scaling (`24px` inline avatar → `48px` nav badge → `96px` chat companion → `180px+` hero mascot) with automatic micro-detail optimization below `44px`.

---

## 5. Exact Backend SSE Integration (`backend/app/routers/chat.py`)

No backend changes are required! `mapChatSSEEvent` in `orbStateMachine.ts` maps directly to the existing FastAPI SSE contract:

```text
User starts mic            → send({ type: 'START_LISTENING' })   → state: 'listening'
User submits message       → send({ type: 'SUBMIT_QUERY' })      → state: 'searching' (progress: null)
SSE event: "meta"          → send({ type: 'SSE_META', sources }) → state: 'processing' (label: "Found N excerpts")
SSE event: "token" (1st)   → send({ type: 'SSE_TOKEN', text })   → state: 'generating'
SSE event: "done"          → if NO_ANSWER_TEXT → 'clarification' else 'completed' (auto → 'idle' in 2.6s)
SSE event: "error" / HTTP! → send({ type: 'ERROR', message })    → state: 'error'
PDF upload progress 0–100  → send({ type: 'SET_PROGRESS', value: pct, label: 'Ingesting PDF...' })
60s inactivity             → send({ type: 'INACTIVITY_TIMEOUT' })→ state: 'sleeping'
Any pointer / key / submit → send({ type: 'WAKE' })              → state: 'idle'
```

---

## 6. File Structure

```text
frontend/components/ai-orb/
├── types.ts                  # OrbState, props, progress, anchor & SSE event contracts
├── orbThemes.ts              # 10 state visual presets, micro-copy, ring & glow parameters
├── orbStateMachine.ts        # Pure FSM, transitions, auto-return timers, SSE event adapter
├── orbPhysics.ts             # Organic blob contour math, damped spring, ellipse progress point
├── OrbSuitLayer.tsx          # Curved miniature navy blazer, white collar, tie, lapels, shield pin
├── OrbFace.tsx               # Morphing eyes, brows, mouth, blink timing, floating glyphs
├── OrbRings.tsx              # Depth-sorted back/front rings, particles, loading/progress arc
├── AIAssistantOrb.tsx        # Flagship reusable <AIAssistantOrb /> component
├── OrbCompanion.tsx          # Website-roaming wrapper, anchor glides, caret peek, WIP pill
├── useOrbController.ts       # React hook wrapping FSM, sleep timer, SSE stream helper
├── AIAssistantOrbDemo.tsx    # Interactive showcase panel for dev/staging route
├── ai-orb.css                # Scoped animations, glows, WIP pill, reduced-motion overrides
└── index.ts                  # Clean barrel exports

orb-preview/
└── index.html                # Standalone zero-build interactive preview & showcase

tests/
└── orb-state-machine.test.mjs # Node built-in test runner suite for FSM, SSE & physics
```

---

## 7. Phased Rollout Plan

1. **Phase 1 (Complete in this turn):** Concept preview images + design spec + drop-in `frontend/components/ai-orb/` module + standalone `orb-preview/index.html` + unit test suite + visual verification of all 10 states across desktop & mobile.
2. **Phase 2 (Once `frontend/` Next.js app lands):** Import `<OrbCompanion />` in `app/layout.tsx`, bind `data-orb-anchor` tags to hero, chat composer, active streaming message, and documents uploader; connect `useOrbController().connectChatStream()` to `POST /api/chat`.
3. **Phase 3 (Optional polish):** Wire Web Audio API `AnalyserNode` to `audioLevel` for live voice input, add subtle `POST /api/documents` upload progress callbacks (`XHR` / `ReadableStream`) driving determinate `progress={0..100}` on the orbital ring.
