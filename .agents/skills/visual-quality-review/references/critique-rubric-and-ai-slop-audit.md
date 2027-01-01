# 8-Axis Visual & Engineering Critique Rubric & AI-Slop Audit

Deep evaluation framework supporting [`visual-quality-review/SKILL.md`](../SKILL.md), [`GUIDELINES.md`](../../../frontend/GUIDELINES.md), and [`CHECKLISTS.md`](../../../frontend/CHECKLISTS.md).

---

## 1. The 8-Axis Critique Rubric

Score each axis from **0 to 3** during Step 11. Any score of **0** triggers an automatic **P0** blocker; any score of **1** generates **P1** remediation findings.

| Score | Meaning | Gate Impact |
| :---: | :--- | :--- |
| **0** | **Fail / Blocker** — Violates a Hard Stop Condition, WCAG 2.2 AA floor, or blatant AI-slop cliché | Automatic **P0** — Hard stop |
| **1** | **Needs Work** — Functional but visibly rough, inconsistent, or missing core craft details | **P1** — Fix during Step 12 |
| **2** | **Production Craft** — Cohesive, accessible, performant, and domain-authentic | **Pass** (optional P2 polish) |
| **3** | **Reference Benchmark** — Studio-grade optical precision, typographic restraint, and fluid responsiveness | **Pass** (exemplar) |

### Axis Breakdown & Observable Signals

| # | Axis | What Passes (Score 2–3) | What Fails (Score 0–1) |
| :-: | :--- | :--- | :--- |
| **1** | **Art Direction & Domain Fit** | Grid density, color temperature, typography voice, and pacing unmistakably fit the domain (e.g., dense `100dvh` ops workspace vs airy editorial showcase); honors **90/8/2** surface-to-accent ratio. | Looks like an interchangeable SaaS template; marketing hero banner inside an authenticated tool; competing saturated accents; AI-slop clichés. |
| **2** | **Typography & Hierarchy** | Clear display-to-body contrast; fluid `clamp(rem + vw)` headings; tight display tracking (`-0.02em` to `-0.04em`) and leading (`0.98–1.15`); `text-wrap: balance`/`pretty`; `55–72ch` prose measure; mandatory `tabular-nums` on every KPI, price, table column, and timestamp. | Flat uniform scale; `0` tracking on oversized headings; pure `vw` text breaking zoom; jittering proportional numerals in metrics/tables; inconsistent font weights. |
| **3** | **Color & Elevation Restraint** | Two-tier OKLCH semantic tokens (`bg-card`, `border-border`, `text-muted-foreground`); shadowless depth via OKLCH lightness steps + 1px hairlines + top bezel highlights; full light/dark parity. | Hardcoded hex/RGB or raw palette classes (`bg-slate-900`, `text-gray-400`); heavy `shadow-2xl` on dark UI; gratuitous `backdrop-blur-xl` over neon blobs; broken dark or light mode. |
| **4** | **Layout & Optical Alignment** | Gestalt proximity (`inner-padding < sibling-gap < section-gap`); aligned sibling baselines/footers (CSS `subgrid`); clean optical centering of icons and text; disciplined negative space and truncation. | Cramped outer margins looser than inner padding; ragged misaligned card footers; misaligned icon baselines; arbitrary magic margins or `z-[9999]` patches. |
| **5** | **Interactive State Completeness** | Deliberate styling for all **8 states**: default, hover, active, `focus-visible`, disabled, loading (dimension-matched skeleton or optimistic), empty (actionable next step), and error (clear recovery). | Missing loading/empty/error states; unstyled disabled controls; buttons shifting layout when entering pending states; hover-only controls unreachable on touch. |
| **6** | **Responsive & Zoom Survival** | Zero horizontal overflow across `360px`–`2560px+`; clean **200% zoom** and `320px` reflow; `@container` queries on modular cards/sidebars; `100dvh` + `safe-area-inset-*`; dense tables adapt cleanly; ≥ 44×44px touch targets on coarse pointers. | Horizontal scrollbars on mobile or 200% zoom; clipped labels in fixed-height pills; desktop-only tables overflowing narrow viewports; brittle viewport breakpoints breaking sidebar cards. |
| **7** | **Motion & Performance Hygiene** | Lightest motion tier selected; compositor-only (`transform`, `opacity`, `clip-path`); domain-calibrated tempo; LCP `loading="eager"` + `fetchpriority="high"` + explicit `width`/`height`; CLS ≤ 0.1; INP ≤ 200ms; no per-frame `setState`. | Layout-animating `width`/`height`/`top`/`left`; heavy JS motion/3D imported eagerly; `loading="lazy"` or missing dimensions on hero media; synchronous > 50ms handlers; `unload` listeners. |
| **8** | **Accessibility Compliance** | Passes WCAG 2.2 AA: ≥ 4.5:1 text / ≥ 3:1 large & UI contrast; native landmarks + logical headings; full keyboard parity; unobscured `:focus-visible` (`outline-hidden` + `ring-2` + `scroll-padding-top`); ≥ 24×24px min targets; drag alternatives; form/live-region semantics; safe `prefers-reduced-motion`. | `<div onClick>`, `outline-none` without replacement ring, `role="menu"` on site nav, un-restored dialog focus, obscured focus under sticky headers, elements stuck at `opacity: 0` under reduced motion. |

---

## 2. AI-Slop Red-Flag Detector & Exact Replacement Remedies

Flag any occurrence below during Step 11 and apply the concrete replacement in Step 12:

| Red Flag (AI Cliché) | Default Severity | Exact Engineering Replacement |
| :--- | :---: | :--- |
| Purple/indigo-to-cyan gradient headers, buttons, or glowing ambient dark-mode radial blobs | **P0** | Replace with calm domain-tinted OKLCH neutrals (`--background`, `--card`, `--muted`) and a single scarce ≤ 2% semantic `--primary` accent. |
| **"Card Grid of Despair"** — monotonous 3-column `rounded-2xl` cards with centered tinted-circle icon, bold title, and 2 lines of muted prose | **P0** | Replace with domain-appropriate geometry: exposed 1px Swiss hairline index, asymmetric focal split (`7/5` or `8/4`), dense tabular ledger, or hierarchically weighted bento grid. |
| Gratuitous `backdrop-blur-xl` glassmorphism over gradient blobs or heavy black `shadow-2xl` on dark surfaces | **P1** | Use shadowless elevation: OKLCH surface lightness steps + `border border-border` 1px hairline + subtle directional top bezel inset highlight. |
| Raw palette leaks (`bg-slate-900`, `text-gray-400`, `#0f172a`) inside reusable components | **P0** | Bind strictly to `@theme inline` semantic tokens (`bg-card`, `text-muted-foreground`, `border-border`, `bg-background`). |
| Decorative sparkle (`✨`) icons, glowing `BorderBeam` borders on every card, or fabricated vanity metrics (`99.9%`, `10x`) | **P1** | Use purposeful domain iconography (`stroke="currentColor"`), reserve accent highlights for the single active/primary focus, and render authentic domain data. |
| Marketing hero banner ("Supercharge your workflow!") inside an authenticated operational workspace | **P0** | Open directly into the `100dvh` workspace shell with immediate operational context, primary queue/metrics, and keyboard entry points. |
| Uniform slow fade-up scroll reveals on every block, floating particles, or scroll-jacking on utility screens | **P1** | Remove decorative ambient loops; calibrate purposeful state transitions to domain tempo (100–180ms for SaaS/ops, 300–500ms for editorial) and honor `prefers-reduced-motion`. |
| Proportional (jittering) digits in tables, clocks, counters, or KPIs; flat `0` tracking on display headlines | **P1** | Apply `tabular-nums` (`font-variant-numeric: tabular-nums`) to every metric/column and inverse tracking/leading (`tracking-tight`, `leading-[1.05]`, `text-wrap: balance`) on display titles. |

---

## 3. P0 / P1 / P2 Severity Classification

| Severity | Definition | Required Action Before Completion |
| :---: | :--- | :--- |
| **P0 — Release Blocker** | Breaks compilation/strict TypeScript (`any`/`@ts-ignore`), violates WCAG 2.2 AA, breaches Core Web Vitals hard rules (lazy/unsized LCP, layout-animating loops, broken reduced motion), leaks hardcoded colors in reusable UI, causes mobile/200%-zoom overflow, or exhibits blatant AI-slop clichés. | **Hard Stop.** Must be fixed at root cause and re-verified before delivery. |
| **P1 — High-Craft Defect** | Breaks optical alignment, spacing rhythm, typographic rigor (`tabular-nums`, tracking, measure), interactive state completeness (missing empty/loading/error), `@container` responsiveness, or elevation/motion discipline. | **Fix in Step 12** unless explicitly scoped out with documented rationale. |
| **P2 — Polish Refinement** | Subtle optical tweaks (1–2px icon alignment, micro-copy tightening, easing refinement, AAA stretch enhancements like 44×44px on secondary desktop buttons). | Fix opportunistically or record in the backlog section of the report. |

---

## 4. Dual Execution Protocols

### Protocol A — Browser-Assisted Visual Inspection (Preferred When Available)
Execute in order and record exact evidence:
1. **Viewport & Theme Matrix:** Capture and inspect `360×800`, `390×844`, `768×1024`, `1280×800`, `1440×900`, and `1920×1080` across both **Light** and **Dark** themes. Check horizontal scroll width (`document.documentElement.scrollWidth <= window.innerWidth`).
2. **Grayscale Hierarchy & Contrast Check:** Temporarily desaturate the viewport (`filter: grayscale(1)`) to confirm typography and spacing carry hierarchy without color; verify computed contrast ratios (`≥ 4.5:1` text, `≥ 3:1` UI/focus).
3. **200% Browser Zoom & `320px` Reflow:** Zoom to 200% and verify zero overlapping labels, clipped badges, or horizontal scrolling.
4. **Keyboard-Only Journey:** Unplug pointer interaction; traverse every interactive path via `Tab`, `Shift+Tab`, `Enter`, `Space`, Arrow keys, and `Escape`. Verify focus rings remain unobstructed behind sticky headers/footers and modals restore focus to their trigger.
5. **State Stress Pass:** Trigger or mock **empty**, **loading/slow network**, **API error**, **disabled**, and **2× verbose text** states.
6. **Preference Emulation:** Enable `prefers-reduced-motion: reduce` (confirm zero invisible elements) and `forced-colors: active` (confirm visible focus outlines and button boundaries).
7. **Runtime Perf Spot-Check:** Inspect DevTools Performance/Network for LCP image priority (`fetchpriority="high"`), CLS layout-shift overlays, LoAF blocking frames > 50ms, and `bfcache` eligibility.

### Protocol B — Code & DOM Static Inspection (When Browser Access Is Unavailable)
Never guess or fabricate rendered measurements. Run this deterministic static audit and explicitly flag residual live-browser checks:

1. **Compiler & Build Gate:**
   - Run `tsc --noEmit` (confirm `strict: true`, zero `any`, zero `@ts-ignore`).
   - Run production build (`npm run build`) and inspect emitted chunk weights.
2. **Automated Source Grep Audit** (check every touched file):
   - **Token leaks:** Search for hex colors (`#[0-9a-fA-F]{3,8}`), `rgb(`, `hsl(`, or raw Tailwind scales (`(bg|text|border|ring)-(slate|gray|zinc|neutral|stone|indigo|purple|blue|cyan)-[0-9]`) inside UI components.
   - **Tailwind v4 hygiene:** Check for unlayered resets outside `@layer base`, `outline-none` without `outline-hidden`, bare `ring` instead of `ring-2`/`ring-3`, bare `border` missing `border-border`, or legacy `tailwindcss-animate`.
   - **Accessibility markers:** Search for `<div onClick`, `<span onClick`, `role="menu"` inside `<nav>`, `tabIndex={[1-9]}` (positive tabindex), `<img` missing `alt`, `<dialog` missing `aria-labelledby`, and `scroll-padding-top` presence when `sticky top-0` exists.
   - **Typography & numerals:** Check numeric/KPI/table/timestamp cells for `tabular-nums`, headings for `text-balance` + tight tracking, and fluid `clamp()` expressions to ensure `rem` is always combined with `vw`/`cqi`.
   - **Performance & motion markers:** Search for `loading="lazy"` or `sizes="auto"` on hero images, missing `width`/`height` on `<img>`, layout-animating properties (`transition-all`, `animate` on `width|height|top|left`), `window.addEventListener("unload"`, `setState` inside `scroll`/`mousemove`, and presence of `motion-reduce:` / `reducedMotion="user"` / `gsap.matchMedia()`.
3. **JSX State Matrix Review:** Confirm every data-driven view explicitly handles `isLoading`, `isError`, empty array/null data, and pending mutation states.
4. **Residual Verification Disclosure:** List clearly in the report which checks passed statically and which purely visual checks (exact optical spacing, contrast over dynamic photography, real-device touch comfort, rendered animation feel) remain pending live-browser review.
