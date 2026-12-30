import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "../../lib/cn";

export const metricCardVariants = cva(
  [
    "@container/metric flex min-w-0 flex-col gap-3 rounded-lg border bg-card p-5 text-card-foreground",
  ],
  {
    variants: {
      tone: {
        default: "border-border",
        info: "border-border",
        success: "border-border",
        warning: "border-border",
        danger: "border-border",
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
  icon?: ReactNode;
}

export function MetricCard({
  label,
  value,
  detail,
  icon,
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
      <div className="flex items-start justify-between gap-2">
        <span className="text-sm font-medium leading-snug text-muted-foreground">{label}</span>
        {icon && <span aria-hidden="true" className={cn("flex size-9 shrink-0 items-center justify-center rounded-lg", resolvedTone === "danger" ? "bg-danger-surface text-danger-foreground" : resolvedTone === "warning" ? "bg-warning-surface text-warning-foreground" : "bg-accent text-accent-foreground")}>{icon}</span>}
      </div>
      <strong className="type-kpi tabular-nums leading-none text-foreground">{value}</strong>
      {detail !== undefined && (
        <span className="text-xs leading-relaxed text-muted-foreground">
          {detail}
        </span>
      )}
    </article>
  );
}
