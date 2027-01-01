'use client';

import { cva, type VariantProps } from 'class-variance-authority';
import { clsx, type ClassValue } from 'clsx';
import {
  useCallback,
  useEffect,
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

interface UseControllableStateParams<T> {
  readonly value: T | undefined;
  readonly defaultValue: T;
  readonly onChange?: (nextValue: T) => void;
}

function isDevEnvironment(): boolean {
  const maybeProcess = (
    globalThis as {
      readonly process?: { readonly env?: { readonly NODE_ENV?: string } };
    }
  ).process;
  if (maybeProcess?.env?.NODE_ENV !== undefined) {
    return maybeProcess.env.NODE_ENV !== 'production';
  }
  const maybeMetaEnv = (
    import.meta as { readonly env?: { readonly DEV?: boolean } }
  ).env;
  return maybeMetaEnv?.DEV === true;
}

function useControllableState<T>({
  value,
  defaultValue,
  onChange,
}: UseControllableStateParams<T>): readonly [T, (nextValue: T) => void] {
  const isControlled = value !== undefined;
  const [initialControlled] = useState<boolean>(isControlled);
  const [uncontrolledValue, setUncontrolledValue] = useState<T>(defaultValue);

  useEffect(() => {
    if (isDevEnvironment() && initialControlled !== isControlled) {
      console.warn(
        `SegmentedControl switched from ${initialControlled ? 'controlled' : 'uncontrolled'} to ${isControlled ? 'controlled' : 'uncontrolled'}. Decide on one mode for the component lifecycle.`,
      );
    }
  }, [initialControlled, isControlled]);

  const currentValue = isControlled ? value : uncontrolledValue;

  const setValue = useCallback(
    (nextValue: T) => {
      if (Object.is(currentValue, nextValue)) {
        return;
      }
      if (!isControlled) {
        setUncontrolledValue(nextValue);
      }
      onChange?.(nextValue);
    },
    [currentValue, isControlled, onChange],
  );

  return [currentValue, setValue] as const;
}

const segmentedControlVariants = cva(
  [
    'inline-flex items-center gap-1 rounded-lg border border-border bg-muted p-1',
    'text-muted-foreground',
  ],
  {
    variants: {
      size: {
        sm: 'text-xs',
        md: 'text-sm',
        lg: 'text-sm',
      },
      fullWidth: {
        true: 'flex w-full',
        false: 'inline-flex w-fit',
      },
    },
    defaultVariants: {
      size: 'md',
      fullWidth: false,
    },
  },
);

const segmentedItemVariants = cva(
  [
    'inline-flex items-center justify-center gap-1.5 rounded-md font-medium whitespace-nowrap select-none tabular-nums',
    'transition-[background-color,color,border-color] duration-150 motion-reduce:transition-none',
    'outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
    'hover:text-foreground',
    'data-[state=checked]:border data-[state=checked]:border-border data-[state=checked]:bg-card data-[state=checked]:text-foreground',
    'data-[state=checked]:shadow-[inset_0_1px_0_0_color-mix(in_oklab,var(--foreground)_6%,transparent)]',
    'data-[state=unchecked]:border data-[state=unchecked]:border-transparent',
    'disabled:pointer-events-none disabled:opacity-50',
  ],
  {
    variants: {
      size: {
        // Guaranteed >= 24x24 CSS px minimum (WCAG 2.5.8 AA); lg hits 44px touch target
        sm: 'min-h-7 px-2.5 py-1',
        md: 'min-h-9 px-3 py-1.5',
        lg: 'min-h-11 px-4 py-2',
      },
      fullWidth: {
        true: 'flex-1',
        false: '',
      },
    },
    defaultVariants: {
      size: 'md',
      fullWidth: false,
    },
  },
);

export interface SegmentedControlOption<T extends string> {
  readonly value: T;
  readonly label: string;
  readonly icon?: ReactNode;
  readonly badge?: string | number;
  readonly disabled?: boolean;
}

export interface SegmentedControlProps<T extends string>
  extends Omit<
      ComponentProps<'div'>,
      'defaultValue' | 'onChange' | 'role'
    >,
    VariantProps<typeof segmentedControlVariants> {
  readonly options: readonly SegmentedControlOption<T>[];
  readonly value?: T;
  readonly defaultValue?: T;
  readonly onValueChange?: (value: T) => void;
  readonly disabled?: boolean;
  readonly 'aria-label'?: string;
  readonly 'aria-labelledby'?: string;
}

export function SegmentedControl<T extends string>({
  options,
  value,
  defaultValue,
  onValueChange,
  disabled = false,
  size = 'md',
  fullWidth = false,
  className,
  ref,
  ...props
}: SegmentedControlProps<T>) {
  const firstEnabledOption = options.find((option) => !option.disabled);
  const fallbackValue = (defaultValue ??
    firstEnabledOption?.value ??
    options[0]?.value ??
    '') as T;

  const [selectedValue, setSelectedValue] = useControllableState<T>({
    value,
    defaultValue: fallbackValue,
    onChange: onValueChange,
  });

  // React 19 ref callback map (updated strictly inside ref callbacks, never during render)
  const itemRefs = useRef<Map<T, HTMLButtonElement>>(new Map());

  const enabledOptions = options.filter(
    (option) => !disabled && !option.disabled,
  );

  // Roving tabindex anchor: active enabled option, otherwise first enabled option
  const tabbableValue =
    enabledOptions.find((option) => option.value === selectedValue)?.value ??
    enabledOptions[0]?.value;

  const selectAndFocus = useCallback(
    (targetValue: T) => {
      setSelectedValue(targetValue);
      itemRefs.current.get(targetValue)?.focus();
    },
    [setSelectedValue],
  );

  const handleKeyDown = useCallback(
    (event: KeyboardEvent<HTMLButtonElement>, currentOptionValue: T) => {
      if (enabledOptions.length === 0) {
        return;
      }

      const currentIndex = enabledOptions.findIndex(
        (option) => option.value === currentOptionValue,
      );
      if (currentIndex === -1) {
        return;
      }

      let nextOption: SegmentedControlOption<T> | undefined;

      switch (event.key) {
        case 'ArrowRight':
        case 'ArrowDown': {
          event.preventDefault();
          const nextIndex = (currentIndex + 1) % enabledOptions.length;
          nextOption = enabledOptions[nextIndex];
          break;
        }
        case 'ArrowLeft':
        case 'ArrowUp': {
          event.preventDefault();
          const prevIndex =
            (currentIndex - 1 + enabledOptions.length) % enabledOptions.length;
          nextOption = enabledOptions[prevIndex];
          break;
        }
        case 'Home': {
          event.preventDefault();
          nextOption = enabledOptions[0];
          break;
        }
        case 'End': {
          event.preventDefault();
          nextOption = enabledOptions[enabledOptions.length - 1];
          break;
        }
        default:
          return;
      }

      if (nextOption !== undefined) {
        selectAndFocus(nextOption.value);
      }
    },
    [enabledOptions, selectAndFocus],
  );

  return (
    <div
      ref={ref}
      role="radiogroup"
      aria-disabled={disabled || undefined}
      data-slot="segmented-control"
      data-disabled={disabled ? '' : undefined}
      className={cn(segmentedControlVariants({ size, fullWidth }), className)}
      {...props}
    >
      {options.map((option) => {
        const isChecked = option.value === selectedValue;
        const isItemDisabled = disabled || Boolean(option.disabled);
        const isTabbable = !isItemDisabled && option.value === tabbableValue;

        return (
          <button
            key={option.value}
            ref={(node) => {
              const map = itemRefs.current;
              if (node !== null) {
                map.set(option.value, node);
              }
              return () => {
                map.delete(option.value);
              };
            }}
            type="button"
            role="radio"
            aria-checked={isChecked}
            disabled={isItemDisabled}
            tabIndex={isTabbable ? 0 : -1}
            data-slot="segmented-control-item"
            data-state={isChecked ? 'checked' : 'unchecked'}
            onClick={() => {
              if (!isItemDisabled) {
                setSelectedValue(option.value);
              }
            }}
            onKeyDown={(event) => handleKeyDown(event, option.value)}
            className={cn(segmentedItemVariants({ size, fullWidth }))}
          >
            {option.icon !== undefined ? (
              <span
                aria-hidden="true"
                data-slot="icon"
                className="inline-flex shrink-0 items-center"
              >
                {option.icon}
              </span>
            ) : null}
            <span>{option.label}</span>
            {option.badge !== undefined ? (
              <span
                data-slot="badge"
                className="rounded-xs bg-muted px-1.5 py-0.5 text-[0.7em] leading-none text-muted-foreground tabular-nums"
              >
                {option.badge}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
