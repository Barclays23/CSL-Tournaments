import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/Button";
import { GlassCard } from "@/components/ui/GlassCard";
import { ICONS, TONES, ToneHeader, ToneIcon, pillClass } from "@/components/ui/Tones";
import { TeamBadge, readTeam } from "@/components/matches/MatchTeamBadge";
import type { Season } from "@/types/season.types";
import type { SeasonMatch } from "@/types/seasonMatch.types";
import type { Asset } from "@/types/api.types";
import { STAGE_LABEL } from "@/utils/matchDetails";
import { formatDate, formatTime } from "@/utils/formatDate";



interface MatchDetailsHeaderProps {
  match: SeasonMatch;
  groupName: string | null;
  venueName: string | null;
  venueImage: Asset | null;
  season: Season | undefined;
  seasonId: string;
  adminMode: boolean;
  isAdmin: boolean;
  fixtureManagementHint: string | null;
  seasonDateRange: string;
  showEdit: boolean;
  onEditFixture: () => void;
}


export function MatchDetailsHeader({
  match,
  groupName,
  venueName,
  venueImage,
  season: selectedSeason, 
  seasonId, 
  adminMode, 
  isAdmin, 
  fixtureManagementHint, 
  seasonDateRange, 
  showEdit, 
  onEditFixture 
}: MatchDetailsHeaderProps) {
  const tSeason = TONES.gold,
    tHint = TONES.info,
    tFixture = TONES.primary;
  const home = readTeam(match.homeSeasonTeamRef, "Home");
  const away = readTeam(match.awaySeasonTeamRef, "Away");

  return (
    <>
      {/* Link to Matches Page */}
      <Link
        to={adminMode ? "/admin/matches" : "/matches"}
        search={{ seasonId }}
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-accent"
      >
        <svg
          viewBox="0 0 24 24"
          className="h-4 w-4"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M15 5l-7 7 7 7" />
        </svg>
        Back to Matches
      </Link>

      {/* Season Info Banner */}
      {selectedSeason ? (
        <section
          aria-label="Selected season information"
          className={`relative mb-5 mt-3 overflow-hidden rounded-2xl border p-4 sm:p-5 ${tSeason.glass}`}
        >
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute inset-0 ${tSeason.glow}`}
          />
          <div className="relative flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex min-w-0 items-start gap-3">
              <span
                className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${tSeason.chip}`}
              >
                <ToneIcon d={ICONS.trophy} />
              </span>
              <div className="min-w-0">
                <p
                  className={`text-xs font-semibold uppercase tracking-[0.14em] ${tSeason.text}`}
                >
                  Season {selectedSeason.year} <span aria-hidden="true">·</span>{" "}
                  Edition {selectedSeason.seasonNumber}
                </p>
                <h2 className="mt-1 truncate font-display text-xl text-fg sm:text-2xl">
                  {selectedSeason.name}
                </h2>
                <p className="mt-2 text-sm text-muted">{seasonDateRange}</p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2 self-start rounded-full border border-line bg-surface px-3 py-1.5">
              <span
                aria-hidden="true"
                className={`h-2 w-2 rounded-full ${
                  selectedSeason.status === "active"
                    ? "bg-success"
                    : selectedSeason.status === "upcoming"
                      ? "bg-info"
                      : selectedSeason.status === "completed"
                        ? "bg-muted"
                        : selectedSeason.status === "archived"
                          ? "bg-warning"
                          : "bg-line"
                }`}
              />
              <span className="text-xs font-semibold capitalize text-fg">
                Status: {selectedSeason.status}
              </span>
            </div>
          </div>
        </section>
      ) : null}

      {/* Fixture Management Hint (For Admin) */}
      {adminMode && isAdmin && fixtureManagementHint ? (
        <GlassCard className={`mt-3 border p-4 ${tHint.glass}`} role="status">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex items-start gap-3">
              <span
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${tHint.chip}`}
              >
                <ToneIcon d={ICONS.info} />
              </span>
              <div>
                <p className={`font-semibold ${tHint.text}`}>
                  Fixture management is currently unavailable
                </p>
                <p className="mt-1 text-sm leading-6 text-muted">
                  {fixtureManagementHint}
                </p>
              </div>
            </div>
            {selectedSeason && selectedSeason.status !== "active" ? (
              <Link
                to="/admin/seasons/$seasonId"
                params={{ seasonId: selectedSeason._id }}
                className="shrink-0 text-sm font-semibold text-accent underline-offset-4 hover:underline"
              >
                Go to Selected Season
              </Link>
            ) : null}
          </div>
        </GlassCard>
      ) : null}

      {/* Edit Fixture */}
      {showEdit ? (
        <GlassCard
          className={`mt-3 flex flex-wrap items-center justify-between gap-3 border p-4 ${tFixture.glass}`}
        >
          <ToneHeader
            as="h2"
            tone="primary"
            icon={<ToneIcon d={ICONS.edit} />}
            title="Fixture Details"
            description="Update venue, participants or other fixture information."
          />
          <Button size="sm" variant="surface" onClick={onEditFixture}>
            Edit Fixture
          </Button>
        </GlassCard>
      ) : null}

      {/* Fixture identity, venue details and participating teams */}
      <div className="@container mt-4">
        <div
          className={
            "relative overflow-hidden rounded-2xl border p-4 sm:p-5 " +
            TONES.primary.glass
          }
        >
          <div
            aria-hidden="true"
            className={"pointer-events-none absolute inset-0 " + TONES.primary.glow}
          />
          <div className="relative">
            <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
              <div className="min-w-0">
                <p className="font-display text-sm text-fg @sm:text-base @3xl:text-lg">
                  Match {match.matchNumber} <span className="text-faint">·</span> Round {match.roundNumber}
                </p>
                <p className="text-[11px] text-muted @sm:text-xs">
                  {STAGE_LABEL[match.stage]}
                  {groupName ? <span className="text-faint"> · {groupName}</span> : null}
                </p>
              </div>
              <div className="flex min-w-0 flex-col gap-0.5 text-[11px] text-muted @sm:text-xs @md:items-end">
                <span className="inline-flex items-center gap-1.5">
                  <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <rect x="3.5" y="5" width="17" height="15.5" rx="3" />
                    <path d="M8 3v4M16 3v4M3.5 10h17" />
                  </svg>
                  {formatDate(match.kickoffAt)} · {formatTime(match.kickoffAt)}
                </span>
                {venueName ? (
                  <span className="inline-flex min-w-0 items-center gap-1.5">
                    <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21z" />
                      <circle cx="12" cy="9.5" r="2.5" />
                    </svg>
                    <span className="min-w-0 wrap-break-word">{venueName}</span>
                  </span>
                ) : null}
              </div>
            </div>
            {venueImage ? (
              <div className="ml-auto mt-2 w-32 overflow-hidden rounded-xl border border-line bg-surface @sm:w-44">
                <img
                  src={venueImage.url}
                  alt={venueName ? `${venueName} ground` : "Match venue"}
                  className="aspect-video w-full object-cover"
                />
              </div>
            ) : null}
            <div aria-hidden="true" className="mt-3 h-px bg-linear-to-r from-transparent via-line to-transparent @sm:mt-4" />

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
                  {match.status.split("_").map((part) => part[0]?.toUpperCase() + part.slice(1)).join(" ")}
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
        </div>
      </div>
    </>
  );
}
