import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { CollapsibleSection } from "@/components/ui/CollapsibleSection";
import { Input } from "@/components/ui/Input";
import { Textarea } from "@/components/ui/Textarea";
import {
  ICONS,
  TONES,
  ToneHeader,
  ToneIcon,
  fieldClass,
  pillClass,
  type Tone,
} from "@/components/ui/Tones";
import { getVenues } from "@/services/venueService";
import { resolveSeasonMatch, resumeResolvedSeasonMatch, reopenOfficialResult, reopenVoidedSeasonMatch } from "@/services/seasonMatchService";
import type { Venue } from "@/types/venue.types";
import type { ResolveSeasonMatchWrite, SeasonMatch } from "@/types/seasonMatch.types";
import { refId } from "@/utils/refs";
import { getOnFieldScore, parseNonNegativeInteger } from "@/utils/officialScoreAdjustment";
import { MatchTossDecisionSection } from "@/components/matches/MatchTossDecisionSection";
import { readTeam, TeamBadge } from "@/components/matches/MatchTeamBadge";
import { isResolutionErrorVisible, shouldClearResolutionError, type ResolutionErrorScope } from "./MatchResolutionSection.rules.js";

type Decision = ResolveSeasonMatchWrite["decision"];

function decisionLabel(decision: string): string {
  return decision.split("_").map(part => part[0]?.toUpperCase() + part.slice(1)).join(" ");
}

/* ------------------------------------------------------------------ */
/* Decision metadata — each choice owns a tone                         */
/* ------------------------------------------------------------------ */

const DECISION_META: Record<Decision, { tone: Tone; icon: string; title: string; hint: string }> = {
  reschedule: { tone: "info", icon: ICONS.calendar, title: "Reschedule Match", hint: "Give the cancelled fixture a new kickoff and process the match." },
  resume: { tone: "primary", icon: ICONS.clock, title: "Resume", hint: "Continue from the saved score and clock. Play the remaining part of the match" },
  replay: { tone: "accent", icon: ICONS.flag, title: "Replay", hint: "Archive this attempt and restart at 0–0 from 1st minute." },
  official_result: { tone: "gold", icon: ICONS.trophy, title: "Declare Official Result", hint: "Declare the final result using the recorded on-field score and the decision details." },
  void: { tone: "success", icon: ICONS.alert, title: "Void Match", hint: "No points, goals or stats awarded. Just settle the case." },
};

const glassBase = "relative overflow-hidden rounded-2xl border p-4 sm:p-5 ";

function Glow({ tone }: { tone: Tone }) {
  return <div aria-hidden="true" className={"pointer-events-none absolute inset-0 " + TONES[tone].glow} />;
}



/* ------------------------------------------------------------------ */
/* Main component                                                      */
/* ------------------------------------------------------------------ */

export function MatchResolutionSection({ seasonId, match, isAdmin, onMatchUpdated }: {
  seasonId: string;
  match: SeasonMatch;
  isAdmin: boolean;
  onMatchUpdated: (match: SeasonMatch) => void;
}) {
  const [decisionState, setDecision] = useState<Decision>(match.resolutionEligibility?.actions.find(item => item.eligible)?.decision ?? (match.status === "cancelled" ? "reschedule" : "resume"));
  const [tossSelected, setTossSelected] = useState(false);
  const [reason, setReason] = useState("");
  const [adjustmentInputState, setAdjustmentInputState] = useState<{ key: string; home: string; away: string } | null>(null);
  const [kickoffAt, setKickoffAt] = useState("");
  const [venueRef, setVenueRef] = useState(refId(match.venueRef) ?? "");
  const [venues, setVenues] = useState<Venue[]>([]);
  const [loadingVenues, setLoadingVenues] = useState(() => isAdmin && (match.status === "cancelled" || match.status === "abandoned") && (!match.resolution || match.resolution.decision === "pending"));
  const [now, setNow] = useState(() => Date.now());
  const [saving, setSaving] = useState(false);
  const [reopenReason, setReopenReason] = useState("");
  const [reopening, setReopening] = useState(false);
  const [error, setError] = useState("");
  const [errorScope, setErrorScope] = useState<ResolutionErrorScope>("general");
  const originalOnFieldScore = getOnFieldScore(match);
  const lastOfficialBreakdown = match.officialResultReopenHistory?.at(-1)?.previousDecision.officialResult;
  const initialHomeAdjustment = lastOfficialBreakdown?.homeAdjustment ?? 0;
  const initialAwayAdjustment = lastOfficialBreakdown?.awayAdjustment ?? 0;
  const adjustmentInputKey = `${match._id}:${match.officialResultReopenHistory?.at(-1)?.reopenedAt ?? "initial"}:${initialHomeAdjustment}:${initialAwayAdjustment}`;
  const homeAdjustment = adjustmentInputState?.key === adjustmentInputKey
    ? adjustmentInputState.home
    : String(initialHomeAdjustment);
  const awayAdjustment = adjustmentInputState?.key === adjustmentInputKey
    ? adjustmentInputState.away
    : String(initialAwayAdjustment);
  const updateAdjustmentInput = (side: "home" | "away", value: string) => {
    setAdjustmentInputState(current => {
      const currentValues = current?.key === adjustmentInputKey
        ? current
        : { key: adjustmentInputKey, home: String(initialHomeAdjustment), away: String(initialAwayAdjustment) };
      return { ...currentValues, [side]: value };
    });
  };
  const parsedHomeAdjustment = parseNonNegativeInteger(homeAdjustment);
  const parsedAwayAdjustment = parseNonNegativeInteger(awayAdjustment);
  const adjustmentValuesValid = parsedHomeAdjustment !== null && parsedAwayAdjustment !== null;

  const reportError = (message: string, scope: ResolutionErrorScope = "general") => {
    setError(message);
    setErrorScope(scope);
  };
  const clearError = (scope: ResolutionErrorScope) => {
    if (errorScope === scope) {
      setError("");
      setErrorScope("general");
    }
  };

  const resolution = match.resolution ?? null;
  const isInterrupted = match.status === "cancelled" || match.status === "abandoned";
  const canDecide = isAdmin && isInterrupted && (!resolution || resolution.decision === "pending");
  const canResume = isAdmin && match.status === "abandoned" && resolution?.decision === "resume";
  const canShowTossOption = isAdmin && match.stage !== "group" && (
    canDecide
    || (match.status === "live" && (!resolution || resolution.decision === "resume" || resolution.decision === "pending"))
  );

  useEffect(() => {
    if (!canDecide) return;
    let active = true;
    getVenues("active")
      .then(response => { if (active) setVenues(response.data); })
      .catch(reason => { if (active) { setError(reason instanceof Error ? reason.message : "Unable to load active venues."); setErrorScope("general"); } })
      .finally(() => { if (active) setLoadingVenues(false); });
    return () => { active = false; };
  }, [canDecide]);

  useEffect(() => {
    if (!resolution?.scheduledAt) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [resolution?.scheduledAt]);

  const availableDecisions = match.resolutionEligibility?.actions ?? [];
  const selectedAction = availableDecisions.find(item => item.decision === decisionState);
  const fallbackDecision = availableDecisions.find(item => item.eligible)?.decision;
  const decision = canDecide && availableDecisions.length > 0 && !selectedAction?.eligible
    ? fallbackDecision ?? decisionState
    : decisionState;
  const isScheduleDecision = decision === "reschedule" || decision === "resume" || decision === "replay";
  const tossEligibility = match.resolutionEligibility?.toss;
  const tossEligibilityDescription = tossEligibility?.eligible
    ? "All configured deciding stages are complete and the knockout result remains tied. Open the Toss Decision modal to record the winner."
    : tossEligibility?.reason ?? "Refresh the match to retrieve the latest Toss eligibility details.";

  if (!isAdmin && !resolution) return null;

  const submit = async () => {
    if (!availableDecisions.find(item => item.decision === decision)?.eligible) {
      reportError("This action is not available for the current match state. Refresh the match and review the backend explanation.", "general");
      return;
    }
    const normalizedReason = reason.trim();
    if (normalizedReason.length < 3) {
      reportError("Enter the decision reason (at least 3 characters).", "reason");
      return;
    }
    let payload: ResolveSeasonMatchWrite;
    if (isScheduleDecision) {
      if (decision === "reschedule" && !kickoffAt) {
        reportError("Choose a new scheduled kickoff date and time.", "schedule");
        return;
      }
      const date = kickoffAt ? new Date(kickoffAt) : null;
      if (date && !Number.isFinite(date.getTime())) {
        reportError("Enter a valid kickoff date and time.", "schedule");
        return;
      }
      if (decision === "reschedule") {
        if (!date) {
          reportError("Choose a new scheduled kickoff date and time.", "schedule");
          return;
        }
        payload = {
          decision: "reschedule",
          kickoffAt: date.toISOString(),
          ...(venueRef ? { venueRef } : {}),
          reason: normalizedReason,
        };
      } else if (decision === "resume" || decision === "replay") {
        payload = {
          decision,
          ...(date ? { kickoffAt: date.toISOString() } : {}),
          ...(venueRef ? { venueRef } : {}),
          reason: normalizedReason,
        };
      } else {
        return;
      }
    } else if (decision === "official_result") {
      if (!adjustmentValuesValid) {
        reportError("Enter non-negative whole numbers for both teams' additional goals.", "official_result");
        return;
      }
      payload = { decision, reason: normalizedReason, homeAdjustment: parsedHomeAdjustment, awayAdjustment: parsedAwayAdjustment };
    } else {
      payload = { decision: "void", reason: normalizedReason };
    }
    setSaving(true);
    setError("");
    setErrorScope("general");
    try {
      const response = await resolveSeasonMatch(seasonId, match._id, payload);
      onMatchUpdated(response.data);
      setReason("");
      setAdjustmentInputState({ key: adjustmentInputKey, home: "0", away: "0" });
      toast.success(decision === "official_result" ? "Official Result declared" : "Match decision saved");
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : decision === "official_result" ? "Unable to declare the Official Result." : "Unable to save the match decision.";
      reportError(message, isScheduleDecision ? "schedule" : decision === "official_result" ? "official_result" : "void");
      toast.error(message);
    } finally {
      setSaving(false);
    }
  };

  const withdrawOfficialResult = async () => {
    const normalizedReason = reopenReason.trim();
    if (normalizedReason.length < 3) {
      toast.error("Enter a reason for withdrawing the Official Result (at least 3 characters).");
      return;
    }
    setReopening(true);
    try {
      const response = await reopenOfficialResult(seasonId, match._id, { reason: normalizedReason });
      onMatchUpdated(response.data);
      setReopenReason("");
      toast.success("Official Result withdrawn. The match has been restored to its previous interrupted state.");
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : "Unable to withdraw the Official Result.";
      toast.error(message);
    } finally {
      setReopening(false);
    }
  };

  const reopenVoided = async () => {
    const normalizedReason = reopenReason.trim();
    if (normalizedReason.length < 3) {
      toast.error("Enter a reason for reopening the Voided Match (at least 3 characters).");
      return;
    }
    setReopening(true);
    try {
      const response = await reopenVoidedSeasonMatch(seasonId, match._id, { reason: normalizedReason });
      onMatchUpdated(response.data);
      setReopenReason("");
      toast.success("Voided Match reopened. The original fixture is ready for another resolution decision.");
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : "Unable to reopen the Voided Match.";
      toast.error(message);
    } finally {
      setReopening(false);
    }
  };

  const resume = async () => {
    setSaving(true);
    setError("");
    setErrorScope("general");
    try {
      const response = await resumeResolvedSeasonMatch(seasonId, match._id);
      onMatchUpdated(response.data);
      toast.success("Match continuation started");
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : "Unable to resume the match.";
      reportError(message);
      toast.error(message);
    } finally {
      setSaving(false);
    }
  };

  const home = readTeam(match.homeSeasonTeamRef, "Home");
  const away = readTeam(match.awaySeasonTeamRef, "Away");
  const due = resolution?.decision === "resume"
    && (!resolution.scheduledAt || new Date(resolution.scheduledAt).getTime() <= now);
  const meta = DECISION_META[decision];
  const t = TONES[meta.tone];
  const hasReplayHistory = (match.replayHistory ?? []).length > 0;
  const recordTone: Tone =
  (DECISION_META as Partial<Record<string, { tone: Tone; icon: string }>>)[
    resolution?.decision ?? ""
  ]?.tone ?? "gold";
  const recordIcon =
    (DECISION_META as Partial<Record<string, { tone: Tone; icon: string }>>)[
      resolution?.decision ?? ""
    ]?.icon ?? ICONS.note;
  const rt = TONES[recordTone];

  const errorBox = error && isResolutionErrorVisible(errorScope, decision) ? (
    <p role="alert" className="rounded-xl border border-danger/40 bg-danger/10 p-3 text-sm font-semibold text-danger">
      {error}
    </p>
  ) : null;
  const scheduleErrorBox = errorScope === "schedule" ? errorBox : null;
  const officialResultErrorBox = errorScope === "official_result" ? errorBox : null;
  const voidErrorBox = errorScope === "void" ? errorBox : null;
  const sharedErrorBox = errorScope === "reason" || errorScope === "general" ? errorBox : null;

  const changeDecision = (nextDecision: Decision) => {
    if ((nextDecision === decision && !tossSelected) || !availableDecisions.find(item => item.decision === nextDecision)?.eligible) return;
    setTossSelected(false);
    if (shouldClearResolutionError(errorScope, decision, nextDecision)) {
      setError("");
      setErrorScope("general");
    }
    setDecision(nextDecision);
    const nextIsSchedule = nextDecision === "reschedule" || nextDecision === "resume" || nextDecision === "replay";
    if (!nextIsSchedule) {
      setKickoffAt("");
      setVenueRef(refId(match.venueRef) ?? "");
    }
  };

  return (
    <CollapsibleSection
      title="Match Resolution"
      description="Available actions are evaluated by the backend. Decisions and the original attempt remain in the match history."
      icon={ICONS.shield}
      tone="info"
      className="mt-4"
      meta={
        <span className={pillClass(resolution?.decision === "pending" || !resolution ? "gold" : "success")}>
          {resolution ? decisionLabel(resolution.decision) : "Not recorded"}
        </span>
      }
    >
      <div className="grid gap-5">
        {isAdmin && match.status === "completed" && match.tossDecision ? (
          <MatchTossDecisionSection
            seasonId={seasonId}
            match={match}
            isAdmin={isAdmin}
            presentation="status-clock"
            onMatchUpdated={onMatchUpdated}
          />
        ) : null}

        {/* ── Recorded decision: ruling card ────────────────────────── */}
        {resolution ? (
          <article
            aria-label="Committee ruling"
            className={"relative overflow-hidden rounded-2xl border backdrop-blur-xl " + rt.section}
          >
            <Glow tone={recordTone} />
            {/* accent strip */}
            <span aria-hidden="true" className={"absolute inset-y-0 left-0 w-1.5 " + rt.dot} />

            <div className="relative grid gap-5 p-4 pl-5 sm:p-6 sm:pl-7">
              {/* Header */}
              <header className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className={"flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl " + rt.chip}>
                    <ToneIcon d={recordIcon} />
                  </span>
                  <div className="min-w-0">
                    <p className={"text-[11px] font-semibold uppercase tracking-[0.18em] " + rt.text}>
                      Current Match Decision
                    </p>
                    <h3 className="font-display text-xl text-fg sm:text-2xl">
                      {decisionLabel(resolution.decision)}
                    </h3>
                  </div>
                </div>
              </header>

              {/* Official score: scoreboard */}
              {resolution.officialResult ? (
                <div className={"grid grid-cols-[1fr_auto_1fr] items-center gap-3 rounded-2xl border p-4 " + rt.cardOff}>
                  <div className="flex min-w-0 flex-col items-center gap-2 text-center">
                    <TeamBadge name={home.name} logo={home.logo} tone={recordTone} size="lg" />
                    <p className="wrap-break-word text-sm font-semibold text-fg">{home.name}</p>
                  </div>
                  <div className="flex flex-col items-center gap-1">
                    <span className={"text-[10px] font-bold uppercase tracking-[0.2em] " + rt.text}>
                      Declared Score
                    </span>
                    <p className="font-display text-4xl tabular-nums text-fg sm:text-5xl">
                      {resolution.officialResult.homeScore}
                      <span className="mx-2 text-faint">–</span>
                      {resolution.officialResult.awayScore}
                    </p>
                  </div>
                  <div className="flex min-w-0 flex-col items-center gap-2 text-center">
                    <TeamBadge name={away.name} logo={away.logo} tone={recordTone} size="lg" />
                    <p className="wrap-break-word text-sm font-semibold text-fg">{away.name}</p>
                  </div>
                </div>
              ) : null}

              {/* Key details */}
              <dl className={"grid divide-y rounded-xl border " + rt.divider + " " + rt.divider.replace("border-", "divide-")}>
                <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                  <dt className="text-xs font-semibold uppercase tracking-[0.14em] text-muted">Decision</dt>
                  <dd className={"text-sm font-semibold " + rt.text}>{decisionLabel(resolution.decision)}</dd>
                </div>
                {resolution.scheduledAt ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                    <dt className="text-xs font-semibold uppercase tracking-[0.14em] text-muted">Approved Restart</dt>
                    <dd className="text-sm font-semibold text-fg">
                      {new Date(resolution.scheduledAt).toLocaleString()}
                    </dd>
                  </div>
                ) : null}
              </dl>

              <p className="text-xs text-muted">The current decision reason is displayed with the match result.</p>

              {(match.officialResultReopenHistory ?? []).length > 0 ? (
                <div className="grid gap-2 rounded-xl border border-line p-3">
                  <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted">Previous Official Result withdrawals</p>
                  {[...(match.officialResultReopenHistory ?? [])].reverse().map((entry, index) => (
                    <div key={entry.reopenedAt + index} className="border-t border-line pt-2 text-xs">
                      <p className="font-semibold text-fg">
                        Previous declared score: {entry.previousDecision.officialResult.homeScore} – {entry.previousDecision.officialResult.awayScore}
                      </p>
                      {typeof entry.previousDecision.officialResult.originalHomeScore === "number"
                        && typeof entry.previousDecision.officialResult.originalAwayScore === "number" ? (
                          <p className="mt-1 text-muted">
                            On-field Score: {entry.previousDecision.officialResult.originalHomeScore} – {entry.previousDecision.officialResult.originalAwayScore}
                          </p>
                        ) : null}
                      <p className="mt-1 text-muted">Previous decision: {entry.previousDecision.reason}</p>
                      <p className="mt-1 text-muted">Decision recorded: {new Date(entry.previousDecision.decidedAt).toLocaleString()} · Admin: {entry.previousDecision.decidedBy}</p>
                      <p className="mt-1 text-muted">Withdrawn: {new Date(entry.reopenedAt).toLocaleString()} · Admin: {entry.reopenedBy}</p>
                      <p className="mt-1 text-fg">Withdrawal reason: {entry.reason}</p>
                    </div>
                  ))}
                </div>
              ) : null}

              {(match.voidReopenHistory ?? []).length > 0 ? (
                <div className="grid gap-2 rounded-xl border border-line p-3">
                  <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted">Previous Void decisions and reopenings</p>
                  {[...(match.voidReopenHistory ?? [])].reverse().map((entry, index) => (
                    <div key={entry.reopenedAt + index} className="border-t border-line pt-2 text-xs">
                      <p className="font-semibold text-fg">Previous Void decision: {entry.previousDecision.reason}</p>
                      <p className="mt-1 text-muted">Decision recorded: {new Date(entry.previousDecision.decidedAt).toLocaleString()} · Admin: {entry.previousDecision.decidedBy}</p>
                      <p className="mt-1 text-muted">Reopened: {new Date(entry.reopenedAt).toLocaleString()} · Admin: {entry.reopenedBy}</p>
                      <p className="mt-1 text-fg">Reopening reason: {entry.reason}</p>
                    </div>
                  ))}
                </div>
              ) : null}

              {isAdmin && resolution.decision === "official_result" ? (
                <div className="grid gap-3 rounded-xl border border-danger/30 bg-danger/5 p-4">
                  <div>
                    <p className="text-sm font-semibold text-fg">Withdraw this Official Result</p>
                    <p className="mt-1 text-xs text-muted">
                      This withdraws the active Official Result and restores the original Cancelled/Abandoned state. The decision is retained in the match history with its reason, recording administrator and withdrawal reason; it is not deleted. Withdrawal is blocked if later knockout fixtures or final awards depend on this result.
                    </p>
                  </div>
                  <label className="grid gap-1.5 text-sm">
                    Reason for withdrawal
                    <Textarea
                      value={reopenReason}
                      onChange={event => setReopenReason(event.target.value)}
                      minLength={3}
                      maxLength={200}
                      placeholder="Explain why this Official Result should be withdrawn"
                    />
                  </label>
                  <div className="flex justify-end">
                    <Button variant="danger" disabled={reopening || reopenReason.trim().length < 3} onClick={() => void withdrawOfficialResult()}>
                      {reopening ? "Withdrawing…" : "Withdraw Official Result"}
                    </Button>
                  </div>
                </div>
              ) : null}

              {isAdmin && resolution.decision === "void" ? (
                <div className="grid gap-3 rounded-xl border border-warning/30 bg-warning/5 p-4">
                  <div>
                    <p className="text-sm font-semibold text-fg">Reopen this Voided Match</p>
                    <p className="mt-1 text-xs text-muted">
                      This restores the same fixture ID to its original Cancelled or Abandoned state, including its saved phase and clock. Existing events and resolution history remain intact. Reopening is blocked after group qualification is finalized, when a knockout fixture depends on either team, or when team participation or final team awards have changed.
                    </p>
                  </div>
                  <label className="grid gap-1.5 text-sm">
                    Reason for reopening
                    <Textarea
                      value={reopenReason}
                      onChange={event => setReopenReason(event.target.value)}
                      minLength={3}
                      maxLength={200}
                      placeholder="Explain why this Voided Match must be reopened"
                    />
                  </label>
                  <div className="flex justify-end">
                    <Button variant="danger" disabled={reopening || reopenReason.trim().length < 3} onClick={() => void reopenVoided()}>
                      {reopening ? "Reopening…" : "Reopen Voided Match"}
                    </Button>
                  </div>
                </div>
              ) : null}

              {/* Archived attempts: timeline */}
              {hasReplayHistory ? (
                <div className="grid gap-3">
                  <p className={"text-[11px] font-semibold uppercase tracking-[0.14em] " + rt.text}>
                    Archived attempts
                  </p>
                  <ol className={"grid gap-3 border-l-2 pl-5 " + rt.divider}>
                    {(match.replayHistory ?? []).map((attempt, index) => (
                      <li key={`${attempt.archivedAt}:${index}`} className="relative">
                        <span
                          aria-hidden="true"
                          className={
                            "absolute -left-7.25 top-1 flex h-4 w-4 items-center justify-center rounded-full border text-[9px] font-bold " +
                            rt.checkOn
                          }
                        >
                          {index + 1}
                        </span>
                        <div className={"flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 " + rt.cardOff}>
                          <p className="font-display text-lg tabular-nums text-fg">
                            {attempt.homeScore} – {attempt.awayScore}
                          </p>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className={pillClass(recordTone)}>{attempt.goals.length} goals</span>
                            <span className={pillClass(recordTone)}>{attempt.cards.length} cards</span>
                          </div>
                          <p className="w-full text-xs text-muted">
                            Archived {new Date(attempt.archivedAt).toLocaleString()}
                          </p>
                        </div>
                      </li>
                    ))}
                  </ol>
                </div>
              ) : null}
            </div>
          </article>
        ) : isInterrupted ? (
          <div className={"rounded-2xl border p-4 text-sm backdrop-blur-xl " + TONES.gold.note}>
            <span className="font-semibold">Match decision pending.</span> The original interruption reason is shown in the match scoreboard notice.
          </div>
        ) : null}

        {/* ── Decision picker: selectable tone cards ────────────────── */}
        {canDecide || canShowTossOption ? (
          <>
            <div className="grid gap-3">
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted">1 · Choose a match decision</p>
              <div role="radiogroup" aria-label="Match decision options" className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                {canDecide ? availableDecisions.map(option => {
                  const m = DECISION_META[option.decision];
                  const tone = TONES[m.tone];
                  const selected = option.decision === decision && !tossSelected;
                  return (
                    <button
                      key={option.decision}
                      type="button"
                      aria-pressed={selected}
                      disabled={!option.eligible}
                      aria-disabled={!option.eligible}
                      title={option.reason ?? undefined}
                      onClick={() => changeDecision(option.decision)}
                      className={
                        "group relative flex flex-col items-start gap-2 rounded-2xl border p-3.5 text-left backdrop-blur-md transition-all hover:-translate-y-0.5 " +
                        (selected ? tone.cardOn + " shadow-glass" : tone.cardOff) +
                        (!option.eligible ? " cursor-not-allowed opacity-60" : "")
                      }
                    >
                      <span className="flex w-full items-center justify-between">
                        <span className={"flex h-9 w-9 items-center justify-center rounded-xl " + tone.chip}>
                          <ToneIcon d={m.icon} />
                        </span>
                        <span
                          className={
                            "flex h-5 w-5 items-center justify-center rounded-full border text-[10px] font-bold " +
                            (selected ? tone.checkOn : tone.divider)
                          }
                        >
                          {selected ? "✓" : ""}
                        </span>
                      </span>
                      <span className="text-sm font-semibold text-fg">{m.title}</span>
                      <span className="text-xs leading-5 text-muted">{m.hint}</span>
                      {!option.eligible && option.reason ? (
                        <span className="mt-1 border-t border-current/10 pt-2 text-[11px] leading-4 text-muted">
                          Not available: {option.reason}
                        </span>
                      ) : null}
                    </button>
                  );
                }) : null}
                {canShowTossOption ? (
                  <MatchTossDecisionSection
                    seasonId={seasonId}
                    match={match}
                    isAdmin={isAdmin}
                    presentation="resolution-option"
                    selected={tossSelected}
                    onSelect={() => {
                      setTossSelected(true);
                      setError("");
                      setErrorScope("general");
                    }}
                    onMatchUpdated={onMatchUpdated}
                  />
                ) : null}
              </div>
            </div>

            {tossSelected ? (
              <div className={glassBase + TONES.gold.glass + " grid gap-4"}>
                <Glow tone="gold" />
                <div className="relative grid gap-3">
                  <ToneHeader
                    tone="gold"
                    icon={<ToneIcon d={ICONS.trophy} />}
                    title="Toss Decision"
                    description="Use the Toss only after the configured deciding stages are complete, or when the committee is resolving a pending interrupted knockout fixture."
                  />
                  <p className="rounded-xl border border-gold/25 bg-gold/5 p-3 text-sm leading-relaxed text-muted">
                    {tossEligibilityDescription}
                  </p>
                  <MatchTossDecisionSection
                    seasonId={seasonId}
                    match={match}
                    isAdmin={isAdmin}
                    presentation="resolution-action"
                    onMatchUpdated={onMatchUpdated}
                  />
                </div>
              </div>
            ) : canDecide ? (
              /* ── Detail panel: whole panel takes the chosen tone ────── */
              <div className="grid gap-3">
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted">2 · Fill in the details</p>
              <div className={glassBase + t.glass + " " + t.labels + " grid gap-4"}>
                <Glow tone={meta.tone} />
                <div className="relative grid gap-4">
                  <ToneHeader tone={meta.tone} icon={<ToneIcon d={meta.icon} />} title={meta.title} description={meta.hint} />

                  {isScheduleDecision ? (
                    <>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <label className="grid gap-1.5 text-sm">
                          {decision === "reschedule" ? "New Rescheduled Date and Time" : "Planned Kickoff (Optional)"}
                          <Input
                            type="datetime-local"
                            required={decision === "reschedule"}
                            className={t.input}
                            value={kickoffAt}
                            onChange={event => {
                              setKickoffAt(event.target.value);
                              clearError("schedule");
                            }}
                          />
                        </label>
                        <label className="grid gap-1.5 text-sm">
                          Venue
                          <select
                            className={fieldClass(meta.tone, "min-h-11 w-full disabled:opacity-60")}
                            value={venueRef}
                            onChange={event => {
                              setVenueRef(event.target.value);
                              clearError("schedule");
                            }}
                            disabled={loadingVenues}
                          >
                            <option value="">Keep Existing Venue</option>
                            {venues.map(venue => <option key={venue._id} value={venue._id}>{venue.name}{venue.location ? ` · ${venue.location}` : ""}</option>)}
                          </select>
                        </label>
                      </div>
                      {scheduleErrorBox}
                      <p className={"rounded-xl border p-3 text-xs " + t.note}>
                        {decision === "resume"
                          ? "Leave the date blank to approve immediate continuation. The saved score, events, phase, clock and elapsed time are preserved. A future date keeps the match Abandoned until that time."
                          : decision === "replay"
                            ? "Leave the date blank to make the replay ready immediately. The previous attempt is archived and the new attempt starts at 0–0 with a fresh clock. The existing venue is reused unless you select another."
                            : "A new kickoff date and time are required. The cancelled fixture returns to Scheduled; the existing venue is reused unless you select another."}
                      </p>
                    </>
                  ) : null}

                  {decision === "official_result" ? (
                    <>
                      <div className={"grid gap-4 rounded-2xl border p-4 " + t.cardOff}>
                        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
                          <div className="flex min-w-0 flex-col items-center gap-2 text-center">
                            <TeamBadge name={home.name} logo={home.logo} tone="gold" size="lg" />
                            <span className="wrap-break-word text-sm font-semibold text-fg">{home.name}</span>
                          </div>
                          <div className="text-center">
                            <p className={"text-[10px] font-bold uppercase tracking-[0.18em] " + t.text}>Original on-field score</p>
                            <p className="font-display text-4xl tabular-nums text-fg sm:text-5xl">
                              {originalOnFieldScore.homeScore}
                              <span className="mx-2 text-faint">–</span>
                              {originalOnFieldScore.awayScore}
                            </p>
                          </div>
                          <div className="flex min-w-0 flex-col items-center gap-2 text-center">
                            <TeamBadge name={away.name} logo={away.logo} tone="gold" size="lg" />
                            <span className="wrap-break-word text-sm font-semibold text-fg">{away.name}</span>
                          </div>
                        </div>
                        <div className="grid gap-3 border-t border-line pt-3 sm:grid-cols-2">
                          <label className="grid gap-1.5 text-sm">
                            Additional goals for {home.name}
                            <input aria-label={"Additional goals for " + home.name} className={fieldClass(meta.tone, "min-h-11 w-full")} type="number" min={0} step={1} inputMode="numeric" value={homeAdjustment} onChange={event => { updateAdjustmentInput("home", event.target.value); clearError("official_result"); }} />
                          </label>
                          <label className="grid gap-1.5 text-sm">
                            Additional goals for {away.name}
                            <input aria-label={"Additional goals for " + away.name} className={fieldClass(meta.tone, "min-h-11 w-full")} type="number" min={0} step={1} inputMode="numeric" value={awayAdjustment} onChange={event => { updateAdjustmentInput("away", event.target.value); clearError("official_result"); }} />
                          </label>
                        </div>
                        <div className={"rounded-xl border p-3 " + t.note}>
                          <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-muted">Declared score preview</p>
                          <p className="mt-1 font-display text-3xl font-bold tabular-nums text-fg">
                            {adjustmentValuesValid ? originalOnFieldScore.homeScore + parsedHomeAdjustment : "—"}
                            <span className="mx-2 text-faint">–</span>
                            {adjustmentValuesValid ? originalOnFieldScore.awayScore + parsedAwayAdjustment : "—"}
                          </p>
                        </div>
                        <dl className="grid gap-2 border-t border-line pt-3 text-xs sm:grid-cols-3">
                          <div><dt className="text-muted">Minutes played</dt><dd className="font-semibold text-fg">{match.actualStartedAt ? Math.floor(Object.values(match.clock.periodElapsedSecondsByPeriod).reduce((total, value) => total + value, 0) / 60) + " min" : "Not started"}</dd></div>
                          <div><dt className="text-muted">Current phase</dt><dd className="font-semibold text-fg">{match.phase ? match.phase.replaceAll("_", " ").replace(/\\b\\w/g, value => value.toUpperCase()) : "Not started"}</dd></div>
                          <div><dt className="text-muted">Match events</dt><dd className="font-semibold text-fg">{match.goals.length} goals · {(match.cards ?? []).length} cards</dd></div>
                        </dl>
                      </div>
                      {officialResultErrorBox}
                      <p className={"rounded-xl border p-3 text-xs " + t.note}>
                        Enter any additional goals included in the declared score. Zero is valid for either team. Recorded on-field goals and cards remain unchanged; the Official Result does not create player goals or timeline events.
                      </p>
                    </>
                  ) : null}

                  {decision === "void" ? (
                    <>
                      {voidErrorBox}
                      <p className={"rounded-xl border p-3 text-xs " + t.note}>
                        This fixture will not award points, goals, matches played or player statistics.
                      </p>
                    </>
                  ) : null}

                  <label className="grid gap-1.5 text-sm">
                    {decision === "official_result" ? "Official Result Reason" : "Decision Reason"}
                    <Textarea
                      className={t.input}
                      value={reason}
                      onChange={event => {
                        setReason(event.target.value);
                        clearError("reason");
                      }}
                      minLength={3}
                      maxLength={200}
                      placeholder={decision === "official_result" ? "Record the reason for the declared result" : "Record the decision and reason"}
                    />
                  </label>

                  {sharedErrorBox}

                  <div className={"flex flex-wrap items-center justify-between gap-3 border-t pt-4 " + t.divider}>
                    <span className="text-xs text-muted">{reason.trim().length}/200 · recorded in match history</span>
                    <Button
                      disabled={saving || (decision === "reschedule" && (!kickoffAt || loadingVenues)) || (decision === "official_result" && !adjustmentValuesValid) || reason.trim().length < 3}
                      onClick={() => void submit()}
                    >
                      {saving ? (decision === "official_result" ? "Declaring Official Result…" : "Saving Match Decision…") : decision === "official_result" ? "Declare Official Result" : "Save Match Decision"}
                    </Button>
                  </div>
                </div>
              </div>
            </div>
            ) : null}
          </>
        ) : null}

        {/* ── Resume (accent) ───────────────────────────────────────── */}
        {canResume ? (
          <div className={glassBase + TONES.accent.glass}>
            <Glow tone="accent" />
            <div className="relative grid gap-3">
              <div className="flex items-start justify-between gap-3">
                <ToneHeader
                  tone="accent"
                  icon={<ToneIcon d={ICONS.clock} />}
                  title="Continuation approved"
                  description={!resolution?.scheduledAt
                    ? "Immediate continuation is approved. Start from the saved match state when the referee is ready."
                    : due
                      ? "The approved restart time has arrived. Start the continuation when the referee is ready."
                      : `Available from ${new Date(resolution.scheduledAt).toLocaleString()}.`}
                />
                <span className={pillClass(due ? "success" : "accent")}>{due ? "Ready" : "Scheduled"}</span>
              </div>
              {!canDecide ? errorBox : null}
              <div className="flex justify-end">
                <Button disabled={saving || !due} onClick={() => void resume()}>
                  {saving ? "Starting…" : "Resume Match"}
                </Button>
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </CollapsibleSection>
  );
}