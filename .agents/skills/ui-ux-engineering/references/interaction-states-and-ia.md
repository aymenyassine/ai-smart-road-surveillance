# Information Architecture, Navigation Patterns & Interaction States Reference

Deep engineering reference for [`ui-ux-engineering`](../SKILL.md), aligned with [`GUIDELINES.md`](../../../frontend/GUIDELINES.md), [`CHECKLISTS.md`](../../../frontend/CHECKLISTS.md), WCAG 2.2 AA, and React 19 Actions.

---

## 1. Information Architecture (IA) Rules

1. **Object-First & Task-First Grouping:** Organize top-level sections around primary user entities (*Alerts*, *Vehicles*, *Cameras*, *Reports*) or high-frequency tasks rather than backend service boundaries.
2. **Shallow Hierarchy (Max 2–3 Levels):** Users should reach any daily view in ≤ 2 clicks or via a single `⌘K` jump. Deep nesting (`Category → Subcategory → Type → View`) hides capabilities and inflates breadcrumb noise.
3. **Rule of 4–7 Primary Destinations:** Limit persistent primary navigation links to 4–7 unambiguous single-word or two-word nouns. Move rare settings, billing, legal links, or diagnostics into secondary menus or the footer.
4. **URL-Driven View State:** Encode search queries (`?q=`), active facets (`?severity=HIGH&status=NEW`), sort keys, pagination cursors, and selected detail drawer IDs in URL parameters so deep-linking, refresh, and Back/Forward navigation never break user flow.
5. **Distinct Landmark Labeling:** Whenever a page renders more than one `<nav>` (e.g., primary header, breadcrumb trail, sidebar, pagination, footer), every `<nav>` MUST carry a unique `aria-label` (e.g., `aria-label="Primary"`, `aria-label="Breadcrumb"`, `aria-label="Pagination"`).

---

## 2. Navigation Pattern Selector Matrix

Choose the navigation architecture that matches the domain's density, item count, and user cadence — never force a marketing header onto a dense console or a heavy sidebar onto an editorial landing page.

| Pattern | Best Domain Fit | Max Primary Items | Mobile Adaptation (`< 768px`) | Semantic HTML & Keyboard Contract | Pitfalls to Avoid |
| :--- | :--- | :---: | :--- | :--- | :--- |
| **1. Minimal Hairline Topbar** | Editorial e-commerce, B2B product sites, focused web apps (`48–64px` height, `1px` bottom hairline) | 4–6 links + 1 primary CTA | Collapses secondary links into accessible drawer; retains brand + primary utility (Search/Bag/Menu) | `<header>` + `<nav aria-label="Primary">` + `<a>` with `aria-current="page"`. **Never** `role="menu"`. | Cramming 10+ links, two stacked announcement bars, or heavy blurred shadows |
| **2. Floating Pill Dock** | Creative portfolios, focused spatial tools, mobile-first utilities, multi-mode canvases | 3–5 concise items (icon + short label) | Persists cleanly near bottom safe-area (`env(safe-area-inset-bottom)`) with `≥ 44×44px` tap targets | `<nav aria-label="Workspace modes">`, clear `:focus-visible` ring, `scroll-padding-bottom` so focused elements aren't obscured (WCAG 2.4.11) | Obscuring primary content/CTAs on short viewports; icon-only pills with ambiguous metaphors |
| **3. Editorial Index Drawer** | Creative studios, luxury retail catalogues, digital monographs, multi-chapter publications | 6–12 structured chapters / categories | Full-height (`100dvh`) accessible sheet with clear close button (`≥ 44×44px`) | Native `<dialog>` or ARIA modal (`aria-modal="true"`), focus trap, `Escape` closes, returns focus to menu trigger | Breaking scroll lock or failing to restore focus to the toggle button on close |
| **4. `⌘K` Command Palette** | SaaS dashboards, dev-tools, ops supervision consoles (`Linear`, `Vercel`, `Raycast`) | Unlimited searchable routes, records & actions | Accessible via visible Search/Command trigger button in topbar (never shortcut-only) | Combobox inside modal dialog (`role="combobox"`, `aria-activedescendant`, `↑`/`↓` roving selection, `Enter` execute, `Escape` close) | Making `⌘K` the *only* path to a critical feature, or hijacking browser `⌘F` / `⌘L` shortcuts |
| **5. Interactive Breadcrumbs** | Hierarchical dashboards, multi-level B2B catalogs, documentation, drill-down entity views | 2–5 depth segments (truncate middle with `…` popover if deeper) | Shows back-link to immediate parent (`← Alerts`) + current title to prevent wrapping overflow | `<nav aria-label="Breadcrumb"><ol>...</ol></nav>` with `aria-current="page"` on final item; separators `aria-hidden="true"` | Treating breadcrumbs as a replacement for primary navigation or using `<div>` chains |
| **6. Sitemap Footer** | Editorial retail, B2B marketing, docs portals, public platforms (not inside `100dvh` app shells) | 3–5 scannable link columns + legal/status bar | Stacks into clean vertical columns or accessible `<details>` accordions | `<footer>` landmark with `<h2>` / `<h3>` column headings and `<nav aria-label="...">` lists | Stuffing SEO link farms or omitting contrast/focus states on muted footer inks |

---

## 3. Complete 9-State UI Interaction Matrix

Every interactive flow, widget, and data view MUST intentionally specify all 9 states:

| State | Visual & Structural Contract | Accessibility & Technical Requirement | Common Defect to Avoid |
| :--- | :--- | :--- | :--- |
| **1. Idle / Default** | Calm hierarchy aligned to 90/8/2; clear visual distinction between primary CTA, secondary controls, and passive text | Contrast ≥ 4.5:1 text, ≥ 3:1 interactive borders/icons (WCAG 1.4.3 / 1.4.11) | Low-contrast ghost buttons indistinguishable from plain text |
| **2. Hover** | Subtle lightness/hairline elevation step (`120–160ms`); never shifts layout geometry | Tailwind v4 automatically scopes `hover:` inside `@media (hover: hover)` so touch taps don't stick | Scaling cards with heavy shadows or shifting sibling elements on hover |
| **3. Focus (`:focus-visible`)** | Crisp `≥ 2px` ring (`outline-hidden focus-visible:ring-2 focus-visible:ring-ring`) with offset when needed | Unobscured by sticky headers/footers via `scroll-padding-top` / `scroll-margin-top` (WCAG 2.4.11 AA) | Removing outlines globally (`outline-none`) or hiding focus in dark mode |
| **4. Active / Pressed** | Immediate tactile feedback (`active:scale-[0.99]` or stepped surface press) within 1 frame | Toggle buttons declare `aria-pressed="true\|false"`; tabs declare `aria-selected` | Laggy click response caused by blocking main-thread work (`INP > 200ms`) |
| **5. Disabled** | Muted contrast (`opacity-50`), neutral cursor, zero hover elevation | Use native `disabled` for submit guards; prefer `aria-disabled="true"` + tooltip when users must discover *why* an action is blocked | Disabling a submit button silently with zero explanation of what field is missing |
| **6. Loading / Skeleton** | Geometry-matched skeletons preserving exact aspect ratios/row heights (`CLS ≤ 0.1`); inline spinners for local buttons | Announce busy regions (`aria-busy="true"`); show progress indication after `~250ms` for fast fetches to prevent flash-of-spinner | Full-screen spinner blocking unrelated panels during a localized edit |
| **7. Empty** | Differentiate **First-Use** (onboarding CTA), **Filtered Zero-Results** ("Reset filters" button), and **Cleared Queue** (calm confirmation) | Plain heading + concise 1-line explanation + single clear next action | Rendering an empty `<tbody>` or a generic illustration with "Nothing here" |
| **8. Error** | Inline field errors beside inputs + recoverable banner for action/network errors with explicit **Retry** | `aria-invalid="true"` + `aria-describedby` for fields; `role="alert"` for failures; **preserve user input** | Blaming the user ("Invalid input!"), showing raw stack traces, or wiping the form |
| **9. Optimistic** | Immediate insertion/update with subtle pending badge/opacity (`opacity-75`), settling crisply on server confirm | Implemented via React 19 `useOptimistic` + `useActionState`; automatic rollback + `role="alert"` notification on rejection | Fake optimistic updates that silently stay visible after a `500` server error |

---

## 4. Progressive Disclosure Patterns

Reduce cognitive overhead without hiding essential operator controls:

1. **Master-Detail Split / Inspector Drawer:** List views show only the 4–5 decision-making fields (ID, primary label, status pill, key metric, timestamp). Selecting a row opens a side inspector (`@container`-aware) containing full imagery, metadata, audit log, and secondary actions.
2. **Primary vs. Secondary Filters:** Keep the 2–3 highest-frequency filters visible inline (e.g., Status segmented control + Search input). Place low-frequency facets (date ranges, camera groups, confidence thresholds) inside a compact "Filters (N)" popover with removable active filter chips.
3. **Inline Expandable Disclosures:** Use native `<details>`/`<summary>` or accessible Disclosure buttons (`aria-expanded`) for optional form notes, technical payload previews, or advanced settings.
4. **Tiered Destructive Friction:**
   - *Reversible action (archive, dismiss, mute):* Execute optimistically + offer an **Undo** action inside a polite toast (`5–8s`).
   - *Irreversible record deletion:* Modal confirmation naming the specific object ("Delete watchlist entry `12345-A-6`?").
   - *Catastrophic action (purge environment, revoke all keys):* Modal requiring exact identifier input.

---

## 5. Form Ergonomics & React 19 Mutation Contract

- **Label & Structure:** Every input has a visible persistent `<label htmlFor="...">` (never placeholder-only labels). Place helper hints directly under the field and bind both hint and error IDs via `aria-describedby`.
- **Reward Early, Punish Late Validation:**
  - Never show an error while the user is typing a field for the first time.
  - Validate on `blur` or `submit`.
  - Once a field enters an error state, revalidate eagerly on `change` so the red error clears immediately upon correction.
- **Single-Column Vertical Rhythm:** Default to single-column forms for rapid scanning; only place closely coupled short pairs (e.g., *City + Postal Code*, *Start + End Date*) on one horizontal row.
- **React 19 Action Architecture:**
  - Wrap submission with `useActionState(action, initialState)` to own structured `{ status, formError, fieldErrors, announcement }` state.
  - Layer instant UI feedback with `useOptimistic(committedItems, reducer)` inside the form transition so server rejections revert automatically.
  - Read pending state in a dedicated child submit button via `useFormStatus()` (which only detects an ancestor `<form>`).
  - Never use `useEffect` to copy props into draft state, trigger submits, or manage rollback flags.

---

## 6. Cognitive Density Guidelines

| Density Tier | Row / Control Height | Inner Padding | Sibling Gap | Section Gap | Max Visible Table Columns | Target Domains |
| :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| **High (Operational)** | `32–36px` rows; `32–36px` desktop controls (`44px` on touch) | `12px` (`p-3`) | `16px` (`gap-4`) | `24–32px` (`gap-6`–`gap-8`) | 6–8 scannable columns (tabular mono numerals, sticky key column) | Monitoring consoles, trading, triage queues, dev tools |
| **Medium (Workflow)** | `40–48px` rows; `40px` controls (`44px` on touch) | `16–20px` (`p-4`–`p-5`) | `20–24px` (`gap-5`–`gap-6`) | `40–56px` (`gap-10`–`gap-14`) | 4–6 columns | Admin portals, CRM, B2B SaaS, account settings |
| **Low (Editorial)** | `44–48px` controls | `24–32px` (`p-6`–`p-8`) | `32–48px` (`gap-8`–`gap-12`) | `80–128px` | Lists/tables rare; prefer structured spec grids | Editorial retail, portfolios, brand flagships |

**Universal Proximity Law:** Across every density tier, strictly preserve **`inner-padding < sibling-gap < section-gap`** so spatial hierarchy eliminates the need for heavy card borders around every micro-group.
