import { useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowUpRight,
  Award,
  ChevronDown,
  Flame,
  ShieldCheck,
  Sparkles,
  Swords,
  Trophy,
  Users,
  type LucideIcon,
} from "lucide-react";
import { PageContainer } from "@/components/layout/PageContainer";
import { StandingsTable } from "@/components/standings/StandingsTable";
import { TopScorerCard } from "@/components/standings/TopScorerCard";
import { FairPlayRankings } from "@/components/standings/FairPlayRankings";
import { ErrorState } from "@/components/ui/ErrorState";
import { Skeleton } from "@/components/ui/Skeleton";
import { useServiceQuery } from "@/hooks/useServiceQuery";
import { getSeasons } from "@/services/seasonService";
import {
  getSeasonStandings,
  getSeasonTopScorers,
} from "@/services/seasonStatisticsService";
import type { GroupStanding, TopScorer } from "@/types/statistics.types";
import { getDefaultSeason } from "@/utils/defaultSeason";
import { Button } from "@/components/ui/Button";

type StandingsTab = "groups" | "scorers" | "fair-play";

interface TabOption {
  readonly value: StandingsTab;
  readonly label: string;
  readonly shortLabel: string;
  readonly count?: number;
  readonly icon: LucideIcon;
}

interface HeroKpiItem {
  readonly label: string;
  readonly value: string;
  readonly sublabel: string;
  readonly icon: LucideIcon;
  readonly cardClass: string;
  readonly iconClass: string;
  readonly valueClass: string;
}

function SheetLoadingSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="overflow-hidden rounded-3xl border border-line bg-glass-strong/90 shadow-glass">
      <div className="flex items-center justify-between border-b border-line/70 bg-surface/65 px-5 py-4">
        <Skeleton className="h-6 w-40 rounded-lg" />
        <Skeleton className="h-6 w-28 rounded-full" />
      </div>
      <div className="divide-y divide-line/50 p-4">
        {Array.from({ length: rows }, (_, index) => (
          <div key={index} className="py-2.5">
            <Skeleton className="h-12 w-full rounded-xl" />
          </div>
        ))}
      </div>
    </div>
  );
}

function EmptySheetNotice({
  icon: Icon,
  title,
  description,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
}) {
  return (
    <div className="rounded-3xl border border-dashed border-line bg-surface/40 px-6 py-14 text-center backdrop-blur-md">
      <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-info/30 bg-info/15 text-info">
        <Icon className="h-7 w-7" aria-hidden="true" />
      </span>
      <h3 className="mt-4 font-display text-2xl text-fg">{title}</h3>
      <p className="mx-auto mt-1.5 max-w-md text-sm text-muted">{description}</p>
    </div>
  );
}

export function StandingsPage() {
  const [tab, setTab] = useState<StandingsTab>("groups");
  const [seasonId, setSeasonId] = useState("");
  const seasons = useServiceQuery(() => getSeasons(), []);

  useEffect(() => {
    if (!seasonId && seasons.data?.data.length) {
      const preferred = getDefaultSeason(seasons.data.data);
      if (preferred) setSeasonId(preferred._id);
    }
  }, [seasonId, seasons.data]);

  const standings = useServiceQuery(
    () =>
      seasonId
        ? getSeasonStandings(seasonId)
        : Promise.resolve({
            success: true,
            message: "Waiting for a season",
            data: {
              season: undefined as never,
              groups: [],
              disciplineRankings: {
                summary: {
                  participatingTeams: 0,
                  totalRecordedCards: 0,
                  lowestDisciplineScore: null,
                },
                groups: [],
              },
            },
          }),
    [seasonId],
  );

  const scorers = useServiceQuery(
    () =>
      seasonId
        ? getSeasonTopScorers(seasonId)
        : Promise.resolve({
            success: true,
            message: "Waiting for a season",
            data: { season: undefined as never, items: [] },
          }),
    [seasonId],
  );

  const groups: GroupStanding[] = useMemo(
    () =>
      (standings.data?.data.groups ?? []).map((group) => ({
        groupName: group.groupName,
        rows: group.rows.map((row) => ({
          position: row.position,
          team: {
            _id: row.team.teamId,
            name: row.team.displayName,
            shortName: row.team.shortName,
            logo: row.team.logo,
            groupName: row.team.groupName,
          },
          played: row.played,
          won: row.won,
          drawn: row.drawn,
          lost: row.lost,
          goalsFor: row.goalsScored,
          goalsAgainst: row.goalsConceded,
          goalDifference: row.goalDifference,
          fairPlayScore: row.fairPlayScore,
          points: row.points,
          qualified: row.qualified,
        })),
      })),
    [standings.data],
  );

  const topScorers: TopScorer[] = useMemo(
    () =>
      (scorers.data?.data.items ?? []).map((scorer) => ({
        rank: scorer.rank,
        player: scorer.player,
        team: scorer.team
          ? {
              _id: scorer.team.teamId,
              name: scorer.team.displayName,
              shortName: scorer.team.shortName,
              logo: scorer.team.logo,
              groupName: scorer.team.groupName,
            }
          : null,
        goals: scorer.goals,
      })),
    [scorers.data],
  );

  const seasonList = seasons.data?.data ?? [];
  const selectedSeason = seasonList.find((item) => item._id === seasonId);
  const seasonMeta = standings.data?.data.season;
  const qualifiersPerGroup = seasonMeta?.knockoutQualifiersPerGroup ?? 1;
  const fairPlayApplicable = seasonMeta?.groupStageEnabled !== false;
  const disciplineSummary = standings.data?.data.disciplineRankings.summary;

  const totalTeams = useMemo(() => {
    const groupedTeams = groups.reduce((sum, group) => sum + group.rows.length, 0);
    return groupedTeams || disciplineSummary?.participatingTeams || 0;
  }, [groups, disciplineSummary?.participatingTeams]);

  const leadingGoals = topScorers[0]?.goals ?? 0;
  const totalRecordedCards = disciplineSummary?.totalRecordedCards ?? 0;
  const lowestDisciplineScore = disciplineSummary?.lowestDisciplineScore ?? null;

  const heroKpis: readonly HeroKpiItem[] = [
    {
      label: "Qualification",
      value: fairPlayApplicable ? `Top ${qualifiersPerGroup}` : "Knockout",
      sublabel: fairPlayApplicable
        ? `${qualifiersPerGroup === 1 ? "Team advances" : "Teams advance"} per group`
        : "Direct bracket format",
      icon: Trophy,
      cardClass: "border-gold/30 bg-linear-to-br from-gold/12 via-surface/75 to-surface/40",
      iconClass: "border-gold/35 bg-gold/15 text-gold",
      valueClass: "text-gold",
    },
    {
      label: "Competing Teams",
      value: totalTeams > 0 ? String(totalTeams) : "—",
      sublabel:
        groups.length > 0
          ? `Across ${groups.length} ${groups.length === 1 ? "group" : "groups"}`
          : "Waiting for groups",
      icon: Users,
      cardClass: "border-primary/35 bg-linear-to-br from-primary/14 via-surface/75 to-surface/40",
      iconClass: "border-primary/40 bg-primary/20 text-success",
      valueClass: "text-success",
    },
    {
      label: "Golden Boot Pace",
      value: leadingGoals > 0 ? `${leadingGoals}` : "—",
      sublabel:
        topScorers.length > 0
          ? `${leadingGoals === 1 ? "goal" : "goals"} · ${topScorers.length} scorers`
          : "No goals recorded yet",
      icon: Flame,
      cardClass: "border-accent/30 bg-linear-to-br from-accent/12 via-surface/75 to-surface/40",
      iconClass: "border-accent/35 bg-accent/15 text-accent",
      valueClass: "text-accent",
    },
    {
      label: "Fair Play Record",
      value: `${totalRecordedCards}`,
      sublabel:
        lowestDisciplineScore !== null
          ? `cards · Best score ${lowestDisciplineScore}`
          : "Recorded cards this season",
      icon: ShieldCheck,
      cardClass: "border-info/30 bg-linear-to-br from-info/12 via-surface/75 to-surface/40",
      iconClass: "border-info/35 bg-info/15 text-info",
      valueClass: "text-info",
    },
  ];

  const tabs: readonly TabOption[] = [
    {
      value: "groups",
      label: "Groups Point Table",
      shortLabel: "Point Table",
      count: groups.length > 0 ? groups.length : undefined,
      icon: Trophy,
    },
    {
      value: "scorers",
      label: "Top Scorers",
      shortLabel: "Top Scorers",
      count: topScorers.length > 0 ? topScorers.length : undefined,
      icon: Flame,
    },
    {
      value: "fair-play",
      label: "Fair Play Rankings",
      shortLabel: "Fair Play",
      count: totalRecordedCards > 0 ? totalRecordedCards : undefined,
      icon: ShieldCheck,
    },
  ];

  return (
    <PageContainer>
      {/* Stadium Broadcast Hero */}
      <section className="relative mb-7 overflow-hidden rounded-4xl border border-line bg-glass-strong shadow-glass">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 z-10 h-px bg-linear-to-r from-primary/60 via-accent/80 to-info/60"
        />
        <div aria-hidden="true" className="pitch-lines pointer-events-none absolute inset-0 opacity-35" />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -right-20 h-72 w-72 rounded-full bg-accent/15 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 -left-16 h-72 w-72 rounded-full bg-primary/25 blur-3xl"
        />

        <div className="relative p-5 sm:p-8">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-stretch lg:justify-between">
            <div className="max-w-2xl">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-accent/35 bg-accent/12 px-3 py-1 text-[11px] font-bold uppercase tracking-widest text-accent">
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    selectedSeason?.status === "active"
                      ? "animate-pulse bg-success"
                      : "bg-muted"
                  }`}
                />
                {selectedSeason
                  ? `${selectedSeason.name} · ${selectedSeason.year}`
                  : seasons.loading
                    ? "Loading season"
                    : "League table"}
              </span>

              <h1 className="mt-3 font-display text-3xl tracking-tight text-fg sm:text-5xl">
                Standings
              </h1>
              <p className="mt-2 text-sm leading-relaxed text-muted sm:text-base">
                Follow live group point tables, the Golden Boot scoring race, and
                season-wide discipline rankings in one place.
              </p>
            </div>

            {/* Right Column: Season Switcher (top-right) & Quick Links (bottom-right) */}
            <div className="flex shrink-0 flex-col justify-between gap-4 lg:items-end">
              <div className="relative self-start lg:self-end">
                <select
                  aria-label="Season"
                  value={seasonId}
                  onChange={(event) => setSeasonId(event.target.value)}
                  disabled={seasons.loading || !seasonList.length}
                  className="h-10 appearance-none rounded-2xl border border-line bg-surface/90 py-2 pr-9 pl-4 text-sm font-bold text-fg outline-none backdrop-blur-md transition focus:border-accent disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {!seasonList.length ? (
                    <option value="">No seasons available</option>
                  ) : null}
                  {seasonList.map((season) => (
                    <option key={season._id} value={season._id}>
                      Season {season.seasonNumber} · {season.year}
                    </option>
                  ))}
                </select>
                <ChevronDown
                  className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-muted"
                  aria-hidden="true"
                />
              </div>

              <div className="mt-auto flex flex-wrap items-center gap-2.5 lg:justify-end">
                <Link
                  to="/matches"
                  className="group inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-2xl border border-line bg-accent/55 px-4 text-sm font-bold text-fg backdrop-blur-md transition hover:border-accent/60 hover:bg-surface"
                >
                  <Swords className="h-4 w-4 text-accent" aria-hidden="true" />
                  Fixtures
                  <ArrowUpRight className="h-3.5 w-3.5 text-muted transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                </Link>

                <Link
                  to="/predictions"
                  className="group inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-2xl border border-line bg-gold/55 px-4 text-sm font-bold text-fg backdrop-blur-md transition hover:border-gold/60 hover:bg-surface"
                >
                  <Sparkles className="h-4 w-4 text-gold" aria-hidden="true" />
                  Predictions
                  <ArrowUpRight className="h-3.5 w-3.5 text-muted transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                </Link>
              </div>
            </div>
          </div>

          {/* Integrated KPI Strip */}
          <div className="mt-6 grid grid-cols-2 gap-3 border-t border-line/60 pt-5 lg:grid-cols-4">
            {heroKpis.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.label}
                  className={`flex items-center gap-3 rounded-2xl border px-3.5 py-3 backdrop-blur-md ${item.cardClass}`}
                >
                  <span
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border shadow-xs ${item.iconClass}`}
                  >
                    <Icon className="h-4.5 w-4.5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-[10px] font-bold uppercase tracking-widest text-muted">
                      {item.label}
                    </p>
                    <p className={`mt-0.5 font-display text-2xl leading-none tabular ${item.valueClass}`}>
                      {item.value}
                    </p>
                    <p className="mt-0.5 truncate text-[11px] font-medium text-muted">
                      {item.sublabel}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {seasons.error ? (
        <div className="mb-6">
          <ErrorState message={seasons.error} onRetry={seasons.reload} />
        </div>
      ) : null}

      {/* Broadcast Segmented Tab Bar */}
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div
          role="tablist"
          aria-label="Standings views"
          className="grid w-full grid-cols-3 gap-1.5 rounded-2xl border border-line bg-glass-strong/90 p-1.5 shadow-glass backdrop-blur-xl sm:inline-flex sm:w-auto"
        >
          {tabs.map((item) => {
            const Icon = item.icon;
            const active = tab === item.value;
            return (
              <Button
                key={item.value}
                type="button"
                role="tab"
                id={`standings-tab-${item.value}`}
                aria-selected={active}
                aria-controls={`standings-panel-${item.value}`}
                onClick={() => setTab(item.value)}
                className={`inline-flex items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-bold transition-all sm:px-4 sm:text-sm ${
                  active
                    ? "bg-accent text-accent-fg shadow-[0_8px_24px_-8px_var(--csl-accent)]"
                    : "text-muted bg-accent/20 hover:bg-accent/50 hover:text-fg"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="truncate sm:hidden">{item.shortLabel}</span>
                <span className="hidden whitespace-nowrap sm:inline">{item.label}</span>
                {item.count !== undefined ? (
                  <span
                    className={`hidden rounded-full px-2 py-0.5 text-[10px] font-extrabold tabular sm:inline-block ${
                      active
                        ? "bg-accent-fg/15 text-accent-fg"
                        : "bg-surface/80 text-muted"
                    }`}
                  >
                    {item.count}
                  </span>
                ) : null}
              </Button>
            );
          })}
        </div>

        {tab === "groups" && fairPlayApplicable && groups.length > 0 ? (
          <span className="inline-flex items-center gap-1.5 self-start rounded-full border border-gold/35 bg-gold/10 px-3 py-1 text-xs font-bold text-gold sm:self-auto">
            <Award className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            Top {qualifiersPerGroup} per group advance to knockouts
          </span>
        ) : null}
      </div>

      {/* Tab Content Stage */}
      <div
        role="tabpanel"
        id={`standings-panel-${tab}`}
        aria-labelledby={`standings-tab-${tab}`}
        className="mb-10"
      >
        {tab === "groups" ? (
          standings.loading ? (
            <SheetLoadingSkeleton rows={6} />
          ) : standings.error ? (
            <ErrorState message={standings.error} onRetry={standings.reload} />
          ) : groups.length ? (
            <div className="grid min-w-0 gap-6">
              {groups.map((group) => (
                <section
                  key={group.groupName}
                  className="min-w-0 max-w-full overflow-hidden rounded-3xl border border-line bg-glass-strong/90 shadow-glass backdrop-blur-xl"
                >
                  <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line/70 bg-linear-to-r from-primary/20 via-surface/80 to-surface/50 px-4 py-3.5 sm:px-6">
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-accent/35 bg-accent/15 text-accent">
                        <Trophy className="h-4.5 w-4.5" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <h2 className="truncate font-display text-2xl leading-tight text-fg sm:text-3xl">
                          {group.groupName}
                        </h2>
                        <p className="text-xs font-medium text-muted tabular">
                          {group.rows.length} {group.rows.length === 1 ? "team" : "teams"} competing
                        </p>
                      </div>
                    </div>

                    <span className="inline-flex items-center gap-1.5 rounded-full border border-gold/35 bg-gold/12 px-3 py-1 text-xs font-bold text-gold">
                      <span className="h-1.5 w-1.5 rounded-full bg-gold" />
                      Top {qualifiersPerGroup} qualify
                    </span>
                  </header>

                  <div className="p-3 sm:p-5">
                    <StandingsTable
                      group={group}
                      fairPlayApplicable={fairPlayApplicable}
                    />
                  </div>
                </section>
              ))}
            </div>
          ) : (
            <EmptySheetNotice
              icon={Trophy}
              title="No standings available yet"
              description="Group tables will appear automatically once teams and fixtures are set up for this season."
            />
          )
        ) : tab === "scorers" ? (
          scorers.loading ? (
            <SheetLoadingSkeleton rows={5} />
          ) : scorers.error ? (
            <ErrorState message={scorers.error} onRetry={scorers.reload} />
          ) : topScorers.length ? (
            <section className="overflow-hidden rounded-3xl border border-line bg-glass-strong/90 shadow-glass backdrop-blur-xl">
              <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line/70 bg-linear-to-r from-gold/16 via-surface/80 to-surface/50 px-4 py-3.5 sm:px-6">
                <div className="flex items-center gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-gold/35 bg-gold/15 text-gold">
                    <Flame className="h-4.5 w-4.5" aria-hidden="true" />
                  </span>
                  <div>
                    <h2 className="font-display text-2xl leading-tight text-fg sm:text-3xl">
                      Golden Boot Race
                    </h2>
                    <p className="text-xs font-medium text-muted tabular">
                      {topScorers.length} {topScorers.length === 1 ? "player" : "players"} on the scoresheet
                    </p>
                  </div>
                </div>

                {leadingGoals > 0 ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-gold/35 bg-gold/12 px-3 py-1 text-xs font-bold text-gold tabular">
                    Leader · {leadingGoals} {leadingGoals === 1 ? "goal" : "goals"}
                  </span>
                ) : null}
              </header>

              <div className="grid min-w-0 gap-3 p-4 sm:p-5">
                {topScorers.map((scorer) => (
                  <TopScorerCard key={scorer.player._id} scorer={scorer} />
                ))}
              </div>
            </section>
          ) : (
            <EmptySheetNotice
              icon={Flame}
              title="No goals recorded yet"
              description="Top scorers will light up here as soon as goals are logged during season matches."
            />
          )
        ) : standings.loading ? (
          <SheetLoadingSkeleton rows={5} />
        ) : standings.error ? (
          <ErrorState message={standings.error} onRetry={standings.reload} />
        ) : (
          <div className="min-w-0">
            <FairPlayRankings rankings={standings.data?.data.disciplineRankings} />
          </div>
        )}
      </div>
    </PageContainer>
  );
}