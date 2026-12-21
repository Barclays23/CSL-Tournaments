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
import type { Asset } from "@/types/api.types";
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

interface StatusStyle {
  readonly label: string;
  readonly pillClass: string;
  readonly pulsing: boolean;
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

function getRowVisual(prediction: PredictionResponse | null): RowVisual {
  if (!prediction) {
    return {
      leftBar: "border-l-transparent",
      rowBg: "odd:bg-transparent even:bg-surface/20",
      pointsText: "text-muted",
    };
  }
  if (prediction.scoreSource === "live_match") {
    return {
      leftBar: "border-l-danger",
      rowBg: "bg-linear-to-r from-danger/[0.08] via-danger/[0.02] to-transparent",
      pointsText: "text-danger",
    };
  }
  if (prediction.points === null) {
    return {
      leftBar: "border-l-info/50",
      rowBg: "odd:bg-transparent even:bg-surface/20",
      pointsText: "text-muted",
    };
  }
  if ((prediction.scoreBreakdown?.exactScorePoints ?? 0) > 0) {
    return {
      leftBar: "border-l-gold",
      rowBg: "bg-linear-to-r from-gold/[0.09] via-gold/[0.03] to-transparent",
      pointsText: "text-gold",
    };
  }
  if (prediction.points > 0) {
    return {
      leftBar: "border-l-success",
      rowBg: "bg-linear-to-r from-success/[0.07] via-primary/[0.02] to-transparent",
      pointsText: "text-accent",
    };
  }
  return {
    leftBar: "border-l-line",
    rowBg: "odd:bg-transparent even:bg-surface/20",
    pointsText: "text-muted",
  };
}

function getMatchStatusStyle(status: string): StatusStyle {
  const normalized = status.toLowerCase();
  if (normalized === "live") {
    return {
      label: "Live",
      pillClass: "border-danger/50 bg-danger/15 text-danger",
      pulsing: true,
    };
  }
  if (normalized === "completed") {
    return {
      label: "FT",
      pillClass: "border-success/35 bg-success/12 text-success",
      pulsing: false,
    };
  }
  if (normalized === "scheduled" || normalized === "upcoming") {
    return {
      label: "Scheduled",
      pillClass: "border-info/35 bg-info/12 text-info",
      pulsing: false,
    };
  }
  return {
    label: status.replaceAll("_", " "),
    pillClass: "border-warning/35 bg-warning/10 text-warning",
    pulsing: false,
  };
}

function getRankTone(rankNumber?: number): string {
  if (rankNumber === 1) return "text-gold";
  if (rankNumber === 2) return "text-info";
  if (rankNumber === 3) return "text-success";
  return "text-accent";
}

function MatchStatusPill({ status }: { status: string }) {
  const style = getMatchStatusStyle(status);
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${style.pillClass}`}
    >
      {style.pulsing ? <span className="h-1.5 w-1.5 animate-ping rounded-full bg-danger" /> : null}
      {style.label}
    </span>
  );
}

function TeamCrest({
  name,
  logo,
  side,
  compact = false,
}: {
  name: string;
  logo: Asset | null;
  side: "home" | "away";
  compact?: boolean;
}) {
  const haloClass = side === "home" ? "bg-primary/25" : "bg-info/25";
  const boxSize = compact ? "h-8 w-8 rounded-xl p-1" : "h-10 w-10 rounded-xl p-1.5";

  return (
    <span className="relative inline-flex shrink-0">
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute -inset-1 rounded-2xl opacity-55 blur-sm ${haloClass}`}
      />
      <span
        className={`relative inline-flex items-center justify-center overflow-hidden border border-line/85 bg-linear-to-b from-surface to-bg-secondary shadow-xs ${boxSize}`}
      >
        {logo?.url ? (
          <img src={logo.url} alt="" className="h-full w-full object-contain" />
        ) : (
          <span className="font-display text-[10px] tracking-wide text-muted">
            {name.slice(0, 2).toUpperCase()}
          </span>
        )}
      </span>
    </span>
  );
}

function BreakdownBadge({
  value,
  activePillClass,
}: {
  value: number | null;
  activePillClass: string;
}) {
  if (value === null) {
    return <span className="text-xs text-faint">—</span>;
  }
  if (value === 0) {
    return <span className="text-xs font-semibold text-faint tabular">0</span>;
  }
  return (
    <span
      className={`inline-flex min-w-7 items-center justify-center rounded-lg border px-2 py-0.5 text-xs font-extrabold tabular ${activePillClass}`}
    >
      +{value}
    </span>
  );
}

function PredictedScorePill({
  prediction,
  isExact,
  scored,
}: {
  prediction: PredictionResponse | null;
  isExact: boolean;
  scored: boolean;
}) {
  if (!prediction) {
    return (
      <span className="inline-flex items-center rounded-xl border border-dashed border-line/80 bg-surface/40 px-2.5 py-1 text-[11px] font-semibold text-faint">
        No pick
      </span>
    );
  }

  const pillTone = isExact
    ? "border-gold/55 bg-gold/15 text-gold shadow-[0_0_20px_-8px_var(--csl-gold)]"
    : scored
      ? "border-success/40 bg-success/10 text-fg"
      : "border-line/85 bg-surface/85 text-fg";

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-xl border px-3 py-1 font-display text-base leading-none tabular ${pillTone}`}
    >
      <span>{prediction.predictedHomeScore}</span>
      <span className="text-xs opacity-60">:</span>
      <span>{prediction.predictedAwayScore}</span>
    </span>
  );
}

function MatchupScoreDisplay({
  fixture,
  actual,
  showActual,
  compact = false,
}: {
  fixture: PredictionFixture;
  actual?: MatchScore;
  showActual: boolean;
  compact?: boolean;
}) {
  const isLive = fixture.status === "live";

  return (
    <div className={`grid grid-cols-[minmax(0,1fr)_auto_auto_auto_minmax(0,1fr)] items-center ${compact ? "gap-2" : "gap-2.5"}`}>
      <span className={`min-w-0 truncate text-right font-extrabold text-fg ${compact ? "text-xs sm:text-sm" : "text-sm"}`}>
        {fixture.homeTeam.name}
      </span>

      <TeamCrest name={fixture.homeTeam.name} logo={fixture.homeTeam.logo} side="home" compact={compact} />

      {showActual && actual ? (
        <span
          className={`inline-flex items-center justify-center rounded-xl border px-2.5 py-1 font-display leading-none tabular ${
            compact ? "text-sm" : "text-base"
          } ${
            isLive
              ? "border-danger/50 bg-danger/15 text-fg shadow-[0_0_16px_-6px_var(--csl-danger)]"
              : "border-line/90 bg-bg/75 text-fg"
          }`}
        >
          {actual.homeScore} – {actual.awayScore}
        </span>
      ) : (
        <span className="inline-flex items-center justify-center rounded-lg border border-line/60 bg-surface/65 px-2 py-0.5 font-display text-[10px] tracking-widest text-muted">
          VS
        </span>
      )}

      <TeamCrest name={fixture.awayTeam.name} logo={fixture.awayTeam.logo} side="away" compact={compact} />

      <span className={`min-w-0 truncate text-left font-extrabold text-fg ${compact ? "text-xs sm:text-sm" : "text-sm"}`}>
        {fixture.awayTeam.name}
      </span>
    </div>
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
  const submittedCount = historyRows.filter((row) => row.prediction !== null).length;

  const filterTabs: readonly { readonly id: HistoryFilter; readonly label: string; readonly count: number }[] = [
    { id: "all", label: "All", count: historyRows.length },
    { id: "live", label: "Live", count: totals.live },
    { id: "settled", label: "Settled", count: totals.settled },
    { id: "pending", label: "Pending", count: totals.pending },
  ];

  const breakdownItems = [
    { label: "Exact", value: totals.exact, pill: "border-gold/35 bg-gold/10 text-gold" },
    { label: "1 Score", value: totals.oneTeam, pill: "border-accent/35 bg-accent/10 text-accent" },
    { label: "Result", value: totals.result, pill: "border-success/35 bg-success/10 text-success" },
    { label: "GD", value: totals.goalDifference, pill: "border-info/35 bg-info/10 text-info" },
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
          <div className="flex flex-col gap-5 lg:flex-row lg:items-stretch lg:justify-between">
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

            {/* Right Column: Season Switcher (top-right) & Link Buttons (bottom-right) */}
            <div className="flex shrink-0 flex-col justify-between gap-4 lg:items-end">
              {seasons.length > 0 ? (
                <div className="relative self-start lg:self-end">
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

              <div className="mt-auto flex flex-wrap items-center gap-2.5 lg:justify-end">
                <Link
                  to="/predictions"
                  className="group inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-2xl border border-line bg-accent/55 px-4 text-sm font-bold text-fg backdrop-blur-md transition hover:border-accent/60 hover:bg-surface"
                >
                  <Sparkles className="h-4 w-4 text-accent" />
                  Make Predictions
                  <ArrowUpRight className="h-3.5 w-3.5 text-muted transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                </Link>

                <Link
                  to="/prediction-results"
                  className="group inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-2xl border border-line bg-gold/55 px-4 text-sm font-bold text-fg backdrop-blur-md transition hover:border-gold/60 hover:bg-surface"
                >
                  <BarChart3 className="h-4 w-4 text-gold" />
                  Prediction Results
                  <ArrowUpRight className="h-3.5 w-3.5 text-muted transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                </Link>
              </div>
            </div>
          </div>

          {/* Sculpted Season KPI Strip */}
          <div className="mt-6 grid gap-3 border-t border-line/60 pt-5 sm:grid-cols-2 lg:grid-cols-[1fr_1.2fr_1.5fr]">
            {/* Season Rank */}
            <div className="flex items-center gap-3.5 rounded-2xl border border-gold/25 bg-linear-to-br from-gold/10 via-surface/75 to-surface/40 px-4 py-3 backdrop-blur-md">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-gold/35 bg-gold/15 text-gold shadow-xs">
                {rank?.rank === 1 ? <Crown className="h-5 w-5" /> : <Trophy className="h-5 w-5" />}
              </span>
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-widest text-muted">Season rank</p>
                <p className={`mt-0.5 font-display text-3xl leading-none tabular ${rankTone}`}>
                  {rank ? `#${rank.rank}` : "—"}
                </p>
              </div>
            </div>

            {/* Total Points */}
            <div className="flex items-center gap-3.5 rounded-2xl border border-accent/25 bg-linear-to-br from-accent/10 via-surface/75 to-surface/40 px-4 py-3 backdrop-blur-md">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-accent/35 bg-accent/15 text-accent shadow-xs">
                <BarChart3 className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-widest text-muted">Total points</p>
                <div className="mt-0.5 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                  <span className="font-display text-3xl leading-none text-accent tabular">{totals.total}</span>
                  <span className="text-[11px] font-medium text-muted tabular">
                    {totals.settled} settled · {totals.live} live · {totals.pending} pending
                  </span>
                </div>
              </div>
            </div>

            {/* Breakdown Chips */}
            <div className="flex flex-col justify-center rounded-2xl border border-line/80 bg-surface/65 px-4 py-3 backdrop-blur-md sm:col-span-2 lg:col-span-1">
              <div className="mb-2 flex items-center justify-between gap-2">
                <p className="text-[10px] font-bold uppercase tracking-widest text-muted">Points breakdown</p>
                <span className="text-[11px] font-semibold text-fg/80 tabular">
                  {submittedCount}/{historyRows.length} predicted
                </span>
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {breakdownItems.map((item) => (
                  <div
                    key={item.label}
                    className={`rounded-xl border px-2 py-1 text-center transition-colors ${
                      item.value > 0 ? item.pill : "border-line/60 bg-bg/40 text-faint"
                    }`}
                  >
                    <span className="block text-[9px] font-bold uppercase tracking-wider opacity-80">
                      {item.label}
                    </span>
                    <strong className="font-display text-base leading-tight tabular">
                      {item.value}
                    </strong>
                  </div>
                ))}
              </div>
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
                className="inline-flex flex-wrap rounded-full border border-line bg-surface/80 p-1 backdrop-blur-md"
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
                    <div className="h-7 w-12 animate-pulse rounded-xl bg-surface/80" />
                    <div className="h-5 w-56 animate-pulse rounded bg-surface/80" />
                  </div>
                  <div className="h-8 w-16 animate-pulse rounded-xl bg-surface/80" />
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
                <table className="w-full min-w-205 border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-line/70 bg-linear-to-r from-primary/20 via-surface/80 to-surface/50 text-[11px] font-bold uppercase tracking-wider text-muted">
                      <th className="w-28 py-3.5 pl-5 pr-2">Match</th>
                      <th className="px-3 py-3.5 text-center">Fixture &amp; Score</th>
                      <th className="w-32 px-3 py-3.5 text-center">Your Prediction</th>
                      <th className="w-16 px-2 py-3.5 text-center text-gold">Exact</th>
                      <th className="w-16 px-2 py-3.5 text-center text-accent">1 Score</th>
                      <th className="w-16 px-2 py-3.5 text-center text-success">Result</th>
                      <th className="w-16 px-2 py-3.5 text-center text-info">GD</th>
                      <th className="w-28 py-3.5 pl-3 pr-5 text-right text-fg">Pts</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line/50">
                    {filteredHistoryRows.map(({ fixture, prediction }) => {
                      const actual = scores[fixture._id];
                      const showActual = (fixture.status === "live" || fixture.status === "completed") && Boolean(actual);
                      const points = prediction?.scoreBreakdown;
                      const isLive = prediction?.scoreSource === "live_match";
                      const isExact = (points?.exactScorePoints ?? 0) > 0;
                      const scored = (prediction?.points ?? 0) > 0;
                      const visual = getRowVisual(prediction);

                      return (
                        <tr
                          key={fixture._id}
                          className={`border-l-4 transition-colors hover:bg-surface/65 ${visual.leftBar} ${visual.rowBg}`}
                        >
                          {/* Match Number & Single Status Pill */}
                          <td className="py-4 pl-4 pr-2 align-middle">
                            <div className="flex flex-col items-start gap-1.5">
                              <span className="inline-flex items-center rounded-xl border border-accent/35 bg-linear-to-br from-accent/18 to-primary/15 px-2.5 py-0.5 font-display text-sm tracking-wider text-accent tabular">
                                M{String(fixture.matchNumber).padStart(2, "0")}
                              </span>
                              <MatchStatusPill status={fixture.status} />
                            </div>
                          </td>

                          {/* Symmetrical Matchup + Styled Kickoff Pill */}
                          <td className="px-3 py-4 align-middle">
                            <div className="flex flex-col items-center gap-2">
                              <div className="w-full max-w-lg">
                                <MatchupScoreDisplay
                                  fixture={fixture}
                                  actual={actual}
                                  showActual={showActual}
                                />
                              </div>
                              <span className="inline-flex items-center gap-1.5 rounded-full border border-info/25 bg-info/8 px-2.5 py-0.5 text-[11px] font-semibold text-info/90 tabular">
                                <Clock3 className="h-3 w-3 shrink-0" aria-hidden="true" />
                                {formatPredictionDateTime(fixture.kickoffAt)}
                              </span>
                            </div>
                          </td>

                          {/* Predicted Score Pill */}
                          <td className="px-3 py-4 text-center align-middle">
                            <PredictedScorePill prediction={prediction} isExact={isExact} scored={scored} />
                          </td>

                          {/* Breakdown Columns */}
                          <td className="px-2 py-4 text-center align-middle">
                            <BreakdownBadge
                              value={points?.exactScorePoints ?? null}
                              activePillClass="border-gold/45 bg-gold/15 text-gold"
                            />
                          </td>
                          <td className="px-2 py-4 text-center align-middle">
                            <BreakdownBadge
                              value={points?.oneTeamScorePoints ?? null}
                              activePillClass="border-accent/45 bg-accent/15 text-accent"
                            />
                          </td>
                          <td className="px-2 py-4 text-center align-middle">
                            <BreakdownBadge
                              value={points?.matchResultPoints ?? null}
                              activePillClass="border-success/45 bg-success/15 text-success"
                            />
                          </td>
                          <td className="px-2 py-4 text-center align-middle">
                            <BreakdownBadge
                              value={points?.goalDifferencePoints ?? null}
                              activePillClass="border-info/45 bg-info/15 text-info"
                            />
                          </td>

                          {/* Total Points */}
                          <td className="py-4 pl-3 pr-5 text-right align-middle">
                            <div className="flex flex-col items-end">
                              {!prediction ? (
                                <span className="font-display text-2xl leading-none text-faint tabular">0</span>
                              ) : prediction.points === null ? (
                                <span className="rounded-full border border-info/30 bg-info/10 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-info">
                                  Pending
                                </span>
                              ) : (
                                <span className={`font-display text-2xl leading-none tabular ${visual.pointsText}`}>
                                  {prediction.points}
                                </span>
                              )}
                              {isLive ? (
                                <span className="mt-1 inline-flex items-center gap-1 rounded-full border border-danger/35 bg-danger/10 px-2 py-0.5 text-[10px] font-bold text-danger">
                                  <Flame className="h-2.5 w-2.5 animate-pulse" />
                                  Live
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

              {/* Mobile Broadcast Hairline List */}
              <div className="md:hidden">
                <div className="flex items-center justify-between border-b border-line/70 bg-linear-to-r from-primary/18 via-surface/75 to-surface/50 px-4 py-2.5 text-[10px] font-bold uppercase tracking-wider text-muted">
                  <span>Match &amp; Prediction</span>
                  <span>Pts</span>
                </div>

                <div className="divide-y divide-line/50">
                  {filteredHistoryRows.map(({ fixture, prediction }) => {
                    const actual = scores[fixture._id];
                    const showActual = (fixture.status === "live" || fixture.status === "completed") && Boolean(actual);
                    const points = prediction?.scoreBreakdown;
                    const isLive = prediction?.scoreSource === "live_match";
                    const isExact = (points?.exactScorePoints ?? 0) > 0;
                    const scored = (prediction?.points ?? 0) > 0;
                    const visual = getRowVisual(prediction);

                    return (
                      <div
                        key={fixture._id}
                        className={`border-l-4 px-3.5 py-3.5 ${visual.leftBar} ${visual.rowBg}`}
                      >
                        {/* Top Meta + Points Row */}
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="inline-flex items-center rounded-lg border border-accent/35 bg-accent/15 px-2 py-0.5 font-display text-xs tracking-wider text-accent tabular">
                              M{String(fixture.matchNumber).padStart(2, "0")}
                            </span>
                            <MatchStatusPill status={fixture.status} />
                            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-info/90 tabular">
                              <Clock3 className="h-3 w-3 shrink-0" aria-hidden="true" />
                              {formatPredictionDateTime(fixture.kickoffAt)}
                            </span>
                          </div>

                          <div className="shrink-0 text-right">
                            {!prediction ? (
                              <span className="font-display text-xl leading-none text-faint tabular">0</span>
                            ) : prediction.points === null ? (
                              <span className="rounded-full border border-info/30 bg-info/10 px-2 py-0.5 text-[10px] font-bold uppercase text-info">
                                Pending
                              </span>
                            ) : (
                              <span className={`font-display text-2xl leading-none tabular ${visual.pointsText}`}>
                                {prediction.points}
                                <span className="ml-0.5 font-sans text-[10px] font-semibold uppercase text-faint">
                                  pts
                                </span>
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Center Matchup Stage */}
                        <div className="mt-3">
                          <MatchupScoreDisplay
                            fixture={fixture}
                            actual={actual}
                            showActual={showActual}
                            compact
                          />
                        </div>

                        {/* Bottom Pick & Breakdown Strip */}
                        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-line/45 pt-2.5">
                          <div className="flex items-center gap-2">
                            <span className="text-[10px] font-bold uppercase tracking-wider text-muted">
                              Pick
                            </span>
                            <PredictedScorePill prediction={prediction} isExact={isExact} scored={scored} />
                          </div>

                          {points ? (
                            <div className="flex items-center gap-1.5 text-[11px] tabular">
                              <span className="rounded-md bg-surface/75 px-1.5 py-0.5 text-muted">
                                EX <strong className={points.exactScorePoints > 0 ? "text-gold" : "text-faint"}>{points.exactScorePoints}</strong>
                              </span>
                              <span className="rounded-md bg-surface/75 px-1.5 py-0.5 text-muted">
                                1S <strong className={points.oneTeamScorePoints > 0 ? "text-accent" : "text-faint"}>{points.oneTeamScorePoints}</strong>
                              </span>
                              <span className="rounded-md bg-surface/75 px-1.5 py-0.5 text-muted">
                                R <strong className={points.matchResultPoints > 0 ? "text-success" : "text-faint"}>{points.matchResultPoints}</strong>
                              </span>
                              <span className="rounded-md bg-surface/75 px-1.5 py-0.5 text-muted">
                                GD <strong className={points.goalDifferencePoints > 0 ? "text-info" : "text-faint"}>{points.goalDifferencePoints}</strong>
                              </span>
                            </div>
                          ) : null}
                        </div>

                        {isLive ? (
                          <span className="mt-2 inline-flex items-center gap-1 rounded-full border border-danger/35 bg-danger/10 px-2 py-0.5 text-[10px] font-bold text-danger">
                            <Flame className="h-2.5 w-2.5 animate-pulse" />
                            Live · provisional until Full Time
                          </span>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Overall Season Summary Footer */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line/70 bg-linear-to-r from-surface/55 via-surface/80 to-accent/10 px-4 py-4 sm:px-6">
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                  <span className="font-bold text-fg">Season points total</span>
                  <span className="rounded-full border border-line bg-bg/50 px-2.5 py-0.5 text-[11px] font-semibold tabular">
                    {submittedCount}/{historyRows.length} predicted
                  </span>
                </div>
                <div className="flex items-baseline gap-1.5">
                  <span className="font-display text-3xl leading-none text-accent tabular">
                    {totals.total}
                  </span>
                  <span className="text-xs font-bold uppercase tracking-wider text-muted">pts</span>
                </div>
              </div>
            </>
          )}
        </div>
      </section>
    </PageContainer>
  );
}