import { useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { BarChart3, CalendarDays, Trophy } from "lucide-react";
import { PageContainer } from "@/components/layout/PageContainer";
import { PageHeader } from "@/components/layout/PageHeader";
import { SectionHeading } from "@/components/predictions/PredictionUi";
import { Button } from "@/components/ui/Button";
import { GlassCard } from "@/components/ui/GlassCard";
import { useAuth } from "@/contexts/AuthContext";
import { getSeasons } from "@/services/seasonService";
import { getAllMyPredictions, getPredictionStandings } from "@/services/predictionService";
import { getSeasonMatchScoreboard } from "@/services/seasonMatchService";
import { getDefaultSeason } from "@/utils/defaultSeason";
import { errorMessage } from "@/utils/errorHandler";
import { formatPredictionDateTime } from "@/utils/predictionRules";
import type { Season } from "@/types/season.types";
import type { PredictionResponse, PredictionStanding } from "@/types/prediction.types";

interface MatchScore { homeScore: number; awayScore: number; }

function PointsCell({ value }: { value: number | null }) {
  return value === null
    ? <span className="text-xs font-medium text-muted">Pending</span>
    : <span className="font-semibold tabular-nums text-fg">{value}</span>;
}

export function MyPredictionsPage() {
  const { user, isAuthenticated, isLoading: authLoading } = useAuth();
  const [seasons, setSeasons] = useState<Season[]>([]);
  const [seasonId, setSeasonId] = useState("");
  const [predictions, setPredictions] = useState<PredictionResponse[]>([]);
  const [rank, setRank] = useState<PredictionStanding | null>(null);
  const [scores, setScores] = useState<Record<string, MatchScore>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    let active = true;
    if (authLoading || !isAuthenticated) return;
    getSeasons().then((response) => {
      if (!active) return;
      setSeasons(response.data);
      const selected = getDefaultSeason(response.data);
      setSeasonId(selected?._id ?? "");
      if (!selected) setLoading(false);
    }).catch((cause: unknown) => {
      if (active) { setError(errorMessage(cause)); setLoading(false); }
    });
    return () => { active = false; };
  }, [authLoading, isAuthenticated]);

  useEffect(() => {
    if (!seasonId || !isAuthenticated) return;
    let active = true;
    Promise.all([
      getAllMyPredictions(seasonId),
      getPredictionStandings(seasonId, 1, 100),
    ]).then(async ([rows, firstStandings]) => {
      let matched = firstStandings.data.find((entry) => entry.user._id === user?._id) ?? null;
      if (!matched && firstStandings.pagination.totalPages > 1) {
        for (let page = 2; page <= firstStandings.pagination.totalPages && !matched; page += 1) {
          const result = await getPredictionStandings(seasonId, page, 100);
          matched = result.data.find((entry) => entry.user._id === user?._id) ?? null;
        }
      }
      if (!active) return;
      setPredictions([...rows].sort((a, b) =>
        new Date(a.match?.kickoffAt ?? a.submittedAt).getTime() - new Date(b.match?.kickoffAt ?? b.submittedAt).getTime(),
      ));
      setRank(matched);
      const kickoffs = rows.filter((row) => row.match && (
        new Date(row.match.kickoffAt).getTime() <= Date.now()
        || row.match.status === "live"
        || row.match.status === "completed"
        || row.match.status === "abandoned"
        || row.match.status === "cancelled"
      ));
      const scoreboardResults = await Promise.all(kickoffs.map(async (row) => {
        try {
          const result = await getSeasonMatchScoreboard(row.seasonRef, row.matchRef);
          return [row.matchRef, result.data.score] as const;
        } catch {
          return null;
        }
      }));
      if (!active) return;
      const nextScores: Record<string, MatchScore> = {};
      for (const item of scoreboardResults) if (item) nextScores[item[0]] = item[1];
      setScores(nextScores);
      setLoading(false);
    }).catch((cause: unknown) => {
      if (active) { setError(errorMessage(cause)); setLoading(false); }
    });
    return () => { active = false; };
  }, [seasonId, isAuthenticated, user?._id]);

  useEffect(() => {
    if (!seasonId || !isAuthenticated) return;
    let active = true;

    const refreshLivePredictions = async () => {
      try {
        // Standings reads recalculate live scores before personal predictions are fetched.
        const firstStandings = await getPredictionStandings(seasonId, 1, 100);
        let matched = firstStandings.data.find((entry) => entry.user._id === user?._id) ?? null;
        if (!matched && firstStandings.pagination.totalPages > 1) {
          for (let page = 2; page <= firstStandings.pagination.totalPages && !matched; page += 1) {
            const result = await getPredictionStandings(seasonId, page, 100);
            matched = result.data.find((entry) => entry.user._id === user?._id) ?? null;
          }
        }
        const rows = await getAllMyPredictions(seasonId);
        if (!active) return;
        setPredictions([...rows].sort((a, b) =>
          new Date(a.match?.kickoffAt ?? a.submittedAt).getTime() - new Date(b.match?.kickoffAt ?? b.submittedAt).getTime(),
        ));
        setRank(matched);

        const liveRows = rows.filter((row) => row.match?.status === "live");
        const scoreboardResults = await Promise.all(liveRows.map(async (row) => {
          try {
            const result = await getSeasonMatchScoreboard(row.seasonRef, row.matchRef);
            return [row.matchRef, result.data.score] as const;
          } catch {
            return null;
          }
        }));
        if (!active) return;
        setScores((current) => {
          const next = { ...current };
          for (const item of scoreboardResults) {
            if (item) next[item[0]] = item[1];
          }
          return next;
        });
      } catch {
        // Keep the last known personal points visible during a temporary refresh failure.
      }
    };

    const timer = window.setInterval(() => void refreshLivePredictions(), 20_000);
    return () => { active = false; window.clearInterval(timer); };
  }, [seasonId, isAuthenticated, user?._id]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const totals = useMemo(() => predictions.reduce((sum, item) => {
    const breakdown = item.scoreBreakdown;
    if (!breakdown) return sum;
    return {
      exact: sum.exact + breakdown.exactScorePoints,
      oneTeam: sum.oneTeam + breakdown.oneTeamScorePoints,
      result: sum.result + breakdown.matchResultPoints,
      goalDifference: sum.goalDifference + breakdown.goalDifferencePoints,
      total: sum.total + (item.points ?? 0),
      settled: sum.settled + (item.scoreSource === "live_match" ? 0 : 1),
      live: sum.live + (item.scoreSource === "live_match" ? 1 : 0),
    };
  }, { exact: 0, oneTeam: 0, result: 0, goalDifference: 0, total: 0, settled: 0, live: 0 }), [predictions]);

  if (authLoading) {
    return <PageContainer><div className="h-32 animate-pulse rounded-card border border-line bg-surface/70" /></PageContainer>;
  }
  if (!isAuthenticated) {
    return (
      <PageContainer className="max-w-2xl">
        <GlassCard className="p-6 text-center sm:p-10">
          <Trophy className="mx-auto h-10 w-10 text-accent" />
          <h1 className="mt-4 font-display text-3xl text-fg">My Predictions</h1>
          <p className="mt-2 text-sm text-muted">Sign in with your active, email-verified CSL account to see your season predictions and points.</p>
          <div className="mt-5 flex justify-center gap-2">
            <Link to="/login" search={{ returnTo: "/my-predictions" }}><Button>Login</Button></Link>
            <Link to="/register" search={{ returnTo: "/my-predictions" }}><Button variant="surface">Register</Button></Link>
          </div>
        </GlassCard>
      </PageContainer>
    );
  }

  if (loading && !seasonId) {
    return <PageContainer><div className="h-32 animate-pulse rounded-card border border-line bg-surface/70" /></PageContainer>;
  }

  const season = seasons.find((item) => item._id === seasonId);

  return (
    <PageContainer>
      <PageHeader eyebrow="Your competition record" title="My Predictions" description="Review your submitted scores, points breakdown and rank for each season." actions={<Link to="/predictions" className="text-sm font-semibold text-accent hover:underline">Make predictions</Link>} />
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">Selected season</p>
          <p className="mt-1 font-display text-xl text-fg">{season?.name ?? "Select a season"}</p>
        </div>
        <label className="grid min-w-48 gap-1 text-xs font-semibold text-muted">
          Season
          <select value={seasonId} onChange={(event) => {
            setPredictions([]);
            setRank(null);
            setScores({});
            setError("");
            setLoading(true);
            setSeasonId(event.target.value);
          }} className="min-h-11 rounded-control border border-line bg-surface px-3 text-sm font-medium text-fg outline-none focus:border-accent">
            {seasons.map((item) => <option key={item._id} value={item._id}>{item.name}</option>)}
          </select>
        </label>
      </div>

      {error ? <div role="alert" className="mb-5 rounded-card border border-danger/30 bg-danger/5 p-4 text-sm text-danger">{error}</div> : null}

      <section className="mb-8 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <GlassCard className="p-4">
          <div className="flex items-center justify-between"><p className="text-xs font-semibold uppercase tracking-wide text-muted">Your rank</p><Trophy className="h-5 w-5 text-accent" /></div>
          <p className="mt-2 font-display text-4xl text-accent">{rank ? `#${rank.rank}` : "—"}</p>
          <p className="mt-1 text-xs text-muted">{rank ? "Season competition rank" : "No ranking available yet"}</p>
        </GlassCard>
        <GlassCard className="p-4">
          <div className="flex items-center justify-between"><p className="text-xs font-semibold uppercase tracking-wide text-muted">Total points</p><BarChart3 className="h-5 w-5 text-accent" /></div>
          <p className="mt-2 font-display text-4xl text-accent">{totals.total}</p>
          <p className="mt-1 text-xs text-muted">{totals.settled} settled · {totals.live} live · {predictions.length - totals.settled - totals.live} pending</p>
        </GlassCard>
        <GlassCard className="p-4 sm:col-span-2 xl:col-span-1">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">Scoring breakdown</p>
          <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
            <span className="text-muted">Exact score <strong className="ml-1 text-fg">{totals.exact}</strong></span>
            <span className="text-muted">One score <strong className="ml-1 text-fg">{totals.oneTeam}</strong></span>
            <span className="text-muted">Match result <strong className="ml-1 text-fg">{totals.result}</strong></span>
            <span className="text-muted">Goal difference <strong className="ml-1 text-fg">{totals.goalDifference}</strong></span>
          </div>
        </GlassCard>
      </section>

      <section>
        <SectionHeading title="Prediction history" description="Scores update from the match engine's official result. Unresolved fixtures remain pending." />
        <GlassCard className="p-4 sm:p-5">
          {loading ? (
            <div className="grid gap-2">{Array.from({ length: 4 }, (_, index) => <div key={index} className="h-16 animate-pulse rounded-control bg-surface" />)}</div>
          ) : predictions.length === 0 ? (
            <div className="py-10 text-center">
              <CalendarDays className="mx-auto h-8 w-8 text-muted" />
              <p className="mt-3 font-semibold text-fg">No predictions submitted for this season</p>
              <Link to="/predictions" className="mt-2 inline-flex text-sm font-semibold text-accent hover:underline">Explore open fixtures</Link>
            </div>
          ) : (
            <>
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full min-w-[860px] text-left text-xs">
                  <thead className="bg-surface uppercase tracking-wide text-muted">
                    <tr>
                      <th className="px-3 py-3">Match</th><th className="px-3 py-3">Fixture</th><th className="px-3 py-3">Predicted</th>
                      <th className="px-2 py-3 text-center">Exact</th><th className="px-2 py-3 text-center">One</th><th className="px-2 py-3 text-center">Result</th><th className="px-2 py-3 text-center">GD</th><th className="px-3 py-3 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {predictions.map((item) => {
                      const fixture = item.match;
                      const kickoffPassed = fixture ? now.getTime() >= new Date(fixture.kickoffAt).getTime() : false;
                      const actual = scores[item.matchRef];
                      const fixtureText = !fixture ? "Fixture details unavailable" : kickoffPassed && actual
                        ? `${fixture.homeTeam.name} ${actual.homeScore}–${actual.awayScore} ${fixture.awayTeam.name}`
                        : `${fixture.homeTeam.name} vs ${fixture.awayTeam.name}`;
                      const points = item.scoreBreakdown;
                      return (
                        <tr key={item._id} className="border-t border-line">
                          <td className="px-3 py-3 font-semibold text-accent">#{fixture?.matchNumber ?? "—"}</td>
                          <td className="px-3 py-3"><div className="max-w-xs"><p className="font-semibold text-fg">{fixtureText}</p><p className="mt-1 text-[10px] text-muted">{fixture ? formatPredictionDateTime(fixture.kickoffAt) : ""}</p></div></td>
                          <td className="px-3 py-3 font-display text-lg font-bold text-fg">{item.predictedHomeScore}–{item.predictedAwayScore}</td>
                          <td className="px-2 py-3 text-center"><PointsCell value={points?.exactScorePoints ?? null} /></td>
                          <td className="px-2 py-3 text-center"><PointsCell value={points?.oneTeamScorePoints ?? null} /></td>
                          <td className="px-2 py-3 text-center"><PointsCell value={points?.matchResultPoints ?? null} /></td>
                          <td className="px-2 py-3 text-center"><PointsCell value={points?.goalDifferencePoints ?? null} /></td>
                          <td className="px-3 py-3 text-right">
                            {item.points === null ? <PointsCell value={null} /> : <span className="font-display text-xl text-accent">{item.points}</span>}
                            {item.scoreSource === "live_match" ? <p className="text-[10px] font-semibold text-danger">Live · provisional</p> : null}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div className="grid gap-3 md:hidden">
                {predictions.map((item) => {
                  const fixture = item.match;
                  const kickoffPassed = fixture ? now.getTime() >= new Date(fixture.kickoffAt).getTime() : false;
                  const actual = scores[item.matchRef];
                  const description = !fixture ? "Fixture details unavailable" : kickoffPassed && actual
                    ? `${fixture.homeTeam.name} ${actual.homeScore}–${actual.awayScore} ${fixture.awayTeam.name}`
                    : `${fixture.homeTeam.name} vs ${fixture.awayTeam.name}`;
                  return (
                    <article key={item._id} className="rounded-card border border-line bg-glass-strong p-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0"><p className="text-xs font-semibold text-accent">Match #{fixture?.matchNumber ?? "—"}</p><p className="mt-1 text-sm font-semibold text-fg">{description}</p><p className="mt-1 text-[10px] text-muted">{fixture ? formatPredictionDateTime(fixture.kickoffAt) : ""}</p></div>
                        <div className="text-right"><p className="font-display text-2xl text-fg">{item.predictedHomeScore}–{item.predictedAwayScore}</p><p className="text-[10px] text-muted">Predicted</p></div>
                      </div>
                      <div className="mt-3 grid grid-cols-5 gap-1 border-t border-line pt-3 text-center">
                        {[
                          ["Exact", item.scoreBreakdown?.exactScorePoints],
                          ["One", item.scoreBreakdown?.oneTeamScorePoints],
                          ["Result", item.scoreBreakdown?.matchResultPoints],
                          ["GD", item.scoreBreakdown?.goalDifferencePoints],
                          ["Total", item.points],
                        ].map(([label, value]) => <div key={String(label)}><p className="text-[10px] text-muted">{label}</p><p className="text-sm font-semibold text-fg">{value === null || value === undefined ? "—" : value}</p></div>)}
                      </div>
                      {item.scoreSource === "live_match" ? <p className="mt-2 text-xs font-semibold text-danger">Live points · provisional until Full Time</p> : item.points === null ? <p className="mt-2 text-xs text-muted">Points pending result.</p> : null}
                    </article>
                  );
                })}
              </div>
              <div className="mt-5 flex items-center justify-between border-t border-line pt-4">
                <span className="text-sm font-semibold text-muted">Overall points total</span>
                <span className="font-display text-3xl text-accent">{totals.total}</span>
              </div>
            </>
          )}
        </GlassCard>
      </section>
    </PageContainer>
  );
}
