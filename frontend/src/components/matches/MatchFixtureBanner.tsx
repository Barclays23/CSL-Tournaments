import { TONES, pillClass } from "@/components/ui/Tones";
import { TeamBadge, readTeam } from "@/components/matches/MatchTeamBadge";
import type { SeasonMatch } from "@/types/seasonMatch.types";

const statusLabel = (status: string) =>
  status.split("_").map((part) => part[0]?.toUpperCase() + part.slice(1)).join(" ");

export function MatchFixtureBanner({
  match,
  className = "",
}: {
  match: SeasonMatch;
  className?: string;
}) {
  const home = readTeam(match.homeSeasonTeamRef, "Home");
  const away = readTeam(match.awaySeasonTeamRef, "Away");

  return (
    <div
      className={
        "relative overflow-hidden rounded-2xl border p-4 sm:p-5 " +
        TONES.primary.glass + " " + className
      }
    >
      <div
        aria-hidden="true"
        className={"pointer-events-none absolute inset-0 " + TONES.primary.glow}
      />
      <div className="relative grid grid-cols-[1fr_auto_1fr] items-center gap-3">
        <div className="flex min-w-0 flex-col items-center gap-2 text-center sm:flex-row sm:text-left">
          <TeamBadge name={home.name} logo={home.logo} tone="primary" size="lg" />
          <p className="min-w-0 wrap-break-word font-display text-sm text-fg sm:text-base">
            {home.name}
          </p>
        </div>
        <div className="flex flex-col items-center gap-1.5">
          <span className={"text-xs font-bold uppercase tracking-[0.2em] " + TONES.primary.text}>
            VS
          </span>
          <span className={pillClass(match.status === "cancelled" ? "gold" : "accent")}>
            {statusLabel(match.status)}
          </span>
        </div>
        <div className="flex min-w-0 flex-col items-center gap-2 text-center sm:flex-row-reverse sm:text-right">
          <TeamBadge name={away.name} logo={away.logo} tone="primary" size="lg" />
          <p className="min-w-0 wrap-break-word font-display text-sm text-fg sm:text-base">
            {away.name}
          </p>
        </div>
      </div>
    </div>
  );
}