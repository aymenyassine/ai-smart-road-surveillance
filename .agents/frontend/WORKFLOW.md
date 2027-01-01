# Frontend Agent Workflow (12-Step Delivery Protocol)

Every AI coding agent working on frontend architecture, pages, or UI components must execute this 12-step workflow in order. For small scoped tasks (e.g., fixing a single button or optimizing an image), compress earlier discovery steps into a fast audit—**never skip Step 0 (Codebase Inspection), Step 10 (a11y/Perf), or Step 11–12 (Visual Review & Fixes).**

---

## Step 0 — Mandatory Pre-Flight: Inspect the Existing Codebase

Before designing, installing packages, or writing a single line of code:

1. **Inspect `package.json`, build config, and CSS entrypoints:**
   - Identify framework & router (Next.js App Router vs Pages Router vs Vite + React Router).
   - Check exact versions of React (`19.x` vs `18.x`), Tailwind CSS (`v4` CSS-first `@theme` vs `v3` `tailwind.config.*`), TypeScript (`strict` mode), animation libraries (`motion` vs `gsap`), and icon sets (`lucide-react`, `@tabler/icons-react`).
   - Never install duplicate overlapping libraries (e.g., never add `framer-motion` when `motion` exists; never add GSAP when CSS or Motion suffices).
2. **Audit existing tokens, primitives, and patterns:**
   - Inspect global stylesheets (`index.css` / `globals.css`), `components.json`, `components/ui/`, hooks, and API clients.
   - Preserve existing architectural conventions (typed API layers, state management, auth flows, folder structure).
3. **Non-Destructive Evolution Rule:**
   - **Never rewrite existing architecture unnecessarily.** Extend existing token ramps, reuse established primitives, and refactor incrementally only where justified by the task.

---

## The 12-Step Execution Sequence

| Step | Phase | Required Actions | Primary Skill(s) to Load | Exit Artifact / Gate |
| :---: | :--- | :--- | :--- | :--- |
| **1** | **Understand Product & Business Requirements** | Clarify domain, core user jobs-to-be-done (JTBD), real data constraints, operational criticality, and success metrics. Reject vague lorem-ipsum framing. | [`ui-ux-engineering`](../skills/ui-ux-engineering/SKILL.md) | Written scope, core workflows, and real content/data model |
| **2** | **Analyze Target Audience** | Define user expertise (daily power operator vs casual shopper vs executive buyer), device/environment context (desktop multi-monitor, bright outdoor tablet, mobile thumb), and cognitive load constraints. | [`ui-ux-engineering`](../skills/ui-ux-engineering/SKILL.md) · [`responsive-design`](../skills/responsive-design/SKILL.md) | Density tier (High / Medium / Editorial), interaction cadence, device priority |
| **3** | **Research Relevant Design References** | Identify 2–4 domain-appropriate references across SiteInspire, Minimal Gallery, Godly, or Awwwards (e.g., Linear/Vercel for dev/ops SaaS; Aesop/Tekla for editorial retail; Anduril/Stripe for industrial/B2B). Extract structural traits—never clone templates. | [`frontend-design`](../skills/frontend-design/SKILL.md) · [`RESEARCH.md`](./RESEARCH.md) | Reference traits list (type voice, grid geometry, surface logic, motion tempo) |
| **4** | **Define the Visual Direction** | Commit to a crisp art direction brief: visual thesis, typography pairing/optical split, neutral temperature (warm vs cool), single scarce accent color, surface elevation model, and explicit list of clichés to reject. | [`frontend-design`](../skills/frontend-design/SKILL.md) | Concrete Visual Direction Brief (domain-specific, zero AI slop) |
| **5** | **Establish Design Tokens** | Define or extend two-tier OKLCH tokens in CSS (`:root`, `.dark`, `@theme inline`): surfaces, ink hierarchy, hairlines, semantic status, fluid `clamp()` type scale, spacing rhythm, radii, and elevation highlights. | [`design-system`](../skills/design-system/SKILL.md) | Tokenized stylesheet (`globals.css`/`index.css`) with zero hardcoded hex in UI |
| **6** | **Build the Page Structure** | Construct semantic HTML landmarks (`header`, `nav`, `main`, `aside`, `footer`) and structural grids (12-col Swiss grid, CSS `subgrid`, asymmetric splits, fixed `100dvh` workspace shell, or sticky storytelling tracks). | [`modern-layouts`](../skills/modern-layouts/SKILL.md) · [`frontend-accessibility`](../skills/frontend-accessibility/SKILL.md) | Semantic layout skeleton with clear visual hierarchy before styling details |
| **7** | **Implement Reusable Components** | Build composable compound primitives using shadcn/ui ownership (`@base-ui/react` `render` or `radix-ui` `asChild`), `cva` + `cn()`, `data-slot`, controlled/uncontrolled state, and all UI states (idle, hover, focus, loading, empty, error, optimistic). Audit any 3rd-party snippets before adoption. | [`premium-components`](../skills/premium-components/SKILL.md) · [`ui-ux-engineering`](../skills/ui-ux-engineering/SKILL.md) | Strict TypeScript, token-styled, keyboard-operable reusable components |
| **8** | **Add Interactions & Animations** | Follow the Motion Escalation Ladder (Tier 0 CSS → Tier 1 Motion → Tier 2 GSAP → Tier 3 Three.js). Animate compositor-only properties (`transform`, `opacity`), calibrate domain tempo, and enforce `prefers-reduced-motion`. | [`advanced-animations`](../skills/advanced-animations/SKILL.md) | Purposeful 60/120fps micro-interactions and reduced-motion fallbacks |
| **9** | **Implement Responsive Behavior** | Apply fluid `clamp()` typography, CSS `@container` queries for modular cards/panels, responsive table/nav adaptations, `dvh` safe-area handling, and ≥ 44×44px touch ergonomics on coarse pointers. | [`responsive-design`](../skills/responsive-design/SKILL.md) | Zero horizontal overflow or broken density from `360px` to `2560px+` |
| **10** | **Test Accessibility & Performance** | Verify WCAG 2.2 AA (4.5:1 / 3:1 contrast, `:focus-visible`, unobscured focus, full keyboard operability, screen-reader landmarks/ARIA, ≥ 24px min targets) and Core Web Vitals (`LCP ≤ 2.5s`, `INP ≤ 200ms`, `CLS ≤ 0.1`, zero Long Tasks, lean bundle). Run `tsc` + production build. | [`frontend-accessibility`](../skills/frontend-accessibility/SKILL.md) · [`frontend-performance`](../skills/frontend-performance/SKILL.md) | Passing typecheck/build + verified a11y & performance audit |
| **11** | **Run Visual Quality Reviews** | Execute a ruthless critique against the Visual Direction Brief and AI-Slop Anti-Pattern Detector: check optical alignment, whitespace ratio, typography scale/tracking/tabular numerals, border/elevation restraint, and cross-page consistency. | [`visual-quality-review`](../skills/visual-quality-review/SKILL.md) · [`CHECKLISTS.md`](./CHECKLISTS.md) | Prioritized list of visual, typographic, and interaction defects (P0/P1/P2) |
| **12** | **Fix Visual Inconsistencies** | Remediate every P0 and P1 finding cleanly at the token or component level (never patch symptoms with arbitrary magic `z-index` or `!important` hacks), then re-verify build, responsive bounds, and visual polish. | [`visual-quality-review`](../skills/visual-quality-review/SKILL.md) + targeted skill | Clean verified deliverable ready for review |

---

## Fast-Track Profiles by Task Type

| Task Type | Minimum Required Steps | Mandatory Skills |
| :--- | :--- | :--- |
| **New Page / Full Redesign** | Full Steps 0 → 12 | `frontend-design` + `design-system` + `modern-layouts` + `responsive-design` + `frontend-accessibility` + `frontend-performance` + `visual-quality-review` |
| **New Reusable Component** | Steps 0, 5, 7, 8, 9, 10, 11, 12 | `design-system` + `premium-components` + `frontend-accessibility` + `visual-quality-review` |
| **Interactive Motion / 3D Feature** | Steps 0, 4, 8, 10, 11, 12 | `advanced-animations` + `frontend-performance` + `frontend-accessibility` + `visual-quality-review` |
| **UI Polish / Visual Bugfix** | Steps 0, 11, 12 (+ relevant fix skill) | `visual-quality-review` + domain skill (`modern-layouts` / `design-system` / `responsive-design`) |
| **Performance or a11y Remediation** | Steps 0, 10, 11, 12 | `frontend-performance` and/or `frontend-accessibility` + `visual-quality-review` |

---

## Hard Stop Conditions (Never Ship When True)

An agent must **not** declare frontend work complete if any of the following hold:
- TypeScript compilation (`tsc`) or production build fails, or `any` / `@ts-ignore` was introduced.
- Hardcoded hex/RGB/raw palette utility classes bypass semantic design tokens in reusable components.
- The interface exhibits generic AI clichés (unjustified purple-blue gradients, uniform rounded icon cards, heavy dark drop shadows, decorative sparkle icons).
- Keyboard-only navigation traps focus, loses focus on modal close, or hides focus rings.
- Animations run on layout-triggering properties (`width`, `height`, `top`, `left`) or ignore `prefers-reduced-motion`.
- LCP hero images lack explicit dimensions or carry `loading="lazy"`.
