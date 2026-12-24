# Motion Escalation Ladder, Compositor Physics & Lifecycle Architecture

Deep technical reference for [`advanced-animations`](../SKILL.md). Aligned with [`GUIDELINES.md`](../../../frontend/GUIDELINES.md) and [`RESEARCH.md`](../../../frontend/RESEARCH.md).

---

## 1. The Complete Motion Escalation Matrix (Tier 0 → Tier 3)

Always pick the **lightest tier** that achieves the interaction with zero visual compromise. Escalate only when a lower tier hits an architectural wall.

| Tier | Technology | JS Footprint (gzip) | Execution Thread | Primary Sweet Spot | Hard Disallow Trigger |
| :---: | :--- | :--- | :--- | :--- | :--- |
| **0** | Native CSS (`transition`, `@keyframes`, `@starting-style`, `interpolate-size`, `scroll()`/`view()`, View Transitions API) | **0 KB** | Browser Compositor | Micro-states, dialogs/popovers, intrinsic height accordions, linear scroll indicators, route crossfades | Interruptible mid-flight spring physics or React unmount orchestration |
| **1a** | `motion/mini` or `<LazyMotion features={domAnimation} strict>` + `m.*` | **~3.3–20 KB** | WAAPI Compositor + Hybrid JS | React `AnimatePresence` exits, hover/tap springs, `useScroll` + `useTransform`, lightweight UI choreography | Shared-element FLIP (`layoutId`) or drag/reorder (escalate to Tier 1b) |
| **1b** | `motion/react` + `<LazyMotion features={domMax} strict>` + `m.*` | **~25–33 KB** | Hybrid WAAPI + Layout Measurement | `layout` / `layoutId` / `LayoutGroup`, interruptible springs, pan/drag gestures, `Reorder` | Complex multi-actor pinned scroll timelines, SVG path morphing, or Three.js tweening (escalate to Tier 2) |
| **2** | `gsap` (3.13+) + `@gsap/react` (`useGSAP`) | **~24 KB** + plugins | Single Synchronized RAF Ticker | Multi-actor master `gsap.timeline()`, pinned/scrubbed `ScrollTrigger`, `SplitText`, `Flip`, `MorphSVG`/`DrawSVG`, `Observer`, `gsap.quickTo()`, Canvas/Three.js tweening | Simple CSS hover/fade, SaaS scroll-jacking, or competing Webflow visual builder products |
| **3** | `three` (r188 `three/webgpu` / `WebGLRenderer`) or `@react-three/fiber` (v9/v10) | **~150 KB+** (+ decoders/assets) | GPU (WebGPU / WebGL 2) | Genuine 3D meshes, PBR materials, spatial telemetry, volumetric/custom TSL shaders | 2D card tilts, decorative ambient blobs, eager main-bundle import, or missing static fallback |

---

## 2. Tier 0 — Native CSS & Browser APIs (0 KB JS)

### A. Discrete Entry & Exit Transitions (`@starting-style` + `allow-discrete`)
Native `<dialog>`, `[popover]`, and elements transitioning from `display: none` animate smoothly in pure CSS without JS timers:

```css
.surface-popover {
  opacity: 1;
  transform: translateY(0) scale(1);
  transition:
    opacity 180ms cubic-bezier(0.22, 1, 0.36, 1),
    transform 180ms cubic-bezier(0.22, 1, 0.36, 1),
    overlay 180ms allow-discrete,
    display 180ms allow-discrete;
}

@starting-style {
  .surface-popover:popover-open {
    opacity: 0;
    transform: translateY(6px) scale(0.98);
  }
}

.surface-popover:not(:popover-open) {
  opacity: 0;
  transform: translateY(4px) scale(0.98);
}

@media (prefers-reduced-motion: reduce) {
  .surface-popover {
    transition: opacity 120ms linear, overlay 120ms allow-discrete, display 120ms allow-discrete;
    transform: none;
  }
}
```

### B. Intrinsic Height Animation (`interpolate-size` & `calc-size()`)
Avoid animating arbitrary `max-height: 9999px` hacks. Enable intrinsic keyword transitions cleanly as progressive enhancement:

```css
:root {
  interpolate-size: allow-keywords;
}

.disclosure-panel {
  height: 0;
  overflow: clip;
  transition: height 240ms cubic-bezier(0.22, 1, 0.36, 1);
}

.disclosure-panel[data-open="true"] {
  height: auto;
}
```
*Fallback behavior:* Browsers without `interpolate-size` snap cleanly between `0` and `auto` with zero broken layout.

### C. CSS Scroll-Driven Animations (`scroll()` & `view()`)
Offload reading-progress bars and subtle viewport reveals completely off the main thread:
- `animation-timeline: scroll(root block)` links keyframes to root scroll progress (0% → 100%).
- `animation-timeline: view()` + `animation-range: entry 0% cover 28%` reveals elements cleanly as they enter the viewport.
- Always guard inside `@supports (animation-timeline: view())` and `@media (prefers-reduced-motion: no-preference)` so unsupported browsers and reduced-motion users see content immediately at `opacity: 1`.

### D. View Transitions API
- **SPA transitions:** Wrap state/route updates in `document.startViewTransition(() => update())` with a feature-detection fallback.
- **MPA cross-document transitions:** Opt in via `@view-transition { navigation: auto; }`.
- Pair unique `view-transition-name` identifiers on matching source/destination elements (e.g., thumbnail → detail hero) and disable geometric morphs under `@media (prefers-reduced-motion: reduce)` (`::view-transition-group(*) { animation-duration: 0.01ms !important; }`).

---

## 3. Tier 1a & 1b — Motion (`motion` v15.x, MIT)

### Package Hygiene & Bundle Splitting
- **Single package rule:** Install `motion` (MIT). Never install legacy `framer-motion` alongside `motion`.
- **Entry points:**
  - `motion/mini` (~3.3 KB): pure WAAPI `animate()` utility for ultra-lean imperative animations.
  - `motion/react-m` (`import * as m from 'motion/react-m'`) + `<LazyMotion features={domAnimation | domMax} strict>`: reduces initial bundle cost dramatically (~5 KB core runtime) and throws a loud dev error if any descendant imports heavy `motion.*`.
  - Async chunk loading: pass `features={() => import('./motion-features').then((mod) => mod.default)}` to split `domAnimation` (~15 KB) or `domMax` (~25 KB) out of the critical hydration chunk.

### Feature Bundle Selection
- **`domAnimation` (Tier 1a):** Variants, keyframes, `AnimatePresence`, hover/tap/focus/inView gestures, WAAPI springs, `useScroll` + `useTransform`.
- **`domMax` (Tier 1b):** Everything in `domAnimation` plus `layout`, `layoutId`, `LayoutGroup`, pan/drag gestures, and `Reorder`.

### WAAPI Springs & Domain Physics Presets
Motion compiles spring curves into hardware-accelerated WAAPI `linear()` easing when animating compositor properties (`transform`, `opacity`, `clip-path`):

| Domain Profile | Spring Parameters | Feel |
| :--- | :--- | :--- |
| **SaaS / Ops Dashboard** | `{ type: 'spring', stiffness: 520, damping: 40, mass: 0.9 }` | Crisp, critically damped, zero bounce (~150ms settle) |
| **Corporate / B2B Telemetry** | `{ type: 'spring', stiffness: 380, damping: 34, mass: 1 }` | Measured, authoritative precision (~220ms settle) |
| **Editorial E-Commerce** | `{ type: 'spring', visualDuration: 0.38, bounce: 0.06 }` | Unhurried, tactile grace |
| **Creative Studio** | `{ type: 'spring', visualDuration: 0.48, bounce: 0.14 }` | Expressive momentum without sloppy oscillation |

### Core React Patterns
- **`<MotionConfig reducedMotion="user">`:** Mandatory at the application or interactive subtree root. Motion defaults to `reducedMotion="never"`—omitting this leaves vestibular motion active for reduced-motion users.
- **`LayoutGroup` + `layoutId`:** Always namespace `layoutId` with React's `useId()` (e.g., ``layoutId={`tab-pill-${id}`}``) so two instances of a tab bar never share one global pill.
- **`AnimatePresence` modes:**
  - `mode="sync"` (default): entering and exiting elements animate simultaneously.
  - `mode="wait"`: exiting element finishes before entering element mounts (clean for tab panels and step wizards; pass `initial={false}` to prevent initial mount flash).
  - `mode="popLayout"`: pops exiting elements out of document flow immediately so siblings smoothly slide via `layout`.
- **Zero-rerender scroll motion:** Pipe `const { scrollYProgress } = useScroll({ target })` directly into `useTransform(scrollYProgress, [0, 1], [0, -48])` and bind the `MotionValue` to `style={{ y }}`. Zero React re-renders occur during scroll.

---

## 4. Tier 2 — GSAP 3.13+ (`gsap@3.15.x` + `@gsap/react`)

### Licensing Precision (Important Legal Nuance)
Since GSAP **3.13**, **all former Club GSAP plugins** (`SplitText`, `ScrollSmoother`, `Flip`, `Observer`, `MorphSVGPlugin`, `DrawSVGPlugin`, `MotionPathPlugin`, `InertiaPlugin`, `Physics2DPlugin`) are **100% free** for personal and commercial websites and applications under the **GSAP Standard No-Charge License**.
- **Critical caveat:** GSAP is **not MIT-licensed**. The Standard No-Charge License includes a **Webflow non-compete clause** prohibiting the use of GSAP to build a competing visual no-code website or animation builder product. Verify this constraint before embedding GSAP inside a visual page-builder tool.

### React 19 Integration (`@gsap/react`)
Never manage GSAP animations with raw ad-hoc `useEffect` calls:
1. **SSR-safe plugin registration:** Guard `gsap.registerPlugin(useGSAP, ScrollTrigger)` with `if (typeof window !== 'undefined')` so server pre-renders never touch DOM globals.
2. **`useGSAP(fn, { scope, dependencies })`:** Automatically wraps execution in `gsap.context()` scoped to `scope.current`. Every tween, timeline, `ScrollTrigger`, `SplitText`, and `gsap.matchMedia()` created inside is **automatically reverted** on unmount or React 19 StrictMode double-invocation.
3. **`contextSafe`:** Wrap event handlers (`onClick`, `onPointerEnter`) with `const { contextSafe } = useGSAP(..., { scope })` so imperatively triggered animations are tracked and reverted cleanly on unmount.

### Core Plugin Playbooks
- **`ScrollTrigger`:**
  - Prefer `scrub: 0.5` (smooth lag) or `scrub: true` (direct 1:1 link) only on narrative showcase pages; never pin/hijack productivity dashboards.
  - Set `invalidateOnRefresh: true` when transform values depend on viewport functions (`() => -track.scrollWidth`).
  - Call `ScrollTrigger.refresh()` after web fonts or dynamic images finish sizing if pin math depends on text height.
- **`Flip`:** Capture layout snapshot via `const state = Flip.getState(targets)` immediately before a React state update or DOM reparenting, then animate in `useLayoutEffect` / `useGSAP` with `Flip.from(state, { duration: 0.45, ease: 'power3.out', absolute: true })`.
- **`SplitText` (Modern Accessible API):**
  - Strictly client-only (never during SSR; wait for `document.fonts.ready`).
  - Use `autoSplit: true` for responsive reflows on resize, `aria: 'auto'` to preserve screen-reader text integrity, and `mask: 'lines'` (`overflow: clip`) for clean editorial typographic reveals.
- **`Observer`:** Unifies wheel, touch, and pointer intent for bespoke interactive canvases or horizontal galleries—never break native vertical scrolling accessibility on normal content pages.
- **`gsap.quickTo()`:** Pre-allocates a reusable tween pipeline (`const xTo = gsap.quickTo(el, 'x', { duration: 0.25, ease: 'power3' })`) for 120fps pointer interactions with zero GC churn and zero React re-renders.
- **`gsap.matchMedia()`:** Centralize desktop/mobile breakpoints AND `(prefers-reduced-motion: reduce)` inside one `mm.add({...}, (context) => { ... })` block. When media queries flip, GSAP automatically reverts previous inline styles and triggers. Always guard `context.conditions` cleanly for strict TypeScript (`const { isDesktop, reduceMotion } = context.conditions ?? {};`).

---

## 5. Tier 3 — Three.js (r188, MIT) & `@react-three/fiber` (v9 / v10)

### Renderer Architecture: `WebGPURenderer` + TSL vs `WebGLRenderer`
- **`WebGPURenderer` (`three/webgpu`) + TSL (`three/tsl`):** Preferred modern path in Three.js r188+. Provides hardware WebGPU compute/render performance with **transparent automatic WebGL 2 fallback** and node-based **Three.js Shading Language (TSL)** that compiles to both WGSL and GLSL from a single TypeScript graph. Requires `await renderer.init()` before the first render.
- **`WebGLRenderer` (`three`):** Still the reliable standard when synchronous initialization, custom legacy GLSL `ShaderMaterial`, or `@react-three/fiber` v9 (stable React 19 WebGL) is required.
- **`@react-three/fiber` v9 vs v10 vs Vanilla Three.js:**
  - Use **R3F v9** (WebGL) or **R3F v10 beta** (WebGPU) for complex declarative 3D scenes composed with React state, Drei helpers, and scene-graph components.
  - Use **vanilla `three`** inside a focused client component (`useEffect`) when embedding a single lean hero or product/spatial viewport without paying the React reconciler overhead.

### Asset Compression, Draw Calls & DPR Rules
- **Code splitting:** Dynamically import all Three.js modules (`const ThreeScene = lazy(() => import('./ThreeScene'))` or Next.js `dynamic(..., { ssr: false })`). Never ship Three.js in the root layout bundle.
- **DPR Clamping:** Always clamp `renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))` (or R3F `<Canvas dpr={[1, 2]}>`). Rendering at 3× DPR multiplies pixel shaders by 9× with minimal visual benefit.
- **Asset pipelines:**
  - Textures: **KTX2 / Basis Universal** (`KTX2Loader` + `detectSupport(renderer)`) so textures remain GPU-compressed in VRAM (10× smaller VRAM footprint than decoded PNG/JPEG).
  - Geometry: **Meshopt** (`MeshoptDecoder`) or **Draco** (`DRACOLoader`) with GLTF/GLB.
- **Draw-call consolidation:** Merge static repeated geometry with `InstancedMesh` or `BatchedMesh`; target **< 100 draw calls** on mobile and **< 200** on desktop.

### Exhaustive Lifecycle & VRAM Disposal Checklist
WebGL/WebGPU resources live in unmanaged GPU VRAM—JavaScript garbage collection does **not** free them automatically. Every Three.js component must:
1. **Pause offscreen & hidden tabs:** Stop `requestAnimationFrame` whenever `IntersectionObserver` reports `!isIntersecting` OR `document.visibilityState !== 'visible'` (or use R3F `frameloop="demand"` with `invalidate()`).
2. **Handle `webglcontextlost` / `webglcontextrestored`:** Call `event.preventDefault()` on loss, suspend rendering, show a clean semantic fallback, and rebuild/resume on restore.
3. **Respond to container resize via `ResizeObserver`:** Update `camera.aspect`, `camera.updateProjectionMatrix()`, and `renderer.setSize(width, height, false)`.
4. **Traverse & `.dispose()` on unmount:**
   - Every `BufferGeometry` (`mesh.geometry.dispose()`)
   - Every `Material` (single or `Material[]`) and every texture property attached to it (`map`, `normalMap`, `roughnessMap`, `metalnessMap`, `aoMap`, `emissiveMap`, `alphaMap`, `bumpMap`, `displacementMap`, `lightMap`, `envMap`)
   - Scene-level `scene.environment` and `scene.background` textures + `PMREMGenerator` / `WebGLRenderTarget` instances
   - `renderer.renderLists.dispose()`, `renderer.dispose()`, event listener teardown, observer disconnect, RAF cancel, and canvas removal
5. **Static fallback:** Under `prefers-reduced-motion: reduce` or missing WebGL/WebGPU support, render a lightweight static poster (`<img>` / semantic SVG) without allocating a WebGL context.

---

## 6. 60/120fps Compositor Pipeline, Layout Thrashing & `will-change`

### Frame Budgets
- **60Hz displays:** **16.67ms** total per frame (target **< 10ms** JS + style work to leave headroom for browser compositing).
- **120Hz ProMotion / gaming displays:** **8.33ms** total per frame (target **< 5ms** JS work).

### Browser Rendering Pipeline
```text
JS Execution → Style → Layout (Reflow) → Paint (Rasterize) → Composite (GPU)
                                                             ▲
                                      Stay here during 60/120fps motion!
```
- **Compositor-safe properties (zero Layout, zero Paint):** `transform` (`translate3d`, `scale`, `rotate`), `opacity`, simple `clip-path`, and GPU-promoted `filter` (use blur sparingly—large blur radii consume heavy GPU fill rate).
- **Layout-triggering properties (FORBIDDEN in animation loops):** `width`, `height`, `top`, `left`, `right`, `bottom`, `margin`, `padding`, `border-width`, `font-size`, `line-height`.

### Preventing Layout Thrashing (Forced Synchronous Layout)
Reading a layout geometric property (`getBoundingClientRect()`, `offsetHeight`, `clientWidth`, `scrollTop`) immediately after mutating styles forces the browser to compute synchronous Layout mid-frame.
- **Wrong (N forced layouts per frame):**
  ```ts
  for (const card of cards) {
    const h = card.offsetHeight; // READ -> forces layout
    card.style.transform = `translateY(${h * 0.5}px)`; // WRITE -> invalidates layout
  }
  ```
- **Right (1 batched layout read, then batched writes):**
  ```ts
  const heights = cards.map((card) => card.offsetHeight); // Batch all READS
  cards.forEach((card, index) => {
    card.style.transform = `translate3d(0, ${heights[index] * 0.5}px, 0)`; // Batch all WRITES
  });
  ```

### `will-change` Discipline
- `will-change: transform` promotes an element into its own GPU compositor texture layer.
- **Never** apply `will-change: transform` globally (`* { will-change: transform }`) or permanently to hundreds of list items—this explodes GPU VRAM and triggers blurry rasterized text on scale changes.
- Rely on WAAPI / Motion / GSAP automatic layer promotion during active motion, or add `will-change` transiently on hover/pointerdown and clear it on `transitionend` / `animationend`.

---

## 7. `prefers-reduced-motion` Engineering Semantics

Respecting `prefers-reduced-motion: reduce` is a **P0 accessibility invariant** ([`CHECKLISTS.md`](../../../frontend/CHECKLISTS.md)), not an optional enhancement.

| Motion Pattern | Standard (`no-preference`) | Reduced Motion (`reduce`) |
| :--- | :--- | :--- |
| **Reveal on mount / scroll** | `opacity: 0 → 1` + `translateY(24px → 0)` | Instant `opacity: 1, transform: none` (or gentle `150ms` opacity-only fade); **never stuck at `opacity: 0`** |
| **Shared-element tab pill (`layoutId`)** | Spring slide across tabs | `<MotionConfig reducedMotion="user">` disables spatial glide; active highlight crossfades cleanly |
| **Pinned scroll choreography** | Scrubbed `ScrollTrigger` timeline with pinned track | Unpinned standard vertical document flow; all chapters settled at full opacity |
| **Parallax / 3D tilt / zoom** | Scroll-linked depth or pointer perspective | Completely disabled (`transform: none`) |
| **Auto-playing marquee / carousel** | Smooth continuous horizontal translation | Paused static wrapped grid or manual prev/next buttons |
| **Real-time Three.js scene** | Interactive 60fps canvas loop | Static high-craft poster image or single frozen render frame (0 RAF ticks) |
