import { cva, type VariantProps } from "class-variance-authority";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ComponentProps,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
  type Ref,
  type SyntheticEvent,
} from "react";
import { cn } from "../../lib/cn";

const modalSurfaceVariants = cva(
  [
    "flex max-h-[min(85dvh,48rem)] flex-col overflow-hidden rounded-xl",
    "border border-border bg-card text-card-foreground shadow-overlay",
    "focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring",
  ],
  {
    variants: {
      size: {
        sm: "w-[min(calc(100vw-2rem),24rem)]",
        md: "w-[min(calc(100vw-2rem),32rem)]",
        lg: "w-[min(calc(100vw-2rem),42rem)]",
        xl: "w-[min(calc(100vw-2rem),56rem)]",
      },
    },
    defaultVariants: {
      size: "md",
    },
  },
);

interface ModalDialogContextValue {
  titleId: string;
  descriptionId: string;
  dismissible: boolean;
  closeLabel: string;
  onOpenChange: (open: boolean) => void;
  setHasDescription: (hasDescription: boolean) => void;
}

const ModalDialogContext = createContext<ModalDialogContextValue | null>(null);

function useModalDialogContext(componentName: string): ModalDialogContextValue {
  const context = useContext(ModalDialogContext);
  if (!context) {
    throw new Error(`${componentName} must be used within <ModalDialog>.`);
  }
  return context;
}

function assignRef<T>(ref: Ref<T> | undefined, value: T | null): void {
  if (!ref) return;
  if (typeof ref === "function") {
    ref(value);
    return;
  }
  ref.current = value;
}

export interface ModalDialogProps extends VariantProps<typeof modalSurfaceVariants> {
  /** Controlled open state. */
  open: boolean;
  /** Called when the user dismisses the dialog via Escape, backdrop click, or close button. */
  onOpenChange: (open: boolean) => void;
  /** Dialog contents (typically ModalHeader, ModalBody, ModalFooter). */
  children: ReactNode;
  /**
   * Optional explicit target for focus restoration when the dialog closes.
   * When omitted, focus returns to the `HTMLElement` that held focus before opening.
   */
  returnFocusTo?: { readonly current: HTMLElement | null };
  /**
   * Optional element inside the dialog to receive initial focus on open.
   */
  initialFocusRef?: { readonly current: HTMLElement | null };
  /** Allow dismissal via Escape key, backdrop click, and header close button. Defaults to `true`. */
  dismissible?: boolean;
  /** Accessible label for the header close button. Defaults to `"Close dialog"`. */
  closeLabel?: string;
  /** Optional accessible label fallback when no `ModalTitle` is rendered. */
  ariaLabel?: string;
  /** Optional additional classes merged onto the inner dialog surface. */
  className?: string;
  /** Optional additional classes merged onto the native `<dialog>` element. */
  dialogClassName?: string;
  /** React 19 regular `ref` prop forwarding to the underlying native `<dialog>` element. */
  ref?: Ref<HTMLDialogElement>;
}

/**
 * Accessible modal dialog built on native HTML `<dialog>` (`showModal()`).
 *
 * Guarantees top-layer stacking, automatic background inertness, pointer-down
 * backdrop tracking (preventing accidental close on outward text-selection drag),
 * deterministic focus restoration, and Tailwind v4 `@starting-style` transitions.
 */
export function ModalDialog({
  open,
  onOpenChange,
  children,
  size = "md",
  returnFocusTo,
  initialFocusRef,
  dismissible = true,
  closeLabel = "Close dialog",
  ariaLabel,
  className,
  dialogClassName,
  ref,
}: ModalDialogProps) {
  const internalDialogRef = useRef<HTMLDialogElement | null>(null);
  const surfaceRef = useRef<HTMLDivElement | null>(null);
  const previouslyFocusedRef = useRef<HTMLElement | null>(null);
  const pointerStartedOnBackdropRef = useRef(false);
  const wasOpenRef = useRef(false);
  const [hasDescription, setHasDescription] = useState(false);

  const titleId = useId();
  const descriptionId = useId();

  const setDialogRef = useCallback(
    (node: HTMLDialogElement | null) => {
      internalDialogRef.current = node;
      assignRef(ref, node);
    },
    [ref],
  );

  const restoreFocus = useCallback(() => {
    const explicitTarget = returnFocusTo?.current ?? null;
    const candidate = explicitTarget ?? previouslyFocusedRef.current;
    previouslyFocusedRef.current = null;

    if (candidate && candidate.isConnected) {
      candidate.focus();
    }
  }, [returnFocusTo]);

  useEffect(() => {
    const dialog = internalDialogRef.current;
    if (!dialog) return;

    if (open) {
      if (!dialog.open) {
        previouslyFocusedRef.current =
          document.activeElement instanceof HTMLElement
            ? document.activeElement
            : null;
        dialog.showModal();
        wasOpenRef.current = true;

        const explicitInitial = initialFocusRef?.current;
        if (explicitInitial && explicitInitial.isConnected) {
          explicitInitial.focus();
        } else if (surfaceRef.current && !dialog.contains(document.activeElement)) {
          surfaceRef.current.focus();
        }
      }
      return;
    }

    if (dialog.open) {
      dialog.close();
    }

    if (wasOpenRef.current) {
      wasOpenRef.current = false;
      restoreFocus();
    }
  }, [open, initialFocusRef, restoreFocus]);

  useEffect(() => {
    return () => {
      const dialog = internalDialogRef.current;
      if (dialog?.open) {
        dialog.close();
      }
      if (wasOpenRef.current) {
        wasOpenRef.current = false;
        restoreFocus();
      }
    };
  }, [restoreFocus]);

  const handleCancel = (event: SyntheticEvent<HTMLDialogElement>) => {
    // Keep React state as the single source of truth for open/close lifecycle.
    event.preventDefault();
    if (dismissible) {
      onOpenChange(false);
    }
  };

  const handlePointerDown = (event: PointerEvent<HTMLDialogElement>) => {
    pointerStartedOnBackdropRef.current =
      dismissible && event.target === internalDialogRef.current;
  };

  const handleClick = (event: MouseEvent<HTMLDialogElement>) => {
    if (
      dismissible &&
      pointerStartedOnBackdropRef.current &&
      event.target === internalDialogRef.current
    ) {
      onOpenChange(false);
    }
    pointerStartedOnBackdropRef.current = false;
  };

  return (
    <ModalDialogContext
      value={{
        titleId,
        descriptionId,
        dismissible,
        closeLabel,
        onOpenChange,
        setHasDescription,
      }}
    >
      <dialog
        ref={setDialogRef}
        data-slot="dialog"
        aria-label={ariaLabel}
        aria-labelledby={ariaLabel ? undefined : titleId}
        aria-describedby={hasDescription ? descriptionId : undefined}
        onCancel={handleCancel}
        onPointerDown={handlePointerDown}
        onClick={handleClick}
        className={cn(
          "fixed inset-0 m-auto max-h-[min(85dvh,48rem)] max-w-[calc(100vw-2rem)]",
          "overflow-visible bg-transparent p-0 text-foreground",
          "opacity-0 scale-95 transition-[opacity,transform,display,overlay] duration-200 ease-out transition-discrete",
          "open:opacity-100 open:scale-100 starting:open:opacity-0 starting:open:scale-95",
          "motion-reduce:transition-none motion-reduce:scale-100 motion-reduce:starting:open:opacity-100 motion-reduce:starting:open:scale-100",
          "backdrop:bg-foreground/35 dark:backdrop:bg-background/75",
          "backdrop:opacity-0 backdrop:transition-[opacity,display,overlay] backdrop:duration-200 backdrop:transition-discrete",
          "open:backdrop:opacity-100 starting:open:backdrop:opacity-0",
          "motion-reduce:backdrop:transition-none motion-reduce:starting:open:backdrop:opacity-100",
          dialogClassName,
        )}
      >
        <div
          ref={surfaceRef}
          tabIndex={-1}
          data-slot="dialog-surface"
          className={cn(modalSurfaceVariants({ size }), className)}
        >
          {children}
        </div>
      </dialog>
    </ModalDialogContext>
  );
}

export interface ModalHeaderProps extends ComponentProps<"div"> {
  /** Override whether the close button is rendered. Defaults to the dialog's `dismissible` prop. */
  showCloseButton?: boolean;
}

export function ModalHeader({
  className,
  children,
  showCloseButton,
  ref,
  ...props
}: ModalHeaderProps) {
  const { dismissible, closeLabel, onOpenChange } = useModalDialogContext("ModalHeader");
  const shouldShowClose = showCloseButton ?? dismissible;

  return (
    <div
      ref={ref}
      data-slot="dialog-header"
      className={cn(
        "flex items-start justify-between gap-4 border-b border-border px-6 py-4",
        className,
      )}
      {...props}
    >
      <div className="min-w-0 flex-1 space-y-1">{children}</div>

      {shouldShowClose ? (
        <button
          type="button"
          onClick={() => onOpenChange(false)}
          aria-label={closeLabel}
          className="inline-flex min-h-11 min-w-11 shrink-0 -mr-2 -mt-2 items-center justify-center rounded-lg border border-transparent text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card motion-reduce:transition-none"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
            className="size-4"
          >
            <path d="M4 4l8 8M12 4l-8 8" />
          </svg>
        </button>
      ) : null}
    </div>
  );
}

export type ModalTitleProps = ComponentProps<"h2">;

export function ModalTitle({ className, ref, ...props }: ModalTitleProps) {
  const { titleId } = useModalDialogContext("ModalTitle");

  return (
    <h2
      ref={ref}
      id={titleId}
      data-slot="dialog-title"
      className={cn(
        "text-base font-semibold tracking-tight text-card-foreground text-balance",
        className,
      )}
      {...props}
    />
  );
}

export type ModalDescriptionProps = ComponentProps<"p">;

export function ModalDescription({
  className,
  ref,
  ...props
}: ModalDescriptionProps) {
  const { descriptionId, setHasDescription } =
    useModalDialogContext("ModalDescription");

  useEffect(() => {
    setHasDescription(true);
    return () => setHasDescription(false);
  }, [setHasDescription]);

  return (
    <p
      ref={ref}
      id={descriptionId}
      data-slot="dialog-description"
      className={cn(
        "text-sm leading-relaxed text-muted-foreground text-pretty",
        className,
      )}
      {...props}
    />
  );
}

export type ModalBodyProps = ComponentProps<"div">;

export function ModalBody({ className, ref, ...props }: ModalBodyProps) {
  return (
    <div
      ref={ref}
      data-slot="dialog-body"
      className={cn(
        "overflow-y-auto px-6 py-5 text-sm text-card-foreground",
        className,
      )}
      {...props}
    />
  );
}

export type ModalFooterProps = ComponentProps<"div">;

export function ModalFooter({ className, ref, ...props }: ModalFooterProps) {
  return (
    <div
      ref={ref}
      data-slot="dialog-footer"
      className={cn(
        "flex flex-wrap items-center justify-end gap-2 border-t border-border bg-muted/35 px-6 py-4",
        className,
      )}
      {...props}
    />
  );
}
