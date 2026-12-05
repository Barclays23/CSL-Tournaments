import type { LucideIcon } from "lucide-react";
import { GlassCard } from "@/components/ui/GlassCard";
import { TONES, type Tone } from "@/components/ui/Tones";

export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  tone = "accent",
}: {
  label: string;
  value: string | number;
  hint?: string;
  icon?: LucideIcon;
  /** Accent tone from TONES; drives border, wash, icon chip, label and hint. */
  tone?: Tone;
}) {
  const t = TONES[tone];
  return (
    <GlassCard
      className={`relative overflow-hidden p-4 backdrop-blur-xl shadow-glass transition duration-200 hover:-translate-y-0.5 motion-reduce:transform-none ${t.cardOff}`}
    >
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 ${t.glow}`}
      />
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute -right-6 -top-6 h-24 w-24 rounded-full blur-2xl opacity-60 ${t.chip}`}
      />
      <div className="relative">
        <div className="flex items-start justify-between gap-3">
          <p
            className={`text-xs font-semibold uppercase tracking-wide ${t.text}`}
          >
            {label}
          </p>
          {Icon ? (
            <span
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${t.chip}`}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
            </span>
          ) : null}
        </div>
        <p className="mt-3 font-display text-3xl leading-none tabular text-fg">
          {value}
        </p>
        {hint ? (
          <p
            className={`mt-3 border-t pt-2 text-xs text-muted ${t.divider}`}
          >
            {hint}
          </p>
        ) : null}
      </div>
    </GlassCard>
  );
}