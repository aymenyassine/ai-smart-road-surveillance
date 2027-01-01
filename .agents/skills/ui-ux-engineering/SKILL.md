---
name: ui-ux-engineering
description: >-
  Engineers information architecture, navigation systems, task flows, cognitive
  density, progressive disclosure, form ergonomics, and complete 9-state UI
  feedback loops (idle, hover, focus, active, disabled, loading, empty, error,
  optimistic) using React 19 Actions. Load when defining product requirements,
  analyzing target users, designing navigation shells, structuring dashboards
  or forms, or implementing resilient async user flows (Steps 1, 2, 7 of WORKFLOW.md).
---

# UI/UX Engineering — Information Architecture, Flows & Interaction States

## 1. Purpose & Responsibilities

`ui-ux-engineering` bridges business workflows and human cognition so every interface is effortless to orient, fast to operate, and resilient under latency or failure.

Core responsibilities:
- Translate business requirements and Jobs-to-Be-Done (JTBD) into clear **information architecture (IA)** and device/expertise-matched **cognitive density** (Steps 1–2 of [`WORKFLOW.md`](../../frontend/WORKFLOW.md)).
- Select the right **navigation archetype** (hairline topbar, floating pill dock, editorial index drawer, `⌘K` command palette, interactive breadcrumbs, sitemap footer) for the domain.
- Guarantee **pixel-level state completeness** across all 9 UI states: `idle`, `hover`, `focus-visible`, `active`, `disabled`, `loading/skeleton`, `empty`, `error`, and `optimistic`.
- Design ergonomic, accessible forms and async mutations powered by **React 19 Actions** (`useActionState`, `useOptimistic`, `useFormStatus`, `useTransition`) without unnecessary `useEffect` chains.
- Apply **progressive disclosure** so power capabilities never overwhelm first-time comprehension.

---

## 2. When to Use (and When to Hand Off to Sibling Skills)

**Load this skill when:**
- Translating product specs or user journeys into screens, navigation models, and task hierarchies.
- Designing operational dashboards, triage workflows, multi-step or inline forms, search/filtering UX, or state feedback loops.
- Auditing missing loading skeletons, dead-end empty states, cryptic errors, or janky form mutations.

**Hand off to sibling skills for specialized execution:**
- **Visual identity, typography voice & color mood** → [`frontend-design`](../frontend-design/SKILL.md)
- **Two-tier OKLCH CSS tokens & Tailwind v4 `@theme inline`** → [`design-system`](../design-system/SKILL.md)
- **CSS Grid / `subgrid` / shell layouts** → [`modern-layouts`](../modern-layouts/SKILL.md)
- **Composable shadcn/ui + Base UI/Radix primitives & CVA variants** → [`premium-components`](../premium-components/SKILL.md)
- **WCAG 2.2 AA semantics, WAI-ARIA APG keyboard contracts & focus traps** → [`frontend-accessibility`](../frontend-accessibility/SKILL.md)
- **Fluid breakpoints, `@container` queries & touch ergonomics** → [`responsive-design`](../responsive-design/SKILL.md)
- **Micro-interaction motion curves & `prefers-reduced-motion`** → [`advanced-animations`](../advanced-animations/SKILL.md)
- **Final holistic aesthetic & interaction critique** → [`visual-quality-review`](../visual-quality-review/SKILL.md)

---

## 3. Detailed Implementation Guidelines

### Step A — Information Architecture & Mental-Model Alignment
- **Mirror user mental models, not database tables:** Group navigation around primary user objects or daily workflows (e.g., *Live Queue*, *Watchlist*, *History*, *Sensors*) rather than backend microservices.
- **Keep top-level IA shallow:** Cap primary navigation at **4–7 items**; push secondary utilities into a `⌘K` command palette, contextual menu, or sitemap footer.
- **URL as Source of Truth:** Persist active filters, sort order, search queries, tabs, and selected item IDs in URL search params so users can bookmark, share, and use browser Back/Forward reliably.
- **Select the right navigation shell:** Consult the 6-pattern Navigation Selector Matrix in [`references/interaction-states-and-ia.md`](./references/interaction-states-and-ia.md) to match navigation chrome to domain density. Never place `role="menu"` on site navigation links — use `<nav aria-label="...">` with `aria-current="page"`.

### Step B — Calibrate Cognitive Density to User Expertise
- **High Density (Daily Power Operators / SaaS Consoles):** Direct-to-work `100dvh` workspace, zero marketing hero banners, scannable `32–40px` tabular rows, keyboard shortcuts (`J`/`K`, `⌘K`), inline triage actions.
- **Medium Density (B2B Workflows / Configuration):** Clear section grouping, generous hit targets, helper guidance next to complex fields, progressive disclosure for advanced options.
- **Editorial / Low Density (Retail / Publishing / Discovery):** Calm focal hierarchy, one primary decision per viewport fold, unhurried media inspection.
- **Enforce Gestalt Proximity:** Maintain `inner-padding < sibling-gap < section-gap` using the `--spacing: 0.25rem` (`4px`) rhythm so related controls read as a unit without wrapping every cluster in a bordered box.

### Step C — Ship All 9 Interaction States on Every Flow
Never treat happy-path rendering as complete. Implement every state defined in [`references/interaction-states-and-ia.md`](./references/interaction-states-and-ia.md):
1. **Idle:** Clear visual affordance and hierarchy without visual noise.
2. **Hover:** Subtle surface/border feedback guarded by `@media (hover: hover)` (automatic in Tailwind v4) so touch taps never stick.
3. **Focus (`:focus-visible`):** Unmistakable ≥ 2px ring at ≥ 3:1 contrast (`outline-hidden focus-visible:ring-2 focus-visible:ring-ring`), never obscured by sticky headers (WCAG 2.4.11).
4. **Active / Pressed:** Crisp tactile compression or stepped ink/surface shift (`active:translate-y-px` or stepped surface contrast).
5. **Disabled:** Reduced contrast/opacity (`disabled:opacity-50 disabled:pointer-events-none`), or `aria-disabled="true"` when keyboard users still need focus + tooltip explanation for *why* the action is unavailable.
6. **Loading / Skeleton:** Layout-matched skeleton placeholders preserving exact geometry (`CLS ≤ 0.1`) for initial fetches; inline button/row spinners for local mutations — never block the entire page for a localized action.
7. **Empty:** Distinguish *first-use onboarding*, *filtered zero-results* (provide one-click "Reset filters"), and *inbox-zero completion*. Never render an unexplained blank white/dark box.
8. **Error:** Separate inline field validation (`aria-invalid="true"` + `aria-describedby`) from recoverable action errors (`role="alert"` + Retry button). Always **preserve user input** on failure.
9. **Optimistic:** Commit frequent low-risk mutations immediately with `useOptimistic`, mark pending items subtly, and roll back cleanly with an announced error if the server rejects.

### Step D — Form Ergonomics & React 19 Actions (Zero Unnecessary `useEffect`)
- **Validate at the right moment:** Validate on `blur` or `submit` first; once a field has an error, revalidate eagerly on `change` so the error disappears the moment the user fixes it.
- **Use React 19 Actions:** Drive form submission with `useActionState(action, initialState)`, optimistic lists with `useOptimistic`, and pending submit buttons via `useFormStatus()` inside a dedicated child component of `<form>`.
- **Eliminate `useEffect` mutation glue:** Compute derived totals/counts during render, execute mutations directly in event handlers or Actions, and reset stateful subtrees with `key` rather than synchronization effects. Keep every render pure and React Compiler-ready.

---

## 4. Best Practices

- **Progressive disclosure by default:** Show the essential 20% of data inline (title, status, primary metric, timestamp) and reveal secondary diagnostics, audit trails, or advanced filters inside an inspector drawer, accordion, or popover.
- **Tiered confirmation for destructive actions:** Prefer instant **Undo** toasts for reversible deletes; require explicit confirmation dialogs (naming the affected record) for irreversible actions; require typed confirmation only for catastrophic tenant/data destruction.
- **Explicit target ergonomics:** Meet WCAG 2.5.8 AA (`≥ 24×24 CSS px`) everywhere and target `≥ 44×44 CSS px` on coarse touch pointers; provide click/keyboard alternatives for every drag interaction (WCAG 2.5.7 AA).
- **Honest status communication:** Announce asynchronous saves, filter counts, and optimistic rollbacks via `aria-live="polite"` (non-urgent) or `role="alert"` (failures/urgent warnings).
- **Keep components portable:** Keep `'use client'` at interactive leaf boundaries and avoid coupling shared form/flow components to framework-specific router hooks when callback props suffice.

---

## 5. Anti-Patterns

| Avoid | Instead |
| :--- | :--- |
| Full-page loading spinners that blank out existing content during localized edits | Layout-matched skeletons on initial load; inline pending indicators or `useOptimistic` on mutations |
| Blank empty containers with no guidance ("No data") | Contextual empty states explaining *why* it is empty plus a primary recovery action ("Clear filters" or "Create first item") |
| Orchestrating form submission, loading flags, and rollbacks via `useEffect` + 4 `useState` flags | React 19 `useActionState` + `useOptimistic` + child `useFormStatus()` with pure render derivation |
| Clearing the entire form when a network or validation error occurs | Preserve user draft values on failure, highlight offending fields via `aria-invalid`, and move focus or announce the error cleanly |
| Validating email/password errors on the very first keystroke | Validate on `blur` or `submit`, then clear/revalidate eagerly on `change` once an error is active |
| Using `role="menu"` / `role="menuitem"` on website navigation bars | Semantic `<nav aria-label="...">` with `<a>` links and `aria-current="page"` |
| Placing marketing hero banners inside authenticated daily-use workspaces | Open directly into the operational workspace with live context, filters, and primary task actions |

---

## 6. Core Pattern / Code Example

A concise pattern for React 19 `useActionState` + `useOptimistic` + child `useFormStatus` (see the full strict TypeScript component with inline validation, optimistic rollback, accessible error announcements, and Tailwind v4 tokens in [`examples/optimistic-action-form.tsx`](./examples/optimistic-action-form.tsx)):

```tsx
"use client";

import { useActionState, useOptimistic } from "react";
import { useFormStatus } from "react-dom";

function SubmitActionButton() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="inline-flex min-h-10 items-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground outline-hidden focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
    >
      {pending ? "Saving…" : "Record note"}
    </button>
  );
}
```

---

## 7. Quality Requirements & Verification Steps

Before moving to layout/component polish, verify against [`CHECKLISTS.md`](../../frontend/CHECKLISTS.md) Sections 2 and 4:

1. **9-State Walkthrough:** Manually exercise every flow in `idle`, `hover`, `focus-visible`, `active`, `disabled`, `loading`, `empty` (first-use + filtered), `error` (validation + network), and `optimistic` rollback.
2. **Error Preservation Check:** Simulate a rejected Promise from the submit handler — confirm the optimistic item rolls back cleanly, the user's draft text remains intact, and `role="alert"` announces the failure.
3. **Keyboard-Only Flow Test:** Navigate primary nav, filters, form inputs, and submit action strictly with `Tab`, `Shift+Tab`, `Enter`, `Space`, and `Escape` without losing focus or hitting traps.
4. **Effect Hygiene & Strict TS Audit:** Confirm zero `useEffect` hooks are used for derived state or form submission, zero `any` or `@ts-ignore` exists, and `tsc --noEmit` passes under `strict: true`.
5. **Cognitive Density & Proximity Check:** Confirm no redundant marketing chrome occupies operational screens and spacing follows `inner-padding < sibling-gap < section-gap`.

---

## 8. Official Documentation References

- [React 19 — `useActionState` Reference](https://react.dev/reference/react/useActionState)
- [React 19 — `useOptimistic` Reference](https://react.dev/reference/react/useOptimistic)
- [React 19 — `useFormStatus` Reference](https://react.dev/reference/react-dom/hooks/useFormStatus)
- [React — You Might Not Need an Effect](https://react.dev/learn/you-might-not-need-an-effect)
- [W3C WAI-ARIA Authoring Practices Guide (APG)](https://www.w3.org/WAI/ARIA/apg/)
- [MDN — ARIA Live Regions & Accessible Forms](https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Guides/Live_regions)
- [web.dev — Optimize Interaction to Next Paint (INP)](https://web.dev/articles/optimize-inp)
