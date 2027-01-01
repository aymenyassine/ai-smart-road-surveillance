# Layout Archetypes & Spatial Math Reference

Deep architectural reference for [`modern-layouts`](../SKILL.md). Every pattern upholds [`GUIDELINES.md`](../../../frontend/GUIDELINES.md) and [`CHECKLISTS.md`](../../../frontend/CHECKLISTS.md) using Tailwind CSS v4 semantic tokens and native modern CSS.

---

## 1. Domain-to-Archetype Decision Matrix

Choose structural geometry from the product's actual domain and task cadence—never default to a generic marketing grid.

| Business Domain | Primary Layout Archetype | Grid Geometry | Density Tier | Scroll Model |
| :--- | :--- | :--- | :--- | :--- |
| **Operational / SaaS Console** | Fixed `100dvh` Master-Detail Shell | Collapsible nav rail (`3.5rem`/`15rem`) + `minmax(0,1fr)` workspace + optional `22rem` inspector | High ("compression without ambiguity") | Locked viewport frame; independent `overflow-y-auto overscroll-contain` panes |
| **Industrial / Technical B2B** | Swiss 12- or 24-Column Exposed-Hairline Grid | `gap-px bg-border` structural grid, asymmetric `4/8`, `5/4/3`, or `3/6/3` tracks | Medium-High | Standard document scroll; optional sticky section indices |
| **Editorial / Flagship Commerce** | Asymmetric Editorial Spreads (`5/7`, `4/8`) + Sticky Rails | Generous outer margins, `5/7` lookbook/spec splits, `4/5` visual anchors | Editorial (high whitespace ratio) | Native document scroll with `position: sticky` narrative or purchase rails |
| **Creative Studio / Architecture** | Mathematical Broken Grid on 12/24-Col Scaffold | Intentional empty columns, staggered `col-start-*` / `row-start-*`, toggleable Grid/Index views | Editorial-Expressive | Native document scroll; clean linear collapse below `lg` |

---

## 2. Swiss 12-Column & 24-Column Exposed-Hairline Grids

Swiss typographic grids establish unmistakable authority by treating structural `1px` borders (`--border`) as the visible architecture instead of floating rounded boxes with blurry drop shadows.

### Technique A: The `gap-px bg-border` Hairline Matrix (Zero Double Seams)
Instead of juggling `border-r` and `border-b` rules that double up to `2px` where adjacent cells meet, let the grid container's background paint the hairlines through a `1px` gap:

```html
<!-- Outer 1px frame + exact 1px internal hairlines with zero double-border seams -->
<div class="grid grid-cols-1 gap-px border border-border bg-border md:grid-cols-12">
  <div class="bg-card p-6 md:col-span-5">Primary column (5/12)</div>
  <div class="bg-card p-6 md:col-span-4">Secondary column (4/12)</div>
  <div class="bg-card p-6 md:col-span-3">Metadata column (3/12)</div>
</div>
```

**Critical guardrails for `gap-px bg-border`:**
1. **Incomplete final rows:** If the final row of an explicit grid has fewer columns than 12, empty trailing grid space will expose `bg-border` as a solid colored block. Either ensure every row sums to 12/24 columns, span the final summary/CTA cell across remaining columns, or fill with an intentional quiet spacer cell (`bg-background`).
2. **Surface contrast:** Keep `--border` subtle (light translucent hairline in OKLCH) and paint every cell explicitly with `bg-card` or `bg-background`.
3. **24-column fine precision:** Use `grid-cols-24` (`repeat(24, minmax(0, 1fr))`) on desktop (`xl:`) when juxtaposing narrow monospace index gutters (`col-span-2`), asymmetric content bands (`col-span-9` + `col-span-13`), or financial/telemetry matrices where 12 columns feel too coarse.

### Technique B: Full-Bleed Band Rules with Aligned Inner Rails
For editorial and B2B pages where horizontal hairlines span `100%` viewport width while content respects a `max-w-7xl` rail:
- Place `border-y border-border` on the full-bleed `<section>` band.
- Place `mx-auto max-w-7xl border-x border-border` (optional at `2xl:`) on the inner container, dividing internal columns with logical `lg:border-e lg:border-border`.

---

## 3. CSS `subgrid` for Cross-Card Baseline Alignment

Standard CSS Grid isolates each card's inner rows, causing headings, images, and footers to drift vertically whenever sibling titles wrap to different line counts. CSS `subgrid` links sibling children directly to shared parent row tracks.

### Anatomy of a 4-Track Row Subgrid
Suppose a 3-column desktop band displays cards with four vertical regions:
1. **Row 1:** Index / category eyebrow (`auto`)
2. **Row 2:** Title + summary (`1fr` / `auto` — expands uniformly to the tallest sibling)
3. **Row 3:** Aspect-locked media frame (`auto`)
4. **Row 4:** Footer metadata + action link (`auto` — locked flush to a shared baseline)

```css
/* Parent declares column tracks; child spans 4 row tracks and adopts them via subgrid */
@media (width >= 64rem) {
  .editorial-grid {
    display: grid;
    grid-template-columns: repeat(12, minmax(0, 1fr));
    gap: 1px;
  }

  .editorial-card {
    display: grid;
    grid-row: span 4;
    grid-template-rows: subgrid;
    /* Override inherited parent row-gap so internal card slots stay seamless,
       while parent gap-y still draws a 1px hairline between multi-row bands */
    row-gap: 0;
  }
}
```

### Column Subgrid (`grid-cols-subgrid`)
Use column `subgrid` when nested `<header>`, `<form>` rows, or sticky summary bars must align pixel-for-pixel with parent grid rails without duplicating column templates:

```html
<section class="grid grid-cols-1 gap-x-6 lg:grid-cols-12">
  <header class="grid grid-cols-subgrid border-b border-border pb-4 lg:col-span-12">
    <span class="font-mono text-xs text-muted-foreground lg:col-span-4">02 / SPECS</span>
    <h2 class="text-2xl font-medium tracking-[-0.025em] lg:col-span-8">Grid-locked header</h2>
  </header>
</section>
```

### Subgrid Gotchas Checklist
- **Match child count to `row-span-N`:** If an `<article>` has `lg:row-span-4 lg:grid-rows-subgrid`, it must contain **exact 4 direct child elements** (wrap multi-element groups cleanly). Extra direct children trigger implicit tracks and break alignment.
- **Mobile collapse:** Scope `lg:grid-rows-subgrid lg:row-span-4` to the multi-column breakpoint; on single-column mobile, let each `<article>` use `grid-rows-[auto_1fr_auto_auto]` so stacked articles flow naturally.
- **Prevent text blowout:** Always pair subgrid items with `min-w-0` so long links or monospace tokens wrap rather than inflating column tracks.

---

## 4. Asymmetric Editorial Splits (`4/8`, `5/7`, `3/6/3`)

Equal `50/50` (`6/6`) splits feel inert and indecisive. Asymmetric splits create clear visual hierarchy between primary focus and supporting context.

| Split Ratio | 12-Col Tailwind v4 | Visual Role | Ideal Use Cases |
| :--- | :--- | :--- | :--- |
| **`4 / 8`** | `lg:col-span-4` + `lg:col-span-8` | Crisp anchor rail + expansive canvas | Documentation index + prose, section kicker + specification table, sticky filter summary + catalog |
| **`5 / 7`** | `lg:col-span-5` + `lg:col-span-7` | Balanced editorial tension | Product narrative + `4/5` lookbook photography, architecture brief + schematic diagram |
| **`5 / 4 / 3`** | `lg:col-span-5` + `lg:col-span-4` + `lg:col-span-3` | Graded editorial lead, secondary, and brief | Dispatch grids, multi-tier feature architecture, case study highlights |
| **`3 / 6 / 3`** | `xl:col-span-3` + `xl:col-span-6` + `xl:col-span-3` | Centered reading measure (`~65ch`) flanked by metadata & TOC | Long-form technical reports, legal/policy hubs, research briefings |

**Optical balance rule:** When the narrower column carries denser dark/solid visual weight (e.g., high-contrast display typography or a dark telemetry plate) and the wider column carries airier photography or structured prose, the two sides feel balanced without ever looking symmetrical.

---

## 5. Mathematical Broken Grids

A broken grid is **never random positioning** (`translate-y-[37px]`, negative margins colliding with text). It is controlled asymmetry built strictly on top of a hidden 12- or 24-column scaffold.

### Core Construction Rules
1. **Explicit column & row placement:** Leave deliberate empty columns (`lg:col-start-2 lg:col-span-5`, then `lg:col-start-8 lg:col-span-5 lg:mt-20`) so negative space acts as an active compositional element.
2. **Controlled overlap only on media + captions:** If a caption plate overlaps a media corner (`lg:col-start-6 lg:col-span-5 lg:row-start-2`), back the caption with an opaque `bg-card border border-border` surface guaranteeing ≥ 4.5:1 text contrast—never lay raw text over unshielded photography.
3. **Strict DOM & focus order:** Visual staggering must follow top-to-bottom, inline-start-to-inline-end reading order so keyboard `Tab` movement never jumps erratically.
4. **Zero broken-grid artifacts on mobile:** Below `lg:` (`64rem`), reset all `col-start-*`, `row-start-*`, and vertical stagger offsets (`lg:mt-*`) so narrow viewports get a clean, effortless vertical reading sequence.

---

## 6. Sticky Storytelling Rails (Without Scroll-Jacking)

Sticky rails anchor orientation (chapter index, live diagram, summary spec, or sticky photography) while detailed narrative scrolls smoothly alongside using native browser momentum.

### Mandatory Structural Invariants

```html
<!-- Ancestor MUST use overflow-x-clip (NEVER overflow-hidden) -->
<section class="overflow-x-clip bg-background py-16 lg:py-24">
  <div class="mx-auto grid max-w-7xl grid-cols-1 items-start gap-10 px-6 lg:grid-cols-12 lg:gap-12">
    <!-- Sticky rail: items-start on parent (or self-start) keeps box height intrinsic -->
    <aside class="min-w-0 lg:sticky lg:top-[calc(var(--header-height,3.5rem)+1.5rem)] lg:col-span-4">
      <p class="font-mono text-xs uppercase tracking-[0.08em] text-muted-foreground">03 / ARCHITECTURE</p>
      <h2 class="mt-3 text-3xl font-medium tracking-[-0.03em] text-balance">
        Deterministic event ingestion
      </h2>
      <p class="mt-4 max-w-[42ch] text-sm leading-relaxed text-muted-foreground text-pretty">
        Narrative context stays pinned while operational stages scroll naturally beside it.
      </p>
    </aside>

    <!-- Scrolling narrative track: MUST be taller than the sticky rail -->
    <div class="min-w-0 space-y-12 lg:col-span-8">
      <!-- Sequenced narrative chapters with scroll-mt for deep-link & focus safety -->
      <article id="stage-1" class="scroll-mt-24 border-t border-border pt-6">...</article>
      <article id="stage-2" class="scroll-mt-24 border-t border-border pt-6">...</article>
    </div>
  </div>
</section>
```

### Why `position: sticky` Fails (and the Exact Fix)
1. **Ancestor overflow trap:** Any ancestor with `overflow: hidden`, `overflow: auto`, or `overflow: scroll` establishes a scroll container and cancels viewport-relative sticking. **Fix:** Replace `overflow-hidden` with `overflow-x-clip` (`overflow-x: clip` clips paint without creating a scroll container).
2. **Stretched grid item:** CSS Grid defaults to `align-items: stretch`, making the sticky rail as tall as its parent track (zero room to travel). **Fix:** Put `items-start` on the grid parent or `self-start` on the sticky rail.
3. **Oversized sticky rail:** If the sticky rail is taller than `100dvh - topOffset`, its bottom becomes unreachable. **Fix:** Keep sticky rails concise, or cap height (`lg:max-h-[calc(100dvh-6rem)] lg:overflow-y-auto`) with `overscroll-contain`.
4. **Focus obscured by sticky header (WCAG 2.4.11 AA):** Set `scroll-padding-top: calc(var(--header-height) + 1rem)` on `html` (and on internal scroll panes) plus `scroll-margin-top` on anchor headings.

---

## 7. Fixed `100dvh` Master-Detail Workspace Shells

High-density operational dashboards, IDEs, triage consoles, and monitoring tools require a locked viewport frame where chrome stays anchored and individual panes scroll independently.

### Core Structural Rules
- **Viewport height:** Use `h-dvh` (`100dvh`, with fallback `h-screen h-dvh` if targeting older engines) — never bare `100vh` which clips bottom controls behind dynamic mobile/tablet browser toolbars.
- **Two-row outer frame:** `grid h-dvh grid-rows-[auto_minmax(0,1fr)] overflow-hidden`.
- **Pane isolation:** Inside row 2, every independently scrollable column (`<nav>`, `<main>`, `<aside>`) **must** set `min-h-0 min-w-0 overflow-y-auto overscroll-contain`. Without `min-h-0` (or `minmax(0, 1fr)`), CSS Grid/Flex items expand to their intrinsic content height and disable inner scrolling.
- **Sticky sub-toolbars inside panes:** Place `sticky top-0 z-10 border-b border-border bg-background/95` inside `<main>`, and immediately add `scroll-pt-16` (toolbar height + 16px buffer) to `<main>` so keyboard navigation never slides focused items beneath the toolbar.
- **Landmark hygiene:**
  - `<header>` for global workspace bar (sidebar toggle, context breadcrumb, command trigger).
  - `<nav aria-label="Workspace navigation">` for collapsible primary rail.
  - `<main id="workspace-main" tabIndex={-1}>` as the single primary content region + skip-to-main link at DOM top.
  - `<aside aria-label="Item inspector">` for optional right-hand detail/audit panel.

See the complete production implementation in [`../examples/workspace-shell.tsx`](../examples/workspace-shell.tsx).

---

## 8. Logical CSS Properties (`inline` & `block`)

Logical properties anchor geometry to text flow direction (`inline-start` / `inline-end`, `block-start` / `block-end`) instead of hardcoded physical directions (`left` / `right`), delivering zero-effort RTL readiness and cleaner spatial semantics.

| Physical CSS (Avoid) | Logical CSS Standard | Tailwind CSS v4 Utility |
| :--- | :--- | :--- |
| `padding-left` / `padding-right` | `padding-inline-start` / `padding-inline-end` | `ps-*` / `pe-*` (both: `px-*`) |
| `margin-left` / `margin-right` | `margin-inline-start` / `margin-inline-end` | `ms-*` / `me-*` (both: `mx-*`) |
| `border-left` / `border-right` | `border-inline-start` / `border-inline-end` | `border-s border-border` / `border-e border-border` |
| `border-top-left-radius` | `border-start-start-radius` | `rounded-ss-*` (edge: `rounded-s-*`, `rounded-e-*`) |
| `left: 0` / `right: 0` | `inset-inline-start: 0` / `inset-inline-end: 0` | `start-0` / `end-0` |
| `text-align: left` / `right` | `text-align: start` / `end` | `text-start` / `text-end` |
| `width` / `height` (writing-mode aware) | `inline-size` / `block-size` | Custom CSS / `min-block-size` |
| `scroll-padding-left` | `scroll-padding-inline-start` | `scroll-ps-*` / `scroll-pe-*` |

**Exception:** Keep `top`/`bottom` (`scroll-pt-*`, `border-t`, `border-b`) for vertical axes in horizontal-tb web applications unless building vertical-rl editorial typography.

---

## 9. Gestalt Spacing Math (`inner-padding < sibling-gap < section-gap`)

Visual hierarchy collapses when padding inside a card equals or exceeds the whitespace separating unrelated sections. Every layout built on Tailwind v4's `--spacing: 0.25rem` (`4px`) grid must satisfy:

$$\text{element-gap} \le \text{inner-padding} < \text{sibling-gap} < \text{section-gap}$$

### Calibrated Progression by Density Tier

| Spacing Role | High-Density Ops / SaaS | Medium-Density B2B / Product | Editorial / Flagship |
| :--- | :--- | :--- | :--- |
| **Micro / Element gap** (label ↔ value, icon ↔ text) | `gap-1.5` (`6px`) – `gap-2` (`8px`) | `gap-2` (`8px`) – `gap-3` (`12px`) | `gap-3` (`12px`) – `gap-4` (`16px`) |
| **Inner container padding** (card / pane inset) | `p-3` (`12px`) – `p-4` (`16px`) | `p-5` (`20px`) – `p-6` (`24px`) | `p-6` (`24px`) – `p-8` (`32px`) |
| **Sibling gap** (between distinct modules / columns) | `gap-4` (`16px`) – `gap-5` (`20px`)* | `gap-6` (`24px`) – `gap-8` (`32px`)* | `gap-8` (`32px`) – `gap-12` (`48px`) |
| **Section gap** (between major page bands) | `py-8` (`32px`) – `py-12` (`48px`) | `py-14` (`56px`) – `py-20` (`80px`) | `py-20` (`80px`) – `py-32` (`128px`) |

*\*Note on Swiss hairline grids (`gap-px bg-border`):* Because a `1px` explicit hairline creates a strong Gestalt **Law of Common Region** boundary, the visible gap between sibling cells becomes `cell-A-padding + 1px + cell-B-padding` (e.g., `24px + 1px + 24px = 49px` of inter-content separation), while internal element gaps inside each cell stay `8px–12px`—preserving a clear `4:1` proximity ratio without needing wide empty gutters.

### Proximity Verification Rule
Squint at any completed page section:
- Related items (heading + its subtitle; input + its label) must lock tighter together (`4px–12px`) than their distance to the previous block (`20px–32px`).
- Headings must sit **closer to the content they introduce** (`mb-3`) than to the preceding section (`mt-10` / `mt-12`). Equal top and bottom heading margins break Gestalt grouping.
