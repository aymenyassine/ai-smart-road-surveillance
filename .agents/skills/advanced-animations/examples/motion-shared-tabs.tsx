'use client';

import { clsx, type ClassValue } from 'clsx';
import {
  AnimatePresence,
  domMax,
  LayoutGroup,
  LazyMotion,
  MotionConfig,
} from 'motion/react';
import * as m from 'motion/react-m';
import {
  useCallback,
  useId,
  useRef,
  useState,
  type ComponentProps,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { twMerge } from 'tailwind-merge';

// Host projects typically import `cn` from `@/lib/utils`.
function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

export interface MotionTabItem<T extends string = string> {
  readonly id: T;
  readonly label: string;
  readonly badge?: string | number;
  readonly disabled?: boolean;
  readonly content: ReactNode;
}

export interface MotionSharedTabsProps<T extends string = string>
  extends Omit<ComponentProps<'div'>, 'onChange'> {
  readonly tabs: readonly MotionTabItem<T>[];
  readonly value?: T;
  readonly defaultValue?: T;
  readonly onValueChange?: (tabId: T) => void;
  readonly ariaLabel: string;
}

const INDICATOR_SPRING = {
  type: 'spring',
  stiffness: 500,
  damping: 38,
  mass: 0.9,
} as const;

const PANEL_TRANSITION = {
  duration: 0.16,
  ease: [0.22, 1, 0.36, 1],
} as const;

export function MotionSharedTabs<T extends string = string>({
  tabs,
  value,
  defaultValue,
  onValueChange,
  ariaLabel,
  className,
  ref,
  ...props
}: MotionSharedTabsProps<T>) {
  const instanceId = useId();
  const firstEnabledTab = tabs.find((tab) => !tab.disabled);
  const initialTabId = (defaultValue ??
    firstEnabledTab?.id ??
    tabs[0]?.id ??
    '') as T;

  const isControlled = value !== undefined;
  const [uncontrolledTabId, setUncontrolledTabId] = useState<T>(initialTabId);
  const activeTabId = isControlled ? value : uncontrolledTabId;

  // React 19 ref callback map updated strictly outside render
  const tabButtonRefs = useRef<Map<T, HTMLButtonElement>>(new Map());

  const enabledTabs = tabs.filter((tab) => !tab.disabled);
  const activeTab =
    tabs.find((tab) => tab.id === activeTabId) ?? firstEnabledTab ?? tabs[0];

  const selectTab = useCallback(
    (nextTabId: T) => {
      if (Object.is(activeTabId, nextTabId)) {
        return;
      }
      if (!isControlled) {
        setUncontrolledTabId(nextTabId);
      }
      onValueChange?.(nextTabId);
    },
    [activeTabId, isControlled, onValueChange],
  );

  const handleTabKeyDown = useCallback(
    (event: KeyboardEvent<HTMLButtonElement>, currentTabId: T) => {
      if (enabledTabs.length === 0) {
        return;
      }

      const currentIndex = enabledTabs.findIndex(
        (tab) => tab.id === currentTabId,
      );
      if (currentIndex === -1) {
        return;
      }

      let targetTab: MotionTabItem<T> | undefined;

      switch (event.key) {
        case 'ArrowRight': {
          event.preventDefault();
          targetTab = enabledTabs[(currentIndex + 1) % enabledTabs.length];
          break;
        }
        case 'ArrowLeft': {
          event.preventDefault();
          targetTab =
            enabledTabs[
              (currentIndex - 1 + enabledTabs.length) % enabledTabs.length
            ];
          break;
        }
        case 'Home': {
          event.preventDefault();
          targetTab = enabledTabs[0];
          break;
        }
        case 'End': {
          event.preventDefault();
          targetTab = enabledTabs[enabledTabs.length - 1];
          break;
        }
        default:
          return;
      }

      if (targetTab !== undefined) {
        selectTab(targetTab.id);
        tabButtonRefs.current.get(targetTab.id)?.focus();
      }
    },
    [enabledTabs, selectTab],
  );

  if (activeTab === undefined) {
    return null;
  }

  return (
    <MotionConfig reducedMotion="user">
      <LazyMotion features={domMax} strict>
        <LayoutGroup id={`motion-tabs-${instanceId}`}>
          <div
            ref={ref}
            data-slot="motion-tabs"
            className={cn('flex flex-col gap-4', className)}
            {...props}
          >
            <div
              role="tablist"
              aria-label={ariaLabel}
              aria-orientation="horizontal"
              data-slot="motion-tabs-list"
              className="inline-flex w-fit max-w-full items-center gap-1 overflow-x-auto rounded-lg border border-border bg-muted p-1"
            >
              {tabs.map((tab) => {
                const isSelected = tab.id === activeTab.id;
                const isDisabled = Boolean(tab.disabled);
                const tabElementId = `${instanceId}-tab-${tab.id}`;
                const panelElementId = `${instanceId}-panel-${tab.id}`;

                return (
                  <button
                    key={tab.id}
                    ref={(node) => {
                      const map = tabButtonRefs.current;
                      if (node !== null) {
                        map.set(tab.id, node);
                      }
                      return () => {
                        map.delete(tab.id);
                      };
                    }}
                    id={tabElementId}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    aria-controls={panelElementId}
                    disabled={isDisabled}
                    tabIndex={isSelected ? 0 : -1}
                    data-slot="motion-tabs-trigger"
                    data-state={isSelected ? 'active' : 'inactive'}
                    onClick={() => {
                      if (!isDisabled) {
                        selectTab(tab.id);
                      }
                    }}
                    onKeyDown={(event) => handleTabKeyDown(event, tab.id)}
                    className={cn(
                      'relative inline-flex min-h-9 items-center justify-center gap-2 rounded-md px-3.5 py-1.5 text-sm font-medium whitespace-nowrap select-none',
                      'transition-colors duration-150 motion-reduce:transition-none',
                      'outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
                      isSelected
                        ? 'text-foreground'
                        : 'text-muted-foreground hover:text-foreground',
                      'disabled:pointer-events-none disabled:opacity-50',
                    )}
                  >
                    {isSelected ? (
                      <m.span
                        aria-hidden="true"
                        layoutId={`active-indicator-${instanceId}`}
                        transition={INDICATOR_SPRING}
                        className="absolute inset-0 rounded-md border border-border bg-card shadow-[inset_0_1px_0_0_color-mix(in_oklab,var(--foreground)_6%,transparent)]"
                      />
                    ) : null}
                    <span className="relative z-10">{tab.label}</span>
                    {tab.badge !== undefined ? (
                      <span
                        data-slot="badge"
                        className="relative z-10 rounded-xs bg-muted px-1.5 py-0.5 text-xs leading-none text-muted-foreground tabular-nums"
                      >
                        {tab.badge}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>

            <div className="relative">
              <AnimatePresence mode="wait" initial={false}>
                <m.div
                  key={activeTab.id}
                  id={`${instanceId}-panel-${activeTab.id}`}
                  role="tabpanel"
                  aria-labelledby={`${instanceId}-tab-${activeTab.id}`}
                  tabIndex={0}
                  data-slot="motion-tabs-panel"
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={PANEL_TRANSITION}
                  className="rounded-xl border border-border bg-card p-5 text-card-foreground outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {activeTab.content}
                </m.div>
              </AnimatePresence>
            </div>
          </div>
        </LayoutGroup>
      </LazyMotion>
    </MotionConfig>
  );
}
