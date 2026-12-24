# Master Frontend Quality Checklists

Use these checklists during **Steps 10–12** of [`WORKFLOW.md`](./WORKFLOW.md) and inside [`visual-quality-review`](../skills/visual-quality-review/SKILL.md). Every **P0** item is a hard release blocker.

---

## 1. Art Direction & Anti-AI-Slop Checklist

- [ ] **(P0) Domain authenticity:** Does the layout, typography, density, and palette visibly match its specific business domain rather than looking like a generic SaaS/AI template?
- [ ] **(P0) Zero AI palette clichés:** No unjustified purple/blue/cyan hero gradients, neon ambient blobs, or muddy uncalibrated dark surfaces.
- [ ] **(P0) Accent scarcity (90/8/2):** Surfaces and borders stay quiet (~98%); high-chroma accent is reserved strictly for primary actions, active states, and semantic alerts.
- [ ] **(P0) Zero "Card Grid of Despair":** No monotonous symmetrical 3-column `rounded-2xl` icon-in-circle card stacks repeated across sections.
- [ ] **(P1) Editorial typography:** Clear display-to-body contrast, negative tracking (`-0.02em` to `-0.04em`) and tight leading (`0.98–1.15`) on display headings, `text-wrap: balance` on headings, `55–72ch` measure on body copy.
- [ ] **(P1) Tabular numerals:** `font-variant-numeric: tabular-nums` applied on every KPI, live counter, table column, timestamp, and price.
- [ ] **(P1) Shadowless elevation discipline:** Depth uses OKLCH lightness steps, 1px hairline borders, and subtle top bezel highlights instead of thick blurry drop shadows or gratuitous glassmorphism.
- [ ] **(P1) Honest domain visuals & copy:** No placeholder sparkle (`✨`) icons, fake rounded stats, or generic stock gradients.

---

## 2. Design System & Component Craft Checklist

- [ ] **(P0) Semantic token compliance:** Zero hardcoded hex/RGB values or raw scale classes (`bg-slate-900`, `text-gray-400`) inside reusable UI components; all surfaces/inks/borders reference `@theme inline` semantic tokens.
- [ ] **(P0) Strict TypeScript:** `tsc --noEmit` passes with `strict: true`, zero `any`, zero `@ts-ignore`, and proper `React.ComponentProps<"...">` inheritance.
- [ ] **(P0) Complete interaction states:** Every interactive element defines default, hover, active, `focus-visible`, disabled, loading/pending, empty, and error states.
- [ ] **(P1) Composable API:** Complex components use compound sub-parts with `data-slot`, `cva` + `cn()`, single consistent polymorphism (`render` or `asChild`), and controlled/uncontrolled support.
- [ ] **(P1) Third-party snippet audit:** Any adopted Aceternity/Magic UI/21st.dev code has been stripped of hardcoded colors, checked for license/deps/bundle size, and wrapped in reduced-motion guards.
- [ ] **(P1) Tailwind v4 hygiene:** Custom resets live inside `@layer base`, `border-border` and `ring-2` are explicit, CSS vars use `(--token)` syntax, and `outline-hidden` is used instead of `outline-none` when preserving forced-colors focus.

---

## 3. Layout & Responsive Checklist

- [ ] **(P0) Zero horizontal overflow:** Tested cleanly across `360px`, `390px`, `768px`, `1024px`, `1280px`, `1440px`, and `1920px+`.
- [ ] **(P0) Viewport zoom survival (WCAG 1.4.4):** At 200% browser zoom and `320px` CSS width, no content clips, overlaps, or forces horizontal scroll (fluid `clamp()` uses `rem + vw`, never pure `vw`).
- [ ] **(P1) Structural alignment:** Sibling grid items align horizontally across shared baselines/tracks (using CSS `subgrid` where needed); inner padding < sibling gap < section gap (Gestalt proximity).
- [ ] **(P1) Container-aware modules:** Reusable cards/panels placed in variable-width sidebars or grids respond via `@container` queries (`cqi` / `@md:`) rather than brittle global viewport breakpoints.
- [ ] **(P1) Mobile ergonomics:** Full-height views use `100dvh` (not `100vh`) + `env(safe-area-inset-*)`; dense tables adapt cleanly (horizontal scroll container with sticky column or card/row transform); coarse pointers get ≥ 44×44px touch targets.

---

## 4. Accessibility Checklist (WCAG 2.2 AA)

- [ ] **(P0) Semantic landmarks & heading tree:** Unique `<main>`, proper `<header>`/`<nav>`/`<aside>`/`<footer>` (distinct `aria-label` when multiple `<nav>` exist), single logical `<h1>`, no skipped heading levels for styling.
- [ ] **(P0) Full keyboard operability:** Every action reachable via `Tab`/`Shift+Tab`, `Enter`/`Space`, Arrow keys (composite widgets), and `Escape` (overlays). Zero keyboard traps.
- [ ] **(P0) Focus visibility & non-obscuration:** Crisp `:focus-visible` indicator (≥ 3:1 contrast, ≥ 2px ring/outline); `scroll-padding-top` / `scroll-margin-top` prevents sticky headers/footers from hiding focused elements (WCAG 2.4.11 AA).
- [ ] **(P0) Modal & overlay hygiene:** Dialogs trap focus, mark background inert, dismiss on `Escape`, carry `aria-labelledby`, and restore focus to the invoking trigger on close.
- [ ] **(P0) Color contrast:** Text ≥ **4.5:1** (≥ **3:1** for large text); interactive borders, icons, and active states ≥ **3:1** against adjacent colors in both light and dark modes.
- [ ] **(P0) Interactive target size & dragging:** All controls meet ≥ **24×24 CSS px** minimum (WCAG 2.5.8 AA; 44×44px target on touch). Every drag interaction has a click/button/keyboard alternative (WCAG 2.5.7 AA).
- [ ] **(P0) Forms & live updates:** Every input has an explicit `<label>`, error text bound via `aria-describedby` + `aria-invalid`, and async alerts/toasts announced via `aria-live="polite"` / `role="alert"`.
- [ ] **(P0) Reduced motion safety:** With `prefers-reduced-motion: reduce`, all spatial/parallax/continuous motion reduces to opacity/instant settlement and **zero elements remain stuck invisible**.

---

## 5. Performance & Animation Checklist

- [ ] **(P0) LCP ≤ 2.5s:** LCP hero image uses `loading="eager"`, `fetchpriority="high"`, modern AVIF/WebP `<picture>`, and explicit `width`/`height` or `aspect-ratio`.
- [ ] **(P0) CLS ≤ 0.1:** Every image, video, chart, and async slot reserves explicit aspect ratio or min-height; fonts use `font-display: optional` or `swap` + metric overrides (`size-adjust`).
- [ ] **(P0) INP ≤ 200ms:** No synchronous Long Tasks > 50ms in event handlers (yield with `scheduler.yield()` or offload to Web Workers); zero per-frame React `setState` on scroll/pointermove.
- [ ] **(P0) Compositor-only animation:** Only `transform`, `opacity`, and simple `clip-path` are animated; zero layout-thrashing loops; no permanent global `will-change`.
- [ ] **(P1) Lightest motion tier chosen:** Pure CSS used for simple hover/entry states; Motion uses `<LazyMotion strict>` where bundle-sensitive; GSAP used only for complex timelines/ScrollTrigger/SplitText/SVG; Three.js dynamically imported (`ssr: false`), DPR clamped `[1, 2]`, paused offscreen, exhaustively `.dispose()`d.
- [ ] **(P1) Bundle & lifecycle hygiene:** Heavy routes/modals/charts code-split via dynamic `import()`; no `unload` listeners breaking `bfcache`; third-party scripts deferred or removed.
