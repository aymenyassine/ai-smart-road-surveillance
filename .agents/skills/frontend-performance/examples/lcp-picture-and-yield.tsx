import type { ImgHTMLAttributes, Ref } from "react";

interface ResponsivePictureBaseProps
  extends Omit<
    ImgHTMLAttributes<HTMLImageElement>,
    "src" | "srcSet" | "sizes" | "width" | "height" | "alt" | "loading" | "fetchPriority"
  > {
  /** Fallback image URL (JPEG/PNG/WebP). */
  src: string;
  /** Optional responsive `srcSet` for the fallback `<img>` format. */
  fallbackSrcSet?: string;
  /** Responsive AVIF `srcSet` rendered as the first `<source type="image/avif">`. */
  avifSrcSet?: string;
  /** Responsive WebP `srcSet` rendered as the second `<source type="image/webp">`. */
  webpSrcSet?: string;
  /** Intrinsic image width in CSS pixels (required to prevent CLS). */
  width: number;
  /** Intrinsic image height in CSS pixels (required to prevent CLS). */
  height: number;
  /** Accessible alt text (use empty string `""` strictly for decorative images). */
  alt: string;
  /** Optional CSS `aspect-ratio` override (defaults to `${width} / ${height}`). */
  aspectRatio?: string;
  /** Additional classes applied to the outer `<picture>` wrapper. */
  pictureClassName?: string;
  /** React 19 regular `ref` prop forwarding to the inner `<img>` element. */
  ref?: Ref<HTMLImageElement>;
}

interface LcpPictureProps extends ResponsivePictureBaseProps {
  /**
   * LCP hero mode: enforces `loading="eager"`, `fetchPriority="high"`, and
   * strips `sizes="auto"` at runtime so the browser preload scanner fetches immediately.
   */
  priority: "lcp";
  /** Explicit responsive `sizes` descriptor (never pass `"auto"` on an LCP image). */
  sizes?: string;
}

interface DeferredPictureProps extends ResponsivePictureBaseProps {
  /**
   * Offscreen/below-the-fold mode (`"lazy"` default) or eager non-LCP image (`"eager"`).
   */
  priority?: "lazy" | "eager";
  /** Responsive `sizes` descriptor (`"auto"` permitted only when `priority` is `"lazy"`). */
  sizes?: string;
}

export type ResponsivePictureProps = LcpPictureProps | DeferredPictureProps;

/**
 * Framework-portable `<picture>` component enforcing Core Web Vitals invariants:
 * - LCP mode (`priority="lcp"`): forces `loading="eager"`, `fetchPriority="high"`,
 *   and prevents `sizes="auto"` from stalling preload discovery.
 * - Offscreen mode (`priority="lazy"`): defers network fetch and sets `decoding="async"`.
 * - Always renders explicit `width`, `height`, and `aspectRatio` so CLS stays `0.00`.
 * - Serves AVIF -> WebP -> fallback sources using zero framework-specific imports.
 */
export function ResponsivePicture({
  priority = "lazy",
  src,
  fallbackSrcSet,
  avifSrcSet,
  webpSrcSet,
  sizes,
  width,
  height,
  alt,
  aspectRatio,
  pictureClassName = "",
  className = "",
  decoding,
  style,
  ref,
  ...imgProps
}: ResponsivePictureProps) {
  const isLcp = priority === "lcp";
  const resolvedLoading = isLcp || priority === "eager" ? "eager" : "lazy";
  const resolvedFetchPriority = isLcp ? "high" : "auto";
  const resolvedDecoding = decoding ?? (isLcp ? "sync" : "async");
  const resolvedSizes =
    isLcp && sizes?.trim().toLowerCase() === "auto" ? undefined : sizes;
  const resolvedAspectRatio = aspectRatio ?? `${width} / ${height}`;

  return (
    <picture
      data-slot="responsive-picture"
      className={["block overflow-hidden bg-muted", pictureClassName]
        .filter(Boolean)
        .join(" ")}
      style={{ aspectRatio: resolvedAspectRatio }}
    >
      {avifSrcSet ? (
        <source type="image/avif" srcSet={avifSrcSet} sizes={resolvedSizes} />
      ) : null}
      {webpSrcSet ? (
        <source type="image/webp" srcSet={webpSrcSet} sizes={resolvedSizes} />
      ) : null}
      <img
        ref={ref}
        src={src}
        srcSet={fallbackSrcSet}
        sizes={resolvedSizes}
        width={width}
        height={height}
        alt={alt}
        loading={resolvedLoading}
        fetchPriority={resolvedFetchPriority}
        decoding={resolvedDecoding}
        style={{ aspectRatio: resolvedAspectRatio, ...style }}
        className={[
          "block size-full object-cover",
          className,
        ]
          .filter(Boolean)
          .join(" ")}
        {...imgProps}
      />
    </picture>
  );
}

interface SchedulerWithYield {
  yield: () => Promise<void>;
}

function getSchedulerYield(): (() => Promise<void>) | null {
  const globalRecord = globalThis as {
    readonly scheduler?: Partial<SchedulerWithYield>;
  };

  const yieldFn = globalRecord.scheduler?.yield;
  if (typeof yieldFn === "function") {
    return () => yieldFn.call(globalRecord.scheduler);
  }
  return null;
}

/**
 * Yields control back to the browser main thread so pending user inputs and
 * visual frames can paint before resuming long-running work (INP <= 200ms).
 *
 * Uses `scheduler.yield()` when available to preserve continuation priority,
 * falling back cleanly to a zero-delay macrotask (`setTimeout(..., 0)`).
 */
export function yieldToMain(signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    return Promise.reject(
      signal.reason instanceof Error
        ? signal.reason
        : new DOMException("Aborted", "AbortError"),
    );
  }

  const nativeYield = getSchedulerYield();
  if (nativeYield) {
    return nativeYield().then(() => {
      if (signal?.aborted) {
        throw signal.reason instanceof Error
          ? signal.reason
          : new DOMException("Aborted", "AbortError");
      }
    });
  }

  return new Promise<void>((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timerId);
      reject(
        signal?.reason instanceof Error
          ? signal.reason
          : new DOMException("Aborted", "AbortError"),
      );
    };

    const timerId = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, 0);

    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

export interface ProcessInChunksOptions {
  /**
   * Maximum synchronous time slice (ms) before yielding to the main thread.
   * Keep comfortably below the 50ms Long Task threshold (defaults to `16ms`).
   */
  frameBudgetMs?: number;
  /** Optional `AbortSignal` to cancel stale work when newer user input arrives. */
  signal?: AbortSignal;
  /** Optional progress callback invoked after each yielded chunk. */
  onProgress?: (completed: number, total: number) => void;
}

/**
 * Processes an array incrementally across non-blocking main-thread slices,
 * yielding via `yieldToMain()` whenever the elapsed slice reaches `frameBudgetMs`.
 */
export async function processInChunks<TItem, TResult>(
  items: readonly TItem[],
  processItem: (item: TItem, index: number) => TResult,
  options: ProcessInChunksOptions = {},
): Promise<TResult[]> {
  const { frameBudgetMs = 16, signal, onProgress } = options;
  const budget = Math.max(4, Math.min(frameBudgetMs, 40));
  const total = items.length;
  const results: TResult[] = [];

  let sliceStart = performance.now();

  for (const [index, item] of items.entries()) {
    if (signal?.aborted) {
      throw signal.reason instanceof Error
        ? signal.reason
        : new DOMException("Aborted", "AbortError");
    }

    results.push(processItem(item, index));

    const isLastItem = index === total - 1;
    if (!isLastItem && performance.now() - sliceStart >= budget) {
      onProgress?.(index + 1, total);
      await yieldToMain(signal);
      sliceStart = performance.now();
    }
  }

  onProgress?.(total, total);
  return results;
}
