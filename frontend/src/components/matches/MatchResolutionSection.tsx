import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { CollapsibleSection } from "@/components/ui/CollapsibleSection";
import { Input } from "@/components/ui/Input";
import { Textarea } from "@/components/ui/Textarea";
import { ICONS, TONES } from "@/components/ui/Tones";
import { getVenues } from "@/services/venueService";
import { resolveSeasonMatch, resumeResolvedSeasonMatch } from "@/services/seasonMatchService";
import type { Venue } from "@/types/venue.types";
import type { ResolveSeasonMatchWrite, SeasonMatch } from "@/types/seasonMatch.types";
import { refId } from "@/utils/refs";

type Decision = ResolveSeasonMatchWrite["decision"];

function localDateTime(value?: string | null): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const offset = date.getTimezoneOffset();
  return new Date(date.getTime() - offset * 60_000).toISOString().slice(0, 16);
}

function decisionLabel(decision: string): string {
  return decision.split("_").map(part => part[0]?.toUpperCase() + part.slice(1)).join(" ");
}

export function MatchResolutionSection({ seasonId, match, isAdmin, onMatchUpdated }: {
  seasonId: string;
  match: SeasonMatch;
  isAdmin: boolean;
  onMatchUpdated: (match: SeasonMatch) => void;
}) {
  const [decision, setDecision] = useState<Decision>(match.status === "cancelled" ? "reschedule" : "resume");
  const [reason, setReason] = useState("");
  const [kickoffAt, setKickoffAt] = useState("");
  const [venueRef, setVenueRef] = useState(refId(match.venueRef));
  const [homeScore, setHomeScore] = useState("0");
  const [awayScore, setAwayScore] = useState("0");
  const [venues, setVenues] = useState<Venue[]>([]);
  const [loadingVenues, setLoadingVenues] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const resolution = match.resolution ?? null;
  const isInterrupted = match.status === "cancelled" || match.status === "abandoned";
  const canDecide = isAdmin && isInterrupted && (!resolution || resolution.decision === "pending");
  const canResume = isAdmin && match.status === "abandoned" && resolution?.decision === "resume" && Boolean(resolution.scheduledAt);
  const isScheduleDecision = decision === "reschedule" || decision === "resume" || decision === "replay";
  const t = TONES.info;

  useEffect(() => {
    if (!canDecide) return;
    let active = true;
    setLoadingVenues(true);
    getVenues("active")
      .then(response => { if (active) setVenues(response.data); })
      .catch(reason => { if (active) setError(reason instanceof Error ? reason.message : "Unable to load active venues."); })
      .finally(() => { if (active) setLoadingVenues(false); });
    return () => { active = false; };
  }, [canDecide]);

  useEffect(() => {
    setVenueRef(refId(match.venueRef));
  }, [match.venueRef]);

  const availableDecisions = useMemo<Decision[]>(() => match.status === "cancelled"
    ? ["reschedule", "official_result", "void"]
    : ["resume", "replay", "official_result", "void"], [match.status]);

  if (!isAdmin && !resolution && !isInterrupted) return null;
  if (!isAdmin && !resolution && isInterrupted) return null;
  if (!isInterrupted && !resolution) return null;

  const submit = async () => {
    const normalizedReason = reason.trim();
    if (normalizedReason.length < 3) {
      setError("Enter the committee decision reason (at least 3 characters).");
      return;
    }
    let payload: ResolveSeasonMatchWrite;
    if (isScheduleDecision) {
      if (!kickoffAt || !venueRef) {
        setError("Choose the restart date, time and an active venue.");
        return;
      }
      const date = new Date(kickoffAt);
      if (!Number.isFinite(date.getTime())) {
        setError("Enter a valid restart date and time.");
        return;
      }
      payload = { decision: decision as "reschedule" | "resume" | "replay", kickoffAt: date.toISOString(), venueRef, reason: normalizedReason };
    } else if (decision === "official_result") {
      const home = Number(homeScore), away = Number(awayScore);
      if (!Number.isSafeInteger(home) || home < 0 || !Number.isSafeInteger(away) || away < 0) {
        setError("Official scores must be non-negative whole numbers.");
        return;
      }
      payload = { decision, homeScore: home, awayScore: away, reason: normalizedReason };
    } else {
      payload = { decision: "void", reason: normalizedReason };
    }
    setSaving(true);
    setError("");
    try {
      const response = await resolveSeasonMatch(seasonId, match._id, payload);
      onMatchUpdated(response.data);
      setReason("");
      toast.success("Committee decision saved");
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : "Unable to save the committee decision.";
      setError(message);
      toast.error(message);
    } finally {
      setSaving(false);
    }
  };

  const resume = async () => {
    setSaving(true);
    setError("");
    try {
      const response = await resumeResolvedSeasonMatch(seasonId, match._id);
      onMatchUpdated(response.data);
      toast.success("Match continuation started");
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : "Unable to resume the match.";
      setError(message);
      toast.error(message);
    } finally {
      setSaving(false);
    }
  };

  const homeName = typeof match.homeSeasonTeamRef === "string" ? "Home" : match.homeSeasonTeamRef.displayName;
  const awayName = typeof match.awaySeasonTeamRef === "string" ? "Away" : match.awaySeasonTeamRef.displayName;
  const due = Boolean(resolution?.scheduledAt && new Date(resolution.scheduledAt).getTime() <= Date.now());

  return (
    <CollapsibleSection
      title="Match Resolution"
      description="Committee decisions for cancelled or abandoned fixtures. Decisions and the original attempt remain in the match history."
      icon={ICONS.shield}
      tone="info"
      className="mt-4"
      meta={
        <span className={`rounded-full border px-3 py-1 text-xs font-semibold ${resolution?.decision === "pending" || !resolution ? TONES.gold.pill : TONES.success.pill}`}>
          {resolution ? decisionLabel(resolution.decision) : "Not recorded"}
        </span>
      }
    >
      {resolution ? (
        <div className="grid gap-2 rounded-xl border border-line bg-surface/60 p-3 text-sm">
          <p><span className="font-semibold text-fg">Decision:</span> {decisionLabel(resolution.decision)}</p>
          <p><span className="font-semibold text-fg">Committee reason:</span> {resolution.reason}</p>
          {resolution.scheduledAt ? <p><span className="font-semibold text-fg">Approved restart:</span> {new Date(resolution.scheduledAt).toLocaleString()}</p> : null}
          {resolution.officialResult ? <p><span className="font-semibold text-fg">Official score:</span> {resolution.officialResult.homeScore} – {resolution.officialResult.awayScore}</p> : null}
          {match.replayHistory.length ? (
            <div className="mt-2 border-t border-line pt-2">
              <p className="font-semibold text-fg">Archived attempts</p>
              {match.replayHistory.map((attempt, index) => (
                <p key={`${attempt.archivedAt}:${index}`} className="mt-1 text-xs text-muted">
                  Attempt {index + 1}: {attempt.homeScore}–{attempt.awayScore} · {attempt.goalCount} goals · {attempt.cardCount} cards · archived {new Date(attempt.archivedAt).toLocaleString()}
                </p>
              ))}
            </div>
          ) : null}
        </div>
      ) : isInterrupted ? (
        <p className="rounded-xl border border-line bg-surface/60 p-3 text-sm text-muted">
          Committee decision is pending. Original reason: {match.resolutionHistory.at(-1)?.reason ?? "Not recorded"}.
        </p>
      ) : null}

      {canDecide ? (
        <div className="mt-4 grid gap-4 rounded-xl border border-line p-4">
          <div className="grid gap-1.5">
            <label className="text-sm font-semibold text-fg" htmlFor={`resolution-decision-${match._id}`}>Committee decision</label>
            <select id={`resolution-decision-${match._id}`} className="min-h-11 rounded-lg border border-line bg-surface px-3 text-sm text-fg" value={decision} onChange={event => setDecision(event.target.value as Decision)}>
              {availableDecisions.map(option => <option key={option} value={option}>{decisionLabel(option)}</option>)}
            </select>
          </div>
          {isScheduleDecision ? (
            <>
              <label className="grid gap-1.5 text-sm">
                New restart date and time
                <Input type="datetime-local" value={kickoffAt} onChange={event => setKickoffAt(event.target.value)} />
              </label>
              <label className="grid gap-1.5 text-sm">
                Venue
                <select className="min-h-11 rounded-lg border border-line bg-surface px-3 text-sm text-fg" value={venueRef} onChange={event => setVenueRef(event.target.value)} disabled={loadingVenues}>
                  <option value="">Select active venue</option>
                  {venues.map(venue => <option key={venue._id} value={venue._id}>{venue.name}{venue.location ? ` · ${venue.location}` : ""}</option>)}
                </select>
              </label>
              <p className="text-xs text-muted">
                {decision === "resume" ? "The saved score, events, match phase and clock are preserved. The match remains Abandoned until the approved restart time." : decision === "replay" ? "The current attempt is archived and the new replay starts at 0–0 with a fresh clock." : "The cancelled fixture returns to Scheduled with the new kickoff."}
              </p>
            </>
          ) : null}
          {decision === "official_result" ? (
            <div className="grid grid-cols-2 gap-3">
              <label className="grid gap-1.5 text-sm">{homeName} score<Input type="number" min={0} step={1} value={homeScore} onChange={event => setHomeScore(event.target.value)} /></label>
              <label className="grid gap-1.5 text-sm">{awayName} score<Input type="number" min={0} step={1} value={awayScore} onChange={event => setAwayScore(event.target.value)} /></label>
              <p className="col-span-2 text-xs text-muted">This score affects standings and team statistics. No artificial goal or scorer events are created.</p>
            </div>
          ) : null}
          {decision === "void" ? <p className="text-xs text-muted">This fixture will not award points, goals, matches played or player statistics.</p> : null}
          <label className="grid gap-1.5 text-sm">
            Committee decision reason
            <Textarea value={reason} onChange={event => setReason(event.target.value)} minLength={3} maxLength={1000} placeholder="Record the committee decision and reason" />
          </label>
          {error ? <p role="alert" className="text-sm text-danger">{error}</p> : null}
          <div className="flex justify-end">
            <Button disabled={saving || (isScheduleDecision && (loadingVenues || !kickoffAt || !venueRef)) || reason.trim().length < 3} onClick={() => void submit()}>
              {saving ? "Saving…" : "Save committee decision"}
            </Button>
          </div>
        </div>
      ) : null}

      {canResume ? (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface/60 p-3">
          <div className="text-sm">
            <p className="font-semibold text-fg">Continuation approved</p>
            <p className="text-xs text-muted">{due ? "The approved restart time has arrived. Start the continuation when the referee is ready." : `Available from ${new Date(resolution!.scheduledAt!).toLocaleString()}.`}</p>
          </div>
          <Button disabled={saving || !due} onClick={() => void resume()}>{saving ? "Starting…" : "Resume Match"}</Button>
        </div>
      ) : null}
    </CollapsibleSection>
  );
}
