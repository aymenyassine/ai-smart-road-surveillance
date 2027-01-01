import type { ComponentProps, ReactNode } from "react";

export interface EditorialMedia {
  readonly src: string;
  readonly alt: string;
  readonly width: number;
  readonly height: number;
  readonly caption?: string;
}

export interface EditorialDispatch {
  readonly id: string;
  readonly index: string;
  readonly category: string;
  readonly publishedAt: string;
  readonly title: string;
  readonly summary: string;
  readonly author: string;
  readonly readingMinutes: number;
  readonly href: string;
  readonly media: EditorialMedia;
}

export interface EditorialLinkRenderProps {
  readonly href: string;
  readonly className: string;
  readonly children: ReactNode;
}

export interface SwissSubgridEditorialProps extends ComponentProps<"section"> {
  readonly sectionIndex: string;
  readonly eyebrow: string;
  readonly heading: string;
  readonly lead: string;
  readonly dispatches: readonly EditorialDispatch[];
  /**
   * Optional router-agnostic link renderer (e.g. Next.js Link or React Router Link)
   * so this component remains strictly portable across RSC and SPA runtimes.
   */
  readonly renderLink?: (props: EditorialLinkRenderProps) => ReactNode;
}

type DesktopSpanClass =
  | "lg:col-span-12"
  | "lg:col-span-7"
  | "lg:col-span-5"
  | "lg:col-span-4"
  | "lg:col-span-3";

function cx(...classes: ReadonlyArray<string | undefined | false>): string {
  return classes.filter(Boolean).join(" ");
}

/**
 * Computes asymmetric 12-column Swiss track spans per 3-item band while guaranteeing
 * every row sums to exactly 12 columns (preventing exposed bg-border dead space).
 */
function resolveDesktopSpan(index: number, total: number): DesktopSpanClass {
  const bandStart = Math.floor(index / 3) * 3;
  const bandIndex = Math.floor(index / 3);
  const positionInBand = index - bandStart;
  const itemsInBand = Math.min(3, total - bandStart);

  if (itemsInBand === 1) {
    return "lg:col-span-12";
  }

  if (itemsInBand === 2) {
    return positionInBand === 0 ? "lg:col-span-7" : "lg:col-span-5";
  }

  // Alternate 5/4/3 and 4/5/3 rhythms across stacked bands for editorial cadence
  const evenBandSpans: readonly [DesktopSpanClass, DesktopSpanClass, DesktopSpanClass] = [
    "lg:col-span-5",
    "lg:col-span-4",
    "lg:col-span-3",
  ];
  const oddBandSpans: readonly [DesktopSpanClass, DesktopSpanClass, DesktopSpanClass] = [
    "lg:col-span-4",
    "lg:col-span-5",
    "lg:col-span-3",
  ];

  const bandSpans = bandIndex % 2 === 0 ? evenBandSpans : oddBandSpans;
  return bandSpans[positionInBand] ?? "lg:col-span-4";
}

const DEFAULT_LINK_CLASS =
  "group inline-flex min-h-9 items-center gap-2 text-sm font-medium text-foreground underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring outline-hidden pointer-coarse:min-h-11";

/**
 * Production asymmetric 12-column Swiss grid with exposed 1px hairlines and
 * 4-track CSS `subgrid` row alignment across uneven copy lengths.
 *
 * Compatible with Next.js App Router (Server Component) and Vite SPAs.
 * Swap `cx` for `cn` from `@/lib/utils` when integrating inside a shadcn/ui host.
 */
export function SwissSubgridEditorial({
  sectionIndex,
  eyebrow,
  heading,
  lead,
  dispatches,
  renderLink,
  className,
  ref,
  ...props
}: SwissSubgridEditorialProps) {
  const headingId = `swiss-editorial-${sectionIndex.replace(/[^a-zA-Z0-9_-]/g, "")}`;

  return (
    <section
      ref={ref}
      aria-labelledby={headingId}
      className={cx("bg-background py-16 text-foreground lg:py-24", className)}
      {...props}
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        {/* Asymmetric 4/8 editorial header band honoring Gestalt section rhythm */}
        <header className="grid grid-cols-1 items-end gap-6 pb-10 lg:grid-cols-12 lg:gap-8 lg:pb-12">
          <div className="min-w-0 space-y-2 lg:col-span-4">
            <p className="font-mono text-xs uppercase tracking-[0.08em] text-muted-foreground tabular-nums">
              {sectionIndex} / {eyebrow}
            </p>
            <p className="font-mono text-xs text-muted-foreground tabular-nums">
              {String(dispatches.length).padStart(2, "0")} dispatches indexed
            </p>
          </div>

          <div className="min-w-0 space-y-3 lg:col-span-8">
            <h2
              id={headingId}
              className="text-[clamp(1.75rem,1.25rem+1.8vw,2.75rem)] font-medium leading-[1.06] tracking-[-0.03em] text-balance"
            >
              {heading}
            </h2>
            <p className="max-w-[65ch] text-base leading-relaxed text-muted-foreground text-pretty">
              {lead}
            </p>
          </div>
        </header>

        {/* Exposed 1px hairline Swiss grid: bg-border + gap-px eliminates double-border seams */}
        <div className="grid grid-cols-1 gap-px border border-border bg-border lg:grid-cols-12">
          {dispatches.map((dispatch, idx) => {
            const spanClass = resolveDesktopSpan(idx, dispatches.length);
            const isLeadPriority = idx === 0;

            const actionLink = renderLink ? (
              renderLink({
                href: dispatch.href,
                className: DEFAULT_LINK_CLASS,
                children: (
                  <>
                    <span>Inspect report</span>
                    <span
                      aria-hidden="true"
                      className="transition-transform duration-150 group-hover:translate-x-0.5 motion-reduce:transition-none"
                    >
                      &rarr;
                    </span>
                  </>
                ),
              })
            ) : (
              <a href={dispatch.href} className={DEFAULT_LINK_CLASS}>
                <span>Inspect report</span>
                <span
                  aria-hidden="true"
                  className="transition-transform duration-150 group-hover:translate-x-0.5 motion-reduce:transition-none"
                >
                  &rarr;
                </span>
              </a>
            );

            return (
              <article
                key={dispatch.id}
                /* Exactly 4 direct children match lg:row-span-4 lg:grid-rows-subgrid.
                   lg:gap-y-0 cancels parent 1px row gap inside each card while preserving
                   1px horizontal hairlines between columns and stacked 3-item bands. */
                className={cx(
                  spanClass,
                  "grid min-w-0 grid-rows-[auto_1fr_auto_auto] bg-card text-start lg:row-span-4 lg:grid-rows-subgrid lg:gap-y-0"
                )}
              >
                {/* Subgrid Track 1: Index + Category + Date Metadata */}
                <header className="flex items-center justify-between gap-3 border-b border-border/60 px-5 py-3.5 lg:px-6">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="font-mono text-xs font-medium text-foreground tabular-nums">
                      {dispatch.index}
                    </span>
                    <span
                      aria-hidden="true"
                      className="h-3 w-px shrink-0 bg-border"
                    />
                    <span className="truncate font-mono text-xs uppercase tracking-[0.06em] text-muted-foreground">
                      {dispatch.category}
                    </span>
                  </div>
                  <time
                    dateTime={dispatch.publishedAt}
                    className="shrink-0 font-mono text-xs text-muted-foreground tabular-nums"
                  >
                    {dispatch.publishedAt}
                  </time>
                </header>

                {/* Subgrid Track 2: Heading + Summary (auto-equalized across all siblings) */}
                <div className="min-w-0 space-y-3 px-5 py-5 lg:px-6 lg:py-6">
                  <h3 className="text-xl font-medium leading-[1.2] tracking-[-0.02em] text-foreground text-balance">
                    {dispatch.title}
                  </h3>
                  <p className="max-w-[58ch] text-sm leading-relaxed text-muted-foreground text-pretty">
                    {dispatch.summary}
                  </p>
                </div>

                {/* Subgrid Track 3: Aspect-Locked Media Frame (aligned horizontally across row) */}
                <figure className="min-w-0 px-5 pb-5 lg:px-6 lg:pb-6">
                  <div className="overflow-hidden border border-border bg-muted">
                    <img
                      src={dispatch.media.src}
                      alt={dispatch.media.alt}
                      width={dispatch.media.width}
                      height={dispatch.media.height}
                      loading={isLeadPriority ? "eager" : "lazy"}
                      decoding={isLeadPriority ? "sync" : "async"}
                      className="aspect-[16/10] w-full object-cover"
                    />
                  </div>
                  {dispatch.media.caption ? (
                    <figcaption className="mt-2 font-mono text-xs text-muted-foreground">
                      {dispatch.media.caption}
                    </figcaption>
                  ) : null}
                </figure>

                {/* Subgrid Track 4: Flush Footer Bar */}
                <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-5 py-3.5 lg:px-6">
                  <div className="min-w-0 text-xs text-muted-foreground">
                    <span className="font-medium text-foreground">
                      {dispatch.author}
                    </span>
                    <span className="px-1.5" aria-hidden="true">
                      &middot;
                    </span>
                    <span className="font-mono tabular-nums">
                      {dispatch.readingMinutes} min
                    </span>
                  </div>
                  {actionLink}
                </footer>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
