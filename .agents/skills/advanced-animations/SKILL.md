---
name: advanced-animations
description: >-
  Architects 60/120fps web motion using the tiered Motion Escalation Ladder
  (Native CSS, Motion, GSAP 3.13+, and Three.js WebGPU/WebGL), compositor-only
  physics, scroll choreography, and strict prefers-reduced-motion semantics.
  Load when designing micro-interactions, shared-element layout transitions,
  pinned scroll choreography, kinetic text/SVG motion, or real-time 3D scenes.
---

# Advanced Animations

## 1. Purpose & Responsibilities

`advanced-animations` owns **Step 8 (Add Interactions & Animations)** of [`WORKFLOW.md`](../../frontend/WORKFLOW.md) and enforces the single **Motion Escalation Ladder** defined in [`GUIDELINES.md`](../../frontend/GUIDELINES.md).

Core responsibilities:
- Select the **lightest motion tier** capable of delivering the interaction cleanly: **Tier 0 (Native CSS)** → **Tier 1a/1b (Motion)** → **Tier 2 (GSAP 3.13+)** → **Tier 3 (Three.js)**.
- Calibrate motion physics, duration, and restraint to the product's business domain (never generic uniform fade-ups or scroll-jacking).
- Enforce 60/120fps GPU compositor execution (`transform`, `opacity`, simple `clip-path`), zero layout thrashing, and zero per-frame React re-renders.
- Guarantee SSR safety, React 19 StrictMode cleanup (`useGSAP`, `AbortController`, exhaustive WebGL `.dispose()`), and complete `prefers-reduced-motion` semantics where **zero elements remain invisible**.

---

## 2. When to Use (and When to Hand Off to Sibling Skills)

### Load This Skill When
- Designing hover/press micro-interactions, entry/exit transitions (`@starting-style`, `AnimatePresence`), or shared-element transitions (`layoutId`, View Transitions API).
- Choreographing multi-actor timelines, pinned/scrubbed `ScrollTrigger` storytelling, `Flip` state changes, `SplitText` typography, or SVG path morphing.
- Integrating a real-time 3D viewport (`three/webgpu` + TSL, `WebGLRenderer`, or `@react-three/fiber`) with strict lifecycle, DPR, and VRAM hygiene.
- Debugging animation jank, dropped frames, React re-render storms, or broken `prefers-reduced-motion` fallbacks.

### Hand Off to Sibling Skills When
| Need | Hand Off To |
| :--- | :--- |
| Core Web Vitals budgets (`LCP`, `INP`, `CLS`), LoAF profiling, route/bundle splitting, or media/font loading | [`frontend-performance`](../frontend-performance/SKILL.md) |
| WAI-ARIA APG keyboard contracts, dialog focus traps, live announcements, or WCAG 2.2 AA audits | [`frontend-accessibility`](../frontend-accessibility/SKILL.md) |
| Reusable UI primitive architecture (`cva`, `cn()`, `data-slot`, Base UI/Radix) or 3rd-party snippet audits | [`premium-components`](../premium-components/SKILL.md) |
| Visual art direction, domain aesthetic thesis, typography pairing, or OKLCH palette mood | [`frontend-design`](../frontend-design/SKILL.md) |
| Auditing completed interfaces against AI motion clichés and verifying reduced-motion polish | [`visual-quality-review`](../visual-quality-review/SKILL.md) |

Always honor shared technical invariants in [`GUIDELINES.md`](../../frontend/GUIDELINES.md) and gate delivery against [`CHECKLISTS.md`](../../frontend/CHECKLISTS.md).

---

## 3. Detailed Implementation Guidelines

> Full tier comparison tables, physics formulas, GSAP licensing nuances, Three.js asset compression, and compositor pipeline rules live in [`references/motion-escalation-and-physics.md`](./references/motion-escalation-and-physics.md).

### A. The Motion Escalation Ladder (Always Pick the Lightest Tier)

| Tier | Stack & Footprint | Reach For This Tier Only When... |
| :---: | :--- | :--- |
| **0** | **Native CSS** (0 KB JS) | Hover/active states, `@starting-style` + `allow-discrete` mounts, `interpolate-size` accordions, CSS Scroll-Driven (`scroll()`/`view()`), View Transitions API. |
| **1a** | **`motion/mini`** (~3.3 KB) or **`<LazyMotion features={domAnimation} strict>` + `m.*`** (~15–20 KB) | React mount/unmount `AnimatePresence`, gesture states, interruptible WAAPI springs, scroll progress (`useScroll` + `useTransform`). |
| **1b** | **`motion/react` + `<LazyMotion features={domMax} strict>` + `m.*`** (~25–33 KB) | Shared-element FLIP (`layout`, `layoutId`, `LayoutGroup`), pan/drag, `Reorder`. **Never mix `framer-motion` and `motion`.** |
| **2** | **`gsap` (3.13+) + `@gsap/react`** (~24 KB + plugins) | Multi-actor master `gsap.timeline()`, pinned/scrubbed `ScrollTrigger`, `SplitText`, `Flip`, `MorphSVG`/`DrawSVG`, `Observer`, or tweening Three.js/Canvas values. *(Former Club plugins are free under the Standard No-Charge License; Webflow visual-builder non-compete applies.)* |
| **3** | **`three` (r188) / `@react-three/fiber`** (~150 KB+) | Genuine 3D geometry, PBR lighting, spatial scenes, or custom GPU shaders (`WebGPURenderer` + TSL with WebGL 2 fallback). Must be dynamically imported (`ssr: false`) with static fallback. |

### B. Domain-Calibrated Motion Tempo
Match physics and duration strictly to the product's domain (from [`RESEARCH.md`](../../frontend/RESEARCH.md)):
- **SaaS / Ops Dashboard:** `100–180ms`, critically damped springs (zero bounce), instant functional orientation—never theatrical reveals blocking operator throughput.
- **Corporate / Industrial B2B:** `180–320ms`, crisp deceleration curves (`cubic-bezier(0.22, 1, 0.36, 1)`), telemetry-grade clarity.
- **Editorial E-Commerce:** `300–500ms`, unhurried tactile easing supporting lookbook pacing.
- **Creative Studio / Flagship:** `400–900ms`, deliberate choreographed reveals and selective pinned narrative tracks.

### C. 60/120fps Compositor & Lifecycle Discipline
1. **Compositor-only whitelist:** Animate strictly `transform`, `opacity`, and simple `clip-path`. Never animate `width`, `height`, `top`, `left`, `margin`, or `padding` on scroll or pointer frames.
2. **Zero per-frame React state:** Drive continuous scroll/pointer motion via `MotionValue` (`useScroll`/`useTransform`), `gsap.quickTo()`, or direct DOM/Three.js refs—never `useState` inside `scroll`/`pointermove`/`requestAnimationFrame`.
3. **SSR & StrictMode safety:** Never run `SplitText`, `ScrollTrigger`, or `WebGLRenderer` during SSR. Wrap GSAP setups in `useGSAP(..., { scope })` + `contextSafe` and Three.js setups in client-only `useEffect` with exhaustive `.dispose()` cleanup.
4. **`will-change` restraint:** Never apply permanent global `will-change: transform`. Apply transiently during active gestures/transitions or let Motion/GSAP/WAAPI manage layer promotion automatically.

### D. `prefers-reduced-motion` Engineering Semantics
Reduced motion means **eliminating vestibular triggers (spatial travel, parallax, zoom, spinning, continuous loops)** while preserving state feedback and visibility:
- **Motion:** Wrap app/subtrees in `<MotionConfig reducedMotion="user">` (Motion defaults to `"never"`!) so spatial transforms suppress while gentle opacity crossfades remain.
- **GSAP:** Gate spatial/pinned choreography inside `gsap.matchMedia()` with `(prefers-reduced-motion: no-preference)` and `(prefers-reduced-motion: reduce)` branches that explicitly settle elements visibly (`opacity: 1`, `clearProps: 'transform,opacity'`).
- **Three.js:** Skip allocating a continuous WebGL loop under `prefers-reduced-motion: reduce` and render a static high-craft poster or frozen single frame.
- **CSS:** Pair Tailwind transitions with `motion-reduce:transition-none` / `motion-reduce:animate-none`.

---

## 4. Best Practices

- **Always enable `<LazyMotion strict>` with `m.*`:** Import `m` from `motion/react-m` so any accidental full `motion.*` import throws immediately in development and prevents silent bundle bloat.
- **Scope `layoutId` with `useId()` and `<LayoutGroup>`:** Prevents cross-instance pill teleportation when multiple tab bars or lists render on the same screen.
- **Use `gsap.matchMedia()` for responsive + reduced-motion branching:** Automatically reverts pinned `ScrollTrigger` spacers, inline transforms, and `SplitText` wrappers whenever viewport breakpoints or motion preferences change.
- **Suspend offscreen GPU work:** Gate every Three.js `requestAnimationFrame` loop on both `IntersectionObserver` (`isIntersecting`) and `document.visibilityState === 'visible'` (or R3F `frameloop="demand"`).
- **Clamp WebGL DPR to `[1, 2]`:** Prevents 3×/4× Retina/mobile devices from burning 9×–16× fragment shader fill rate without perceptual gain.
- **Handle WebGL context loss gracefully:** Call `event.preventDefault()` on `webglcontextlost`, pause the loop, display a clean semantic fallback, and restore cleanly on `webglcontextrestored`.

---

## 5. Anti-Patterns (Avoid → Instead)

| Avoid | Instead |
| :--- | :--- |
| Installing `framer-motion` alongside `motion`, or importing full `motion.*` across every component | Use only the `motion` package with `<LazyMotion features={domAnimation \| domMax} strict>` + `m.*` from `motion/react-m` |
| Assuming Motion honors `prefers-reduced-motion` automatically (its default is `"never"`) | Wrap interactive trees in `<MotionConfig reducedMotion="user">` and verify zero invisible elements under reduced motion |
| Adding GSAP for a button hover, dropdown fade, or simple shared tab indicator | Stay in Tier 0 (CSS `@starting-style` / transitions) or Tier 1 (`motion/react-m`) |
| Animating `height`, `width`, `top`, `left`, or `box-shadow` every frame on scroll/hover | Animate GPU-composited `transform`, `opacity`, or simple `clip-path` (or CSS `interpolate-size` / FLIP for intrinsic sizing) |
| Calling React `setState` inside `scroll`, `pointermove`, or `requestAnimationFrame` listeners | Drive values via `MotionValue`, `gsap.quickTo()`, or direct imperative refs outside React's reconciler |
| Calling `gsap.to()` / `ScrollTrigger.create()` directly inside raw `useEffect` without reversion, or running `SplitText` during SSR | Use `@gsap/react` `useGSAP(..., { scope })`, `contextSafe` for event handlers, and `gsap.matchMedia()` client-side only |
| Mounting Three.js eagerly in the main bundle, leaving DPR uncapped, or forgetting `.dispose()` on unmount | Dynamically import (`ssr: false`), clamp DPR `[1, 2]`, pause offscreen + on hidden tab, handle `webglcontextlost`, and traverse/dispose all geometries, materials, textures, and renderer |
| Applying identical slow fade-up reveals on every card, infinite background meteors/particles, or scroll-jacking on SaaS tools | Reserve motion for spatial continuity, state feedback, and domain-authentic storytelling |

---

## 6. Core Pattern / Code Example

Tier 0 native CSS entry transition + Tier 1 bundle-safe Motion shared indicator:

```tsx
'use client';

import { domMax, LayoutGroup, LazyMotion, MotionConfig } from 'motion/react';
import * as m from 'motion/react-m';
import { useId } from 'react';

export function MotionShell({
  activeId,
  items,
  onSelect,
}: {
  readonly activeId: string;
  readonly items: readonly { readonly id: string; readonly label: string }[];
  readonly onSelect: (id: string) => void;
}) {
  const indicatorId = useId();

  return (
    <MotionConfig reducedMotion="user">
      <LazyMotion features={domMax} strict>
        <LayoutGroup id={indicatorId}>
          <div className="inline-flex rounded-lg border border-border bg-muted p-1">
            {items.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelect(item.id)}
                className="relative rounded-md px-3 py-1.5 text-sm font-medium text-foreground outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
              >
                {activeId === item.id ? (
                  <m.span
                    layoutId={`pill-${indicatorId}`}
                    transition={{ type: 'spring', stiffness: 480, damping: 38 }}
                    className="absolute inset-0 rounded-md border border-border bg-card"
                  />
                ) : null}
                <span className="relative z-10">{item.label}</span>
              </button>
            ))}
          </div>
        </LayoutGroup>
      </LazyMotion>
    </MotionConfig>
  );
}
```

### Complete Production Examples & Deep Reference
- **Tier 1 — Shared-element WAI-ARIA Tabs (`MotionConfig`, `LazyMotion strict`, `m.*`, `layoutId`, keyboard nav):** [`examples/motion-shared-tabs.tsx`](./examples/motion-shared-tabs.tsx)
- **Tier 2 — Scroll Choreography (`useGSAP`, `ScrollTrigger`, `gsap.matchMedia()`, reduced-motion settlement, `contextSafe`):** [`examples/gsap-scroll-choreography.tsx`](./examples/gsap-scroll-choreography.tsx)
- **Tier 3 — Three.js Viewport Lifecycle (`IntersectionObserver`, `visibilitychange`, DPR `[1, 2]`, `webglcontextlost`, exhaustive `.dispose()`, static fallback):** [`examples/three-viewport-lifecycle.tsx`](./examples/three-viewport-lifecycle.tsx)
- **Complete Tier 0–3 Architecture, Physics, Licensing & Compositor Guide:** [`references/motion-escalation-and-physics.md`](./references/motion-escalation-and-physics.md)

---

## 7. Quality Requirements & Verification Steps

Verify every check against [`CHECKLISTS.md`](../../frontend/CHECKLISTS.md) before shipping:

1. **Tier Justification Check:** Confirm no heavier library (GSAP/Three.js) is loaded where Tier 0 CSS or Tier 1 Motion suffices, and confirm `framer-motion` is not duplicated alongside `motion`.
2. **Reduced-Motion Verification:** Enable OS/DevTools `prefers-reduced-motion: reduce`, reload the page, and scroll top-to-bottom. Confirm **zero elements are stuck at `opacity: 0`**, spatial travel/parallax/continuous 3D loops stop, and state changes remain immediately legible.
3. **Frame Rate & Paint Audit:** Record a 5-second interaction/scroll trace in Chrome DevTools Performance (with Rendering → Paint flashing enabled). Confirm zero layout thrashing (`Recalculate Style`/`Layout` loops), zero Long Tasks > 50ms, and steady 60/120fps composite frames.
4. **Type Safety & SSR Hygiene:** Run `npx tsc --noEmit` (zero `any`, zero `@ts-ignore`) and verify no `window`/`document` access occurs at module top-level during SSR.
5. **Lifecycle & Memory Audit (Tier 2 / Tier 3):** Mount and unmount animated routes 3× cleanly (React StrictMode enabled). Confirm zero leaked `ScrollTrigger` instances, zero duplicate RAF loops, and stable GPU memory (`renderer.info.memory.geometries === 0` after unmount).

---

## 8. Official Documentation References

- **Motion for React (`motion/react`, `LazyMotion`, `MotionConfig`):** <https://motion.dev/docs/react>
- **GSAP v3 Documentation (`@gsap/react`, `ScrollTrigger`, `Flip`, `SplitText`, `matchMedia`):** <https://gsap.com/docs/v3/>
- **Three.js Documentation (`WebGPURenderer`, TSL, `WebGLRenderer`, Disposal):** <https://threejs.org/docs/>
- **MDN Web Docs (`@starting-style`, Scroll-Driven Animations, View Transitions, `prefers-reduced-motion`):** <https://developer.mozilla.org/>
- **web.dev (Core Web Vitals, INP, LoAF API, Compositor Performance):** <https://web.dev/>
- **React 19 Documentation (`useEffect`, `useSyncExternalStore`, Compiler):** <https://react.dev/>
- **Tailwind CSS v4 Documentation (`motion-reduce:`, `tw-animate-css`, 3D Transforms):** <https://tailwindcss.com/>
