import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { BarChart3, CalendarDays, Info, Send, Trophy } from "lucide-react";
import { toast } from "sonner";
import { PageContainer } from "@/components/layout/PageContainer";
import { PageHeader } from "@/components/layout/PageHeader";
import { PredictionMatchCard, type PredictionDraft } from "@/components/predictions/PredictionMatchCard";
import { PredictionPagination, PredictionStandingsTable, SectionHeading } from "@/components/predictions/PredictionUi";
import { Button } from "@/components/ui/Button";
import { GlassCard } from "@/components/ui/GlassCard";
import { useAuth } from "@/contexts/AuthContext";
import { errorMessage, toApiError } from "@/utils/errorHandler";
import { getAllMyPredictions, getAllPredictionFixtures, getPredictionStandings, submitPrediction, submitPredictionsBulk, updatePrediction } from "@/services/predictionService";
import { getSeasons } from "@/services/seasonService";
import type { Season } from "@/types/season.types";
import type { PredictionFixture, PredictionResponse, PredictionStanding, PredictionSubmission } from "@/types/prediction.types";
import type { Pagination } from "@/types/api.types";
import { formatMatchDay, isPredictionEditable, safeReturnPath, selectPredictionMatchDay } from "@/utils/predictionRules";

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
    getSeasons().then((response) => {
      if (!active) return;
      const selected = response.data.find((season) => season.status === "active") ?? null;
      setActiveSeason(selected);
      setSelectedSeasonId(selected?._id ?? "");
      setLoadingSeasons(false);
      if (!selected) {
        setLoadingFixtures(false);
        setLoadingStandings(false);
      }
    }).catch((error: unknown) => {
      if (active) {
        setLoadError(errorMessage(error));
        setLoadingSeasons(false);
      }
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!selectedSeasonId) return;
    let active = true;
    Promise.all([
      getAllPredictionFixtures(selectedSeasonId),
      getPredictionStandings(selectedSeasonId, standingsPage, 10),
    ]).then(([fixtureRows, standingsPageResult]) => {
      if (!active) return;
      setFixtures(fixtureRows);
      setStandings(standingsPageResult.data);
      setStandingsPagination(standingsPageResult.pagination);
      setLoadingFixtures(false);
      setLoadingStandings(false);
    }).catch((error: unknown) => {
      if (active) {
        setLoadError(errorMessage(error));
        setLoadingFixtures(false);
        setLoadingStandings(false);
      }
    });
    return () => { active = false; };
  }, [selectedSeasonId, standingsPage]);

  useEffect(() => {
    if (!selectedSeasonId) return;
    let active = true;
    const refreshStandings = async () => {
      try {
        const response = await getPredictionStandings(selectedSeasonId, standingsPage, 10);
        if (!active) return;
        setStandings(response.data);
        setStandingsPagination(response.pagination);
      } catch {
        // Keep the last known leaderboard visible during a temporary refresh failure.
      }
    };
    const timer = window.setInterval(() => void refreshStandings(), 20_000);
    return () => { active = false; window.clearInterval(timer); };
  }, [selectedSeasonId, standingsPage]);

  useEffect(() => {
    if (!selectedSeasonId || !isAuthenticated || authLoading) return;
    let active = true;
    getAllMyPredictions(selectedSeasonId).then((rows) => {
      if (!active) return;
      setPredictions(rows);
      setDrafts((current) => {
        const next = { ...current };
        for (const row of rows) {
          if (!next[row.matchRef]) next[row.matchRef] = {
            home: String(row.predictedHomeScore),
            away: String(row.predictedAwayScore),
          };
        }
        return next;
      });
    }).catch((error: unknown) => {
      if (active) setLoadError(errorMessage(error));
    });
    return () => { active = false; };
  }, [selectedSeasonId, isAuthenticated, authLoading]);

  const matchDay = useMemo(() => selectPredictionMatchDay(fixtures), [fixtures]);
  const predictionByMatch = useMemo(
    () => new Map((isAuthenticated ? predictions : []).map((item) => [item.matchRef, item])),
    [predictions, isAuthenticated],
  );
  const selectedSeason = activeSeason;

  const requireLogin = () => {
    toast.info("Sign in or create an account to submit your predictions.");
    const returnTo = safeReturnPath(currentUrl) ?? "/predictions";
    void navigate({ to: "/login", search: { returnTo } });
  };

  const getSubmission = (fixture: PredictionFixture): PredictionSubmission | null => {
    const draft = drafts[fixture._id];
    if (!draft || draft.home.trim() === "" || draft.away.trim() === "") return null;
    const home = Number(draft.home);
    const away = Number(draft.away);
    if (!Number.isInteger(home) || !Number.isInteger(away) || home < 0 || away < 0 || home > 99 || away > 99) return null;
    const existing = predictionByMatch.get(fixture._id);
    if (existing && existing.predictedHomeScore === home && existing.predictedAwayScore === away) return null;
    return { matchRef: fixture._id, predictedHomeScore: home, predictedAwayScore: away };
  };

  const saveOne = async (fixture: PredictionFixture) => {
    if (!isAuthenticated) { requireLogin(); return; }
    if (user?.emailVerified !== true) {
      toast.info("Please verify your email address from your Profile page before submitting predictions.");
      void navigate({ to: "/profile" });
      return;
    }
    if (!isPredictionEditable(fixture)) return;
    const input = getSubmission(fixture);
    if (!input) {
      setSaveErrors((current) => ({ ...current, [fixture._id]: "Enter a whole-number score from 0 to 99 for both teams. Change a score before updating." }));
      return;
    }
    setSavingMatchIds((current) => [...current, fixture._id]);
    setSaveErrors((current) => ({ ...current, [fixture._id]: "" }));
    try {
      const existing = predictionByMatch.get(fixture._id);
      const response = existing
        ? await updatePrediction(existing._id, { predictedHomeScore: input.predictedHomeScore, predictedAwayScore: input.predictedAwayScore })
        : await submitPrediction(input);
      setPredictions((current) => [
        ...current.filter((item) => item.matchRef !== fixture._id),
        response.data,
      ]);
      setDrafts((current) => ({
        ...current,
        [fixture._id]: { home: String(input.predictedHomeScore), away: String(input.predictedAwayScore) },
      }));
      setSaveMessages((current) => ({ ...current, [fixture._id]: "Prediction saved successfully." }));
      toast.success(existing ? "Prediction updated." : "Prediction submitted.");
    } catch (error) {
      const apiError = toApiError(error);
      const message = apiError.errorCode === "PREDICTION_USER_NOT_VERIFIED"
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
    if (!isAuthenticated) { requireLogin(); return; }
    if (user?.emailVerified !== true) {
      toast.info("Please verify your email address from your Profile page before submitting predictions.");
      void navigate({ to: "/profile" });
      return;
    }
    const submissions = (matchDay?.fixtures ?? [])
      .filter((fixture) => isPredictionEditable(fixture))
      .map(getSubmission)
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
          if (item.status === "rejected") next[item.matchRef] = item.message ?? "This prediction could not be saved.";
          else next[item.matchRef] = "";
        }
        return next;
      });
      for (const item of successful) setSaveMessages((current) => ({ ...current, [item.matchRef]: "Prediction saved successfully." }));
      toast.success(`${response.data.created + response.data.updated} prediction(s) saved; ${rejected.length} rejected.`);
    } catch (error) {
      const apiError = toApiError(error);
      toast.error(apiError.errorCode === "PREDICTION_USER_NOT_VERIFIED"
        ? "Please verify your email address from your Profile page before submitting predictions."
        : errorMessage(error));
      if (apiError.errorCode === "PREDICTION_USER_NOT_VERIFIED") void navigate({ to: "/profile" });
    } finally {
      setBulkSaving(false);
    }
  };

  return (
    <PageContainer>
      <PageHeader
        eyebrow="CSL · Season competition"
        title="Prediction Competition"
        description="Predict every match before its individual 15-minute deadline, earn points and follow the season leaderboard."
        actions={
          <div className="flex flex-wrap gap-2">
            <Link to="/my-predictions" className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-4 py-2 text-sm font-semibold text-fg hover:border-accent"><Trophy className="h-4 w-4 text-accent" /> My predictions</Link>
            <Link to="/prediction-results" className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-4 py-2 text-sm font-semibold text-fg hover:border-accent"><BarChart3 className="h-4 w-4 text-accent" /> Prediction results</Link>
          </div>
        }
      />

      <GlassCard className="mb-6 p-4 sm:p-5">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted">Active competition</p>
        <h2 className="mt-1 font-display text-2xl text-fg">{selectedSeason?.name ?? (loadingSeasons ? "Loading active season…" : "No active season")}</h2>
        <p className="mt-1 text-sm text-muted">
          {selectedSeason
            ? `Season ${selectedSeason.seasonNumber} · ${selectedSeason.year} · Active`
            : "Predictions will be available when an administrator activates a season."}
        </p>
      </GlassCard>

      {!authLoading && !isAuthenticated ? (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-card border border-accent/30 bg-accent/5 p-4">
          <div>
            <p className="font-semibold text-fg">Ready to make your predictions?</p>
            <p className="mt-1 text-sm text-muted">You can view fixtures and standings publicly. Sign in with a verified account to submit or edit scores.</p>
          </div>
          <div className="flex gap-2">
            <Link to="/login" search={{ returnTo: safeReturnPath(currentUrl) ?? "/predictions" }}><Button size="sm">Login</Button></Link>
            <Link to="/register" search={{ returnTo: safeReturnPath(currentUrl) ?? "/predictions" }}><Button size="sm" variant="surface">Register</Button></Link>
          </div>
        </div>
      ) : null}

      {!authLoading && isAuthenticated && user?.emailVerified !== true ? (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-card border border-warning/40 bg-warning/10 p-4">
          <div>
            <p className="font-semibold text-fg">Verify your email to submit predictions</p>
            <p className="mt-1 text-sm text-muted">Only active users with a verified email address can submit or edit predictions. Verify your email address from your Profile page.</p>
          </div>
          <Link to="/profile"><Button size="sm">Go to Profile</Button></Link>
        </div>
      ) : null}

      <section className="mb-10">
        <SectionHeading title="Available match day" description="Fixtures are selected by the Asia/Kolkata match date. Closed fixtures never block later matches." />
        {loadingSeasons || loadingFixtures ? (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 3 }, (_, index) => <div key={index} className="h-[360px] animate-pulse rounded-card border border-line bg-surface/70" />)}
          </div>
        ) : loadError ? (
          <div role="alert" className="rounded-card border border-danger/30 bg-danger/5 p-4 text-sm text-danger">{loadError}</div>
        ) : matchDay ? (
          <>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex items-center gap-2 text-sm font-semibold text-fg"><CalendarDays className="h-4 w-4 text-accent" /> {formatMatchDay(matchDay.dateKey)}</div>
              {isAuthenticated && matchDay.fixtures.length > 1 ? (
                <Button type="button" size="sm" disabled={bulkSaving} onClick={() => void saveAll()}>
                  <Send className="h-4 w-4" /> {bulkSaving ? "Submitting all…" : "Submit all changed predictions"}
                </Button>
              ) : null}
            </div>
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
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
                  onDraftChange={(value) => setDrafts((current) => ({ ...current, [fixture._id]: value }))}
                  onSave={() => void saveOne(fixture)}
                  onRequireAuth={requireLogin}
                />
              ))}
            </div>
          </>
        ) : (
          <GlassCard className="px-5 py-12 text-center">
            <CalendarDays className="mx-auto h-8 w-8 text-muted" />
            <h3 className="mt-3 font-display text-2xl text-fg">{selectedSeason ? "No upcoming prediction fixtures" : "Predictions are not available yet"}</h3>
            <p className="mx-auto mt-2 max-w-lg text-sm text-muted">{selectedSeason ? "There are no remaining fixtures with an open prediction window for the active season. Check the fixtures page for completed results and the next schedule." : "There is currently no active season. The public prediction competition will become available when a season is activated."}</p>
            <Link to="/matches" className="mt-4 inline-flex text-sm font-semibold text-accent hover:underline">View season fixtures</Link>
          </GlassCard>
        )}
      </section>

      <section className="mb-8">
        <SectionHeading title="Season prediction standings" description="Live points are provisional, refresh automatically and may change until Full Time." />
        <GlassCard className="p-4 sm:p-5">
          <div className="mb-4 flex flex-wrap items-start gap-2 rounded-control border border-line bg-surface/60 p-3">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
            <p className="text-xs leading-5 text-muted">Scoring per match: <strong className="text-fg">5</strong> exact score · <strong className="text-fg">2</strong> one team score · <strong className="text-fg">3</strong> correct result · <strong className="text-fg">2</strong> correct goal difference. Maximum 10 points.</p>
          </div>
          <PredictionStandingsTable rows={standings} loading={loadingStandings} />
          <PredictionPagination pagination={standingsPagination} onPageChange={setStandingsPage} />
        </GlassCard>
      </section>
    </PageContainer>
  );
}
