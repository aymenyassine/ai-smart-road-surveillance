import {
  createContext,
  useContext,
  useId,
  type ComponentProps,
  type ReactNode,
  type Ref,
} from "react";
import { cn } from "../../lib/cn";

export interface FormFieldControlProps {
  id: string;
  "aria-describedby": string | undefined;
  "aria-invalid": true | undefined;
  required?: boolean;
}

const FormFieldContext = createContext<FormFieldControlProps | null>(null);

/**
 * Returns the nearest `FormField` control bindings (`id`, `aria-describedby`,
 * `aria-invalid`, `required`), or `null` when rendered standalone.
 */
export function useFormFieldControl(): FormFieldControlProps | null {
  return useContext(FormFieldContext);
}

export interface FormFieldProps {
  /** Visible field label bound to the control via `htmlFor`. */
  label: string;
  /** Optional helper text wired into `aria-describedby`. */
  hint?: string;
  /** Optional validation message wired into `aria-describedby` and `aria-invalid`. */
  error?: string;
  /** Marks the field as required on both the label and control context. */
  required?: boolean;
  /** Optional explicit control id override (defaults to `useId()`). */
  htmlFor?: string;
  /** Additional classes merged onto the field wrapper. */
  className?: string;
  /** Field control(s) or render prop receiving `FormFieldControlProps`. */
  children: ReactNode | ((controlProps: FormFieldControlProps) => ReactNode);
  /** React 19 regular `ref` prop for the field wrapper. */
  ref?: Ref<HTMLDivElement>;
}

/**
 * Accessible form field container binding `<label>`, hint text, and error
 * feedback to its nested or render-prop control via `useId()`.
 */
export function FormField({
  label,
  hint,
  error,
  required,
  htmlFor,
  className,
  children,
  ref,
}: FormFieldProps) {
  const generatedId = useId();
  const controlId = htmlFor ?? generatedId;
  const hintId = `${controlId}-hint`;
  const errorId = `${controlId}-error`;

  const describedByParts: string[] = [];
  if (hint) describedByParts.push(hintId);
  if (error) describedByParts.push(errorId);

  const controlProps: FormFieldControlProps = {
    id: controlId,
    "aria-describedby":
      describedByParts.length > 0 ? describedByParts.join(" ") : undefined,
    "aria-invalid": error ? true : undefined,
    required,
  };

  return (
    <FormFieldContext value={controlProps}>
      <div
        ref={ref}
        data-slot="form-field"
        className={cn("grid gap-1.5", className)}
      >
        <label
          htmlFor={controlId}
          data-slot="form-label"
          className="text-xs font-medium text-foreground"
        >
          {label}
          {required ? (
            <span aria-hidden="true" className="ml-0.5 text-destructive">
              *
            </span>
          ) : null}
        </label>

        {typeof children === "function" ? children(controlProps) : children}

        {hint ? (
          <p
            id={hintId}
            data-slot="form-hint"
            className="text-xs text-muted-foreground"
          >
            {hint}
          </p>
        ) : null}

        {error ? (
          <p
            id={errorId}
            data-slot="form-error"
            role="alert"
            className="text-xs font-medium text-destructive"
          >
            {error}
          </p>
        ) : null}
      </div>
    </FormFieldContext>
  );
}

const controlBaseClasses = [
  "w-full min-h-10 pointer-coarse:min-h-11 rounded-md",
  "surface-raised border border-border px-3 py-2 text-sm text-foreground",
  "placeholder:text-muted-foreground",
  "transition-colors motion-reduce:transition-none",
  "aria-invalid:border-destructive",
  "focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
  "disabled:cursor-not-allowed disabled:opacity-50",
].join(" ");

export type InputProps = ComponentProps<"input">;

export function Input({
  className,
  id,
  "aria-describedby": ariaDescribedBy,
  "aria-invalid": ariaInvalid,
  required,
  ref,
  ...props
}: InputProps) {
  const field = useFormFieldControl();

  return (
    <input
      ref={ref}
      id={id ?? field?.id}
      aria-describedby={ariaDescribedBy ?? field?.["aria-describedby"]}
      aria-invalid={ariaInvalid ?? field?.["aria-invalid"]}
      required={required ?? field?.required}
      data-slot="input"
      className={cn(controlBaseClasses, className)}
      {...props}
    />
  );
}

export type SelectProps = ComponentProps<"select">;

export function Select({
  className,
  id,
  "aria-describedby": ariaDescribedBy,
  "aria-invalid": ariaInvalid,
  required,
  ref,
  ...props
}: SelectProps) {
  const field = useFormFieldControl();

  return (
    <select
      ref={ref}
      id={id ?? field?.id}
      aria-describedby={ariaDescribedBy ?? field?.["aria-describedby"]}
      aria-invalid={ariaInvalid ?? field?.["aria-invalid"]}
      required={required ?? field?.required}
      data-slot="select"
      className={cn(controlBaseClasses, className)}
      {...props}
    />
  );
}

export type TextareaProps = ComponentProps<"textarea">;

export function Textarea({
  className,
  id,
  "aria-describedby": ariaDescribedBy,
  "aria-invalid": ariaInvalid,
  required,
  ref,
  ...props
}: TextareaProps) {
  const field = useFormFieldControl();

  return (
    <textarea
      ref={ref}
      id={id ?? field?.id}
      aria-describedby={ariaDescribedBy ?? field?.["aria-describedby"]}
      aria-invalid={ariaInvalid ?? field?.["aria-invalid"]}
      required={required ?? field?.required}
      data-slot="textarea"
      className={cn(controlBaseClasses, "min-h-24 resize-y", className)}
      {...props}
    />
  );
}
