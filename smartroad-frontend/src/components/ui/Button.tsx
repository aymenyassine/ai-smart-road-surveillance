import { cva, type VariantProps } from "class-variance-authority";
import { Loader2 } from "lucide-react";
import type { ComponentProps } from "react";
import { cn } from "../../lib/cn";

export const buttonVariants = cva(
  [
    "inline-flex min-h-9 pointer-coarse:min-h-11 items-center justify-center gap-2",
    "rounded-sm border font-semibold whitespace-nowrap select-none",
    "transition-[background-color,border-color,color,filter] duration-150 motion-reduce:transition-none",
    "focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
    "disabled:pointer-events-none disabled:border-border disabled:bg-muted disabled:text-muted-foreground disabled:shadow-none",
  ],
  {
    variants: {
      variant: {
        primary: [
          "border-transparent bg-primary text-primary-foreground",
          "hover:bg-primary-hover active:bg-primary-active",
        ],
        secondary: [
          "border-border bg-card text-foreground",
          "hover:bg-accent hover:text-accent-foreground",
        ],
        ghost: [
          "border-transparent bg-transparent text-foreground",
          "hover:bg-muted",
        ],
        danger: [
          "border-destructive/35 bg-destructive-surface text-destructive-foreground",
          "hover:bg-destructive/20",
        ],
        success: [
          "border-transparent bg-primary text-primary-foreground",
          "hover:bg-primary-hover active:bg-primary-active",
        ],
      },
      size: {
        sm: "px-3 py-1.5 text-sm",
        md: "px-4 py-2 text-sm",
        icon: "w-9 pointer-coarse:w-11 px-0",
      },
    },
    defaultVariants: {
      variant: "primary",
      size: "md",
    },
  },
);

export interface ButtonProps
  extends ComponentProps<"button">,
    VariantProps<typeof buttonVariants> {
  loading?: boolean;
}

export function Button({
  className,
  variant = "primary",
  size = "md",
  loading = false,
  disabled,
  type = "button",
  children,
  ref,
  ...props
}: ButtonProps) {
  return (
    <button
      ref={ref}
      type={type}
      data-slot="button"
      disabled={Boolean(disabled || loading)}
      aria-busy={loading || undefined}
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    >
      {loading && (
        <Loader2
          className="size-3.5 shrink-0 animate-spin motion-reduce:animate-none"
          aria-hidden="true"
        />
      )}
      {children}
    </button>
  );
}
