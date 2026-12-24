---
name: frontend-accessibility
description: >-
  Enforces WCAG 2.2 Level AA compliance, semantic HTML landmark architecture,
  WAI-ARIA Authoring Practices Guide (APG) keyboard contracts, focus management,
  touch/pointer target sizing, form error semantics, and reduced-motion safety
  in React 19 and Tailwind CSS v4 applications. Load this skill during Steps 6,
  7, and 10 of WORKFLOW.md whenever building page shells, interactive controls,
  overlays, forms, live status updates, or executing accessibility audits and
  remediations.
---

# Frontend Accessibility (WCAG 2.2 AA & WAI-ARIA APG)

## 1. Purpose & Responsibilities

This skill owns the accessibility contract defined in [`GUIDELINES.md`](../../frontend/GUIDELINES.md) (Section 3.D) and [`CHECKLISTS.md`](../../frontend/CHECKLISTS.md) (Section 4). Its mandate is to ensure every page structure, custom component, overlay, form flow, and dynamic notification is natively operable with keyboard-only input, assistive technologies, high browser zoom, forced colors, and reduced-motion preferences—without compromising domain craft.

Core responsibilities:
- Enforce **semantic HTML first** before adding ARIA attributes (First Rule of ARIA).
- Guarantee **WCAG 2.2 Level AA** compliance across contrast, zoom reflow, focus visibility/non-obscuration, target sizing, and single-pointer drag alternatives.
- Implement exact **WAI-ARIA APG** keyboard and state contracts for composite widgets (Dialogs, Tabs, Menus, Comboboxes, Disclosures, Live Regions).
- Ensure **zero keyboard traps**, deterministic focus restoration on overlay close, and safe `prefers-reduced-motion` fallbacks that never strand content invisible.

---

## 2. When to Use (and When to Hand Off to Sibling Skills)

### Load This Skill When
- Structuring page landmarks, skip links, and heading trees (**Step 6** of [`WORKFLOW.md`](../../frontend/WORKFLOW.md)).
- Building or modifying interactive primitives, dialogs, drawers, tabs, menus, comboboxes, forms, or toast/live-region updates (**Step 7**).
- Running accessibility verification, keyboard/screen-reader checks, or WCAG remediation (**Step 10**).
- Auditing third-party component snippets (Aceternity UI, Magic UI, 21st.dev) before adoption.

### Hand Off to Sibling Skills When

| Concern | Handoff Target |
| :--- | :--- |
| Tuning OKLCH contrast pairs, dark/light token ramps, or `@theme inline` variables | [`design-system`](../design-system/SKILL.md) |
| Compound component structure (`cva`, `data-slot`, Base UI / Radix engine choice) | [`premium-components`](../premium-components/SKILL.md) |
| Grid geometry, CSS `subgrid`, sticky shell sizing, or visual vs DOM reading order | [`modern-layouts`](../modern-layouts/SKILL.md) |
| Fluid `clamp(rem + vw)` scaling, `@container` layout reflow, and coarse-pointer spacing | [`responsive-design`](../responsive-design/SKILL.md) |
| `<MotionConfig reducedMotion="user">`, `gsap.matchMedia()`, or animation choreography | [`advanced-animations`](../advanced-animations/SKILL.md) |
| Core Web Vitals (`LCP`, `INP`, `CLS`), bundle splitting, or `bfcache` | [`frontend-performance`](../frontend-performance/SKILL.md) |
| Holistic Step 11–12 design critique, severity triage, and release sign-off | [`visual-quality-review`](../visual-quality-review/SKILL.md) |

---

## 3. Detailed Implementation Guidelines

Consult [`references/wcag-22-apg-reference.md`](./references/wcag-22-apg-reference.md) for the complete WCAG 2.2 quantitative matrix, APG keybinding tables, and forced-colors rules.

### A. Semantic Landmarks & Document Outline
1. Use native landmarks—`<header>`, `<nav>`, `<main>`, `<aside>`, `<footer>`, `<search>`—instead of generic `<div>` containers with redundant ARIA roles.
2. Provide exactly one visible `<main id="main-content">` per page and pair it with a keyboard-reachable Skip Link (`sr-only focus:not-sr-only`).
3. Give every `<nav>` a distinct `aria-label` (e.g., `aria-label="Primary"`, `aria-label="Breadcrumb"`) whenever multiple `<nav>` regions coexist, and mark the active route with `aria-current="page"`.
4. Preserve a strict logical heading tree (`<h1>` → `<h2>` → `<h3>`); never skip heading levels for visual sizing—decouple typography utilities from semantic tag level.

### B. WCAG 2.2 AA Core Thresholds
- **Contrast (1.4.3 / 1.4.11):** ≥ **4.5:1** for normal text; ≥ **3:1** for large text (≥ 24px regular / ≥ 18.66px bold) and non-text UI boundaries, icons, active states, and focus rings in both light and dark modes.
- **Zoom & Reflow (1.4.4 / 1.4.10):** Layouts and fluid type (`clamp()` combining `rem + vw`, never pure `vw`) must survive **200% browser zoom** and **320 CSS px** width without clipping or horizontal overflow.
- **Focus Visibility & Non-Obscuration (2.4.7 / 2.4.11 AA; 2.4.13 AAA target):** Always render a crisp `:focus-visible` indicator (target ≥ 2px perimeter at ≥ 3:1 contrast per 2.4.13 best practice). Set `scroll-padding-top` / `scroll-padding-bottom` matching sticky header/footer height so focused elements are never hidden behind fixed chrome.
- **Target Size & Dragging (2.5.8 AA / 2.5.7 AA; 2.5.5 AAA touch target):** Every interactive control must measure at least **24×24 CSS px** (target **44×44 CSS px** for primary touch/coarse-pointer controls). Every drag gesture (sorting, sliders, split panes) must have a single-pointer click/button/keyboard alternative.

### C. WAI-ARIA APG Widget Contracts
- **Modal Dialogs:** Prefer native `<dialog>` via `showModal()` (top-layer, built-in inert background, `Escape` dismissal) or headless Base UI / Radix Dialog. Always supply `aria-labelledby`, optional `aria-describedby`, focus containment, and explicit focus restoration to the invoking element on close.
- **Tabs:** Use **automatic activation** (arrows select immediately) only for instant in-memory panels; use **manual activation** (arrows move focus, `Enter`/`Space` activates) when switching tabs triggers async loads or heavy renders.
- **Navigation vs Menus:** Use `<nav>` + `<a>` / `<button aria-expanded>` for site navigation; reserve `role="menu"` strictly for desktop-style command menus.
- **Comboboxes & Disclosures:** Keep DOM focus on the combobox input while navigating options with `aria-activedescendant`; pair disclosures with `aria-expanded` + `aria-controls`.

### D. Forms, Errors & Live Regions
- Bind every control to an explicit visible `<label htmlFor={id}>` (placeholders never replace labels). Group radio/checkbox sets with `<fieldset>` + `<legend>`.
- Wire helper and error text through space-separated `aria-describedby`, set `aria-invalid="true"` only on invalid fields, and surface submission failures via focus management or a pre-mounted `role="alert"` summary.
- Mount live-region containers in the DOM *before* injecting updates. Default to `role="status"` / `aria-live="polite"` for routine notifications; reserve `role="alert"` / `aria-live="assertive"` strictly for critical errors or urgent operator faults.

### E. Reduced Motion & Sensory Independence
- Never rely on color alone to convey status (WCAG 1.4.1); pair semantic tokens with text labels, icons, or geometry.
- Honor `@media (prefers-reduced-motion: reduce)` (`motion-reduce:`) by collapsing spatial travel to gentle opacity or instant settlement—and verify **zero elements remain stuck at `opacity: 0`**.

---

## 4. Best Practices

1. **Use Tailwind v4 `outline-hidden` on custom focus rings:** `outline-hidden` applies `outline: 2px solid transparent`, preserving crisp system outlines in Windows Forced Colors / High Contrast mode while letting `focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background` render cleanly in standard modes.
2. **Protect focus during pending React 19 Actions:** For brief submit pending states, prefer `aria-disabled="true"` + `aria-busy="true"` with a handler guard over HTML `disabled` when disabling the button would kick keyboard focus back to `<body>`.
3. **Expand hit areas without bloating dense toolbars:** In high-density dashboards, keep compact visual icons (e.g., `24×24px`) while expanding their touch hit target via a positioned pseudo-element (`relative after:absolute after:-inset-2 after:content-['']`) on coarse pointers.
4. **Match DOM order to visual reading order:** Avoid CSS `order` or flex-reverse tricks that make `Tab` jump unpredictably across columns.
5. **Prefer native or audited headless primitives:** Reach for native `<dialog>`, `<button>`, `<details>`, or `@base-ui/react` / `radix-ui` primitives rather than hand-coding focus traps and ARIA state machines from scratch.

---

## 5. Anti-Patterns (Avoid → Instead)

| Avoid | Instead |
| :--- | :--- |
| `<div onClick={handleAction}>Save</div>` | `<button type="button" onClick={handleAction}>Save</button>` with native keyboard and role semantics. |
| `focus:outline-none` removing focus indicators globally | `focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background`. |
| `role="menu"` / `role="menuitem"` on website header or sidebar navigation | `<nav aria-label="Primary">` containing `<ul>`, `<a>`, and disclosure `<button aria-expanded>` controls. |
| Opening a modal without restoring focus to the trigger when closed | Capture the invoking `HTMLElement` before `showModal()` (or accept `returnFocusTo`) and restore focus upon close. |
| `aria-live="assertive"` on live telemetry ticks or filter result counts | Pre-mounted `role="status"` / `aria-live="polite"` with `aria-atomic="true"`; reserve `role="alert"` for urgent faults. |
| Drag-only list reordering, sliders, or split-pane resizing | Provide single-pointer button/menu alternatives (`Move up`, `Move down`, step buttons) alongside drag support (WCAG 2.5.7). |
| Pure viewport typography (`font-size: 3vw`) that ignores browser zoom | Fluid `clamp()` combining `rem` + viewport/container units (e.g., `clamp(1.5rem, 1.1rem + 2vw, 3rem)`) to preserve 200% zoom. |
| Leaving scroll-reveal elements hidden at `opacity: 0` when reduced motion is active | Default to `opacity: 1` under `motion-reduce:` and disable spatial transforms cleanly. |

---

## 6. Core Pattern / Code Example

The snippet below shows a token-styled, forced-colors-safe trigger wired to a native `<dialog>` modal with `aria-labelledby`, `aria-describedby`, and deterministic focus restoration.

```tsx
"use client";

import { useRef, useState } from "react";
import { AccessibleDialog } from "./examples/accessible-dialog";

export function DismissAlertTrigger() {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex min-h-11 items-center justify-center rounded-md border border-border bg-card px-4 text-sm font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
      >
        Dismiss alert
      </button>

      <AccessibleDialog
        open={open}
        onOpenChange={setOpen}
        title="Dismiss vehicle alert"
        description="This marks the detection as a false positive and records your decision in the audit log."
        returnFocusTo={triggerRef}
      >
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="min-h-10 rounded-md border border-border bg-background px-3.5 text-sm font-medium text-foreground hover:bg-muted focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="min-h-10 rounded-md bg-destructive px-3.5 text-sm font-medium text-destructive-foreground hover:opacity-90 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card"
          >
            Confirm dismissal
          </button>
        </div>
      </AccessibleDialog>
    </>
  );
}
```

See the full, production-grade React 19 native `<dialog>` implementation—including safe backdrop-click drag prevention, Escape/cancel synchronization, focus restoration, and Tailwind v4 `@starting-style` reduced-motion transitions—in [`examples/accessible-dialog.tsx`](./examples/accessible-dialog.tsx).

---

## 7. Quality Requirements & Verification Steps

Before passing Step 10 of [`WORKFLOW.md`](../../frontend/WORKFLOW.md), verify every P0 item in [`CHECKLISTS.md`](../../frontend/CHECKLISTS.md) Section 4:

1. **Keyboard-only traversal:** Navigate the entire flow using only `Tab`, `Shift+Tab`, `Enter`, `Space`, Arrow keys, and `Escape`. Confirm zero keyboard traps, logical reading order, and deterministic focus restoration after closing dialogs/popovers.
2. **Focus visibility & non-obscuration:** Confirm every interactive control displays a ≥ 3:1 `:focus-visible` indicator and never disappears beneath sticky headers, toolbars, or footers while tabbing (`scroll-padding-top` / `scroll-margin-top`).
3. **Contrast & theme audit:** Verify ≥ 4.5:1 (normal text) and ≥ 3:1 (large text, borders, icons, focus rings) in both light and dark themes, plus legibility in Forced Colors mode.
4. **Zoom & target geometry:** Test at **200% browser zoom** and **320 CSS px** width (zero clipped/overlapping text, zero horizontal overflow). Confirm interactive targets meet ≥ 24×24px minimum (44×44px on touch controls) and all drag actions expose single-pointer controls.
5. **Accessibility tree & live regions:** Inspect computed roles, accessible names (`aria-labelledby` / `<label>`), `aria-describedby` error links, and landmark hierarchy in DevTools Accessibility Inspector (or automated axe-core checks).
6. **Reduced motion & typecheck:** Enable `prefers-reduced-motion: reduce`, confirm zero elements remain stuck invisible, and run `tsc --noEmit` + production build.

---

## 8. Official Documentation References

- [W3C Web Content Accessibility Guidelines (WCAG) 2.2](https://www.w3.org/TR/WCAG22/)
- [W3C WAI-ARIA Authoring Practices Guide (APG)](https://www.w3.org/WAI/ARIA/apg/)
- [MDN Web Docs — Web Accessibility](https://developer.mozilla.org/en-US/docs/Web/Accessibility)
- [MDN Web Docs — `<dialog>` HTML Element](https://developer.mozilla.org/en-US/docs/Web/HTML/Element/dialog)
- [React 19 Documentation](https://react.dev/)
- [Tailwind CSS v4 Documentation](https://tailwindcss.com/)
