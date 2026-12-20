import { useEffect, useState } from "react";
import { CalendarDays, Users } from "lucide-react";
import { AdminPageBanner } from "@/components/admin/AdminPageBanner";
import { Avatar } from "@/components/ui/Avatar";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { GlassCard } from "@/components/ui/GlassCard";
import { Select } from "@/components/ui/Select";
import { Skeleton } from "@/components/ui/Skeleton";
import { getAdminSeasonPredictions } from "@/services/predictionService";
import { getSeasons } from "@/services/seasonService";
import type { Season } from "@/types/season.types";
import type { AdminSeasonPredictions } from "@/types/prediction.types";
import { errorMessage } from "@/utils/errorHandler";
import { getDefaultSeason } from "@/utils/defaultSeason";

function formatKickoff(value: string): string {
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Kolkata",
  }).format(new Date(value));
}

function formatStage(value: string): string {
  return value.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export function PredictionsPage() {
  const [seasons, setSeasons] = useState<Season[]>([]);
  const [selectedSeasonId, setSelectedSeasonId] = useState("");
  const [seasonLoading, setSeasonLoading] = useState(true);
  const [loading, setLoading] = useState(false);
  const [reloadCounter, setReloadCounter] = useState(0);
  const [details, setDetails] = useState<AdminSeasonPredictions | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    getSeasons()
      .then((response) => {
        if (!active) return;
        setSeasons(response.data);
        const selected = getDefaultSeason(response.data);
        setSelectedSeasonId(selected?._id ?? "");
        setSeasonLoading(false);
      })
      .catch((cause: unknown) => {
        if (!active) return;
        setError(errorMessage(cause));
        setSeasonLoading(false);
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!selectedSeasonId) {
      setDetails(null);
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    setDetails(null);
    setError("");
    getAdminSeasonPredictions(selectedSeasonId)
      .then((response) => {
        if (active) setDetails(response.data);
      })
      .catch((cause: unknown) => {
        if (active) setError(errorMessage(cause));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [selectedSeasonId, reloadCounter]);

  useEffect(() => {
    if (!selectedSeasonId) return;
    let active = true;
    const refreshPredictions = async () => {
      try {
        const response = await getAdminSeasonPredictions(selectedSeasonId);
        if (active) setDetails(response.data);
      } catch {
        // Keep the last successful admin prediction snapshot visible during refresh failures.
      }
    };
    const timer = window.setInterval(() => void refreshPredictions(), 20_000);
    return () => { active = false; window.clearInterval(timer); };
  }, [selectedSeasonId]);

  const selectedSeason = seasons.find((season) => season._id === selectedSeasonId) ?? null;
  const predictionCount = details?.matches.reduce((total, item) => total + item.predictions.length, 0) ?? 0;

  return (
    <section>
      <AdminPageBanner
        breadcrumb="Admin / Competition"
        title="Predictions"
        description="Review every match in a season and the users who submitted a prediction for it."
      />

      <GlassCard className="mb-5 p-4 sm:p-5">
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(220px,320px)] sm:items-end">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted">Season overview</p>
            <h2 className="mt-1 font-display text-2xl text-fg">{selectedSeason?.name ?? (seasonLoading ? "Loading seasons…" : "No season selected")}</h2>
            <p className="mt-1 text-sm text-muted">
              {details
                ? `${details.matches.length} matches · ${predictionCount} predictions`
                : "Select a season to view submitted predictions."}
            </p>
          </div>
          <label className="grid gap-1 text-xs font-semibold text-muted">
            Season
            <Select value={selectedSeasonId} disabled={seasonLoading || seasons.length === 0} onChange={(event) => setSelectedSeasonId(event.target.value)}>
              {seasons.length === 0 ? <option value="">No seasons available</option> : null}
              {seasons.map((season) => <option key={season._id} value={season._id}>{season.name} · {season.year}</option>)}
            </Select>
          </label>
        </div>
      </GlassCard>

      {error ? <div className="mb-5"><ErrorState message={error} onRetry={() => setReloadCounter((value) => value + 1)} /></div> : null}
      {loading || seasonLoading ? (
        <div className="grid gap-4">
          {Array.from({ length: 3 }, (_, index) => <Skeleton key={index} className="h-52" />)}
        </div>
      ) : details && details.matches.length > 0 ? (
        <div className="grid gap-4">
          {details.matches.map(({ match, predictions }) => (
            <GlassCard key={match._id} className="p-4 sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold uppercase tracking-wide text-accent">Match #{match.matchNumber}</span>
                    <Badge>{formatStage(match.stage)}</Badge>
                    <Badge tone={match.status === "completed" ? "accent" : match.status === "live" ? "danger" : "neutral"}>{match.status}</Badge>
                  </div>
                  <h3 className="mt-2 text-base font-semibold text-fg">
                    {match.homeTeam.name} <span className="px-1 text-muted">vs</span> {match.awayTeam.name}
                  </h3>
                  <p className="mt-1 flex items-center gap-1.5 text-xs text-muted"><CalendarDays className="h-3.5 w-3.5" /> {formatKickoff(match.kickoffAt)}</p>
                </div>
                <div className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-muted">
                  <Users className="h-3.5 w-3.5" /> {predictions.length} {predictions.length === 1 ? "prediction" : "predictions"}
                </div>
              </div>

              {predictions.length === 0 ? (
                <div className="mt-4 rounded-control border border-dashed border-line bg-surface/50 px-3 py-5 text-center text-sm text-muted">
                  No users have submitted a prediction for this match.
                </div>
              ) : (
                <div className="mt-4 divide-y divide-line rounded-control border border-line">
                  {predictions.map((prediction) => (
                    <div key={prediction._id} className="flex flex-wrap items-center gap-3 px-3 py-3">
                      <Avatar name={prediction.user.name} asset={prediction.user.profilePic} className="h-10 w-10" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-fg">{prediction.user.name}</p>
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="break-all text-xs text-muted">{prediction.user.email}</p>
                          {prediction.user.emailVerified ? <Badge tone="accent">Verified</Badge> : <Badge tone="danger">Not verified</Badge>}
                        </div>
                      </div>
                      <div className="text-right">
                        <p className="font-display text-xl font-bold tabular-nums text-fg">{prediction.predictedHomeScore}–{prediction.predictedAwayScore}</p>
                        <p className="text-[11px] text-muted">Predicted score</p>
                      </div>
                      <div className="min-w-20 text-right">
                        <p className="text-sm font-bold tabular-nums text-accent">{prediction.points ?? "Pending"}</p>
                        <p className={prediction.scoreSource === "live_match" ? "text-[11px] font-semibold text-danger" : "text-[11px] text-muted"}>{prediction.scoreSource === "live_match" ? "Live · provisional" : "Points"}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </GlassCard>
          ))}
        </div>
      ) : details ? (
        <EmptyState title="No matches in this season" description="This season does not have any generated fixtures yet." />
      ) : !error && !seasonLoading ? (
        <EmptyState title="No season available" description="Create a season before reviewing predictions." />
      ) : null}
    </section>
  );
}
