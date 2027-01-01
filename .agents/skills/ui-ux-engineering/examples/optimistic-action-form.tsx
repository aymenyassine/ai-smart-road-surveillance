"use client";

import {
  useActionState,
  useId,
  useOptimistic,
  useState,
  type ComponentProps,
} from "react";
import { useFormStatus } from "react-dom";

/**
 * Portable React 19 + Strict TypeScript Optimistic Action Form
 *
 * Demonstrates:
 * - `useActionState` for typed async submission, inline validation, and recoverable errors
 * - `useOptimistic` for immediate UI feedback with automatic rollback on server rejection
 * - `useFormStatus` inside a dedicated child `<SubmitNoteButton />` of `<form>`
 * - Zero `useEffect`, zero `any`, zero `forwardRef` (`ref` passed as a regular React 19 prop)
 * - Complete interaction states: idle, hover, focus-visible, active, disabled, pending, empty, error, optimistic
 * - Tailwind CSS v4 semantic tokens (`bg-card`, `border-border`, `ring-ring`, `outline-hidden`, `bg-(--surface-subtle)`)
 */

export type ReviewDisposition = "UNDER_REVIEW" | "CONFIRMED" | "DISMISSED";

export interface ReviewNote {
  readonly id: string;
  readonly author: string;
  readonly disposition: ReviewDisposition;
  readonly message: string;
  readonly createdAtIso: string;
}

export interface CreateReviewNoteInput {
  readonly disposition: ReviewDisposition;
  readonly message: string;
}

interface OptimisticReviewNote extends ReviewNote {
  readonly deliveryState: "confirmed" | "pending";
}

interface FieldErrors {
  readonly message?: string;
  readonly disposition?: string;
}

interface FormActionState {
  readonly status: "idle" | "saved" | "error";
  readonly formError: string | null;
  readonly fieldErrors: FieldErrors;
  readonly announcement: string;
}

const DISPOSITION_OPTIONS: readonly {
  readonly value: ReviewDisposition;
  readonly label: string;
}[] = [
  { value: "UNDER_REVIEW", label: "Under review" },
  { value: "CONFIRMED", label: "Confirmed match" },
  { value: "DISMISSED", label: "Dismissed false positive" },
];

const DISPOSITION_BADGE_STYLES: Record<ReviewDisposition, string> = {
  UNDER_REVIEW: "border-warning/30 bg-warning-surface text-warning-foreground",
  CONFIRMED:
    "border-destructive/30 bg-destructive-surface text-destructive-foreground",
  DISMISSED: "border-success/30 bg-success-surface text-success-foreground",
};

const MIN_NOTE_LENGTH = 8;
const MAX_NOTE_LENGTH = 400;

const INITIAL_ACTION_STATE: FormActionState = {
  status: "idle",
  formError: null,
  fieldErrors: {},
  announcement: "",
};

function isReviewDisposition(value: string): value is ReviewDisposition {
  return (
    value === "UNDER_REVIEW" || value === "CONFIRMED" || value === "DISMISSED"
  );
}

function validateMessage(rawMessage: string): string | undefined {
  const trimmed = rawMessage.trim();
  if (trimmed.length === 0) {
    return "Enter an operational review note before saving.";
  }
  if (trimmed.length < MIN_NOTE_LENGTH) {
    return `Provide at least ${MIN_NOTE_LENGTH} characters of context.`;
  }
  if (trimmed.length > MAX_NOTE_LENGTH) {
    return `Keep the note within ${MAX_NOTE_LENGTH} characters.`;
  }
  return undefined;
}

function formatTimestamp(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return isoString;
  }
  return new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(date);
}

interface SubmitNoteButtonProps
  extends Omit<ComponentProps<"button">, "type" | "children"> {
  readonly idleLabel?: string;
  readonly pendingLabel?: string;
}

/**
 * Dedicated child of `<form>` so `useFormStatus()` reads the parent form's active transition.
 * Accepts `ref` directly as a regular React 19 prop (no `forwardRef`).
 */
export function SubmitNoteButton({
  idleLabel = "Record decision",
  pendingLabel = "Recording…",
  disabled,
  className = "",
  ref,
  ...rest
}: SubmitNoteButtonProps) {
  const { pending } = useFormStatus();
  const isDisabled = Boolean(disabled) || pending;

  return (
    <button
      ref={ref}
      type="submit"
      disabled={isDisabled}
      aria-busy={pending}
      className={[
        "inline-flex min-h-11 sm:min-h-9 items-center justify-center gap-2 rounded-md border border-transparent",
        "bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors duration-150",
        "hover:bg-primary/90 active:translate-y-px",
        "outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        "disabled:pointer-events-none disabled:opacity-50",
        className,
      ].join(" ")}
      {...rest}
    >
      {pending ? (
        <>
          <span
            aria-hidden="true"
            className="size-3.5 animate-spin rounded-full border-2 border-current border-t-transparent motion-reduce:animate-none"
          />
          <span>{pendingLabel}</span>
        </>
      ) : (
        <span>{idleLabel}</span>
      )}
    </button>
  );
}

export interface OptimisticReviewFormProps
  extends Omit<ComponentProps<"section">, "onSubmit"> {
  readonly initialNotes: readonly ReviewNote[];
  readonly currentOperator: string;
  readonly onSubmitNote: (input: CreateReviewNoteInput) => Promise<ReviewNote>;
  readonly onCommitted?: (savedNote: ReviewNote) => void;
}

export function OptimisticReviewForm({
  initialNotes,
  currentOperator,
  onSubmitNote,
  onCommitted,
  className = "",
  ref,
  ...rest
}: OptimisticReviewFormProps) {
  const formHeadingId = useId();
  const dispositionFieldId = useId();
  const messageFieldId = useId();
  const messageHintId = useId();
  const messageErrorId = useId();

  const [committedNotes, setCommittedNotes] =
    useState<readonly ReviewNote[]>(initialNotes);
  const [disposition, setDisposition] =
    useState<ReviewDisposition>("UNDER_REVIEW");
  const [message, setMessage] = useState<string>("");
  const [touchedMessage, setTouchedMessage] = useState<boolean>(false);

  const [optimisticNotes, addOptimisticNote] = useOptimistic<
    readonly OptimisticReviewNote[],
    OptimisticReviewNote
  >(
    committedNotes.map((note) => ({ ...note, deliveryState: "confirmed" })),
    (currentList, pendingNote) => [pendingNote, ...currentList],
  );

  const [actionState, formAction] = useActionState<FormActionState, FormData>(
    async (_previousState, formData): Promise<FormActionState> => {
      const rawDisposition = String(formData.get("disposition") ?? "");
      const rawMessage = String(formData.get("message") ?? "");

      const messageError = validateMessage(rawMessage);
      const dispositionError = isReviewDisposition(rawDisposition)
        ? undefined
        : "Select a valid disposition state.";

      if (messageError !== undefined || dispositionError !== undefined) {
        setTouchedMessage(true);
        return {
          status: "error",
          formError: null,
          fieldErrors: {
            message: messageError,
            disposition: dispositionError,
          },
          announcement: "Review note could not be saved. Check the highlighted fields.",
        };
      }

      const validDisposition: ReviewDisposition = isReviewDisposition(
        rawDisposition,
      )
        ? rawDisposition
        : "UNDER_REVIEW";
      const trimmedMessage = rawMessage.trim();

      const optimisticEntry: OptimisticReviewNote = {
        id: `optimistic-${Date.now()}`,
        author: currentOperator,
        disposition: validDisposition,
        message: trimmedMessage,
        createdAtIso: new Date().toISOString(),
        deliveryState: "pending",
      };

      // Immediately reflect the note inside the active form Transition.
      // If `onSubmitNote` rejects, React reverts `optimisticNotes` automatically.
      addOptimisticNote(optimisticEntry);

      try {
        const persistedNote = await onSubmitNote({
          disposition: validDisposition,
          message: trimmedMessage,
        });

        setCommittedNotes((previous) => [persistedNote, ...previous]);
        setMessage("");
        setTouchedMessage(false);
        onCommitted?.(persistedNote);

        return {
          status: "saved",
          formError: null,
          fieldErrors: {},
          announcement: `Decision recorded as ${validDisposition.replace("_", " ").toLowerCase()}.`,
        };
      } catch (caught: unknown) {
        const fallbackMessage =
          caught instanceof Error && caught.message.trim().length > 0
            ? caught.message
            : "Network or server error while saving the decision. Your draft was preserved.";

        return {
          status: "error",
          formError: fallbackMessage,
          fieldErrors: {},
          announcement: `Save failed: ${fallbackMessage}`,
        };
      }
    },
    INITIAL_ACTION_STATE,
  );

  // Derived inline error during render (zero useEffect):
  // Validate on blur/submit first; once an error is active, revalidate eagerly on change.
  const activeMessageError =
    touchedMessage || actionState.fieldErrors.message !== undefined
      ? validateMessage(message) ?? actionState.fieldErrors.message
      : undefined;

  const remainingChars = MAX_NOTE_LENGTH - message.length;
  const messageDescribedBy = activeMessageError
    ? `${messageErrorId} ${messageHintId}`
    : messageHintId;

  return (
    <section
      ref={ref}
      aria-labelledby={formHeadingId}
      className={[
        "rounded-lg border border-border bg-card text-card-foreground",
        "shadow-[inset_0_1px_0_0_var(--bezel-highlight)]",
        className,
      ].join(" ")}
      {...rest}
    >
      <header className="flex items-center justify-between border-b border-border px-4 py-3">
        <div>
          <h2
            id={formHeadingId}
            className="text-sm font-medium tracking-[-0.01em] text-foreground"
          >
            Operator Arbitration Log
          </h2>
          <p className="text-xs text-muted-foreground">
            Recorded decisions update the audit timeline immediately.
          </p>
        </div>
        <span className="font-mono text-xs tabular-nums text-muted-foreground">
          {optimisticNotes.length}{" "}
          {optimisticNotes.length === 1 ? "ENTRY" : "ENTRIES"}
        </span>
      </header>

      <form action={formAction} noValidate className="space-y-4 p-4">
        {actionState.formError !== null && (
          <div
            role="alert"
            className="rounded-md border border-destructive/30 bg-destructive-surface px-3 py-2.5 text-sm text-destructive-foreground"
          >
            <p className="font-medium">Unable to save decision</p>
            <p className="mt-0.5 text-xs opacity-90">{actionState.formError}</p>
          </div>
        )}

        <div className="space-y-1.5">
          <label
            htmlFor={dispositionFieldId}
            className="block text-xs font-medium text-foreground"
          >
            Disposition
          </label>
          <select
            id={dispositionFieldId}
            name="disposition"
            value={disposition}
            onChange={(event) => {
              const nextValue = event.target.value;
              if (isReviewDisposition(nextValue)) {
                setDisposition(nextValue);
              }
            }}
            aria-invalid={actionState.fieldErrors.disposition !== undefined}
            className="min-h-11 sm:min-h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
          >
            {DISPOSITION_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-baseline justify-between gap-2">
            <label
              htmlFor={messageFieldId}
              className="block text-xs font-medium text-foreground"
            >
              Verification note
            </label>
            <span
              id={messageHintId}
              className={[
                "font-mono text-xs tabular-nums",
                remainingChars < 0
                  ? "text-destructive"
                  : "text-muted-foreground",
              ].join(" ")}
            >
              {remainingChars} chars left
            </span>
          </div>

          <textarea
            id={messageFieldId}
            name="message"
            rows={3}
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            onBlur={() => {
              if (message.trim().length > 0) {
                setTouchedMessage(true);
              }
            }}
            aria-invalid={activeMessageError !== undefined}
            aria-describedby={messageDescribedBy}
            placeholder="Cite visual evidence from the capture (plate characters, body color, camera angle)…"
            className={[
              "w-full resize-y rounded-md border bg-background px-3 py-2 text-sm leading-relaxed text-foreground placeholder:text-muted-foreground",
              "outline-hidden focus-visible:ring-2 focus-visible:ring-ring",
              activeMessageError !== undefined
                ? "border-destructive focus-visible:ring-destructive"
                : "border-input",
            ].join(" ")}
          />

          {activeMessageError !== undefined && (
            <p
              id={messageErrorId}
              role="alert"
              className="text-xs font-medium text-destructive"
            >
              {activeMessageError}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <p
            aria-live="polite"
            className="text-xs text-muted-foreground"
          >
            {actionState.announcement}
          </p>
          <SubmitNoteButton />
        </div>
      </form>

      <div className="border-t border-border bg-(--surface-subtle) p-4">
        {optimisticNotes.length === 0 ? (
          <div className="rounded-md border border-dashed border-border px-4 py-6 text-center">
            <p className="text-sm font-medium text-foreground">
              No arbitration notes recorded yet
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Select a disposition and log visual findings above to start the
              audit trail.
            </p>
          </div>
        ) : (
          <ol className="space-y-2.5" aria-label="Recorded arbitration notes">
            {optimisticNotes.map((entry) => {
              const isPendingEntry = entry.deliveryState === "pending";
              return (
                <li
                  key={entry.id}
                  aria-busy={isPendingEntry}
                  className={[
                    "rounded-md border border-border bg-card px-3.5 py-2.5 transition-opacity duration-150",
                    isPendingEntry ? "opacity-70" : "opacity-100",
                  ].join(" ")}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className={[
                          "inline-flex items-center rounded-xs border px-1.5 py-0.5 font-mono text-[11px] font-medium uppercase tracking-[0.06em]",
                          DISPOSITION_BADGE_STYLES[entry.disposition],
                        ].join(" ")}
                      >
                        {entry.disposition.replace("_", " ")}
                      </span>
                      <span className="text-xs font-medium text-foreground">
                        {entry.author}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 font-mono text-xs tabular-nums text-muted-foreground">
                      {isPendingEntry && (
                        <span className="text-info-foreground">Syncing…</span>
                      )}
                      <time dateTime={entry.createdAtIso}>
                        {formatTimestamp(entry.createdAtIso)}
                      </time>
                    </div>
                  </div>
                  <p className="mt-1.5 text-sm leading-relaxed text-foreground">
                    {entry.message}
                  </p>
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </section>
  );
}
