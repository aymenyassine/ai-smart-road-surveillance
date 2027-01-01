# Fluid Scaling, Container Queries & Mobile Ergonomics Reference

Deep technical specification for [`responsive-design`](../SKILL.md). Every pattern upholds [`GUIDELINES.md`](../../../frontend/GUIDELINES.md) and [`CHECKLISTS.md`](../../../frontend/CHECKLISTS.md) using Tailwind CSS v4 native features and WCAG 2.2 AA/AAA standards.

---

## 1. Viewport Breakpoints vs. CSS Container Queries

Modern responsive systems split responsibility cleanly between **page-level chrome** and **component-level modules**.

| Scope | Mechanism | Controls | Never Use For |
| :--- | :--- | :--- | :--- |
| **Macro Shell** | Viewport media queries (`sm:`, `md:`, `lg:`, `xl:`, `2xl:`) | Outer page grid tracks, sidebar collapse, mobile drawer vs desktop nav, outer section margins | Internal layout of reusable cards, panels, or sidebar widgets |
| **Micro Module** | CSS Container Queries (`@container`, `@container/<name>`, `cqi`) | Card horizontal/vertical switch, stat strip columns, button full-width vs inline, container-fluid text/padding | Global top-level navigation bars or full-viewport modals |

### Tailwind CSS v4 Built-In Container Query Scale
Tailwind CSS v4 ships container queries natively—no `@tailwindcss/container-queries` plugin is required.

| Variant | Min Container Width | Max Variant (`< width`) | Generated CSS Condition |
| :--- | :--- | :--- | :--- |
| `@3xs:` | `16rem` (`256px`) | `@max-3xs:` | `@container (width >= 16rem)` |
| `@2xs:` | `18rem` (`288px`) | `@max-2xs:` | `@container (width >= 18rem)` |
| `@xs:` | `20rem` (`320px`) | `@max-xs:` | `@container (width >= 20rem)` |
| `@sm:` | `24rem` (`384px`) | `@max-sm:` | `@container (width >= 24rem)` |
| `@md:` | `28rem` (`448px`) | `@max-md:` | `@container (width >= 28rem)` |
| `@lg:` | `32rem` (`512px`) | `@max-lg:` | `@container (width >= 32rem)` |
| `@xl:` | `36rem` (`576px`) | `@max-xl:` | `@container (width >= 36rem)` |
| `@2xl:` | `42rem` (`672px`) | `@max-2xl:` | `@container (width >= 42rem)` |
| `@3xl:` | `48rem` (`768px`) | `@max-3xl:` | `@container (width >= 48rem)` |
| `@4xl:` | `56rem` (`896px`) | `@max-4xl:` | `@container (width >= 56rem)` |
| `@5xl:` | `64rem` (`1024px`) | `@max-5xl:` | `@container (width >= 64rem)` |
| `@6xl:` | `72rem` (`1152px`) | `@max-6xl:` | `@container (width >= 72rem)` |
| `@7xl:` | `80rem` (`1280px`) | `@max-7xl:` | `@container (width >= 80rem)` |

### Named Containers, Ranges & Container Length Units
- **Named containers prevent nesting collisions:** Declare `@container/sidebar` on a sidebar wrapper and `@container/panel` on an inner card. Query them explicitly with `@md/sidebar:` and `@sm/panel:`, or inverted ranges with `@max-md/sidebar:` and `@sm/panel:@max-xl/panel:`.
- **Arbitrary thresholds:** Use `@min-[22rem]/panel:` or `@max-[30rem]/panel:` when domain copy demands an exact inflection point.
- **Container length units:** Prefer logical `cqi` (`1%` of the query container's inline size) over physical `cqw` (`1%` of width) so RTL and writing-mode layouts behave consistently.
- **Two critical CSS Container Query rules:**
  1. **Always query a descendant:** The element bearing `@container` cannot style itself based on its own query; put `@container/panel` on the outer `<article>` or wrapper `<div>` and place `@sm/panel:` utilities on its inner layout container.
  2. **Use `inline-size` containment (Tailwind default):** `@container` sets `container-type: inline-size`. Avoid `container-type: size` unless the box has an explicit fixed height—otherwise block height collapses to `0px`.

---

## 2. WCAG 1.4.4 (200% Zoom) Fluid `clamp()` Rules

**WCAG 1.4.4 (Resize Text, AA)** mandates that text can be resized up to **200%** without loss of content or functionality.

### Why Pure `vw` Fails Accessibility
Browser zoom enlarges `rem` (e.g., `1rem` doubles from `16px` to `32px`), while viewport width in CSS pixels halves (so `4vw` stays the exact same physical size on screen!). If a heading uses `font-size: 4vw` or `clamp(1.5rem, 5vw, 4rem)`, zooming to 200% fails to double the text.

### Zoom-Safe Utopia Linear Formula
Always express the preferred middle term as `yInterceptRem + slopeVw`:

$$\text{slope} = \frac{y_{\max} - y_{\min}}{x_{\max} - x_{\min}}, \qquad y_{\text{intercept}} = y_{\min} - \text{slope} \cdot x_{\min}$$

$$\text{value} = \operatorname{clamp}\!\left(y_{\min}\text{rem},\; y_{\text{intercept}}\text{rem} + (\text{slope} \times 100)\text{vw},\; y_{\max}\text{rem}\right)$$

**Zoom-safety invariant:**
1. Keep the `rem` intercept positive (or confirm that at `1280px` viewport and `200%` zoom, computed size $\ge 2 \times \text{computed size at } 100\%$).
2. Keep the maximum-to-minimum ratio modest (`y_max <= 2.5 * y_min`). If display typography needs an extreme desktop size (`> 2.5×` mobile), verify `200%` zoom explicitly at `1280px` (`640px` zoomed CSS viewport).

### Verified Production Fluid Scale (`320px → 1440px`, `1rem = 16px`)

| Token / Role | Zoom-Safe `clamp()` Formula | `@320px` | `@1440px` | Ratio |
| :--- | :--- | :---: | :---: | :---: |
| **Display Hero** | `clamp(2.25rem, 1.54rem + 3.57vw, 4.75rem)` | `36px` | `76px` | `2.11×` |
| **Section H1 / H2** | `clamp(1.75rem, 1.39rem + 1.79vw, 3rem)` | `28px` | `48px` | `1.71×` |
| **Card / Block H3** | `clamp(1.25rem, 1.11rem + 0.71vw, 1.75rem)` | `20px` | `28px` | `1.40×` |
| **Body Copy** | `clamp(0.9375rem, 0.90rem + 0.18vw, 1.0625rem)` | `15px` | `17px` | `1.13×` |
| **Section Padding Y** | `clamp(3.5rem, 2.5rem + 5vw, 7rem)` | `56px` | `112px` | `2.00×` |
| **Container KPI (`cqi`)** | `clamp(1.375rem, 1.05rem + 2.8cqi, 2.375rem)` | `22px` | `38px` | `1.73×` |

> **Container-fluid typography tip:** When using `cqi` inside `@container/panel`, blending `rem` + `cqi` (`1.05rem + 2.8cqi`) guarantees both proportional adaptation to parent width and full compliance with user root font-size preferences (`rem`).

---

## 3. Responsive Data Table Strategies

Never let a dense multi-column table force document-level horizontal overflow or shrink numeric cells to unreadable slivers. Choose one strategy by user task:

| Strategy | Best For | Structural Mechanism | Accessibility Requirements |
| :--- | :--- | :--- | :--- |
| **A. Sticky First-Column Scroll** | Operational telemetry, alert queues, financial grids, comparative analytics (5–12 columns) | `overflow-x-auto` wrapper + `sticky start-0 bg-card border-e border-border` on the identifying first column (`th[scope="row"]`) | Wrapper has `tabIndex={0}`, `role="region"`, `aria-labelledby={captionId}` so keyboard users can scroll with Arrow keys |
| **B. Card / `<dl>` Transform** | Account history, concise catalogs, small settings lists (3–5 columns, row-by-row inspection) | `<dl>` or structured `<article>` cards below `md:` (`md:hidden`), semantic `<table>` on `md:` (`hidden md:table`)—or CSS `grid` rows with explicit labels | Never drop column context; every value retains a visible `<dt>` or `<th scope="col">` header |
| **C. Priority Columns + Inspector** | Master-detail consoles where users triage rows and inspect metadata | Keep 3–4 decision-critical columns always visible (`ID`, `Status`, `Metric`, `Action`); expose full fields in an accessible `<aside>` or `<dialog>` detail drawer | Never hide critical status or primary actions on mobile without an immediate accessible route |

### Reference Pattern: Accessible Sticky First-Column Table (Tailwind v4)
```html
<div
  role="region"
  aria-labelledby="detections-table-title"
  tabindex="0"
  class="overflow-x-auto border border-border bg-card focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring outline-hidden"
>
  <table class="w-full min-w-[44rem] border-collapse text-start text-sm">
    <caption id="detections-table-title" class="sr-only">
      Recent sector detections
    </caption>
    <thead>
      <tr class="border-b border-border bg-muted/50 text-xs font-mono uppercase tracking-[0.06em] text-muted-foreground">
        <th scope="col" class="sticky start-0 z-10 border-e border-border bg-muted px-4 py-3 text-start">
          Event ID
        </th>
        <th scope="col" class="px-4 py-3 text-start">Sector</th>
        <th scope="col" class="px-4 py-3 text-end">Confidence</th>
        <th scope="col" class="px-4 py-3 text-end">Timestamp</th>
      </tr>
    </thead>
    <tbody class="divide-y divide-border">
      <tr class="hover:bg-muted/40">
        <th scope="row" class="sticky start-0 border-e border-border bg-card px-4 py-3 text-start font-mono font-medium whitespace-nowrap tabular-nums">
          EVT-04821
        </th>
        <td class="px-4 py-3 whitespace-nowrap text-muted-foreground">North Corridor</td>
        <td class="px-4 py-3 text-end font-mono whitespace-nowrap tabular-nums">98.4%</td>
        <td class="px-4 py-3 text-end font-mono whitespace-nowrap tabular-nums text-muted-foreground">14:22:09Z</td>
      </tr>
    </tbody>
  </table>
</div>
```

---

## 4. Mobile Navigation Adaptations

Desktop horizontal link bars break down below `768px`. Select the mobile navigation pattern matching information hierarchy:

1. **Bottom Tab Bar (3–5 peer top-level destinations in mobile apps & ops consoles):**
   - Fixed bottom strip with `pb-[env(safe-area-inset-bottom)]`, `border-t border-border bg-card`.
   - Every tab has both a crisp icon and a visible concise text label (`text-[11px]`), `min-h-14`, and `aria-current="page"` on the active route.
   - Reserve bottom padding (`pb-[calc(4rem+env(safe-area-inset-bottom))]`) on `<main>` so scrolled content is never obscured behind the bar (WCAG 2.4.11).
2. **Off-Canvas Drawer / Top-Layer `<dialog>` (6+ routes, hierarchical sections, editorial sites):**
   - Trigger button carries `aria-expanded`, `aria-controls`, and `min-h-11 min-w-11` (`44×44px`).
   - Traps keyboard focus, renders background `inert`, dismisses on `Escape` or backdrop click, and restores focus to the trigger button on close.
   - Full height uses `h-dvh` + `pb-[env(safe-area-inset-bottom)]`.
3. **Scrollable Sub-Navigation Rail (secondary tabs / filter strips):**
   - Use `flex overflow-x-auto snap-x scroll-ps-4 gap-1` with `whitespace-nowrap` items rather than wrapping tabs into jagged multi-row stacks.

---

## 5. Viewport Units (`dvh`, `svh`, `lvh`) & Safe Area Insets

Mobile browsers dynamically expand and retract address bars, making legacy `100vh` unreliable.

| Unit | Meaning | Tailwind v4 | Best Use Case |
| :--- | :--- | :--- | :--- |
| **`svh`** | Small viewport height (browser UI fully expanded) | `min-h-svh` | Above-the-fold editorial heroes — prevents jarring layout jumps when the user begins scrolling |
| **`dvh`** | Dynamic viewport height (tracks live browser chrome) | `h-dvh`, `min-h-dvh` | Fixed app shells (`WorkspaceShell`), modal drawers, chat/composer layouts needing pinned bottom toolbars |
| **`lvh`** | Large viewport height (browser UI retracted) | `min-h-lvh` | Rare full-bleed background canvases that should remain anchored at max screen height |
| **`vh`** | Legacy static viewport height | Avoid alone | Only as progressive fallback preceding `h-dvh` (`h-screen h-dvh`) |

### Safe Area Insets (`env(safe-area-inset-*)`)
To prevent fixed headers, bottom tab bars, or sheets from colliding with iOS notches, Dynamic Islands, or gesture home indicators:
1. Ensure the HTML document sets `<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">`.
2. Apply CSS `env()` with `0px` fallback inside padding:
   - Top fixed bar: `pt-[env(safe-area-inset-top,0px)]`
   - Bottom fixed bar / sheet: `pb-[calc(0.5rem+env(safe-area-inset-bottom,0px))]`
   - Landscape side edges: `ps-[max(1rem,env(safe-area-inset-left,0px))] pe-[max(1rem,env(safe-area-inset-right,0px))]`

---

## 6. Touch-Safe Hover & Coarse Pointer Ergonomics (WCAG 2.5.8 & 2.5.5)

### Touch-Safe Hover (`@media (hover: hover)`)
In **Tailwind CSS v4**, every `hover:` utility is automatically compiled inside `@media (hover: hover) { ... }`. This eliminates sticky hover states on phones and tablets where tapping an element leaves `:hover` stuck active until the user taps elsewhere.

**Mandatory rule for hover-revealed UI (e.g., table row actions, copy buttons):**
Never hide actionable controls solely behind `opacity-0 group-hover:opacity-100`. Touch users and keyboard users will never see them! Always pair all three input modes:

```html
<div class="opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 pointer-coarse:opacity-100 motion-reduce:transition-none">
  <button type="button">Inspect</button>
</div>
```

### Pointer Target Sizing Standards

| Standard | Requirement | Implementation Pattern |
| :--- | :--- | :--- |
| **WCAG 2.5.8 Target Size (Minimum — AA)** | Every interactive target is at least **`24×24 CSS px`** (or separated by a 24px-diameter clear circle from adjacent targets) | Baseline desktop ops controls: `min-h-8 min-w-8` (`32px`) or compact `min-h-6 min-w-6` (`24px`) with `gap-2` |
| **WCAG 2.5.5 Target Size (Enhanced — AAA / Touch Best Practice)** | Primary touch controls are at least **`44×44 CSS px`** (`48×48px` Material guideline) | Upgrade automatically on touch via Tailwind v4 `pointer-coarse:min-h-11 pointer-coarse:min-w-11` (`44px`) |

### Expanding Hit Targets Without Bloating Visual Density
When a dense desktop operational toolbar needs visually compact `28px` icon buttons while guaranteeing `44×44px` touch ergonomics on tablets and phones, expand the hit area using a pseudo-element gated to coarse pointers:

```html
<button
  type="button"
  aria-label="Filter stream"
  class="relative inline-flex size-7 items-center justify-center border border-border bg-card text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring outline-hidden after:absolute after:-inset-2 after:content-[''] pointer-fine:after:inset-0"
>
  <span aria-hidden="true">⊞</span>
</button>
```

Because `size-7` (`28px`) + `after:-inset-2` (`+8px` per side) creates a **`44×44px`** invisible tap box on touch devices while `pointer-fine:after:inset-0` restores crisp `28×28px` precision for mouse pointers, dense workspaces remain uncompromised on every input device.
