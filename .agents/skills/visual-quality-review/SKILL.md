---
name: visual-quality-review
description: >-
  Executes structured 8-axis visual, typographic, accessibility, and engineering
  quality reviews, runs the AI-Slop Red-Flag Detector, classifies defects into
  P0/P1/P2 severities, and enforces root-cause remediation at the token or
  component level across both browser-assisted and static code inspection modes.
  Load this skill during Steps 11 and 12 of WORKFLOW.md before declaring any UI
  page, component, redesign, polish pass, or remediation complete.
---

# Visual Quality Review & Remediation Gate

## 1. Purpose & Responsibilities

This skill is the final design-director and staff-engineer quality gate governing **Steps 11–12** of [`WORKFLOW.md`](../../frontend/WORKFLOW.md). It operationalizes the Anti-AI-Slop Manifesto in [`GUIDELINES.md`](../../frontend/GUIDELINES.md) and all five verification sections of [`CHECKLISTS.md`](../../frontend/CHECKLISTS.md).

Core responsibilities:
- Critique delivered UI objectively against its **Visual Direction Brief** and domain context across **8 structured axes**—never rubber-stamping generic work as "clean and modern."
- Detect and eliminate **AI-slop clichés** (unjustified purple-cyan gradients, "Card Grid of Despair," gratuitous glassmorphism, flat typography, raw palette utilities, decorative sparkles).
- Triage defects deterministically into **P0 (Release Blocker)**, **P1 (High-Craft Defect)**, and **P2 (Polish Refinement)**.
- Operate transparently in **Mode A (Browser-Assisted Visual Inspection)** or **Mode B (Code/DOM Static Inspection)** when headless browser tooling is unavailable, explicitly documenting residual visual checks.
- Enforce **Step 12 root-cause fixes** at the token, layout, or component primitive layer—never patching symptoms with arbitrary `z-index` or `!important` overrides—and run a post-fix verification pass.

---

## 2. When to Use (and When to Hand Off to Sibling Skills)

### Load This Skill When
- Completing any new page, redesign, component, interactive motion feature, polish pass, or a11y/perf remediation (**Steps 11–12** of [`WORKFLOW.md`](../../frontend/WORKFLOW.md)).
- Auditing existing legacy screens or evaluating third-party UI snippets before merging.

### Hand Off Remediation to Sibling Skills

`visual-quality-review` diagnoses defects, sets severity, and verifies fixes; route root-cause code fixes to the owning sibling skill:

| Defect Domain | Owning Sibling Skill |
| :--- | :--- |
| Domain art direction mismatch, AI-slop aesthetics, or broken visual thesis | [`frontend-design`](../frontend-design/SKILL.md) |
| Information architecture, operator workflow friction, or empty/error UX | [`ui-ux-engineering`](../ui-ux-engineering/SKILL.md) |
| Raw hex/slate colors, contrast token ratios, elevation surfaces, `@theme inline` | [`design-system`](../design-system/SKILL.md) |
| Grid alignment, CSS `subgrid`, spacing rhythm, sticky header collisions | [`modern-layouts`](../modern-layouts/SKILL.md) |
| Missing interactive states, compound APIs, third-party snippet cleanup | [`premium-components`](../premium-components/SKILL.md) |
| Horizontal overflow, 200% zoom breakage, `@container` modularity, touch sizing | [`responsive-design`](../responsive-design/SKILL.md) |
| Layout-triggering animation, excessive tempo, missing reduced-motion guards | [`advanced-animations`](../advanced-animations/SKILL.md) |
| WCAG 2.2 AA violations, keyboard traps, focus restoration, ARIA semantics | [`frontend-accessibility`](../frontend-accessibility/SKILL.md) |
| LCP/INP/CLS regressions, unsized media, main-thread blocking, bundle bloat | [`frontend-performance`](../frontend-performance/SKILL.md) |

---

## 3. Detailed Implementation Guidelines

Consult [`references/critique-rubric-and-ai-slop-audit.md`](./references/critique-rubric-and-ai-slop-audit.md) for the complete 8-axis scoring rubric, AI-Slop Red-Flag remediation table, and full Mode A / Mode B inspection protocols.

### A. Evaluate All 8 Quality Axes
Score every review systematically across:
1. **Art Direction & Domain Fit** — Authentic domain tone, 90/8/2 neutral-to-accent discipline, zero template clichés.
2. **Typography & Hierarchy** — Intentional scale/pairing, inverse display leading/tracking, `text-wrap: balance`/`pretty`, `55–72ch` body measure, mandatory `tabular-nums` on every numeral.
3. **Color & Elevation Restraint** — Semantic `@theme inline` OKLCH tokens only, shadowless elevation via lightness increments + 1px hairlines + bezel highlights, light/dark parity.
4. **Layout & Optical Alignment** — Gestalt proximity (`inner-padding < sibling-gap < section-gap`), baseline alignment (`subgrid`), crisp edge geometry, clean text truncation.
5. **Interactive State Completeness** — Default, hover, active, `focus-visible`, disabled, loading/skeleton, empty, and error states all deliberately styled.
6. **Responsive & Zoom Survival** — Clean layout from `360px` to `2560px+`, zero overflow at 200% browser zoom / `320px`, `@container` widget modularity, `100dvh` + safe-area insets.
7. **Motion & Performance Hygiene** — Lightest motion tier, compositor-only properties, eager `fetchpriority="high"` LCP media with explicit dimensions, INP ≤ 200ms, CLS ≤ 0.1.
8. **Accessibility Compliance** — Full WCAG 2.2 AA: 4.5:1 / 3:1 contrast, landmarks & heading tree, keyboard operability, unobscured `:focus-visible`, ≥ 24×24px targets, drag alternatives, reduced-motion safety.

### B. Classify Severity Deterministically
- **P0 (Release Blocker — Hard Stop):** Violates any Hard Stop Condition in [`WORKFLOW.md`](../../frontend/WORKFLOW.md) or P0 checklist item (failing build/TS, `any`/`@ts-ignore`, WCAG 2.2 AA failure, raw palette classes in reusable primitives, blatant AI-slop clichés, lazy/unsized LCP image, overflow/zoom breakage, layout-animating CSS/JS, broken reduced motion). **Never ship with an open P0.**
- **P1 (High-Craft Defect — Fix in Step 12):** Degrades visual craft, alignment, state completeness, typography (`tabular-nums`, tracking), `@container` modularity, or motion restraint. Fix before sign-off unless explicitly deferred by the requester.
- **P2 (Polish Refinement):** Micro-optical adjustments, copy tightening, or AAA stretch targets. Fix opportunistically or record cleanly.

### C. Dual Execution Protocol (Mode A vs Mode B)
- **Mode A (Browser-Assisted Visual Inspection):** Inspect live rendered views across `360px`, `768px`, `1280px`, `1440px`, and `1920px+` in both light and dark modes, at 200% zoom, with keyboard-only navigation, `prefers-reduced-motion: reduce`, and synthetic empty/loading/error/long-text states.
- **Mode B (Code/DOM Static Inspection — Browser-Unavailable Fallback):** When no browser environment is accessible, run `tsc --noEmit` + production build, execute static token/a11y/perf grep audits, verify JSX state matrices and CSS rules line by line, and **explicitly list residual visual checks** that still require live-browser confirmation. Never fabricate visual measurements.

### D. Step 12 Root-Cause Remediation Loop
1. Fix **every P0**, then **every P1**, at the shared CSS token, layout grid, or reusable component primitive level.
2. Re-run `tsc --noEmit`, production build, and affected checklist items in a **Post-Fix Verification Pass**.
3. Approve delivery only when zero P0 defects and zero unintended regressions remain.

---

## 4. Best Practices

1. **Squint in monochrome first:** Verify that size, weight, spacing, and hairline structure communicate hierarchy clearly before relying on accent color.
2. **Stress-test with ugly real data:** Audit long multi-word names, zero-result empty states, high-latency skeletons, failed API responses, and dense numeric rows—never idealized 3-word mocks.
3. **Trace symptoms to tokens:** If three cards suffer weak border contrast in dark mode, tune `--border` in the global stylesheet rather than adding local border overrides to each card.
4. **Preserve evidence and honesty:** Anchor every finding to exact file paths, selectors, or viewport measurements, and clearly mark Mode A vs Mode B scope.
5. **Re-audit after every fix:** Fixing a contrast token or sticky header height can cascade across sibling components; always run a full post-fix verification pass.

---

## 5. Anti-Patterns (Avoid → Instead)

| Avoid | Instead |
| :--- | :--- |
| Concluding a review with vague praise ("UI looks modern and clean!") | Produce an 8-axis scorecard with file-referenced P0/P1/P2 findings and concrete verification evidence. |
| Silencing layout overlap with `z-[9999]`, `-mt-3`, or `p-4!` hacks | Fix root causes in grid tracks, `scroll-padding-top`, stacking contexts, or semantic tokens. |
| Claiming "verified visually at 360px and 200% zoom" without browser access | Explicitly declare **Mode B (Static Code Inspection)** and list exact residual visual verification items. |
| Reviewing only desktop `1440px` happy-path states | Audit `360px` mobile, `200%` zoom, light + dark themes, keyboard-only flow, empty, loading, and error states. |
| Waving through `bg-slate-900`, `outline-none`, or `✨` icons as "minor" | Classify raw palette leaks, broken focus rings, and AI-slop clichés as P0/P1 and remediate in Step 12. |

---

## 6. Core Pattern / Code Example

Every review finding must connect **Evidence → Root Cause → Token/Component Fix → Verification**:

```markdown
### [P0-01] Raw Slate Palette Leak & Invisible Focus Indicator in Alert Row
- **Axis:** Color & Elevation Restraint / Accessibility Compliance
- **Location:** `src/components/AlertRow.tsx:42-56`
- **Observed:** Uses hardcoded `bg-slate-900 border-slate-700` and `focus:outline-none`,
  bypassing semantic tokens (breaks light mode) and removing keyboard focus visibility (WCAG 2.4.7).
- **Root-Cause Fix (`design-system` + `frontend-accessibility`):**
  Replace hardcoded utilities with semantic Tailwind v4 tokens and forced-colors-safe focus ring:
  `bg-card border-border text-card-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring`
- **Verification:** Re-checked light/dark contrast (>= 4.5:1 text, >= 3:1 ring) and `Tab` traversal.
```

See a complete, filled-in Visual Quality Review report with P0/P1/P2 findings, exact root-cause token/component remediations, and a Post-Fix Verification Pass in [`examples/review-report-template.md`](./examples/review-report-template.md).

---

## 7. Quality Requirements & Verification Steps

A Visual Quality Review (Steps 11–12 of [`WORKFLOW.md`](../../frontend/WORKFLOW.md)) is complete only when:

1. All **8 axes** in [`references/critique-rubric-and-ai-slop-audit.md`](./references/critique-rubric-and-ai-slop-audit.md) have been scored with concrete evidence.
2. The **AI-Slop Red-Flag Detector** confirms zero forbidden palette, layout, surface, typography, or motion clichés remain.
3. **Zero P0 findings** and **zero Hard Stop Conditions** from [`WORKFLOW.md`](../../frontend/WORKFLOW.md) remain open.
4. All **P1 findings** have been remediated at the token/component layer (or explicitly documented with owner sign-off).
5. `tsc --noEmit` (`strict: true`, zero `any`, zero `@ts-ignore`) and the production build (`npm run build`) pass cleanly after the final fix.
6. Execution mode (**Mode A** vs **Mode B**) and any residual live-browser verification items are stated explicitly in the final report.

---

## 8. Official Documentation References

- [SiteInspire — Enduring Editorial & Grid Benchmarks](https://www.siteinspire.com/)
- [Minimal Gallery — Reductive Discipline & Whitespace Benchmarks](https://minimal.gallery/)
- [Godly — Precision SaaS & Interactive Craft Benchmarks](https://godly.website/)
- [Awwwards — Creative Direction Ceiling](https://www.awwwards.com/)
- [shadcn/ui Documentation](https://ui.shadcn.com/docs)
- [W3C WCAG 2.2 Specification](https://www.w3.org/TR/WCAG22/)
- [web.dev — Core Web Vitals](https://web.dev/articles/vitals)
- [MDN Web Docs](https://developer.mozilla.org/)
- [Tailwind CSS v4 Documentation](https://tailwindcss.com/)
