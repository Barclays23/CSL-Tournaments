import type { ReactNode } from "react";
import { Check } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { GlassCard } from "@/components/ui/GlassCard";
import type { Season, SeasonStatus } from "@/types/season.types";

export const SEASON_PANEL_CLASS =
  "rounded-2xl border border-line bg-surface/40 backdrop-blur-md";
export const SEASON_NATIVE_FIELD_CLASS =
  "w-full rounded-xl border border-line bg-surface/60 px-3 py-2 text-sm text-fg backdrop-blur-md outline-none transition focus:border-accent";

export type OptionalAwardType =
  | "golden_boot"
  | "golden_glove"
  | "player_of_the_season"
  | "best_young_player"
  | "best_defender"
  | "best_midfielder";

export const SEASON_OPTIONAL_AWARDS: { value: OptionalAwardType; label: string }[] = [
  { value: "golden_boot", label: "Golden Boot / Top Scorer" },
  { value: "golden_glove", label: "Golden Glove / Best Goalkeeper" },
  { value: "player_of_the_season", label: "Player of the Season / Best Player" },
  { value: "best_young_player", label: "Best Young Player" },
  { value: "best_defender", label: "Best Defender" },
  { value: "best_midfielder", label: "Best Midfielder" },
];

export const SEASON_TIE_BREAKER_LABELS: Record<
  NonNullable<Season["standingsTieBreakers"]>[number],
  string
> = {
  points: "Points",
  goalDifference: "Goal difference",
  goalsScored: "Goals scored",
  fairPlayScore: "Fair Play Score (lower is better)",
  teamNameAsc: "Team name (A–Z)",
};

export function formatSeasonCurrency(value: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(value);
}

const SEASON_LIFECYCLE_STATUSES: SeasonStatus[] = [
  "draft",
  "upcoming",
  "active",
  "completed",
  "archived",
];

export function getSeasonStatusLabel(status: SeasonStatus): string {
  return status.charAt(0).toUpperCase() + status.slice(1);
}

export function getSeasonStatusTone(
  status: SeasonStatus,
): "accent" | "gold" | "neutral" | "info" {
  return status === "active"
    ? "accent"
    : status === "completed"
      ? "gold"
      : status === "archived"
        ? "neutral"
        : "info";
}

export function SeasonDetailsIconTile({
  icon: Icon,
  tone = "surface",
}: {
  icon: LucideIcon;
  tone?: "surface" | "primary";
}) {
  return (
    <span
      className={
        "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-line backdrop-blur-md " +
        (tone === "primary"
          ? "bg-primary text-primary-fg"
          : "bg-surface/60 text-accent")
      }
    >
      <Icon className="h-5 w-5" />
    </span>
  );
}

export function SeasonDetailsSectionHeader({
  icon,
  title,
  hint,
  aside,
}: {
  icon: LucideIcon;
  title: string;
  hint?: ReactNode;
  aside?: ReactNode;
}) {
  return (
    <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
      <div className="flex items-start gap-3">
        <SeasonDetailsIconTile icon={icon} />
        <div>
          <h3 className="font-display text-xl text-fg">{title}</h3>
          {hint ? (
            <div className="mt-0.5 text-xs text-muted">{hint}</div>
          ) : null}
        </div>
      </div>
      {aside}
    </div>
  );
}

export function SeasonDetailsNote({
  children,
  tone = "muted",
}: {
  children: ReactNode;
  tone?: "muted" | "warning" | "danger";
}) {
  const styles = {
    muted: "border-line bg-surface/40 text-muted",
    warning: "border-warning/40 bg-warning/10 text-fg",
    danger: "border-danger/40 bg-danger/10 text-fg",
  }[tone];
  return (
    <div className={"rounded-xl border px-3 py-2 text-xs backdrop-blur-md " + styles}>
      {children}
    </div>
  );
}

export function SeasonConfigurationRow({
  label,
  value,
}: {
  label: string;
  value: string;
}) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-line/70 py-2 last:border-0 last:pb-0">
      <span className="text-xs text-muted">{label}</span>
      <span className="text-right text-xs font-semibold text-fg">{value}</span>
    </div>
  );
}

export function SeasonConfigurationCard({
  icon: Icon,
  title,
  children,
}: {
  icon: LucideIcon;
  title: string;
  children: ReactNode;
}) {
  return (
    <section className={SEASON_PANEL_CLASS + " p-4"}>
      <div className="mb-2 flex items-center gap-2">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/20 text-accent">
          <Icon className="h-4 w-4" />
        </span>
        <h4 className="text-sm font-semibold text-fg">{title}</h4>
      </div>
      {children}
    </section>
  );
}

export function SeasonStatsTile({
  label,
  value,
  icon,
}: {
  label: string;
  value: number;
  icon: LucideIcon;
}) {
  return (
    <GlassCard className="flex items-center gap-3 p-4">
      <SeasonDetailsIconTile icon={icon} />
      <div>
        <p className="text-xs text-muted">{label}</p>
        <p className="font-display text-2xl leading-tight tabular text-fg">
          {value}
        </p>
      </div>
    </GlassCard>
  );
}

export function SeasonLifecycleStepper({ current }: { current: SeasonStatus }) {
  const currentIndex = SEASON_LIFECYCLE_STATUSES.indexOf(current);
  return (
    <ol
      className="flex flex-wrap items-center gap-x-2 gap-y-2"
      aria-label="Season lifecycle"
    >
      {SEASON_LIFECYCLE_STATUSES.map((status, index) => {
        const done = index < currentIndex;
        const active = index === currentIndex;
        return (
          <li key={status} className="flex items-center gap-2">
            <span
              aria-current={active ? "step" : undefined}
              className={
                "flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-semibold backdrop-blur-md transition " +
                (active
                  ? "border-accent bg-accent text-accent-fg"
                  : done
                    ? "border-primary/60 bg-primary/20 text-fg"
                    : "border-line bg-surface/40 text-faint")
              }
            >
              {done ? (
                <Check className="h-3.5 w-3.5" />
              ) : (
                <span className="tabular">{index + 1}</span>
              )}
              {getSeasonStatusLabel(status)}
            </span>
            {index < SEASON_LIFECYCLE_STATUSES.length - 1 ? (
              <span
                className={
                  "h-px w-4 sm:w-6 " + (done ? "bg-primary" : "bg-line")
                }
              />
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}

export function SeasonSelectionChip({
  selected,
  disabled,
  onClick,
  children,
}: {
  selected: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      disabled={disabled}
      onClick={onClick}
      className={
        "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium backdrop-blur-md transition disabled:opacity-50 " +
        (selected
          ? "border-accent bg-accent/20 text-fg"
          : "border-line bg-surface/50 text-muted hover:border-accent hover:text-fg")
      }
    >
      {selected ? <Check className="h-3 w-3 text-accent" /> : null}
      {children}
    </button>
  );
}

const getTeamInitials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("") || "?";

export function SeasonTeamAvatar({
  name,
  muted = false,
}: {
  name: string;
  muted?: boolean;
}) {
  return (
    <span
      className={
        "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-line text-xs font-bold " +
        (muted ? "bg-surface/60 text-faint" : "bg-primary/25 text-accent")
      }
    >
      {getTeamInitials(name)}
    </span>
  );
}
