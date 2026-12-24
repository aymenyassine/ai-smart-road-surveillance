# Frontend Engineering Skills Library

A modular, reusable library of **10 Frontend Engineering Skills** and shared standards built for AI coding agents operating in Antigravity and `SKILL.md`-compatible environments.

The library synthesizes verified modern web engineering standards (`web.dev`, `MDN`, `React 19`, `Tailwind CSS v4`), high-craft design systems (`shadcn/ui`, `Base UI`, `Radix UI`, `Aceternity UI`, `Magic UI`, `21st.dev`), physics-driven motion/graphics (`Motion`, `GSAP`, `Three.js`), and art direction studied across `Awwwards`, `Godly`, `Minimal Gallery`, and `SiteInspire`.

Its primary directive is uncompromising: **never produce generic AI-generated interfaces.** Every interface must reflect deliberate art direction tailored to its business domain, semantic OKLCH tokens, typographic rigor, WCAG 2.2 AA accessibility, and Core Web Vitals performance.

---

## Directory Architecture

```text
.agents/
├── frontend/                           # Shared orchestration docs & standards
│   ├── README.md                       # Library index & Skill Routing Matrix (this file)
│   ├── WORKFLOW.md                     # Mandatory 12-Step Frontend Agent Workflow
│   ├── GUIDELINES.md                   # Shared tech stack, invariants & Anti-AI-Slop Manifesto
│   ├── RESEARCH.md                     # Synthesized research across all 15 reference sources
│   └── CHECKLISTS.md                   # Master Design, a11y, Perf & Visual QA checklists
└── skills/                             # Auto-discovered Antigravity skills (Progressive Disclosure)
    ├── frontend-design/                # 01. Art direction, visual identity, typography & color craft
    ├── ui-ux-engineering/              # 02. IA, user flows, interaction states & cognitive ergonomics
    ├── design-system/                  # 03. OKLCH tokens, Tailwind v4 @theme, theming & governance
    ├── modern-layouts/                 # 04. Swiss grids, CSS subgrid, asymmetric & sticky compositions
    ├── advanced-animations/            # 05. CSS/Motion/GSAP/Three.js escalation & 60/120fps physics
    ├── responsive-design/              # 06. Fluid scales, container queries & mobile/touch ergonomics
    ├── premium-components/             # 07. shadcn/ui, Base UI/Radix, CVA, slots & 3rd-party audits
    ├── frontend-accessibility/         # 08. Semantic HTML, WAI-ARIA APG, keyboard & WCAG 2.2 AA
    ├── frontend-performance/           # 09. Core Web Vitals (LCP/INP/CLS), bundling & rendering perf
    └── visual-quality-review/          # 10. Critique protocol, AI-slop detection & polish remediation
```

Each skill folder follows the Antigravity progressive disclosure layout:
- `SKILL.md` — YAML frontmatter (`name`, third-person trigger `description`), concise procedural guidelines, best practices, anti-patterns, inline code pattern, quality gates, verification steps, and official docs.
- `references/` — Deep reference specifications, decision matrices, and domain checklists (loaded on demand).
- `examples/` — Production-grade, strict TypeScript (`.tsx`/`.ts`) and modern CSS (`.css`) reference implementations.

---

## Skill Routing Matrix (When to Load Which Skill)

Agents should load **only the skills relevant to the current workflow phase** (Progressive Disclosure) rather than dumping all 10 skills into context simultaneously.

| Skill | Primary Responsibility | Load When... | Key Downstream Handoffs |
| :--- | :--- | :--- | :--- |
| **[`frontend-design`](../skills/frontend-design/SKILL.md)** | Art direction, domain identity, editorial typography, OKLCH color mood, visual hierarchy | Starting a new page/feature, redesigning a UI, choosing fonts/palettes, or fixing generic/flat aesthetics | `design-system`, `modern-layouts`, `visual-quality-review` |
| **[`ui-ux-engineering`](../skills/ui-ux-engineering/SKILL.md)** | Information architecture, navigation models, task flows, forms, empty/loading/error/optimistic states | Designing user journeys, dashboards, data workflows, forms, navigation shells, or feedback loops | `premium-components`, `frontend-accessibility` |
| **[`design-system`](../skills/design-system/SKILL.md)** | Semantic OKLCH token tiers, Tailwind v4 `@theme inline`, elevation, typography & radius scales, theming | Defining/extending CSS variables, configuring Tailwind v4 themes, light/dark modes, or eliminating hardcoded colors | `premium-components`, `modern-layouts`, `responsive-design` |
| **[`modern-layouts`](../skills/modern-layouts/SKILL.md)** | Swiss 12-col grids, CSS `subgrid`, broken grids, asymmetric splits, sticky storytelling, app shells | Structuring page architecture, grids, split views, dashboards, or breaking monotonous card-grid templates | `responsive-design`, `frontend-design` |
| **[`advanced-animations`](../skills/advanced-animations/SKILL.md)** | Tiered motion architecture (CSS → Motion → GSAP → Three.js), 60/120fps compositing, reduced-motion | Adding micro-interactions, shared-element transitions, scroll choreography, SVG/text motion, or 3D canvases | `frontend-performance`, `frontend-accessibility` |
| **[`responsive-design`](../skills/responsive-design/SKILL.md)** | Fluid `clamp()` scales, `@container` queries, touch targets, responsive tables/navs, viewport units (`dvh`) | Adapting layouts across phone/tablet/desktop/ultrawide or building container-aware reusable modules | `modern-layouts`, `frontend-accessibility` |
| **[`premium-components`](../skills/premium-components/SKILL.md)** | shadcn/ui ownership, Base UI (`render`) / Radix (`asChild`), CVA + `cn()`, `data-slot`, 3rd-party registry audits | Building reusable UI primitives, compound components, or evaluating Aceternity/Magic UI/21st.dev snippets | `design-system`, `frontend-accessibility`, `advanced-animations` |
| **[`frontend-accessibility`](../skills/frontend-accessibility/SKILL.md)** | Semantic landmarks, WAI-ARIA APG widgets, focus management, keyboard contracts, WCAG 2.2 AA compliance | Implementing interactive widgets, dialogs, forms, tables, live regions, or auditing a11y compliance | `visual-quality-review`, `premium-components` |
| **[`frontend-performance`](../skills/frontend-performance/SKILL.md)** | Core Web Vitals (`LCP ≤ 2.5s`, `INP ≤ 200ms`, `CLS ≤ 0.1`), fonts, images, `scheduler.yield()`, splitting, `bfcache` | Optimizing page speed, media/font loading, React rendering, bundle size, or animation frame rates | `advanced-animations`, `visual-quality-review` |
| **[`visual-quality-review`](../skills/visual-quality-review/SKILL.md)** | Structured aesthetic & engineering audit, AI-slop detection, spacing/alignment/contrast critique, polish loop | Reviewing any completed UI before handoff, diagnosing visual bugs, or elevating a draft to production craft | Loops back to targeted skills to fix defects |

---

## Quick Start for Frontend Agents

1. **Read [`WORKFLOW.md`](./WORKFLOW.md)** to follow the mandatory 12-step delivery sequence (starting with inspecting the existing codebase).
2. **Respect [`GUIDELINES.md`](./GUIDELINES.md)** for shared technical invariants (zero contradictions across all 10 skills).
3. **Load individual `SKILL.md` files** on demand as you move through discovery, tokens, layout, components, motion, responsiveness, a11y/perf, and final visual review.
4. **Gate completion** against [`CHECKLISTS.md`](./CHECKLISTS.md) and [`visual-quality-review`](../skills/visual-quality-review/SKILL.md).

---

## Architecture Decisions & Known Limitations

- **Discovery Location:** Skills live in `.agents/skills/<name>/SKILL.md` to match Antigravity's native workspace skill discovery rules, while shared cross-cutting docs live in `.agents/frontend/` so non-skill directories never pollute the `skills/` scanner.
- **Framework Portability:** Examples prioritize React 19, TypeScript (`strict: true`, zero `any`), Tailwind CSS v4, shadcn/ui, Motion, and GSAP while explicitly keeping shared components portable across both Next.js (App Router RSC) and Vite/SPA codebases (no hard coupling to `next/image` or `next/link` in shared UI primitives).
- **Research Methodology Limitation:** Interactive headless browser automation was unavailable during research compilation; all 15 target sources were analyzed via direct URL retrieval and live web search across current official documentation, registries, and design showcases (verified late 2026). Visual review steps in `visual-quality-review` document both browser-assisted and code/DOM-inspection workflows so agents can operate in either environment.
- **Git Tracking Note:** If your host repository's `.gitignore` contains a blanket `*.md` rule (as in some monorepos), add `!.agents/**` before committing this library to version control.
