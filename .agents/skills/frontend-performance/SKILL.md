---
name: frontend-performance
description: >-
  Enforces Core Web Vitals p75 budgets (LCP <= 2.5s, INP <= 200ms, CLS <= 0.1),
  responsive media and webfont loading pipelines, main-thread yielding via
  scheduler.yield() and LoAF diagnostics, React 19 render hygiene, dynamic code
  splitting, Speculation Rules navigation, HTTP caching, and bfcache compliance.
  Load this skill when configuring hero media or fonts, optimizing interaction
  latency or bundle size, running Step 10 audits in WORKFLOW.md, or remediating
  performance regressions.
---

# Frontend Performance & Core Web Vitals

## 1. Purpose & Responsibilities

This skill owns the runtime, loading, and rendering performance contract in [`GUIDELINES.md`](../../frontend/GUIDELINES.md) (Section 3.E) and [`CHECKLISTS.md`](../../frontend/CHECKLISTS.md) (Section 5). It keeps React 19 + Tailwind CSS v4 applications fast in real user sessions (p75 field telemetry) without degrading visual craft or accessibility.

Core responsibilities:
- Meet **Core Web Vitals p75** thresholds: **LCP ≤ 2.5s**, **INP ≤ 200ms**, **CLS ≤ 0.1**.
- Engineer discoverable, zero-shift hero media (`<picture>` AVIF/WebP, `loading="eager"`, `fetchpriority="high"`, explicit dimensions) and shift-free webfont loading.
- Eliminate main-thread Long Tasks (>50ms) using **Long Animation Frames (LoAF)** diagnostics, `scheduler.yield()` (with fallback), Web Workers, and React Compiler-ready render purity.
- Keep JavaScript payloads lean via dynamic `import()` splitting, strict HTTP caching (`immutable` vs `no-cache` + `ETag`), guarded Speculation Rules, and clean `bfcache` lifecycle hygiene.

---

## 2. When to Use (and When to Hand Off to Sibling Skills)

### Load This Skill When
- Implementing hero images, media galleries, video/chart placeholders, or `@font-face` preloading (**Steps 5–9** of [`WORKFLOW.md`](../../frontend/WORKFLOW.md)).
- Optimizing heavy client filtering, large data tables, interactive latency, or bundle splitting.
- Running the **Step 10** performance audit or remediating Core Web Vitals regressions.

### Hand Off to Sibling Skills When

| Concern | Handoff Target |
| :--- | :--- |
| Motion Escalation Ladder (Tier 0→3), `<LazyMotion strict>`, GPU compositing, Three.js disposal | [`advanced-animations`](../advanced-animations/SKILL.md) |
| Responsive image breakpoints, fluid `clamp()`, and `@container` layout architecture | [`responsive-design`](../responsive-design/SKILL.md) |
| Component API architecture, virtualization integration, and 3rd-party registry bundle audits | [`premium-components`](../premium-components/SKILL.md) |
| Preserving keyboard focus, skip links, and live regions across lazy/deferred UI | [`frontend-accessibility`](../frontend-accessibility/SKILL.md) |
| Verifying skeletons, font fallback metrics, and image framing cause zero visual regression | [`visual-quality-review`](../visual-quality-review/SKILL.md) |

---

## 3. Detailed Implementation Guidelines

Consult [`references/core-web-vitals-playbook.md`](./references/core-web-vitals-playbook.md) for the full sub-part breakdown, LoAF diagnostic snippets, font metric overrides, Speculation Rules schema, and cache-header table.

### A. LCP ≤ 2.5s (Optimize All 4 Sub-Parts)
1. **Make the LCP element immediately discoverable in HTML:** Render the hero image via `<picture>` / `<img>` in initial markup—never hide it behind CSS `background-image` in an external stylesheet or a client-side `useEffect` fetch.
2. **Prioritize the LCP fetch:** Set `loading="eager"` and `fetchPriority="high"` on the single LCP image. **Never** apply `loading="lazy"` or `sizes="auto"` to an LCP image (both delay discovery/fetching until layout).
3. **Serve modern formats and right-sized widths:** Provide AVIF (`type="image/avif"`) → WebP (`type="image/webp"`) → JPEG/PNG fallback with explicit `srcSet` and `sizes`.
4. **Eliminate render delay:** Keep critical CSS lean, avoid gating above-the-fold UI behind full-page JS spinners or `opacity: 0` hydration curtains, and preload only the 1–2 above-the-fold WOFF2 font files with `crossorigin`.

### B. INP ≤ 200ms (Input Delay, Processing Duration, Presentation Delay)
1. **Diagnose with the LoAF API:** Inspect Long Animation Frames (`> 50ms`) via `PerformanceObserver({ type: "long-animation-frame" })` to attribute blocking frames directly to offending scripts, event handlers, or layout recalculations.
2. **Yield long main-thread tasks:** Break synchronous loops (sorting, filtering, bulk transforms) into small time-sliced chunks yielding via `scheduler.yield()` with a `setTimeout(..., 0)` fallback, or offload CPU-heavy work to a **Web Worker**.
3. **React 19 render hygiene & Compiler readiness:** Wrap non-urgent state updates (e.g., filtering a large ledger) in `useTransition` / `useDeferredValue`; keep render functions pure and immutable; never read/write `ref.current` during render; never fire React `setState` per frame inside `scroll` or `pointermove`.
4. **Control presentation cost:** Avoid interleaved DOM write/read layout thrashing; virtualize lists exceeding a few hundred rows; apply `content-visibility: auto` + `contain-intrinsic-size` to long below-the-fold sections.

### C. CLS ≤ 0.1 (Zero Unexpected Layout Shifts)
1. **Reserve exact geometry:** Always supply intrinsic `width` and `height` HTML attributes and/or CSS `aspect-ratio` on every image, video, map, chart, and embed.
2. **Prevent font swap shifts:** Use `font-display: optional` for zero-shift body typography where fallback persistence is acceptable, or pair `font-display: swap` with calibrated fallback metric overrides (`size-adjust`, `ascent-override`, `descent-override`, `line-gap-override`).
3. **Stabilize async surfaces:** Reserve explicit `min-h-*` or `aspect-ratio` tracks on loading skeletons, and render toasts/banners in top-layer or fixed overlays rather than pushing document content down after paint.

### D. Splitting, Speculation Rules, Caching & `bfcache`
- **Code splitting:** Lazy-load secondary routes, heavy modals, charts, and Tier 3 3D canvases with dynamic `import()` (`React.lazy` + `<Suspense>`).
- **Speculation Rules API:** Use `"eagerness": "moderate"` (hover/pointerdown intent) and explicitly exclude authentication, logout, checkout, and mutating endpoints (`"not": { "href_matches": ["/logout", "/auth/*", "/api/*"] }`).
- **HTTP caching:** Serve content-hashed build assets with `Cache-Control: public, max-age=31536000, immutable`; serve HTML entrypoints with `Cache-Control: no-cache` + strong `ETag`.
- **`bfcache` hygiene:** Never register `unload` listeners (use `pagehide` / `visibilitychange` + `sendBeacon()`); pause/close live WebSockets on `pagehide` and restore on `pageshow`; reserve `Cache-Control: no-store` strictly for sensitive PII/auth pages.

---

## 4. Best Practices

1. **Preload sparingly:** Preloading more than 1–2 critical resources (e.g., primary WOFF2 font + non-HTML LCP asset) congests early bandwidth and degrades LCP.
2. **Subset self-hosted fonts:** Ship WOFF2 with `unicode-range` subsets (e.g., Latin vs extended sets) rather than monolithic multi-megabyte font files.
3. **Always include `crossorigin` on font preloads:** Even for same-origin fonts, omitting `crossorigin` causes the browser to download the font twice.
4. **Cancel stale chunked work with `AbortSignal`:** Whenever a user types a new query or switches filters mid-chunk, abort the previous async loop before starting the next slice.
5. **Measure before micro-optimizing:** Profile with DevTools Performance (CPU 4× throttle) and production bundle analysis before adding manual `useMemo`/`useCallback` wrappers; prioritize React Compiler compatibility first.

---

## 5. Anti-Patterns (Avoid → Instead)

| Avoid | Instead |
| :--- | :--- |
| `<img src="/hero.jpg" loading="lazy" sizes="auto" />` on the LCP hero | `ResponsivePicture` with `priority="lcp"` (`loading="eager"`, `fetchPriority="high"`, explicit `sizes`, AVIF/WebP). |
| CSS `background-image: url(/hero.webp)` inside an external stylesheet for the primary hero | Semantic HTML `<picture><img>` immediately visible to the browser preload scanner. |
| Running a 180ms synchronous sort/filter directly inside an `onChange` or `onClick` handler | Keep input state immediate, wrap derived updates in `useTransition`, and chunk heavy work with `processInChunks()` (`scheduler.yield()`) or a Web Worker. |
| Calling `setScrollY(window.scrollY)` inside a `scroll` listener | CSS Scroll-Driven Animations, `IntersectionObserver`, or imperative refs / Motion `useScroll`. |
| Injecting an unsized banner or chart above existing content after an async API call | Reserve explicit `aspect-ratio` / `min-h-*` container slots or display transient notifications in an overlay layer. |
| `window.addEventListener("unload", sendMetrics)` disabling `bfcache` | `pagehide` / `visibilitychange` paired with `navigator.sendBeacon()`. |
| Broad Speculation Rules prerendering every `<a>` including `/logout` or state-mutating actions | `"eagerness": "moderate"` with explicit `"not"` exclusions for auth, logout, API, and `[data-no-prerender]` links. |
| Importing heavy charting, PDF, or 3D libraries eagerly at the app root | Route- or interaction-scoped dynamic `import()` behind `<Suspense>`. |

---

## 6. Core Pattern / Code Example

```tsx
import {
  ResponsivePicture,
  processInChunks,
} from "./examples/lcp-picture-and-yield";

export function CorridorHeroFrame() {
  return (
    <ResponsivePicture
      priority="lcp"
      src="/media/maarif-corridor-1280.jpg"
      avifSrcSet="/media/maarif-corridor-640.avif 640w, /media/maarif-corridor-1280.avif 1280w"
      webpSrcSet="/media/maarif-corridor-640.webp 640w, /media/maarif-corridor-1280.webp 1280w"
      sizes="(min-width: 1024px) 66vw, 100vw"
      width={1280}
      height={720}
      alt="Live camera feed framing boulevard corridor lanes"
      className="rounded-lg border border-border"
    />
  );
}

export async function scoreDetectionsNonBlocking(
  plates: readonly string[],
  signal: AbortSignal,
) {
  return processInChunks(
    plates,
    (plate) => plate.trim().toUpperCase(),
    { frameBudgetMs: 16, signal },
  );
}
```

See the complete, framework-portable React 19 + strict TypeScript implementations of `ResponsivePicture`, `yieldToMain()`, and `processInChunks()` in [`examples/lcp-picture-and-yield.tsx`](./examples/lcp-picture-and-yield.tsx).

---

## 7. Quality Requirements & Verification Steps

Before passing Step 10 of [`WORKFLOW.md`](../../frontend/WORKFLOW.md), verify every item in [`CHECKLISTS.md`](../../frontend/CHECKLISTS.md) Section 5:

1. **LCP audit:** Verify the LCP candidate in DevTools Performance/Lighthouse is discoverable in initial HTML, carries `loading="eager"` + `fetchpriority="high"`, serves AVIF/WebP, has explicit dimensions, and renders within **≤ 2.5s** under throttled mobile/desktop profiles.
2. **INP & LoAF check:** Exercise high-frequency controls (search filters, table sorting, tab switches, modals) under 4× CPU throttling; confirm interactions complete within **≤ 200ms** with zero Long Animation Frames attributable to unyielded JS loops or forced synchronous layouts.
3. **CLS inspection:** Record cold load + font arrival + async data arrival; confirm **CLS ≤ 0.1** (target `0.00`) with zero image/skeleton/font jumps.
4. **Bundle & splitting check:** Run production build (`npm run build`) and inspect chunk output to confirm heavy routes, charts, and 3D assets are split cleanly rather than bundled into the entry chunk.
5. **Caching & `bfcache` check:** Verify hashed assets receive immutable cache headers, HTML uses revalidation (`no-cache` + `ETag`), and DevTools Application → Back/forward cache reports zero blocking `unload` listeners.
6. **Typecheck & React Compiler safety:** Confirm `tsc --noEmit` passes with `strict: true`, zero `any`, and no ref mutations during render.

---

## 8. Official Documentation References

- [web.dev — Core Web Vitals Overview](https://web.dev/articles/vitals)
- [web.dev — Largest Contentful Paint (LCP)](https://web.dev/articles/lcp)
- [web.dev — Interaction to Next Paint (INP)](https://web.dev/articles/inp)
- [web.dev — Cumulative Layout Shift (CLS)](https://web.dev/articles/cls)
- [web.dev — Back/forward cache (`bfcache`)](https://web.dev/articles/bfcache)
- [MDN Web Docs — `PerformanceLongAnimationFrameTiming` (LoAF API)](https://developer.mozilla.org/en-US/docs/Web/API/PerformanceLongAnimationFrameTiming)
- [MDN Web Docs — `Scheduler.yield()`](https://developer.mozilla.org/en-US/docs/Web/API/Scheduler/yield)
- [MDN Web Docs — Speculation Rules API](https://developer.mozilla.org/en-US/docs/Web/API/Speculation_Rules_API)
- [React 19 Documentation](https://react.dev/)
- [Tailwind CSS v4 Documentation](https://tailwindcss.com/)
