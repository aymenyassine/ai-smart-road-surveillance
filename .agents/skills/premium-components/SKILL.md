---
name: premium-components
description: >-
  Architects reusable React 19 UI primitives and compound components using
  shadcn/ui source-ownership, @base-ui/react or unified radix-ui, CVA + cn(),
  data-slot relational styling, controlled/uncontrolled state, and a 6-point
  audit for Aceternity UI, Magic UI, and 21st.dev registries. Load when
  creating reusable UI primitives, building compound components, authoring
  shadcn registries, or evaluating third-party component snippets.
---

# Premium Components

## 1. Purpose & Responsibilities

`premium-components` owns **Step 7 (Implement Reusable Components)** of [`WORKFLOW.md`](../../frontend/WORKFLOW.md) and enforces the component engineering standards in [`GUIDELINES.md`](../../frontend/GUIDELINES.md).

Core responsibilities:
- Architect reusable UI primitives under the **shadcn/ui source-ownership model** (owned TypeScript files in the repo, not opaque black-box npm UI suites).
- Select and consistently apply a single headless primitive engine per project: **`@base-ui/react`** (`render` prop + `useRender`/`mergeProps`) or unified **`radix-ui`** (`asChild` via `Slot`).
- Build composable **compound components** with `cva`, `cn()`, `data-slot` attributes, Tailwind CSS v4 relational `:has()` selectors, and React 19 `ref`-as-prop ergonomics.
- Guarantee complete **controlled/uncontrolled** state APIs (`value` / `defaultValue` / `onValueChange`) and full 8-state visual/behavioral coverage.
- Gate every third-party snippet from **Aceternity UI**, **Magic UI**, or **21st.dev** through a strict **6-point Pre-Adoption Audit & Re-Skinning Playbook** so decorative patterns elevate UX without introducing AI slop, accessibility gaps, or bundle bloat.

---

## 2. When to Use (and When to Hand Off to Sibling Skills)

### Load This Skill When
- Designing or refactoring reusable primitives (`Button`, `Panel`, `Dialog`, `SegmentedControl`, `DataTable` controls, `Combobox`, `Command`, `Tabs`).
- Authoring or consuming shadcn/ui registries (`components.json`, `registry.json`, `registry-item.json`, namespaced registries, MCP).
- Evaluating, adopting, or re-skinning components from Aceternity UI, Magic UI, or 21st.dev.
- Eliminating monolithic prop-drilled components in favor of compound sub-parts and `data-slot` contracts.

### Hand Off to Sibling Skills When
| Need | Hand Off To |
| :--- | :--- |
| Creating or modifying OKLCH token ramps, `@theme inline` mappings, or light/dark palettes | [`design-system`](../design-system/SKILL.md) |
| Defining user journeys, information architecture, navigation models, or form/optimistic UX flows | [`ui-ux-engineering`](../ui-ux-engineering/SKILL.md) |
| Deep WAI-ARIA APG keyboard matrices, focus traps, live regions, or WCAG 2.2 AA compliance audits | [`frontend-accessibility`](../frontend-accessibility/SKILL.md) |
| Spring physics, shared-element `layoutId` transitions, scroll choreography, or 3D canvases | [`advanced-animations`](../advanced-animations/SKILL.md) |
| Container-query breakpoints, fluid typography scales, or mobile touch/table ergonomics | [`responsive-design`](../responsive-design/SKILL.md) |
| Final visual critique, AI-slop detection, and spacing/contrast defect remediation | [`visual-quality-review`](../visual-quality-review/SKILL.md) |

Always cross-check shared technical invariants in [`GUIDELINES.md`](../../frontend/GUIDELINES.md) and gate completion against [`CHECKLISTS.md`](../../frontend/CHECKLISTS.md).

---

## 3. Detailed Implementation Guidelines

> Full specifications, JSON schemas, engine comparison matrices, and the complete Aceternity/Magic UI/21st.dev playbook live in [`references/component-architecture-and-audit.md`](./references/component-architecture-and-audit.md).

### A. Source Ownership & Open Registry Protocol
1. **Inspect before scaffolding (Step 0):** Read `components.json`, `package.json`, and existing `components/ui/` primitives before adding new dependencies or registries.
2. **Preserve source ownership:** Components live inside the project (`components/ui/`) so semantic tokens, density tiers, and ARIA contracts are directly editable and auditable.
3. **Registry & MCP discipline:** Use namespaced registries (`@namespace/item`) declared in `components.json` and valid `registry-item.json` definitions when sharing primitives across apps. Always inspect copied code as first-party code.

### B. Headless Primitive Engine & Polymorphism
Choose **one** engine per design system and match the host codebase:
- **`@base-ui/react` (shadcn default):** Polymorphism via the `render` prop (element or `(props, state) => ReactElement`) with `useRender` + `mergeProps`. Emits semantic `data-open`, `data-starting-style`, and `data-ending-style` hooks aligned with native CSS `@starting-style`.
- **Unified `radix-ui`:** Single consolidated `radix-ui` package (replacing fragmented `@radix-ui/react-*` packages). Polymorphism via `asChild` backed by `Slot.Root`.

Never mix `render` and `asChild` inside the same primitive or design system unless executing an intentional, documented migration.

### C. Styling, Variants & `data-slot` Composition
1. **Semantic Tailwind v4 tokens only:** Style every surface, border, ink, and state with `@theme inline` semantic utilities (`bg-card`, `text-foreground`, `text-muted-foreground`, `border-border`, `bg-primary`, `text-primary-foreground`, `ring-ring`). Zero raw hex codes or palette ramps (`bg-slate-900`, `text-gray-400`).
2. **Tailwind v4 safety rules:** Always specify border/ring colors and widths explicitly (`border border-border`, `ring-2 ring-ring`), use `outline-hidden` (preserves forced-colors focus indicators), use `bg-(--custom-token)` for CSS variables, and wrap custom container queries (`@container`) directly on modular cards/panels.
3. **`cva` + `cn()`:** Express finite visual axes (`variant`, `size`, `density`, `tone`) with `class-variance-authority` (`cva`) and merge consumer overrides with `cn()` (`clsx` + `tailwind-merge`). Never explode boolean props (`isCompact`, `isGhost`, `isDanger`).
4. **`data-slot` relational styling:** Tag every compound sub-part with `data-slot="<part>"` so parents adapt layout declaratively using Tailwind v4 `:has()` utilities (e.g., `has-data-[slot=panel-action]:grid-cols-[1fr_auto]`) without JS measurement or prop drilling.

### D. React 19, Strict TypeScript & Framework Portability
- **React 19 `ref` as prop:** Never wrap new React 19 primitives in `React.forwardRef`. Accept `ref` directly through `React.ComponentProps<"element">`.
- **Strict TypeScript:** `strict: true`, zero `any`, zero `@ts-ignore`. Export explicit prop types (`PanelProps`, `SegmentedControlProps<T>`) and `VariantProps<typeof ...>`.
- **React Compiler readiness:** Keep renders pure and idempotent; never read or mutate `ref.current` during render; use React 19 ref cleanup callbacks for imperative DOM node registries.
- **Next.js App Router + Vite portability:** Never import `next/link`, `next/image`, or `next/navigation` inside shared UI primitives. Inject router links via `render` / `asChild` or accept standard HTML props. Place `'use client'` strictly on interactive leaf components.

### E. State Ergonomics & Complete Interaction States
- **Controlled & Uncontrolled parity:** Stateful widgets must accept `value`, `defaultValue`, and `onValueChange` via a single `useControllableState` contract, supporting keyboard navigation (roving `tabindex`, `Arrow` keys, `Home`/`End`).
- **8-State Completeness:** Every interactive component must deliberately define: **default**, **hover**, **active/pressed**, **`focus-visible`**, **disabled**, **loading/pending**, **empty**, and **error** states.

### F. 6-Point Pre-Adoption Audit (Aceternity UI, Magic UI, 21st.dev)
Before committing any snippet from a third-party registry, pass **all 6 gates** (detailed in [`references/component-architecture-and-audit.md`](./references/component-architecture-and-audit.md)):
1. **Accessibility & ARIA:** Real semantic controls, keyboard navigation, contrast ≥ 4.5:1 / 3:1, `aria-hidden="true"` on decorative layers.
2. **Bundle & Compositor Perf:** Audit hidden deps (`three`, `tsparticles`, `cobe`, legacy `framer-motion`); reject layout-thrashing animations and per-frame `setState`.
3. **Strict TS & Portability:** Zero `any`, React 19 `ref` prop, zero Next.js hardcoding, SSR-safe.
4. **Reduced Motion:** Honors `prefers-reduced-motion`; continuous loops pause offscreen/on hover.
5. **Semantic Tailwind v4 Re-Skin:** Strip hardcoded `neutral-950`/indigo glows/heavy shadows; map 100% to semantic tokens and dial back decorative intensity by 60–80%.
6. **Supply Chain & Licensing:** Verify per-author license (critical on 21st.dev) and review every line of copied source.

---

## 4. Best Practices

- **Decompose by slot, not by config prop:** Prefer `<Panel><PanelHeader><PanelTitle /><PanelAction /></PanelHeader><PanelBody /></Panel>` over `<Panel title="..." action={...} />`.
- **Guard compound context:** Use React 19 `<Context value={...}>` with a strict hook that throws a descriptive developer error if a sub-part renders outside its parent root.
- **Shadowless elevation by default:** Express container depth through OKLCH surface steps (`bg-background` → `bg-card` → `bg-muted`), 1px `border-border` hairlines, and crisp subtle top bezel highlights instead of heavy drop shadows.
- **Enforce `tabular-nums` on dynamic metrics:** Apply `tabular-nums` on numeric badges, segmented counters, prices, and telemetry values so digits never jitter horizontally.
- **Target size discipline:** Keep interactive controls at `min-h-9` (≥ 36px) on desktop (always ≥ 24×24 CSS px per WCAG 2.5.8 AA) and `min-h-11` (44px) for primary touch variants.
- **Adopt third-party patterns selectively:** Pair utilitarian Magic UI data patterns (`number-ticker`, `animated-beam` for genuine pipeline topology) with accessible shadcn/Base UI/Radix primitives; reject decorative noise (`BorderBeam` on every card, neon glows, unrequested 3D tilts).

---

## 5. Anti-Patterns (Avoid → Instead)

| Avoid | Instead |
| :--- | :--- |
| Hardcoding `bg-slate-900`, `text-zinc-400`, `#6366f1`, or `shadow-2xl` inside reusable primitives | Use `@theme inline` semantic tokens (`bg-card`, `text-muted-foreground`, `border-border`) and shadowless hairline elevation |
| Building monolithic components with 15+ optional layout/content props (`title`, `badge`, `actionLabel`, `hideFooter`) | Author composable compound sub-parts (`PanelHeader`, `PanelTitle`, `PanelAction`, `PanelBody`, `PanelFooter`) linked via `data-slot` and `:has()` |
| Wrapping React 19 components in `React.forwardRef` or typing props with `any` / `Record<string, any>` | Accept `ref` directly via `React.ComponentProps<"element">` under strict TypeScript (`strict: true`, zero `any`) |
| Mixing `@base-ui/react` (`render`) and `radix-ui` (`asChild`) arbitrarily across primitives | Match the host project's `components.json` primitive engine consistently across the entire design system |
| Using `outline-none` or Tailwind v3 implicit `ring` (`1px` `currentColor` in v4) for focus states | Use `outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background` |
| Pasting raw Aceternity UI / Magic UI / 21st.dev code with `neutral-950`, glowing borders, or legacy `framer-motion` | Run the 6-point Pre-Adoption Audit, migrate imports to `motion/react`, bind semantic tokens, and cut decorative intensity by 60–80% |
| Importing `next/link` or `next/image` directly inside shared design-system components | Keep primitives framework-agnostic; inject router links via `render` / `asChild` or standard HTML interfaces |
| Implementing stateful widgets as uncontrolled-only or controlled-only | Support `value`, `defaultValue`, and `onValueChange` via `useControllableState` with full keyboard parity |

---

## 6. Core Pattern / Code Example

A concise React 19 compound primitive header demonstrating `cva`, `cn()`, `data-slot`, Tailwind v4 `has-data-[slot=...]`, semantic tokens, and `ref` as a regular prop:

```tsx
import { cva, type VariantProps } from 'class-variance-authority';
import { clsx, type ClassValue } from 'clsx';
import type { ComponentProps } from 'react';
import { twMerge } from 'tailwind-merge';

const cn = (...inputs: ClassValue[]): string => twMerge(clsx(inputs));

const panelHeaderVariants = cva(
  [
    'grid auto-rows-min items-start gap-x-4 gap-y-1 border-b border-border',
    'has-data-[slot=panel-action]:grid-cols-[1fr_auto]',
  ],
  {
    variants: {
      density: {
        compact: 'px-4 py-3',
        default: 'px-5 py-4',
        comfortable: 'px-6 py-5',
      },
    },
    defaultVariants: { density: 'default' },
  },
);

export interface PanelHeaderProps
  extends ComponentProps<'div'>,
    VariantProps<typeof panelHeaderVariants> {}

export function PanelHeader({
  className,
  density,
  ref,
  ...props
}: PanelHeaderProps) {
  return (
    <div
      ref={ref}
      data-slot="panel-header"
      className={cn(panelHeaderVariants({ density }), className)}
      {...props}
    />
  );
}
```

### Complete Production Examples & Deep Reference
- **Compound component (`Panel` family with Context guard, `cva`, `data-slot`, `:has()`, `@container`):** [`examples/compound-panel.tsx`](./examples/compound-panel.tsx)
- **Controlled/uncontrolled widget (`SegmentedControl` with roving `tabindex`, `radiogroup`, keyboard nav):** [`examples/controllable-segmented-control.tsx`](./examples/controllable-segmented-control.tsx)
- **Architecture, Registry Spec, Base UI vs Radix, and 6-Point 3rd-Party Audit Playbook:** [`references/component-architecture-and-audit.md`](./references/component-architecture-and-audit.md)

---

## 7. Quality Requirements & Verification Steps

Before marking any component deliverable complete, verify every check against [`CHECKLISTS.md`](../../frontend/CHECKLISTS.md):

1. **Type Safety & Build:** Run `npx tsc --noEmit` (or project build script) and confirm zero TypeScript errors, zero `any`, zero `@ts-ignore`, and zero `React.forwardRef` in React 19 primitives.
2. **Token Purity Audit:** Search component files for raw hex (`#[0-9a-fA-F]`), `rgb(`, `hsl(`, or raw Tailwind color scales (`slate-`, `gray-`, `zinc-`, `neutral-`, `indigo-`, `purple-`). Every visual class must resolve to semantic `@theme inline` tokens.
3. **Tailwind v4 Hygiene:** Verify explicit `border-border`, `ring-2` (not bare `ring`), `outline-hidden` on focusable controls, and `(--var)` syntax for custom properties.
4. **Keyboard & Focus Verification:** Exercise `Tab`/`Shift+Tab`, `Arrow` keys, `Home`/`End`, `Enter`/`Space`, and `Escape`. Confirm crisp `:focus-visible` ring (≥ 3:1 contrast) and ≥ 24×24px targets (44×44px for touch controls).
5. **State & Theme Matrix:** Inspect all 8 states (default, hover, active, `focus-visible`, disabled, loading, empty, error) in both light and dark themes and across narrow/wide `@container` widths.
6. **Third-Party Gate (if applicable):** Confirm all 6 audit checks (a11y, bundle/compositor, strict TS/portability, `prefers-reduced-motion`, semantic re-skin, license) are documented and satisfied.

---

## 8. Official Documentation References

- **shadcn/ui Documentation, Registry Protocol & CLI:** <https://ui.shadcn.com/docs>
- **Aceternity UI Component Registry:** <https://ui.aceternity.com/>
- **Magic UI Component Registry:** <https://magicui.design/>
- **21st.dev Community Registry:** <https://21st.dev/>
- **React 19 Documentation (`ref` prop, Context, Compiler):** <https://react.dev/>
- **Tailwind CSS v4 Documentation (`@theme inline`, `:has()`, `@container`):** <https://tailwindcss.com/>
- **MDN Web Docs (WAI-ARIA & Modern CSS):** <https://developer.mozilla.org/>
