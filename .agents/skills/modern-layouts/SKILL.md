---
name: modern-layouts
description: >-
  Architects deliberate, domain-authentic web page structures using Swiss 12/24-column exposed-hairline grids, CSS subgrid cross-card alignment, asymmetric editorial splits, mathematical broken grids, sticky storytelling rails, fixed 100dvh master-detail workspace shells, logical CSS properties, and Gestalt spacing hierarchy. Load during Step 6 of the frontend workflow when structuring new pages, dashboards, editorial spreads, or operational workspaces, when sibling cards misalign across uneven copy, or when breaking monotonous AI card-grid layouts.
---

# Modern Layouts

## 1. Purpose & Responsibilities

`modern-layouts` governs **macro and meso spatial architecture** (Step 6 of [`WORKFLOW.md`](../../frontend/WORKFLOW.md)). It translates a domain's Visual Direction Brief into semantic HTML landmarks and deliberate CSS Grid/Flex geometry that organize reading rhythm, visual weight, and operational density without falling back to generic rounded card grids.

Core responsibilities:
- **Match layout grammar to business domain:** Distinct spatial systems for high-density operational SaaS (`100dvh` master-detail shells), industrial/B2B platforms (exposed `1px` Swiss hairline grids), editorial commerce (`4/8` & `5/7` splits with sticky rails), and creative portfolios (mathematical broken grids on an underlying scaffold).
- **Guarantee structural alignment:** Synchronize horizontal baselines across sibling cells with CSS `subgrid` rather than brittle `min-height` hacks.
- **Enforce semantic landmarks & logical flow:** Build on `<header>`, `<nav>`, `<main>`, `<aside>`, `<footer>`, `<search>`, and CSS logical properties (`inline`/`block`) with zero horizontal blowout (`min-w-0`, `min-h-0`).
- **Protect focus & ergonomics:** Pair sticky chrome with `scroll-padding-top` / `scroll-margin-top` (WCAG 2.4.11 AA) and native scrolling (zero scroll-jacking).

All rules uphold [`GUIDELINES.md`](../../frontend/GUIDELINES.md) and gate against [`CHECKLISTS.md`](../../frontend/CHECKLISTS.md).

---

## 2. When to Use (and When to Hand Off to Sibling Skills)

Load this skill whenever you:
- Establish page skeletons, navigation shells, or multi-pane dashboards (Workflow Step 6).
- Replace monotonous 3-column rounded icon-card stacks ("Card Grid of Despair") with editorial, Swiss, or asymmetric layouts.
- Fix uneven sibling heights/baselines, broken `position: sticky` rails, or clipped `100vh` app frames.
- Structure long-form narrative pages using sticky index/media rails alongside scrolling prose.

### Handoffs to Sibling Skills

| When the task requires... | Hand off to |
| :--- | :--- |
| Choosing the visual thesis, typography pairing, neutral temperature, or domain density tier | [`frontend-design`](../frontend-design/SKILL.md) |
| Defining semantic OKLCH surface, hairline (`--border`), or spacing tokens in `@theme inline` | [`design-system`](../design-system/SKILL.md) |
| Adapting reusable widgets via `@container` queries, fluid `clamp()` scales, mobile nav/tables, or touch targets | [`responsive-design`](../responsive-design/SKILL.md) |
| Building interactive controls, drawers, popovers, or compound primitives inside layout regions | [`premium-components`](../premium-components/SKILL.md) |
| Adding scroll-linked animations, shared-element `layoutId` transitions, or choreographed reveals | [`advanced-animations`](../advanced-animations/SKILL.md) |
| Auditing landmark labels, heading hierarchy, focus traps, or full WCAG 2.2 AA keyboard contracts | [`frontend-accessibility`](../frontend-accessibility/SKILL.md) |
| Running final optical alignment, whitespace ratio, and anti-AI-slop inspection | [`visual-quality-review`](../visual-quality-review/SKILL.md) |

---

## 3. Detailed Implementation Guidelines

For full specifications, track math, logical-property mappings, and Gestalt tables, load [`references/layout-archetypes.md`](./references/layout-archetypes.md).

### Step 1: Commit to a Domain Archetype Before Writing Grid Markup
1. **Operational / SaaS Workspace:** Fixed `h-dvh` frame (`grid-rows-[auto_minmax(0,1fr)]`) with collapsible sidebar `<nav>`, sticky toolbar, independent scrollable `<main>` and `<aside>` panes (`overscroll-contain`), and zero marketing hero chrome.
2. **Industrial / Corporate B2B:** Exposed `1px` Swiss hairline grid (`bg-border gap-px border border-border`) across a 12- or 24-column scaffold with monospace indices (`tabular-nums`) and crisp flat surface steps (`bg-background` → `bg-card`).
3. **Editorial / Narrative Flagship:** Asymmetric `4/8` or `5/7` splits pairing a `position: sticky` index or media rail (`items-start`) with `55–72ch` prose columns.
4. **Creative Showcase:** Mathematical broken grid anchored to an explicit 12/24-column scaffold (`col-start-* col-span-*`, deliberate negative-space columns) that collapses cleanly to a single linear reading order on narrow viewports.

### Step 2: Lay Down Semantic Landmarks & Prevent Blowout
- Emit exactly one `<main>` (with a skip-to-content target `#main-content` and `tabIndex={-1}`), `<header>`, `<footer>`, and labeled `<nav aria-label="...">` / `<aside aria-label="...">` regions before styling cells.
- Add `min-w-0` on every CSS Grid or Flexbox child that holds long strings, tables, `<pre>` blocks, or flex rows, and `min-h-0` on scrollable grid/flex descendants inside `h-dvh` shells.

### Step 3: Align Siblings Across Tracks with CSS `subgrid`
- Never stretch sibling cards with guessed `min-h-*` heights. Make the parent grid hold the shared rows (`grid-cols-1 lg:grid-cols-12`) and place `lg:grid-rows-subgrid lg:row-span-4` on each sibling `<article>`.
- When pairing `subgrid` with a `gap-px bg-border` hairline grid, override internal row gaps (`lg:gap-y-0`) on `<article>` while preserving parent column/band hairlines.

### Step 4: Enforce Sticky Safety & Unobscured Focus (WCAG 2.4.11)
- Every ancestor of a `sticky` element must avoid `overflow-hidden` / `overflow-auto`; use `overflow-x-clip` if horizontal edge clipping is required.
- Set `items-start` (or `self-start` on the sticky child) so grid/flex stretch alignment does not lock the sticky rail to the full height of its track.
- Apply `scroll-pt-*` on every scroll container that holds a sticky header/toolbar (and `scroll-mt-*` on anchor targets) so keyboard `Tab`/`Shift+Tab` never scrolls focused controls behind sticky chrome.

### Step 5: Apply Gestalt Spacing Math & Logical CSS Properties
- Maintain strict visual grouping on Tailwind v4's `0.25rem` (`4px`) spacing base:
  $$\text{inner-padding} < \text{sibling-gap} < \text{section-gap}$$
- Use logical properties everywhere (`ps-`, `pe-`, `ms-`, `me-`, `border-s`, `border-e`, `rounded-s-*`, `start-*`, `end-*`, `text-start`) so layouts mirror cleanly in RTL locales without duplicate overrides.

---

## 4. Best Practices

- **Explicit Tailwind v4 borders & focus:** Always write `border-border` (Tailwind v4 defaults `border` to `currentColor`), `ring-2 ring-ring`, and `outline-hidden` (preserving Windows High Contrast forced-colors focus rings).
- **Shadowless hairline elevation:** Separate adjacent layout regions with OKLCH surface lightness steps (`bg-background` vs `bg-card` vs `bg-muted`), `1px` `border-border` hairlines, and subtle top bezel highlights instead of `shadow-xl`/`shadow-2xl`.
- **Measure & wrapping discipline:** Cap editorial body columns at `max-w-[65ch]` (`55–72ch`), apply `text-balance` on headings, `text-pretty` on paragraphs, and `tabular-nums` on every metric, index, and timestamp.
- **Zero scroll-jacking:** Never intercept `wheel` or `touchmove` to manufacture fake scroll inertia on documentation, editorial, or operational layouts; pair native scrolling with `position: sticky`.
- **Preserve DOM order for accessibility:** Use CSS Grid placement (`col-start-*`) for visual composition only when visual order remains coherent with Tab/screen-reader DOM order; never scramble interactive forms or navigation via `order-*`.

---

## 5. Anti-Patterns

| Avoid | Instead |
| :--- | :--- |
| Repeating symmetrical 3-column `rounded-2xl` centered icon cards ("Card Grid of Despair") | Use asymmetric `5/4/3` or `4/8` Swiss hairline grids, `subgrid` editorial tracks, or structured index rows |
| Setting `overflow-hidden` on a page wrapper or `<main>` containing sticky rails | Use `overflow-x-clip` on outer wrappers so `position: sticky` stays functional |
| Guessing `min-h-[340px]` on cards to force footer alignment | Use `lg:grid-rows-subgrid lg:row-span-4` so heading, media, and footer tracks align mathematically across uneven copy |
| Using `h-screen` (`100vh`) on full-viewport workspaces | Use `h-dvh` (`100dvh`) with `grid-rows-[auto_minmax(0,1fr)]` and `min-h-0 overflow-y-auto` panes |
| Omitting `min-w-0` on grid/flex columns containing tables or code | Add `min-w-0` on grid/flex children so wide content scrolls locally instead of blowing out the grid track |
| Placing sticky headers/toolbars without `scroll-padding-top` | Set `scroll-pt-16` (header height + breathing room) on the scroll container to satisfy WCAG 2.4.11 AA |
| Center-aligning every section header and multi-line body paragraph | Align prose to `text-start` along strong left/inline-start grid rails and reserve centering for deliberate typographic moments |
| Hardcoding physical edges (`pl-6`, `border-l`, `right-0`) on reusable shells | Use logical properties (`ps-6`, `border-s border-border`, `end-0`) |

---

## 6. Core Pattern / Code Example

Concise Swiss 12-column hairline `subgrid` pattern (React 19 + Tailwind CSS v4, zero hardcoded colors):

```tsx
import type { ComponentProps } from "react";

interface EditorialEntry {
  readonly id: string;
  readonly index: string;
  readonly title: string;
  readonly summary: string;
  readonly href: string;
  readonly spanClass: "lg:col-span-5" | "lg:col-span-4" | "lg:col-span-3";
}

interface SwissTrackProps extends ComponentProps<"section"> {
  entries: readonly EditorialEntry[];
}

export function SwissTrack({ entries, className, ref, ...props }: SwissTrackProps) {
  return (
    <section ref={ref} className={`bg-background text-foreground ${className ?? ""}`} {...props}>
      <div className="grid grid-cols-1 gap-px border border-border bg-border lg:grid-cols-12">
        {entries.map((entry) => (
          <article
            key={entry.id}
            className={`${entry.spanClass} grid min-w-0 grid-rows-[auto_1fr_auto] bg-card lg:row-span-3 lg:grid-rows-subgrid lg:gap-y-0`}
          >
            <header className="px-5 pt-5 font-mono text-xs text-muted-foreground tabular-nums">
              {entry.index}
            </header>
            <div className="min-w-0 space-y-2.5 px-5 py-4">
              <h3 className="text-lg font-medium tracking-[-0.02em] text-balance">
                {entry.title}
              </h3>
              <p className="max-w-[60ch] text-sm leading-relaxed text-muted-foreground text-pretty">
                {entry.summary}
              </p>
            </div>
            <footer className="border-t border-border px-5 py-3.5">
              <a
                href={entry.href}
                className="inline-flex min-h-9 items-center text-sm font-medium text-foreground underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                Read dispatch
              </a>
            </footer>
          </article>
        ))}
      </div>
    </section>
  );
}
```

### Full Production Examples & Reference Specs
- **Asymmetric Swiss Hairline + CSS `subgrid` Editorial Section:** [`examples/swiss-subgrid-editorial.tsx`](./examples/swiss-subgrid-editorial.tsx)
- **Fixed `100dvh` Operational Master-Detail Workspace Shell:** [`examples/workspace-shell.tsx`](./examples/workspace-shell.tsx)
- **Layout Archetypes, Track Math, Logical CSS & Gestalt Reference:** [`references/layout-archetypes.md`](./references/layout-archetypes.md)

---

## 7. Quality Requirements & Verification Steps

Verify every layout against [`CHECKLISTS.md`](../../frontend/CHECKLISTS.md) (§1 & §3) before handing off to [`responsive-design`](../responsive-design/SKILL.md) or [`visual-quality-review`](../visual-quality-review/SKILL.md):

1. **Uneven-copy `subgrid` stress test:** Inject a 1-line title in column 1 and a 4-line title in column 3; confirm media and footer hairlines remain pixel-aligned across all sibling columns.
2. **Sticky focus visibility audit (WCAG 2.4.11):** Tab forward and `Shift+Tab` backward across every focusable control below sticky headers/toolbars; verify `scroll-padding-top` keeps the entire `:focus-visible` ring unobstructed.
3. **Scroll isolation & blowout test:** In `100dvh` shells, verify body scrolling never leaks outside designated panes, long unbroken tokens (`min-w-0`) never widen grid tracks, and no `overflow-hidden` ancestor breaks `position: sticky`.
4. **Logical direction sanity check:** Toggle `dir="rtl"` on `<html>` to verify borders, padding, and sidebar edges mirror cleanly.
5. **Typecheck & build gate:** Confirm strict TypeScript compilation (`tsc --noEmit`, zero `any`) and clean Tailwind v4 production build with zero hardcoded color classes.

---

## 8. Official Documentation References

- [MDN Web Docs — CSS Grid Layout](https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_grid_layout)
- [MDN Web Docs — CSS Subgrid](https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_grid_layout/Subgrid)
- [MDN Web Docs — CSS Logical Properties and Values](https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_logical_properties_and_values)
- [MDN Web Docs — CSS `position: sticky` & `scroll-padding-top`](https://developer.mozilla.org/en-US/docs/Web/CSS/position)
- [Tailwind CSS v4 — Grid Template Columns, Subgrid & Layout Utilities](https://tailwindcss.com/docs/grid-template-rows)
- [W3C WCAG 2.2 — Success Criterion 2.4.11 Focus Not Obscured (Minimum)](https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum.html)
- [W3C WAI-ARIA — Landmark Regions](https://www.w3.org/WAI/ARIA/apg/practices/landmark-regions/)
- [SiteInspire](https://www.siteinspire.com/) & [Minimal Gallery](https://minimal.gallery/) — Editorial & Swiss grid curation benchmarks
