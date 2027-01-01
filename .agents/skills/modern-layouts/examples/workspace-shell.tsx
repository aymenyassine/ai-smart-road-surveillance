"use client";

import { useId, useState, type ComponentProps, type CSSProperties, type ReactNode } from "react";

export interface WorkspaceNavItem {
  readonly id: string;
  readonly label: string;
  readonly shortCode: string;
  readonly href: string;
  readonly count?: number;
  readonly active?: boolean;
}

export interface WorkspaceNavRenderProps {
  readonly item: WorkspaceNavItem;
  readonly collapsed: boolean;
  readonly className: string;
  readonly children: ReactNode;
}

export interface WorkspaceShellProps extends ComponentProps<"div"> {
  readonly workspaceTitle: string;
  readonly workspaceBadge?: string;
  readonly navItems: readonly WorkspaceNavItem[];
  readonly headerActions?: ReactNode;
  readonly toolbar: ReactNode;
  readonly inspectorTitle?: string;
  readonly inspector?: ReactNode;
  readonly children: ReactNode;
  /** Optional controlled sidebar collapsed state (desktop rail). */
  readonly sidebarCollapsed?: boolean;
  readonly defaultSidebarCollapsed?: boolean;
  readonly onSidebarCollapsedChange?: (collapsed: boolean) => void;
  /** Optional custom renderer for framework routers (Next.js / React Router). */
  readonly renderNavItem?: (props: WorkspaceNavRenderProps) => ReactNode;
}

function cx(...classes: ReadonlyArray<string | undefined | false>): string {
  return classes.filter(Boolean).join(" ");
}

/**
 * High-density 100dvh operational / SaaS master-detail workspace shell.
 *
 * Key structural guarantees:
 * - Semantic landmarks: `<header>`, `<nav>`, `<main>`, and optional `<aside>`.
 * - Locked `h-dvh` frame with independent `overflow-y-auto overscroll-contain` panes.
 * - `min-h-0` and `min-w-0` across every grid pane to prevent flex/grid blowout.
 * - `scroll-pt-16` on `<main>` and `scroll-pt-14` on `<aside>` for WCAG 2.4.11 AA focus safety.
 * - Logical CSS properties (`border-e`, `border-s`, `ps-`, `pe-`, `text-start`) for RTL readiness.
 */
export function WorkspaceShell({
  workspaceTitle,
  workspaceBadge,
  navItems,
  headerActions,
  toolbar,
  inspectorTitle = "Inspector",
  inspector,
  children,
  sidebarCollapsed,
  defaultSidebarCollapsed = false,
  onSidebarCollapsedChange,
  renderNavItem,
  className,
  ref,
  ...props
}: WorkspaceShellProps) {
  const [internalCollapsed, setInternalCollapsed] = useState(defaultSidebarCollapsed);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const navId = useId();
  const mainId = useId();
  const inspectorHeadingId = useId();

  const isCollapsed = sidebarCollapsed ?? internalCollapsed;

  function toggleDesktopSidebar(): void {
    const next = !isCollapsed;
    if (sidebarCollapsed === undefined) {
      setInternalCollapsed(next);
    }
    onSidebarCollapsedChange?.(next);
  }

  function toggleMobileNav(): void {
    setMobileNavOpen((open) => !open);
  }

  const railWidthStyle: CSSProperties & { "--rail-width": string } = {
    "--rail-width": isCollapsed ? "3.5rem" : "15rem",
  };

  const hasInspector = inspector !== undefined && inspector !== null;

  return (
    <div
      ref={ref}
      className={cx(
        "grid h-dvh w-full grid-rows-[auto_minmax(0,1fr)] overflow-hidden bg-background text-foreground",
        className
      )}
      {...props}
    >
      {/* Skip link for keyboard-first navigation */}
      <a
        href={`#${mainId}`}
        className="sr-only focus:not-sr-only focus:fixed focus:start-3 focus:top-2 focus:z-50 focus:inline-flex focus:min-h-10 focus:items-center focus:border focus:border-border focus:bg-card focus:px-3 focus:text-sm focus:font-medium focus:text-foreground focus:outline-2 focus:outline-offset-2 focus:outline-ring"
      >
        Skip to workspace content
      </a>

      {/* Landmark 1: Global Workspace Header */}
      <header className="flex min-h-12 shrink-0 items-center justify-between gap-3 border-b border-border bg-card px-3 sm:px-4">
        <div className="flex min-w-0 items-center gap-2.5">
          {/* Mobile navigation toggle (< lg) */}
          <button
            type="button"
            onClick={toggleMobileNav}
            aria-expanded={mobileNavOpen}
            aria-controls={navId}
            aria-label={mobileNavOpen ? "Close navigation rail" : "Open navigation rail"}
            className="inline-flex size-9 shrink-0 items-center justify-center border border-border bg-background text-xs font-mono text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring outline-hidden pointer-coarse:size-11 lg:hidden"
          >
            <span aria-hidden="true">{mobileNavOpen ? "×" : "≡"}</span>
          </button>

          {/* Desktop collapsible rail toggle (>= lg) */}
          <button
            type="button"
            onClick={toggleDesktopSidebar}
            aria-expanded={!isCollapsed}
            aria-controls={navId}
            aria-label={isCollapsed ? "Expand navigation sidebar" : "Collapse navigation sidebar"}
            className="hidden size-8 shrink-0 items-center justify-center border border-border bg-background font-mono text-xs text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring outline-hidden pointer-coarse:size-11 lg:inline-flex"
          >
            <span aria-hidden="true">{isCollapsed ? "→" : "←"}</span>
          </button>

          <div className="flex min-w-0 items-center gap-2">
            <h1 className="truncate text-sm font-semibold tracking-[-0.015em] text-foreground">
              {workspaceTitle}
            </h1>
            {workspaceBadge ? (
              <span className="hidden shrink-0 border border-border bg-muted px-1.5 py-0.5 font-mono text-[11px] uppercase tracking-[0.06em] text-muted-foreground sm:inline-flex">
                {workspaceBadge}
              </span>
            ) : null}
          </div>
        </div>

        {headerActions ? (
          <div className="flex shrink-0 items-center gap-2">{headerActions}</div>
        ) : null}
      </header>

      {/* Row 2: Multi-Pane Operational Grid (independent scrollable panes across all breakpoints) */}
      <div
        style={railWidthStyle}
        className={cx(
          "flex min-h-0 min-w-0 flex-col lg:grid",
          hasInspector
            ? "lg:grid-cols-[var(--rail-width)_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)_auto] xl:grid-cols-[var(--rail-width)_minmax(0,1fr)_22rem] xl:grid-rows-[minmax(0,1fr)]"
            : "lg:grid-cols-[var(--rail-width)_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)]"
        )}
      >
        {/* Landmark 2: Collapsible Navigation Rail */}
        <nav
          id={navId}
          aria-label="Workspace navigation"
          className={cx(
            "min-h-0 min-w-0 shrink-0 overflow-y-auto overscroll-contain border-b border-border bg-card lg:block lg:border-b-0 lg:border-e",
            hasInspector && "lg:row-span-2 xl:row-span-1",
            mobileNavOpen ? "block max-h-56 lg:max-h-none" : "hidden"
          )}
        >
          <ul className="space-y-1 p-2" role="list">
            {navItems.map((item) => {
              const itemClassName = cx(
                "flex min-h-9 w-full items-center gap-2.5 border px-2 text-start text-sm transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring outline-hidden pointer-coarse:min-h-11 motion-reduce:transition-none",
                isCollapsed && "lg:justify-center lg:px-0",
                item.active
                  ? "border-border bg-muted font-medium text-foreground"
                  : "border-transparent text-muted-foreground hover:bg-muted/60 hover:text-foreground"
              );

              const content = (
                <>
                  <span
                    aria-hidden="true"
                    className={cx(
                      "inline-flex size-6 shrink-0 items-center justify-center border border-border bg-background font-mono text-[11px] uppercase tabular-nums",
                      item.active ? "text-primary" : "text-muted-foreground"
                    )}
                  >
                    {item.shortCode}
                  </span>

                  <span
                    className={cx(
                      "min-w-0 flex-1 truncate",
                      isCollapsed && "lg:sr-only"
                    )}
                  >
                    {item.label}
                  </span>

                  {item.count !== undefined ? (
                    <span
                      className={cx(
                        "shrink-0 font-mono text-xs text-muted-foreground tabular-nums",
                        isCollapsed && "lg:sr-only"
                      )}
                    >
                      {item.count}
                    </span>
                  ) : null}
                </>
              );

              return (
                <li key={item.id}>
                  {renderNavItem ? (
                    renderNavItem({
                      item,
                      collapsed: isCollapsed,
                      className: itemClassName,
                      children: content,
                    })
                  ) : (
                    <a
                      href={item.href}
                      aria-current={item.active ? "page" : undefined}
                      title={isCollapsed ? item.label : undefined}
                      className={itemClassName}
                    >
                      {content}
                    </a>
                  )}
                </li>
              );
            })}
          </ul>
        </nav>

        {/* Landmark 3: Primary Scrollable Workspace with Sticky Toolbar & WCAG 2.4.11 scroll-pt */}
        <main
          id={mainId}
          tabIndex={-1}
          className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain scroll-pt-16 bg-background focus:outline-hidden"
        >
          <div
            role="region"
            aria-label="Workspace controls"
            className="sticky top-0 z-10 flex min-h-12 flex-wrap items-center justify-between gap-2 border-b border-border bg-background/95 px-4 py-2"
          >
            {toolbar}
          </div>

          <div className="min-w-0 p-4">{children}</div>
        </main>

        {/* Landmark 4: Independent Scrollable Detail / Inspector Pane */}
        {hasInspector ? (
          <aside
            aria-labelledby={inspectorHeadingId}
            className="max-h-[38dvh] min-h-0 min-w-0 shrink-0 overflow-y-auto overscroll-contain scroll-pt-14 border-t border-border bg-card xl:max-h-none xl:border-s xl:border-t-0"
          >
            <div className="sticky top-0 z-10 flex min-h-12 items-center justify-between border-b border-border bg-card/95 px-4">
              <h2
                id={inspectorHeadingId}
                className="font-mono text-xs font-medium uppercase tracking-[0.08em] text-muted-foreground"
              >
                {inspectorTitle}
              </h2>
            </div>

            <div className="min-w-0 p-4">{inspector}</div>
          </aside>
        ) : null}
      </div>
    </div>
  );
}
