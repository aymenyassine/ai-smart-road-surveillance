# Token Architecture, Tailwind CSS v4 Cascade & Governance Reference

Deep technical specification for [`design-system`](../SKILL.md), aligned with [`GUIDELINES.md`](../../../frontend/GUIDELINES.md) and [`RESEARCH.md`](../../../frontend/RESEARCH.md).

---

## 1. Two-Tier OKLCH Token Architecture

A maintainable design system strictly separates **what a color is** (Tier 1) from **what a color means** (Tier 2).

### Tier 1 — Private Primitives (`--_*`)
- Declared **exclusively inside the central stylesheet** (e.g., `tokens.css` / `globals.css`).
- Expressed in **`oklch(L C H)`** where:
  - `L` (`0`–`1`): Perceptual lightness — directly predicts human luminance contrast across hues.
  - `C` (`0`–`~0.37`): Chroma (saturation) — keep neutrals between `0.003` and `0.014` for refined warm/cool tinting without muddiness.
  - `H` (`0`–`360`): Hue angle — shift warm (`65–85°`) for editorial/paper surfaces or cool (`248–262°`) for technical/operational surfaces.
- Prefixed with `--_` (e.g., `--_neutral-900`, `--_accent-600`) to signal stylesheet privacy. **Reusable components must never read Tier-1 primitives.**

### Tier 2 — Public Semantic Tokens
- Mapped by *architectural role*, overridden per theme (`:root`, `.dark`, `[data-theme="high-contrast"]`, `[data-theme="editorial"]`):

| Token Group | Required Semantic Variables | Architectural Purpose |
| :--- | :--- | :--- |
| **Surfaces (4-Tier Depth)** | `--surface-subtle`, `--background`, `--card`, `--popover`, `--muted` | Recessed wells → Canvas → Primary panels → Floating overlays |
| **Inks** | `--foreground`, `--card-foreground`, `--popover-foreground`, `--muted-foreground` | Primary prose (`≥ 10:1` target), secondary metadata (`≥ 4.5:1` mandatory) |
| **Interactive Brand** | `--primary`, `--primary-foreground`, `--secondary`, `--secondary-foreground`, `--accent`, `--accent-foreground` | Scarce `≤ 2%` focal actions, quiet secondary buttons, subtle hover/selected fills |
| **Structure & Elevation** | `--border`, `--border-strong`, `--input`, `--ring`, `--bezel-highlight` | `1px` hairlines, interactive outlines, focus rings (`≥ 3:1`), top-edge bezel light |
| **Semantic Status** | `--destructive`, `--warning`, `--success`, `--info` (each with `-foreground` and `-surface`) | Unambiguous alert fills, soft tinted status badges, and contrast-safe text |
| **Geometry & Type** | `--radius-xs`, `--radius-sm`, `--radius-md`, `--radius-lg`, `--font-sans`, `--font-mono`, `--font-display`, `--spacing` | Consistent shape language, font stacks, and `0.25rem` (`4px`) spacing scale |

---

## 2. Tailwind CSS v4: `@theme` vs `@theme inline`

Understanding the compiler difference between `@theme` and `@theme inline` prevents the #1 dark-mode bug in Tailwind CSS v4:

| Directive | What Tailwind CSS v4 Emits | When to Use | Failure Mode if Misused |
| :--- | :--- | :--- | :--- |
| **`@theme { ... }`** | Emits `--color-foo: ...` directly onto `:root`, and compiles `.bg-foo` to `background-color: var(--color-foo)`. | **Static design constants** that never depend on runtime CSS custom properties (e.g., `--spacing: 0.25rem;`, static font sizes, static breakpoint widths). | If you write `@theme { --color-background: var(--background); }`, `:root` resolves `--color-background` at the `:root` scope. When a descendant or `.dark` changes `--background`, `--color-background` inherited from `:root` **can stay stuck on the light value**. |
| **`@theme inline { ... }`** | Does **not** re-declare an intermediate `:root` variable; compiles `.bg-background` directly to `background-color: var(--background);`. | **Mandatory for every semantic theme token** (`--color-*`, `--font-*`, `--shadow-*`) whose underlying CSS variable switches under `.dark`, `[data-theme]`, or container scopes. | None for runtime variables; simply ensure the referenced variable (`--background`) exists in `:root`. |

```css
/* CORRECT: utility compiles to `background-color: var(--background)` */
@theme inline {
  --color-background: var(--background);
  --color-foreground: var(--foreground);
}
```

---

## 3. `@custom-variant`, `@utility` & `@layer` Cascade Rules

### Native Cascade Order in Tailwind CSS v4
Tailwind CSS v4 compiles your stylesheet into four ordered native CSS Cascade Layers:
```css
@layer theme, base, components, utilities;
```
**Critical Cascade Law:** Any CSS rule written **outside** an `@layer` has **higher priority than every layered rule**, including `@layer utilities`.
- Always place element resets (`body`, `button`, `*, ::before, ::after`) inside `@layer base { ... }`.
- Use `@utility name { ... }` for custom single-purpose utilities (like `surface-panel` or `type-display`) so they participate in `@layer utilities` and automatically support variants (`hover:surface-panel`, `dark:surface-panel`, `@md:type-display`).

### `@custom-variant dark` Specificity
```css
@custom-variant dark (&:where(.dark, .dark *));
```
- Using `:where(...)` contributes **`(0, 0, 0)` specificity**, allowing `dark:` utilities to override base utilities cleanly by source order without inflating selector weight.
- Matches both `<html class="dark">` itself and all descendants.
- **Host-Project Alignment Rule ([`GUIDELINES.md`](../../../frontend/GUIDELINES.md)):** Standard shadcn/ui templates sometimes generate `@custom-variant dark (&:is(.dark *));`. When extending an existing codebase, preserve the host project's working selector rather than breaking specificity expectations.

---

## 4. Light/Dark & Multi-Theme Switching Patterns

### Pattern 1 — Class / Attribute Theme Switching (Recommended for Apps with Explicit Theme Toggle)
Use `:root` (default light), `.dark` (dark), and optional `[data-theme="editorial"]` or `[data-theme="high-contrast"]` attribute selectors overriding only Tier-2 semantic tokens:
- Set `color-scheme: light;` on `:root` and `color-scheme: dark;` on `.dark` so native scrollbars, `<select>` menus, and form controls automatically match the active mode.
- Combine with `color-mix(in oklch, var(--primary) 12%, transparent)` for subtle hover washes and tinted hairlines that automatically adapt to any theme.
- Derive interactive shades dynamically with CSS Relative Color Syntax where supported:
  ```css
  --primary-hover: oklch(from var(--primary) calc(l - 0.05) c h);
  ```

### Pattern 2 — `light-dark()` (System-Only Automatic Themes)
When an interface purely follows `prefers-color-scheme` without an explicit manual dark toggle class:
```css
:root {
  color-scheme: light dark;
  --background: light-dark(oklch(0.985 0.004 256), oklch(0.148 0.01 256));
  --foreground: light-dark(oklch(0.148 0.01 256), oklch(0.945 0.006 256));
}
```
If users can manually override the system theme (Light / Dark / System switcher), keep explicit `:root` / `.dark` overrides (or switch `color-scheme: light` / `color-scheme: dark` explicitly on `<html>` alongside `light-dark()`).

---

## 5. Semantic Status Ramps (Contrast-Verified Triplets)

Never reuse a single bright hex for background, border, and text simultaneously. Every status channel (`destructive`, `warning`, `success`, `info`) ships as a coordinated **triplet**:

1. **Solid Accent (`--{status}`):** High-legibility icon, border accent, and primary status button fill (`≥ 3:1` against canvas/card; use `--{status}-on-solid` or checked foreground when rendering text on solid fills).
2. **Soft Surface (`--{status}-surface`):** Low-chroma tinted background for alert banners, table row highlights, and status badges (`L ~0.955` in light mode; `L ~0.22` in dark mode).
3. **Surface Foreground (`--{status}-foreground`):** High-contrast ink paired with `--{status}-surface` (`≥ 6:1` target, strictly `≥ 4.5:1` WCAG AA) — especially critical for amber/warning, where pure yellow fails contrast on white.

---

## 6. Tailwind CSS v3 → v4 Migration & Gotchas Table

| Area | Tailwind CSS v3 (Legacy) | Tailwind CSS v4 (Mandatory Standard) |
| :--- | :--- | :--- |
| **Entrypoint** | `@tailwind base; @tailwind components; @tailwind utilities;` | `@import "tailwindcss";` + `@import "tw-animate-css";` |
| **Config & Tokens** | `tailwind.config.js` / `theme.extend` | CSS-first `@theme` / `@theme inline`, `@custom-variant`, `@utility`, `@source`, `@reference` |
| **Unlayered Resets** | Tolerated outside layers | **Breaks utilities** — every custom reset MUST live inside `@layer base { ... }` |
| **Default Border Color** | `gray-200` | **`currentColor`** — always specify `border-border` (or set default `border-color: var(--border)` in `@layer base`) |
| **Default Ring Width & Color** | `3px` blue-500 | **`1px` `currentColor`** — always write explicit `ring-2 ring-ring` or `ring-3 ring-ring` |
| **Scale Renames** | `shadow-sm`, `rounded-sm`, `blur-sm`, `outline-none` | `shadow-xs`, `rounded-xs`, `blur-xs`, **`outline-hidden`** (preserves `forced-colors` focus) |
| **CSS Variable Utilities** | `bg-[var(--surface-subtle)]` | **`bg-(--surface-subtle)`** (parentheses syntax) |
| **Important Modifier** | Leading `!flex` | **Trailing `flex!`** |
| **Button Cursor** | `cursor: pointer` by default | **`cursor: default`** by default — restore pointer explicitly in `@layer base` if desired |
| **Hover Media Query** | Applied everywhere (sticky hover on touch) | Automatically wrapped in `@media (hover: hover)` for touch safety |
| **Animation Plugin** | `tailwindcss-animate` JS plugin | **`@import "tw-animate-css";`** pure CSS package |
| **Preprocessors** | Sass / Less / Stylus | **Unsupported alongside Tailwind v4** — use native CSS Nesting + Lightning CSS |

---

## 7. Token Governance Rules

1. **Zero Hardcoded Colors in Components (P0 Blocker):** Any `#hex`, `rgb()`, `hsl()`, or raw palette utility (`bg-slate-800`, `text-neutral-400`) inside reusable UI components fails review ([`CHECKLISTS.md`](../../../frontend/CHECKLISTS.md)).
2. **Non-Destructive Evolution (Step 0 Rule):** When entering an existing codebase, inspect existing CSS variables first. Add missing semantic slots (e.g., `--surface-subtle`, `--bezel-highlight`, `--warning-surface`) rather than churning working variable names.
3. **Contrast Gate Before Merging Any New Token:** Every newly added ink/surface pair must document and pass WCAG 2.2 AA (`≥ 4.5:1` normal text, `≥ 3:1` UI/icons/borders) in **both** `:root` and `.dark`.
4. **Scoped Domain Overrides:** To support multi-brand or domain sub-themes (e.g., warm editorial mode vs cool operations mode), swap only Tier-1 primitives or Tier-2 mappings inside `[data-theme="..."]` — component JSX must require **zero** conditional theme branches.
5. **No Magic Spacing or Arbitrary Z-Index Sprawl:** Derive spacing from `--spacing` (`0.25rem`) and define explicit z-index semantic tokens (`--z-sticky`, `--z-overlay`, `--z-modal`, `--z-toast`) when an app manages layered overlays.
