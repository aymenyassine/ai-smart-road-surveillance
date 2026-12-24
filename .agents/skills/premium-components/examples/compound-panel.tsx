'use client';

import { cva, type VariantProps } from 'class-variance-authority';
import { clsx, type ClassValue } from 'clsx';
import { createContext, useContext, useMemo, type ComponentProps } from 'react';
import { twMerge } from 'tailwind-merge';

// Host projects typically import `cn` from `@/lib/utils`.
function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

export type PanelDensity = 'compact' | 'default' | 'comfortable';
export type PanelTone = 'default' | 'muted' | 'destructive';

interface PanelContextValue {
  readonly density: PanelDensity;
  readonly tone: PanelTone;
}

const PanelContext = createContext<PanelContextValue | null>(null);

function usePanelContext(componentName: string): PanelContextValue {
  const context = useContext(PanelContext);
  if (context === null) {
    throw new Error(
      `<${componentName}> must be rendered inside a <Panel> root component.`,
    );
  }
  return context;
}

export const panelVariants = cva(
  [
    '@container/panel flex flex-col overflow-hidden rounded-xl border',
    'shadow-[inset_0_1px_0_0_color-mix(in_oklab,var(--foreground)_6%,transparent)]',
    'transition-colors duration-150 motion-reduce:transition-none',
  ],
  {
    variants: {
      tone: {
        default: 'border-border bg-card text-card-foreground',
        muted: 'border-border bg-muted/40 text-foreground',
        destructive:
          'border-destructive/40 bg-destructive/5 text-foreground',
      },
      density: {
        compact: 'text-sm',
        default: 'text-sm',
        comfortable: 'text-base',
      },
      interactive: {
        true: [
          'hover:border-foreground/20',
          'focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2 focus-within:ring-offset-background',
        ],
        false: '',
      },
    },
    defaultVariants: {
      tone: 'default',
      density: 'default',
      interactive: false,
    },
  },
);

const panelHeaderVariants = cva(
  [
    'grid auto-rows-min items-start gap-x-4 gap-y-1 border-b border-border',
    'has-data-[slot=panel-action]:grid-cols-[1fr_auto]',
  ],
  {
    variants: {
      density: {
        compact: 'px-4 py-3',
        default: 'px-5 py-4',
        comfortable: 'px-6 py-5',
      },
    },
    defaultVariants: {
      density: 'default',
    },
  },
);

const panelBodyVariants = cva('flex-1', {
  variants: {
    density: {
      compact: 'p-4',
      default: 'p-5',
      comfortable: 'p-6',
    },
  },
  defaultVariants: {
    density: 'default',
  },
});

const panelFooterVariants = cva(
  [
    'flex flex-wrap items-center justify-between gap-3 border-t border-border bg-muted/30',
    '@sm/panel:flex-nowrap',
  ],
  {
    variants: {
      density: {
        compact: 'px-4 py-2.5',
        default: 'px-5 py-3.5',
        comfortable: 'px-6 py-4',
      },
    },
    defaultVariants: {
      density: 'default',
    },
  },
);

export interface PanelProps
  extends ComponentProps<'section'>,
    VariantProps<typeof panelVariants> {}

export function Panel({
  className,
  tone = 'default',
  density = 'default',
  interactive = false,
  ref,
  children,
  ...props
}: PanelProps) {
  const resolvedTone: PanelTone = tone ?? 'default';
  const resolvedDensity: PanelDensity = density ?? 'default';

  const contextValue = useMemo<PanelContextValue>(
    () => ({
      density: resolvedDensity,
      tone: resolvedTone,
    }),
    [resolvedDensity, resolvedTone],
  );

  return (
    <PanelContext value={contextValue}>
      <section
        ref={ref}
        data-slot="panel"
        data-density={resolvedDensity}
        data-tone={resolvedTone}
        className={cn(
          panelVariants({
            tone: resolvedTone,
            density: resolvedDensity,
            interactive,
          }),
          className,
        )}
        {...props}
      >
        {children}
      </section>
    </PanelContext>
  );
}

export interface PanelHeaderProps extends ComponentProps<'div'> {}

export function PanelHeader({
  className,
  ref,
  ...props
}: PanelHeaderProps) {
  const { density } = usePanelContext('PanelHeader');

  return (
    <div
      ref={ref}
      data-slot="panel-header"
      className={cn(panelHeaderVariants({ density }), className)}
      {...props}
    />
  );
}

export interface PanelTitleProps extends ComponentProps<'h3'> {}

export function PanelTitle({
  className,
  ref,
  ...props
}: PanelTitleProps) {
  const { tone } = usePanelContext('PanelTitle');

  return (
    <h3
      ref={ref}
      data-slot="panel-title"
      className={cn(
        'col-start-1 font-medium tracking-[-0.015em] text-balance leading-snug',
        tone === 'destructive' ? 'text-destructive' : 'text-foreground',
        className,
      )}
      {...props}
    />
  );
}

export interface PanelDescriptionProps extends ComponentProps<'p'> {}

export function PanelDescription({
  className,
  ref,
  ...props
}: PanelDescriptionProps) {
  usePanelContext('PanelDescription');

  return (
    <p
      ref={ref}
      data-slot="panel-description"
      className={cn(
        'col-start-1 text-sm leading-relaxed text-muted-foreground text-pretty',
        className,
      )}
      {...props}
    />
  );
}

export interface PanelActionProps extends ComponentProps<'div'> {}

export function PanelAction({
  className,
  ref,
  ...props
}: PanelActionProps) {
  usePanelContext('PanelAction');

  return (
    <div
      ref={ref}
      data-slot="panel-action"
      className={cn(
        'col-start-2 row-span-2 row-start-1 flex items-center gap-2 self-start justify-self-end',
        className,
      )}
      {...props}
    />
  );
}

export interface PanelBodyProps extends ComponentProps<'div'> {}

export function PanelBody({
  className,
  ref,
  ...props
}: PanelBodyProps) {
  const { density } = usePanelContext('PanelBody');

  return (
    <div
      ref={ref}
      data-slot="panel-body"
      className={cn(panelBodyVariants({ density }), className)}
      {...props}
    />
  );
}

export interface PanelFooterProps extends ComponentProps<'div'> {}

export function PanelFooter({
  className,
  ref,
  ...props
}: PanelFooterProps) {
  const { density } = usePanelContext('PanelFooter');

  return (
    <div
      ref={ref}
      data-slot="panel-footer"
      className={cn(panelFooterVariants({ density }), className)}
      {...props}
    />
  );
}
