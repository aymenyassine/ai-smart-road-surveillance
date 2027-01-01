# Component Architecture, Registry Protocol & Third-Party Audit Playbook

Deep technical reference for [`premium-components`](../SKILL.md). Aligned with [`GUIDELINES.md`](../../../frontend/GUIDELINES.md) and [`RESEARCH.md`](../../../frontend/RESEARCH.md).

---

## 1. shadcn/ui Code-Ownership & Open Registry Protocol

### Why Source Ownership Beats Black-Box Component Libraries
Traditional npm UI suites hide markup, CSS specificity, and ARIA bindings inside `node_modules/`, forcing overrides via fragile CSS selectors or prop explosion. The shadcn/ui architecture copies clean TypeScript source directly into the host repository (`components/ui/`) while delegating low-level accessibility state machines to audited headless primitives (`@base-ui/react` or unified `radix-ui`):
- **Total token alignment:** Every component reads directly from the host's Tailwind CSS v4 `@theme inline` OKLCH tokens.
- **Zero version-lock coupling:** Upgrading one primitive never breaks unrelated widgets.
- **Tree-shaking by omission:** Only installed components exist in the repository.
- **Full agent & human inspectability:** AI agents can read, audit, and evolve every line of markup and styling.

### `components.json` (Tailwind CSS v4 + Namespaced Registries)
In Tailwind CSS v4 projects, `tailwind.config` is intentionally empty (`""`) because design tokens live CSS-first inside `tailwind.css`. Namespaced registries map `@namespace` prefixes to registry item URL templates:

```json
{
  "$schema": "https://ui.shadcn.com/schema.json",
  "style": "new-york",
  "rsc": true,
  "tsx": true,
  "tailwind": {
    "config": "",
    "css": "src/styles/globals.css",
    "baseColor": "neutral",
    "cssVariables": true,
    "prefix": ""
  },
  "iconLibrary": "lucide",
  "aliases": {
    "components": "@/components",
    "utils": "@/lib/utils",
    "ui": "@/components/ui",
    "lib": "@/lib",
    "hooks": "@/hooks"
  },
  "registries": {
    "@acme": "https://registry.acme.internal/r/{name}.json",
    "@magicui": "https://magicui.design/r/{name}.json",
    "@aceternity": "https://ui.aceternity.com/registry/{name}.json"
  }
}
```

> **Framework Portability Note:** Set `"rsc": false` in Vite SPA projects and `"rsc": true` in Next.js App Router projects. Shared primitives remain portable across both when `'use client'` sits only at interactive leaf files and zero `next/*` modules are imported.

### `registry-item.json` Specification (Authoring Distributable Primitives)
When publishing internal design-system components via the open shadcn registry protocol (`registry.json` index + per-item `registry-item.json`), declare exact npm dependencies, internal registry dependencies, target files, and Tailwind v4 CSS additions:

```json
{
  "$schema": "https://ui.shadcn.com/schema/registry-item.json",
  "name": "compound-panel",
  "type": "registry:ui",
  "title": "Compound Panel",
  "description": "Container-aware semantic surface panel with data-slot grid header and Context-guarded sub-parts.",
  "dependencies": ["class-variance-authority", "clsx", "tailwind-merge"],
  "registryDependencies": [],
  "files": [
    {
      "path": "registry/ui/compound-panel.tsx",
      "type": "registry:ui",
      "target": "components/ui/panel.tsx"
    }
  ],
  "css": {
    "@import \"tw-animate-css\"": {}
  },
  "docs": "Ensure @theme inline defines --color-card, --color-card-foreground, --color-border, and --color-muted."
}
```

### Namespaced CLI & Official MCP Server Workflow
- **Namespaced installation:** `npx shadcn@latest add @acme/compound-panel` resolves through `components.json` without overriding core primitives.
- **Official shadcn MCP server:** When connected to an MCP-enabled environment, inspect registry item schemas, dependencies, and source code *before* installing so the agent verifies license, bundle weight, and token compatibility instead of guessing props.

---

## 2. Headless Primitive Engines: `@base-ui/react` vs Unified `radix-ui`

Modern shadcn/ui supports two first-class headless engines. Choose **one** engine per codebase (inspect `package.json` and `components.json` in Step 0) and never mix polymorphism conventions inside the same design system.

| Dimension | `@base-ui/react` (Default in Modern shadcn) | Unified `radix-ui` |
| :--- | :--- | :--- |
| **Package Footprint** | Single consolidated `@base-ui/react` package (tree-shakable subpath imports) | Single consolidated `radix-ui` package (replaces legacy `@radix-ui/react-*` sprawl) |
| **Polymorphism API** | `render` prop: `render={<a href="/x" />}` or `render={(props, state) => <Link {...props} />}` | `asChild` boolean powered by `Slot.Root` (`<Button asChild><a href="/x" /></Button>`) |
| **Prop & Event Merging** | Explicit `useRender` + `mergeProps` hooks — deterministic handler chaining, `className` and `ref` composition | `Slot` clones child element via `React.cloneElement` and merges handlers/refs internally |
| **Animation State Hooks** | Built-in `data-open`, `data-closed`, `data-starting-style`, `data-ending-style` tailored for native CSS `@starting-style` | `data-state="open" \| "closed"`, `data-side`, `data-align` paired with `tw-animate-css` keyframes |
| **React 19 Ergonomics** | Native `ref`-as-prop design from inception; explicit render functions work cleanly with strict TS & React Compiler | Modern unified `radix-ui` supports React 19 `ref` props cleanly; `asChild` requires single valid `ReactElement` child |
| **When to Choose** | Greenfield React 19 + Tailwind v4 systems, native `@starting-style` CSS animations, strong typed render delegation | Existing Radix ecosystems, teams standardizing on `asChild` `Slot`, broad third-party shadcn block compatibility |

### Pattern A — `@base-ui/react` (`useRender` + `mergeProps`)
```tsx
import { mergeProps } from '@base-ui/react/merge-props';
import { useRender } from '@base-ui/react/use-render';
import type { ComponentProps } from 'react';

export interface ActionTriggerProps extends useRender.ComponentProps<'button'> {
  readonly tone?: 'default' | 'destructive';
}

export function ActionTrigger({
  render,
  className,
  tone = 'default',
  ...props
}: ActionTriggerProps) {
  const defaultProps: ComponentProps<'button'> = {
    type: render ? undefined : 'button',
    className,
  };

  return useRender({
    defaultTagName: 'button',
    render,
    props: mergeProps<'button'>(defaultProps, props),
    state: { tone },
  });
}
```
*Why this excels:* The consumer can inject a framework router link (`render={<RouterLink to="/alerts" />}`) without coupling the primitive to Next.js or React Router, and `mergeProps` guarantees click handlers, ARIA attributes, and refs compose deterministically.

### Pattern B — Unified `radix-ui` (`Slot` / `asChild`)
```tsx
import { Slot } from 'radix-ui';
import type { ComponentProps } from 'react';

export interface ActionButtonProps extends ComponentProps<'button'> {
  readonly asChild?: boolean;
}

export function ActionButton({
  asChild = false,
  type = 'button',
  ref,
  ...props
}: ActionButtonProps) {
  const Comp = asChild ? Slot.Root : 'button';

  return (
    <Comp
      ref={ref}
      type={asChild ? undefined : type}
      data-slot="action-button"
      {...props}
    />
  );
}
```
*Critical guard:* Only pass `type="button"` when rendering a native `<button>`. Forwarding `type` onto an `<a>` via `asChild` produces invalid HTML (`<a type="button">`).

---

## 3. Variant & Slot Architecture (`cva`, `cn()`, `data-slot`, `:has()`)

### The Canonical `cn()` Helper
```ts
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
```
- `clsx` handles conditional objects/arrays without manual string concatenation.
- `tailwind-merge` (v3+ for Tailwind v4) resolves conflicting utility classes predictably (`px-5` overridden by consumer `px-3`) while preserving custom theme tokens.

### `cva` Discipline
- Use `cva` strictly for **orthogonal visual axes** (`variant`, `size`, `density`, `tone`) and `compoundVariants` for rare multi-axis adjustments.
- Derive component prop types from `VariantProps<typeof componentVariants>` so TypeScript rejects invalid variant values at compile time.
- Never leak layout margins (`mt-6`, `mb-4`) into a primitive's base `cva` string; parents own external spacing (`gap-*`), primitives own internal padding.

### `data-slot` & Parent-Aware Tailwind v4 `:has()` Styling
Tag every structural element of a compound component with a stable `data-slot` attribute (`data-slot="panel"`, `data-slot="panel-header"`, `data-slot="panel-action"`, `data-slot="panel-footer"`).

Benefits:
1. **Zero-JS conditional layouts:**
   - `has-data-[slot=panel-action]:grid-cols-[1fr_auto]` switches a header from 1 column to 2 columns *only* when `<PanelAction>` is present.
   - `has-data-[slot=panel-description]:gap-y-1` adjusts vertical rhythm cleanly.
2. **Scoped child refinement without leaking globally:**
   - `[&_[data-slot=icon]]:size-4 [&_[data-slot=icon]]:shrink-0` normalizes leading/trailing icons inside buttons and tabs.
3. **Resilient DOM telemetry & testing:**
   - Styling targets semantic slots instead of brittle tag names (`> div:last-child`).

### Tailwind CSS v4 Gotchas Inside Reusable Components
| v3 Assumption | Tailwind v4 Reality & Required Fix |
| :--- | :--- |
| `border` defaults to gray border color | `border` defaults to `currentColor` → always write `border border-border` |
| `ring` defaults to `3px` blue | `ring` defaults to `1px` `currentColor` → always write `ring-2 ring-ring` |
| `outline-none` hides focus outlines safely | `outline-none` sets `outline-style: none`, breaking Windows High Contrast / Forced Colors → use `outline-hidden` |
| `bg-[--surface-1]` | CSS variables in arbitrary utilities use parentheses: `bg-(--surface-1)` |
| `!flex` | Important modifier is trailing: `flex!` |
| `button` gets `cursor: pointer` automatically | v4 resets buttons to `cursor: default` → keep `cursor-default` for desktop app feel or apply `cursor-pointer` explicitly on interactive controls if chosen by the domain design system |

---

## 4. State Ergonomics: `useControllableState` & 8-State Matrix

### Controlled vs Uncontrolled Contract
Every stateful interactive widget (`SegmentedControl`, `Tabs`, `Accordion`, `Dialog`, `Select`, `Switch`) must support both:
- **Uncontrolled mode:** Consumer provides `defaultValue` (and optional `onValueChange` listener). Component owns internal state.
- **Controlled mode:** Consumer provides `value` and `onValueChange`. Component reflects `value` strictly without duplicating state into `useEffect`.

Implementation invariants (React 19 + React Compiler safe):
1. Determine mode purely from `const isControlled = value !== undefined;`.
2. Derive active value during render: `const currentValue = isControlled ? value : uncontrolledValue;`.
3. Never mutate `ref.current` during render to detect mode changes; if emitting a dev warning when switching between controlled and uncontrolled, track initial mode via `useState(() => isControlled)` and compare inside a dev-only `useEffect`.
4. Always invoke `onValueChange?.(nextValue)` when the next value actually differs (`!Object.is(currentValue, nextValue)`).

### Mandatory 8-State Completeness Matrix
| State | Visual & Token Contract | Semantics / ARIA |
| :--- | :--- | :--- |
| **1. Default** | Semantic base (`bg-card`, `text-foreground`, `border-border`) | Native element (`<button>`, `<input>`, `<a>`) or WAI-ARIA APG role |
| **2. Hover** | Subtle surface shift (`hover:bg-accent/60`, `hover:border-foreground/20`) gated automatically by v4 `@media (hover: hover)` | Non-essential cue only (never hide critical info behind hover alone) |
| **3. Active / Pressed** | Crisp tactile feedback (`active:scale-[0.99]` or deepened surface step, `motion-reduce:active:scale-100`) | `aria-pressed` (toggle) or `aria-checked` (radio/checkbox) |
| **4. Focus-Visible** | `outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background` (≥ 3:1 contrast) | Never obscured by sticky headers (`scroll-margin-top`) |
| **5. Disabled** | Reduced opacity (`disabled:opacity-50`) + `disabled:pointer-events-none` | Native `disabled` or `aria-disabled="true"` (prefer `aria-disabled` when focusable tooltip explanation is needed) |
| **6. Loading / Pending** | Inline spinner/skeleton preserving exact dimensions (zero CLS) + muted interaction | `aria-busy="true"`, status text via `aria-live="polite"`, disable duplicate submissions |
| **7. Empty** | Domain-specific guidance + single clear recovery CTA (never blank void or generic lorem ipsum) | Clear heading/message hierarchy |
| **8. Error** | Semantic destructive tokens (`border-destructive`, `bg-destructive/5`, `text-destructive`) + explicit corrective action | `aria-invalid="true"`, `aria-describedby="<error-id>"`, `role="alert"` for urgent failures |

---

## 5. The 6-Point Pre-Adoption Audit & Re-Skinning Playbook

Registries like **Aceternity UI**, **Magic UI**, and **21st.dev** ship copy-pasteable components via the shadcn protocol. Because copied code becomes **your** production code, every candidate snippet MUST pass all 6 gates before entering `components/`.

### The 6-Point Pre-Adoption Gate

| Gate | Pass Criteria | Immediate Reject / Remediation Trigger |
| :--- | :--- | :--- |
| **1. Accessibility, Keyboard & ARIA** | Semantic HTML elements, keyboard navigation (`Tab`, `Enter`/`Space`, `Arrow`, `Escape`), ≥ 4.5:1 text / ≥ 3:1 UI contrast, ≥ 24×24px targets, `aria-hidden="true"` on purely decorative SVGs/beams/canvases. | Clickable `<div>`s without keyboard handlers, missing focus rings, unlabeled icon buttons, text placed over low-contrast animated backgrounds. |
| **2. Bundle Weight & Compositor Perf** | Animates only `transform`, `opacity`, `clip-path`; zero per-frame React `setState` on `scroll`/`pointermove`; dependency footprint justified by feature value. | Hidden heavy deps (`three`, `cobe`, `tsparticles`, `simplex-noise`, `canvas-confetti`, legacy `framer-motion`), `box-shadow`/`width`/`height` frame loops, permanent global `will-change`. |
| **3. Strict TypeScript & Portability** | Compiles clean under `strict: true` with zero `any`, zero `@ts-ignore`, React 19 `ref` prop, zero top-level `window`/`document` reads during SSR, no `next/image` or `next/link` coupling in shared primitives. | `props: any`, `React.forwardRef` boilerplate, crashes under Vite or Next.js RSC due to hardcoded `next/*` imports. |
| **4. Reduced Motion & Offscreen Safety** | Respects `prefers-reduced-motion: reduce` (disables travel/parallax/continuous spin while keeping content visible at `opacity: 1`); continuous loops pause offscreen or on hover (`pauseOnHover`). | Infinite unpausable animations, elements trapped at `opacity: 0` under reduced motion, scroll-jacking. |
| **5. Semantic Tailwind v4 Tokens** | Zero hardcoded hex/RGB or raw Tailwind palette classes (`bg-neutral-950`, `bg-slate-900`, `text-indigo-400`, `shadow-2xl`). 100% mapped to `@theme inline` tokens. | Raw dark-mode neon themes, purple-to-cyan gradients, uncalibrated gray ramps, Tailwind v3 `tailwindcss-animate` classes or bare `ring`. |
| **6. Supply-Chain & Per-Author Licensing** | Verified permissive license (MIT/Apache-2.0/BSD) for the specific item and all transitive packages; every line of source reviewed for external fetches/tracking/XSS (`dangerouslySetInnerHTML`). | Unclear/non-commercial/GPL license on a 21st.dev author item, unpinned external script/font CDNs, `dangerouslySetInnerHTML` with unsanitized strings. |

---

### Ecosystem Triage: When a Pattern Elevates UX vs When It Becomes AI Slop

#### Aceternity UI (`@aceternity`)
- **Elevates UX when:**
  - Used selectively in a **Creative Studio**, **Product Launch**, or **Editorial Hero** for a single focal architectural moment (e.g., restrained spotlight surface highlight, bento showcase stripped of neon, smooth floating dock/tabs re-skinned to hairline neutrals).
- **Becomes AI slop when:**
  - Dropped raw into a SaaS dashboard with `bg-neutral-950`, electric indigo/cyan radial glows, `BackgroundBeams` / `Meteors` / `Sparkles` competing behind readable text, or unrequested `3DCard` perspective tilt on standard settings/data cards.

#### Magic UI (`@magicui`)
- **Elevates UX when:**
  - `animated-beam` visualizes genuine system topology (e.g., IoT sensor → AI worker → Backend → Alert queue) with muted neutral tracks and a single scarce accent pulse.
  - `number-ticker` renders live numeric telemetry with mandatory `tabular-nums` and reduced-motion instant updates.
  - `bento-grid` organizes heterogeneous feature proportions using crisp 1px `border-border` hairlines.
  - `marquee` displays partner marks with `pauseOnHover`, keyboard-accessible pause control, and static wrapped grid fallback under `prefers-reduced-motion`.
- **Becomes AI slop when:**
  - `BorderBeam` or `ShineBorder` orbits every card on a screen, `NeonGradientCard` replaces surface hierarchy, or `Confetti` / `Particles` fire on mundane enterprise CRUD actions.

#### 21st.dev (`@21st-dev/cli` / Community Registry)
- **Elevates UX when:**
  - Accelerating domain-tested complex patterns (multi-facet filter bars, keyboard command dialogs, stepped timelines, split inspection panes) that pass all 6 audit gates and adopt your host token system seamlessly.
- **Becomes AI slop when:**
  - Treating community submissions as vetted production libraries: author quality, TypeScript strictness, WAI-ARIA rigor, and **per-item licensing** vary drastically across contributors.

---

### Step-by-Step Re-Skinning Protocol (6 Steps)
1. **Audit dependencies first:** Inspect the registry JSON (`dependencies`, `registryDependencies`). Replace `framer-motion` with `motion/react` (or `motion/react-m` inside `<LazyMotion strict>`). Reject hidden `three`/`tsparticles` unless Tier 3 is explicitly approved.
2. **Strip hardcoded palette & shadows:** Delete every `neutral-950`, `slate-*`, `zinc-*`, `#hex`, purple/cyan gradient, and `shadow-2xl`. Replace with `bg-card`, `bg-muted`, `text-foreground`, `text-muted-foreground`, `border-border`, and `bg-primary`.
3. **Dial decorative intensity down 60–80%:** Lower spotlight/beam opacity from `0.40–0.80` to `0.06–0.14`, thin strokes to `1px`, and eliminate competing background layers so typography and data remain dominant (90/8/2 ratio).
4. **Upgrade to React 19 & strict TypeScript:** Remove `React.forwardRef`, replace every `any` with explicit `React.ComponentProps<"...">`, remove `next/*` coupling, and add `'use client'` only if hooks/events are used.
5. **Retrofit accessibility & reduced motion:** Add semantic roles, keyboard handlers, `outline-hidden focus-visible:ring-2 focus-visible:ring-ring`, `aria-hidden="true"` on decorative overlays, and `prefers-reduced-motion` guards (`motion-reduce:` / `<MotionConfig reducedMotion="user">`).
6. **Verify in context:** Run `tsc --noEmit`, inspect in both light and dark modes, test at `360px` and `1440px`, and pass [`visual-quality-review`](../../visual-quality-review/SKILL.md).
