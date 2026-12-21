import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  Activity,
  ArrowUpRight,
  CalendarDays,
  ChevronDown,
  Clock3,
  Flame,
  ShieldAlert,
  Sparkles,
  Trophy,
} from "lucide-react";
import { PageContainer } from "@/components/layout/PageContainer";
import { PredictionPagination, ProfileAvatar, SectionHeading } from "@/components/predictions/PredictionUi";
import { useAuth } from "@/contexts/AuthContext";
import { getAllPredictionFixtures, getMatchPredictionResults } from "@/services/predictionService";
import { getSeasons } from "@/services/seasonService";
import { getSeasonMatchScoreboard } from "@/services/seasonMatchService";
import { getDefaultSeason } from "@/utils/defaultSeason";
import { errorMessage, toApiError } from "@/utils/errorHandler";
import { formatPredictionDateTime, getRevealedPredictionFixtures } from "@/utils/predictionRules";
import type { Season } from "@/types/season.types";
import type { PredictionFixture, PredictionMatchResults } from "@/types/prediction.types";
import type { Asset, Pagination } from "@/types/api.types";
import { Route } from "@/routes/prediction-results";

const MATCHES_PER_PAGE = 8;

interface FixtureScore {
  readonly homeScore: number;
  readonly awayScore: number;
}

interface ScoreSourceMeta {
  readonly label: string;
  readonly note: string;
  readonly isLive: boolean;
}

interface SubmissionRowVisual {
  readonly leftBar: string;
  readonly rowBg: string;
  readonly pointsText: string;
  readonly isExact: boolean;
}

interface FixtureStatusStyle {
  readonly label: string;
  readonly pillClass: string;
  readonly isLive: boolean;
}

async function fetchFixtureScores(rows: readonly PredictionFixture[]): Promise<Record<string, FixtureScore>> {
  const eligible = rows.filter((fixture) => fixture.status === "live" || fixture.status === "completed");
  const entries = await Promise.all(
    eligible.map(async (fixture) => {
      try {
        const response = await getSeasonMatchScoreboard(fixture.seasonRef, fixture._id);
        return [fixture._id, response.data.score] as const;
      } catch {
        return null;
      }
    }),
  );
  return Object.fromEntries(
    entries.filter((entry): entry is readonly [string, FixtureScore] => entry !== null),
  );
}

function getFixtureStatusStyle(status: string): FixtureStatusStyle {
  const normalized = status.toLowerCase();
  if (normalized === "live") {
    return {
      label: "Live",
      pillClass: "border-success/50 bg-success/15 text-success",
      isLive: true,
    };
  }
  if (normalized === "completed") {
    return {
      label: "FT",
      pillClass: "border-primary/45 bg-primary/15 text-success",
      isLive: false,
    };
  }
  if (normalized === "cancelled" || normalized === "abandoned") {
    return {
      label: status.replaceAll("_", " "),
      pillClass: "border-danger/40 bg-danger/12 text-danger",
      isLive: false,
    };
  }
  return {
    label: status.replaceAll("_", " "),
    pillClass: "border-info/40 bg-info/12 text-info",
    isLive: false,
  };
}

function getScoreSourceMeta(actualScore: PredictionMatchResults["actualScore"]): ScoreSourceMeta {
  if (actualScore?.source === "live_match") {
    return {
      label: "Live score",
      note: "Provisional points use the current on-field score and may change until Full Time.",
      isLive: true,
    };
  }
  if (actualScore?.source === "official_result") {
    return {
      label: "Official result",
      note: "Final points use the declared Official Result. Penalty shootout kicks are excluded.",
      isLive: false,
    };
  }
  if (actualScore) {
    return {
      label: "Final match score",
      note: "Final points use the completed match score. Penalty shootout kicks are excluded.",
      isLive: false,
    };
  }
  return {
    label: "Awaiting official result",
    note: "Points remain pending until a valid live or final match score is recorded.",
    isLive: false,
  };
}

function getSubmissionRowVisual(
  points: number | null,
  exactPoints: number | undefined,
  isLive: boolean,
): SubmissionRowVisual {
  const isExact = (exactPoints ?? 0) > 0;
  if (isLive) {
    return {
      leftBar: "border-l-success",
      rowBg: "bg-linear-to-r from-success/[0.08] via-primary/[0.02] to-transparent",
      pointsText: "text-success",
      isExact,
    };
  }
  if (points === null) {
    return {
      leftBar: "border-l-transparent",
      rowBg: "odd:bg-transparent even:bg-surface/20",
      pointsText: "text-muted",
      isExact: false,
    };
  }
  if (isExact) {
    return {
      leftBar: "border-l-gold",
      rowBg: "bg-linear-to-r from-gold/[0.09] via-gold/[0.03] to-transparent",
      pointsText: "text-gold",
      isExact: true,
    };
  }
  if (points > 0) {
    return {
      leftBar: "border-l-success",
      rowBg: "bg-linear-to-r from-success/[0.06] via-primary/[0.02] to-transparent",
      pointsText: "text-accent",
      isExact: false,
    };
  }
  return {
    leftBar: "border-l-line",
    rowBg: "odd:bg-transparent even:bg-surface/20",
    pointsText: "text-muted",
    isExact: false,
  };
}

function FixtureStatusPill({ status }: { status: string }) {
  const style = getFixtureStatusStyle(status);
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${style.pillClass}`}
    >
      {style.isLive ? <Flame className="h-2.5 w-2.5 animate-pulse" aria-hidden="true" /> : null}
      {style.label}
    </span>
  );
}

function TeamCrest({
  name,
  logo,
  side,
  size = "md",
}: {
  name: string;
  logo: Asset | null;
  side: "home" | "away";
  size?: "md" | "lg";
}) {
  const haloClass = side === "home" ? "bg-primary/30" : "bg-info/25";
  const boxClass =
    size === "lg"
      ? "h-14 w-14 rounded-2xl p-2 sm:h-16 sm:w-16 sm:p-2.5"
      : "h-14 w-14 rounded-2xl p-2 sm:h-15 sm:w-15";

  return (
    <span className="relative inline-flex shrink-0">
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute -inset-1.5 rounded-3xl opacity-60 blur-md transition-opacity duration-300 group-hover/item:opacity-95 ${haloClass}`}
      />
      <span
        className={`relative inline-flex items-center justify-center overflow-hidden border border-line/90 bg-linear-to-b from-surface to-bg-secondary shadow-md transition-transform duration-300 group-hover/item:scale-105 ${boxClass}`}
      >
        {logo?.url ? (
          <img src={logo.url} alt="" className="h-full w-full object-contain drop-shadow-xs" />
        ) : (
          <span className="font-display text-base tracking-wide text-muted">
            {name.slice(0, 2).toUpperCase()}
          </span>
        )}
      </span>
    </span>
  );
}

function ScoreboardTeam({
  name,
  logo,
  align,
}: {
  name: string;
  logo: Asset | null;
  align: "home" | "away";
}) {
  const isHome = align === "home";
  const sideColor = isHome ? "text-accent/80" : "text-info/85";

  return (
    <div
      className={`flex min-w-0 flex-col items-center gap-2 text-center sm:gap-3 ${
        isHome
          ? "sm:flex-row-reverse sm:justify-start sm:text-right"
          : "sm:flex-row sm:justify-start sm:text-left"
      }`}
    >
      <TeamCrest name={name} logo={logo} side={align} size="lg" />
      <div className="min-w-0">
        <p className="line-clamp-2 text-sm font-extrabold leading-tight text-fg sm:text-base">
          {name}
        </p>
        <span className={`mt-0.5 block text-[10px] font-bold uppercase tracking-[0.16em] ${sideColor}`}>
          {isHome ? "Home" : "Away"}
        </span>
      </div>
    </div>
  );
}

function BreakdownBadge({
  value,
  activePillClass,
}: {
  value: number | undefined;
  activePillClass: string;
}) {
  if (value === undefined) return <span className="text-xs text-faint">—</span>;
  if (value === 0) return <span className="text-xs font-semibold text-faint tabular">0</span>;
  return (
    <span
      className={`inline-flex min-w-7 items-center justify-center rounded-lg border px-2 py-0.5 text-xs font-extrabold tabular ${activePillClass}`}
    >
      +{value}
    </span>
  );
}

function PredictedScorePill({
  home,
  away,
  isExact,
  scored,
}: {
  home: number;
  away: number;
  isExact: boolean;
  scored: boolean;
}) {
  const pillTone = isExact
    ? "border-gold/55 bg-gold/15 text-gold shadow-[0_0_20px_-8px_var(--csl-gold)]"
    : scored
      ? "border-success/40 bg-success/10 text-fg"
      : "border-line/85 bg-surface/85 text-fg";

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-xl border px-3 py-1 font-display text-base leading-none tabular ${pillTone}`}
    >
      <span>{home}</span>
      <span className="text-xs opacity-60">:</span>
      <span>{away}</span>
    </span>
  );
}

export function PredictionResultsPage() {
  const { user } = useAuth();
  const { seasonId: requestedSeasonId, matchId: requestedMatchId } = Route.useSearch();
  const navigate = useNavigate();
  const initialRequestedMatchId = useRef(requestedMatchId);

  const [seasons, setSeasons] = useState<Season[]>([]);
  const [seasonId, setSeasonId] = useState(requestedSeasonId ?? "");
  const [fixtures, setFixtures] = useState<PredictionFixture[]>([]);
  const [fixtureScores, setFixtureScores] = useState<Record<string, FixtureScore>>({});
  const [matchPage, setMatchPage] = useState(1);
  const [selectedMatchId, setSelectedMatchId] = useState(requestedMatchId ?? "");
  const [results, setResults] = useState<PredictionMatchResults | null>(null);
  const [userPage, setUserPage] = useState(1);
  const [matchLoading, setMatchLoading] = useState(true);
  const [resultLoading, setResultLoading] = useState(Boolean(requestedMatchId));
  const [error, setError] = useState("");
  const [resultError, setResultError] = useState("");

  useEffect(() => {
    let active = true;
    getSeasons()
      .then((response) => {
        if (!active) return;
        setSeasons(response.data);
        const defaultSeason = getDefaultSeason(response.data)?._id ?? "";
        const nextSeasonId =
          requestedSeasonId && response.data.some((item) => item._id === requestedSeasonId)
            ? requestedSeasonId
            : defaultSeason;
        setSeasonId(nextSeasonId);
        if (!nextSeasonId) setMatchLoading(false);
      })
      .catch((cause: unknown) => {
        if (active) {
          setError(errorMessage(cause));
          setMatchLoading(false);
        }
      });
    return () => { active = false; };
  }, [requestedSeasonId]);

  useEffect(() => {
    if (!seasonId) return;
    let active = true;
    getAllPredictionFixtures(seasonId)
      .then(async (rows) => {
        if (!active) return;
        const visible = getRevealedPredictionFixtures(rows);
        setFixtures(visible);
        const nextScores = await fetchFixtureScores(visible);
        if (!active) return;
        setFixtureScores(nextScores);
        setMatchLoading(false);

        const preferredMatchId = initialRequestedMatchId.current;
        const nextMatchId =
          preferredMatchId && visible.some((item) => item._id === preferredMatchId)
            ? preferredMatchId
            : visible[0]?._id ?? "";

        setSelectedMatchId(nextMatchId);
        setResults(null);
        setResultError("");
        setResultLoading(Boolean(nextMatchId));
      })
      .catch((cause: unknown) => {
        if (active) {
          setError(errorMessage(cause));
          setMatchLoading(false);
        }
      });
    return () => { active = false; };
  }, [seasonId]);

  useEffect(() => {
    if (!seasonId) return;
    let active = true;

    const refreshFixtures = async () => {
      try {
        const rows = await getAllPredictionFixtures(seasonId);
        if (!active) return;
        const visible = getRevealedPredictionFixtures(rows);
        setFixtures(visible);
        const nextScores = await fetchFixtureScores(visible);
        if (!active) return;
        setFixtureScores(nextScores);
        setSelectedMatchId((current) =>
          current && visible.some((item) => item._id === current) ? current : visible[0]?._id ?? "",
        );
      } catch {
        // Keep the current fixture list visible while the live list is temporarily unavailable.
      }
    };

    const timer = window.setInterval(() => void refreshFixtures(), 20_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [seasonId]);

  useEffect(() => {
    if (!selectedMatchId) return;
    let active = true;
    let refreshTimer: number | undefined;

    const loadResults = async () => {
      try {
        const response = await getMatchPredictionResults(selectedMatchId, userPage, 10);
        if (!active) return;
        setResults(response.data);
        setResultError("");
        setFixtures((current) =>
          current.map((fixture) =>
            fixture._id === selectedMatchId ? { ...fixture, status: response.data.match.status } : fixture,
          ),
        );
        setResultLoading(false);

        if (response.data.match.status === "live") {
          refreshTimer = window.setTimeout(() => void loadResults(), 20_000);
        }
      } catch (cause) {
        if (!active) return;
        const apiError = toApiError(cause);
        setResultError(
          apiError.errorCode === "PREDICTION_RESULTS_NOT_AVAILABLE"
            ? "Predictions for this match are private until the 15-minute deadline has passed."
            : errorMessage(cause),
        );
        setResultLoading(false);
      }
    };

    void loadResults();
    return () => {
      active = false;
      if (refreshTimer !== undefined) window.clearTimeout(refreshTimer);
    };
  }, [selectedMatchId, userPage]);

  const matchPagination = useMemo<Pagination>(
    () => ({
      page: matchPage,
      limit: MATCHES_PER_PAGE,
      total: fixtures.length,
      totalPages: Math.ceil(fixtures.length / MATCHES_PER_PAGE),
    }),
    [matchPage, fixtures.length],
  );

  const visibleFixtures = fixtures.slice((matchPage - 1) * MATCHES_PER_PAGE, matchPage * MATCHES_PER_PAGE);
  const selectedSeason = seasons.find((item) => item._id === seasonId);
  const liveCount = useMemo(() => fixtures.filter((item) => item.status === "live").length, [fixtures]);
  const scheduledCount = useMemo(() => fixtures.filter((item) => item.status === "scheduled").length, [fixtures]);
  const completedCount = useMemo(() => fixtures.filter((item) => item.status === "completed").length, [fixtures]);
  const actualScore = results?.actualScore ?? null;
  const scoreMeta = getScoreSourceMeta(actualScore);

  const heroStats = [
    {
      label: "Live now",
      value: liveCount,
      cardClass: liveCount > 0 ? "border-success/35 bg-linear-to-br from-success/12 via-surface/75 to-surface/40" : "border-line/70 bg-surface/60",
      valueClass: liveCount > 0 ? "text-success" : "text-faint",
    },
    {
      label: "Scheduled",
      value: scheduledCount,
      cardClass: "border-info/25 bg-linear-to-br from-info/10 via-surface/75 to-surface/40",
      valueClass: scheduledCount > 0 ? "text-info" : "text-faint",
    },
    {
      label: "Completed",
      value: completedCount,
      cardClass: "border-primary/35 bg-linear-to-br from-primary/14 via-surface/75 to-surface/40",
      valueClass: completedCount > 0 ? "text-accent" : "text-faint",
    },
    {
      label: "Revealed",
      value: fixtures.length,
      cardClass: "border-gold/25 bg-linear-to-br from-gold/10 via-surface/75 to-surface/40",
      valueClass: fixtures.length > 0 ? "text-gold" : "text-faint",
    },
  ] as const;

  const handleSeasonChange = (nextSeasonId: string) => {
    initialRequestedMatchId.current = undefined;
    setMatchLoading(true);
    setError("");
    setFixtures([]);
    setFixtureScores({});
    setResults(null);
    setResultError("");
    setResultLoading(false);
    setSeasonId(nextSeasonId);
    setMatchPage(1);
    setUserPage(1);
    setSelectedMatchId("");
    void navigate({ to: "/prediction-results", search: nextSeasonId ? { seasonId: nextSeasonId } : {} });
  };

  const selectMatch = (fixture: PredictionFixture) => {
    setSelectedMatchId(fixture._id);
    setResults(null);
    setResultError("");
    setResultLoading(true);
    setUserPage(1);
    void navigate({ to: "/prediction-results", search: { seasonId, matchId: fixture._id } });
  };

  return (
    <PageContainer>
      {/* Stadium Broadcast Hero */}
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
                  className={`h-1.5 w-1.5 rounded-full ${
                    liveCount > 0 ? "animate-ping bg-success" : selectedSeason?.status === "active" ? "animate-pulse bg-success" : "bg-muted"
                  }`}
                />
                {selectedSeason ? `${selectedSeason.name} · ${selectedSeason.year}` : "Competition insights"}
              </span>

              <h1 className="mt-3 font-display text-3xl tracking-tight text-fg sm:text-5xl">
                Prediction Results
              </h1>
              <p className="mt-2 text-sm leading-relaxed text-muted sm:text-base">
                Compare every participant&apos;s locked scoreline, live provisional points, and final match points once the deadline passes.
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
                    {seasons.map((season) => (
                      <option key={season._id} value={season._id}>
                        {season.name}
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
                  Predict Scores
                  <ArrowUpRight className="h-3.5 w-3.5 text-muted transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                </Link>

                <Link
                  to="/my-predictions"
                  className="group inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-2xl border border-line bg-gold/55 px-4 text-sm font-bold text-fg backdrop-blur-md transition hover:border-gold/60 hover:bg-surface"
                >
                  <Trophy className="h-4 w-4 text-gold" />
                  My Predictions
                  <ArrowUpRight className="h-3.5 w-3.5 text-muted transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                </Link>
              </div>
            </div>
          </div>

          {/* Sculpted Season Match KPI Strip */}
          <div className="mt-6 flex flex-col gap-3 border-t border-line/60 pt-5 lg:flex-row lg:items-center lg:justify-between">
            <div className="grid flex-1 grid-cols-2 gap-2.5 sm:grid-cols-4">
              {heroStats.map((stat) => (
                <div
                  key={stat.label}
                  className={`flex items-baseline justify-between gap-2 rounded-2xl border px-3.5 py-2.5 backdrop-blur-md ${stat.cardClass}`}
                >
                  <span className="text-[10px] font-bold uppercase tracking-widest text-muted">
                    {stat.label}
                  </span>
                  <strong className={`font-display text-2xl leading-none tabular ${stat.valueClass}`}>
                    {stat.value}
                  </strong>
                </div>
              ))}
            </div>

            <span className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full border border-info/30 bg-info/10 px-3 py-1.5 text-[11px] font-semibold text-info">
              <Activity className="h-3.5 w-3.5 shrink-0" />
              Live results refresh every 20s
            </span>
          </div>
        </div>
      </section>

      {error ? (
        <div role="alert" className="mb-6 rounded-3xl border border-danger/35 bg-danger/10 p-4 text-sm text-danger">
          {error}
        </div>
      ) : null}

      {/* Master-Detail Broadcast Sheets */}
      <div className="mb-10 grid items-start gap-6 lg:grid-cols-[minmax(300px,0.85fr)_minmax(0,1.65fr)]">
        {/* Left: Revealed Matches Selector */}
        <section className="min-w-0">
          <SectionHeading
            title="Revealed matches"
            description="Fixtures appear once their 15-min deadline closes."
          />

          <div className="overflow-hidden rounded-3xl border border-line bg-glass-strong/90 shadow-glass backdrop-blur-xl">
            <div className="flex items-center justify-between border-b border-line/70 bg-linear-to-r from-primary/20 via-surface/80 to-surface/50 px-4 py-3 text-[11px] font-bold uppercase tracking-wider text-muted">
              <span>Select match</span>
              <span className="rounded-full border border-line bg-bg/50 px-2.5 py-0.5 text-[10px] font-bold text-fg tabular">
                {fixtures.length} total
              </span>
            </div>

            {matchLoading ? (
              <div className="divide-y divide-line/50" aria-label="Loading fixtures">
                {Array.from({ length: 5 }, (_, index) => (
                  <div key={index} className="h-28 animate-pulse bg-surface/40" />
                ))}
              </div>
            ) : fixtures.length === 0 ? (
              <div className="px-5 py-12 text-center">
                <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-info/15 text-info">
                  <CalendarDays className="h-6 w-6" />
                </span>
                <p className="mt-3 text-sm font-semibold text-fg">No revealed matches yet</p>
                <p className="mt-1 text-xs text-muted">
                  Fixtures unlock here once their prediction window closes.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-line/50">
                {visibleFixtures.map((fixture) => {
                  const selected = selectedMatchId === fixture._id;
                  const isLive = fixture.status === "live";
                  const actualScoreForFixture = fixtureScores[fixture._id];
                  const hasStarted = fixture.status === "live" || fixture.status === "completed";

                  return (
                    <button
                      key={fixture._id}
                      type="button"
                      onClick={() => selectMatch(fixture)}
                      aria-current={selected ? "true" : undefined}
                      className={`group/item block w-full border-l-4 px-3.5 py-2.5 text-left transition-all sm:px-4 sm:py-3 ${
                        selected
                          ? "border-l-accent bg-linear-to-r from-accent/14 via-accent/5 to-transparent"
                          : isLive
                            ? "border-l-success bg-linear-to-r from-success/10 via-primary/4 to-transparent hover:from-success/15"
                            : "border-l-transparent odd:bg-transparent even:bg-surface/20 hover:bg-surface/55"
                      }`}
                    >
                      {/* Compact Header: Match Badge · Kickoff Time · Status */}
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex shrink-0 items-center rounded-lg border border-accent/35 bg-accent/15 px-2 py-0.5 font-display text-xs tracking-wider text-accent tabular">
                          M{String(fixture.matchNumber).padStart(2, "0")}
                        </span>

                        <span className="inline-flex min-w-0 items-center gap-1 rounded-full border border-info/25 bg-info/8 px-2.5 py-0.5 text-[11px] font-semibold text-info/90 tabular">
                          <Clock3 className="h-3 w-3 shrink-0" aria-hidden="true" />
                          <span className="truncate">{formatPredictionDateTime(fixture.kickoffAt)}</span>
                        </span>

                        <div className="shrink-0">
                          <FixtureStatusPill status={fixture.status} />
                        </div>
                      </div>

                      {/* 2-Row Grid: Row 1 locks Logos & Score on one line; Row 2 places Names directly below */}
                      <div className="mt-2.5 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-x-2 gap-y-1.5">
                        {/* Row 1: Home Logo — Score — Away Logo */}
                        <div className="flex justify-center">
                          <TeamCrest name={fixture.homeTeam.name} logo={fixture.homeTeam.logo} side="home" />
                        </div>

                        <div className="flex justify-center">
                          {hasStarted && actualScoreForFixture ? (
                            <span
                              className={`inline-flex items-center gap-1 rounded-2xl border px-3 py-1 font-display text-2xl leading-none tabular sm:px-3.5 sm:py-1.5 sm:text-3xl ${
                                isLive
                                  ? "border-success/55 bg-success/15 text-fg shadow-[0_0_20px_-6px_var(--csl-success)]"
                                  : "border-line/90 bg-bg/75 text-fg shadow-inner"
                              }`}
                            >
                              <span>{actualScoreForFixture.homeScore}</span>
                              <span className="text-base opacity-60 sm:text-lg">–</span>
                              <span>{actualScoreForFixture.awayScore}</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center rounded-xl border border-line/70 bg-surface/75 px-2.5 py-1 font-display text-xs tracking-widest text-muted">
                              VS
                            </span>
                          )}
                        </div>

                        <div className="flex justify-center">
                          <TeamCrest name={fixture.awayTeam.name} logo={fixture.awayTeam.logo} side="away" />
                        </div>

                        {/* Row 2: Team Names aligned directly under each logo */}
                        <span className="line-clamp-2 self-start text-center text-xs font-extrabold leading-tight text-fg sm:text-sm">
                          {fixture.homeTeam.name}
                        </span>
                        <span aria-hidden="true" />
                        <span className="line-clamp-2 self-start text-center text-xs font-extrabold leading-tight text-fg sm:text-sm">
                          {fixture.awayTeam.name}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            <PredictionPagination pagination={matchPagination} onPageChange={setMatchPage} />
          </div>
        </section>

        {/* Right: Match Scoreboard & Participant Submissions */}
        <section className="min-w-0">
          <SectionHeading
            title="Match predictions"
            description={
              results
                ? `Match #${results.match.matchNumber} · ${results.match.homeTeam.name} vs ${results.match.awayTeam.name}`
                : "Select a revealed match to inspect every submission."
            }
            action={
              results ? (
                <span className="rounded-full border border-line bg-surface/80 px-3 py-1 text-xs font-semibold text-muted tabular">
                  {results.pagination.total} {results.pagination.total === 1 ? "submission" : "submissions"}
                </span>
              ) : null
            }
          />

          <div className="overflow-hidden rounded-3xl border border-line bg-glass-strong/90 shadow-glass backdrop-blur-xl">
            {resultLoading ? (
              <div className="divide-y divide-line/50" aria-label="Loading match results">
                <div className="h-44 animate-pulse bg-surface/50" />
                {Array.from({ length: 5 }, (_, index) => (
                  <div key={index} className="h-16 animate-pulse bg-surface/35" />
                ))}
              </div>
            ) : resultError ? (
              <div className="px-6 py-14 text-center">
                <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-warning/15 text-warning">
                  <ShieldAlert className="h-6 w-6" />
                </span>
                <p role="alert" className="mx-auto mt-3 max-w-md text-sm text-muted">
                  {resultError}
                </p>
              </div>
            ) : !results ? (
              <div className="px-6 py-16 text-center text-sm text-muted">
                Choose a match from the list to view its prediction results.
              </div>
            ) : (
              <>
                {/* Broadcast Match Scoreboard Header */}
                <div
                  className={`relative overflow-hidden border-b border-line/70 px-4 py-5 sm:px-6 ${
                    scoreMeta.isLive
                      ? "bg-linear-to-b from-success/14 via-surface/75 to-surface/40"
                      : "bg-linear-to-b from-primary/20 via-surface/75 to-surface/40"
                  }`}
                >
                  <div aria-hidden="true" className="pitch-lines pointer-events-none absolute inset-0 opacity-20" />

                  <div className="relative flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="inline-flex items-center rounded-xl border border-accent/40 bg-linear-to-br from-accent/20 to-primary/15 px-2.5 py-0.5 font-display text-sm tracking-wider text-accent tabular">
                        M{String(results.match.matchNumber).padStart(2, "0")}
                      </span>
                      <FixtureStatusPill status={results.match.status} />
                    </div>

                    <span className="inline-flex items-center gap-1.5 rounded-full border border-info/30 bg-info/10 px-2.5 py-1 text-[11px] font-semibold text-info tabular">
                      <Clock3 className="h-3 w-3 shrink-0" aria-hidden="true" />
                      {formatPredictionDateTime(results.match.kickoffAt)}
                    </span>
                  </div>

                  <div className="relative mt-5 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 sm:gap-5">
                    <ScoreboardTeam
                      name={results.match.homeTeam.name}
                      logo={results.match.homeTeam.logo}
                      align="home"
                    />

                    <div className="flex flex-col items-center">
                      <div
                        className={`inline-flex items-center rounded-2xl border px-4 py-2 font-display text-3xl leading-none tabular backdrop-blur-md sm:px-5 sm:text-4xl ${
                          scoreMeta.isLive
                            ? "border-success/55 bg-success/12 text-fg shadow-[0_0_26px_-8px_var(--csl-success)]"
                            : "border-line/90 bg-bg/75 text-fg"
                        }`}
                      >
                        {actualScore ? `${actualScore.homeScore} : ${actualScore.awayScore}` : "—"}
                      </div>
                      <span
                        className={`mt-2 inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                          scoreMeta.isLive
                            ? "border-success/40 bg-success/12 text-success"
                            : "border-line bg-surface/75 text-muted"
                        }`}
                      >
                        {scoreMeta.isLive ? <Flame className="h-3 w-3 animate-pulse" /> : null}
                        {scoreMeta.label}
                      </span>
                    </div>

                    <ScoreboardTeam
                      name={results.match.awayTeam.name}
                      logo={results.match.awayTeam.logo}
                      align="away"
                    />
                  </div>

                  <p className="relative mt-4 flex items-center justify-center gap-1.5 text-center text-[11px] font-medium text-muted">
                    <Activity className="h-3.5 w-3.5 shrink-0 text-accent" />
                    <span>{scoreMeta.note}</span>
                  </p>
                </div>

                {/* Participant Submissions Table */}
                {results.items.length === 0 ? (
                  <div className="px-6 py-12 text-center text-sm text-muted">
                    No users submitted a prediction for this fixture.
                  </div>
                ) : (
                  <>
                    {/* Desktop Table */}
                    <div className="hidden overflow-x-auto md:block">
                      <table className="w-full min-w-[660px] border-collapse text-left text-sm">
                        <thead>
                          <tr className="border-b border-line/70 bg-surface/70 text-[11px] font-bold uppercase tracking-wider text-muted">
                            <th className="py-3.5 pl-5 pr-3">Participant</th>
                            <th className="w-32 px-3 py-3.5 text-center">Predicted</th>
                            <th className="w-16 px-2 py-3.5 text-center text-gold">Exact</th>
                            <th className="w-16 px-2 py-3.5 text-center text-accent">1 Score</th>
                            <th className="w-16 px-2 py-3.5 text-center text-success">Result</th>
                            <th className="w-16 px-2 py-3.5 text-center text-info">GD</th>
                            <th className="w-24 py-3.5 pl-3 pr-5 text-right text-fg">Pts</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-line/50">
                          {results.items.map((item) => {
                            const breakdown = item.scoreBreakdown;
                            const visual = getSubmissionRowVisual(
                              item.points,
                              breakdown?.exactScorePoints,
                              scoreMeta.isLive,
                            );
                            const isMe = Boolean(user?._id && item.user._id === user._id);
                            const scored = (item.points ?? 0) > 0;

                            return (
                              <tr
                                key={item.user._id}
                                className={`border-l-4 transition-colors hover:bg-surface/65 ${visual.leftBar} ${
                                  isMe ? "bg-accent/8" : visual.rowBg
                                }`}
                              >
                                <td className="py-3.5 pl-4 pr-3">
                                  <div className="flex items-center gap-2.5">
                                    <ProfileAvatar profilePic={item.user.profilePic} name={item.user.name} />
                                    <div className="flex min-w-0 items-center gap-1.5">
                                      <span className="truncate font-bold text-fg">{item.user.name}</span>
                                      {isMe ? (
                                        <span className="shrink-0 rounded-full border border-accent/35 bg-accent/15 px-1.5 py-0.5 text-[9px] font-bold uppercase text-accent">
                                          You
                                        </span>
                                      ) : null}
                                    </div>
                                  </div>
                                </td>

                                <td className="px-3 py-3.5 text-center">
                                  <PredictedScorePill
                                    home={item.predictedHomeScore}
                                    away={item.predictedAwayScore}
                                    isExact={visual.isExact}
                                    scored={scored}
                                  />
                                </td>

                                <td className="px-2 py-3.5 text-center">
                                  <BreakdownBadge
                                    value={breakdown?.exactScorePoints}
                                    activePillClass="border-gold/45 bg-gold/15 text-gold"
                                  />
                                </td>
                                <td className="px-2 py-3.5 text-center">
                                  <BreakdownBadge
                                    value={breakdown?.oneTeamScorePoints}
                                    activePillClass="border-accent/45 bg-accent/15 text-accent"
                                  />
                                </td>
                                <td className="px-2 py-3.5 text-center">
                                  <BreakdownBadge
                                    value={breakdown?.matchResultPoints}
                                    activePillClass="border-success/45 bg-success/15 text-success"
                                  />
                                </td>
                                <td className="px-2 py-3.5 text-center">
                                  <BreakdownBadge
                                    value={breakdown?.goalDifferencePoints}
                                    activePillClass="border-info/45 bg-info/15 text-info"
                                  />
                                </td>

                                <td className="py-3.5 pl-3 pr-5 text-right">
                                  <div className="flex flex-col items-end">
                                    {item.points === null ? (
                                      <span className="rounded-full border border-info/30 bg-info/10 px-2.5 py-0.5 text-[10px] font-bold uppercase text-info">
                                        Pending
                                      </span>
                                    ) : (
                                      <span className={`font-display text-2xl leading-none tabular ${visual.pointsText}`}>
                                        {item.points}
                                      </span>
                                    )}
                                    {scoreMeta.isLive ? (
                                      <span className="mt-1 inline-flex items-center gap-1 rounded-full border border-success/35 bg-success/10 px-2 py-0.5 text-[10px] font-bold text-success">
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

                    {/* Mobile Compact Hairline List */}
                    <div className="md:hidden">
                      <div className="flex items-center justify-between border-b border-line/70 bg-surface/65 px-4 py-2.5 text-[10px] font-bold uppercase tracking-wider text-muted">
                        <span>Participant &amp; Pick</span>
                        <span>Pts</span>
                      </div>

                      <div className="divide-y divide-line/50">
                        {results.items.map((item) => {
                          const breakdown = item.scoreBreakdown;
                          const visual = getSubmissionRowVisual(
                            item.points,
                            breakdown?.exactScorePoints,
                            scoreMeta.isLive,
                          );
                          const isMe = Boolean(user?._id && item.user._id === user._id);
                          const scored = (item.points ?? 0) > 0;

                          return (
                            <div
                              key={item.user._id}
                              className={`flex items-start gap-2.5 border-l-4 px-3.5 py-3.5 ${visual.leftBar} ${
                                isMe ? "bg-accent/8" : visual.rowBg
                              }`}
                            >
                              <ProfileAvatar profilePic={item.user.profilePic} name={item.user.name} />

                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5">
                                  <p className="truncate text-sm font-bold text-fg">{item.user.name}</p>
                                  {isMe ? (
                                    <span className="shrink-0 rounded-full border border-accent/35 bg-accent/15 px-1.5 py-0.5 text-[9px] font-bold uppercase text-accent">
                                      You
                                    </span>
                                  ) : null}
                                </div>

                                <div className="mt-2 flex flex-wrap items-center gap-2">
                                  <PredictedScorePill
                                    home={item.predictedHomeScore}
                                    away={item.predictedAwayScore}
                                    isExact={visual.isExact}
                                    scored={scored}
                                  />

                                  {breakdown ? (
                                    <div className="flex items-center gap-1 text-[11px] tabular">
                                      <span className="rounded-md bg-surface/75 px-1.5 py-0.5 text-muted">
                                        EX <strong className={breakdown.exactScorePoints > 0 ? "text-gold" : "text-faint"}>{breakdown.exactScorePoints}</strong>
                                      </span>
                                      <span className="rounded-md bg-surface/75 px-1.5 py-0.5 text-muted">
                                        1S <strong className={breakdown.oneTeamScorePoints > 0 ? "text-accent" : "text-faint"}>{breakdown.oneTeamScorePoints}</strong>
                                      </span>
                                      <span className="rounded-md bg-surface/75 px-1.5 py-0.5 text-muted">
                                        R <strong className={breakdown.matchResultPoints > 0 ? "text-success" : "text-faint"}>{breakdown.matchResultPoints}</strong>
                                      </span>
                                      <span className="rounded-md bg-surface/75 px-1.5 py-0.5 text-muted">
                                        GD <strong className={breakdown.goalDifferencePoints > 0 ? "text-info" : "text-faint"}>{breakdown.goalDifferencePoints}</strong>
                                      </span>
                                    </div>
                                  ) : (
                                    <span className="text-[11px] text-faint">Awaiting valid score</span>
                                  )}
                                </div>

                                {scoreMeta.isLive ? (
                                  <span className="mt-1.5 inline-flex items-center gap-1 rounded-full border border-success/35 bg-success/10 px-2 py-0.5 text-[10px] font-bold text-success">
                                    <Flame className="h-2.5 w-2.5 animate-pulse" />
                                    Live · provisional
                                  </span>
                                ) : null}
                              </div>

                              <div className="shrink-0 text-right">
                                {item.points === null ? (
                                  <span className="inline-block rounded-full border border-info/30 bg-info/10 px-2 py-0.5 text-[10px] font-bold uppercase text-info">
                                    Pending
                                  </span>
                                ) : (
                                  <>
                                    <span className={`block font-display text-2xl leading-none tabular ${visual.pointsText}`}>
                                      {item.points}
                                    </span>
                                    <span className="mt-0.5 block text-[10px] font-semibold uppercase text-faint">
                                      pts
                                    </span>
                                  </>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    <PredictionPagination
                      pagination={results.pagination}
                      onPageChange={(page) => {
                        setResultLoading(true);
                        setResultError("");
                        setUserPage(page);
                      }}
                    />
                  </>
                )}
              </>
            )}
          </div>
        </section>
      </div>
    </PageContainer>
  );
}