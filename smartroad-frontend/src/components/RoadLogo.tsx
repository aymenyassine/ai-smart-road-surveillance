import type { SVGProps } from "react";

/** Detection frame and perspective road, shared by the application shell. */
export function RoadLogo(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 48 48" fill="none" aria-hidden="true" {...props}>
      <path
        d="M5 16V5h11m16 0h11v11M5 32v11h11m16 0h11V32"
        stroke="var(--logo-frame, var(--primary))"
        strokeWidth="3.5"
        strokeLinecap="square"
      />
      <path
        d="M20 13 11 38m17-25 9 25M24 16v5m0 6v5m0 5v2"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="square"
      />
    </svg>
  );
}
