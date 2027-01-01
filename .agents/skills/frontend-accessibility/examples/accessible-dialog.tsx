"use client";

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
  type Ref,
  type SyntheticEvent,
} from "react";

export interface AccessibleDialogProps {
  /** Controlled open state. */
  open: boolean;
  /** Called whenever the user dismisses the dialog via Escape, backdrop click, or the close button. */
  onOpenChange: (open: boolean) => void;
  /** Visible dialog heading referenced by `aria-labelledby`. */
  title: string;
  /** Optional concise summary referenced by `aria-describedby`. */
  description?: string;
  /** Dialog body content (form fields, details, action footer). */
  children: ReactNode;
  /**
   * Optional explicit target for focus restoration when the dialog closes.
   * When omitted, focus returns to the `HTMLElement` that held focus before opening.
   */
  returnFocusTo?: { readonly current: HTMLElement | null };
  /**
   * Optional element inside the dialog to receive initial focus on open
   * (e.g., a Cancel button in destructive confirmation dialogs).
   */
  initialFocusRef?: { readonly current: HTMLElement | null };
  /** Allow dismissal via Escape key, backdrop click, and header close button. Defaults to `true`. */
  dismissible?: boolean;
  /** Accessible label for the close icon button. Defaults to `"Close dialog"`. */
  closeLabel?: string;
  /** Optional additional classes merged onto the inner dialog surface. */
  className?: string;
  /** React 19 regular `ref` prop forwarding to the underlying native `<dialog>` element. */
  ref?: Ref<HTMLDialogElement>;
}

function assignRef<T>(ref: Ref<T> | undefined, value: T | null): void {
  if (!ref) return;
  if (typeof ref === "function") {
    ref(value);
    return;
  }
  ref.current = value;
}

/**
 * Production modal dialog built on native HTML `<dialog>` (`showModal()`).
 *
 * Accessibility & craft guarantees:
 * - Top-layer modal stacking with automatic background inertness via `showModal()`.
 * - Explicit `aria-labelledby` and conditional `aria-describedby`.
 * - Deterministic focus restoration to the invoking control on close or unmount.
 * - Pointer-down backdrop tracking prevents accidental dismissal when dragging text selection outward.
 * - Tailwind CSS v4 semantic tokens, `outline-hidden` forced-colors focus rings,
 *   and `@starting-style` transitions that degrade cleanly under `prefers-reduced-motion: reduce`.
 */
export function AccessibleDialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  returnFocusTo,
  initialFocusRef,
  dismissible = true,
  closeLabel = "Close dialog",
  className = "",
  ref,
}: AccessibleDialogProps) {
  const internalDialogRef = useRef<HTMLDialogElement | null>(null);
  const surfaceRef = useRef<HTMLDivElement | null>(null);
  const previouslyFocusedRef = useRef<HTMLElement | null>(null);
  const pointerStartedOnBackdropRef = useRef(false);
  const wasOpenRef = useRef(false);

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
    <dialog
      ref={setDialogRef}
      data-slot="dialog"
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      onCancel={handleCancel}
      onPointerDown={handlePointerDown}
      onClick={handleClick}
      className={[
        "fixed inset-0 m-auto max-h-[min(85dvh,42rem)] w-[min(calc(100vw-2rem),32rem)]",
        "overflow-visible bg-transparent p-0 text-foreground",
        "opacity-0 scale-95 transition-[opacity,transform,display,overlay] duration-200 ease-out transition-discrete",
        "open:opacity-100 open:scale-100 starting:open:opacity-0 starting:open:scale-95",
        "motion-reduce:transition-none motion-reduce:scale-100 motion-reduce:starting:open:opacity-100 motion-reduce:starting:open:scale-100",
        "backdrop:bg-foreground/35 dark:backdrop:bg-background/75",
        "backdrop:opacity-0 backdrop:transition-[opacity,display,overlay] backdrop:duration-200 backdrop:transition-discrete",
        "open:backdrop:opacity-100 starting:open:backdrop:opacity-0",
        "motion-reduce:backdrop:transition-none motion-reduce:starting:open:backdrop:opacity-100",
      ].join(" ")}
    >
      <div
        ref={surfaceRef}
        tabIndex={-1}
        data-slot="dialog-surface"
        className={[
          "flex max-h-[min(85dvh,42rem)] flex-col overflow-hidden rounded-xl border border-border bg-card text-card-foreground",
          "shadow-sm ring-1 ring-border/50 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring",
          className,
        ]
          .filter(Boolean)
          .join(" ")}
      >
        <div
          data-slot="dialog-header"
          className="flex items-start justify-between gap-4 border-b border-border px-6 py-4"
        >
          <div className="min-w-0 space-y-1">
            <h2
              id={titleId}
              className="text-base font-semibold tracking-tight text-card-foreground text-balance"
            >
              {title}
            </h2>
            {description ? (
              <p
                id={descriptionId}
                className="text-sm leading-relaxed text-muted-foreground text-pretty"
              >
                {description}
              </p>
            ) : null}
          </div>

          {dismissible ? (
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              aria-label={closeLabel}
              className="inline-flex min-h-11 min-w-11 shrink-0 -mr-2 -mt-2 items-center justify-center rounded-lg border border-transparent text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card"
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

        <div
          data-slot="dialog-body"
          className="overflow-y-auto px-6 py-5 text-sm text-card-foreground"
        >
          {children}
        </div>
      </div>
    </dialog>
  );
}
