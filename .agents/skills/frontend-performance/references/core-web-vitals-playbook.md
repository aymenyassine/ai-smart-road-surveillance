# Core Web Vitals (p75) & Runtime Performance Playbook

Technical reference supporting [`frontend-performance/SKILL.md`](../SKILL.md) and [`GUIDELINES.md`](../../../frontend/GUIDELINES.md) Section 3.E. All targets reflect **75th percentile (p75)** real-user field performance.

---

## 1. Largest Contentful Paint (LCP ≤ 2.5s) — The 4 Sub-Parts

Every LCP optimization maps directly to one of four sequential time slices:

| Sub-Part | Healthy Budget Share | Primary Failure Modes | Concrete Engineering Remedies |
| :--- | :---: | :--- | :--- |
| **1. Time to First Byte (TTFB)** | ~40% (≤ 800ms) | Multi-hop redirects, uncached SSR queries, cold origin hops | Serve static/edge HTML where possible, stream SSR shells, eliminate redirect chains, use HTTP/2+ and `103 Early Hints` for critical CSS/fonts. |
| **2. Resource Load Delay** | < 10% | Hero loaded via JS `fetch`/`useEffect`, external CSS `background-image`, `loading="lazy"`, or `sizes="auto"` | Place `<picture><img>` directly in initial HTML; enforce `loading="eager"` and `fetchpriority="high"`; never apply `loading="lazy"` or `sizes="auto"` to the LCP image (browsers require `loading="lazy"` for `sizes="auto"`, delaying fetch until layout). |
| **3. Resource Load Duration** | ~40% | Oversized PNG/JPEG, missing responsive `srcSet`/`sizes`, unoptimized compression | Use `<picture>` with AVIF (`image/avif`) → WebP (`image/webp`) → JPEG fallback, accurate `sizes`, CDN width transforms, and sensible quality encoding. |
| **4. Element Render Delay** | < 10% | Render-blocking `<script>`/`<link>`, client-side hydration spinner hiding hero, `opacity: 0` mount animation delaying first paint | Defer non-critical scripts, inline minimal critical styles if needed, avoid hiding hero text/media behind client-only mount states, preload primary WOFF2 font (`crossorigin`) when the LCP element is text. |

### Preload Hygiene Rule
- If the LCP image is already a direct `<picture><img>` in initial HTML with `fetchpriority="high"`, the HTML preload scanner discovers it automatically.
- Use `<link rel="preload" as="image" imagesrcset="..." imagesizes="..." fetchpriority="high">` **only** when the hero asset is not statically discoverable in the initial HTML markup.

---

## 2. Interaction to Next Paint (INP ≤ 200ms) — The 3 Phases

INP measures the full latency from user input (click, tap, keydown) to the **next visual frame painted**:

1. **Input Delay:** Time between hardware event arrival and the event callback starting. Caused by overlapping main-thread Long Tasks (>50ms) from hydration, background polling, or JSON parsing.
2. **Processing Duration:** Time spent executing JavaScript event listeners and React state updates.
3. **Presentation Delay:** Time spent recalculating CSS styles, running layout, painting layers, and compositing the next frame.

### Diagnosing Blocking Frames with the LoAF API
The **Long Animation Frames (LoAF) API** supersedes legacy Long Tasks by linking frames > 50ms directly to render timing and individual scripts:

```ts
export function observeLongAnimationFrames(
  onBlockingFrame: (summary: {
    durationMs: number;
    blockingDurationMs: number;
    styleAndLayoutMs: number;
    culprits: readonly string[];
  }) => void,
): () => void {
  if (
    typeof PerformanceObserver === "undefined" ||
    !PerformanceObserver.supportedEntryTypes?.includes("long-animation-frame")
  ) {
    return () => {};
  }

  interface LoAFScriptTiming {
    readonly invoker: string;
    readonly sourceURL: string;
    readonly sourceFunctionName: string;
    readonly duration: number;
  }

  interface LoAFEntry extends PerformanceEntry {
    readonly blockingDuration: number;
    readonly renderStart: number;
    readonly styleAndLayoutStart: number;
    readonly scripts: readonly LoAFScriptTiming[];
  }

  const observer = new PerformanceObserver((list) => {
    for (const rawEntry of list.getEntries()) {
      const entry = rawEntry as LoAFEntry;
      if (entry.blockingDuration <= 0) continue;

      const culprits = entry.scripts
        .filter((script) => script.duration >= 16)
        .map(
          (script) =>
            `${script.invoker || "script"} -> ${script.sourceFunctionName || "anonymous"} (${script.sourceURL || "inline"})`,
        );

      onBlockingFrame({
        durationMs: Math.round(entry.duration),
        blockingDurationMs: Math.round(entry.blockingDuration),
        styleAndLayoutMs:
          entry.styleAndLayoutStart > 0
            ? Math.round(entry.startTime + entry.duration - entry.styleAndLayoutStart)
            : 0,
        culprits,
      });
    }
  });

  observer.observe({ type: "long-animation-frame", buffered: true });
  return () => observer.disconnect();
}
```

### Main-Thread Yielding & Offloading Strategy
- **Prioritized Yielding (`scheduler.yield()`):** Yields control to paint pending frames and process user input, then resumes the continuation ahead of unrelated background macrotasks. Always ship a `setTimeout(..., 0)` fallback for browsers without `scheduler.yield()` (implemented in [`../examples/lcp-picture-and-yield.tsx`](../examples/lcp-picture-and-yield.tsx)).
- **Web Workers:** Move deterministic CPU-bound work (CSV/JSON export, spatial indexing, fuzzy search across > 10k rows, image/canvas transforms) off the main thread completely.
- **Presentation Delay Reduction:**
  - Never interleave DOM writes (`el.style.width = ...`) with layout reads (`el.offsetHeight`, `getBoundingClientRect()`) inside loops.
  - Keep active DOM trees compact (virtualize tables/feeds beyond a few hundred rows).
  - Apply `content-visibility: auto; contain-intrinsic-size: auto 480px;` to long below-the-fold sections.

### React 19 Render Hygiene & React Compiler Readiness
- **Separate urgent from non-urgent updates:** Keep typed input values synchronous while wrapping expensive list filtering/sorting in `useTransition` (`startTransition`) or `useDeferredValue`.
- **Zero per-frame `setState`:** Never update React state inside `scroll`, `resize`, or `pointermove` listeners; use CSS Scroll-Driven Animations, `IntersectionObserver`, or imperative refs.
- **React Compiler v1.0 readiness:** Keep component bodies pure and idempotent, treat props/state as strictly immutable, never read or mutate `ref.current` during render, and keep side effects inside event handlers or `useEffect` cleanups so automatic fine-grained memoization works reliably.

---

## 3. Cumulative Layout Shift (CLS ≤ 0.1)

### A. Explicit Media & Slot Geometry
- Every `<img>`, `<video>`, `<iframe>`, chart canvas, and map viewport MUST declare intrinsic `width` + `height` attributes and/or CSS `aspect-ratio`.
- Async banners, alerts, and notifications should render in fixed/top-layer containers rather than inserting above scrolled content.
- Loading skeletons must match the final content's grid tracks, padding, and line-height metrics so hydration produces zero vertical jump.

### B. Webfont Loading (`optional` vs `swap` + Metric Overrides)

| Strategy | CLS Risk | Visual Trade-off | Best Used For |
| :--- | :---: | :--- | :--- |
| **`font-display: optional`** | **Zero (`0.00`)** | Uses webfont if cached or arrives within ~100ms; otherwise keeps fallback until next navigation. | Body text in high-density dashboards and performance-critical apps. |
| **`font-display: swap` + Metric Overrides** | **Near-Zero** | Always displays brand webfont once loaded while preserving nearly identical line heights and wraps during swap. | Brand display headings and editorial typography where the custom typeface is mandatory. |

Example self-hosted WOFF2 preload + metric-adjusted fallback declaration:

```html
<link
  rel="preload"
  href="/fonts/inter-var-latin.woff2"
  as="font"
  type="font/woff2"
  crossorigin
/>
```

```css
@font-face {
  font-family: "Inter Fallback";
  src: local("Arial"), local("Helvetica Neue");
  size-adjust: 107%;
  ascent-override: 90%;
  descent-override: 22%;
  line-gap-override: 0%;
}

@font-face {
  font-family: "Inter";
  src: url("/fonts/inter-var-latin.woff2") format("woff2");
  font-weight: 100 900;
  font-style: normal;
  font-display: swap;
  unicode-range: U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA,
    U+02DC, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215,
    U+FEFF, U+FFFD;
}
```

---

## 4. Code Splitting, Speculation Rules, Caching & `bfcache`

### A. Dynamic `import()` Splitting
- Split route views, heavy secondary modals, rich-text editors, charting packages, and Tier 3 Three.js canvases (`ssr: false`) via dynamic `import()`.
- Trigger prefetching of heavy interactive chunks on intent (`onPointerEnter` / `onFocus`) when instant modal responsiveness matters.

### B. Speculation Rules API (Safe Progressive Enhancement)
Use `"eagerness": "moderate"` (activates on ~200ms hover or pointerdown) and **always exclude auth, logout, API, download, and mutating endpoints**:

```html
<script type="speculationrules">
{
  "prerender": [
    {
      "where": {
        "and": [
          { "href_matches": "/*" },
          { "not": { "href_matches": "/logout" } },
          { "not": { "href_matches": "/auth/*" } },
          { "not": { "href_matches": "/api/*" } },
          { "not": { "href_matches": "/*\\?*action=*" } },
          { "not": { "selector_matches": "[data-no-prerender], [download]" } }
        ]
      },
      "eagerness": "moderate"
    }
  ]
}
</script>
```

> **Analytics Note:** Guard client analytics beacons against counting unactivated prerenders by waiting for `document.prerendering === false` (or the `prerenderingchange` event).

### C. HTTP Caching Strategy

| Asset Class | Recommended `Cache-Control` Header | Rationale |
| :--- | :--- | :--- |
| Content-hashed JS, CSS, WOFF2, versioned images (`/assets/main.[hash].js`) | `public, max-age=31536000, immutable` | Zero revalidation round-trips; filenames change on every build. |
| HTML documents (`index.html`, SSR public pages) & unhashed manifests | `no-cache` + strong `ETag` (or CDN `s-maxage` + `stale-while-revalidate`) | Browser always revalidates cheaply (`304 Not Modified`), preventing stale HTML from requesting deleted JS chunks. |
| Sensitive authenticated HTML / PII API payloads | `private, no-store` | Prevents shared proxy or disk caching of sensitive user data. |

### D. Back/Forward Cache (`bfcache`) Hygiene
Instant Back/Forward navigation dramatically improves real-user LCP and INP:
1. **Never attach `unload` listeners** (they unconditionally disqualify `bfcache` across browsers). Use `pagehide` and `visibilitychange` with `navigator.sendBeacon()`.
2. **Avoid persistent `beforeunload` listeners:** Attach only while an unsaved form is dirty, and immediately remove once saved/reset.
3. **Pause live handles on `pagehide`:** Close or detach open WebSockets, SSE streams, and active IndexedDB transactions on `pagehide`, then restore cleanly in `pageshow` when `event.persisted === true`.
4. **Do not apply `Cache-Control: no-store` to public non-sensitive pages**, as `no-store` prevents `bfcache` restoration in most browser configurations.
