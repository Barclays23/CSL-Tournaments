import { Link } from "@tanstack/react-router";
import { CalendarRange, ListOrdered, Swords } from "lucide-react";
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

/* Status pill shown above the featured match.
 * live = pulsing red · completed = muted · upcoming = accent */
function MatchStatusPill({ status }: { status?: SeasonMatch["status"] }) {
  if (status === "live") {
    return (
      <span className="inline-flex items-center gap-2 rounded-full border border-danger/40 bg-danger/10 px-3 py-1 text-xs font-bold text-danger">
        <span className="relative flex h-2 w-2">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-danger opacity-75 motion-reduce:animate-none" />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-danger" />
        </span>
        Live now
      </span>
    );
  }

  const completed = status === "completed";
  return (
    <span
      className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-semibold ${
        completed
          ? "border-line bg-surface/50 text-muted"
          : "border-accent/35 bg-accent/10 text-accent"
      }`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${completed ? "bg-muted" : "bg-accent"}`}
      />
      {completed ? "Last match" : "Next match"}
    </span>
  );
}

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

  const isLive = featuredMatch?.status === "live";

  return (
    <PageContainer className="pb-4">
      <section className="relative isolate overflow-hidden rounded-card border border-line shadow-glass">
        {/* ---------- BACKGROUND LAYERS ---------- */}
        <div aria-hidden="true" className="pitch-stripes absolute inset-0 -z-10" />
        <div aria-hidden="true" className="pitch-lines absolute inset-0 -z-10 opacity-70" />
        {/* readable left side, open right side */}
        <div
          aria-hidden="true"
          className="absolute inset-0 -z-10 bg-linear-to-r from-bg via-bg/85 to-bg/20"
        />
        {/* soft top-to-bottom vignette so the section blends into the page */}
        <div
          aria-hidden="true"
          className="absolute inset-0 -z-10 bg-linear-to-b from-transparent via-transparent to-bg/60"
        />
        {/* ambient colour glows */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -left-24 -top-24 -z-10 h-72 w-72 rounded-full bg-primary/25 blur-3xl"
        />
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute -bottom-32 right-0 -z-10 h-80 w-80 rounded-full blur-3xl transition-colors duration-700 ${
            isLive ? "bg-danger/20" : "bg-accent/20"
          }`}
        />

        {/* ---------- CONTENT ---------- */}
        <div className="relative grid min-w-0 gap-10 p-6 sm:p-10 lg:grid-cols-[1.15fr_0.95fr] lg:items-center lg:gap-14 lg:p-14">
          {/* LEFT: identity + actions */}
          <div className="min-w-0">
            <CslLogo
              variant="full"
              className="mb-5 h-16 w-52 max-w-full object-left sm:h-20 sm:w-60"
            />

            <h1 className="max-w-xl text-balance font-display text-5xl leading-[0.95] tracking-tight text-fg sm:text-6xl lg:text-7xl">
              {activeSeason?.name ??
                dashboardSummary?.tournamentName ??
                "CSL Football Tournament"}
            </h1>

            <p className="mt-5 max-w-md text-base leading-7 text-fg/80">
              Six teams, one community. Follow every fixture, result and
              standing of the tournament in one place.
            </p>

            <div className="mt-5 inline-flex items-center gap-2 rounded-full border border-gold/30 bg-gold/10 px-3.5 py-1.5 text-sm font-medium text-gold backdrop-blur-md">
              <CalendarRange className="h-4 w-4" aria-hidden="true" />
              {seasonDates}
            </div>

            <div className="mt-8 flex flex-wrap gap-3">
              <Link to="/standings">
                <Button variant="gold" className="gap-2 px-6">
                  <ListOrdered className="h-4 w-4" aria-hidden="true" />
                  View Standings
                </Button>
              </Link>
              <Link to="/matches">
                <Button variant="primary" className="gap-2 px-6">
                  <Swords className="h-4 w-4" aria-hidden="true" />
                  Fixtures & Results
                </Button>
              </Link>
            </div>
          </div>

          {/* RIGHT: featured match */}
          <div className="relative min-w-0">
            {/* glow ring behind the card */}
            <div
              aria-hidden="true"
              className={`pointer-events-none absolute -inset-3 -z-10 rounded-[1.75rem] bg-linear-to-br blur-2xl transition-colors duration-700 ${
                isLive
                  ? "from-danger/30 via-transparent to-danger/10"
                  : "from-accent/25 via-transparent to-primary/15"
              }`}
            />

            <GlassCard
              className={`p-4 ring-1 sm:p-5 ${
                isLive ? "ring-danger/30" : "ring-accent/25"
              }`}
            >
              <div className="mb-4 flex items-center justify-between gap-2">
                {matchesLoading ? (
                  <Skeleton className="h-6 w-24 rounded-full" />
                ) : (
                  <MatchStatusPill status={featuredMatch?.status} />
                )}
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
                    className="mt-4 block"
                  >
                    <Button variant="accent" className="w-full">
                      {isLive ? "Watch Live Updates" : "View Match"}
                    </Button>
                  </Link>
                </>
              ) : (
                <div className="flex flex-col items-center gap-2 py-10 text-center">
                  <Swords className="h-6 w-6 text-faint" aria-hidden="true" />
                  <p className="text-sm font-medium text-fg">No match yet</p>
                  <p className="text-xs text-muted">
                    Fixtures will show up here once they are scheduled.
                  </p>
                </div>
              )}
            </GlassCard>
          </div>
        </div>
      </section>
    </PageContainer>
  );
}