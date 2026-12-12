import { GlassCard } from "@/components/ui/GlassCard";
import { Button } from "@/components/ui/Button";
import { ICONS, ToneIcon } from "@/components/ui/Tones";

const REFRESH = "M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7";

export function ErrorState({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <GlassCard className="relative overflow-hidden border-danger/30 bg-danger/5 px-5 py-8 text-center sm:px-8 sm:py-12">
      {/* soft danger glow behind the icon */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-40 bg-linear-to-b from-danger/15 via-danger/4 to-transparent"
      />

      <div
        role="alert"
        className="relative mx-auto flex max-w-md flex-col items-center"
      >
        {/* icon with halo rings */}
        <span className="relative flex h-16 w-16 items-center justify-center sm:h-20 sm:w-20">
          <span
            aria-hidden="true"
            className="absolute inset-0 rounded-full border border-danger/20 bg-danger/5"
          />
          <span
            aria-hidden="true"
            className="absolute inset-2 rounded-full border border-danger/30 bg-danger/10 sm:inset-2.5"
          />
          <span className="relative flex h-9 w-9 items-center justify-center rounded-full bg-danger text-danger-fg shadow-glass sm:h-11 sm:w-11 [&_svg]:h-5 [&_svg]:w-5 sm:[&_svg]:h-6 sm:[&_svg]:w-6">
            <ToneIcon d={ICONS.alert} />
          </span>
        </span>

        <p className="mt-5 text-[11px] font-bold uppercase tracking-[0.18em] text-danger">
          Error
        </p>
        <h2 className="mt-1 font-display text-2xl text-fg sm:text-3xl">
          Something went wrong
        </h2>
        <p className="mt-1.5 text-sm text-muted">
          We couldn&rsquo;t load this content. Please try again.
        </p>

        {/* error details */}
        <p className="mt-4 w-full wrap-break-word rounded-xl border border-danger/25 bg-danger/10 px-3 py-2.5 text-xs leading-relaxed text-fg/80 sm:text-sm">
          {message}
        </p>

        {onRetry ? (
          <Button className="mt-6 w-full gap-2 sm:w-auto" onClick={onRetry}>
            <svg
              viewBox="0 0 24 24"
              className="h-4 w-4"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d={REFRESH} />
            </svg>
            Try again
          </Button>
        ) : null}
      </div>
    </GlassCard>
  );
}