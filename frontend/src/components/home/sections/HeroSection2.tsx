import { useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowUpRight,
  CalendarRange,
  ListOrdered,
  Radio,
  Sparkles,
  Swords,
  Trophy,
} from "lucide-react";
import { CslLogo } from "@/components/brand/CslLogo";
import { PageContainer } from "@/components/layout/PageContainer";
import { SeasonFixtureCard } from "@/components/matches/SeasonFixtureCard";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";
import type { Season } from "@/types/season.types";
import type { SeasonMatch } from "@/types/seasonMatch.types";
import type { DashboardSummary } from "@/types/statistics.types";
import { formatDateRange } from "@/utils/formatDate";

export interface HeroSection2Props {
  readonly activeSeason?: Season;
  readonly dashboardSummary?: DashboardSummary;
  readonly featuredMatch?: SeasonMatch;
  readonly seasonId: string;
  readonly matchesLoading: boolean;
  /** Public path to the full-bleed hero background image. */
  readonly bannerSrc?: string;
}

type SpotlightTone = "live" | "completed" | "upcoming";

interface SpotlightTheme {
  readonly aura: string;
  readonly border: string;
  readonly topHairline: string;
  readonly headerBg: string;
  readonly tagLabel: string;
  readonly tagClass: string;
}

const DEFAULT_BANNER_SRC = "/hero/home-hero-banner-image-csl-2026.jpg";

const SPOTLIGHT_THEMES: Record<SpotlightTone, SpotlightTheme> = {
  live: {
    aura: "from-danger/35 via-danger/10 to-transparent",
    border: "border-danger/45",
    topHairline: "from-transparent via-danger/85 to-transparent",
    headerBg: "bg-linear-to-r from-danger/15 via-surface/80 to-surface/55",
    tagLabel: "Live Center",
    tagClass: "text-danger",
  },
  completed: {
    aura: "from-gold/25 via-primary/15 to-transparent",
    border: "border-gold/35",
    topHairline: "from-transparent via-gold/75 to-transparent",
    headerBg: "bg-linear-to-r from-gold/12 via-surface/80 to-surface/55",
    tagLabel: "Latest Result",
    tagClass: "text-gold",
  },
  upcoming: {
    aura: "from-accent/30 via-primary/20 to-info/10",
    border: "border-accent/35",
    topHairline: "from-primary/60 via-accent/80 to-info/60",
    headerBg: "bg-linear-to-r from-primary/20 via-surface/80 to-surface/55",
    tagLabel: "Match Spotlight",
    tagClass: "text-accent",
  },
};

function getSpotlightTone(status?: SeasonMatch["status"]): SpotlightTone {
  if (status === "live") return "live";
  if (status === "completed") return "completed";
  return "upcoming";
}

function MatchStatusPill({
  status,
}: {
  readonly status?: SeasonMatch["status"];
}) {
  if (status === "live") {
    return (
      <span className="inline-flex items-center gap-2 rounded-full border border-danger/50 bg-danger/15 px-3 py-1 text-xs font-extrabold uppercase tracking-wider text-danger shadow-[0_0_20px_-6px_var(--csl-danger)]">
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
      className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-bold uppercase tracking-wider ${
        completed
          ? "border-gold/40 bg-gold/12 text-gold"
          : "border-accent/40 bg-accent/12 text-accent"
      }`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${
          completed
            ? "bg-gold"
            : "animate-pulse bg-accent motion-reduce:animate-none"
        }`}
      />
      {completed ? "Last match" : "Up next"}
    </span>
  );
}

export function HeroSection2({
  activeSeason,
  dashboardSummary,
  featuredMatch,
  seasonId,
  matchesLoading,
  bannerSrc = DEFAULT_BANNER_SRC,
}: HeroSection2Props) {
  const [bannerError, setBannerError] = useState<boolean>(false);

  const seasonDates = activeSeason?.startDate
    ? formatDateRange(
        activeSeason.startDate,
        activeSeason.endDate ?? activeSeason.startDate,
      )
    : dashboardSummary
      ? formatDateRange(dashboardSummary.startDate, dashboardSummary.endDate)
      : "Season dates TBA";

  const tournamentTitle =
    activeSeason?.name ??
    dashboardSummary?.tournamentName ??
    "CSL Football Tournament";

  const spotlightTone = getSpotlightTone(featuredMatch?.status);
  const spotlightTheme = SPOTLIGHT_THEMES[spotlightTone];
  const isLive = spotlightTone === "live";

  const seasonEditionLabel = activeSeason
    ? `Season ${String(activeSeason.seasonNumber).padStart(2, "0")} · ${activeSeason.year}`
    : "Official League Hub";

  return (
    <PageContainer className="pb-4">
      <section className="relative isolate overflow-hidden rounded-4xl border border-line bg-bg-secondary shadow-glass">
        {/* Luminous Top Edge Hairline */}
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-x-0 top-0 z-10 h-px bg-linear-to-r ${
            isLive
              ? "from-transparent via-danger/80 to-transparent"
              : "from-primary/60 via-accent/80 to-info/60"
          }`}
        />

        {/* ---------- FULL-BLEED BACKGROUND IMAGE & READABILITY SCRIMS ---------- */}
        {!bannerError ? (
          <img
            src={bannerSrc}
            alt=""
            aria-hidden="true"
            loading="eager"
            decoding="async"
            onError={() => setBannerError(true)}
            className="pointer-events-none absolute inset-0 -z-20 h-full w-full object-cover object-center"
          />
        ) : (
          <>
            <div
              aria-hidden="true"
              className="pitch-stripes absolute inset-0 -z-20 opacity-50"
            />
            <div
              aria-hidden="true"
              className="pitch-lines absolute inset-0 -z-20 opacity-55"
            />
          </>
        )}

        {/* Directional gradient scrim: strong on left for text legibility, lighter on right to reveal artwork */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 -z-10 bg-linear-to-r from-bg/92 via-bg/10 to-bg/45"
        />
        {/* Vertical atmospheric vignette */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 -z-10 bg-linear-to-t from-bg/90 via-transparent to-bg/35"
        />

        {/* ---------- MAIN STAGE ---------- */}
        <div className="relative grid min-w-0 gap-8 p-6 sm:p-10 lg:min-h-[470px] lg:grid-cols-[1.15fr_0.85fr] lg:items-start lg:gap-10 lg:px-12 lg:pt-8 lg:pb-16">
          {/* LEFT: Identity, Schedule & Primary Actions */}
          <div className="min-w-0 lg:self-center">
            {/* Brand Lockup + Edition Pill */}
            <div className="flex flex-wrap items-center gap-3.5 sm:gap-4">
              <CslLogo
                variant="full"
                className="h-14 w-44 max-w-full object-left drop-shadow-md sm:h-16 sm:w-52"
              />
              <span
                aria-hidden="true"
                className="hidden h-7 w-px bg-line sm:inline-block"
              />
              <span className="inline-flex items-center gap-2 rounded-full border border-accent/40 bg-bg/65 px-3 py-1 text-[11px] font-bold uppercase tracking-widest text-accent backdrop-blur-md">
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    activeSeason?.status === "active"
                      ? "animate-pulse bg-success motion-reduce:animate-none"
                      : "bg-accent"
                  }`}
                />
                {seasonEditionLabel}
              </span>
            </div>

            {/* Display Title */}
            <h1 className="mt-5 max-w-xl text-balance font-display text-4xl leading-[0.96] tracking-tight text-fg drop-shadow-sm sm:text-6xl lg:text-[4.25rem]">
              {tournamentTitle}
            </h1>

            <p className="mt-4 max-w-md text-sm leading-relaxed text-fg/85 sm:text-base sm:leading-7">
              Six teams, one community. Follow every fixture, live match update,
              result and standing of the tournament in one place.
            </p>

            {/* Styled Season Schedule Chip */}
            <div className="mt-6 inline-flex items-center gap-3 rounded-2xl border border-gold/35 bg-bg/70 px-3.5 py-2 backdrop-blur-md">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-gold/35 bg-gold/15 text-gold">
                <CalendarRange className="h-4.5 w-4.5" aria-hidden="true" />
              </span>
              <div className="min-w-0 leading-tight">
                <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-gold">
                  Tournament Window
                </p>
                <p className="mt-0.5 text-sm font-extrabold text-fg tabular">
                  {seasonDates}
                </p>
              </div>
            </div>

            {/* Primary CTA Buttons */}
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <Link to="/standings" className="w-full sm:w-auto">
                <Button
                  variant="gold"
                  className="h-11 w-full gap-2 rounded-2xl px-6 text-sm font-bold shadow-[0_12px_30px_-10px_var(--csl-gold)] sm:w-auto"
                >
                  <ListOrdered className="h-4 w-4" aria-hidden="true" />
                  View Standings
                </Button>
              </Link>
              <Link to="/matches" className="w-full sm:w-auto">
                <Button
                  variant="primary"
                  className="h-11 w-full gap-2 rounded-2xl px-6 text-sm font-bold shadow-[0_12px_30px_-10px_var(--csl-primary)] sm:w-auto"
                >
                  <Swords className="h-4 w-4" aria-hidden="true" />
                  Fixtures &amp; Results
                </Button>
              </Link>
            </div>
          </div>

          {/* RIGHT (TOP-RIGHT PINNED): Broadcast Match Center Frame */}
          <div className="relative min-w-0 lg:w-full lg:max-w-[420px] lg:justify-self-end lg:self-start">
            <div
              aria-hidden="true"
              className={`pointer-events-none absolute -inset-3 -z-10 rounded-4xl bg-linear-to-br blur-2xl transition-colors duration-700 ${spotlightTheme.aura}`}
            />

            <div
              className={`relative overflow-hidden rounded-3xl border bg-glass-strong/85 shadow-glass backdrop-blur-xl transition-colors duration-500 ${spotlightTheme.border}`}
            >
              <div
                aria-hidden="true"
                className={`pointer-events-none absolute inset-x-0 top-0 h-px bg-linear-to-r ${spotlightTheme.topHairline}`}
              />

              {/* Match Center Header Bar */}
              <div
                className={`flex items-center justify-between gap-3 border-b border-line/65 px-4 py-2.5 ${spotlightTheme.headerBg}`}
              >
                {matchesLoading ? (
                  <Skeleton className="h-6 w-28 rounded-full" />
                ) : (
                  <MatchStatusPill status={featuredMatch?.status} />
                )}

                <span
                  className={`inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-widest ${spotlightTheme.tagClass}`}
                >
                  {isLive ? (
                    <Radio
                      className="h-3.5 w-3.5 animate-pulse motion-reduce:animate-none"
                      aria-hidden="true"
                    />
                  ) : (
                    <Trophy className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  {spotlightTheme.tagLabel}
                </span>
              </div>

              {/* Match Stage Body */}
              <div className="p-3.5 sm:p-4">
                {matchesLoading ? (
                  <div className="space-y-3">
                    <Skeleton className="h-32 rounded-2xl" />
                    <Skeleton className="h-10 rounded-2xl" />
                  </div>
                ) : featuredMatch ? (
                  <>
                    <SeasonFixtureCard match={featuredMatch} />

                    <Link
                      to="/matches/$matchId"
                      params={{ matchId: featuredMatch._id }}
                      search={{ seasonId }}
                      className="group mt-3 block"
                    >
                      <Button
                        variant="accent"
                        className="h-10 w-full justify-center gap-2 rounded-2xl text-sm font-extrabold tracking-wide shadow-[0_10px_28px_-10px_var(--csl-accent)]"
                      >
                        {isLive ? "Watch Live Updates" : "Open Match Center"}
                        <ArrowUpRight
                          className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                          aria-hidden="true"
                        />
                      </Button>
                    </Link>
                  </>
                ) : (
                  <div className="flex flex-col items-center gap-2.5 rounded-2xl border border-dashed border-line/80 bg-surface/50 px-5 py-8 text-center">
                    <span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-info/30 bg-info/12 text-info">
                      <Swords className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <p className="mt-1 font-display text-lg text-fg">
                      Fixtures coming soon
                    </p>
                    <p className="max-w-xs text-xs leading-relaxed text-muted">
                      The featured match and live scoreboard will appear here as
                      soon as the schedule is published.
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* ---------- BOTTOM BROADCAST RIBBON ---------- */}
        <div className="relative flex flex-col gap-3 border-t border-line/65 bg-bg/75 px-6 py-3.5 backdrop-blur-md sm:flex-row sm:items-center sm:justify-between sm:px-10 lg:px-14">
          <div className="flex items-center gap-2.5 text-xs sm:text-sm">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl border border-accent/35 bg-accent/15 text-accent">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <p className="text-fg/85">
              <strong className="font-bold text-fg">Prediction Competition</strong>{" "}
              — call match scorelines before kickoff &amp; climb the season leaderboard.
            </p>
          </div>

          <Link
            to="/predictions"
            className="group inline-flex shrink-0 items-center justify-center gap-1.5 self-start rounded-full border border-accent/40 bg-accent/12 px-4 py-1.5 text-xs font-extrabold tracking-wide text-accent transition hover:border-accent hover:bg-accent hover:text-accent-fg sm:self-auto"
          >
            Play Predictions
            <ArrowUpRight
              className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
              aria-hidden="true"
            />
          </Link>
        </div>
      </section>
    </PageContainer>
  );
}