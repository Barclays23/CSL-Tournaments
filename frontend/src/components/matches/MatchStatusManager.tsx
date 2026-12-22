import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { CollapsibleSection } from "@/components/ui/CollapsibleSection";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { Textarea } from "@/components/ui/Textarea";
import {
  ICONS,
  TONES,
  ToneHeader,
  ToneIcon,
  pillClass,
  type Tone,
} from "@/components/ui/Tones";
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
import type { MatchPhaseAction, SeasonMatch } from "@/types/seasonMatch.types";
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
import { getPenaltyShootoutKickProgress } from "@/utils/penaltyShootout";
import { getMatchInterruptionActions } from "@/utils/matchInterruptionRules";
import { PauseClockModal, type PauseClockPayload } from "./PauseClockModal";
import { MatchTossDecisionSection } from "./MatchTossDecisionSection";

type ModalAction =
  | "postpone"
  | "cancel"
  | "abandon"
  | "reschedule"
  | "undo_start";

type SimpleMatchAction = "start" | "resume" | "complete" | "resume_postponed";

type TimedPeriod =
  | "first_half"
  | "second_half"
  | "extra_time_first_half"
  | "extra_time_second_half";

interface MatchStatusManagerProps {
  readonly seasonId: string;
  readonly match: SeasonMatch;
  readonly isAdmin: boolean;
  readonly canReopenShootout: boolean;
  readonly onReopenShootout: () => void;
  readonly savingShootout: boolean;
  readonly shootoutOnFieldScoreIsLevel: boolean;
  readonly onMatchUpdated: (updatedMatch: SeasonMatch) => void;
}

interface PhaseStep {
  readonly label: string;
  readonly index: number;
}

interface PeriodTimerCard {
  readonly period: TimedPeriod;
  readonly text: string;
  readonly active: boolean;
}

const TIMED_PERIODS: readonly TimedPeriod[] = [
  "first_half",
  "second_half",
  "extra_time_first_half",
  "extra_time_second_half",
];

const BREAK_PHASES: ReadonlySet<string> = new Set([
  "half_time",
  "regular_full_time",
  "full_time",
  "extra_time_half_time",
  "extra_time_completed",
  "penalty_shootout",
  "penalty_shootout_completed",
]);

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

const SIMPLE_ACTION_LABELS: Record<SimpleMatchAction, string> = {
  start: "Match started",
  resume: "Clock resumed",
  complete: "Match completed",
  resume_postponed: "Postponed Match resumed",
};

function statusLabel(status: SeasonMatch["status"]): string {
  switch (status) {
    case "scheduled":
      return "Scheduled";
    case "live":
      return "Live";
    case "completed":
      return "Completed";
    case "postponed":
      return "Postponed";
    case "cancelled":
      return "Cancelled";
    default:
      return "Abandoned";
  }
}

function isTimedPhase(phase: SeasonMatch["phase"]): phase is TimedPeriod {
  return (
    phase === "first_half" ||
    phase === "second_half" ||
    phase === "extra_time_first_half" ||
    phase === "extra_time_second_half"
  );
}

/** Maps the saved phase to a step index in the progress track. */
function phaseStepIndex(phase: SeasonMatch["phase"]): number {
  if (!phase) return -1;
  if (phase === "first_half") return 0;
  if (phase === "half_time") return 1;
  if (phase === "second_half") return 2;
  if (phase === "regular_full_time" || phase === "full_time") return 3;
  if (phase.startsWith("extra_time")) return 4;
  if (phase.startsWith("penalty_shootout")) return 5;
  return -1;
}

function getModalTitle(action: ModalAction | null): string {
  if (action === "reschedule") return "Reschedule Match";
  if (action === "undo_start") return "Undo Accidental Start";
  if (action) return `${action[0].toUpperCase()}${action.slice(1)} Match`;
  return "Match action";
}

function getModalDescription(action: ModalAction | null): string {
  if (action === "reschedule") {
    return "Only a fixture postponed before kickoff can receive a new scheduled kickoff.";
  }
  if (action === "undo_start") {
    return "This resets an accidental kickoff only when no play has progressed. The correction reason is retained in the audit history.";
  }
  return "A reason is required and will be retained in the Match history.";
}

export function MatchStatusManager({
  seasonId,
  match,
  isAdmin,
  canReopenShootout,
  onReopenShootout,
  savingShootout,
  shootoutOnFieldScoreIsLevel,
  onMatchUpdated,
}: MatchStatusManagerProps) {
  const [now, setNow] = useState(() => Date.now());
  const [saving, setSaving] = useState(false);
  const [activeModal, setActiveModal] = useState<ModalAction | null>(null);
  const [reason, setReason] = useState("");
  const [newKickoff, setNewKickoff] = useState("");
  const [submitError, setSubmitError] = useState("");
  const [phaseError, setPhaseError] = useState("");
  const [pauseOpen, setPauseOpen] = useState(false);
  const [pauseError, setPauseError] = useState("");

  useEffect(() => {
    if (!match.clock.isRunning) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [match.clock.isRunning]);

  const tied = shootoutOnFieldScoreIsLevel;
  const hasStartedShootout =
    Boolean(match.penaltyShootout) ||
    match.phase === "penalty_shootout" ||
    match.phase === "penalty_shootout_completed";
  const shootoutScoreMustBeTied =
    hasStartedShootout ||
    (match.stage !== "group" && match.tieBreakingRules.penaltyShootout.isAllowed);
  const shouldShowShootoutScoreWarning =
    shootoutScoreMustBeTied &&
    !shootoutOnFieldScoreIsLevel &&
    (hasStartedShootout ||
      match.phase === "regular_full_time" ||
      match.phase === "extra_time_completed");

  const timedPhase = isTimedPhase(match.phase);
  const availablePeriods = getAvailableEventPeriods(match);
  const displayedPeriod: TimedPeriod | null = isTimedPhase(match.phase)
    ? match.phase
    : (availablePeriods.at(-1) ?? null);
  const periodMinutes = displayedPeriod?.startsWith("extra_time_")
    ? match.tieBreakingRules.extraTime.durationMinutes / 2
    : match.matchDurationMinutes / 2;

  const hasStartedClock = Boolean(match.actualStartedAt);
  const pausedDetails = getMatchPauseDetails(match);
  const interruptionActions = getMatchInterruptionActions(match);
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
    } catch (error: unknown) {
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

  const runSimple = async (action: SimpleMatchAction) => {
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
      apply(response.data, SIMPLE_ACTION_LABELS[action]);
    } catch (error: unknown) {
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
    setNewKickoff("");
    setSubmitError("");
  };

  const closeModal = () => {
    if (!saving) {
      setActiveModal(null);
      setSubmitError("");
    }
  };

  const submitModal = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!activeModal) return;

    const normalizedReason = reason.trim();
    if (activeModal !== "reschedule" && normalizedReason.length < 3) {
      setSubmitError("A reason with at least 3 characters is required.");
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
          : activeModal === "undo_start"
            ? "Accidental Match start undone"
            : `Match ${activeModal}ed`,
      );
      setActiveModal(null);
      setReason("");
      setNewKickoff("");
    } catch (error: unknown) {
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

  const openPauseModal = () => {
    setPauseError("");
    setPauseOpen(true);
  };

  const closePauseModal = () => {
    setPauseOpen(false);
  };

  const submitPause = async ({
    reason: pauseReason,
    details,
  }: PauseClockPayload) => {
    setSaving(true);
    setPauseError("");
    try {
      const response = await pauseSeasonMatchClock(seasonId, match._id, {
        reason: pauseReason,
        ...(details ? { details } : {}),
      });
      apply(response.data, "Match clock paused");
      setPauseOpen(false);
    } catch (error: unknown) {
      const message =
        error instanceof Error
          ? error.message
          : "Unable to pause the Match clock.";
      setPauseError(message);
      toast.error(message);
    } finally {
      setSaving(false);
    }
  };

  const primaryPhaseAction = PHASE_ACTION[match.phase ?? "full_time"];
  const regularOutcome =
    match.tieRef && match.legNumber === 1
      ? "complete"
      : !tied
        ? "complete"
        : match.stage === "group"
          ? "complete"
          : match.tieBreakingRules.extraTime.isAllowed
            ? "extra_time"
            : match.tieBreakingRules.penaltyShootout.isAllowed
              ? "penalty_shootout"
              : "complete";
  const extraTimeOutcome = !tied
    ? "complete"
    : match.tieBreakingRules.penaltyShootout.isAllowed
      ? "penalty_shootout"
      : "complete";

  const shootoutKickProgress = getPenaltyShootoutKickProgress(
    (match.penaltyShootout?.kicks ?? []).map((kick) =>
      String(kick.seasonTeamRef),
    ),
    refId(match.homeSeasonTeamRef) ?? "",
    refId(match.awaySeasonTeamRef) ?? "",
    match.penaltyShootout
      ? {
          homeTeamScore: match.penaltyShootout.homeTeamScore,
          awayTeamScore: match.penaltyShootout.awayTeamScore,
        }
      : null,
  );

  const canCompleteShootout = Boolean(
    match.penaltyShootout &&
      match.penaltyShootout.status === "pending" &&
      shootoutKickProgress.canComplete &&
      shootoutOnFieldScoreIsLevel,
  );

  const phaseAction: MatchPhaseAction | null | undefined =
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
          ? match.penaltyShootout?.status === "pending"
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
      : match.phase === "full_time"
        ? regularOutcome === "complete"
        : match.phase === "extra_time_completed"
          ? extraTimeOutcome === "complete"
          : match.phase === "penalty_shootout_completed") &&
    !(match.resolutionEligibility?.toss?.eligible ?? false);

  const canPostpone = interruptionActions.canPostpone;
  const canCancel =
    (match.status === "scheduled" || match.status === "postponed") &&
    !match.actualStartedAt;
  const canAbandon = interruptionActions.canAbandon;
  const canReschedule = match.status === "postponed" && !match.actualStartedAt;
  const canResumePostponed =
    match.status === "postponed" && Boolean(match.actualStartedAt);

  const tModal = TONES.primary;

  const periodSummary =
    match.phase === "penalty_shootout" ||
    match.phase === "penalty_shootout_completed"
      ? "Penalty Shootout (no timed clock)"
      : displayedPeriod
        ? `Period · ${getPeriodLabel(displayedPeriod)} · ${periodMinutes} minutes`
        : `Regular Match · ${match.matchDurationMinutes} minutes total`;

  const running = match.status === "live" && match.clock.isRunning;

  const clockLabel =
    match.status === "live" || match.status === "completed"
      ? hasStartedClock
        ? formatMatchClock(match, now)
        : "Not Started"
      : match.actualStartedAt
        ? "Clock Stopped"
        : "Not Started";

  const isBreakPhase = BREAK_PHASES.has(match.phase ?? "");
  const phaseText = getMatchPhaseLabel(match.phase);
  const currentStatusLabel = statusLabel(match.status);

  const metaDisplayLabel =
    match.status !== "abandoned" && isBreakPhase ? phaseText : clockLabel;

  const isClock = metaDisplayLabel === clockLabel;

  const metaTone: Tone = isClock
    ? running
      ? "success"
      : pausedDetails
        ? "gold"
        : "primary"
    : "info";

  const tMeta = TONES[metaTone];

  const statusTone: Tone =
    match.status === "live"
      ? "success"
      : match.status === "postponed"
        ? "gold"
        : "primary";

  const clockState =
    match.status === "live" && isTimedPlayingMatchPhase(match.phase)
      ? running
        ? "Running"
        : pausedDetails
          ? "Paused"
          : "Stopped"
      : null;

  const heroTone = running
    ? TONES.success
    : match.status === "postponed"
      ? TONES.gold
      : TONES.primary;

  const stepIndex = phaseStepIndex(match.phase);

  const steps: readonly PhaseStep[] = [
    { label: "1st Half", index: 0 },
    { label: "Half Time", index: 1 },
    { label: "2nd Half", index: 2 },
    { label: "Full Time", index: 3 },
    ...(match.stage !== "group" &&
    (match.tieBreakingRules.extraTime.isAllowed || stepIndex >= 4)
      ? [{ label: "Extra Time", index: 4 }]
      : []),
    ...(match.stage !== "group" &&
    (match.tieBreakingRules.penaltyShootout.isAllowed || stepIndex >= 5)
      ? [{ label: "Penalties", index: 5 }]
      : []),
  ];

  const periodCards: readonly PeriodTimerCard[] = TIMED_PERIODS.flatMap(
    (period) => {
      const isExtra = period.startsWith("extra_time_");
      const extraApplicable =
        match.stage !== "group" && match.tieBreakingRules.extraTime.isAllowed;
      const periodReached = availablePeriods.includes(period);
      if (isExtra && !extraApplicable && !periodReached) return [];

      const elapsed = getPeriodElapsedSeconds(match, period, now);
      const visible =
        periodReached ||
        elapsed > 0 ||
        (match.clock.isRunning && match.phase === period);
      if (!visible) return [];

      const text =
        String(Math.floor(elapsed / 60)).padStart(2, "0") +
        ":" +
        String(Math.floor(elapsed % 60)).padStart(2, "0");
      return [{ period, text, active: match.phase === period }];
    },
  );

  // Separated UI event handlers
  const handleStartMatch = () => void runSimple("start");
  const handleResumeClock = () => void runSimple("resume");
  const handleCompleteMatch = () => void runSimple("complete");
  const handleResumePostponed = () => void runSimple("resume_postponed");
  const handleOpenPostpone = () => openModal("postpone");
  const handleOpenCancel = () => openModal("cancel");
  const handleOpenAbandon = () => openModal("abandon");
  const handleOpenReschedule = () => openModal("reschedule");
  const handleOpenUndoStart = () => openModal("undo_start");
  const handleRunPhaseAction = () => {
    if (phaseAction) void runPhase(phaseAction);
  };
  const handleKickoffChange = (event: ChangeEvent<HTMLInputElement>) => {
    setNewKickoff(event.target.value);
  };
  const handleReasonChange = (event: ChangeEvent<HTMLTextAreaElement>) => {
    setReason(event.target.value);
  };
  const handleSubmitModalForm = (event: FormEvent<HTMLFormElement>) => {
    void submitModal(event);
  };

  return (
    <>
      <CollapsibleSection
        title="Match Status & Clock"
        description={
          <span className="flex flex-col gap-0.5 leading-snug">
            <span className="@2xl:hidden">
              {currentStatusLabel} · {phaseText}
            </span>
            <span className="hidden @2xl:inline">
              Match Status · {currentStatusLabel}
            </span>
            <span className="hidden @2xl:inline">Match Phase · {phaseText}</span>
            {pausedDetails ? (
              <span className="text-gold">
                Clock Paused · {pausedDetails.reason ?? "Reason not recorded"} ·{" "}
                {formatTime(pausedDetails.pausedAt)}
              </span>
            ) : null}
          </span>
        }
        icon={ICONS.clock}
        tone="success"
        className="mt-4 @container"
        meta={
          <div className="flex flex-col items-end gap-1.5 @2xl:flex-row @2xl:flex-wrap @2xl:items-center @2xl:justify-end @2xl:gap-2">
            {/* Status pill */}
            <span
              className={`${pillClass(statusTone)} shrink-0 whitespace-nowrap uppercase tracking-wide`}
            >
              <span
                aria-hidden="true"
                className={`h-1.5 w-1.5 shrink-0 rounded-full ${TONES[statusTone].dot} ${
                  match.status === "live" ? "animate-pulse" : ""
                }`}
              />
              {currentStatusLabel}
            </span>

            {/* Clock / phase pill */}
            <span
              title={isClock ? "Current Match Clock" : "Current Match Phase"}
              role={isClock && running ? "timer" : undefined}
              className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 backdrop-blur-md @2xl:gap-2 @2xl:px-3 @2xl:py-1 ${tMeta.pill}`}
            >
              <span className="shrink-0 text-[10px] font-bold uppercase tracking-wider opacity-70">
                {isClock ? "Clock" : "Phase"}
              </span>
              <span
                className={`shrink-0 whitespace-nowrap font-display text-xs font-bold text-fg @2xl:text-sm ${
                  isClock ? "tabular-nums" : ""
                }`}
              >
                {metaDisplayLabel}
              </span>
            </span>
          </div>
        }
      >
        <div className="grid min-w-0 gap-4">
          {/* ── Hero: status + live clock ───────────────────────────── */}
          <section
            className={`relative min-w-0 overflow-hidden rounded-2xl border p-4 @xl:p-6 ${heroTone.glass}`}
            aria-label="Match status and clock"
          >
            <div
              aria-hidden="true"
              className={`pointer-events-none absolute inset-0 ${heroTone.glow}`}
            />
            <div className="relative grid min-w-0 gap-4 @xl:grid-cols-[minmax(0,1fr)_auto] @xl:items-start @xl:gap-5">
              <div className="grid min-w-0 gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`${pillClass(statusTone)} whitespace-nowrap`}
                  >
                    {match.status === "live" ? (
                      <span
                        className="h-1.5 w-1.5 animate-pulse rounded-full bg-success"
                        aria-hidden="true"
                      />
                    ) : null}
                    {currentStatusLabel}
                  </span>
                  <span className={`${pillClass("accent")} whitespace-nowrap`}>
                    {phaseText}
                  </span>
                  {clockState ? (
                    <span
                      className={`${pillClass(
                        running ? "success" : pausedDetails ? "gold" : "info",
                      )} whitespace-nowrap`}
                    >
                      Clock {clockState}
                    </span>
                  ) : null}
                </div>

                <div className="grid gap-1 text-sm text-muted">
                  <p>{periodSummary}</p>
                  {match.actualStartedAt ? (
                    <p>
                      Actual kickoff ·{" "}
                      <span className="font-semibold text-fg">
                        {formatDate(match.actualStartedAt)} ·{" "}
                        {formatTime(match.actualStartedAt)}
                      </span>
                    </p>
                  ) : null}
                </div>

                {pausedDetails ? (
                  <p
                    className={`relative rounded-xl border px-3 py-2 text-xs ${TONES.gold.note}`}
                    role="status"
                  >
                    Clock paused · {pausedDetails.reason ?? "Reason not recorded"} ·{" "}
                    {formatTime(pausedDetails.pausedAt)}
                  </p>
                ) : null}
              </div>

              <div
                role={running ? "timer" : undefined}
                title="Current Match Clock"
                className={`flex w-full flex-col items-center justify-center rounded-2xl border px-5 py-3 backdrop-blur-md @xl:w-auto @xl:min-w-48 ${
                  running ? TONES.success.cardOn : "border-line bg-surface/60"
                }`}
              >
                <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted">
                  Match Clock
                </span>
                <span
                  className={`mt-0.5 font-display text-3xl font-bold tabular-nums @xl:text-4xl ${
                    running ? TONES.success.text : "text-fg"
                  }`}
                >
                  {clockLabel}
                </span>
              </div>
            </div>

            {/* Phase progress track */}
            {match.actualStartedAt ? (
              <ol
                className="relative mt-5 flex items-start gap-1 overflow-x-auto pb-1 @xl:mt-6"
                aria-label="Match progress"
              >
                {steps.map((step, i) => {
                  const done = stepIndex > step.index;
                  const current = stepIndex === step.index;
                  return (
                    <li
                      key={step.label}
                      className="flex min-w-20 flex-1 flex-col items-center gap-1.5"
                    >
                      <div className="flex w-full items-center">
                        <span
                          aria-hidden="true"
                          className={`h-0.5 flex-1 ${
                            i === 0
                              ? "bg-transparent"
                              : done || current
                                ? "bg-primary"
                                : "bg-line"
                          }`}
                        />
                        <span
                          className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-[10px] font-bold ${
                            current
                              ? `${TONES.success.checkOn} ring-4 ring-success/20`
                              : done
                                ? TONES.primary.checkOn
                                : "border-line bg-surface text-muted"
                          }`}
                        >
                          {done ? "✓" : i + 1}
                        </span>
                        <span
                          aria-hidden="true"
                          className={`h-0.5 flex-1 ${
                            i === steps.length - 1
                              ? "bg-transparent"
                              : done
                                ? "bg-primary"
                                : "bg-line"
                          }`}
                        />
                      </div>
                      <span
                        aria-current={current ? "step" : undefined}
                        className={`text-center text-[11px] font-semibold ${
                          current ? "text-fg" : "text-muted"
                        }`}
                      >
                        {step.label}
                      </span>
                    </li>
                  );
                })}
              </ol>
            ) : null}

            {/* Period timers */}
            {periodCards.length ? (
              <div className="relative mt-4 grid grid-cols-2 gap-2 @xl:grid-cols-4">
                {periodCards.map(({ period, text, active }) => (
                  <div
                    key={period}
                    className={`rounded-xl border px-3 py-2 backdrop-blur-md ${
                      active ? TONES.gold.cardOn : "border-line/70 bg-surface/50"
                    }`}
                  >
                    <span className="block truncate text-[10px] font-semibold uppercase tracking-wide text-muted">
                      {getPeriodLabel(period)}
                    </span>
                    <span className="font-display text-lg tabular-nums text-fg">
                      {text}
                    </span>
                  </div>
                ))}
              </div>
            ) : null}
          </section>

          {/* ── Action cards ────────────────────────────────────────── */}
          <div className="grid min-w-0 gap-4 @2xl:grid-cols-2">
            {/* Match status actions */}
            <section
              className={`grid min-w-0 content-start gap-4 rounded-2xl border p-4 backdrop-blur-md ${TONES.success.section}`}
            >
              <ToneHeader
                tone="success"
                icon={<ToneIcon d={ICONS.flag} />}
                title="Match Status"
                description="Start, postpone, resume, reschedule, cancel or abandon."
              />

              {match.status === "scheduled" && canManage ? (
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    disabled={saving}
                    onClick={handleStartMatch}
                  >
                    Start Match
                  </Button>
                  <Button
                    size="sm"
                    variant="surface"
                    disabled={saving}
                    onClick={handleOpenPostpone}
                  >
                    Postpone Match
                  </Button>
                  <Button
                    size="sm"
                    variant="danger"
                    disabled={saving}
                    onClick={handleOpenCancel}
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
                      onClick={handleOpenPostpone}
                    >
                      Postpone Match
                    </Button>
                  ) : null}
                  {canUndoStart ? (
                    <Button
                      size="sm"
                      variant="surface"
                      disabled={saving}
                      onClick={handleOpenUndoStart}
                    >
                      Undo Accidental Start
                    </Button>
                  ) : null}
                  {canAbandon ? (
                    <Button
                      size="sm"
                      variant="danger"
                      disabled={saving}
                      onClick={handleOpenAbandon}
                    >
                      Abandon Match
                    </Button>
                  ) : null}
                  {canComplete ? (
                    <Button
                      size="sm"
                      variant="accent"
                      disabled={saving}
                      onClick={handleCompleteMatch}
                    >
                      Complete Match
                    </Button>
                  ) : null}
                  {canComplete &&
                  shootoutScoreMustBeTied &&
                  !shootoutOnFieldScoreIsLevel ? (
                    <p
                      className="basis-full rounded-lg border border-warning/30 bg-warning/5 px-3 py-2 text-xs text-muted"
                      role="status"
                    >
                      Complete Match is available as an action, but the backend
                      will reject completion while the on-field score or two-leg
                      aggregate is not level. Correct the on-field goal events
                      first.
                    </p>
                  ) : null}
                  {timedPhase && match.clock.isRunning && !canPostpone ? (
                    <p className="self-center text-xs text-muted">
                      Pause the running clock during play before postponing or
                      abandoning this Match.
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
                      onClick={handleResumePostponed}
                    >
                      Resume Same Match
                    </Button>
                  ) : null}
                  {canReschedule ? (
                    <Button
                      size="sm"
                      variant="surface"
                      disabled={saving}
                      onClick={handleOpenReschedule}
                    >
                      Reschedule Match
                    </Button>
                  ) : null}
                  {canCancel ? (
                    <Button
                      size="sm"
                      variant="danger"
                      disabled={saving}
                      onClick={handleOpenCancel}
                    >
                      Cancel Match
                    </Button>
                  ) : null}
                  {canAbandon ? (
                    <Button
                      size="sm"
                      variant="danger"
                      disabled={saving}
                      onClick={handleOpenAbandon}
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
                <div className="grid gap-2 rounded-xl border border-info/30 bg-info/5 p-3 text-sm">
                  <p className="font-semibold text-fg">
                    This Match is terminal and cannot be reopened through normal
                    controls.
                  </p>
                  {!match.resolution ||
                  match.resolution.decision === "pending" ? (
                    <p className="text-muted">
                      <span className="font-semibold text-info">
                        Next step:
                      </span>{" "}
                      A committee decision is still required. Scroll to the{" "}
                      <span className="font-semibold text-fg">
                        Match Resolution
                      </span>{" "}
                      section on this page to reschedule (cancelled matches),
                      resume or replay (abandoned matches), record an official
                      result, or void the fixture. Until it is resolved,
                      group-stage finalization and knockout fixture management
                      may remain blocked.
                    </p>
                  ) : match.resolution.decision === "resume" &&
                    match.status === "abandoned" ? (
                    <p className="text-muted">
                      <span className="font-semibold text-info">
                        Next step:
                      </span>{" "}
                      Continuation has been approved. Go to the{" "}
                      <span className="font-semibold text-fg">
                        Match Resolution
                      </span>{" "}
                      section to start the match when its scheduled continuation
                      time is due.
                    </p>
                  ) : (
                    <p className="text-muted">
                      Committee decision recorded:{" "}
                      <span className="font-semibold text-fg">
                        {match.resolution.decision.replaceAll("_", " ")}
                      </span>
                      . Check the{" "}
                      <span className="font-semibold text-fg">
                        Match Resolution
                      </span>{" "}
                      section below for its details. This fixture can count
                      toward group-stage finalization only when its resolution
                      is eligible.
                    </p>
                  )}
                </div>
              ) : null}
              {!canManage &&
              !["completed", "abandoned", "cancelled"].includes(
                match.status,
              ) ? (
                <p className="text-sm text-muted">
                  Match status operations are unavailable for this season in its
                  current lifecycle state.
                </p>
              ) : null}
            </section>

            {/* Clock & phase actions */}
            <section
              className={`grid min-w-0 content-start gap-4 rounded-2xl border p-4 backdrop-blur-md ${TONES.gold.section}`}
            >
              <ToneHeader
                tone="gold"
                icon={<ToneIcon d={ICONS.clock} />}
                title="Clock & Phase"
                description="Control the clock and progress through each playing phase."
              />

              {phaseTransitions.length ? (
                <ol className="grid gap-1.5 border-l-2 border-gold/30 pl-3 text-xs text-muted">
                  {phaseTransitions.map((transition, index) => (
                    <li
                      key={`${transition.timestamp}:${index}`}
                      className="relative"
                    >
                      <span
                        aria-hidden="true"
                        className="absolute -left-4.25 top-1.5 h-2 w-2 rounded-full bg-gold"
                      />
                      <span className="font-semibold text-fg">
                        {transition.phase}
                      </span>{" "}
                      · {formatDate(transition.timestamp)}{" "}
                      {formatTime(transition.timestamp)}
                    </li>
                  ))}
                </ol>
              ) : null}

              {match.status === "live" && canManage ? (
                <div
                  className={`grid gap-2 border-t pt-4 ${TONES.gold.divider}`}
                >
                  <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">
                    Phase operations
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    {timedPhase && match.clock.isRunning ? (
                      <Button
                        size="sm"
                        variant="surface"
                        disabled={saving}
                        onClick={openPauseModal}
                      >
                        Pause Clock
                      </Button>
                    ) : null}
                    {timedPhase && !match.clock.isRunning ? (
                      <Button
                        size="sm"
                        variant="surface"
                        disabled={saving}
                        onClick={handleResumeClock}
                      >
                        Resume Clock
                      </Button>
                    ) : null}
                    {phaseAction ? (
                      <Button
                        size="sm"
                        variant="accent"
                        disabled={
                          saving ||
                          (phaseAction === "complete_penalty_shootout" &&
                            !canCompleteShootout) ||
                          (phaseAction === "start_penalty_shootout" &&
                            !shootoutOnFieldScoreIsLevel) ||
                          (timedPhase && !canAdvanceTimedPhase)
                        }
                        onClick={handleRunPhaseAction}
                      >
                        {PHASE_ACTION_LABEL[phaseAction]}
                      </Button>
                    ) : null}
                  </div>
                  {match.phase === "penalty_shootout" &&
                  match.penaltyShootout?.status === "pending" &&
                  !canCompleteShootout ? (
                    <p
                      className="rounded-lg border border-info/25 bg-info/5 px-3 py-2 text-xs text-muted"
                      role="status"
                    >
                      {shootoutKickProgress.reason}
                    </p>
                  ) : null}
                  {timedPhase && !match.clock.isRunning ? (
                    <p className="text-xs text-muted">
                      The clock is paused. Resume it before changing the Match
                      phase.
                    </p>
                  ) : null}
                  {!phaseAction && !canComplete && !timedPhase ? (
                    <p className="text-xs text-muted">
                      No further phase transition is currently available. Review
                      the Tie-Breaking Rules and confirm that every enabled
                      deciding stage has been completed. When a knockout result
                      remains tied, use the Toss Decision section below (or the
                      Toss option in Match Resolution) to record the winner once
                      Toss becomes eligible.
                    </p>
                  ) : null}
                </div>
              ) : (
                <p
                  className={`border-t pt-3 text-xs text-muted ${TONES.gold.divider}`}
                >
                  {match.status === "completed"
                    ? "The Match is complete. Only permitted correction actions are available."
                    : "Phase operations become available after the Match is started or resumed."}
                </p>
              )}

              {shouldShowShootoutScoreWarning ? (
                <p
                  className="rounded-lg border border-accent/25 bg-danger/5 px-3 py-2 text-xs text-accent"
                  role="status"
                >
                  Penalty Shootout operations remain locked because the on-field
                  score or two-leg aggregate is not level. Correct the on-field
                  goal events. Complete Match and Toss remain visible where
                  applicable, and the backend will explain why either request
                  cannot proceed yet.
                </p>
              ) : null}

              {canReopenShootout ? (
                <div
                  className={`grid gap-2 border-t pt-4 ${TONES.gold.divider}`}
                >
                  <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">
                    Penalty Shootout correction
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      variant="surface"
                      disabled={saving || savingShootout}
                      onClick={onReopenShootout}
                    >
                      Reopen Penalty Shootout
                    </Button>
                    <span className="text-xs text-muted">
                      Keeps the recorded kicks and lets you correct the shootout
                      before completing the Match.
                    </span>
                  </div>
                </div>
              ) : null}
            </section>
          </div>

          {phaseError ? (
            <p
              className="rounded-xl border border-danger/40 bg-danger/10 px-3 py-2 text-sm font-semibold text-danger"
              role="alert"
            >
              {phaseError}
            </p>
          ) : null}

          <MatchTossDecisionSection
            seasonId={seasonId}
            match={match}
            isAdmin={isAdmin}
            presentation="status-clock"
            onMatchUpdated={onMatchUpdated}
          />

          {/* ── Guidance (collapsed by default) ─────────────────────── */}
          <details
            className={`group rounded-2xl border p-3 text-xs backdrop-blur-md ${TONES.info.section}`}
          >
            <summary
              className={`flex cursor-pointer list-none items-center gap-2 font-semibold ${TONES.info.text}`}
            >
              <ToneIcon d={ICONS.info} />
              Administrator Guidance
              <span
                aria-hidden="true"
                className="ml-auto transition-transform group-open:rotate-180"
              >
                ▾
              </span>
            </summary>
            <ul className="mt-3 list-disc space-y-1 pl-5 leading-relaxed text-muted marker:text-info">
              <li>
                Complete only after all required phases and tie-breaking stages
                have been resolved.
              </li>
              <li>
                Postpone when the same Match will resume later or be
                rescheduled. A running clock must be paused first.
              </li>
              <li>Abandon a started Match that will not resume.</li>
              <li>Cancel only before the Match starts.</li>
              <li>
                Cancelled and abandoned fixtures require a committee decision in
                the Match Resolution section. Choose the appropriate outcome:
                reschedule, resume, replay, official result or void (available
                choices depend on the fixture status).
              </li>
              <li>
                An unresolved fixture can prevent group-stage finalization.
                Knockout fixtures cannot be created or updated until every group
                fixture has an eligible final outcome.
              </li>
              <li>
                If Resume is approved for an abandoned Match, return to Match
                Resolution and use its continuation action when the scheduled
                kickoff is due. Do not use the normal Match Status controls.
              </li>
              <li>
                Pause does not change Match status or phase. Paused time is
                excluded when the clock resumes.
              </li>
            </ul>
          </details>
        </div>
      </CollapsibleSection>

      <Modal
        open={activeModal !== null}
        title={getModalTitle(activeModal)}
        description={getModalDescription(activeModal)}
        onClose={closeModal}
      >
        {activeModal ? (
          <form className="grid gap-4" onSubmit={handleSubmitModalForm}>
            <div
              className={`rounded-xl border p-3 ${tModal.section} ${tModal.labels}`}
            >
              {activeModal === "reschedule" ? (
                <label className="grid gap-1.5 text-sm">
                  New kickoff
                  <Input
                    className={tModal.input}
                    type="datetime-local"
                    required
                    value={newKickoff}
                    onChange={handleKickoffChange}
                  />
                </label>
              ) : (
                <label className="grid gap-1.5 text-sm">
                  Reason
                  <Textarea
                    className={tModal.input}
                    required
                    minLength={3}
                    maxLength={200}
                    value={reason}
                    onChange={handleReasonChange}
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
                onClick={closeModal}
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
                    : reason.trim().length < 3)
                }
              >
                {saving ? "Saving…" : "Confirm"}
              </Button>
            </div>
          </form>
        ) : null}
      </Modal>

      <PauseClockModal
        open={pauseOpen}
        saving={saving}
        error={pauseError}
        onClose={closePauseModal}
        onSubmit={submitPause}
      />
    </>
  );
}