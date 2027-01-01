import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "../../lib/cn";

export const statusBadgeVariants = cva(
  [
    "inline-flex items-center gap-1.5 rounded-sm border px-2 py-0.5",
    "text-[11px] font-semibold leading-4 whitespace-nowrap tabular-nums",
  ],
  {
    variants: {
      tone: {
        neutral: "border-border bg-muted text-muted-foreground",
        info: "border-info/35 bg-info-surface text-info-foreground",
        success: "border-success/35 bg-success-surface text-success-foreground",
        warning: "border-warning/35 bg-warning-surface text-warning-foreground",
        danger:
          "border-destructive/35 bg-destructive-surface text-destructive-foreground",
      },
    },
    defaultVariants: {
      tone: "neutral",
    },
  },
);

export type StatusBadgeTone = NonNullable<
  VariantProps<typeof statusBadgeVariants>["tone"]
>;

export interface StatusBadgeProps
  extends ComponentProps<"span">,
    VariantProps<typeof statusBadgeVariants> {
  dot?: boolean;
}

export function StatusBadge({
  children,
  tone = "neutral",
  dot = false,
  className,
  ref,
  ...props
}: StatusBadgeProps) {
  const resolvedTone: StatusBadgeTone = tone ?? "neutral";

  return (
    <span
      ref={ref}
      data-slot="status-badge"
      data-tone={resolvedTone}
      className={cn(statusBadgeVariants({ tone: resolvedTone }), className)}
      {...props}
    >
      {dot && (
        <span
          className="size-1.5 shrink-0 rounded-full bg-current"
          aria-hidden="true"
        />
      )}
      {children}
    </span>
  );
}
