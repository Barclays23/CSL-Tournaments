import { useEffect, useMemo, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { CollapsibleSection } from "@/components/ui/CollapsibleSection";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { Textarea } from "@/components/ui/Textarea";
import { ICONS, TONES, ToneIcon } from "@/components/ui/Tones";
import {
  changeSeasonMatchStatus,
  completeSeasonMatch,
  pauseSeasonMatchClock,
  rescheduleSeasonMatch,
  resumeSeasonMatchClock,
  startSeasonMatch,
  undoSeasonMatchStart,
  transitionSeasonMatchPhase,
} from "@/services/seasonMatchService";
import type {
  MatchPauseReason,
  MatchPhaseAction,
  SeasonMatch,
} from "@/types/seasonMatch.types";
import { formatDate, formatTime, fromDateTimeInput } from "@/utils/formatDate";
import {
  formatMatchClock,
  getAvailableEventPeriods,
  getMatchPauseDetails,
  isTimedPlayingMatchPhase,
  getMatchPhaseLabel,
  getMatchPhaseTransitionDetails,
  getPeriodElapsedSeconds,
  getPeriodLabel,
} from "@/utils/matchTiming";
import { refId } from "@/utils/refs";

type ModalAction =
  "postpone" | "cancel" | "abandon" | "reschedule" | "pause" | "undo_start";

const PHASE_ACTION: Partial<
  Record<NonNullable<SeasonMatch["phase"]>, MatchPhaseAction>
> = {
  first_half: "half_time",
  half_time: "start_second_half",
  second_half: "regular_full_time",
  extra_time_first_half: "extra_time_half_time",
  extra_time_half_time: "start_extra_time_second_half",
  extra_time_second_half: "end_extra_time",
};

const PHASE_ACTION_LABEL: Record<MatchPhaseAction, string> = {
  half_time: "Half Time",
  start_second_half: "Restart Second Half",
  regular_full_time: "Regular Full Time",
  start_extra_time: "Start Extra Time",
  extra_time_half_time: "End First Half Extra Time",
  start_extra_time_second_half: "Restart Second Half Extra Time",
  end_extra_time: "Finish Extra Time",
  start_penalty_shootout: "Start Penalty Shootout",
  complete_penalty_shootout: "Finish Penalty Shootout",
};

function statusLabel(status: SeasonMatch["status"]): string {
  return status === "scheduled"
    ? "Scheduled"
    : status === "live"
      ? "Live"
      : status === "completed"
        ? "Completed"
        : status === "postponed"
          ? "Postponed"
          : status === "cancelled"
            ? "Cancelled"
            : "Abandoned";
}

function isTimedPhase(phase: SeasonMatch["phase"]): boolean {
  return (
    phase === "first_half" ||
    phase === "second_half" ||
    phase === "extra_time_first_half" ||
    phase === "extra_time_second_half"
  );
}

function scoreOf(match: SeasonMatch): { home: number; away: number } {
  const home = refId(match.homeSeasonTeamRef);
  const away = refId(match.awaySeasonTeamRef);
  return {
    home: match.goals.filter(
      (goal) => refId(goal.scoringSeasonTeamRef) === home,
    ).length,
    away: match.goals.filter(
      (goal) => refId(goal.scoringSeasonTeamRef) === away,
    ).length,
  };
}

export function MatchStatusManager({
  seasonId,
  match,
  isAdmin,
  onMatchUpdated,
}: {
  seasonId: string;
  match: SeasonMatch;
  isAdmin: boolean;
  onMatchUpdated: (updatedMatch: SeasonMatch) => void;
}) {
  const [now, setNow] = useState(() => Date.now());
  const [saving, setSaving] = useState(false);
  const [activeModal, setActiveModal] = useState<ModalAction | null>(null);
  const [reason, setReason] = useState("");
  const [pauseReason, setPauseReason] = useState<MatchPauseReason>("player_injury");
  const [pauseDetails, setPauseDetails] = useState("");
  const [newKickoff, setNewKickoff] = useState("");
  const [submitError, setSubmitError] = useState("");
  const [phaseError, setPhaseError] = useState("");

  useEffect(() => {
    if (!match.clock.isRunning) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [match.clock.isRunning]);

  const score = useMemo(() => scoreOf(match), [match]);
  const tied = score.home === score.away;
  const timedPhase = isTimedPhase(match.phase);
  const displayedPeriod = timedPhase
    ? (match.phase as NonNullable<SeasonMatch["phase"]> &
        (
          | "first_half"
          | "second_half"
          | "extra_time_first_half"
          | "extra_time_second_half"
        ))
    : (getAvailableEventPeriods(match).at(-1) ?? null);
  const periodMinutes = displayedPeriod?.startsWith("extra_time_")
    ? match.decidingRules.extraTime.durationMinutes / 2
    : match.matchDurationMinutes / 2;
  const hasStartedClock = Boolean(match.actualStartedAt);
  const pausedDetails = getMatchPauseDetails(match);
  const phaseTransitions = getMatchPhaseTransitionDetails(match);
  const canAdvanceTimedPhase =
    match.clock.isRunning && Boolean(match.clock.clockStartedAt);
  const hasRecordedMatchEvent =
    match.goals.length + (match.cards?.length ?? 0) > 0 ||
    (match.eventAuditHistory ?? []).some(
      (entry) => entry.eventType === "goal" || entry.eventType === "card",
    );
  const hasShootoutHistory =
    Boolean(match.penaltyShootout) ||
    (match.auditHistory ?? []).some(
      (entry) =>
        entry.action === "shootout_update" ||
        entry.newValue.phase === "penalty_shootout" ||
        entry.newValue.phase === "penalty_shootout_completed",
    );
  const hasPhaseProgress = (match.auditHistory ?? []).some(
    (entry) =>
      entry.action === "phase_transition" ||
      entry.action === "phase_correction",
  );
  const canUndoStart =
    match.status === "live" &&
    match.phase === "first_half" &&
    Boolean(match.actualStartedAt) &&
    !match.clock.isRunning &&
    !match.clock.clockStartedAt &&
    !hasRecordedMatchEvent &&
    !hasShootoutHistory &&
    !hasPhaseProgress &&
    match.clock.periodElapsedSecondsByPeriod.secondHalf === 0 &&
    match.clock.periodElapsedSecondsByPeriod.extraTimeFirstHalf === 0 &&
    match.clock.periodElapsedSecondsByPeriod.extraTimeSecondHalf === 0 &&
    (match.statusHistory ?? []).length === 1 &&
    match.statusHistory?.[0]?.fromStatus === "scheduled" &&
    match.statusHistory?.[0]?.toStatus === "live";
  const canManage =
    isAdmin && !["completed", "cancelled", "abandoned"].includes(match.status);

  const apply = (updated: SeasonMatch, message: string) => {
    onMatchUpdated(updated);
    toast.success(message);
    setPhaseError("");
  };

  const runPhase = async (action: MatchPhaseAction) => {
    setSaving(true);
    setPhaseError("");
    try {
      const response = await transitionSeasonMatchPhase(
        seasonId,
        match._id,
        action,
      );
      apply(response.data, `${PHASE_ACTION_LABEL[action]} confirmed`);
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Unable to change the Match phase.";
      setPhaseError(message);
      toast.error(message);
    } finally {
      setSaving(false);
    }
  };

  const runSimple = async (
    action: "start" | "resume" | "complete" | "resume_postponed",
  ) => {
    setSaving(true);
    setPhaseError("");
    try {
      const response =
        action === "start"
          ? await startSeasonMatch(seasonId, match._id)
          : action === "resume"
            ? await resumeSeasonMatchClock(seasonId, match._id)
            : action === "resume_postponed"
              ? await changeSeasonMatchStatus(seasonId, match._id, {
                  action: "resume",
                })
              : await completeSeasonMatch(seasonId, match._id);
      const labels = {
        start: "Match started",
        resume: "Clock resumed",
        complete: "Match completed",
        resume_postponed: "Postponed Match resumed",
      };
      apply(response.data, labels[action]);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Unable to update the Match.";
      setPhaseError(message);
      toast.error(message);
    } finally {
      setSaving(false);
    }
  };

  const openModal = (action: ModalAction) => {
    setActiveModal(action);
    setReason("");
    setPauseReason("player_injury");
    setPauseDetails("");
    setNewKickoff("");
    setSubmitError("");
  };

  const submitModal = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!activeModal) return;
    const normalizedReason = reason.trim();
    if (
      activeModal !== "reschedule" &&
      activeModal !== "pause" &&
      normalizedReason.length < 3
    ) {
      setSubmitError("A reason with at least 3 characters is required.");
      return;
    }
    if (activeModal === "pause" && pauseReason === "other" && pauseDetails.trim().length < 3) {
      setSubmitError("Please describe the reason (at least 3 characters).");
      return;
    }
    if (activeModal === "reschedule" && !newKickoff) {
      setSubmitError("Choose the new date and kick-off time.");
      return;
    }
    setSaving(true);
    setSubmitError("");
    try {
      const response =
        activeModal === "reschedule"
          ? await rescheduleSeasonMatch(seasonId, match._id, {
              kickoffAt: fromDateTimeInput(newKickoff),
            })
          : activeModal === "pause"
            ? await pauseSeasonMatchClock(seasonId, match._id, {
                reason: pauseReason,
                ...(pauseDetails.trim()
                  ? { details: pauseDetails.trim() }
                  : {}),
              })
            : activeModal === "undo_start"
              ? await undoSeasonMatchStart(seasonId, match._id, {
                  reason: normalizedReason,
                })
              : await changeSeasonMatchStatus(seasonId, match._id, {
                  action: activeModal,
                  reason: normalizedReason,
                });
      apply(
        response.data,
        activeModal === "reschedule"
          ? "Match rescheduled"
          : activeModal === "pause"
            ? "Match clock paused"
            : activeModal === "undo_start"
              ? "Accidental Match start undone"
              : `Match ${activeModal}ed`,
      );
      setActiveModal(null);
      setReason("");
      setNewKickoff("");
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Unable to update Match status.";
      setSubmitError(message);
      toast.error(message);
    } finally {
      setSaving(false);
    }
  };

  const primaryPhaseAction = PHASE_ACTION[match.phase ?? "full_time"];
  const regularOutcome = !tied
    ? "complete"
    : match.stage === "group"
      ? "complete"
      : match.decidingRules.extraTime.isAllowed
        ? "extra_time"
        : match.decidingRules.penaltyShootout.isAllowed
          ? "penalty_shootout"
          : "complete";
  const extraTimeOutcome = !tied
    ? "complete"
    : match.decidingRules.penaltyShootout.isAllowed
      ? "penalty_shootout"
      : "complete";
  const canCompleteShootout = Boolean(
    match.penaltyShootout &&
    match.penaltyShootout.status === "pending" &&
    match.penaltyShootout.homeTeamScore !== match.penaltyShootout.awayTeamScore,
  );
  const phaseAction =
    match.phase === "regular_full_time"
      ? regularOutcome === "extra_time"
        ? "start_extra_time"
        : regularOutcome === "penalty_shootout"
          ? "start_penalty_shootout"
          : null
      : match.phase === "extra_time_completed"
        ? extraTimeOutcome === "penalty_shootout"
          ? "start_penalty_shootout"
          : null
        : match.phase === "penalty_shootout"
          ? canCompleteShootout
            ? "complete_penalty_shootout"
            : null
          : primaryPhaseAction;

  const canComplete =
    match.status === "live" &&
    Boolean(match.actualStartedAt) &&
    !match.clock.isRunning &&
    !match.clock.clockStartedAt &&
    (match.phase === "regular_full_time"
      ? regularOutcome === "complete"
      : match.phase === "extra_time_completed"
        ? extraTimeOutcome === "complete"
        : match.phase === "penalty_shootout_completed");
  const canPostpone =
    match.status === "scheduled" ||
    (match.status === "live" &&
      !match.clock.isRunning &&
      !match.clock.clockStartedAt);
  const canCancel =
    (match.status === "scheduled" || match.status === "postponed") &&
    !match.actualStartedAt;
  const canAbandon =
    (match.status === "live" || match.status === "postponed") &&
    Boolean(match.actualStartedAt);
  const canReschedule = match.status === "postponed" && !match.actualStartedAt;
  const canResumePostponed =
    match.status === "postponed" && Boolean(match.actualStartedAt);

  // Tones: card = success, clock readout = gold, guidance = info, modal = primary
  const tGuide = TONES.info;
  const tModal = TONES.primary;

  const periodSummary =
    match.phase === "penalty_shootout" ||
    match.phase === "penalty_shootout_completed"
      ? "Penalty Shootout (no timed clock)"
      : displayedPeriod
        ? `Period · ${getPeriodLabel(displayedPeriod)} · ${periodMinutes} minutes`
        : `Regular Match · ${match.matchDurationMinutes} minutes total`;

  return (
    <>
      <CollapsibleSection
        title="Match Status & Clock"
        description={
          <span className="flex flex-col gap-0.5">
            <span>Match status · {statusLabel(match.status)}</span>
            <span>Phase · {getMatchPhaseLabel(match.phase)}</span>
            <span>{periodSummary}</span>
            {match.actualStartedAt ? (
              <span>
                Actual kickoff · {formatDate(match.actualStartedAt)} ·{" "}
                {formatTime(match.actualStartedAt)}
              </span>
            ) : null}
            {pausedDetails ? (
              <span className="text-gold">
                Clock paused · {pausedDetails.reason ?? "Reason not recorded"} ·{" "}
                {formatTime(pausedDetails.pausedAt)}
              </span>
            ) : null}
          </span>
        }
        icon={ICONS.clock}
        tone="success"
        className="mt-4"
        meta={
          <>
            <span
              className={`rounded-full border px-3 py-1 text-xs font-bold ${
                match.status === "live"
                  ? TONES.success.pill
                  : match.status === "postponed"
                    ? TONES.gold.pill
                    : "border-line bg-surface text-muted"
              }`}
            >
              {statusLabel(match.status)}
            </span>
            <span
              className={`rounded-full border px-3 py-2 font-display text-xl font-bold tabular-nums sm:text-2xl ${match.status === "live" && match.clock.isRunning ? TONES.gold.pill : "border-line bg-surface text-muted"}`}
              title="Current match clock"
            >
              {match.status === "live" || match.status === "completed"
                ? hasStartedClock
                  ? formatMatchClock(match, now)
                  : "Not started"
                : match.actualStartedAt
                  ? "Clock stopped"
                  : "Not started"}
              {match.status === "live" && isTimedPlayingMatchPhase(match.phase)
                ? ` · ${match.clock.isRunning ? "Clock Running" : pausedDetails ? "Clock Paused" : "Clock Stopped"}`
                : ""}
            </span>
          </>
        }
      >
        <div className="grid gap-4 lg:grid-cols-2">
          <section
            className={`rounded-xl border p-4 backdrop-blur-md ${TONES.success.section}`}
          >
            <div className="mb-4">
              <h3 className="font-display text-base font-semibold text-fg">
                Match Status
              </h3>
              <p className="mt-1 text-xs text-muted">
                Manage the fixture lifecycle: start, postpone, resume,
                reschedule, cancel or abandon.
              </p>
            </div>

            {match.status === "scheduled" && canManage ? (
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  disabled={saving}
                  onClick={() => void runSimple("start")}
                >
                  Start Match
                </Button>
                <Button
                  size="sm"
                  variant="surface"
                  disabled={saving}
                  onClick={() => openModal("postpone")}
                >
                  Postpone Match
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  disabled={saving}
                  onClick={() => openModal("cancel")}
                >
                  Cancel Match
                </Button>
              </div>
            ) : null}

            {match.status === "live" && canManage ? (
              <div className="flex flex-wrap items-center gap-2">
                {canPostpone ? (
                  <Button
                    size="sm"
                    variant="surface"
                    disabled={saving}
                    onClick={() => openModal("postpone")}
                  >
                    Postpone Match
                  </Button>
                ) : null}
                {canUndoStart ? (
                  <Button
                    size="sm"
                    variant="surface"
                    disabled={saving}
                    onClick={() => openModal("undo_start")}
                  >
                    Undo accidental start
                  </Button>
                ) : null}
                {canAbandon ? (
                  <Button
                    size="sm"
                    variant="danger"
                    disabled={saving}
                    onClick={() => openModal("abandon")}
                  >
                    Abandon Match
                  </Button>
                ) : null}
                {canComplete ? (
                  <Button
                    size="sm"
                    variant="accent"
                    disabled={saving}
                    onClick={() => void runSimple("complete")}
                  >
                    Complete Match
                  </Button>
                ) : null}
                {!canPostpone ? (
                  <p className="self-center text-xs text-muted">
                    Pause the clock in Match Phases & Clock before postponing
                    this Match.
                  </p>
                ) : null}
              </div>
            ) : null}

            {match.status === "postponed" && canManage ? (
              <div className="flex flex-wrap gap-2">
                {canResumePostponed ? (
                  <Button
                    size="sm"
                    disabled={saving}
                    onClick={() => void runSimple("resume_postponed")}
                  >
                    Resume same Match
                  </Button>
                ) : null}
                {canReschedule ? (
                  <Button
                    size="sm"
                    variant="surface"
                    disabled={saving}
                    onClick={() => openModal("reschedule")}
                  >
                    Reschedule Match
                  </Button>
                ) : null}
                {canCancel ? (
                  <Button
                    size="sm"
                    variant="danger"
                    disabled={saving}
                    onClick={() => openModal("cancel")}
                  >
                    Cancel Match
                  </Button>
                ) : null}
                {canAbandon ? (
                  <Button
                    size="sm"
                    variant="danger"
                    disabled={saving}
                    onClick={() => openModal("abandon")}
                  >
                    Abandon Match
                  </Button>
                ) : null}
              </div>
            ) : null}

            {match.status === "completed" ? (
              <p className="text-sm text-muted">
                This Match is completed. Its status cannot be changed through
                normal controls.
              </p>
            ) : null}
            {match.status === "abandoned" || match.status === "cancelled" ? (
              <p className="text-sm text-muted">
                This Match is terminal and cannot be reopened through normal
                controls.
              </p>
            ) : null}
            {!canManage &&
            !["completed", "abandoned", "cancelled"].includes(match.status) ? (
              <p className="text-sm text-muted">
                Match status operations are unavailable for this season in its
                current lifecycle state.
              </p>
            ) : null}
          </section>

          <section
            className={`rounded-xl border p-4 backdrop-blur-md ${TONES.gold.section}`}
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-semibold text-fg">
                  Match Phases & Clock
                </h3>
                <p className="mt-1 text-xs text-muted">
                  Control the match clock and progress through each playing
                  phase.
                </p>
                <p className="mt-2 text-xs font-semibold text-muted">
                  Current phase · {getMatchPhaseLabel(match.phase)}
                </p>
                {pausedDetails ? (
                  <p className="mt-2 rounded-lg border border-gold/30 bg-gold/5 px-3 py-2 text-xs text-gold">
                    Clock paused for{" "}
                    {pausedDetails.reason ?? "Reason not recorded"} ·{" "}
                    {formatDate(pausedDetails.pausedAt)}{" "}
                    {formatTime(pausedDetails.pausedAt)}
                  </p>
                ) : null}
                {match.actualStartedAt ? (
                  <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {(
                      [
                        "first_half",
                        "second_half",
                        "extra_time_first_half",
                        "extra_time_second_half",
                      ] as const
                    ).map((period) => {
                      const isExtra = period.startsWith("extra_time_");
                      const extraApplicable =
                        match.stage !== "group" &&
                        match.decidingRules.extraTime.isAllowed;
                      const periodReached =
                        getAvailableEventPeriods(match).includes(period);
                      if (isExtra && !extraApplicable && !periodReached)
                        return null;
                      const elapsed = getPeriodElapsedSeconds(
                        match,
                        period,
                        now,
                      );
                      const visible =
                        periodReached ||
                        elapsed > 0 ||
                        (match.clock.isRunning && match.phase === period);
                      if (!visible) return null;
                      const total =
                        Math.floor(elapsed / 60)
                          .toString()
                          .padStart(2, "0") +
                        ":" +
                        Math.floor(elapsed % 60)
                          .toString()
                          .padStart(2, "0");
                      return (
                        <div
                          key={period}
                          className="rounded-lg border border-line/70 bg-surface/50 px-2.5 py-2"
                        >
                          <span className="block text-[10px] text-muted">
                            {getPeriodLabel(period)}
                          </span>
                          <span className="font-display text-base tabular-nums text-fg">
                            {total}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                ) : null}
                {match.status === "live" &&
                match.clock.isRunning &&
                timedPhase ? (
                  <p
                    role="timer"
                    className="mt-2 font-display text-lg font-bold tabular-nums text-gold sm:text-xl"
                  >
                    Current running clock · {formatMatchClock(match, now)}
                  </p>
                ) : null}
                {phaseTransitions.length ? (
                  <ol className="mt-3 grid gap-1 border-l border-line pl-3 text-xs text-muted">
                    {phaseTransitions.map((transition, index) => (
                      <li key={`${transition.timestamp}:${index}`}>
                        <span className="font-semibold text-fg">
                          {transition.phase}
                        </span>{" "}
                        · {formatDate(transition.timestamp)}{" "}
                        {formatTime(transition.timestamp)}
                      </li>
                    ))}
                  </ol>
                ) : null}
              </div>
            </div>

            {match.status === "live" && canManage ? (
              <div className="mt-4 border-t border-gold/25 pt-4">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">
                  Phase operations
                </p>
                <div className="flex flex-wrap gap-2">
                  {timedPhase && match.clock.isRunning ? (
                    <Button
                      size="sm"
                      variant="surface"
                      disabled={saving}
                      onClick={() => openModal("pause")}
                    >
                      Pause Clock
                    </Button>
                  ) : null}
                  {timedPhase && !match.clock.isRunning ? (
                    <Button
                      size="sm"
                      variant="surface"
                      disabled={saving}
                      onClick={() => void runSimple("resume")}
                    >
                      Resume Clock
                    </Button>
                  ) : null}
                  {timedPhase && !match.clock.isRunning ? (
                    <p className="self-center text-xs text-muted">
                      The Match clock is paused. Resume the clock before
                      changing the Match phase.
                    </p>
                  ) : null}
                  {phaseAction ? (
                    <Button
                      size="sm"
                      variant="accent"
                      disabled={saving || (timedPhase && !canAdvanceTimedPhase)}
                      onClick={() => void runPhase(phaseAction)}
                    >
                      {PHASE_ACTION_LABEL[phaseAction]}
                    </Button>
                  ) : null}
                </div>
                {!phaseAction && !canComplete && !timedPhase ? (
                  <p className="mt-2 text-xs text-muted">
                    No phase transition is currently available. Check the
                    deciding rules and shootout status.
                  </p>
                ) : null}
              </div>
            ) : (
              <p className="mt-4 border-t border-gold/25 pt-3 text-xs text-muted">
                Phase operations become available after the Match is started or
                resumed.
              </p>
            )}
          </section>
        </div>

        <div
          className={`mt-4 rounded-xl border p-3 text-xs leading-relaxed backdrop-blur-md ${tGuide.section}`}
        >
          <p
            className={`flex items-center gap-1.5 font-semibold ${tGuide.text}`}
          >
            <ToneIcon d={ICONS.info} />
            Administrator guidance
          </p>
          <ul className="mt-1 list-disc space-y-1 pl-4 text-muted marker:text-info">
            <li>
              Complete only after all required phases and deciding stages have
              been resolved.
            </li>
            <li>
              Postpone when the same Match will resume later or be rescheduled.
              A running clock must be paused first.
            </li>
            <li>Abandon a started Match that will not resume.</li>
            <li>Cancel only before the Match starts.</li>
            <li>
              Pause does not change Match status or phase. Paused time is
              excluded when the clock resumes.
            </li>
          </ul>
        </div>
        {phaseError ? (
          <p className="mt-3 text-sm text-danger" role="alert">
            {phaseError}
          </p>
        ) : null}
        {match.status === "abandoned" || match.status === "cancelled" ? (
          <p className="mt-3 text-sm text-muted">
            This Match is terminal and cannot be reopened through normal
            controls.
          </p>
        ) : null}
      </CollapsibleSection>

      <Modal
        open={activeModal !== null}
        title={
          activeModal === "reschedule"
            ? "Reschedule Match"
            : activeModal === "pause"
              ? "Pause Match Clock"
              : activeModal === "undo_start"
                ? "Undo Accidental Start"
                : activeModal
                  ? `${activeModal[0].toUpperCase()}${activeModal.slice(1)} Match`
                  : "Match action"
        }
        description={
          activeModal === "reschedule"
            ? "Only a fixture postponed before kickoff can receive a new scheduled kickoff."
            : activeModal === "pause"
              ? "Choose why the referee has paused play. This reason and time are recorded in Match history."
              : activeModal === "undo_start"
                ? "This resets an accidental kickoff only when no play has progressed. The correction reason is retained in the audit history."
                : "A reason is required and will be retained in the Match history."
        }
        onClose={() => {
          if (!saving) {
            setActiveModal(null);
            setSubmitError("");
          }
        }}
      >
        {activeModal ? (
          <form
            className="grid gap-4"
            onSubmit={(event) => void submitModal(event)}
          >
            <div
              className={`rounded-xl border p-3 ${tModal.section} ${tModal.labels}`}
            >
              {activeModal === "pause" ? (
                <div className="grid gap-3">
                  <label className="grid gap-1.5 text-sm">
                    Pause reason
                    <select
                      className={tModal.input}
                      value={pauseReason}
                      onChange={(event) =>
                        setPauseReason(event.target.value as MatchPauseReason)
                      }
                    >
<optgroup label="Medical">
  <option value="player_injury">Player Injury</option>
  <option value="serious_injury">Serious Injury</option>
  <option value="medical_emergency">Medical Emergency</option>
</optgroup>
<optgroup label="Weather & Ground">
  <option value="heavy_rain">Heavy Rain</option>
  <option value="lightning_thunderstorm">Lightning / Thunderstorm</option>
  <option value="strong_wind">Strong Wind</option>
  <option value="poor_ground_conditions">Poor Ground Conditions</option>
  <option value="floodlight_failure">Floodlight Failure</option>
</optgroup>
<optgroup label="Players & Team Fights">
  <option value="player_fight">Player Fight</option>
  <option value="fight_between_teams">Fight Between Teams</option>
  <option value="argument_between_players">Argument Between Players</option>
  <option value="fight_involving_substitutes_or_officials">Fight Involving Substitutes or Officials</option>
</optgroup>
<optgroup label="Referee Decisions & Disputes">
  <option value="goal_controversy">Goal Controversy</option>
  <option value="offside_controversy">Offside Controversy</option>
  <option value="penalty_decision_dispute">Penalty Decision Dispute</option>
  <option value="referee_decision_dispute">Referee Decision Dispute</option>
</optgroup>
<optgroup label="Discipline & Security">
  <option value="crowd_disturbance">Crowd Disturbance</option>
  <option value="spectator_entered_ground">Spectator Entered the Ground</option>
  <option value="security_issue">Security Issue</option>
</optgroup>
<optgroup label="Officials & Equipment">
  <option value="referee_consultation">Referee Consultation</option>
  <option value="player_equipment_issue">Player Equipment Issue</option>
  <option value="goal_net_issue">Goal / Net Issue</option>
  <option value="technical_issue">Technical Issue</option>
</optgroup>
<optgroup label="Other">
  <option value="other">Other Reason</option>
</optgroup>
                    </select>
                  </label>
                  <label className="grid gap-1.5 text-sm">
                    Additional details {pauseReason === "other" ? "(required)" : "(optional)"}
                    <Textarea
                      className={tModal.input}
                      required={pauseReason === "other"}
                      minLength={pauseReason === "other" ? 3 : undefined}
                      maxLength={500}
                      value={pauseDetails}
                      onChange={(event) => setPauseDetails(event.target.value)}
                      placeholder={pauseReason === "other" ? "Please describe the reason." : "Add a short explanation if needed."}
                    />
                    <span className="text-xs text-muted-foreground">
                      Add details if needed. A description is required for Other Reason.
                    </span>
                  </label>
                </div>
              ) : activeModal === "reschedule" ? (
                <label className="grid gap-1.5 text-sm">
                  New kickoff
                  <Input
                    className={tModal.input}
                    type="datetime-local"
                    required
                    value={newKickoff}
                    onChange={(event) => setNewKickoff(event.target.value)}
                  />
                </label>
              ) : (
                <label className="grid gap-1.5 text-sm">
                  Reason
                  <Textarea
                    className={tModal.input}
                    required
                    minLength={3}
                    maxLength={500}
                    value={reason}
                    onChange={(event) => setReason(event.target.value)}
                    placeholder={`Why is this Match being ${activeModal}?`}
                  />
                </label>
              )}
            </div>
            {submitError ? (
              <p className="text-sm text-danger" role="alert">
                {submitError}
              </p>
            ) : null}
            <div className="flex justify-end gap-2 border-t border-line pt-3">
              <Button
                type="button"
                variant="surface"
                disabled={saving}
                onClick={() => setActiveModal(null)}
              >
                Back
              </Button>
              <Button
                type="submit"
                variant={
                  activeModal === "cancel" || activeModal === "abandon"
                    ? "danger"
                    : "primary"
                }
                disabled={
                  saving ||
                  (activeModal === "reschedule"
                    ? !newKickoff
                    : activeModal === "pause"
                      ? pauseDetails.trim().length > 0 &&
                        pauseDetails.trim().length < 3
                      : reason.trim().length < 3)
                }
              >
                {saving ? "Saving…" : "Confirm"}
              </Button>
            </div>
          </form>
        ) : null}
      </Modal>
    </>
  );
}
