import type { ReactNode } from "react";

interface StatusBadgeProps {
  children: ReactNode;
  tone?: "success" | "warning" | "neutral";
}

export function StatusBadge({ children, tone = "neutral" }: StatusBadgeProps) {
  return <span className={`status-badge ${tone}`}>{children}</span>;
}
