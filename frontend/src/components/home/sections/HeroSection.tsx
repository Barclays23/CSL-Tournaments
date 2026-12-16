import { Link } from "@tanstack/react-router";
import { CalendarRange } from "lucide-react";
import { CslLogo } from "@/components/brand/CslLogo";
import { PageContainer } from "@/components/layout/PageContainer";
import { SeasonFixtureCard } from "@/components/matches/SeasonFixtureCard";
import { Button } from "@/components/ui/Button";
import { GlassCard } from "@/components/ui/GlassCard";
import { Skeleton } from "@/components/ui/Skeleton";
import type { Season } from "@/types/season.types";
import type { SeasonMatch } from "@/types/seasonMatch.types";
import type { DashboardSummary } from "@/types/statistics.types";
import { formatDateRange } from "@/utils/formatDate";

export function HeroSection({
  activeSeason,
  dashboardSummary,
  featuredMatch,
  seasonId,
  matchesLoading,
}: {
  activeSeason?: Season;
  dashboardSummary?: DashboardSummary;
  featuredMatch?: SeasonMatch;
  seasonId: string;
  matchesLoading: boolean;
}) {
  const seasonDates = dashboardSummary
    ? formatDateRange(dashboardSummary.startDate, dashboardSummary.endDate)
    : activeSeason?.startDate
      ? formatDateRange(
          activeSeason.startDate,
          activeSeason.endDate ?? activeSeason.startDate,
        )
      : "Season dates";

  return (
    <PageContainer className="pb-4">
      <section className="relative overflow-hidden rounded-card border border-line">
        <div className="pitch-stripes absolute inset-0" />
        <div className="pitch-lines absolute inset-0" />
        <div className="absolute inset-0 bg-linear-to-r from-bg via-bg/90 to-bg/30" />
        <div className="relative grid min-w-0 gap-8 p-6 sm:p-10 lg:grid-cols-[1.2fr_0.9fr] lg:items-center">
          <div>
            <CslLogo
              variant="full"
              className="mb-3 h-20 w-64 max-w-full object-left sm:h-24 sm:w-72"
            />
            <h1 className="mt-3 max-w-xl font-display text-5xl leading-none text-fg sm:text-7xl">
              {activeSeason?.name ??
                dashboardSummary?.tournamentName ??
                "CSL Football Tournament"}
            </h1>
            <p className="mt-4 max-w-lg text-sm leading-6 text-fg/90">
              Six teams, one community and every moment of the tournament in
              one place.
            </p>
            <p className="mt-3 inline-flex items-center gap-2 text-sm text-gold">
              <CalendarRange className="h-4 w-4" />
              {seasonDates}
            </p>
            <div className="mt-6 flex flex-wrap gap-2">
              <Link to="/matches">
                <Button variant="surface">Fixtures & results</Button>
              </Link>
              <Link to="/standings">
                <Button>View standings</Button>
              </Link>
            </div>
          </div>

          <GlassCard className="p-4">
            <div className="mb-3 flex items-center justify-between gap-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted">
                {featuredMatch?.status === "live"
                  ? "Live match"
                  : featuredMatch?.status === "completed"
                    ? "Last match"
                    : "Next match"}
              </p>
              {featuredMatch?.status === "live" ? (
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-danger">
                  <span className="h-2 w-2 animate-pulse rounded-full bg-danger" />
                  LIVE
                </span>
              ) : null}
            </div>
            {matchesLoading ? (
              <Skeleton className="h-36" />
            ) : featuredMatch ? (
              <>
                <SeasonFixtureCard match={featuredMatch} />
                <Link
                  to="/matches/$matchId"
                  params={{ matchId: featuredMatch._id }}
                  search={{ seasonId }}
                  className="mt-3 block"
                >
                  <Button className="w-full">View match</Button>
                </Link>
              </>
            ) : (
              <p className="py-8 text-center text-sm text-muted">
                No match is available.
              </p>
            )}
          </GlassCard>
        </div>
      </section>
    </PageContainer>
  );
}
