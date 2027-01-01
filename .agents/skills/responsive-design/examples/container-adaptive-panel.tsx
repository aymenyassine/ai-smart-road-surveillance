import type { ComponentProps, ReactNode } from "react";

export type PanelStatusTone = "nominal" | "warning" | "critical" | "info";

export interface MetricBreakdownItem {
  readonly id: string;
  readonly label: string;
  readonly value: string;
  /** Normalized 0..100 ratio for subtle inline capacity/proportion bar. */
  readonly ratioPercent?: number;
}

export interface ContainerAdaptivePanelProps extends ComponentProps<"article"> {
  readonly code: string;
  readonly title: string;
  readonly statusLabel: string;
  readonly statusTone: PanelStatusTone;
  readonly primaryValue: string;
  readonly primaryUnit?: string;
  readonly deltaLabel: string;
  readonly updatedAt: string;
  readonly breakdown: readonly MetricBreakdownItem[];
  readonly actionLabel: string;
  readonly onAction?: () => void;
  /** Optional custom action slot (e.g. framework router link) preserving RSC/SPA portability. */
  readonly actionSlot?: ReactNode;
}

function cx(...classes: ReadonlyArray<string | undefined | false>): string {
  return classes.filter(Boolean).join(" ");
}

const STATUS_TONE_CLASSES: Readonly<Record<PanelStatusTone, { dot: string; text: string }>> = {
  nominal: {
    dot: "bg-success",
    text: "text-success",
  },
  warning: {
    dot: "bg-warning",
    text: "text-warning",
  },
  critical: {
    dot: "bg-destructive",
    text: "text-destructive",
  },
  info: {
    dot: "bg-info",
    text: "text-info",
  },
};

function clampPercent(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

/**
 * Container-adaptive operational metric panel driven exclusively by Tailwind CSS v4
 * named container queries (`@container/panel`) and zoom-safe `cqi` fluid scales.
 *
 * Adapts smoothly across 3 geometries with ZERO `ResizeObserver` or viewport media queries:
 * 1. Narrow sidebar widget (`< 24rem` / `@max-sm/panel`): stacked card, 2-col sub-metrics, full-width CTA.
 * 2. Medium grid module (`@sm/panel:` >= `24rem`): split header, 3-col hairline sub-metrics, inline CTA.
 * 3. Full-width analytical strip (`@lg/panel:` >= `32rem`): 3-zone horizontal strip with vertical hairlines.
 *
 * Usage example (same component mounted in two completely different container widths simultaneously):
 * ```tsx
 * <aside className="w-72">
 *   <ContainerAdaptivePanel {...props} />
 * </aside>
 * <main className="flex-1">
 *   <ContainerAdaptivePanel {...props} />
 * </main>
 * ```
 */
export function ContainerAdaptivePanel({
  code,
  title,
  statusLabel,
  statusTone,
  primaryValue,
  primaryUnit,
  deltaLabel,
  updatedAt,
  breakdown,
  actionLabel,
  onAction,
  actionSlot,
  className,
  ref,
  ...props
}: ContainerAdaptivePanelProps) {
  const tone = STATUS_TONE_CLASSES[statusTone];

  return (
    /* Outer element declares the named inline-size container; descendants query `@sm/panel:` & `@lg/panel:` */
    <article
      ref={ref}
      className={cx(
        "@container/panel min-w-0 border border-border bg-card text-foreground shadow-[inset_0_1px_0_0_color-mix(in_oklch,var(--foreground)_6%,transparent)]",
        className
      )}
      {...props}
    >
      {/* Fluid container padding scales smoothly with `cqi` while preserving `rem` zoom floor */}
      <div className="grid grid-cols-1 gap-4 p-[clamp(0.875rem,0.65rem+2cqi,1.5rem)] @lg/panel:grid-cols-[minmax(0,1.25fr)_minmax(0,1.55fr)_auto] @lg/panel:items-center @lg/panel:gap-5">
        {/* Zone 1: Identity, Status & Primary KPI */}
        <div className="min-w-0 space-y-2.5">
          <header className="flex flex-wrap items-center justify-between gap-2 @lg/panel:justify-start">
            <div className="flex min-w-0 items-center gap-2">
              <span className="font-mono text-xs text-muted-foreground tabular-nums">
                {code}
              </span>
              <span aria-hidden="true" className="h-3 w-px shrink-0 bg-border" />
              <h3 className="truncate text-sm font-medium tracking-[-0.015em] text-foreground">
                {title}
              </h3>
            </div>

            <span className="inline-flex shrink-0 items-center gap-1.5 border border-border bg-background px-2 py-0.5 font-mono text-[11px] uppercase tracking-[0.06em]">
              <span
                aria-hidden="true"
                className={cx("size-1.5 rounded-full", tone.dot)}
              />
              <span className={tone.text}>{statusLabel}</span>
            </span>
          </header>

          <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
            {/* Zoom-safe `rem + cqi` fluid KPI scale (WCAG 1.4.4 compliant) */}
            <p className="font-mono text-[clamp(1.5rem,1.1rem+3cqi,2.375rem)] font-semibold leading-none tracking-[-0.03em] text-foreground tabular-nums">
              {primaryValue}
              {primaryUnit ? (
                <span className="ms-1 text-[0.55em] font-normal text-muted-foreground">
                  {primaryUnit}
                </span>
              ) : null}
            </p>
            <span className="font-mono text-xs text-muted-foreground tabular-nums">
              {deltaLabel}
            </span>
          </div>

          <p className="font-mono text-[11px] text-muted-foreground tabular-nums">
            Updated {updatedAt}
          </p>
        </div>

        {/* Zone 2: Adaptive Sub-Metric Breakdown (2-col narrow -> 3-col medium -> inline hairline strip wide) */}
        <dl
          className={cx(
            "grid min-w-0 grid-cols-2 gap-px border border-border bg-border @lg/panel:gap-4 @lg/panel:border-y-0 @lg/panel:border-e-0 @lg/panel:border-s @lg/panel:border-border @lg/panel:bg-transparent @lg/panel:ps-5",
            breakdown.length === 2 ? "@sm/panel:grid-cols-2" : "@sm/panel:grid-cols-3"
          )}
        >
          {breakdown.map((item, idx) => {
            const safeRatio =
              item.ratioPercent !== undefined ? clampPercent(item.ratioPercent) : undefined;
            const spansFullNarrowRow =
              breakdown.length % 2 === 1 && idx === breakdown.length - 1;

            return (
              <div
                key={item.id}
                className={cx(
                  "min-w-0 space-y-1.5 bg-background p-2.5 @lg/panel:bg-transparent @lg/panel:p-0",
                  spansFullNarrowRow && "col-span-2 @sm/panel:col-span-1"
                )}
              >
                <dt className="truncate font-mono text-[11px] uppercase tracking-[0.05em] text-muted-foreground">
                  {item.label}
                </dt>
                <dd className="font-mono text-sm font-medium text-foreground tabular-nums">
                  {item.value}
                </dd>
                {safeRatio !== undefined ? (
                  <div
                    aria-hidden="true"
                    className="h-1 w-full overflow-hidden bg-muted"
                  >
                    <div
                      className="h-full bg-primary/70"
                      style={{ width: `${safeRatio}%` }}
                    />
                  </div>
                ) : null}
              </div>
            );
          })}
        </dl>

        {/* Zone 3: Action Control (full-width narrow -> compact inline medium/wide; >=44px on coarse touch) */}
        <div className="flex min-w-0 items-center justify-end border-t border-border pt-3 @sm/panel:border-t-0 @sm/panel:pt-0 @lg/panel:border-s @lg/panel:border-border @lg/panel:ps-5">
          {actionSlot ?? (
            <button
              type="button"
              onClick={onAction}
              className="inline-flex min-h-9 w-full items-center justify-center gap-2 border border-border bg-background px-3.5 text-sm font-medium text-foreground transition-colors duration-150 hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring outline-hidden pointer-coarse:min-h-11 pointer-coarse:px-4 motion-reduce:transition-none @sm/panel:w-auto"
            >
              <span>{actionLabel}</span>
              <span aria-hidden="true">&rarr;</span>
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
