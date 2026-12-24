# WCAG 2.2 AA & WAI-ARIA APG Engineering Reference

Deep technical specification supporting [`frontend-accessibility/SKILL.md`](../SKILL.md) and [`GUIDELINES.md`](../../../frontend/GUIDELINES.md) Section 3.D.

---

## 1. WCAG 2.2 Quantitative Requirements Matrix

Mandatory baseline is **Level AA**. Select **Level AAA** criteria are explicitly marked as **Best-Practice Targets** so teams never confuse legal/contractual AA floors with high-craft targets.

| Success Criterion | Level | Exact Requirement | Engineering Implementation |
| :--- | :---: | :--- | :--- |
| **1.4.1 Use of Color** | A | Color is not the only visual means of conveying information, action, prompt, or state. | Pair semantic status tokens (`--destructive`, `--warning`, `--success`) with icons, text labels, or geometric badges. |
| **1.4.3 Contrast (Minimum)** | AA | **≥ 4.5:1** normal text; **≥ 3:1** large text (`≥ 24px` regular or `≥ 18.66px` bold). | Validate every OKLCH foreground/surface pair (`--foreground` / `--muted-foreground` on `--background` / `--card` / `--muted`) in both light and dark modes. |
| **1.4.11 Non-text Contrast** | AA | **≥ 3:1** for UI component visual boundaries/states (inputs, checkboxes, active tabs, focus rings) and meaningful icons/chart glyphs against adjacent colors. | Ensure `--border` on interactive inputs/controls and `--ring` focus indicators meet ≥ 3:1 against adjacent surface luminance. |
| **1.4.4 Resize Text** & **1.4.10 Reflow** | AA | Text scales cleanly to **200% zoom** without content loss; content reflows at **320 CSS px** width without horizontal scrolling (except 2D data tables/maps). | Express font sizes in `rem` or fluid `clamp(rem + vw)`—never pure `vw`. Avoid fixed pixel heights (`h-12`) on wrapping text containers; prefer `min-h-*`. |
| **2.4.7 Focus Visible** | AA | Any keyboard-operable UI has a mode where the keyboard focus indicator is clearly visible. | Apply `:focus-visible` rings globally or per interactive primitive. Use Tailwind v4 `outline-hidden` (`outline: 2px solid transparent`) so Windows Forced Colors retains native outlines. |
| **2.4.11 Focus Not Obscured (Minimum)** | AA | Focused element is **never completely hidden** by author-created content (sticky headers, fixed toolbars, cookie banners, floating FABs). *(Zero partial overlap is 2.4.12 AAA.)* | Declare `html { scroll-padding-top: calc(var(--header-height) + 1rem); scroll-padding-bottom: calc(var(--footer-height) + 1rem); }` and apply `scroll-margin-top` to focusable anchors/fields. |
| **2.4.13 Focus Appearance** | AAA *(Best Practice)* | Focus indicator encloses the component with perimeter ≥ **2 CSS px** thick and ≥ **3:1** contrast delta between focused and unfocused states. | Standard recipe: `focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background`. |
| **2.5.7 Dragging Movements** | AA | Any functionality using a dragging movement can also be achieved by a **single pointer without dragging** (unless dragging is essential). | Pair drag-and-drop lists/Kanban boards with `Move up`/`Move down` buttons or action menus; pair sliders with click-on-track and `-`/`+` buttons; pair split panes with preset toggle buttons. |
| **2.5.8 Target Size (Minimum)** | AA | Interactive targets are at least **24×24 CSS px**, OR undersized targets maintain a 24px-diameter non-intersecting spacing clearance (inline text links and UA controls exempt). | Enforce `min-h-6 min-w-6` (`24px`) floor even on compact dense desktop icon buttons, with adequate `gap-*` clearance. |
| **2.5.5 Target Size (Enhanced)** | AAA *(Touch Best Practice)* | Interactive targets are at least **44×44 CSS px** (recommended floor for primary touch / coarse-pointer controls). | Use `min-h-11 min-w-11` (`44px`) on mobile/touch primary actions, or invisible hit-area expansion (`relative after:absolute after:-inset-2 after:content-['']`) on compact desktop toolbars. |

---

## 2. Semantic HTML Landmarks & Document Outline

Follow the **First Rule of ARIA**: if a native HTML element provides the semantics and keyboard behavior you need, use the native element instead of repurposing a `<div>`/`<span>` with ARIA.

### Landmark Map

| HTML Element | Implicit ARIA Landmark | Rules & Naming Requirements |
| :--- | :--- | :--- |
| `<header>` | `banner` (when top-level body child) | Contains brand mark, global utility controls, and primary nav. Do not nest inside `<article>` expecting `banner` role. |
| `<nav>` | `navigation` | Mandatory distinct `aria-label` or `aria-labelledby` whenever > 1 `<nav>` exists on a page (e.g., `Primary`, `Sidebar`, `Breadcrumb`, `Pagination`). Mark current route with `aria-current="page"`. |
| `<main>` | `main` | Strictly **one visible `<main>`** per document. Pair with a top-of-DOM skip link `<a href="#main-content" className="sr-only focus:not-sr-only ...">Skip to main content</a>`. |
| `<search>` | `search` | Native HTML landmark wrapping search/filter forms; eliminates `<form role="search">`. |
| `<aside>` | `complementary` | Secondary rail, inspector panel, or contextual metadata. Provide `aria-label` when multiple `<aside>` regions exist. |
| `<footer>` | `contentinfo` (when top-level body child) | Legal links, system version, secondary links. |
| `<section>` | `region` (ONLY when named) | Anonymous `<section>` is not exposed as a landmark. Only add `aria-labelledby` / `aria-label` for major page sections worth listing in screen-reader rotor navigation. |

### Heading Outline Discipline
- One `<h1>` representing the primary page/view title.
- Never jump from `<h1>` directly to `<h3>` just because `h3` looks smaller; keep sequential semantics (`<h1>` → `<h2>` → `<h3>`) and style visual scale independently via typography utilities.

---

## 3. WAI-ARIA APG Keyboard & State Contracts

### A. Modal Dialog (`<dialog>` / `role="dialog"`)
- **Structure:** Prefer native `<dialog>` opened via `showModal()` (automatic top-layer stacking, `::backdrop`, inert background). Provide `aria-labelledby` referencing the visible title ID and optional `aria-describedby` for short explanatory copy.
- **Focus Entry:**
  - Standard dialogs: focus the first interactive element inside the dialog, or the dialog container (`tabIndex={-1}`) if initial content contains critical instructions or scrollable text.
  - **Destructive confirmation dialogs:** Focus the least destructive control (e.g., `Cancel`) or the dialog surface—never auto-focus an irreversible `Delete` button.
- **Keyboard Contract:**
  - `Tab` / `Shift+Tab`: cycles exclusively through focusable descendants inside the dialog.
  - `Escape`: dismisses the dialog (unless explicitly non-dismissible during an uninterruptible workflow) and updates React state cleanly.
- **Focus Restoration:** Return focus to the invoking trigger element on close. If the trigger was unmounted (e.g., deleted row), move focus to the next logical sibling or section heading (`tabIndex={-1}`).

### B. Tabs (`tablist` / `tab` / `tabpanel`)
- **Structure:**
  - Container: `role="tablist"` with `aria-label` or `aria-labelledby` and `aria-orientation="horizontal" | "vertical"`.
  - Triggers: `<button role="tab" aria-selected={isSelected} aria-controls={panelId} tabIndex={isSelected ? 0 : -1}>`.
  - Panels: `<div role="tabpanel" id={panelId} aria-labelledby={tabId} tabIndex={hasFocusableChild ? undefined : 0}>`.
- **Automatic vs Manual Activation:**
  - **Automatic Activation** (`ArrowLeft`/`ArrowRight` or `ArrowUp`/`ArrowDown` moves focus *and* immediately activates the tab): Use **only** when every panel's content is already present locally with zero latency.
  - **Manual Activation** (Arrow keys move focus only; `Enter` or `Space` activates the focused tab): **Mandatory** when changing tabs triggers network fetches, heavy rendering, or destructive state resets.
- **Additional Keys:** `Home` moves to the first tab; `End` moves to the last tab; `Tab` exits the tablist directly into the active `tabpanel`.

### C. Action Menu (`role="menu"`) vs Site Navigation (`<nav>`)
- **Critical Distinction:**
  - **NEVER use `role="menu"` / `role="menuitem"` for site navigation bars or sidebar link trees.** Screen readers enter application/forms mode inside `role="menu"`, breaking standard `Tab` traversal and removing links from the screen-reader Links Rotor.
  - For site navigation with dropdowns, use `<nav>` + `<ul>`/`<li>` + `<a>` and **Disclosure buttons** (`<button aria-expanded="false" aria-controls="sub-nav">`).
- **True Command Menu (`role="menu"`):**
  - Trigger: `<button aria-haspopup="menu" aria-expanded={open} aria-controls={menuId}>`.
  - Keys: `Enter`/`Space`/`ArrowDown` opens and focuses first `menuitem`; `ArrowUp`/`ArrowDown` wraps through enabled items; `Home`/`End` jumps to bounds; printable characters jump by first letter; `Escape` closes and returns focus to trigger; `Tab` closes the menu and advances naturally.

### D. Combobox (Search Autocomplete / Command Palette / Select)
- **Structure:**
  - Input: `<input role="combobox" aria-expanded={open} aria-controls={listboxId} aria-autocomplete="list" aria-activedescendant={activeOptionId} />`.
  - Popup: `<ul id={listboxId} role="listbox">` containing `<li id={optId} role="option" aria-selected={isSelected}>`.
- **Keyboard Contract:** Keep actual DOM focus on the `<input>` so typing never interrupts; move visual and assistive-tech focus via `aria-activedescendant` on `ArrowDown`/`ArrowUp`, `Home`/`End` (when appropriate), `Enter` to commit, and `Escape` to collapse (or clear on second press).

### E. Disclosure (Collapsible / Accordion / Filter Drawer)
- Trigger: `<button type="button" aria-expanded={open} aria-controls={contentId}>`.
- Keys: `Enter` and `Space` toggle visibility. Never put interactive controls inside a `<summary>` or disclosure button (nested interactive elements violate HTML content models).

### F. Live Regions (`polite` vs `assertive`)
- **Pre-mount rule:** Render the live-region element (`role="status"` or `role="alert"`) into the DOM **on initial mount** while empty, then update its text content. Dynamically mounting a brand-new `aria-live` element frequently fails to announce in NVDA/JAWS/VoiceOver.
- **`aria-live="polite"` (`role="status"`):** Waits until the screen reader finishes its current utterance. Use for saved toasts, filter counts (`"12 detections matched"`), background refresh confirmations, and non-fatal status updates. Add `aria-atomic="true"` when the entire phrase should be read together.
- **`aria-live="assertive"` (`role="alert"`):** Interrupts speech immediately. Restrict strictly to urgent operator faults, lost connectivity, session expiry, or form submission errors. **Never wire streaming telemetry ticks to `assertive`.**

---

## 4. Form Semantics, Validation & Pending States

1. **Explicit Labels:** Pair every input with `<label htmlFor={id}>`. Reserve `aria-label` only for icon-only search inputs or toolbar controls where a visible label is structurally impossible.
2. **Error & Hint Wiring:**
   - Generate stable IDs with React `useId()`.
   - Combine description and error IDs cleanly: `aria-describedby={[hintId, error ? errorId : undefined].filter(Boolean).join(" ") || undefined}`.
   - Set `aria-invalid={error ? true : undefined}` so valid fields stay clean while invalid fields announce their error state immediately.
3. **Submission Error Recovery:**
   - On failed form submission, either move focus to the first invalid input OR focus an error summary container (`tabIndex={-1}` + `role="alert"`) listing anchor links to each invalid field.
4. **React 19 Pending Mutations (`useActionState` / `useFormStatus`):**
   - When submitting a form, disabling the submit `<button disabled={pending}>` immediately ejects keyboard focus onto `<body>`. Prefer `aria-disabled={pending}` + `aria-busy={pending}` and an early-return guard in the submit handler while rendering a subtle inline spinner (`aria-hidden="true"`) + polite status announcement.

---

## 5. Reduced Motion & Forced Colors Safety

### `prefers-reduced-motion: reduce`
- Replace directional travel (`translateX`, `translateY`, parallax, zoom scales, auto-scrolling marquees) with short opacity fades (`≤ 150ms`) or instant state switches.
- **Zero Invisible-Element Rule:** Any component that animates from `opacity: 0` on mount or scroll entry MUST render at `opacity: 1` immediately under `prefers-reduced-motion: reduce` (`motion-reduce:opacity-100 motion-reduce:transform-none motion-reduce:transition-none`).
- For Tailwind v4 `@starting-style` dialogs/popovers, explicitly override starting opacity/transform under reduced motion (`motion-reduce:transition-none motion-reduce:starting:opacity-100 motion-reduce:starting:scale-100`).

### Windows Forced Colors (`@media (forced-colors: active)`)
- Custom box-shadow rings disappear in Forced Colors mode. Using Tailwind v4 `outline-hidden` (`outline: 2px solid transparent; outline-offset: 2px`) ensures the OS renders a visible high-contrast system focus outline automatically.
- Add transparent `border` (`border border-transparent`) on borderless ghost/filled buttons or active tabs so Forced Colors preserves button geometry and active-state boundaries.
- Render inline SVG icons with `stroke="currentColor"` / `fill="currentColor"` so icons adapt automatically to system foreground colors.
