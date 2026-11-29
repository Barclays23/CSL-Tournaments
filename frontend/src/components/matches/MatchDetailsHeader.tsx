import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/Button";
import { GlassCard } from "@/components/ui/GlassCard";
import { ICONS, TONES, ToneHeader, ToneIcon } from "@/components/ui/Tones";
import type { Season } from "@/types/season.types";
import type { SeasonMatch } from "@/types/seasonMatch.types";

interface MatchDetailsHeaderProps {
  season: Season | undefined; seasonId: string; adminMode: boolean; isAdmin: boolean;
  canManageActiveSeason: boolean; fixtureManagementHint: string | null; seasonDateRange: string;
  showEdit: boolean; match: SeasonMatch; onEditFixture: () => void; onCorrectCompletedResult: () => void;
}
export function MatchDetailsHeader({ season: selectedSeason, seasonId, adminMode, isAdmin, canManageActiveSeason, fixtureManagementHint, seasonDateRange, showEdit, match, onEditFixture, onCorrectCompletedResult }: MatchDetailsHeaderProps) {
  const tCorrection = TONES.gold, tSeason = TONES.gold, tHint = TONES.info, tFixture = TONES.primary;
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
          <div aria-hidden="true" className={`pointer-events-none absolute inset-0 ${tSeason.glow}`} />
          <div className="relative flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex min-w-0 items-start gap-3">
              <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${tSeason.chip}`}><ToneIcon d={ICONS.trophy} /></span>
              <div className="min-w-0">
                <p className={`text-xs font-semibold uppercase tracking-[0.14em] ${tSeason.text}`}>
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
        <GlassCard
          className={`mt-3 border p-4 ${tHint.glass}`}
          role="status"
        >
          <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex items-start gap-3">
              <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${tHint.chip}`}><ToneIcon d={ICONS.info} /></span>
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
        <GlassCard className={`mt-3 flex flex-wrap items-center justify-between gap-3 border p-4 ${tFixture.glass}`}>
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

      {/* Completed Result Correction Section */}
      {canManageActiveSeason && match.status === "completed" ? (
        <GlassCard className={`mt-3 flex flex-wrap items-center justify-between gap-3 border p-4 ${tCorrection.glass}`}>
          <ToneHeader
            as="h2"
            tone="gold"
            icon={<ToneIcon d={ICONS.alert} />}
            title="Completed Result Correction"
            description="Use the audited correction workflow to amend the official result. Ordinary goal editing is disabled."
          />
          <Button
            size="sm"
            variant="surface"
            onClick={onCorrectCompletedResult}
          >
            Correct Completed Result
          </Button>
        </GlassCard>
      ) : null}


  
    </>
  );
}
