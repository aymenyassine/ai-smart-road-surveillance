# Art Direction Matrix, Typography & Anti-AI-Slop Reference

Deep reference specification for [`frontend-design`](../SKILL.md), grounded in curated design benchmarks (`Awwwards`, `Godly`, `Minimal Gallery`, `SiteInspire`), [Utopia](https://utopia.fyi/) fluid typography math, perceptual OKLCH color theory, and [`GUIDELINES.md`](../../../frontend/GUIDELINES.md).

---

## 1. Domain Art Direction Matrix

Identical functional building blocks (navigation, lists, filters, details, actions) must be expressed with starkly distinct architecture depending on the business domain:

| Art Direction Axis | SaaS / Ops Dashboard | Editorial E-Commerce | Corporate / Industrial B2B | Creative Studio Portfolio |
| :--- | :--- | :--- | :--- | :--- |
| **Benchmark Ethos** | *Godly* precision tools (`Linear`, `Vercel`, `Raycast`) | *Minimal Gallery* / *SiteInspire* retail (`Aesop`, `Tekla`, `Vitsoe`) | *SiteInspire* / *Godly* Swiss engineering (`Stripe`, `Anduril`, `Teenage Engineering`) | *Awwwards* / *SiteInspire* editorial monograph studios |
| **Viewport & Shell** | Fixed `100dvh` workspace shell; independent scrollable panes; zero marketing hero | Scrolling editorial spread; edge-to-edge photography plates (`4/5`, `3/4`); sticky purchase rail | Structured scrolling bands on exposed 12-col Swiss grid; crisp technical datasheet bands | Full-bleed viewport chapters, broken grid compositions, toggleable Index vs Grid view |
| **Density & Whitespace** | **High density** ("compression without ambiguity"): compact `32–40px` rows, `12–16px` panel gaps, `20–30%` breathing room | **Low / Editorial density**: generous `45–60%` negative space, `80–144px` section rhythm | **Medium-structured density**: `30–40%` negative space framed by `1px` exposed hairlines | **Dramatic contrast**: massive negative space punctuated by monumental full-bleed plates |
| **Typography Voice** | Neo-grotesque UI (`Geist`, `Inter`) + strict mono metadata (`Geist Mono`) | High-contrast Display Serif (`Instrument Serif`, `PP Editorial New`) + quiet Neo-grotesque (`PP Neue Montreal`) | Crisp Swiss grotesque (`Suisse Int'l`, `ABC Diatype`, `Inter Display`) + technical tabular mono | Expressive editorial serif or variable display grotesque (`Söhne`, `Display` optical cut) + minimal micro mono |
| **Body & Scale Ratio** | `13–14px` UI body (`1.45` leading); compact `1.2–1.25` modular ratio; small deliberate headings | `15–17px` body (`1.6` leading); dramatic `1.333–1.5` modular ratio; monumental display headlines | `14–16px` body (`1.55` leading); disciplined `1.25–1.333` ratio; tabular spec tables | Fluid `clamp()` hero `56–112px` against crisp `14–15px` caption/index metadata |
| **Neutral Temperature** | **Cool graphite / slate** (`H ~250–265°`, `C 0.006–0.012`) dark or crisp clinical light | **Warm travertine / linen / chalk** (`H ~65–85°`, `C 0.006–0.014`) predominantly light, deep espresso dark | **Stark paper white or anodized charcoal** (`H ~240°` or pure neutral `C ≤ 0.006`) | **Gallery chalk white or matte obsidian** (`C ≤ 0.008`) so portfolio artwork owns all chroma |
| **Accent Strategy (90/8/2)** | Single crisp signal accent (electric cobalt, emerald, or amber) + strict semantic severities | Muted architectural earth tone (terracotta, forest ink, burnished brass) strictly on primary purchase CTA | High-legibility technical signal (international orange, cobalt, or stark high-contrast monochrome inversion) | Near-monochrome chrome (`98%+` neutral); accent drawn exclusively from featured project photography |
| **Surface & Elevation** | 3-tier dark OKLCH steps (`L 0.13 → 0.165 → 0.205`) + `1px` hairlines + top bezel highlight | Flat matte paper canvas + hairline dividers + photography shadows; minimal rounded corners (`0–6px`) | Exposed `1px` structural grid rules, tight precision radii (`2–6px`), zero ornamental blur | Borderless full-bleed plates or ultra-crisp `1px` rules; zero drop shadows |
| **Motion Tempo** | **Instantaneous (`100–180ms`)** crisp ease-out; zero scroll choreography; subtle spring popovers | **Unhurried & tactile (`300–480ms`)** architectural cubic-bezier; gentle image crossfades | **Crisp telemetry (`180–300ms`)**; clean data transitions, zero bouncy toys | **Choreographed (`400–850ms`)** editorial reveals, smooth index previews, reduced-motion safe |
| **Navigation Model** | Collapsible sidebar rail + minimal hairline topbar + `⌘K` command palette + breadcrumbs | Minimal hairline topbar + editorial index drawer + sitemap footer | Structured hairline topbar with mega-index + sticky section TOC + technical footer | Floating minimal header + fullscreen Editorial Index Drawer (or floating pill dock) |

---

## 2. Foundry & Type Pairing Guide

### Curated Reference Typefaces & High-Craft Production Equivalents

| Role | Iconic Studio / Foundry Benchmarks | Production Open / Web-Accessible Equivalents | Ideal Use Cases |
| :--- | :--- | :--- | :--- |
| **Precision Neo-Grotesque (UI & Product)** | `Söhne` (Klim), `Suisse Int'l` (Swiss Typefaces), `ABC Diatype` (Dinamo), `PP Neue Montreal` (Pangram Pangram) | `Geist`, `Inter` (with `Inter Display` / `opsz`), `Plus Jakarta Sans`, `DM Sans`, `IBM Plex Sans` | SaaS workspaces, dashboards, B2B interfaces, technical product UI |
| **Editorial High-Contrast Serif** | `PP Editorial New`, `Signifier` (Klim), `Tiempos Headline/Text`, `GT Super` (Grilli Type) | `Instrument Serif`, `Newsreader` (variable `opsz`), `Fraunces` (variable `opsz`), `Cormorant Garamond` | Editorial e-commerce, luxury hospitality, narrative headlines, creative portfolios |
| **Technical Monospace (Metadata Only)** | `Berkeley Mono`, `Söhne Mono`, `ABC Diatype Mono` | `Geist Mono`, `JetBrains Mono`, `IBM Plex Mono`, `Commit Mono` | Indices (`01 / 08`), coordinates, timestamps, keyboard shortcuts (`⌘K`), IDs, telemetry KPIs |

### Pairing Rules
1. **Maximum two families + one optional mono metadata voice:** Never combine two expressive display fonts. One typeface provides authority or warmth; the workhorse provides invisible legibility.
2. **Mono is for structure, never paragraphs:** Use monospace for labels, numeric telemetry, shortcuts, and tabular codes — never for multi-sentence body prose.
3. **Always verify numeral design:** Before choosing a sans-serif for dashboards or pricing, confirm it supports `font-variant-numeric: tabular-nums lining-nums` so live updates never cause horizontal layout jitter.

---

## 3. Variable Fonts & Optical Sizing (`opsz`)

Modern variable typefaces (`Inter`, `Newsreader`, `Fraunces`, `Instrument Sans`, `Geist`) include an **optical size axis (`opsz`)** that adjusts stroke contrast, x-height, aperture width, and spacing automatically for the rendered point size:

- **Enable globally:** Set `font-optical-sizing: auto;` on `html`/`body` in `@layer base`.
- **Avoid low-level `font-variation-settings` for standard axes:** Prefer high-level CSS properties (`font-weight`, `font-optical-sizing`, `font-stretch`) because `font-variation-settings` resets unspecified axes when inherited or overridden on child elements.
- **Static fallback split:** When a foundry ships separate Display and Text cuts (e.g., `Inter Display` + `Inter`, or `Tiempos Headline` + `Tiempos Text`), assign the Display cut exclusively to headings `≥ 28px` and the Text cut to everything `≤ 20px` so small UI labels preserve open counters and sturdy hairlines.

---

## 4. Utopia Fluid `clamp()` Type Scale & Inverse Tracking/Leading

Every fluid font size MUST combine **`rem` + viewport/container units** (`clamp(minRem, interceptRem + slopeVw, maxRem)`). Pure `vw` sizes (`font-size: 5vw`) fail **WCAG 1.4.4** because browser text zoom cannot override viewport-only expressions.

As font size increases, **both line-height and letter-spacing must tighten** (inverse curve):

| Semantic Role | Fluid `clamp()` Formula (`375px → 1440px`) | Line-Height | Letter-Spacing | `text-wrap` | Measure / Rules |
| :--- | :--- | :---: | :---: | :---: | :--- |
| **Display Hero** | `clamp(2.5rem, 1.56rem + 4.0vw, 5.125rem)` (`40px → 82px`) | `0.98–1.04` | `-0.035em` to `-0.04em` | `balance` | Max `14–18ch`; `opsz` Display cut |
| **Page Headline (`h1`)** | `clamp(1.875rem, 1.35rem + 2.2vw, 3.375rem)` (`30px → 54px`) | `1.05–1.12` | `-0.028em` to `-0.032em` | `balance` | Max `24–32ch` |
| **Section Title (`h2`)** | `clamp(1.375rem, 1.12rem + 1.1vw, 2.125rem)` (`22px → 34px`) | `1.15–1.22` | `-0.02em` | `balance` | Clear step above card titles |
| **Card / Panel Title (`h3`)** | `clamp(1.0625rem, 0.98rem + 0.35vw, 1.25rem)` (`17px → 20px`) | `1.28–1.35` | `-0.012em` | `balance` | Semibold `500–600`, not bloated `800` |
| **Editorial Body** | `clamp(0.9375rem, 0.90rem + 0.18vw, 1.0625rem)` (`15px → 17px`) | `1.55–1.65` | `0em` | `pretty` | Strict `55–72ch` max-width |
| **Dense UI / Dashboard Body** | `0.875rem` (`14px`) / `0.8125rem` (`13px`) | `1.42–1.50` | `0em` | `pretty` | Optimized for multi-pane scanning |
| **Micro Label / Overline** | `0.75rem` (`12px`) / `0.6875rem` (`11px` uppercase) | `1.30–1.40` | `+0.06em` to `+0.10em` | `nowrap` | Mono or uppercase medium; contrast ≥ 4.5:1 |
| **KPI / Metric Figure** | `clamp(1.5rem, 1.25rem + 1.0vw, 2.25rem)` (`24px → 36px`) | `1.05` | `-0.025em` | `nowrap` | Mandatory `tabular-nums lining-nums` |

---

## 5. OKLCH Neutral Temperature & the 90/8/2 Accent Rule

### Perceptual Advantage of OKLCH
In legacy HSL, blue (`240°`) and yellow (`60°`) at `50%` lightness have dramatically different perceived brightness, causing broken contrast ratios and muddy dark modes. In `oklch(L C H)`, **`L` (perceptual lightness)** closely tracks human luminance perception, enabling predictable contrast pairs and uniform multi-theme shifts (similar to Linear's 3-input LCH/OKLCH theme engine: base color, accent color, contrast bias).

### Choosing Neutral Temperature
- **Cool Technical Neutrals (SaaS, Telemetry, Dev-Tools, Industrial):** Hue `248°–262°`, Chroma `0.005–0.012`.
  - Light canvas: `oklch(0.985 0.004 255)` | Elevated panel: `oklch(0.998 0.002 255)` | Primary ink: `oklch(0.18 0.012 258)`
  - Dark canvas: `oklch(0.145 0.010 258)` | Elevated panel: `oklch(0.182 0.012 258)` | Primary ink: `oklch(0.945 0.006 255)`
- **Warm Editorial Neutrals (Retail, Architecture, Hospitality, Publishing):** Hue `65°–85°`, Chroma `0.006–0.015`.
  - Light canvas: `oklch(0.975 0.008 80)` | Elevated panel: `oklch(0.992 0.004 80)` | Primary ink: `oklch(0.19 0.014 65)`
  - Dark canvas: `oklch(0.155 0.010 65)` | Elevated panel: `oklch(0.195 0.012 65)` | Primary ink: `oklch(0.935 0.010 80)`

### The 90 / 8 / 2 Budget
- **90% Quiet Surfaces:** Canvas, recessed wells, primary cards, whitespace. Low chroma (`C ≤ 0.015`).
- **8% Structural Ink & Hairlines:** Secondary labels, divider rules, inactive icons, table rules.
- **≤ 2% Scarce High-Chroma Accent + Semantic Status:** Reserved for the single primary CTA per viewport, active navigation indicator, keyboard focus ring, and unambiguous semantic alerts (`destructive`, `warning`, `success`, `info`). When everything is saturated, nothing has priority.

---

## 6. Shadowless Elevation Architecture

Modern high-craft UIs communicate spatial planes without blurry dark halos:

1. **Level 0 — Recessed Well (`--surface-subtle`):** Slightly darker than canvas (`ΔL -0.02` light / `-0.02` dark) for inset toolbars, code blocks, or filter trays.
2. **Level 1 — Base Canvas (`--background`):** Primary viewport background (`L ~0.985` light / `L ~0.145` dark).
3. **Level 2 — Primary Panel / Card (`--card`):** Raised via subtle lightness step (`L ~0.998` light / `L ~0.182` dark) + `1px solid var(--border)` + top-edge bezel highlight (`inset 0 1px 0 var(--bezel-highlight)`).
4. **Level 3 — Floating Overlay / Popover / Command Palette (`--popover`):** Higher lightness step in dark mode (`L ~0.22`) + stronger hairline (`--border-strong`) + tight ambient occlusion shadow (`0 12px 32px -12px oklch(0 0 0 / 0.14)` in light mode, deeper crisp outline + minimal shadow in dark mode).

---

## 7. AI-Slop Diagnostic Table (Curated Benchmark Critique)

Use this diagnostic table alongside [`visual-quality-review`](../../visual-quality-review/SKILL.md) to catch generic template regressions early:

| AI-Slop Symptom | Why It Fails Curated Benchmarks | High-Craft Correction |
| :--- | :--- | :--- |
| **Purple/Indigo → Cyan Hero Gradients** | Signal #1 of unprompted LLM templates; clashes with real domain authority (`SiteInspire`, `Minimal Gallery`) | Anchor in warm or cool OKLCH neutrals; reserve single domain accent for focal action |
| **Card Grid of Despair** (`3× rounded-2xl` + icon circle + 2-line blurb) | Treats every section identically; destroys editorial pacing and scannability (`Minimal Gallery`) | Vary rhythm: asymmetric `5/7` feature split, exposed `1px` Swiss hairline list, interactive live preview |
| **Neon BorderBeam / Radial Dark Glows** | Competes with real content and signals hobby demo rather than precision instrument (`Godly`) | Use subtle top-edge bezel `inset 0 1px 0` highlights and crisp `1px` hairlines |
| **Center-Aligned Everything** | Destroys left-edge eye-tracking anchor across multi-section layouts (`SiteInspire`) | Left-align body copy, tables, and operational chrome; reserve centering strictly for deliberate editorial plates |
| **Gratuitous `backdrop-blur-xl` Glass Cards** | Reduces text contrast and causes GPU overdraw over noisy backgrounds | Use matte stepped OKLCH surfaces; reserve subtle translucent blur solely for scrolled sticky headers |
| **Decorative Sparkle (`✨`) & Generic Badges** | Signals fabricated AI fluff instead of domain credibility | Use sober geometric icons (`1.5px` stroke), monospace indices (`01`), or real telemetry status pills |
| **Flat Typography & Jittering Numbers** | Headings look like oversized body text; live dashboards vibrate horizontally | Apply inverse display tracking/leading, optical sizing, and mandatory `tabular-nums` |
| **Scroll-Reveal Fade-Up on Every Element** | Slows scanning and feels canned across both `Godly` and `Minimal Gallery` standards | Reserve motion for state transitions and deliberate focal beats; honor `prefers-reduced-motion` |
