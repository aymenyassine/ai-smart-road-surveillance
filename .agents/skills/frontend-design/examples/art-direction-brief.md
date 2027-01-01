# Contrasting Visual Direction Briefs (Example Deliverable)

This example demonstrates **Step 4 of [`WORKFLOW.md`](../../../frontend/WORKFLOW.md)** for [`frontend-design`](../SKILL.md).

Both projects share an **identical core functional brief**:
- A navigable collection of records with multi-facet filtering and search
- A live/primary detail inspector showing media + structured attributes
- A primary state-changing user action (alert disposition vs adding a commissioned object to bag)
- Status/availability indicators and secondary metadata

Notice how domain-specific art direction produces **two irreconcilably distinct interfaces** — neither resembling an AI SaaS template.

---

## Brief A — Meridian Ops (Real-Time Road Telemetry & Alert Supervision SaaS)

### 1. Visual Thesis
> *"An air-traffic and broadcast control surface etched on cool anodized graphite — compression without ambiguity, where every pixel carries operational signal and calm monochrome recedes so real anomalies stand out immediately."*

### 2. Curated Reference Traits (Extracted, Not Cloned)
- **Godly (`Linear`, `Raycast`):** Fixed `100dvh` multi-pane workspace, `13–14px` UI scale, `1px` translucent hairlines, instant keyboard-first `⌘K` palette.
- **SiteInspire (Swiss Instrumentation & Technical Indexes):** Exposed column rules, strict left alignment, monospace coordinates and timestamps.

### 3. Architecture & Density
- **Density Tier:** **High** (daily power operators on `1440px–2560px` desktop monitors).
- **Shell Geometry:** Fixed `100dvh` 3-pane workspace — `56px`/`220px` collapsible navigation rail + `48px` hairline command topbar + independently scrollable alert queue (`360px`) + live photographic evidence & disposition inspector (`1fr`).
- **Grid Rhythm:** `4px` base unit (`--spacing: 0.25rem`); compact `36px` table/queue rows; `12px` inner card padding; `16px` pane gutters.

### 4. Typography Pairing
- **UI & Headings:** `Geist` (neo-grotesque workhorse; `font-optical-sizing: auto`; tight `-0.025em` tracking on panel headers; restrained `18–22px` page headers — zero oversized marketing H1s).
- **Telemetry & Metadata:** `Geist Mono` (`tabular-nums lining-nums` mandatory on license plates, confidence percentages `94.2%`, UTC timestamps, camera IDs `CAM-MRF-04`, and shortcut hints `J` / `K` / `⌘K`).
- **Editorial Serif:** None (expressive serifs undermine clinical telemetry scannability).

### 5. OKLCH Neutral Temperature & 90/8/2 Palette
- **Temperature:** Cool graphite (`H: 256°`, subtle `C: 0.008–0.012`), dark-mode primary with verified light-mode counterpart for bright control rooms.
- **Surfaces (Dark):** Canvas `oklch(0.145 0.010 258)` → Panel `oklch(0.180 0.012 258)` → Raised Inspector/Popover `oklch(0.215 0.013 258)`.
- **Ink:** Primary `oklch(0.945 0.006 255)` (≥ 14:1 contrast); Muted `oklch(0.71 0.012 255)` (≥ 6.4:1 contrast).
- **Primary Accent (`≤ 2%` area):** Electric Cobalt `oklch(0.67 0.16 252)` strictly for active focus rings, selected queue highlight, and primary action button.
- **Semantic Status:** Unambiguous `destructive` (`H: 24°` crimson for `VEHICLE_MATCH` confirmed threat), `warning` (`H: 72°` amber for `ATTRIBUTE_MISMATCH` / `LOW_CONFIDENCE`), `success` (`H: 152°` emerald for verified clear/online sensors).

### 6. Surface Elevation & Motion Tempo
- **Elevation:** Shadowless OKLCH lightness steps + `1px` hairlines (`oklch(1 0 0 / 0.09)`) + `inset 0 1px 0 oklch(1 0 0 / 0.07)` bezel highlight on raised panes.
- **Motion:** Crisp `120–160ms` `cubic-bezier(0.2, 0, 0, 1)` on hover/selection/drawer transitions; zero scroll animations; optimistic status transitions for alert arbitration.

### 7. Explicitly Rejected Clichés
- No marketing hero banner, gradient headings, or welcome illustration inside the dashboard.
- No neon pulsing halos around alert cards or `BorderBeam` borders.
- No centered 3-column `rounded-2xl` KPI summary cards with glowing colored circle icons (KPIs live in a compact hairline telemetry strip).

---

## Brief B — Atelier Kōbo (Architectural Home Objects & Lighting Flagship)

### 1. Visual Thesis
> *"A quiet museum monograph printed on warm travertine paper — generous architectural whitespace and slow typographic rhythm let brushed aluminum, raw stoneware, and daylight photography carry all tactile weight."*

### 2. Curated Reference Traits (Extracted, Not Cloned)
- **Minimal Gallery (`Tekla`, `Vitsoe`, gallery retail):** Reductive monochrome-plus-earth palette, 50%+ negative space, calm zero-clutter product detail spreads.
- **SiteInspire (Editorial Monograph Stores):** Asymmetric `5/7` editorial splits, `4/5` vertical photography plates, hairline catalogue index drawer.

### 3. Architecture & Density
- **Density Tier:** **Editorial / Low** (considered shoppers across mobile `390px` and desktop `1440px`).
- **Shell Geometry:** Scrolling editorial canvas — `64px` minimal hairline topbar (`Logo | Catalogue | Journal | Bag (02)`) + fullscreen Editorial Index Drawer + asymmetric `7/5` product detail spread (tall `4/5` photography stack on left, sticky quiet specification & commission column on right).
- **Grid Rhythm:** 12-column Swiss grid with `clamp(1.25rem, 4vw, 3.5rem)` outer margins and `clamp(4rem, 8vw, 8.5rem)` vertical chapter spacing.

### 4. Typography Pairing
- **Display & Product Titles:** `Instrument Serif` (high-contrast editorial serif, `clamp(2.25rem, 1.5rem + 3vw, 4.25rem)`, `line-height: 1.02`, `letter-spacing: -0.025em`, `text-wrap: balance`).
- **Editorial Prose & UI Controls:** `PP Neue Montreal` / `Plus Jakarta Sans` (`15–16px`, `line-height: 1.6`, strict `58ch` max measure, `text-wrap: pretty`).
- **Catalogue Indices & Dimensions:** `IBM Plex Mono` (`11–12px`, `+0.08em` uppercase tracking, `tabular-nums` for `NO. 014`, `240 × 180 MM`, `€340.00`).

### 5. OKLCH Neutral Temperature & 90/8/2 Palette
- **Temperature:** Warm travertine limestone (`H: 78°`, subtle `C: 0.009`), predominantly light mode with a curated warm espresso dark mode.
- **Surfaces (Light):** Canvas `oklch(0.976 0.008 80)` → Subtle plate well `oklch(0.952 0.010 78)` → Crisp surface `oklch(0.992 0.004 80)`.
- **Ink:** Deep Warm Charcoal `oklch(0.195 0.012 65)` (≥ 14.5:1 contrast); Stone Muted `oklch(0.46 0.014 70)` (≥ 6.1:1 contrast).
- **Primary Accent (`≤ 2%` area):** Kiln Terracotta `oklch(0.52 0.13 38)` used sparingly on primary commission CTA hover/active confirmation and limited-edition edition dot; default primary CTA uses stark charcoal ink inversion (`bg-foreground text-background`) to preserve gallery calm.

### 6. Surface Elevation & Motion Tempo
- **Elevation:** Flat matte architectural paper with crisp `1px` warm stone hairlines (`oklch(0.22 0.015 70 / 0.14)`), sharp `2px` radii on buttons/inputs, and borderless full-bleed `0px`-radius photography plates. Zero drop shadows.
- **Motion:** Unhurried `360–460ms` `cubic-bezier(0.22, 1, 0.36, 1)` crossfades on plate swaps and editorial drawer reveals; zero bouncy springs.

### 7. Explicitly Rejected Clichés
- No promotional announcement popups, spinning discount wheels, or aggressive red urgency countdowns.
- No rounded pill-card product boxes with drop shadows floating on gray backgrounds.
- No stock pastel gradients behind product photography; every object sits on natural stone/studio daylight.

---

## Side-by-Side Contrast Check

| Decision | Meridian Ops (SaaS Telemetry) | Atelier Kōbo (Editorial Commerce) |
| :--- | :--- | :--- |
| **Primary Viewport** | Fixed `100dvh` 3-pane workspace | Scrolling asymmetric `7/5` spread |
| **Neutral Hue** | Cool Graphite (`H: 256°`) | Warm Travertine (`H: 78°`) |
| **Display Voice** | Compact Neo-Grotesque `20px` | Monumental Serif `clamp(36px → 68px)` |
| **Border Radius** | `6px` technical panels | `0px` photography / `2px` architectural controls |
| **Motion Cadence** | `120–160ms` instantaneous | `360–460ms` unhurried |
| **Navigation** | Sidebar rail + `⌘K` palette | Minimal hairline topbar + Editorial Index Drawer |
