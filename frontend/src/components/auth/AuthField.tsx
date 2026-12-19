import { forwardRef, useId, type InputHTMLAttributes, type ReactNode } from "react";
import { AlertCircle, type LucideIcon } from "lucide-react";

type AuthInputProps = InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  icon: LucideIcon;
  error?: string;
  hint?: string;
  trailing?: ReactNode;
};

/** Glass input with a tinted icon chip, accent focus glow and inline error. */
export const AuthInput = forwardRef<HTMLInputElement, AuthInputProps>(function AuthInput(
  { label, icon: Icon, error, hint, trailing, required, className, id, ...rest },
  ref,
) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const describedBy = `${inputId}-desc`;

  return (
    <div className={className}>
      <label htmlFor={inputId} className="mb-1.5 flex items-center gap-1 text-[13px] font-semibold text-fg">
        {label}
        {required ? <span className="text-accent">*</span> : null}
      </label>

      <div
        className={`group relative flex h-12 items-center gap-2.5 rounded-xl border bg-glass px-1.5 backdrop-blur-md transition duration-200 focus-within:bg-glass-strong focus-within:shadow-[0_0_0_4px_color-mix(in_oklab,var(--csl-accent)_16%,transparent)] ${
          error ? "border-danger/70" : "border-line focus-within:border-accent hover:border-accent/50"
        }`}
      >
        <span
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition duration-200 ${
            error
              ? "bg-danger/15 text-danger"
              : "bg-accent/10 text-accent group-focus-within:bg-accent group-focus-within:text-accent-fg"
          }`}
        >
          <Icon aria-hidden className="h-4.5 w-4.5" />
        </span>
        <input
          ref={ref}
          id={inputId}
          aria-invalid={error ? true : undefined}
          aria-describedby={error || hint ? describedBy : undefined}
          className="h-full min-w-0 flex-1 bg-transparent text-[15px] text-fg outline-none placeholder:text-faint"
          {...rest}
        />
        {trailing}
      </div>

      {error ? (
        <p id={describedBy} role="alert" className="mt-1.5 flex items-start gap-1.5 text-xs text-danger">
          <AlertCircle aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />
          {error}
        </p>
      ) : hint ? (
        <p id={describedBy} className="mt-1.5 text-xs leading-4 text-muted">{hint}</p>
      ) : null}
    </div>
  );
});

export const authSubmitClass =
  `group relative inline-flex h-12 w-full items-center justify-center gap-2 overflow-hidden rounded-xl 
  bg-gradient-to-r from-primary to-[color-mix(in_oklab,var(--csl-primary)_55%,var(--csl-accent))] px-6 
  text-[15px] font-bold text-primary-fg shadow-[0_14px_32px_-10px_color-mix(in_oklab,var(--csl-primary)_80%,transparent)] transition duration-200 
  hover:-translate-y-0.5 hover:shadow-[0_18px_36px_-10px_color-mix(in_oklab,var(--csl-accent)_45%,transparent)] 
  disabled:translate-y-0 disabled:cursor-not-allowed disabled:opacity-60 
  before:absolute before:inset-0 before:bg-gradient-to-b before:from-white/20 before:to-transparent`;