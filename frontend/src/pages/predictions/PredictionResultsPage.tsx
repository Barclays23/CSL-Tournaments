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

type FixtureScore = { homeScore: number; awayScore: number };

async function fetchFixtureScores(rows: readonly PredictionFixture[]): Promise<Record<string, FixtureScore>> {
  const eligible = rows.filter((fixture) => fixture.status === "live" || fixture.status === "completed");
  const entries = await Promise.all(eligible.map(async (fixture) => {
    try {
      const response = await getSeasonMatchScoreboard(fixture.seasonRef, fixture._id);
      return [fixture._id, response.data.score] as const;
    } catch {
      return null;
    }
  }));
  return Object.fromEntries(entries.filter((entry): entry is readonly [string, FixtureScore] => entry !== null));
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
    return { leftBar: "border-l-danger", rowBg: "bg-danger/[0.04]", pointsText: "text-danger", isExact };
  }
  if (points === null) {
    return { leftBar: "border-l-transparent", rowBg: "", pointsText: "text-muted", isExact: false };
  }
  if (isExact) {
    return { leftBar: "border-l-gold", rowBg: "bg-gold/[0.05]", pointsText: "text-gold", isExact: true };
  }
  if (points > 0) {
    return { leftBar: "border-l-success", rowBg: "bg-success/[0.03]", pointsText: "text-accent", isExact: false };
  }
  return { leftBar: "border-l-line", rowBg: "", pointsText: "text-muted", isExact: false };
}

function CompactTeam({ name, logo, align = "left" }: { name: string; logo: Asset | null; align?: "left" | "right" }) {
  const isRight = align === "right";
  return (
    <div className={`flex min-w-0 items-center gap-2 ${isRight ? "flex-row-reverse text-right" : "text-left"}`}>
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-line/70 bg-surface/90 p-1">
        {logo?.url ? (
          <img src={logo.url} alt="" className="h-full w-full object-contain" />
        ) : (
          <span className="font-display text-[10px] text-muted">{name.slice(0, 2).toUpperCase()}</span>
        )}
      </span>
      <span className="min-w-0 truncate text-xs font-bold text-fg">{name}</span>
    </div>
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
  return (
    <div
      className={`flex min-w-0 flex-col items-center gap-1.5 text-center sm:gap-2.5 ${
        isHome ? "sm:flex-row-reverse sm:justify-start sm:text-right" : "sm:flex-row sm:justify-start sm:text-left"
      }`}
    >
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-line/70 bg-surface/90 p-1.5 shadow-xs sm:h-11 sm:w-11">
        {logo?.url ? (
          <img src={logo.url} alt="" className="h-full w-full object-contain" />
        ) : (
          <span className="font-display text-xs text-muted">{name.slice(0, 2).toUpperCase()}</span>
        )}
      </div>
      <span className="line-clamp-2 min-w-0 text-xs font-bold leading-snug text-fg sm:text-sm">
        {name}
      </span>
    </div>
  );
}

function BreakdownCell({ value, activeClass }: { value: number | undefined; activeClass: string }) {
  if (value === undefined) return <span className="text-xs text-faint">—</span>;
  return (
    <span className={`text-sm font-semibold tabular ${value > 0 ? activeClass : "text-faint"}`}>
      {value}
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
          <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-2xl">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-accent/35 bg-accent/12 px-3 py-1 text-[11px] font-bold uppercase tracking-widest text-accent">
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    liveCount > 0 ? "animate-ping bg-danger" : selectedSeason?.status === "active" ? "animate-pulse bg-success" : "bg-muted"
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

            <div className="flex flex-wrap items-center gap-2.5">
              {seasons.length > 0 ? (
                <div className="relative">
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

              <Link
                to="/predictions"
                className="group inline-flex h-10 items-center gap-2 rounded-2xl border border-line bg-accent/55 px-4 text-sm font-bold text-fg backdrop-blur-md transition hover:border-accent/60 hover:bg-surface"
              >
                <Sparkles className="h-4 w-4 text-accent" />
                Predictions
                <ArrowUpRight className="h-3.5 w-3.5 text-muted transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
              </Link>

              <Link
                to="/my-predictions"
                className="group inline-flex h-10 items-center gap-2 rounded-2xl border border-line bg-gold/55 px-4 text-sm font-bold text-fg backdrop-blur-md transition hover:border-gold/60 hover:bg-surface"
              >
                <Trophy className="h-4 w-4 text-gold" />
                My predictions
                <ArrowUpRight className="h-3.5 w-3.5 text-muted transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
              </Link>
            </div>
          </div>

          {/* Season Match Summary Strip */}
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-line/60 pt-4 text-xs">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 tabular">
              <span className="inline-flex items-center gap-1.5">
                <strong className={`font-display text-base ${liveCount > 0 ? "text-danger" : "text-faint"}`}>
                  {liveCount}
                </strong>
                <span className="text-muted">Live now</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <strong className="font-display text-base text-info">{scheduledCount}</strong>
                <span className="text-muted">Scheduled</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <strong className="font-display text-base text-success">{completedCount}</strong>
                <span className="text-muted">Completed</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <strong className="font-display text-base text-fg">{fixtures.length}</strong>
                <span className="text-muted">Revealed matches</span>
              </span>
            </div>

            <span className="inline-flex items-center gap-1.5 rounded-full border border-info/30 bg-info/10 px-3 py-1 text-[11px] font-semibold text-info">
              <Activity className="h-3 w-3" />
              Live results auto-refresh every 20s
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
      <div className="mb-10 grid items-start gap-6 lg:grid-cols-[minmax(280px,0.82fr)_minmax(0,1.68fr)]">
        {/* Left: Live & Completed Fixture List */}
        <section className="min-w-0">
          <SectionHeading
            title="Live & completed"
            description="Fixtures appear once their 15-min deadline closes."
          />

          <div className="overflow-hidden rounded-3xl border border-line bg-glass-strong/90 shadow-glass backdrop-blur-xl">
            <div className="flex items-center justify-between border-b border-line/70 bg-linear-to-r from-primary/15 via-surface/75 to-surface/50 px-4 py-3 text-[11px] font-bold uppercase tracking-wider text-muted">
              <span>Select match</span>
              <span className="tabular">{fixtures.length} total</span>
            </div>

            {matchLoading ? (
              <div className="divide-y divide-line/50" aria-label="Loading fixtures">
                {Array.from({ length: 5 }, (_, index) => (
                  <div key={index} className="h-20 animate-pulse bg-surface/40" />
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
                  const statusLabel = fixture.status.replaceAll("_", " ");

                  return (
                    <button
                      key={fixture._id}
                      type="button"
                      onClick={() => selectMatch(fixture)}
                      aria-current={selected ? "true" : undefined}
                      className={`block w-full border-l-[3px] px-3.5 py-3 text-left transition-colors ${
                        selected
                          ? "border-l-accent bg-accent/9"
                          : isLive
                            ? "border-l-danger/70 bg-success/25 hover:bg-surface/60"
                            : "border-l-transparent hover:bg-surface/55"
                      }`}
                    >
                      <div className="mb-2 flex flex-col items-start gap-1">
                        <span className="font-display text-xs tracking-wider text-accent tabular">
                          M{String(fixture.matchNumber).padStart(2, "0")}
                        </span>
                        <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider ${
                          isLive
                            ? "border-success/45 bg-accent/10 text-success"
                            : fixture.status === "completed"
                              ? "border-success/35 bg-success/10 text-success"
                              : fixture.status === "cancelled" || fixture.status === "abandoned"
                                ? "border-danger/35 bg-danger/10 text-danger"
                                : "border-info/35 bg-info/10 text-info"
                        }`}>
                          {isLive ? <Flame className="h-2.5 w-2.5 animate-pulse" /> : null}
                          {statusLabel}
                        </span>
                      </div>

                      <div className="grid grid-cols-[minmax(0,1fr)_auto_auto_auto_minmax(0,1fr)] items-center gap-1.5">
                        <span className="min-w-0 truncate text-right text-xs font-bold text-fg">{fixture.homeTeam.name}</span>
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-line/70 bg-surface/90 p-1">
                          {fixture.homeTeam.logo?.url ? <img src={fixture.homeTeam.logo.url} alt="" className="h-full w-full object-contain" /> : <span className="font-display text-[10px] text-muted">{fixture.homeTeam.name.slice(0, 2).toUpperCase()}</span>}
                        </span>
                        {hasStarted && actualScoreForFixture ? (
                          <span className="inline-flex items-center rounded-lg border border-line bg-bg/70 px-2 py-1 font-display text-sm font-bold text-fg tabular">
                            {actualScoreForFixture.homeScore}–{actualScoreForFixture.awayScore}
                          </span>
                        ) : <span className="px-1 font-display text-[10px] tracking-widest text-faint">VS</span>}
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-line/70 bg-surface/90 p-1">
                          {fixture.awayTeam.logo?.url ? <img src={fixture.awayTeam.logo.url} alt="" className="h-full w-full object-contain" /> : <span className="font-display text-[10px] text-muted">{fixture.awayTeam.name.slice(0, 2).toUpperCase()}</span>}
                        </span>
                        <span className="min-w-0 truncate text-left text-xs font-bold text-fg">{fixture.awayTeam.name}</span>
                      </div>
                      <div className="mt-1 flex justify-center">
                        <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider ${
                          isLive
                            ? "border-success/45 bg-accent/10 text-success"
                            : fixture.status === "completed"
                              ? "border-success/35 bg-success/10 text-success"
                              : fixture.status === "cancelled" || fixture.status === "abandoned"
                                ? "border-danger/35 bg-danger/10 text-danger"
                                : "border-info/35 bg-info/10 text-info"
                        }`}>
                          {isLive ? <Flame className="h-2.5 w-2.5 animate-pulse" /> : null}
                          {statusLabel}
                        </span>
                      </div>

                      <p className="mt-2 inline-flex items-center gap-1 text-[10px] text-faint tabular">
                        <Clock3 className="h-2.5 w-2.5 text-info" />
                        {formatPredictionDateTime(fixture.kickoffAt)}
                      </p>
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
                : "Select a live or completed match to inspect every submission."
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
                <div className="h-36 animate-pulse bg-surface/50" />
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
                  className={`relative border-b border-line/70 px-4 py-5 sm:px-6 ${
                    scoreMeta.isLive
                      ? "bg-linear-to-b from-success/12 via-surface/70 to-surface/35"
                      : "bg-linear-to-b from-primary/18 via-surface/70 to-surface/35"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-display tracking-wider text-accent tabular">
                      MATCH #{String(results.match.matchNumber).padStart(2, "0")}
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-[11px] text-muted tabular">
                      <Clock3 className="h-3 w-3 text-info" />
                      {formatPredictionDateTime(results.match.kickoffAt)}
                    </span>
                  </div>

                  <div className="mt-4 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 sm:gap-5">
                    <ScoreboardTeam
                      name={results.match.homeTeam.name}
                      logo={results.match.homeTeam.logo}
                      align="home"
                    />

                    <div className="flex flex-col items-center">
                      <div
                        className={`inline-flex items-center rounded-2xl border px-4 py-1.5 font-display text-3xl leading-none tabular sm:text-4xl ${
                          scoreMeta.isLive
                            ? "border-success/50 bg-accent/5 text-fg shadow-[0_0_24px_-8px_var(--csl-success)]"
                            : "border-line bg-bg/65 text-fg"
                        }`}
                      >
                        {actualScore ? `${actualScore.homeScore} : ${actualScore.awayScore}` : "—"}
                      </div>
                      <span
                        className={`mt-1.5 inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider ${
                          scoreMeta.isLive ? "text-success" : "text-muted"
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

                  <p className="mt-4 flex items-center justify-center gap-1.5 text-center text-[11px] text-muted">
                    <Activity className="h-3 w-3 shrink-0 text-accent" />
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
                      <table className="w-full min-w-165 border-collapse text-left text-sm">
                        <thead>
                          <tr className="border-b border-line/70 bg-surface/65 text-[11px] font-bold uppercase tracking-wider text-muted">
                            <th className="py-3 pl-5 pr-3">Participant</th>
                            <th className="px-3 py-3 text-center">Predicted</th>
                            <th className="px-2.5 py-3 text-center text-gold">Exact</th>
                            <th className="px-2.5 py-3 text-center text-accent">1 Score</th>
                            <th className="px-2.5 py-3 text-center text-success">Result</th>
                            <th className="px-2.5 py-3 text-center text-info">GD</th>
                            <th className="py-3 pl-3 pr-5 text-right text-fg">Pts</th>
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

                            return (
                              <tr
                                key={item.user._id}
                                className={`border-l-[3px] transition-colors hover:bg-surface/65 ${visual.leftBar} ${
                                  isMe ? "bg-accent/8" : visual.rowBg
                                }`}
                              >
                                <td className="py-3 pl-4 pr-3">
                                  <div className="flex items-center gap-2.5">
                                    <ProfileAvatar profilePic={item.user.profilePic} name={item.user.name} />
                                    <div className="flex min-w-0 items-center gap-1.5">
                                      <span className="truncate font-semibold text-fg">{item.user.name}</span>
                                      {isMe ? (
                                        <span className="shrink-0 rounded-full bg-accent/20 px-1.5 py-0.5 text-[9px] font-bold uppercase text-accent">
                                          You
                                        </span>
                                      ) : null}
                                    </div>
                                  </div>
                                </td>

                                <td className="px-3 py-3 text-center">
                                  <span
                                    className={`inline-flex items-center rounded-xl border px-3 py-1 font-display text-base tabular ${
                                      visual.isExact
                                        ? "border-gold/50 bg-gold/15 text-gold"
                                        : "border-line bg-surface/80 text-fg"
                                    }`}
                                  >
                                    {item.predictedHomeScore} : {item.predictedAwayScore}
                                  </span>
                                </td>

                                <td className="px-2.5 py-3 text-center">
                                  <BreakdownCell value={breakdown?.exactScorePoints} activeClass="text-gold" />
                                </td>
                                <td className="px-2.5 py-3 text-center">
                                  <BreakdownCell value={breakdown?.oneTeamScorePoints} activeClass="text-accent" />
                                </td>
                                <td className="px-2.5 py-3 text-center">
                                  <BreakdownCell value={breakdown?.matchResultPoints} activeClass="text-success" />
                                </td>
                                <td className="px-2.5 py-3 text-center">
                                  <BreakdownCell value={breakdown?.goalDifferencePoints} activeClass="text-info" />
                                </td>

                                <td className="py-3 pl-3 pr-5 text-right">
                                  <div className="flex flex-col items-end">
                                    {item.points === null ? (
                                      <span className="rounded-full border border-line bg-surface/70 px-2 py-0.5 text-[10px] font-semibold uppercase text-muted">
                                        Pending
                                      </span>
                                    ) : (
                                      <span className={`font-display text-xl leading-none tabular ${visual.pointsText}`}>
                                        {item.points}
                                      </span>
                                    )}
                                    {scoreMeta.isLive ? (
                                      <span className="mt-0.5 inline-flex items-center gap-1 text-[10px] font-bold text-danger">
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
                      <div className="flex items-center justify-between border-b border-line/70 bg-surface/65 px-3.5 py-2.5 text-[10px] font-bold uppercase tracking-wider text-muted">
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

                          return (
                            <div
                              key={item.user._id}
                              className={`flex items-start gap-2.5 border-l-[3px] px-3 py-3 ${visual.leftBar} ${
                                isMe ? "bg-accent/8" : visual.rowBg
                              }`}
                            >
                              <ProfileAvatar profilePic={item.user.profilePic} name={item.user.name} />

                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5">
                                  <p className="truncate text-sm font-semibold text-fg">{item.user.name}</p>
                                  {isMe ? (
                                    <span className="shrink-0 rounded-full bg-accent/20 px-1.5 py-0.5 text-[9px] font-bold uppercase text-accent">
                                      You
                                    </span>
                                  ) : null}
                                </div>

                                <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] tabular">
                                  <span
                                    className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 font-bold ${
                                      visual.isExact
                                        ? "border-gold/45 bg-gold/15 text-gold"
                                        : "border-line bg-surface/80 text-fg"
                                    }`}
                                  >
                                    <span className="text-[10px] font-medium text-muted">Pick</span>
                                    {item.predictedHomeScore}:{item.predictedAwayScore}
                                  </span>

                                  {breakdown ? (
                                    <>
                                      <span className="text-muted">
                                        EX <strong className={breakdown.exactScorePoints > 0 ? "text-gold" : "text-faint"}>{breakdown.exactScorePoints}</strong>
                                      </span>
                                      <span className="text-muted">
                                        1S <strong className={breakdown.oneTeamScorePoints > 0 ? "text-accent" : "text-faint"}>{breakdown.oneTeamScorePoints}</strong>
                                      </span>
                                      <span className="text-muted">
                                        R <strong className={breakdown.matchResultPoints > 0 ? "text-success" : "text-faint"}>{breakdown.matchResultPoints}</strong>
                                      </span>
                                      <span className="text-muted">
                                        GD <strong className={breakdown.goalDifferencePoints > 0 ? "text-info" : "text-faint"}>{breakdown.goalDifferencePoints}</strong>
                                      </span>
                                    </>
                                  ) : (
                                    <span className="text-faint">Awaiting valid score</span>
                                  )}
                                </div>

                                {scoreMeta.isLive ? (
                                  <span className="mt-1 inline-flex items-center gap-1 text-[10px] font-bold text-danger">
                                    <Flame className="h-2.5 w-2.5 animate-pulse" />
                                    Live · provisional
                                  </span>
                                ) : null}
                              </div>

                              <div className="shrink-0 text-right">
                                {item.points === null ? (
                                  <span className="inline-block rounded-full border border-line bg-surface/70 px-2 py-0.5 text-[10px] font-semibold text-muted">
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