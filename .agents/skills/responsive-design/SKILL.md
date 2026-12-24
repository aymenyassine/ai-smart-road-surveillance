---
name: responsive-design
description: >-
  Engineers fluid, container-aware, and touch-ergonomic web interfaces across viewports from 320px reflow to 2560px+ ultrawide displays using CSS Container Queries (@container, named containers, cqi units), WCAG 1.4.4 zoom-safe fluid clamp() typography and spacing, dvh/svh/lvh viewport units with safe-area insets, responsive data tables, mobile navigation adaptations, touch-safe hover queries, and WCAG 2.5.8/2.5.5 pointer target sizing. Load during Step 9 of the frontend workflow when adapting pages across devices, making reusable cards or panels respond to parent container width, or resolving zoom, overflow, table, or mobile touch defects.
---

# Responsive Design

## 1. Purpose & Responsibilities

`responsive-design` governs **cross-viewport adaptation, container-driven modularity, fluid scaling, and touch ergonomics** (Step 9 of [`WORKFLOW.md`](../../frontend/WORKFLOW.md)). It ensures every interface flows seamlessly from `320px` CSS reflow and `360px` phones through tablets, laptops, and `2560px+` ultrawide monitors with zero horizontal overflow, zero JavaScript layout observers, and strict WCAG 2.2 AA zoom and target-size compliance.

Core responsibilities:
- **Separate macro and micro responsiveness:** Use viewport breakpoints (`sm:`–`2xl:`) strictly for macro page shells and navigation chrome; use CSS Container Queries (`@container`, named `@container/panel`, `cqi`) for every reusable card, widget, sidebar panel, and strip.
- **Protect 200% browser zoom (WCAG 1.4.4):** Author every fluid `clamp()` expression by combining `rem` + `vw`/`cqi`—never pure `vw`—so user text scaling always works.
- **Adapt dense data & chrome cleanly:** Transform wide data tables and desktop navigation intentionally for narrow screens instead of squashing or clipping content.
- **Respect physical viewport & input capabilities:** Use `dvh`/`svh`/`lvh` + `env(safe-area-inset-*)`, rely on Tailwind v4's touch-safe `hover:` (`@media (hover: hover)`), and enforce `≥ 24×24px` everywhere (WCAG 2.5.8 AA) and `≥ 44×44px` on coarse pointers (WCAG 2.5.5 target).

All standards align with [`GUIDELINES.md`](../../frontend/GUIDELINES.md) and gate against [`CHECKLISTS.md`](../../frontend/CHECKLISTS.md).

---

## 2. When to Use (and When to Hand Off to Sibling Skills)

Load this skill whenever you:
- Adapt an existing layout skeleton across phone, tablet, desktop, and ultrawide screens (Workflow Step 9).
- Build a reusable panel, KPI strip, or card that may live inside a narrow sidebar (`~260px`) on one screen and a wide main column (`~900px`) on another.
- Design fluid typography/spacing scales (`clamp()`), responsive tables, mobile navigation shells, or bottom bars with iOS/Android safe-area insets.
- Audit `320px` reflow (WCAG 1.4.10), 200% browser zoom (WCAG 1.4.4), sticky mobile hover bugs, or cramped touch targets.

### Handoffs to Sibling Skills

| When the task requires... | Hand off to |
| :--- | :--- |
| Macro page grid geometry, Swiss hairlines, CSS `subgrid`, sticky rails, or `100dvh` app shells | [`modern-layouts`](../modern-layouts/SKILL.md) |
| Defining fluid typography/spacing scales or custom container tokens centrally in `@theme inline` | [`design-system`](../design-system/SKILL.md) |
| Building accessible mobile drawers, bottom sheets, popovers, or compound primitives | [`premium-components`](../premium-components/SKILL.md) |
| Auditing focus traps, ARIA states, or full keyboard contracts on responsive drawers/tables | [`frontend-accessibility`](../frontend-accessibility/SKILL.md) |
| Authoring responsive `<picture>` / `srcset` / `sizes` images and preventing responsive CLS | [`frontend-performance`](../frontend-performance/SKILL.md) |
| Verifying visual density, alignment, and polish across all viewport tiers | [`visual-quality-review`](../visual-quality-review/SKILL.md) |

---

## 3. Detailed Implementation Guidelines

For full Tailwind v4 container tables, Utopia zoom-proof math, table/navigation patterns, and safe-area formulas, load [`references/fluid-and-container-patterns.md`](./references/fluid-and-container-patterns.md).

### Step 1: Partition Viewport Queries vs. Container Queries
- **Viewport breakpoints (`md:`, `lg:`, `xl:`):** Control outer page grids, collapsible app sidebars, top-level navigation mode (drawer/bottom tabs vs desktop rail), and outer section padding.
- **Named CSS Container Queries (`@container/panel`, `@container/sidebar`):** Control internal orientation, density, sub-grid column count, and fluid `cqi` type/padding inside reusable components.
- Always declare `@container/<name>` (`container-type: inline-size`) on the **outer wrapper** and apply `@sm/<name>:`, `@lg/<name>:`, or `@max-md/<name>:` on **descendants**—a container cannot query its own size.

### Step 2: Author Zoom-Safe Fluid `clamp()` Scales
- Combine a positive `rem` intercept with a viewport or container slope:
  ```css
  font-size: clamp(1.125rem, 0.95rem + 0.85vw, 1.625rem);
  ```
- Verify the **WCAG 1.4.4 ratio check:** Ensure `max <= 2.5 * min` and that at `200%` browser zoom (`1rem = 32px`), text enlarges to at least `2×` its `100%` size without clipping or horizontal scroll.
- Apply the same `rem + cqi` pattern inside `@container` components (e.g., `text-[clamp(1.375rem,1rem+3cqi,2.25rem)]`).

### Step 3: Adapt Tables & Navigation Intentionally
- **High-density operational tables** (cross-row numeric comparison required): Wrap `<table>` in a keyboard-focusable horizontal scroll region (`tabIndex={0}`, `role="region"`, `aria-labelledby`, `overflow-x-auto`) with a sticky first column (`sticky start-0 bg-card border-e border-border`) and `tabular-nums`.
- **Lightweight record lists** (order history, user cards, small catalogs): Transform cleanly to stacked `<article>` / `<dl>` rows below `md:` while preserving explicit field labels.
- **Mobile navigation:** Map 3–5 primary destinations to a fixed bottom tab bar (`pb-[env(safe-area-inset-bottom)]`, icon + visible label) or an accessible slide-over `<dialog>` drawer—never crush 7 desktop links into a wrapping two-line header.

### Step 4: Use Dynamic Viewport Units & Safe Areas
- Use `h-dvh` / `min-h-dvh` for full-height app shells and drawers so mobile browser chrome never clips bottom toolbars; use `min-h-svh` on static landing heroes to eliminate height jumps while scrolling.
- Pad fixed edge bars with `env(safe-area-inset-bottom)` / `env(safe-area-inset-top)` (paired with `viewport-fit=cover` in `<meta name="viewport">`).

### Step 5: Enforce Input-Capability & Touch Ergonomics
- Tailwind CSS v4 automatically scopes `hover:` inside `@media (hover: hover)`, preventing sticky hover states on touch devices. Never gate critical actions exclusively behind `hover:`—pair `group-hover:` with `group-focus-within:` and `pointer-coarse:opacity-100`.
- Guarantee every interactive control meets `≥ 24×24px` (WCAG 2.5.8 AA) and upgrades to `≥ 44×44px` on touch (`pointer-coarse:min-h-11 pointer-coarse:min-w-11` or expanded pseudo-element hit zones).

---

## 4. Best Practices

- **Zero JS for layout adaptation:** Replace `ResizeObserver` and `useMediaQuery` layout switches with native `@container` queries to eliminate SSR hydration mismatches, CLS, and main-thread overhead.
- **Mobile-first base with targeted `@max-*` overrides:** Author single-column mobile styles as default and layer `sm:`/`@sm:` upward; use `@max-sm:` / `max-md:` strictly for localized narrow-only adjustments to avoid style wars.
- **Guard container overflow:** Pair every flex/grid item inside responsive strips with `min-w-0` so long URLs, IDs, or labels truncate or wrap inside the container instead of expanding it.
- **Keep Tailwind v4 syntax crisp:** Always specify `border-border`, `ring-2 ring-ring`, `outline-hidden`, and semantic color tokens (`bg-card`, `text-muted-foreground`)—never hardcode hex or raw palette classes.
- **Test across real density extremes:** Validate both a narrow `260px` sidebar slot and an ultrawide `1920px+` canvas (capping prose at `55–72ch` and outer page containers at a domain-appropriate max width).

---

## 5. Anti-Patterns

| Avoid | Instead |
| :--- | :--- |
| Pure viewport-unit text (`text-[4vw]`) that breaks 200% zoom | `clamp(1.25rem, 0.9rem + 1.5vw, 2.25rem)` combining `rem` + `vw`/`cqi` |
| Viewport breakpoints (`lg:flex-row`) inside reusable cards/widgets | Named CSS container queries (`@container/panel` + `@lg/panel:flex-row`) |
| `ResizeObserver` or `window.innerWidth` React state toggling CSS layouts | Pure CSS `@container` queries (0 KB JS, SSR-safe, zero CLS) |
| `h-screen` (`100vh`) on mobile shells and full-height drawers | `h-dvh` (interactive shells) or `min-h-svh` (stable heroes) + `env(safe-area-inset-*)` |
| Hiding row actions with `opacity-0 group-hover:opacity-100` alone | Pair with `group-focus-within:opacity-100 pointer-coarse:opacity-100` |
| Tiny `18×18px` touch buttons packed edge-to-edge on phones | `≥ 24×24px` minimum everywhere (WCAG 2.5.8) and `≥ 44×44px` on `pointer-coarse:` (WCAG 2.5.5) |
| Compressing 8-column desktop tables into unreadable narrow columns | Sticky first-column horizontal scroll (`overflow-x-auto`) or responsive `<dl>`/card rows |
| Blanket `overflow-x: hidden` on `<body>` hiding broken children | Fix overflowing descendants (`min-w-0`, `max-w-full`) and use `overflow-x-clip` only where intentional |

---

## 6. Core Pattern / Code Example

Concise container-adaptive panel using Tailwind v4 named `@container/panel` queries and zoom-safe `cqi` scaling (React 19, zero JS observers):

```tsx
import type { ComponentProps } from "react";

interface MetricStripProps extends ComponentProps<"article"> {
  readonly label: string;
  readonly value: string;
  readonly delta: string;
  readonly actionLabel: string;
  readonly onAction?: () => void;
}

export function MetricStrip({
  label,
  value,
  delta,
  actionLabel,
  onAction,
  className,
  ref,
  ...props
}: MetricStripProps) {
  return (
    <article
      ref={ref}
      className={`@container/panel border border-border bg-card text-foreground ${className ?? ""}`}
      {...props}
    >
      <div className="flex flex-col gap-4 p-[clamp(0.875rem,0.65rem+2cqi,1.5rem)] @lg/panel:flex-row @lg/panel:items-center @lg/panel:justify-between">
        <div className="min-w-0 space-y-1">
          <p className="font-mono text-xs uppercase tracking-[0.06em] text-muted-foreground">
            {label}
          </p>
          <div className="flex flex-wrap items-baseline gap-2.5">
            <p className="font-mono text-[clamp(1.375rem,1.05rem+2.5cqi,2.25rem)] font-semibold leading-none tracking-[-0.03em] tabular-nums">
              {value}
            </p>
            <span className="font-mono text-xs text-muted-foreground tabular-nums">
              {delta}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={onAction}
          className="inline-flex min-h-9 w-full items-center justify-center border border-border bg-background px-3.5 text-sm font-medium text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring outline-hidden pointer-coarse:min-h-11 @sm/panel:w-auto"
        >
          {actionLabel}
        </button>
      </div>
    </article>
  );
}
```

### Full Production Example & Reference Specification
- **Named `@container/panel` Multi-Geometry Component (Sidebar Widget → Analytical Strip):** [`examples/container-adaptive-panel.tsx`](./examples/container-adaptive-panel.tsx)
- **Fluid Math, Container Queries, Responsive Tables, Mobile Nav & Pointer Ergonomics:** [`references/fluid-and-container-patterns.md`](./references/fluid-and-container-patterns.md)

---

## 7. Quality Requirements & Verification Steps

Verify every responsive surface against [`CHECKLISTS.md`](../../frontend/CHECKLISTS.md) (§3 & §4) before completion:

1. **Multi-viewport overflow sweep:** Inspect at `320px` (WCAG 1.4.10 reflow), `360px`, `390px`, `768px`, `1024px`, `1280px`, `1440px`, and `1920px+`; confirm `document.documentElement.scrollWidth <= window.innerWidth` at every width.
2. **200% browser zoom verification (WCAG 1.4.4):** Zoom the browser to `200%` at `1280×720`; confirm all `clamp()` headings and body copy scale cleanly with zero overlapping text, clipped buttons, or horizontal scroll.
3. **Container portability stress test:** Render every modular widget inside both a narrow `260px` sidebar column and a wide `960px` main canvas at the *same* desktop viewport width; confirm layout adapts smoothly via `@container` without viewport-width leaks.
4. **Coarse-pointer & hover audit:** Emulate touch (`pointer: coarse`, `hover: none`) in DevTools; confirm zero orphaned hover-only controls, zero sticky hover styles, and `≥ 44×44px` hit areas on primary touch controls (`≥ 24×24px` minimum everywhere).
5. **Typecheck & build gate:** Confirm `tsc --noEmit` (`strict: true`, zero `any`) and clean Tailwind v4 production build.

---

## 8. Official Documentation References

- [Tailwind CSS v4 — Responsive Design & Built-in Container Queries](https://tailwindcss.com/docs/responsive-design)
- [MDN Web Docs — CSS Container Queries & Container Query Length Units (`cqi`, `cqw`)](https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_containment/Container_queries)
- [MDN Web Docs — CSS `clamp()`](https://developer.mozilla.org/en-US/docs/Web/CSS/clamp)
- [MDN Web Docs — Dynamic Viewport Units (`dvh`, `svh`, `lvh`) & `env()`](https://developer.mozilla.org/en-US/docs/Web/CSS/length#viewport-percentage_lengths)
- [MDN Web Docs — `@media (hover)` & `@media (pointer)` Interaction Features](https://developer.mozilla.org/en-US/docs/Web/CSS/@media/pointer)
- [Utopia — Fluid Responsive Typography & Space Calculators](https://utopia.fyi/)
- [W3C WCAG 2.2 — Resize Text (1.4.4), Reflow (1.4.10), Target Size Minimum (2.5.8) & Enhanced (2.5.5)](https://www.w3.org/TR/WCAG22/)
- [web.dev — Responsive Design & Core Web Vitals](https://web.dev/)
