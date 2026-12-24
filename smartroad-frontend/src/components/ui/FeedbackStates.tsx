import { AlertTriangle } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "../../lib/cn";

export interface EmptyStateProps extends ComponentProps<"div"> {
  title: string;
  description?: string;
  icon?: ReactNode;
  action?: ReactNode;
}

export function EmptyState({
  title,
  description,
  icon,
  action,
  className,
  ref,
  ...props
}: EmptyStateProps) {
  return (
    <div
      ref={ref}
      data-slot="empty-state"
      className={cn(
        "flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-border bg-muted/20 px-6 py-10 text-center",
        className,
      )}
      {...props}
    >
      {icon !== undefined && (
        <div
          className="flex size-10 items-center justify-center rounded-lg border border-border bg-card text-muted-foreground"
          aria-hidden="true"
        >
          {icon}
        </div>
      )}
      <div className="space-y-1">
        <p className="text-sm font-semibold text-foreground">{title}</p>
        {description !== undefined && (
          <p className="max-w-md text-xs leading-relaxed text-muted-foreground text-pretty">
            {description}
          </p>
        )}
      </div>
      {action !== undefined && <div className="pt-1">{action}</div>}
    </div>
  );
}

export interface ErrorAlertProps extends ComponentProps<"div"> {
  title?: string;
  message: string;
  retryAction?: ReactNode;
}

export function ErrorAlert({
  title,
  message,
  retryAction,
  className,
  ref,
  ...props
}: ErrorAlertProps) {
  return (
    <div
      ref={ref}
      role="alert"
      data-slot="error-alert"
      className={cn(
        "flex flex-wrap items-start justify-between gap-3 rounded-xl border border-destructive/40 bg-destructive-surface px-4 py-3.5 text-destructive-foreground",
        className,
      )}
      {...props}
    >
      <div className="flex items-start gap-2.5">
        <AlertTriangle
          className="mt-0.5 size-4 shrink-0 text-destructive"
          aria-hidden="true"
        />
        <div className="space-y-0.5">
          {title !== undefined && (
            <p className="text-sm font-semibold leading-snug">{title}</p>
          )}
          <p className="text-xs leading-relaxed opacity-90">{message}</p>
        </div>
      </div>
      {retryAction !== undefined && (
        <div className="shrink-0 self-center">{retryAction}</div>
      )}
    </div>
  );
}

export interface SkeletonProps extends ComponentProps<"div"> {}

export function Skeleton({ className, ref, ...props }: SkeletonProps) {
  return (
    <div
      ref={ref}
      aria-hidden="true"
      data-slot="skeleton"
      className={cn(
        "rounded-md bg-muted animate-pulse motion-reduce:animate-none",
        className,
      )}
      {...props}
    />
  );
}

export interface TableSkeletonProps extends ComponentProps<"div"> {
  rows?: number;
  columns?: number;
}

export function TableSkeleton({
  rows = 5,
  columns = 4,
  className,
  ref,
  ...props
}: TableSkeletonProps) {
  return (
    <div
      ref={ref}
      data-slot="table-skeleton"
      aria-busy="true"
      aria-label="Chargement des données"
      className={cn(
        "overflow-hidden rounded-xl border border-border bg-card",
        className,
      )}
      {...props}
    >
      <div
        className="grid gap-3 border-b border-border bg-muted/40 px-4 py-3"
        style={{
          gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
        }}
      >
        {Array.from({ length: columns }, (_, colIndex) => (
          <Skeleton key={`header-${colIndex}`} className="h-3 w-3/4" />
        ))}
      </div>
      <div className="divide-y divide-border">
        {Array.from({ length: rows }, (_, rowIndex) => (
          <div
            key={`row-${rowIndex}`}
            className="grid gap-3 px-4 py-3.5"
            style={{
              gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
            }}
          >
            {Array.from({ length: columns }, (_, colIndex) => (
              <Skeleton
                key={`cell-${rowIndex}-${colIndex}`}
                className={cn(
                  "h-3.5",
                  colIndex === 0 ? "w-5/6" : "w-2/3",
                )}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
