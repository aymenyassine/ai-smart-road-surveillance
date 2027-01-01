import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "../../lib/cn";

export const metricCardVariants = cva(
  [
    "@container/metric flex min-w-0 flex-col gap-1.5 rounded-xl border bg-card p-4 text-card-foreground",
    "shadow-[inset_0_1px_0_0_var(--bezel-highlight)]",
  ],
  {
    variants: {
      tone: {
        default: "border-border",
        info: "border-info/35",
        success: "border-success/35",
        warning: "border-warning/35",
        danger: "border-destructive/35",
      },
    },
    defaultVariants: {
      tone: "default",
    },
  },
);

export type MetricCardTone = NonNullable<
  VariantProps<typeof metricCardVariants>["tone"]
>;

export interface MetricCardProps
  extends ComponentProps<"article">,
    VariantProps<typeof metricCardVariants> {
  label: string;
  value: string;
  detail?: string;
}

export function MetricCard({
  label,
  value,
  detail,
  tone = "default",
  className,
  ref,
  ...props
}: MetricCardProps) {
  const resolvedTone: MetricCardTone = tone ?? "default";

  return (
    <article
      ref={ref}
      data-slot="metric-card"
      data-tone={resolvedTone}
      className={cn(metricCardVariants({ tone: resolvedTone }), className)}
      {...props}
    >
      <span className="type-eyebrow text-muted-foreground">{label}</span>
      <strong className="type-kpi tabular-nums text-foreground">{value}</strong>
      {detail !== undefined && (
        <span className="text-xs leading-relaxed text-muted-foreground">
          {detail}
        </span>
      )}
    </article>
  );
}
