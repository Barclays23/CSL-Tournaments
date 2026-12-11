import { useId, useState, type ReactNode } from "react";
import { GlassCard } from "@/components/ui/GlassCard";
import { TONES, ToneIcon, type Tone } from "@/components/ui/Tones";

interface CollapsibleSectionProps {
  title: string;
  // description?: string;
  description?: ReactNode;
  icon: string;
  tone: Tone;
  meta?: ReactNode;
  children: ReactNode;
  className?: string;
  defaultOpen?: boolean;
}

/** Accessible collapsible card. Each section controls its own expanded state. */
export function CollapsibleSection({
  title,
  description,
  icon,
  tone,
  meta,
  children,
  className = "mt-4",
  defaultOpen = false,
}: CollapsibleSectionProps) {
  const [open, setOpen] = useState(defaultOpen);
  const contentId = useId();
  const styles = TONES[tone];

  return (
    <GlassCard className={`overflow-hidden p-0 ${styles.glass} ${className}`}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={contentId}
        onClick={() => setOpen((current) => !current)}
        className="flex w-full items-stretch justify-between gap-3 p-4 text-left transition-colors hover:bg-glass-strong/40 focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2 sm:p-5"
      >
        {/* left: icon + title + description */}
        <span className="flex min-w-0 items-start gap-3">
          <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${styles.chip}`}>
            <ToneIcon d={icon} />
          </span>
          <span className="min-w-0">
            <span className="block font-display text-lg text-fg">{title}</span>
            {description ? (
              <span className="block text-xs text-muted">{description}</span>
            ) : null}
          </span>
        </span>

        {/* right: meta pills on top, chevron at the bottom */}
        <span className="flex shrink-0 flex-col items-end justify-between gap-3">
          <span className="flex flex-wrap items-center justify-end gap-2">{meta}</span>
          <span
            className={`flex h-7 w-7 items-center justify-center rounded-full border transition-transform ${styles.iconBtn} ${open ? "rotate-180" : ""}`}
            aria-hidden="true"
          >
            <svg
              viewBox="0 0 24 24"
              className="h-3.5 w-3.5"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M6 9l6 6 6-6" />
            </svg>
          </span>
        </span>
      </button>

      {open ? (
        <div id={contentId} className={`border-t p-4 sm:p-5 ${styles.divider}`}>
          {children}
        </div>
      ) : null}
    </GlassCard>
  );
}
