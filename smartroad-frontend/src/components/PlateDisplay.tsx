import { cn } from "../lib/cn";

/**
 * PlateDisplay
 * Affiche une plaque marocaine au format "XXXXX|lettre|6"
 * en garantissant l'ordre LTR même quand la lettre centrale est arabe.
 */
export function PlateDisplay({
  value,
  className = "",
}: {
  value: string | null;
  className?: string;
}) {
  if (!value) {
    return (
      <span className={cn("plate text-muted-foreground", className)}>—</span>
    );
  }

  const parts = value.split("|");

  if (parts.length !== 3) {
    return <span className={cn("plate", className)}>{value}</span>;
  }

  const [serial, letter, region] = parts;

  return (
    <span
      className={cn(
        "plate inline-flex items-center gap-0.5 rounded-sm border border-border bg-muted/60 px-1.5 py-0.5 text-foreground tabular-nums",
        className,
      )}
    >
      <span className="inline-block [direction:ltr] [unicode-bidi:isolate]">
        {serial}
      </span>
      <span aria-hidden="true" className="text-muted-foreground/60">
        |
      </span>
      <span className="inline-block [unicode-bidi:isolate]">{letter}</span>
      <span aria-hidden="true" className="text-muted-foreground/60">
        |
      </span>
      <span className="inline-block [direction:ltr] [unicode-bidi:isolate]">
        {region}
      </span>
    </span>
  );
}
