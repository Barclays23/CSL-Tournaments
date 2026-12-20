import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { Activity, CalendarDays, ShieldAlert } from "lucide-react";
import { PageContainer } from "@/components/layout/PageContainer";
import { PageHeader } from "@/components/layout/PageHeader";
import { PredictionPagination, PredictionTeam, ProfileAvatar, SectionHeading } from "@/components/predictions/PredictionUi";
import { GlassCard } from "@/components/ui/GlassCard";
import { getAllPredictionFixtures, getMatchPredictionResults } from "@/services/predictionService";
import { getSeasons } from "@/services/seasonService";
import { getDefaultSeason } from "@/utils/defaultSeason";
import { errorMessage, toApiError } from "@/utils/errorHandler";
import { formatPredictionDateTime } from "@/utils/predictionRules";
import type { Season } from "@/types/season.types";
import type { PredictionFixture, PredictionMatchResults } from "@/types/prediction.types";
import type { Pagination } from "@/types/api.types";
import { Route } from "@/routes/prediction-results";

const MATCHES_PER_PAGE = 8;

export function PredictionResultsPage() {
  const { seasonId: requestedSeasonId, matchId: requestedMatchId } = Route.useSearch();
  const navigate = useNavigate();
  const initialRequestedMatchId = useRef(requestedMatchId);
  const [seasons, setSeasons] = useState<Season[]>([]);
  const [seasonId, setSeasonId] = useState(requestedSeasonId ?? "");
  const [fixtures, setFixtures] = useState<PredictionFixture[]>([]);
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
    getSeasons().then((response) => {
      if (!active) return;
      setSeasons(response.data);
      const defaultSeason = getDefaultSeason(response.data)?._id ?? "";
      const selectedSeasonId = requestedSeasonId && response.data.some((item) => item._id === requestedSeasonId) ? requestedSeasonId : defaultSeason;
      setSeasonId(selectedSeasonId);
      if (!selectedSeasonId) setMatchLoading(false);
    }).catch((cause: unknown) => { if (active) setError(errorMessage(cause)); });
    return () => { active = false; };
  }, [requestedSeasonId]);

  useEffect(() => {
    if (!seasonId) return;
    let active = true;
    getAllPredictionFixtures(seasonId).then((rows) => {
      if (!active) return;
      const visible = rows.filter((item) =>
        (item.status === "live" || item.status === "completed")
        && Date.now() >= new Date(item.predictionDeadlineAt).getTime(),
      ).sort((a, b) => new Date(b.kickoffAt).getTime() - new Date(a.kickoffAt).getTime());
      setFixtures(visible);
      setMatchLoading(false);
      const preferredMatchId = initialRequestedMatchId.current;
      const nextMatchId = preferredMatchId && visible.some((item) => item._id === preferredMatchId)
        ? preferredMatchId
        : visible[0]?._id ?? "";
      setSelectedMatchId(nextMatchId);
      setResults(null);
      setResultError("");
      setResultLoading(Boolean(nextMatchId));
    }).catch((cause: unknown) => {
      if (active) { setError(errorMessage(cause)); setMatchLoading(false); }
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
        const visible = rows.filter((item) =>
          (item.status === "live" || item.status === "completed")
          && Date.now() >= new Date(item.predictionDeadlineAt).getTime(),
        ).sort((a, b) => new Date(b.kickoffAt).getTime() - new Date(a.kickoffAt).getTime());
        setFixtures(visible);
        setSelectedMatchId((current) =>
          current && visible.some((item) => item._id === current) ? current : visible[0]?._id ?? "",
        );
      } catch {
        // Keep the current fixture list visible while the live list is temporarily unavailable.
      }
    };
    const timer = window.setInterval(() => void refreshFixtures(), 20_000);
    return () => { active = false; window.clearInterval(timer); };
  }, [seasonId]);

  useEffect(() => {
    if (!selectedMatchId) return;
    setResultLoading(true);
    let active = true;
    let refreshTimer: number | undefined;

    const loadResults = async () => {
      try {
        const response = await getMatchPredictionResults(selectedMatchId, userPage, 10);
        if (!active) return;
        setResults(response.data);
        setResultError("");
        setFixtures((current) => current.map((fixture) =>
          fixture._id === selectedMatchId ? { ...fixture, status: response.data.match.status } : fixture,
        ));
        setResultLoading(false);

        if (response.data.match.status === "live") {
          refreshTimer = window.setTimeout(() => void loadResults(), 20_000);
        }
      } catch (cause) {
        if (!active) return;
        const apiError = toApiError(cause);
        setResultError(apiError.errorCode === "PREDICTION_RESULTS_NOT_AVAILABLE"
          ? "Predictions for this match are private until the 15-minute deadline has passed."
          : errorMessage(cause));
        setResultLoading(false);
      }
    };

    void loadResults();
    return () => {
      active = false;
      if (refreshTimer !== undefined) window.clearTimeout(refreshTimer);
    };
  }, [selectedMatchId, userPage]);

  const matchPagination = useMemo<Pagination>(() => ({
    page: matchPage,
    limit: MATCHES_PER_PAGE,
    total: fixtures.length,
    totalPages: Math.ceil(fixtures.length / MATCHES_PER_PAGE),
  }), [matchPage, fixtures.length]);
  const visibleFixtures = fixtures.slice((matchPage - 1) * MATCHES_PER_PAGE, matchPage * MATCHES_PER_PAGE);
  const selectedSeason = seasons.find((item) => item._id === seasonId);
  const actualScore = results?.actualScore ?? null;
  const scoreLabel = actualScore?.source === "live_match" ? "Live score"
    : actualScore?.source === "official_result" ? "Official result"
      : actualScore ? "Final match score" : "Awaiting official result";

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
      <PageHeader eyebrow="Competition insights" title="Prediction Results" description="See each participant's provisional live points and final points after the match is completed." actions={<Link to="/predictions" className="text-sm font-semibold text-accent hover:underline">Prediction competition</Link>} />
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div><p className="text-xs font-semibold uppercase tracking-wide text-muted">Season</p><p className="mt-1 font-display text-xl text-fg">{selectedSeason?.name ?? "Loading season…"}</p></div>
        <label className="grid min-w-48 gap-1 text-xs font-semibold text-muted">
          Select season
          <select value={seasonId} onChange={(event) => {
            initialRequestedMatchId.current = undefined;
            setMatchLoading(true); setError(""); setFixtures([]);
            setResults(null); setResultError(""); setResultLoading(false);
            setSeasonId(event.target.value); setMatchPage(1); setUserPage(1); setSelectedMatchId("");
            void navigate({ to: "/prediction-results", search: event.target.value ? { seasonId: event.target.value } : {} });
          }} className="min-h-11 rounded-control border border-line bg-surface px-3 text-sm font-medium text-fg outline-none focus:border-accent">
            {seasons.map((season) => <option key={season._id} value={season._id}>{season.name}</option>)}
          </select>
        </label>
      </div>

      {error ? <div role="alert" className="mb-5 rounded-card border border-danger/30 bg-danger/5 p-4 text-sm text-danger">{error}</div> : null}
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(260px,0.75fr)_minmax(0,1.7fr)]">
        <section>
          <SectionHeading title="Live & completed" description="Only matches whose prediction window is closed appear here." />
          <GlassCard className="p-3 sm:p-4">
            {matchLoading ? (
              <div className="grid gap-2">{Array.from({ length: 5 }, (_, index) => <div key={index} className="h-20 animate-pulse rounded-control bg-surface" />)}</div>
            ) : fixtures.length === 0 ? (
              <div className="px-3 py-10 text-center"><CalendarDays className="mx-auto h-7 w-7 text-muted" /><p className="mt-3 text-sm font-semibold text-fg">No live or completed prediction matches</p><p className="mt-1 text-xs text-muted">Matches will appear after their individual prediction deadlines.</p></div>
            ) : (
              <div className="grid gap-2">
                {visibleFixtures.map((fixture) => (
                  <button key={fixture._id} type="button" onClick={() => selectMatch(fixture)} className={`w-full rounded-control border p-3 text-left transition-colors ${selectedMatchId === fixture._id ? "border-accent bg-accent/10" : "border-line bg-surface/60 hover:border-accent/40"}`}>
                    <div className="mb-2 flex items-center justify-between gap-2"><span className="text-xs font-semibold text-accent">Match #{fixture.matchNumber}</span><span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${fixture.status === "live" ? "bg-danger/10 text-danger" : "bg-success/10 text-success"}`}>{fixture.status === "live" ? "Live" : "Completed"}</span></div>
                    <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
                      <div className="min-w-0"><PredictionTeam name={fixture.homeTeam.name} logo={fixture.homeTeam.logo} /></div>
                      <span className="text-[10px] font-semibold text-muted">VS</span>
                      <div className="min-w-0"><PredictionTeam name={fixture.awayTeam.name} logo={fixture.awayTeam.logo} /></div>
                    </div>
                    <p className="mt-2 text-[10px] text-muted">{formatPredictionDateTime(fixture.kickoffAt)}</p>
                  </button>
                ))}
              </div>
            )}
            <PredictionPagination pagination={matchPagination} onPageChange={setMatchPage} />
          </GlassCard>
        </section>

        <section className="min-w-0">
          <SectionHeading title="Match predictions" description={results ? `Match #${results.match.matchNumber} · ${results.match.homeTeam.name} vs ${results.match.awayTeam.name}` : "Select a live or completed match to view submissions."} />
          <GlassCard className="min-w-0 p-4 sm:p-5">
            {resultLoading ? (
              <div className="grid gap-3">{Array.from({ length: 5 }, (_, index) => <div key={index} className="h-14 animate-pulse rounded-control bg-surface" />)}</div>
            ) : resultError ? (
              <div className="rounded-control border border-line bg-surface/60 px-4 py-8 text-center"><ShieldAlert className="mx-auto h-7 w-7 text-muted" /><p role="alert" className="mt-3 text-sm text-muted">{resultError}</p></div>
            ) : !results ? (
              <div className="py-10 text-center text-sm text-muted">Choose a match from the listing to view its prediction results.</div>
            ) : (
              <>
                <div className="rounded-card border border-line bg-surface/70 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-xs font-semibold uppercase tracking-wide text-accent">Match #{results.match.matchNumber}</span><span className="text-xs text-muted">{formatPredictionDateTime(results.match.kickoffAt)}</span></div>
                  <div className="mt-4 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3">
                    <div className="flex min-w-0 flex-col items-center gap-2 text-center"><PredictionTeam name={results.match.homeTeam.name} logo={results.match.homeTeam.logo} /></div>
                    <div className="text-center"><p className="font-display text-3xl text-fg">{actualScore ? `${actualScore.homeScore}–${actualScore.awayScore}` : "—"}</p><p className="text-[10px] text-muted">{scoreLabel}</p></div>
                    <div className="flex min-w-0 flex-col items-center gap-2 text-center"><PredictionTeam name={results.match.awayTeam.name} logo={results.match.awayTeam.logo} /></div>
                  </div>
                  <p className="mt-3 flex items-center justify-center gap-1 text-[10px] text-muted"><Activity className="h-3 w-3" /> {actualScore?.source === "live_match" ? "Provisional points use the current on-field score and may change until Full Time." : actualScore ? "Final points use the completed match score or declared Official Result. Shootout kicks are excluded." : "Points are pending until a valid live or final match score is available."}</p>
                </div>
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2"><h3 className="font-display text-xl text-fg">Participant predictions</h3><span className="text-xs text-muted">{results.pagination.total} submissions</span></div>
                {results.items.length === 0 ? (
                  <div className="py-8 text-center text-sm text-muted">No users submitted a prediction for this fixture.</div>
                ) : (
                  <>
                    <div className="mt-3 hidden overflow-x-auto md:block">
                      <table className="w-full min-w-[690px] text-left text-xs">
                        <thead className="bg-surface uppercase tracking-wide text-muted"><tr><th className="px-2 py-3">Participant</th><th className="px-2 py-3">Predicted</th><th className="px-2 py-3">Actual</th><th className="px-2 py-3 text-center">Exact</th><th className="px-2 py-3 text-center">One</th><th className="px-2 py-3 text-center">Result</th><th className="px-2 py-3 text-center">GD</th><th className="px-2 py-3 text-right">Points</th></tr></thead>
                        <tbody>
                          {results.items.map((item) => (
                            <tr key={item.user._id} className="border-t border-line">
                              <td className="px-2 py-3"><div className="flex items-center gap-2"><ProfileAvatar profilePic={item.user.profilePic} name={item.user.name} /><span className="font-semibold text-fg">{item.user.name}</span></div></td>
                              <td className="px-2 py-3 font-display text-lg font-bold text-fg">{item.predictedHomeScore}–{item.predictedAwayScore}</td>
                              <td className="px-2 py-3 text-fg">{actualScore ? `${actualScore.homeScore}–${actualScore.awayScore}` : "Pending"}</td>
                              <td className="px-2 py-3 text-center">{item.scoreBreakdown?.exactScorePoints ?? "—"}</td>
                              <td className="px-2 py-3 text-center">{item.scoreBreakdown?.oneTeamScorePoints ?? "—"}</td>
                              <td className="px-2 py-3 text-center">{item.scoreBreakdown?.matchResultPoints ?? "—"}</td>
                              <td className="px-2 py-3 text-center">{item.scoreBreakdown?.goalDifferencePoints ?? "—"}</td>
                              <td className="px-2 py-3 text-right font-bold text-accent">{item.points ?? "Pending"}{actualScore?.source === "live_match" ? <span className="ml-1 text-[10px] text-danger">Live</span> : null}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <div className="mt-3 grid gap-2 md:hidden">
                      {results.items.map((item) => (
                        <article key={item.user._id} className="rounded-control border border-line bg-surface/50 p-3">
                          <div className="flex items-center gap-2"><ProfileAvatar profilePic={item.user.profilePic} name={item.user.name} /><div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold text-fg">{item.user.name}</p><p className="text-xs text-muted">Predicted {item.predictedHomeScore}–{item.predictedAwayScore}</p></div><span className="font-display text-xl text-accent">{item.points ?? "—"}</span>{actualScore?.source === "live_match" ? <span className="text-[10px] font-semibold text-danger">Live</span> : null}</div>
                          <div className="mt-3 grid grid-cols-5 gap-1 border-t border-line pt-3 text-center">
                            {[
                              ["Actual", actualScore ? `${actualScore.homeScore}–${actualScore.awayScore}` : "Pending"],
                              ["Exact", item.scoreBreakdown?.exactScorePoints ?? "—"],
                              ["One", item.scoreBreakdown?.oneTeamScorePoints ?? "—"],
                              ["Result", item.scoreBreakdown?.matchResultPoints ?? "—"],
                              ["GD", item.scoreBreakdown?.goalDifferencePoints ?? "—"],
                            ].map(([label, value]) => <div key={String(label)}><p className="text-[10px] text-muted">{label}</p><p className="text-xs font-semibold text-fg">{value}</p></div>)}
                          </div>
                          {item.points === null ? <p className="mt-2 text-xs text-muted">Points are pending a valid match score.</p> : actualScore?.source === "live_match" ? <p className="mt-2 text-xs text-muted">Live points are provisional and may change.</p> : null}
                        </article>
                      ))}
                    </div>
                    <PredictionPagination pagination={results.pagination} onPageChange={(page) => { setResultLoading(true); setResultError(""); setUserPage(page); }} />
                  </>
                )}
              </>
            )}
          </GlassCard>
        </section>
      </div>
    </PageContainer>
  );
}
