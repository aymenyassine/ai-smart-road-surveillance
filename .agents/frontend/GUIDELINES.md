# Shared Frontend Engineering Guidelines & Invariants

This document is the **Single Source of Truth** shared across all 10 Frontend Engineering Skills. Every skill adheres to these technical invariants so guidelines never contradict each other.

---

## 1. The Anti-AI-Slop Manifesto (Design Quality Floor)

Generic AI interfaces fail because they average out outdated SaaS marketing templates instead of designing for a real domain.

### Strictly Forbidden Default Clichés
- **Palette clichés:** Default purple/indigo-to-cyan gradients, neon dark-mode radial glows, muddy uncalibrated grays, or multiple competing saturated accents.
- **Layout clichés:** The "Card Grid of Despair" (endless symmetrical 3-column `rounded-2xl` cards with a centered tinted-circle icon, bold title, and 2 lines of muted prose), center-aligning every section, or generic marketing hero banners inside authenticated app workspaces.
- **Surface clichés:** Gratuitous `backdrop-blur-xl` glassmorphism over gradient blobs, heavy black drop shadows (`shadow-2xl`) on dark surfaces, or glowing `BorderBeam` borders on every card.
- **Typography clichés:** Flat scale hierarchy, uniform `0` letter-spacing on large headings, proportional (jittering) digits in tables/KPIs, oversized headings without editorial tension, or decorative sparkle (`✨`) icons.
- **Motion clichés:** Identical slow fade-up animations on every scroll element, continuous competing background particles/meteors, scroll-jacking on productivity tools, or unrequested 3D tilts.

### Mandatory High-Craft Standards
- **Domain-specific art direction:** A real-time surveillance/ops dashboard, an editorial e-commerce flagship, an industrial B2B platform, and a creative studio portfolio must feel unmistakably distinct in grid geometry, information density, typography, color temperature, and motion tempo.
- **Restraint & 90/8/2 color ratio:** ~90% quiet tinted neutral surfaces, ~8% structural hairlines and secondary text, **≤2% scarce intentional accent** + strict semantic status colors.
- **Editorial typography:** Intentional font pairing or optical-size split (`Display` vs `Text` + monospace metadata), fluid `clamp()` scales, inverse leading/tracking curves, `text-wrap: balance`/`pretty`, and `tabular-nums` on every numeral.
- **Shadowless elevation:** Communicate depth via OKLCH lightness steps, 1px translucent hairlines, and directional top-edge bezel highlights rather than thick blurry shadows.
- **Pixel-level completeness:** Every interactive flow ships with intentional hover, active, `focus-visible`, disabled, loading (skeleton/optimistic), empty, and error states.

---

## 2. Core Technical Stack & Framework Portability

### Priority Stack
- **UI Runtime:** React 19 (portable across Next.js App Router and Vite/SPA).
- **Language:** TypeScript with `strict: true` — **zero `any`**, zero `@ts-ignore`, explicit props extending `React.ComponentProps<"element">`.
- **Styling:** Tailwind CSS v4 (CSS-first `@theme` / `@theme inline`, OKLCH tokens, native container queries) + modern native CSS (`subgrid`, `:has()`, `@layer`, `@starting-style`, `color-mix()`).
- **Components:** `shadcn/ui` source-ownership architecture backed by headless `@base-ui/react` or unified `radix-ui`, styled with `class-variance-authority` (`cva`) and `cn()` (`clsx` + `tailwind-merge`).
- **Motion:** Tiered escalation — Native CSS → `motion` (`motion/react` / `motion/react-m`) → `gsap` (`@gsap/react`) when justified → `three` (`three/webgpu` or `@react-three/fiber`) only for genuine 3D.

### Framework-Aware, Coupling-Free Rules
1. **React 19 conventions:**
   - Accept `ref` as a regular prop (no `React.forwardRef` boilerplate in React 19 codebases).
   - Use React 19 Actions (`useTransition`, `useActionState`, `useOptimistic`, `useFormStatus`) for async mutations and forms.
   - Avoid unnecessary `useEffect`: compute derived state during render, trigger user side effects in handlers/Actions, reset component state with `key`, and keep `useEffect` strictly for external system synchronization with cleanup.
   - Maintain **React Compiler readiness**: pure idempotent renders, strictly immutable state/props, never read/write `ref.current` during render.
2. **Next.js App Router + Vite SPA Portability:**
   - Keep shared design-system primitives free of `next/image`, `next/link`, `next/navigation`, or server-only imports; accept injected link components (`asChild` / `render`) or standard HTML `<img>`/`<a>` interfaces.
   - Push `'use client'` directives to interactive leaf boundaries (inert in Vite SPAs, optimal for Next.js RSC). Compose server content via `children` slots ("donut pattern").
   - Never run DOM-mutating animation setup (`SplitText`, `ScrollTrigger`, `WebGLRenderer`) during SSR; initialize exclusively on the client after mount and tear down completely on unmount.

---

## 3. Shared Technical Invariants (Cross-Skill Contract)

### A. Design Tokens & Tailwind CSS v4
- **Two-tier token architecture:**
  - *Tier 1 (Primitives):* OKLCH ramps declared only inside the central CSS stylesheet. Never referenced inside components.
  - *Tier 2 (Semantics):* `--background`, `--foreground`, `--card`, `--muted`, `--muted-foreground`, `--primary`, `--border`, `--ring`, `--destructive`, `--warning`, `--success`, `--info` mapped via `@theme inline`.
- **Tailwind v4 essentials:**
  - Use `@import "tailwindcss";` and `@import "tw-animate-css";` (not legacy `tailwindcss-animate`).
  - Wrap custom resets inside `@layer base { ... }` so they never override `@layer utilities`.
  - Use `@custom-variant dark (&:where(.dark, .dark *));` (zero-specificity dark selector; note shadcn templates may ship `(&:is(.dark *))`—match the host project's existing selector).
  - Remember v4 defaults: `border` and `ring` default to `currentColor` (`ring` is `1px`—use `ring-2`/`ring-3`), trailing `!` (`flex!`), CSS variable utilities use parentheses (`bg-(--surface-1)`), and `outline-hidden` preserves forced-colors accessibility.

### B. Spacing, Typography & Responsive Baselines
- **Spacing scale:** Built on `--spacing: 0.25rem` (`4px`). Strictly honor Gestalt proximity (`inner-padding < sibling-gap < section-gap`).
- **Fluid typography:** Always combine `rem` + viewport/container units (`clamp(1.5rem, 1.1rem + 2vw, 3rem)`), never pure `vw`, preserving WCAG 1.4.4 200% browser zoom.
- **Responsive strategy:** Viewport breakpoints govern macro page shells; CSS Container Queries (`@container`, `cqi`, `@md:`) govern reusable cards, widgets, and sidebars.

### C. Motion Escalation Ladder (Single Policy)
Always select the lightest tier that satisfies the interaction:
- **Tier 0 (0 KB JS):** Native CSS transitions, `@keyframes`, `@starting-style` + `allow-discrete`, `interpolate-size`, CSS Scroll-Driven Animations, View Transitions API.
- **Tier 1a (~3.3–20 KB):** `motion/mini` or `<LazyMotion features={domAnimation} strict>` + `m.*` (`motion/react-m`).
- **Tier 1b (~25–33 KB):** `motion/react` (`LazyMotion` + `domMax`) for interruptible springs, `layout`/`layoutId`, `AnimatePresence`, drag/reorder, `useScroll`/`useTransform`. Never mix `framer-motion` and `motion`.
- **Tier 2 (~24 KB + plugins):** `gsap` + `@gsap/react` (`useGSAP` with `scope`) **only when justified**: multi-actor master timelines, pinned/scrubbed `ScrollTrigger`, `SplitText`, `Flip`, `MorphSVG`/`DrawSVG`, `Observer`, or tweening non-DOM targets (Three.js/Canvas). *(Note: GSAP 3.13+ includes all former Club plugins free under the Standard No-Charge License, with a Webflow visual-builder non-compete clause.)*
- **Tier 3 (~150 KB+):** Three.js (`three/webgpu` with WebGL 2 fallback, or `@react-three/fiber`) **only for genuine 3D**, dynamically imported (`ssr: false`), DPR clamped `[1, 2]`, paused offscreen, exhaustively `.dispose()`d, with static fallback.
- **Universal Physics & Safety:** Animate compositor-only properties (`transform`, `opacity`, simple `clip-path`). Honor `prefers-reduced-motion` everywhere (`<MotionConfig reducedMotion="user">`, `gsap.matchMedia()`, `motion-reduce:`) by replacing spatial travel with gentle opacity/instant transitions—never leaving elements invisible.

### D. Accessibility Contract (WCAG 2.2 AA Minimum)
- **Contrast:** ≥ **4.5:1** normal text, ≥ **3:1** large text (≥24px regular / ≥18.66px bold) and non-text UI/focus indicators (WCAG 1.4.3, 1.4.11).
- **Focus:** Clear `:focus-visible` ring (2.4.7), never completely obscured by sticky chrome via `scroll-padding-top`/`scroll-margin-top` (2.4.11 AA). Target ≥ 2px perimeter at 3:1 contrast (2.4.13 AAA best practice).
- **Targets & Input:** Interactive target ≥ **24×24 CSS px** minimum (WCAG 2.5.8 AA); target **44×44 CSS px** for primary touch controls (2.5.5 AAA best practice). Every drag interaction requires a single-pointer click/button alternative (2.5.7 AA).
- **Semantics & Keyboard:** Native landmarks (`<header>`, `<nav>`, `<main>`, `<aside>`, `<footer>`, `<search>`), WAI-ARIA APG keyboard contracts (roving `tabindex` / `aria-activedescendant`, dialog focus trap + restoration, never `role="menu"` for site navigation).

### E. Performance Contract (Core Web Vitals p75)
- **LCP ≤ 2.5s:** Hero `<img>` is eager (`loading="eager"`), `fetchpriority="high"`, AVIF/WebP `<picture>`, explicit `width`/`height` or `aspect-ratio`; critical WOFF2 fonts preloaded with `crossorigin`.
- **INP ≤ 200ms:** Eliminate Long Tasks (>50ms) by yielding via `scheduler.yield()` (with `setTimeout` fallback), avoid layout thrashing, avoid per-frame React `setState` on scroll/pointer events, audit with the LoAF API.
- **CLS ≤ 0.1:** Reserve dimensions for all media/embeds/async slots; pair `font-display: swap` with metric overrides (`size-adjust`, `ascent-override`) or use `font-display: optional`.
- **Lifecycle:** Keep routes split via dynamic `import()`, immutable cache headers for hashed assets, and preserve `bfcache` (no `unload` listeners).
