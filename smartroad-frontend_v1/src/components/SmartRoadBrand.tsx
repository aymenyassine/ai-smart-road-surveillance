export function SmartRoadMark({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 40 40" fill="none" aria-hidden="true">
      <path d="M8 32 18 17c2-3 4-5 8-5h7M15 32l10-15c1-2 3-3 6-3h3M22 32l8-12c1-2 2-3 5-3"
        stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M7 12h8M5 17h6" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" />
    </svg>
  );
}

export function SmartRoadBrand({ className = "" }: { className?: string }) {
  return (
    <span className={`sr-brand ${className}`}>
      <SmartRoadMark className="sr-brand-mark" />
      <span className="sr-brand-name">Smart<span>Road</span></span>
    </span>
  );
}
