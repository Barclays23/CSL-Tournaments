import { useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowUpRight,
  BarChart3,
  CalendarDays,
  ChevronDown,
  Clock3,
  Crown,
  Flame,
  Sparkles,
  Trophy,
} from "lucide-react";
import { PageContainer } from "@/components/layout/PageContainer";
import { SectionHeading } from "@/components/predictions/PredictionUi";
import { Button } from "@/components/ui/Button";
import { useAuth } from "@/contexts/AuthContext";
import { getSeasons } from "@/services/seasonService";
import { getAllMyPredictions, getAllPredictionFixtures, getPredictionStandings } from "@/services/predictionService";
import { getSeasonMatchScoreboard } from "@/services/seasonMatchService";
import { getDefaultSeason } from "@/utils/defaultSeason";
import { errorMessage } from "@/utils/errorHandler";
import { buildPredictionHistoryRows, formatPredictionDateTime } from "@/utils/predictionRules";
import type { PredictionHistoryRow } from "@/utils/predictionRules";
import type { Season } from "@/types/season.types";
import type { PredictionFixture, PredictionResponse, PredictionStanding } from "@/types/prediction.types";

interface MatchScore {
  readonly homeScore: number;
  readonly awayScore: number;
}

type HistoryFilter = "all" | "live" | "settled" | "pending";

interface PredictionTotals {
  readonly exact: number;
  readonly oneTeam: number;
  readonly result: number;
  readonly goalDifference: number;
  readonly total: number;
  readonly settled: number;
  readonly live: number;
  readonly pending: number;
}

interface RowVisual {
  readonly leftBar: string;
  readonly rowBg: string;
  readonly pointsText: string;
}

const FINISHED_OR_ACTIVE_STATUSES = new Set(["live", "completed", "abandoned", "cancelled"]);

function sortPredictionsByKickoff(rows: readonly PredictionResponse[]): PredictionResponse[] {
  return [...rows].sort(
    (a, b) =>
      new Date(a.match?.kickoffAt ?? a.submittedAt).getTime() -
      new Date(b.match?.kickoffAt ?? b.submittedAt).getTime(),
  );
}

async function findUserStanding(seasonId: string, userId?: string): Promise<PredictionStanding | null> {
  const firstPage = await getPredictionStandings(seasonId, 1, 100);
  if (!userId) return null;

  let matched = firstPage.data.find((entry) => entry.user._id === userId) ?? null;
  for (let page = 2; page <= firstPage.pagination.totalPages && !matched; page += 1) {
    const nextPage = await getPredictionStandings(seasonId, page, 100);
    matched = nextPage.data.find((entry) => entry.user._id === userId) ?? null;
  }
  return matched;
}

async function fetchScoresForFixtures(
  rows: readonly PredictionFixture[],
): Promise<Record<string, MatchScore>> {
  const results = await Promise.all(
    rows.map(async (fixture) => {
      try {
        const response = await getSeasonMatchScoreboard(fixture.seasonRef, fixture._id);
        return [fixture._id, response.data.score] as const;
      } catch {
        return null;
      }
    }),
  );

  const scoreMap: Record<string, MatchScore> = {};
  for (const item of results) {
    if (item) scoreMap[item[0]] = item[1];
  }
  return scoreMap;
}

function getPredictionStatus(item: PredictionResponse): Exclude<HistoryFilter, "all"> {
  if (item.scoreSource === "live_match") return "live";
  return item.points === null ? "pending" : "settled";
}

function getRowVisual(item: PredictionResponse): RowVisual {
  if (item.scoreSource === "live_match") {
    return {
      leftBar: "border-l-danger",
      rowBg: "bg-danger/[0.04]",
      pointsText: "text-danger",
    };
  }
  if (item.points === null) {
    return {
      leftBar: "border-l-transparent",
      rowBg: "",
      pointsText: "text-muted",
    };
  }
  if ((item.scoreBreakdown?.exactScorePoints ?? 0) > 0) {
    return {
      leftBar: "border-l-gold",
      rowBg: "bg-gold/[0.05]",
      pointsText: "text-gold",
    };
  }
  if (item.points > 0) {
    return {
      leftBar: "border-l-success",
      rowBg: "bg-success/[0.03]",
      pointsText: "text-accent",
    };
  }
  return {
    leftBar: "border-l-line",
    rowBg: "",
    pointsText: "text-muted",
  };
}

function getRankTone(rankNumber?: number): string {
  if (rankNumber === 1) return "text-gold";
  if (rankNumber === 2) return "text-info";
  if (rankNumber === 3) return "text-success";
  return "text-accent";
}

function BreakdownValue({ value, activeClass }: { value: number | null; activeClass: string }) {
  if (value === null) return <span className="text-xs text-faint">—</span>;
  return (
    <span className={`text-sm font-semibold tabular ${value > 0 ? activeClass : "text-faint"}`}>
      {value}
    </span>
  );
}

export function MyPredictionsPage() {
  const { user, isAuthenticated, isLoading: authLoading } = useAuth();
  const [seasons, setSeasons] = useState<Season[]>([]);
  const [seasonId, setSeasonId] = useState("");
  const [predictions, setPredictions] = useState<PredictionResponse[]>([]);
  const [historyRows, setHistoryRows] = useState<PredictionHistoryRow[]>([]);
  const [rank, setRank] = useState<PredictionStanding | null>(null);
  const [scores, setScores] = useState<Record<string, MatchScore>>({});
  const [filter, setFilter] = useState<HistoryFilter>("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    if (authLoading || !isAuthenticated) return;
    getSeasons()
      .then((response) => {
        if (!active) return;
        setSeasons(response.data);
        const selected = getDefaultSeason(response.data);
        setSeasonId(selected?._id ?? "");
        if (!selected) setLoading(false);
      })
      .catch((cause: unknown) => {
        if (active) {
          setError(errorMessage(cause));
          setLoading(false);
        }
      });
    return () => { active = false; };
  }, [authLoading, isAuthenticated]);

  useEffect(() => {
    if (!seasonId || !isAuthenticated) return;
    let active = true;

    const loadSeasonRecord = async () => {
      try {
        // Standings read recalculates live scores before personal predictions are fetched.
        const [matched, fixtures] = await Promise.all([
          findUserStanding(seasonId, user?._id),
          getAllPredictionFixtures(seasonId),
        ]);
        const rows = await getAllMyPredictions(seasonId);
        if (!active) return;

        setPredictions(sortPredictionsByKickoff(rows));
        setHistoryRows(buildPredictionHistoryRows(fixtures, rows));
        setRank(matched);

        const kickedOffFixtures = fixtures.filter(
          (fixture) =>
            new Date(fixture.kickoffAt).getTime() <= Date.now() ||
            FINISHED_OR_ACTIVE_STATUSES.has(fixture.status),
        );
        const nextScores = await fetchScoresForFixtures(kickedOffFixtures);
        if (!active) return;

        setScores(nextScores);
        setLoading(false);
      } catch (cause: unknown) {
        if (active) {
          setError(errorMessage(cause));
          setLoading(false);
        }
      }
    };

    void loadSeasonRecord();
    return () => { active = false; };
  }, [seasonId, isAuthenticated, user?._id]);

  useEffect(() => {
    if (!seasonId || !isAuthenticated) return;
    let active = true;

    const refreshLivePredictions = async () => {
      try {
        const [matched, fixtures] = await Promise.all([
          findUserStanding(seasonId, user?._id),
          getAllPredictionFixtures(seasonId),
        ]);
        const rows = await getAllMyPredictions(seasonId);
        if (!active) return;

        setPredictions(sortPredictionsByKickoff(rows));
        setHistoryRows(buildPredictionHistoryRows(fixtures, rows));
        setRank(matched);

        const liveFixtures = fixtures.filter((fixture) => fixture.status === "live");
        const liveScores = await fetchScoresForFixtures(liveFixtures);
        if (!active) return;

        setScores((current) => ({ ...current, ...liveScores }));
      } catch {
        // Keep the last known personal points visible during a temporary refresh failure.
      }
    };

    const timer = window.setInterval(() => void refreshLivePredictions(), 20_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [seasonId, isAuthenticated, user?._id]);

  const totals = useMemo<PredictionTotals>(() => {
    const base = predictions.reduce(
      (sum, item) => {
        const breakdown = item.scoreBreakdown;
        if (!breakdown) return sum;
        const isLive = item.scoreSource === "live_match";
        return {
          exact: sum.exact + breakdown.exactScorePoints,
          oneTeam: sum.oneTeam + breakdown.oneTeamScorePoints,
          result: sum.result + breakdown.matchResultPoints,
          goalDifference: sum.goalDifference + breakdown.goalDifferencePoints,
          total: sum.total + (item.points ?? 0),
          settled: sum.settled + (isLive ? 0 : 1),
          live: sum.live + (isLive ? 1 : 0),
        };
      },
      { exact: 0, oneTeam: 0, result: 0, goalDifference: 0, total: 0, settled: 0, live: 0 },
    );

    return {
      ...base,
      pending: Math.max(0, predictions.length - base.settled - base.live),
    };
  }, [predictions]);

  const filteredHistoryRows = useMemo(
    () =>
      filter === "all"
        ? historyRows
        : historyRows.filter((row) => row.prediction !== null && getPredictionStatus(row.prediction) === filter),
    [historyRows, filter],
  );

  if (authLoading) {
    return (
      <PageContainer>
        <div className="h-56 animate-pulse rounded-4xl border border-line bg-surface/65" />
      </PageContainer>
    );
  }

  if (!isAuthenticated) {
    return (
      <PageContainer className="max-w-2xl">
        <section className="relative overflow-hidden rounded-4xl border border-line bg-glass-strong p-6 text-center shadow-glass sm:p-10">
          <div aria-hidden="true" className="pitch-lines pointer-events-none absolute inset-0 opacity-30" />
          <div aria-hidden="true" className="pointer-events-none absolute -top-20 -right-16 h-56 w-56 rounded-full bg-accent/15 blur-3xl" />
          <div className="relative">
            <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-gold/40 bg-gold/15 text-gold">
              <Trophy className="h-7 w-7" />
            </span>
            <h1 className="mt-4 font-display text-3xl text-fg sm:text-4xl">My Predictions</h1>
            <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-muted">
              Sign in with your active, email-verified CSL account to track your submitted scorelines, points breakdown, and season rank.
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-2.5">
              <Link to="/login" search={{ returnTo: "/my-predictions" }}>
                <Button>Login</Button>
              </Link>
              <Link to="/register" search={{ returnTo: "/my-predictions" }}>
                <Button variant="surface">Register</Button>
              </Link>
            </div>
          </div>
        </section>
      </PageContainer>
    );
  }

  if (loading && !seasonId) {
    return (
      <PageContainer>
        <div className="h-56 animate-pulse rounded-4xl border border-line bg-surface/65" />
      </PageContainer>
    );
  }

  const season = seasons.find((item) => item._id === seasonId);
  const rankTone = getRankTone(rank?.rank);

  const filterTabs: readonly { readonly id: HistoryFilter; readonly label: string; readonly count: number }[] = [
    { id: "all", label: "All", count: historyRows.length },
    { id: "live", label: "Live", count: totals.live },
    { id: "settled", label: "Settled", count: totals.settled },
    { id: "pending", label: "Pending", count: totals.pending },
  ];

  const breakdownItems = [
    { label: "Exact score", value: totals.exact, color: "text-gold" },
    { label: "1 Team score", value: totals.oneTeam, color: "text-accent" },
    { label: "Match result", value: totals.result, color: "text-success" },
    { label: "Goal diff", value: totals.goalDifference, color: "text-info" },
  ] as const;

  const handleSeasonChange = (nextSeasonId: string) => {
    setPredictions([]);
    setHistoryRows([]);
    setRank(null);
    setScores({});
    setFilter("all");
    setError("");
    setLoading(true);
    setSeasonId(nextSeasonId);
  };

  return (
    <PageContainer>
      {/* Stadium Broadcast Personal Record Hero */}
      <section className="relative mb-8 overflow-hidden rounded-4xl border border-line bg-glass-strong shadow-glass">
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
          <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-2xl">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-accent/35 bg-accent/12 px-3 py-1 text-[11px] font-bold uppercase tracking-widest text-accent">
                <span
                  className={`h-1.5 w-1.5 rounded-full ${season?.status === "active" ? "animate-pulse bg-success" : "bg-muted"}`}
                />
                {season ? `${season.name} · ${season.year}` : "Your competition record"}
              </span>

              <h1 className="mt-3 font-display text-3xl tracking-tight text-fg sm:text-5xl">
                My Predictions
              </h1>
              <p className="mt-2 text-sm leading-relaxed text-muted sm:text-base">
                Track your submitted scorelines, live provisional points, and full scoring breakdown across every season.
              </p>
            </div>

            {/* Season Switcher + Quick Links */}
            <div className="flex flex-wrap items-center gap-2.5">
              {seasons.length > 0 ? (
                <div className="relative">
                  <select
                    aria-label="Select season"
                    value={seasonId}
                    onChange={(event) => handleSeasonChange(event.target.value)}
                    className="h-10 appearance-none rounded-2xl border border-line bg-surface/90 py-2 pr-9 pl-4 text-sm font-bold text-fg outline-none backdrop-blur-md transition focus:border-accent"
                  >
                    {seasons.map((item) => (
                      <option key={item._id} value={item._id}>
                        {item.name}
                      </option>
                    ))}
                  </select>
                  <ChevronDown
                    className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-muted"
                    aria-hidden="true"
                  />
                </div>
              ) : null}

              <Link
                to="/predictions"
                className="group inline-flex h-10 items-center gap-2 rounded-2xl border border-line bg-accent/55 px-4 text-sm font-bold text-fg backdrop-blur-md transition hover:border-accent/60 hover:bg-surface"
              >
                <Sparkles className="h-4 w-4 text-accent" />
                Make predictions
                <ArrowUpRight className="h-3.5 w-3.5 text-muted transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
              </Link>

              <Link
                to="/prediction-results"
                className="group inline-flex h-10 items-center gap-2 rounded-2xl border border-line bg-gold/55 px-4 text-sm font-bold text-fg backdrop-blur-md transition hover:border-gold/60 hover:bg-surface"
              >
                <BarChart3 className="h-4 w-4 text-gold" />
                Results
                <ArrowUpRight className="h-3.5 w-3.5 text-muted transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
              </Link>
            </div>
          </div>

          {/* Integrated Season KPI Strip */}
          <div className="mt-6 grid gap-4 border-t border-line/60 pt-5 sm:grid-cols-2 lg:grid-cols-[auto_auto_minmax(0,1fr)] lg:items-center lg:gap-8">
            {/* Rank */}
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-gold/30 bg-gold/12 text-gold">
                {rank?.rank === 1 ? <Crown className="h-5 w-5" /> : <Trophy className="h-5 w-5" />}
              </span>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-widest text-muted">Season rank</p>
                <p className={`font-display text-3xl leading-none tabular ${rankTone}`}>
                  {rank ? `#${rank.rank}` : "—"}
                </p>
              </div>
            </div>

            {/* Total Points */}
            <div className="flex items-center gap-3 lg:border-l lg:border-line/60 lg:pl-8">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-accent/30 bg-accent/12 text-accent">
                <BarChart3 className="h-5 w-5" />
              </span>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-widest text-muted">Total points</p>
                <div className="flex items-baseline gap-2">
                  <span className="font-display text-3xl leading-none text-accent tabular">{totals.total}</span>
                  <span className="text-xs text-muted tabular">
                    {totals.settled} settled · {totals.live} live · {totals.pending} pending
                  </span>
                </div>
              </div>
            </div>

            {/* Breakdown Pills */}
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 sm:col-span-2 lg:col-span-1 lg:justify-end lg:border-l lg:border-line/60 lg:pl-8">
              {breakdownItems.map((item) => (
                <div key={item.label} className="flex items-baseline gap-1.5">
                  <strong className={`font-display text-lg leading-none tabular ${item.value > 0 ? item.color : "text-faint"}`}>
                    {item.value}
                  </strong>
                  <span className="text-xs text-muted">{item.label}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {error ? (
        <div role="alert" className="mb-6 rounded-3xl border border-danger/35 bg-danger/10 p-4 text-sm text-danger">
          {error}
        </div>
      ) : null}

      {/* Prediction History — Unified Broadcast Sheet */}
      <section className="mb-10">
        <SectionHeading
          title="Prediction history"
          description="Live points refresh every 20 seconds and lock in permanently at Full Time."
          action={
            historyRows.length > 0 ? (
              <div
                role="tablist"
                aria-label="Filter prediction history"
                className="inline-flex rounded-full border border-line bg-surface/80 p-1 backdrop-blur-md"
              >
                {filterTabs.map((tab) => {
                  const active = filter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setFilter(tab.id)}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold transition-all tabular ${
                        active
                          ? "bg-accent text-accent-fg shadow-xs"
                          : "text-muted hover:text-fg"
                      }`}
                    >
                      {tab.label}
                      <span className={`text-[10px] ${active ? "opacity-80" : "text-faint"}`}>
                        {tab.count}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : null
          }
        />

        <div className="overflow-hidden rounded-3xl border border-line bg-glass-strong/90 shadow-glass backdrop-blur-xl">
          {loading ? (
            <div className="divide-y divide-line/50" aria-label="Loading prediction history">
              {Array.from({ length: 5 }, (_, index) => (
                <div key={index} className="flex items-center justify-between gap-4 px-5 py-4">
                  <div className="flex items-center gap-3">
                    <div className="h-5 w-10 animate-pulse rounded bg-surface/80" />
                    <div className="h-4 w-48 animate-pulse rounded bg-surface/80" />
                  </div>
                  <div className="h-7 w-14 animate-pulse rounded-lg bg-surface/80" />
                </div>
              ))}
            </div>
          ) : historyRows.length === 0 ? (
            <div className="px-6 py-14 text-center">
              <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-info/15 text-info">
                <CalendarDays className="h-7 w-7" />
              </span>
              <p className="mt-4 font-display text-2xl text-fg">No fixtures for this season yet</p>
              <p className="mx-auto mt-1.5 max-w-md text-sm text-muted">
                Season fixtures will appear here once they are available.
              </p>
              <Link
                to="/predictions"
                className="mt-5 inline-flex items-center gap-1.5 rounded-full border border-accent/40 bg-accent/10 px-4 py-2 text-xs font-bold text-accent transition hover:bg-accent/20"
              >
                Explore open fixtures <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          ) : filteredHistoryRows.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <p className="text-sm font-semibold text-fg">No matches in the {filter} filter</p>
              <button
                type="button"
                onClick={() => setFilter("all")}
                className="mt-2 text-xs font-bold text-accent hover:underline"
              >
                Show all {historyRows.length} matches
              </button>
            </div>
          ) : (
            <>
              {/* Desktop Broadcast History Table */}
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full min-w-195 border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-line/70 bg-linear-to-r from-primary/15 via-surface/75 to-surface/50 text-[11px] font-bold uppercase tracking-wider text-muted">
                      <th className="w-20 py-3.5 pl-5 pr-2">Match</th>
                      <th className="px-3 py-3.5">Fixture &amp; Actual</th>
                      <th className="px-3 py-3.5 text-center">Predicted</th>
                      <th className="px-2.5 py-3.5 text-center text-gold">Exact</th>
                      <th className="px-2.5 py-3.5 text-center text-accent">1 Score</th>
                      <th className="px-2.5 py-3.5 text-center text-success">Result</th>
                      <th className="px-2.5 py-3.5 text-center text-info">GD</th>
                      <th className="py-3.5 pl-3 pr-5 text-right text-fg">Pts</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line/50">
                    {filteredHistoryRows.map(({ fixture, prediction }) => {
                      const actual = scores[fixture._id];
                      const showActual = (fixture.status === "live" || fixture.status === "completed") && Boolean(actual);
                      const points = prediction?.scoreBreakdown;
                      const isLive = prediction?.scoreSource === "live_match";
                      const isExact = (points?.exactScorePoints ?? 0) > 0;
                      const visual = prediction
                        ? getRowVisual(prediction)
                        : { leftBar: "border-l-transparent", rowBg: "", pointsText: "text-muted" };

                      return (
                        <tr
                          key={fixture._id}
                          className={`border-l-[3px] transition-colors hover:bg-surface/65 ${visual.leftBar} ${visual.rowBg}`}
                        >
                          <td className="py-3.5 pl-4 pr-2">
                            <div className="flex flex-col items-start gap-1">
                              <span className="font-display text-sm tracking-wider text-accent tabular">
                                M{String(fixture.matchNumber).padStart(2, "0")}
                              </span>
                              <span className="max-w-[76px] rounded-full border border-line bg-surface/70 px-1.5 py-0.5 text-center text-[8px] font-bold uppercase leading-tight tracking-wide text-muted">
                                {fixture.status.replaceAll("_", " ")}
                              </span>
                            </div>
                          </td>

                          <td className="px-3 py-3.5">
                            <div>
                              <div className="grid grid-cols-[minmax(0,1fr)_auto_auto_auto_minmax(0,1fr)] items-center gap-2 text-sm font-bold text-fg">
                                <span className="min-w-0 truncate text-right">{fixture.homeTeam.name}</span>
                                <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-line/70 bg-surface/90 p-1">
                                  {fixture.homeTeam.logo?.url ? <img src={fixture.homeTeam.logo.url} alt="" className="h-full w-full object-contain" /> : <span className="text-[9px] text-muted">{fixture.homeTeam.name.slice(0, 2).toUpperCase()}</span>}
                                </span>
                                {showActual && actual ? (
                                  <span className="inline-flex items-center justify-center rounded-lg border border-line bg-bg/70 px-2 py-1 font-display text-sm text-fg tabular">{actual.homeScore} – {actual.awayScore}</span>
                                ) : <span className="px-1 text-xs font-semibold text-faint">vs</span>}
                                <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-line/70 bg-surface/90 p-1">
                                  {fixture.awayTeam.logo?.url ? <img src={fixture.awayTeam.logo.url} alt="" className="h-full w-full object-contain" /> : <span className="text-[9px] text-muted">{fixture.awayTeam.name.slice(0, 2).toUpperCase()}</span>}
                                </span>
                                <span className="min-w-0 truncate text-left">{fixture.awayTeam.name}</span>
                              </div>
                              <div className="mt-1 flex justify-center">
                                <span className="rounded-full border border-line bg-surface/70 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide text-muted">{fixture.status.replaceAll("_", " ")}</span>
                              </div>
                              <p className="mt-1 inline-flex items-center gap-1 text-[11px] text-faint tabular">
                                <Clock3 className="h-3 w-3 text-info" />
                                {formatPredictionDateTime(fixture.kickoffAt)}
                              </p>
                            </div>
                          </td>

                          <td className="px-3 py-3.5 text-center">
                            {prediction ? (
                              <span
                                className={`inline-flex items-center rounded-xl border px-3 py-1 font-display text-base tabular ${
                                  isExact
                                    ? "border-gold/50 bg-gold/15 text-gold"
                                    : "border-line bg-surface/80 text-fg"
                                }`}
                              >
                                {prediction.predictedHomeScore} : {prediction.predictedAwayScore}
                              </span>
                            ) : (
                              <span className="text-xs font-semibold text-faint">—</span>
                            )}
                          </td>

                          <td className="px-2.5 py-3.5 text-center">
                            <BreakdownValue value={points?.exactScorePoints ?? null} activeClass="text-gold" />
                          </td>
                          <td className="px-2.5 py-3.5 text-center">
                            <BreakdownValue value={points?.oneTeamScorePoints ?? null} activeClass="text-accent" />
                          </td>
                          <td className="px-2.5 py-3.5 text-center">
                            <BreakdownValue value={points?.matchResultPoints ?? null} activeClass="text-success" />
                          </td>
                          <td className="px-2.5 py-3.5 text-center">
                            <BreakdownValue value={points?.goalDifferencePoints ?? null} activeClass="text-info" />
                          </td>

                          <td className="py-3.5 pl-3 pr-5 text-right">
                            <div className="flex flex-col items-end">
                              {!prediction ? (
                                <span className="font-display text-xl leading-none text-muted tabular">0</span>
                              ) : prediction.points === null ? (
                                <span className="rounded-full border border-line bg-surface/70 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-muted">
                                  Pending
                                </span>
                              ) : (
                                <span className={`font-display text-xl leading-none tabular ${visual.pointsText}`}>
                                  {prediction.points}
                                </span>
                              )}
                              {isLive ? (
                                <span className="mt-1 inline-flex items-center gap-1 text-[10px] font-bold text-danger">
                                  <Flame className="h-2.5 w-2.5 animate-pulse" />
                                  Live · provisional
                                </span>
                              ) : null}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Compact Hairline List (no boxy cards) */}
              <div className="md:hidden">
                <div className="flex items-center justify-between border-b border-line/70 bg-surface/65 px-3.5 py-2.5 text-[10px] font-bold uppercase tracking-wider text-muted">
                  <span>Fixture &amp; Prediction</span>
                  <span>Pts</span>
                </div>

                <div className="divide-y divide-line/50">
                  {filteredHistoryRows.map(({ fixture, prediction }) => {
                    const actual = scores[fixture._id];
                    const showActual = (fixture.status === "live" || fixture.status === "completed") && Boolean(actual);
                    const points = prediction?.scoreBreakdown;
                    const isLive = prediction?.scoreSource === "live_match";
                    const isExact = (points?.exactScorePoints ?? 0) > 0;
                    const visual = prediction
                      ? getRowVisual(prediction)
                      : { leftBar: "border-l-transparent", rowBg: "", pointsText: "text-muted" };

                    return (
                      <div
                        key={fixture._id}
                        className={`border-l-[3px] px-3.5 py-3 ${visual.leftBar} ${visual.rowBg}`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2 text-[11px]">
                              <span className="font-display tracking-wider text-accent tabular">
                                M{String(fixture.matchNumber).padStart(2, "0")}
                              </span>
                              <span className="text-faint tabular">
                                {formatPredictionDateTime(fixture.kickoffAt)}
                              </span>
                            </div>

                            <div className="mt-1">
                              <div className="grid grid-cols-[minmax(0,1fr)_auto_auto_auto_minmax(0,1fr)] items-center gap-1.5 text-sm font-bold leading-snug text-fg">
                                <span className="min-w-0 truncate text-right">{fixture.homeTeam.name}</span>
                                <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center overflow-hidden rounded-md border border-line/70 bg-surface/90 p-0.5">{fixture.homeTeam.logo?.url ? <img src={fixture.homeTeam.logo.url} alt="" className="h-full w-full object-contain" /> : fixture.homeTeam.name.slice(0, 2).toUpperCase()}</span>
                                {showActual && actual ? <span className="rounded-md border border-line bg-bg/70 px-1.5 py-0.5 font-display text-xs tabular">{actual.homeScore}–{actual.awayScore}</span> : <span className="px-0.5 text-[10px] font-semibold text-faint">vs</span>}
                                <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center overflow-hidden rounded-md border border-line/70 bg-surface/90 p-0.5">{fixture.awayTeam.logo?.url ? <img src={fixture.awayTeam.logo.url} alt="" className="h-full w-full object-contain" /> : fixture.awayTeam.name.slice(0, 2).toUpperCase()}</span>
                                <span className="min-w-0 truncate text-left">{fixture.awayTeam.name}</span>
                              </div>
                              <div className="mt-1 flex justify-center">
                                <span className="rounded-full border border-line bg-surface/70 px-2 py-0.5 text-[9px] font-bold uppercase text-muted">{fixture.status.replaceAll("_", " ")}</span>
                              </div>
                            </div>

                            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] tabular">
                              {prediction ? (
                                <span
                                  className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 font-bold ${
                                    isExact
                                      ? "border-gold/45 bg-gold/15 text-gold"
                                      : "border-line bg-surface/80 text-fg"
                                  }`}
                                >
                                  <span className="text-[10px] font-medium text-muted">Pick</span>
                                  {prediction.predictedHomeScore}:{prediction.predictedAwayScore}
                                </span>
                              ) : (
                                <span className="text-faint">No prediction submitted</span>
                              )}

                              {points ? (
                                <>
                                  <span className="text-muted">
                                    EX <strong className={points.exactScorePoints > 0 ? "text-gold" : "text-faint"}>{points.exactScorePoints}</strong>
                                  </span>
                                  <span className="text-muted">
                                    1S <strong className={points.oneTeamScorePoints > 0 ? "text-accent" : "text-faint"}>{points.oneTeamScorePoints}</strong>
                                  </span>
                                  <span className="text-muted">
                                    R <strong className={points.matchResultPoints > 0 ? "text-success" : "text-faint"}>{points.matchResultPoints}</strong>
                                  </span>
                                  <span className="text-muted">
                                    GD <strong className={points.goalDifferencePoints > 0 ? "text-info" : "text-faint"}>{points.goalDifferencePoints}</strong>
                                  </span>
                                </>
                              ) : (
                                <span className="text-faint">—</span>
                              )}
                            </div>

                            {isLive ? (
                              <span className="mt-1.5 inline-flex items-center gap-1 text-[10px] font-bold text-danger">
                                <Flame className="h-2.5 w-2.5 animate-pulse" />
                                Live · provisional until Full Time
                              </span>
                            ) : null}
                          </div>

                          <div className="shrink-0 text-right">
                            {!prediction ? (
                              <>
                                <span className="block font-display text-2xl leading-none text-muted tabular">0</span>
                                <span className="mt-0.5 block text-[10px] font-semibold uppercase text-faint">pts</span>
                              </>
                            ) : prediction.points === null ? (
                              <span className="inline-block rounded-full border border-line bg-surface/70 px-2 py-0.5 text-[10px] font-semibold text-muted">
                                Pending
                              </span>
                            ) : (
                              <>
                                <span className={`block font-display text-2xl leading-none tabular ${visual.pointsText}`}>
                                  {prediction.points}
                                </span>
                                <span className="mt-0.5 block text-[10px] font-semibold uppercase text-faint">
                                  pts
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Overall Season Summary Footer */}
              <div className="flex items-center justify-between gap-3 border-t border-line/70 bg-linear-to-r from-surface/50 via-surface/75 to-accent/8 px-4 py-3.5 sm:px-5">
                <div className="text-xs text-muted">
                  <span className="font-semibold text-fg">Season points total</span>
                  <span className="ml-2 hidden text-faint tabular sm:inline">
                    · {historyRows.length} {historyRows.length === 1 ? "match" : "matches"}
                  </span>
                </div>
                <div className="flex items-baseline gap-1.5">
                  <span className="font-display text-2xl leading-none text-accent tabular sm:text-3xl">
                    {totals.total}
                  </span>
                  <span className="text-xs font-semibold uppercase text-muted">pts</span>
                </div>
              </div>
            </>
          )}
        </div>
      </section>
    </PageContainer>
  );
}