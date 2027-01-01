---
name: frontend-design
description: >-
  Defines domain-authentic art direction, visual identity, editorial typography,
  OKLCH color mood, shadowless surface elevation, and anti-AI-slop visual craft.
  Load when starting a new page or feature, redesigning an interface, selecting
  font pairings or color temperature, writing a Visual Direction Brief (Steps 3-4
  of WORKFLOW.md), or eliminating generic AI-generated aesthetics.
---

# Frontend Design — Art Direction & Visual Craft

## 1. Purpose & Responsibilities

`frontend-design` establishes the **visual thesis** of an interface before a single design token or layout grid is written. Its job is to ensure every product looks unmistakably crafted for its real business domain rather than averaged out from generic SaaS marketing templates.

Core responsibilities:
- Translate product requirements and target-audience density into a concrete **Visual Direction Brief** (Steps 3–4 of [`WORKFLOW.md`](../../frontend/WORKFLOW.md)).
- Select domain-authentic reference traits across curated benchmarks (`Awwwards`, `Godly`, `Minimal Gallery`, `SiteInspire`) without cloning templates.
- Establish typographic voice: foundry pairings, optical-size (`opsz`) splits, Utopia fluid `clamp()` scales, inverse tracking/leading curves, and `tabular-nums` discipline.
- Calibrate neutral color temperature in OKLCH, validate hierarchy in monochrome first, enforce the **90/8/2 accent scarcity ratio**, and design shadowless surface elevation.
- Reject AI-slop clichés enforced by [`GUIDELINES.md`](../../frontend/GUIDELINES.md).

---

## 2. When to Use (and When to Hand Off to Sibling Skills)

**Load this skill when:**
- Starting a new product surface, landing page, application workspace, or visual redesign.
- Defining typography, color temperature, visual hierarchy, density tone, or surface elevation.
- Diagnosing why an existing UI feels flat, generic, "AI-generated," or misaligned with its domain.

**Hand off to sibling skills once the Visual Direction Brief is locked:**
- **Information architecture, user flows & interaction states** → [`ui-ux-engineering`](../ui-ux-engineering/SKILL.md)
- **Two-tier OKLCH CSS tokens & Tailwind v4 `@theme inline` implementation** → [`design-system`](../design-system/SKILL.md)
- **Swiss 12-column grids, `subgrid`, asymmetric splits & workspace shells** → [`modern-layouts`](../modern-layouts/SKILL.md)
- **Fluid container queries, breakpoints & mobile touch ergonomics** → [`responsive-design`](../responsive-design/SKILL.md)
- **Tiered CSS / Motion / GSAP / Three.js choreography** → [`advanced-animations`](../advanced-animations/SKILL.md)
- **Structured aesthetic critique & AI-slop remediation** → [`visual-quality-review`](../visual-quality-review/SKILL.md)

---

## 3. Detailed Implementation Guidelines

### Step A — Extract Structural Reference Traits (Never Clone)
Select 2–4 domain-appropriate references from curated design benchmarks (`SiteInspire` for Swiss/editorial rigor, `Minimal Gallery` for reductive calm, `Godly` for precision SaaS/dev-tools, `Awwwards` for narrative craft ceiling). Record only **structural traits**: grid cadence, neutral temperature, type contrast, motion tempo, and navigation archetype. Consult [`references/art-direction-matrix.md`](./references/art-direction-matrix.md) for the complete 4-domain matrix (SaaS Dashboard, Editorial E-Commerce, Industrial B2B, Creative Studio Portfolio).

### Step B — Author a Concrete Visual Direction Brief
Before writing CSS or JSX, lock a brief containing six explicit decisions (see two full contrasting examples in [`examples/art-direction-brief.md`](./examples/art-direction-brief.md)):
1. **Visual Thesis:** One sentence stating the domain's physical or editorial metaphor (e.g., *aviation instrumentation on anodized graphite* vs *museum exhibition catalogue on warm limestone paper*).
2. **Grid & Density Tier:** Fixed `100dvh` high-density shell vs scrolling asymmetric editorial spread vs exposed 1px Swiss hairline matrix.
3. **Typography Pairing:** Display voice, UI/body workhorse, and technical monospace role (indices, coordinates, KPIs, shortcuts).
4. **Neutral Temperature & 90/8/2 Palette:** Warm stone (`H ~65–85°`) vs cool graphite (`H ~245–265°`), single scarce primary accent (`≤2%` area), plus strict semantic status hues.
5. **Elevation Model:** OKLCH lightness steps + 1px translucent hairlines + directional `inset 0 1px 0` top-edge bezel highlights.
6. **Rejected Clichés:** Explicit list of domain-inappropriate tropes banned for this build.

### Step C — Architect Typography as Primary Structure
- **Optical & Role Separation:** Pair a refined neo-grotesque workhorse (`Geist`, `Inter`/`Inter Display`, `PP Neue Montreal`, `Söhne`, `Suisse Int'l`, `ABC Diatype`) with either a high-contrast editorial serif (`Instrument Serif`, `PP Editorial New`, `Signifier`, `Tiempos`) for expressive domains or a sharp monospace (`Geist Mono`, `JetBrains Mono`, `IBM Plex Mono`) for telemetry/metadata.
- **Variable Optical Sizing:** Enable `font-optical-sizing: auto` so variable fonts tighten strokes and counters at display sizes while opening apertures at small UI sizes.
- **Fluid Scale & Inverse Curves:** Use Utopia-style `clamp(minRem, interceptRem + slopeVw, maxRem)` — **never pure `vw`** — so 200% browser zoom (WCAG 1.4.4) scales cleanly. Apply tight leading (`0.96–1.12`) and negative tracking (`-0.025em` to `-0.04em`) on display headings; relax to `1.5–1.65` leading and `0em` tracking on body copy; add positive tracking (`+0.06em` to `+0.12em`) on micro uppercase labels.
- **Line Measure & Numerals:** Constrain editorial paragraphs to `55–72ch`, apply `text-wrap: balance` to headings and `text-wrap: pretty` to body text, and enforce `font-variant-numeric: tabular-nums` on every KPI, price, timestamp, counter, and table column.

### Step D — Calibrate Perceptual Color & Shadowless Elevation
- **Monochrome-First Test:** Design and inspect visual hierarchy in grayscale first. If focal hierarchy collapses without brand accent colors, fix type scale, weight contrast, and spacing before re-introducing color.
- **Tinted Neutrals in OKLCH:** Avoid dead `#000000` or sterile `#808080`. Give neutrals micro-chroma (`C: 0.004–0.014`) aligned to your domain hue. Keep dark-mode canvases at `L: 0.13–0.16` and light-mode surfaces at `L: 0.975–0.99` to eliminate halation and glare.
- **90/8/2 Accent Scarcity:** Reserve ~90% of viewport area for quiet surfaces, ~8% for hairlines and muted metadata, and **≤2%** for the high-chroma accent (primary CTAs, active indicators) plus unambiguous semantic status colors.
- **Shadowless Elevation:** Build depth across 3–4 surface tiers using small OKLCH lightness increments (`+0.03` to `+0.05` in dark mode; crisp paper-over-canvas steps in light mode), `1px` `color-mix(in oklch, ...)` borders, and directional top-edge bezel highlights (`inset 0 1px 0 oklch(1 0 0 / 0.08)`).

---

## 4. Best Practices

- **Match motion tempo to physical weight:** Operational SaaS dashboards feel instantaneous (`100–180ms`, crisp ease-out); editorial e-commerce feels tactile and unhurried (`300–480ms`); never reuse marketing scroll-reveals inside daily utility workspaces.
- **Design with real domain data:** Stress-test layouts with genuine long labels, multi-digit tabular metrics, awkward ratios, and sparse/dense edge cases — never idealized lorem ipsum.
- **Treat whitespace as structural framing:** Enforce Gestalt proximity (`inner-padding < sibling-gap < section-gap`) so groupings are obvious without boxing every cluster in a rounded card.
- **Let photography or live telemetry carry emotion:** On visual/editorial surfaces, pull UI chrome back to hairlines and micro-metadata so imagery or live operational feeds command attention.
- **Document token handoffs cleanly:** Once visual decisions are made, map every surface, ink, hairline, and fluid type step directly into [`design-system`](../design-system/SKILL.md) CSS variables.

---

## 5. Anti-Patterns

| Avoid (AI-Slop Cliché) | Instead (High-Craft Practice) |
| :--- | :--- |
| Purple/indigo-to-cyan hero gradients and neon radial blobs on dark canvases | Tinted neutral OKLCH surfaces with a single scarce accent (`≤2%` area) chosen for domain authenticity |
| The "Card Grid of Despair" (repeated 3-col `rounded-2xl` cards with circle icon + bold title + 2 muted lines) | Asymmetric editorial splits (`5/7`), exposed 1px Swiss hairline grids, or master-detail rows suited to real content |
| Gratuitous `backdrop-blur-xl` glassmorphism and `shadow-2xl` dark drop shadows | Shadowless OKLCH lightness steps, 1px translucent hairlines, and directional top-edge `inset 0 1px 0` bezel highlights |
| Uniform `letter-spacing: 0` on 48px+ headings and proportional jittering digits in metrics | Inverse tracking/leading curves (`-0.03em` / `1.02` display → `0` / `1.55` body) and mandatory `tabular-nums` |
| Pure `vw` font sizing (`font-size: 4vw`) that breaks 200% browser zoom | Utopia fluid `clamp(minRem, interceptRem + slopeVw, maxRem)` preserving WCAG 1.4.4 zoom |
| Marketing hero banners and decorative sparkle (`✨`) icons inside authenticated dashboards | Direct-to-work `100dvh` workspace shells with real live status, actionable controls, and honest iconography |
| Copying an Awwwards agency showcase's theatrical scroll-jacking into a B2B utility app | Extracting structural discipline (grid alignment, typographic contrast) while keeping utility navigation instant |

---

## 6. Core Pattern / Code Example

A production-ready excerpt of Utopia fluid typography paired with inverse tracking/leading and shadowless OKLCH elevation (full stylesheet in [`examples/editorial-typography.css`](./examples/editorial-typography.css) and two complete briefs in [`examples/art-direction-brief.md`](./examples/art-direction-brief.md)):

```css
/* Excerpt — see ./examples/editorial-typography.css for the complete Tailwind v4 stylesheet */
:root {
  --type-display: clamp(2.25rem, 1.55rem + 3.2vw, 4.5rem);
  --type-body: clamp(0.9375rem, 0.9rem + 0.2vw, 1.0625rem);
}

@utility type-display {
  font-size: var(--type-display);
  font-optical-sizing: auto;
  line-height: 1.02;
  letter-spacing: -0.035em;
  text-wrap: balance;
}

@utility type-kpi {
  font-variant-numeric: tabular-nums lining-nums;
  letter-spacing: -0.02em;
}

@utility surface-raised {
  background-color: var(--card);
  border: 1px solid var(--border);
  box-shadow: inset 0 1px 0 0 var(--bezel-highlight);
}
```

---

## 7. Quality Requirements & Verification Steps

Before handing off to [`design-system`](../design-system/SKILL.md) or [`modern-layouts`](../modern-layouts/SKILL.md), verify against Section 1 of [`CHECKLISTS.md`](../../frontend/CHECKLISTS.md):

1. **Domain Authenticity Audit:** Cover the brand logo — can a reviewer still tell whether the screen belongs to an operational console, an editorial store, an industrial platform, or a creative studio?
2. **Monochrome Hierarchy Pass:** Temporarily desaturate the UI (`filter: grayscale(1)` in DevTools). Confirm primary focal points, section hierarchy, and CTA prominence remain clear.
3. **90/8/2 Budget Check:** Confirm quiet neutral surfaces and hairlines occupy ~98% of visual area and high-chroma accent appears exclusively on primary actions, active states, and semantic signals.
4. **Typographic Precision Pass:** Inspect computed styles on display headings (`letter-spacing < 0`, `line-height <= 1.15`, `text-wrap: balance`), body copy (`55–72ch`), and every numeric column/KPI (`tabular-nums`).
5. **Zoom & Surface Verification:** Zoom browser to 200% to confirm fluid `clamp()` typography scales properly (WCAG 1.4.4) and verify 1px borders and bezel highlights remain crisp in both light and dark modes (≥ 3:1 UI contrast, ≥ 4.5:1 body text).

---

## 8. Official Documentation References

- [Awwwards — Web Design Craft & Jury Benchmarks](https://www.awwwards.com/)
- [Godly — Curated Digital Product & Motion Showcase](https://godly.website/)
- [Minimal Gallery — Editorial Minimalism Curation](https://minimal.gallery/)
- [SiteInspire — 4-Axis Graphic Design & Editorial Web Index](https://www.siteinspire.com/)
- [Utopia — Fluid Responsive Type & Space Scale Calculator](https://utopia.fyi/)
- [MDN — `oklch()` Perceptual Color Function](https://developer.mozilla.org/en-US/docs/Web/CSS/color_value/oklch)
- [MDN — `font-optical-sizing`, `font-variant-numeric` & `text-wrap`](https://developer.mozilla.org/en-US/docs/Web/CSS/font-optical-sizing)
- [Tailwind CSS v4 — Theme Variables & Custom Utilities](https://tailwindcss.com/docs/theme)
