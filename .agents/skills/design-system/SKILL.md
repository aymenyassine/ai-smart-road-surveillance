---
name: design-system
description: >-
  Architects two-tier OKLCH design tokens, Tailwind CSS v4 CSS-first `@theme`
  and `@theme inline` configuration, `@custom-variant` dark/multi-theme switching,
  semantic status ramps, shadowless elevation variables, and token governance.
  Load when creating or extending CSS variables, configuring Tailwind CSS v4,
  implementing light/dark or multi-brand themes, migrating v3->v4 stylesheets,
  or eliminating hardcoded colors from UI components (Step 5 of WORKFLOW.md).
---

# Design System — OKLCH Token Architecture & Tailwind CSS v4 Theming

## 1. Purpose & Responsibilities

`design-system` translates the visual thesis from [`frontend-design`](../frontend-design/SKILL.md) into a single, enforceable contract of **CSS-first semantic design tokens** powered by OKLCH and Tailwind CSS v4 (Step 5 of [`WORKFLOW.md`](../../frontend/WORKFLOW.md)).

Core responsibilities:
- Maintain a strict **two-tier token architecture** (private Tier-1 OKLCH primitives mapped to public Tier-2 semantic variables).
- Configure Tailwind CSS v4 cleanly with `@import "tailwindcss";`, `@import "tw-animate-css";`, `@custom-variant dark (&:where(.dark, .dark *));`, `@theme inline`, and `@layer base`.
- Guarantee contrast-verified **light, dark, and multi-theme** switching with zero hardcoded hex/RGB values or raw palette classes inside components.
- Codify spacing (`--spacing: 0.25rem`), radius, typography, hairline border, top-edge bezel highlight, and semantic status ramps (`destructive`, `warning`, `success`, `info`).
- Prevent Tailwind v3 → v4 migration bugs and enforce non-destructive token governance across existing codebases.

---

## 2. When to Use (and When to Hand Off to Sibling Skills)

**Load this skill when:**
- Setting up or refactoring global stylesheets (`globals.css` / `index.css`) in Tailwind CSS v4.
- Defining light/dark themes, domain palettes, elevation tokens, or semantic status scales.
- Auditing components for hardcoded colors (`#hex`, `bg-slate-900`, `text-gray-400`) or Tailwind v4 cascade regressions.

**Hand off to sibling skills for upstream/downstream work:**
- **Choosing art direction, color mood & font voice** → [`frontend-design`](../frontend-design/SKILL.md)
- **Building tokenized compound components with CVA, `cn()` & `data-slot`** → [`premium-components`](../premium-components/SKILL.md)
- **Structuring grids, shells & spacing compositions** → [`modern-layouts`](../modern-layouts/SKILL.md)
- **Fluid container queries & responsive tokens** → [`responsive-design`](../responsive-design/SKILL.md)
- **WCAG 2.2 AA contrast & forced-colors verification** → [`frontend-accessibility`](../frontend-accessibility/SKILL.md)
- **Final visual & token-hygiene critique** → [`visual-quality-review`](../visual-quality-review/SKILL.md)

---

## 3. Detailed Implementation Guidelines

### Step A — Enforce the Two-Tier OKLCH Token Architecture
Never expose raw color ramps directly to component authors (full specification in [`references/token-architecture.md`](./references/token-architecture.md)):
- **Tier 1 (Private Primitives):** Prefix with `--_` (e.g., `--_neutral-900`, `--_accent-600`, `--_red-600`) in OKLCH inside the central stylesheet only. Components MUST NEVER reference Tier-1 tokens directly.
- **Tier 2 (Public Semantics):** Declare intent-named variables under `:root` (light) and `.dark` (dark):
  - *Surfaces:* `--background`, `--surface-subtle`, `--card`, `--popover`, `--muted`
  - *Inks & Accents:* `--foreground`, `--card-foreground`, `--muted-foreground`, `--primary`, `--primary-foreground`, `--secondary`, `--secondary-foreground`, `--accent`, `--accent-foreground`
  - *Structure & Depth:* `--border`, `--border-strong`, `--input`, `--ring`, `--bezel-highlight`
  - *Semantic Status:* `--destructive` / `--destructive-foreground` / `--destructive-surface`, plus matching triplets for `warning`, `success`, and `info`.

### Step B — Use `@theme inline` for Runtime-Switched Tokens
In Tailwind CSS v4, `@theme` and `@theme inline` behave differently:
- **`@theme` (static):** Emits CSS variables into `:root` and generates utilities referencing the `@theme` variable. If a `@theme` token points to another CSS variable overridden inside `.dark`, static resolution can break theme switching.
- **`@theme inline` (mandatory for semantic tokens):** Inlines `var(--background)` directly into generated utilities (`bg-background` compiles to `background-color: var(--background)`), so `.dark` and `[data-theme="..."]` overrides propagate automatically at runtime with zero duplicate CSS.

### Step C — Configure Dark Mode & Cascade Layers Safely
- **Zero-specificity dark variant:** Declare `@custom-variant dark (&:where(.dark, .dark *));` so `dark:*` utilities never suffer specificity collisions. *(If extending an existing shadcn project that already ships `(&:is(.dark *))`, match the host project's selector per Step 0 of [`WORKFLOW.md`](../../frontend/WORKFLOW.md).)*
- **Always wrap resets in `@layer base`:** Tailwind CSS v4 uses native `@layer theme, base, components, utilities;`. Unlayered resets (`* { margin: 0; }`) beat every utility class in `@layer utilities`.
- **Use modern CSS color operations:** Derive hover/border/translucent states cleanly via `color-mix(in oklch, var(--primary) 14%, transparent)`, relative colors `oklch(from var(--primary) calc(l - 0.06) c h)`, or `light-dark()` when strictly following system `color-scheme`.

### Step D — Respect Tailwind CSS v4 Defaults & Gotchas
- Import `@import "tailwindcss";` and `@import "tw-animate-css";` (never legacy `tailwindcss-animate`).
- Remember `border` and `ring` default to `currentColor`, and `ring` is `1px` — always write explicit `border-border` and `ring-2 ring-ring`.
- Use Tailwind v4 variable syntax `bg-(--surface-subtle)` (parentheses, not `bg-[var(--surface-subtle)]`) and trailing `!` (`flex!`) only when strictly justified.
- Use `outline-hidden` instead of `outline-none` on custom-ring focusables so Windows High Contrast / `forced-colors` users keep visible focus indicators.
- Explicitly restore `cursor: pointer` inside `@layer base` for enabled buttons if your design expects pointer cursors (v4 defaults buttons to `cursor: default`).
- Never mix Sass/Less/Stylus preprocessors with Tailwind v4 stylesheets.

---

## 4. Best Practices

- **Extend non-destructively:** Before writing tokens, inspect existing `globals.css`/`index.css` and `components.json`. Preserve established variable names and extend gaps rather than renaming the entire token table.
- **Verify contrast mathematically in both modes:** Every text/surface pair must meet **≥ 4.5:1** (normal text) or **≥ 3:1** (large text / UI icons / focus rings / borders) in both `:root` and `.dark`.
- **Keep dark surfaces above pitch black:** Anchor dark canvases around `oklch(0.145 ...)` with light ink around `oklch(0.945 ...)` to prevent OLED smearing and stark halation.
- **Pair surface + foreground + border for every status color:** A status pill or alert banner needs three coordinated tokens (`--warning-surface`, `--warning-foreground`, `--warning`) so status feedback stays readable in both light and dark modes.
- **Keep `--spacing: 0.25rem` sacred:** All padding, gaps, and layout rhythms derive cleanly from the `4px` base grid (`p-3`, `gap-4`, `p-6`).

---

## 5. Anti-Patterns

| Avoid | Instead |
| :--- | :--- |
| Hardcoding `#1e293b`, `bg-slate-900`, or `text-gray-400` in reusable components | Reference semantic utilities (`bg-card`, `text-muted-foreground`, `border-border`, `bg-(--surface-subtle)`) |
| Mapping runtime `.dark` CSS variables inside plain `@theme { ... }` | Use `@theme inline { --color-background: var(--background); ... }` so runtime theme swaps cascade |
| Writing unlayered `* { box-sizing: border-box; margin: 0; }` outside `@layer base` | Place all element defaults and resets strictly inside `@layer base { ... }` |
| Importing legacy `tailwindcss-animate` or using `tailwind.config.js` plugins in a v4 app | Use `@import "tw-animate-css";`, `@custom-variant`, and `@utility` directly in CSS |
| Using `outline-none` on focused buttons/inputs | Use `outline-hidden focus-visible:ring-2 focus-visible:ring-ring` to preserve `forced-colors` accessibility |
| Writing `ring` expecting a 3px blue halo or `border` expecting gray | Write explicit `ring-2 ring-ring` and `border border-border` |
| Defining 5 different brand accent scales with equal saturation | Enforce 90/8/2: one tinted neutral ramp, one scarce `--primary` accent, and 4 semantic status ramps |

---

## 6. Core Pattern / Code Example

A minimal excerpt of the two-tier OKLCH + Tailwind v4 architecture (see the complete production stylesheet with full light/dark ramps, status triplets, bezel highlights, and `@layer base` defaults in [`examples/tokens.css`](./examples/tokens.css)):

```css
/* Excerpt — see ./examples/tokens.css for the complete production stylesheet */
@import "tailwindcss";
@import "tw-animate-css";

@custom-variant dark (&:where(.dark, .dark *));

:root {
  --_neutral-50: oklch(0.985 0.004 256);
  --_neutral-900: oklch(0.148 0.01 256);
  --_accent-600: oklch(0.49 0.185 254);

  --background: var(--_neutral-50);
  --foreground: var(--_neutral-900);
  --primary: var(--_accent-600);
  --primary-foreground: oklch(0.99 0.003 256);
}

.dark {
  --background: var(--_neutral-900);
  --foreground: oklch(0.945 0.006 256);
  --primary: oklch(0.68 0.165 254);
  --primary-foreground: oklch(0.14 0.02 256);
}

@theme inline {
  --color-background: var(--background);
  --color-foreground: var(--foreground);
  --color-primary: var(--primary);
  --color-primary-foreground: var(--primary-foreground);
}
```

---

## 7. Quality Requirements & Verification Steps

Before handing off to [`premium-components`](../premium-components/SKILL.md) or [`modern-layouts`](../modern-layouts/SKILL.md), verify against Section 2 of [`CHECKLISTS.md`](../../frontend/CHECKLISTS.md):

1. **Zero Hardcoded Color Audit:** Search component files (`src/components/**`) for `#([0-9a-f]{3,8})`, `rgb(`, `hsl(`, and raw Tailwind color utilities (`bg-slate-`, `text-gray-`, `border-zinc-`). Remediate every hit to a semantic token.
2. **Light & Dark Runtime Swap Test:** Toggle `.dark` on `<html>` and verify every surface, hairline border, top bezel highlight, focus ring, and status pill updates cleanly without stale light-mode values (catches `@theme` vs `@theme inline` mistakes).
3. **Contrast Ratio Gate:** Verify every foreground/surface pair meets WCAG 2.2 AA (`≥ 4.5:1` text; `≥ 3:1` large text, borders, icons, focus rings) across both light and dark modes.
4. **Cascade & Reset Verification:** Confirm custom CSS resets live inside `@layer base` and do not override utility padding/margin classes (`p-*`, `m-*`).
5. **Production Build Check:** Run the host project's build (`npm run build`) to confirm Lightning CSS and Tailwind v4 compile with zero unknown directives or deprecated syntax warnings.

---

## 8. Official Documentation References

- [Tailwind CSS v4 — Theme Variables (`@theme` & `@theme inline`)](https://tailwindcss.com/docs/theme)
- [Tailwind CSS v4 — Dark Mode & `@custom-variant`](https://tailwindcss.com/docs/dark-mode)
- [Tailwind CSS v4 — Functions & Directives (`@utility`, `@layer`, `--alpha`)](https://tailwindcss.com/docs/functions-and-directives)
- [Tailwind CSS v4 — Upgrade Guide (v3 → v4 Changes)](https://tailwindcss.com/docs/upgrade-guide)
- [shadcn/ui — Tailwind v4 & OKLCH Theming Guide](https://ui.shadcn.com/docs/theming)
- [MDN — `oklch()`, `color-mix()` & `light-dark()` CSS Color Values](https://developer.mozilla.org/en-US/docs/Web/CSS/color_value/oklch)
- [MDN — `@layer` CSS Cascade Layers](https://developer.mozilla.org/en-US/docs/Web/CSS/@layer)
