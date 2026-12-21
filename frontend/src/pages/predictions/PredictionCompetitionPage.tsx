import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import {
  ArrowUpRight,
  BarChart3,
  CalendarDays,
  Clock3,
  MailWarning,
  Send,
  Sparkles,
  Trophy,
} from "lucide-react";
import { toast } from "sonner";
import { PageContainer } from "@/components/layout/PageContainer";
import { PredictionMatchCard, type PredictionDraft } from "@/components/predictions/PredictionMatchCard";
import { PredictionPagination, PredictionStandingsTable, SectionHeading } from "@/components/predictions/PredictionUi";
import { Button } from "@/components/ui/Button";
import { useAuth } from "@/contexts/AuthContext";
import { errorMessage, toApiError } from "@/utils/errorHandler";
import {
  getAllMyPredictions,
  getAllPredictionFixtures,
  getPredictionStandings,
  submitPrediction,
  submitPredictionsBulk,
  updatePrediction,
} from "@/services/predictionService";
import { getSeasons } from "@/services/seasonService";
import type { Season } from "@/types/season.types";
import type {
  PredictionFixture,
  PredictionResponse,
  PredictionStanding,
  PredictionSubmission,
} from "@/types/prediction.types";
import type { Pagination } from "@/types/api.types";
import {
  formatMatchDay,
  isPredictionEditable,
  safeReturnPath,
  selectPredictionMatchDay,
} from "@/utils/predictionRules";

interface ScoringRule {
  readonly label: string;
  readonly pts: string;
  readonly accent: string;
}

const SCORING_RULES: readonly ScoringRule[] = [
  { label: "Exact score", pts: "+5", accent: "text-gold" },
  { label: "Result", pts: "+3", accent: "text-success" },
  { label: "Goal diff", pts: "+2", accent: "text-info" },
  { label: "1 Team score", pts: "+2", accent: "text-accent" },
];

function buildSubmission(
  fixture: PredictionFixture,
  draft: PredictionDraft | undefined,
  existing: PredictionResponse | undefined,
): PredictionSubmission | null {
  if (!draft || draft.home.trim() === "" || draft.away.trim() === "") return null;
  const home = Number(draft.home);
  const away = Number(draft.away);
  if (!Number.isInteger(home) || !Number.isInteger(away) || home < 0 || away < 0 || home > 99 || away > 99) {
    return null;
  }
  if (existing && existing.predictedHomeScore === home && existing.predictedAwayScore === away) {
    return null;
  }
  return { matchRef: fixture._id, predictedHomeScore: home, predictedAwayScore: away };
}

export function PredictionCompetitionPage() {
  const { isAuthenticated, isLoading: authLoading, user } = useAuth();
  const navigate = useNavigate();
  const currentUrl = useRouterState({ select: (state) => state.location.href });

  const [activeSeason, setActiveSeason] = useState<Season | null>(null);
  const [selectedSeasonId, setSelectedSeasonId] = useState("");
  const [fixtures, setFixtures] = useState<PredictionFixture[]>([]);
  const [predictions, setPredictions] = useState<PredictionResponse[]>([]);
  const [drafts, setDrafts] = useState<Record<string, PredictionDraft>>({});
  const [standings, setStandings] = useState<PredictionStanding[]>([]);
  const [standingsPagination, setStandingsPagination] = useState<Pagination | null>(null);
  const [standingsPage, setStandingsPage] = useState(1);

  const [loadingSeasons, setLoadingSeasons] = useState(true);
  const [loadingFixtures, setLoadingFixtures] = useState(true);
  const [loadingStandings, setLoadingStandings] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [savingMatchIds, setSavingMatchIds] = useState<string[]>([]);
  const [bulkSaving, setBulkSaving] = useState(false);
  const [saveMessages, setSaveMessages] = useState<Record<string, string>>({});
  const [saveErrors, setSaveErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    let active = true;
    getSeasons()
      .then((response) => {
        if (!active) return;
        const selected = response.data.find((season) => season.status === "active") ?? null;
        setActiveSeason(selected);
        setSelectedSeasonId(selected?._id ?? "");
        setLoadingSeasons(false);
        if (!selected) {
          setLoadingFixtures(false);
          setLoadingStandings(false);
        }
      })
      .catch((error: unknown) => {
        if (!active) return;
        setLoadError(errorMessage(error));
        setLoadingSeasons(false);
        setLoadingFixtures(false);
        setLoadingStandings(false);
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!selectedSeasonId) return;
    let active = true;
    getAllPredictionFixtures(selectedSeasonId)
      .then((rows) => {
        if (!active) return;
        setFixtures(rows);
        setLoadingFixtures(false);
      })
      .catch((error: unknown) => {
        if (!active) return;
        setLoadError(errorMessage(error));
        setLoadingFixtures(false);
      });
    return () => { active = false; };
  }, [selectedSeasonId]);

  useEffect(() => {
    if (!selectedSeasonId) return;
    let active = true;

    const loadStandings = async (silent: boolean) => {
      try {
        const res = await getPredictionStandings(selectedSeasonId, standingsPage, 10);
        if (!active) return;
        setStandings(res.data);
        setStandingsPagination(res.pagination);
        if (!silent) setLoadingStandings(false);
      } catch (error: unknown) {
        if (!active || silent) return;
        setLoadError(errorMessage(error));
        setLoadingStandings(false);
      }
    };

    void loadStandings(false);
    const timer = window.setInterval(() => void loadStandings(true), 20_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [selectedSeasonId, standingsPage]);

  useEffect(() => {
    if (!selectedSeasonId || !isAuthenticated || authLoading) return;
    let active = true;
    getAllMyPredictions(selectedSeasonId)
      .then((rows) => {
        if (!active) return;
        setPredictions(rows);
        setDrafts((current) => {
          const next = { ...current };
          for (const row of rows) {
            if (!next[row.matchRef]) {
              next[row.matchRef] = {
                home: String(row.predictedHomeScore),
                away: String(row.predictedAwayScore),
              };
            }
          }
          return next;
        });
      })
      .catch((error: unknown) => {
        if (active) setLoadError(errorMessage(error));
      });
    return () => { active = false; };
  }, [selectedSeasonId, isAuthenticated, authLoading]);

  const matchDay = useMemo(() => selectPredictionMatchDay(fixtures), [fixtures]);
  const predictionByMatch = useMemo(
    () => new Map((isAuthenticated ? predictions : []).map((item) => [item.matchRef, item])),
    [predictions, isAuthenticated],
  );

  const dayStats = useMemo(() => {
    const list = matchDay?.fixtures ?? [];
    let saved = 0;
    let pending = 0;
    for (const fixture of list) {
      const existing = predictionByMatch.get(fixture._id);
      if (existing) saved += 1;
      if (isPredictionEditable(fixture) && buildSubmission(fixture, drafts[fixture._id], existing)) {
        pending += 1;
      }
    }
    const pct = list.length > 0 ? Math.round((saved / list.length) * 100) : 0;
    return { total: list.length, saved, pending, pct };
  }, [matchDay, predictionByMatch, drafts]);

  const returnTo = safeReturnPath(currentUrl) ?? "/predictions";

  const requireLogin = () => {
    toast.info("Sign in or create an account to submit your predictions.");
    void navigate({ to: "/login", search: { returnTo } });
  };

  const ensureVerified = (): boolean => {
    if (!isAuthenticated) {
      requireLogin();
      return false;
    }
    if (user?.emailVerified !== true) {
      toast.info("Please verify your email address from your Profile page before submitting predictions.");
      void navigate({ to: "/profile" });
      return false;
    }
    return true;
  };

  const saveOne = async (fixture: PredictionFixture) => {
    if (!ensureVerified() || !isPredictionEditable(fixture)) return;

    const existing = predictionByMatch.get(fixture._id);
    const input = buildSubmission(fixture, drafts[fixture._id], existing);
    if (!input) {
      setSaveErrors((current) => ({
        ...current,
        [fixture._id]: "Enter a whole-number score from 0 to 99 for both teams. Change a score before updating.",
      }));
      return;
    }

    setSavingMatchIds((current) => [...current, fixture._id]);
    setSaveErrors((current) => ({ ...current, [fixture._id]: "" }));
    try {
      const response = existing
        ? await updatePrediction(existing._id, {
            predictedHomeScore: input.predictedHomeScore,
            predictedAwayScore: input.predictedAwayScore,
          })
        : await submitPrediction(input);

      setPredictions((current) => [...current.filter((item) => item.matchRef !== fixture._id), response.data]);
      setDrafts((current) => ({
        ...current,
        [fixture._id]: { home: String(input.predictedHomeScore), away: String(input.predictedAwayScore) },
      }));
      setSaveMessages((current) => ({ ...current, [fixture._id]: "Prediction saved." }));
      toast.success(existing ? "Prediction updated." : "Prediction submitted.");
    } catch (error) {
      const apiError = toApiError(error);
      const message =
        apiError.errorCode === "PREDICTION_USER_NOT_VERIFIED"
          ? "Please verify your email address from your Profile page before submitting predictions."
          : errorMessage(error);
      setSaveErrors((current) => ({ ...current, [fixture._id]: message }));
      toast.error(message);
      if (apiError.errorCode === "PREDICTION_USER_NOT_VERIFIED") void navigate({ to: "/profile" });
    } finally {
      setSavingMatchIds((current) => current.filter((id) => id !== fixture._id));
    }
  };

  const saveAll = async () => {
    if (!ensureVerified()) return;

    const submissions = (matchDay?.fixtures ?? [])
      .filter((fixture) => isPredictionEditable(fixture))
      .map((fixture) => buildSubmission(fixture, drafts[fixture._id], predictionByMatch.get(fixture._id)))
      .filter((item): item is PredictionSubmission => item !== null);

    if (submissions.length === 0) {
      toast.info("Enter or change at least one open match prediction first.");
      return;
    }

    setBulkSaving(true);
    try {
      const response = await submitPredictionsBulk(submissions);
      const successful = response.data.results.filter((item) => item.prediction);
      setPredictions((current) => {
        const next = new Map(current.map((item) => [item.matchRef, item]));
        for (const item of successful) if (item.prediction) next.set(item.matchRef, item.prediction);
        return [...next.values()];
      });
      const rejected = response.data.results.filter((item) => item.status === "rejected");
      setSaveErrors((current) => {
        const next = { ...current };
        for (const item of response.data.results) {
          next[item.matchRef] = item.status === "rejected" ? (item.message ?? "This prediction could not be saved.") : "";
        }
        return next;
      });
      setSaveMessages((current) => {
        const next = { ...current };
        for (const item of successful) next[item.matchRef] = "Prediction saved.";
        return next;
      });
      toast.success(`${response.data.created + response.data.updated} prediction(s) saved; ${rejected.length} rejected.`);
    } catch (error) {
      const apiError = toApiError(error);
      toast.error(
        apiError.errorCode === "PREDICTION_USER_NOT_VERIFIED"
          ? "Please verify your email address from your Profile page before submitting predictions."
          : errorMessage(error),
      );
      if (apiError.errorCode === "PREDICTION_USER_NOT_VERIFIED") void navigate({ to: "/profile" });
    } finally {
      setBulkSaving(false);
    }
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
                <span className={`h-1.5 w-1.5 rounded-full ${activeSeason ? "animate-pulse bg-success" : "bg-muted"}`} />
                {activeSeason
                  ? `Season ${activeSeason.seasonNumber} · ${activeSeason.year}`
                  : loadingSeasons
                    ? "Loading season"
                    : "Off-season"}
              </span>

              <h1 className="mt-3 font-display text-3xl tracking-tight text-fg sm:text-5xl">
                {activeSeason?.name ?? "Prediction Competition"}
              </h1>
              <p className="mt-2 text-sm leading-relaxed text-muted sm:text-base">
                Call every scoreline before kickoff, earn bonus points for exact scores, and track live standings across the season.
              </p>
            </div>

            <div className="flex flex-wrap gap-2.5">
              <Link
                to="/my-predictions"
                className="group inline-flex items-center gap-2 rounded-2xl border border-line bg-gold/55 px-4 py-2.5 text-sm font-bold text-fg backdrop-blur-md transition hover:border-accent/60 hover:bg-surface"
              >
                <Trophy className="h-4 w-4 text-gold" />
                My predictions
                <ArrowUpRight className="h-3.5 w-3.5 text-muted transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
              </Link>
              <Link
                to="/prediction-results"
                className="group inline-flex items-center gap-2 rounded-2xl border border-line bg-accent/55 px-4 py-2.5 text-sm font-bold text-fg backdrop-blur-md transition hover:border-info/60 hover:bg-surface"
              >
                <BarChart3 className="h-4 w-4 text-info" />
                Results
                <ArrowUpRight className="h-3.5 w-3.5 text-muted transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
              </Link>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-line/60 pt-4">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs">
              {SCORING_RULES.map((rule) => (
                <span key={rule.label} className="inline-flex items-center gap-1.5">
                  <strong className={`font-display text-sm tabular ${rule.accent}`}>{rule.pts}</strong>
                  <span className="text-muted">{rule.label}</span>
                </span>
              ))}
            </div>
            <span className="rounded-full border border-gold/30 bg-gold/10 px-3 py-1 text-[11px] font-bold text-gold tabular">
              Up to 10 pts / match
            </span>
          </div>
        </div>

        {/* Bottom Deadline Bar */}
        <div className="relative flex flex-wrap items-center justify-between gap-2 border-t border-gold/25 bg-linear-to-r from-gold/15 via-gold/6 to-transparent px-5 py-3 sm:px-8">
          <div className="flex items-center gap-2.5 text-xs sm:text-sm">
            <Clock3 className="h-4 w-4 shrink-0 text-gold" aria-hidden="true" />
            <p className="text-muted">
              Predictions lock <strong className="font-bold text-gold">15 minutes before kickoff</strong> for each match.
            </p>
          </div>
          <span className="text-[11px] font-semibold text-fg/80">
            Edit &amp; update freely until deadline
          </span>
        </div>
      </section>

      {/* Auth / Verification Banners */}
      {!authLoading && !isAuthenticated ? (
        <div className="mb-7 flex flex-col gap-3 rounded-3xl border border-accent/35 bg-linear-to-r from-accent/12 via-surface/80 to-surface/70 p-4 backdrop-blur-md sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-accent/20 text-accent">
              <Sparkles className="h-5 w-5" />
            </span>
            <div>
              <p className="text-sm font-bold text-fg">Join the prediction league</p>
              <p className="text-xs text-muted">Sign in with a verified account to submit and edit your match scores.</p>
            </div>
          </div>
          <div className="flex shrink-0 gap-2">
            <Link to="/login" search={{ returnTo }} className="flex-1 sm:flex-none">
              <Button size="sm" className="w-full sm:w-auto">Login</Button>
            </Link>
            <Link to="/register" search={{ returnTo }} className="flex-1 sm:flex-none">
              <Button size="sm" variant="surface" className="w-full sm:w-auto">Register</Button>
            </Link>
          </div>
        </div>
      ) : null}

      {!authLoading && isAuthenticated && user?.emailVerified !== true ? (
        <div className="mb-7 flex flex-col gap-3 rounded-3xl border border-warning/40 bg-warning/10 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-warning/20 text-warning">
              <MailWarning className="h-5 w-5" />
            </span>
            <div>
              <p className="text-sm font-bold text-fg">Verify your email to start predicting</p>
              <p className="text-xs text-muted">Verified email is required to lock or edit match predictions.</p>
            </div>
          </div>
          <Link to="/profile" className="shrink-0">
            <Button size="sm" className="w-full sm:w-auto">Verify in Profile</Button>
          </Link>
        </div>
      ) : null}

      {/* Matchday Predictions — Unified Fixture Sheet */}
      <section className="mb-12">
        <SectionHeading
          title="Matchday predictions"
          description="Grouped by Asia/Kolkata match date. Locked fixtures never block later kickoffs."
        />

        {loadingSeasons || loadingFixtures ? (
          <div className="overflow-hidden rounded-3xl border border-line bg-glass-strong/90 shadow-glass">
            <div className="divide-y divide-line/50">
              {Array.from({ length: 4 }, (_, i) => (
                <div key={i} className="h-24 animate-pulse bg-surface/40" />
              ))}
            </div>
          </div>
        ) : loadError ? (
          <div role="alert" className="rounded-3xl border border-danger/35 bg-danger/10 p-5 text-sm text-danger">
            {loadError}
          </div>
        ) : matchDay ? (
          <>
            <div className="overflow-hidden rounded-3xl border border-line bg-glass-strong/90 shadow-glass backdrop-blur-xl">
              {/* Unified Matchday Header Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line/70 bg-linear-to-r from-primary/22 via-surface/80 to-surface/50 px-4 py-4 sm:px-6">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-accent/30 bg-accent/15 text-accent">
                    <CalendarDays className="h-4.5 w-4.5" />
                  </span>
                  <div>
                    <p className="font-display text-base tracking-wide text-fg sm:text-lg">
                      {formatMatchDay(matchDay.dateKey)}
                    </p>
                    <p className="text-xs font-medium text-muted tabular">
                      {dayStats.total} {dayStats.total === 1 ? "match" : "matches"} scheduled
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  {isAuthenticated ? (
                    <div className="flex items-center gap-2.5 rounded-full border border-line/80 bg-bg/55 px-3 py-1.5">
                      <div className="h-2 w-20 overflow-hidden rounded-full bg-surface">
                        <div
                          className="h-full rounded-full bg-accent transition-all duration-300"
                          style={{ width: `${dayStats.pct}%` }}
                        />
                      </div>
                      <span className="text-xs font-bold text-fg tabular">
                        {dayStats.saved}/{dayStats.total} saved
                      </span>
                    </div>
                  ) : null}

                  {isAuthenticated && matchDay.fixtures.length > 1 ? (
                    <Button
                      type="button"
                      size="sm"
                      disabled={bulkSaving || dayStats.pending === 0}
                      onClick={() => void saveAll()}
                    >
                      <Send className="h-3.5 w-3.5" />
                      {bulkSaving
                        ? "Saving…"
                        : dayStats.pending > 0
                          ? `Submit all (${dayStats.pending})`
                          : dayStats.saved === dayStats.total && dayStats.total > 0
                            ? "All saved"
                            : "Submit all"}
                    </Button>
                  ) : null}
                </div>
              </div>

              {/* Fixture Rows */}
              <div className="divide-y divide-line/55">
                {matchDay.fixtures.map((fixture) => (
                  <PredictionMatchCard
                    key={fixture._id}
                    fixture={fixture}
                    prediction={predictionByMatch.get(fixture._id) ?? null}
                    draft={drafts[fixture._id] ?? { home: "", away: "" }}
                    authenticated={isAuthenticated}
                    saving={bulkSaving || savingMatchIds.includes(fixture._id)}
                    savedMessage={saveMessages[fixture._id]}
                    errorMessage={saveErrors[fixture._id]}
                    onDraftChange={(value) => {
                      setDrafts((current) => ({ ...current, [fixture._id]: value }));
                      setSaveMessages((current) => (current[fixture._id] ? { ...current, [fixture._id]: "" } : current));
                    }}
                    onSave={() => void saveOne(fixture)}
                    onRequireAuth={requireLogin}
                  />
                ))}
              </div>
            </div>

            {/* Floating Quick-Save Dock when user has multiple unsaved scores */}
            {isAuthenticated && dayStats.pending > 1 ? (
              <div className="sticky bottom-4 z-30 mt-5 flex justify-center">
                <div className="flex w-full max-w-sm items-center justify-between gap-3 rounded-full border border-gold/50 bg-glass-strong/95 py-2 pr-2 pl-4 shadow-[0_20px_50px_-10px_rgba(0,0,0,0.55)] backdrop-blur-xl">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-gold" />
                    <span className="truncate text-xs font-bold text-fg tabular">
                      {dayStats.pending} unsaved predictions
                    </span>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    disabled={bulkSaving}
                    onClick={() => void saveAll()}
                    className="shrink-0 rounded-full"
                  >
                    <Send className="h-3.5 w-3.5" />
                    {bulkSaving ? "Saving…" : "Submit all"}
                  </Button>
                </div>
              </div>
            ) : null}
          </>
        ) : (
          <div className="rounded-3xl border border-dashed border-line bg-surface/40 px-6 py-14 text-center backdrop-blur-md">
            <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-info/15 text-info">
              <CalendarDays className="h-7 w-7" />
            </span>
            <h3 className="mt-4 font-display text-2xl text-fg">
              {activeSeason ? "No open prediction matches" : "Predictions are not open yet"}
            </h3>
            <p className="mx-auto mt-2 max-w-md text-sm text-muted">
              {activeSeason
                ? "All upcoming fixtures for this matchday have closed or finished. Check the fixtures schedule for what’s next."
                : "There is currently no active season. Check back once the next edition kicks off."}
            </p>
            <Link
              to="/matches"
              className="mt-5 inline-flex items-center gap-1.5 rounded-full border border-accent/40 bg-accent/10 px-4 py-2 text-xs font-bold text-accent transition hover:bg-accent/20"
            >
              View season fixtures <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        )}
      </section>

      {/* Season Leaderboard — Clean Broadcast Table */}
      <section className="mb-10">
        <SectionHeading
          title="Season leaderboard"
          description="Auto-refreshes every 20 seconds. Live points remain provisional until Full Time."
          action={
            standingsPagination ? (
              <span className="rounded-full border border-line bg-surface/80 px-3 py-1 text-xs font-semibold text-muted tabular">
                {standingsPagination.total} ranked
              </span>
            ) : null
          }
        />

        <div className="overflow-hidden rounded-3xl border border-line bg-glass-strong/90 shadow-glass backdrop-blur-xl">
          <PredictionStandingsTable rows={standings} loading={loadingStandings} />
          <PredictionPagination
            pagination={standingsPagination}
            onPageChange={(page) => {
              setLoadingStandings(true);
              setStandingsPage(page);
            }}
          />
        </div>
      </section>
    </PageContainer>
  );
}