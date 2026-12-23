import { AppError } from "../../shared/errors/appError.js";
import type {
  MatchClock,
  MatchTimedPeriod,
  SeasonMatchEntity,
  SeasonMatchFields,
  MatchAuditHistoryEntry,
} from "./seasonMatch.types.js";

export const MATCH_PHASES = [
  "first_half",
  "half_time",
  "second_half",
  "regular_full_time",
  "extra_time_first_half",
  "extra_time_half_time",
  "extra_time_second_half",
  "extra_time_completed",
  "penalty_shootout",
  "penalty_shootout_completed",
  "full_time",
] as const;

export const MATCH_PHASE_ACTIONS = [
  "half_time",
  "start_second_half",
  "regular_full_time",
  "start_extra_time",
  "extra_time_half_time",
  "start_extra_time_second_half",
  "end_extra_time",
  "start_penalty_shootout",
  "complete_penalty_shootout",
] as const;

export type MatchPhaseAction = (typeof MATCH_PHASE_ACTIONS)[number];
export interface MatchEventTimingInput {
  period?: MatchTimedPeriod | null;
  minute?: number | null;
  addedMinutes?: number | null;
}
export interface ResolvedMatchEventTiming {
  period: MatchTimedPeriod;
  minute: number;
  addedMinutes: number;
}

export const MATCH_TIMED_PERIODS: readonly MatchTimedPeriod[] = [
  "first_half",
  "second_half",
  "extra_time_first_half",
  "extra_time_second_half",
];

export const MATCH_PERIOD_CLOCK_KEYS: Record<
  MatchTimedPeriod,
  keyof MatchClock["periodElapsedSecondsByPeriod"]
> = {
  first_half: "firstHalf",
  second_half: "secondHalf",
  extra_time_first_half: "extraTimeFirstHalf",
  extra_time_second_half: "extraTimeSecondHalf",
};

export const MATCH_PERIOD_INDEX: Record<MatchTimedPeriod, number> = {
  first_half: 0,
  second_half: 1,
  extra_time_first_half: 2,
  extra_time_second_half: 3,
};

export function getTimedPeriodForPhase(
  phase: SeasonMatchFields["phase"],
): MatchTimedPeriod | null {
  switch (phase) {
    case "first_half":
      return "first_half";
    case "second_half":
      return "second_half";
    case "extra_time_first_half":
      return "extra_time_first_half";
    case "extra_time_second_half":
      return "extra_time_second_half";
    default:
      return null;
  }
}

function hasExtraTimeStarted(
  match: Pick<SeasonMatchEntity, "phase" | "tieBreakingRules"> &
    Partial<Pick<SeasonMatchEntity, "clock" | "auditHistory">>,
): boolean {
  if (
    match.phase &&
    [
      "extra_time_first_half",
      "extra_time_half_time",
      "extra_time_second_half",
      "extra_time_completed",
    ].includes(match.phase)
  )
    return true;
  if (
    (match.clock?.periodElapsedSecondsByPeriod.extraTimeFirstHalf ?? 0) > 0 ||
    (match.clock?.periodElapsedSecondsByPeriod.extraTimeSecondHalf ?? 0) > 0
  )
    return true;
  return (match.auditHistory ?? []).some(
    (entry: MatchAuditHistoryEntry) =>
      ["phase_transition", "phase_correction"].includes(entry.action) &&
      [
        "extra_time_first_half",
        "extra_time_half_time",
        "extra_time_second_half",
        "extra_time_completed",
      ].includes(entry.newValue.phase ?? ""),
  );
}

export function getLastAvailablePeriodIndex(
  match: Pick<SeasonMatchEntity, "phase" | "tieBreakingRules"> &
    Partial<Pick<SeasonMatchEntity, "clock" | "auditHistory">>,
): number {
  switch (match.phase) {
    case "first_half":
    case "half_time":
      return 0;
    case "second_half":
    case "regular_full_time":
      return 1;
    case "extra_time_first_half":
    case "extra_time_half_time":
      return 2;
    case "extra_time_second_half":
    case "extra_time_completed":
      return 3;
    case "penalty_shootout":
    case "penalty_shootout_completed":
    case "full_time":
      return hasExtraTimeStarted(match) ? 3 : 1;
    default:
      return -1;
  }
}

export function getLastCompletedPeriodIndex(
  match: Pick<SeasonMatchEntity, "phase" | "tieBreakingRules"> &
    Partial<Pick<SeasonMatchEntity, "clock" | "auditHistory">>,
): number {
  switch (match.phase) {
    case "first_half":
      return -1;
    case "half_time":
    case "second_half":
      return 0;
    case "regular_full_time":
    case "extra_time_first_half":
      return 1;
    case "extra_time_half_time":
    case "extra_time_second_half":
      return 2;
    case "extra_time_completed":
      return 3;
    case "penalty_shootout":
    case "penalty_shootout_completed":
    case "full_time":
      return getLastAvailablePeriodIndex(match);
    default:
      return -1;
  }
}

export function assertClockCorrectionDoesNotRegressCompletedPeriods(
  match: Pick<
    SeasonMatchEntity,
    "phase" | "matchDurationMinutes" | "tieBreakingRules"
  > &
    Partial<Pick<SeasonMatchEntity, "clock" | "auditHistory">>,
  nextElapsed: MatchClock["periodElapsedSecondsByPeriod"],
): void {
  const lastCompletedPeriodIndex = getLastCompletedPeriodIndex(match);
  const labels: Record<MatchTimedPeriod, string> = {
    first_half: "First Half",
    second_half: "Second Half",
    extra_time_first_half: "Extra Time First Half",
    extra_time_second_half: "Extra Time Second Half",
  };

  for (const [index, period] of MATCH_TIMED_PERIODS.entries()) {
    if (index > lastCompletedPeriodIndex) continue;

    const key = MATCH_PERIOD_CLOCK_KEYS[period];
    const minimumSeconds = Math.ceil(periodLengthMinutes(match, period) * 60);
    if (nextElapsed[key] < minimumSeconds) {
      throw new AppError(
        `${labels[period]} has already ended and cannot be corrected below its configured duration (${minimumSeconds} seconds).`,
        409,
        "MATCH_CLOCK_BELOW_COMPLETED_PERIOD",
        { [key]: `${labels[period]} must remain at or above ${minimumSeconds} seconds.` },
      );
    }
  }
}

export function getPeriodElapsedSeconds(
  match: Pick<SeasonMatchEntity, "phase" | "clock">,
  period: MatchTimedPeriod,
  now = new Date(),
): number {
  const stored =
    match.clock.periodElapsedSecondsByPeriod[MATCH_PERIOD_CLOCK_KEYS[period]] ??
    0;
  if (getTimedPeriodForPhase(match.phase) !== period || !match.clock.isRunning)
    return stored;
  if (!match.clock.clockStartedAt) {
    throw new AppError(
      "The running match clock has no server start timestamp.",
      409,
      "MATCH_CLOCK_INVALID",
    );
  }
  return (
    stored +
    Math.max(
      0,
      Math.floor((now.getTime() - match.clock.clockStartedAt.getTime()) / 1000),
    )
  );
}

export function getClockElapsedSeconds(
  match: Pick<SeasonMatchEntity, "phase" | "clock">,
  now = new Date(),
): number {
  const period = getTimedPeriodForPhase(match.phase);
  return period ? getPeriodElapsedSeconds(match, period, now) : 0;
}

export function startTimedPeriodClock(
  clock: MatchClock,
  phase: SeasonMatchFields["phase"],
  serverNow: Date,
): MatchClock {
  if (!getTimedPeriodForPhase(phase)) {
    throw new AppError(
      "The current Match phase does not run a clock.",
      409,
      "MATCH_CLOCK_PHASE_INVALID",
    );
  }
  if (clock.isRunning || clock.clockStartedAt) {
    throw new AppError(
      "The match clock is already running or has an active segment.",
      409,
      "MATCH_CLOCK_ALREADY_RUNNING",
    );
  }
  return { ...clock, isRunning: true, clockStartedAt: serverNow };
}

/** Stops the current period. An already-paused period remains stopped at its stored elapsed value. */
export function stopTimedPeriodClock(
  match: Pick<SeasonMatchEntity, "phase" | "clock">,
  serverNow: Date,
): MatchClock {
  const period = getTimedPeriodForPhase(match.phase);
  if (!period) {
    throw new AppError(
      "The current Match phase does not run a clock.",
      409,
      "MATCH_CLOCK_PHASE_INVALID",
    );
  }
  if (!match.clock.isRunning) {
    if (match.clock.clockStartedAt) {
      throw new AppError(
        "The stopped match clock cannot retain a running segment timestamp.",
        409,
        "MATCH_CLOCK_INVALID",
      );
    }
    return match.clock;
  }
  if (!match.clock.clockStartedAt) {
    throw new AppError(
      "The running match clock has no server start timestamp.",
      409,
      "MATCH_CLOCK_INVALID",
    );
  }
  return {
    ...match.clock,
    isRunning: false,
    clockStartedAt: null,
    periodElapsedSecondsByPeriod: {
      ...match.clock.periodElapsedSecondsByPeriod,
      [MATCH_PERIOD_CLOCK_KEYS[period]]: getPeriodElapsedSeconds(
        match,
        period,
        serverNow,
      ),
    },
  };
}

export function periodBaseMinutes(
  match: Pick<SeasonMatchEntity, "matchDurationMinutes" | "tieBreakingRules">,
  period: MatchTimedPeriod,
): number {
  const regularHalf = match.matchDurationMinutes / 2;
  const extraHalf = match.tieBreakingRules.extraTime.durationMinutes / 2;
  switch (period) {
    case "first_half":
      return 0;
    case "second_half":
      return regularHalf;
    case "extra_time_first_half":
      return match.matchDurationMinutes;
    case "extra_time_second_half":
      return match.matchDurationMinutes + extraHalf;
  }
}

export function periodLengthMinutes(
  match: Pick<SeasonMatchEntity, "matchDurationMinutes" | "tieBreakingRules">,
  period: MatchTimedPeriod,
): number {
  return period.startsWith("extra_time_")
    ? match.tieBreakingRules.extraTime.durationMinutes / 2
    : match.matchDurationMinutes / 2;
}

const PHASE_CORRECTION_ORDER: Record<
  Exclude<SeasonMatchFields["phase"], null | "full_time">,
  number
> = {
  first_half: 0,
  half_time: 1,
  second_half: 2,
  regular_full_time: 3,
  extra_time_first_half: 4,
  extra_time_half_time: 5,
  extra_time_second_half: 6,
  extra_time_completed: 7,
  penalty_shootout: 8,
  penalty_shootout_completed: 9,
};

export function assertPhaseCorrectionIsRollback(
  match: Pick<SeasonMatchEntity, "phase" | "penaltyShootout">,
  targetPhase: Exclude<SeasonMatchFields["phase"], null | "full_time">,
): void {
  const currentIndex =
    match.phase && match.phase !== "full_time"
      ? PHASE_CORRECTION_ORDER[match.phase]
      : -1;
  const targetIndex = PHASE_CORRECTION_ORDER[targetPhase];
  if (currentIndex < 0 || targetIndex == null || targetIndex >= currentIndex) {
    throw new AppError(
      "Phase Correction can only move the saved Match phase backward. Use the normal Match Phase controls to move forward.",
      409,
      "MATCH_PHASE_CORRECTION_FORWARD_NOT_ALLOWED",
    );
  }
  if (
    targetIndex < PHASE_CORRECTION_ORDER.penalty_shootout &&
    (match.penaltyShootout?.kicks.length ?? 0) > 0
  ) {
    throw new AppError(
      "The phase cannot be rolled back before the Penalty Shootout because recorded kicks already exist.",
      409,
      "MATCH_PHASE_CORRECTION_SHOOTOUT_HISTORY",
    );
  }
}

/**
 * Keep completed periods intact, but clear elapsed time for every period
 * after the phase selected during an audited rollback.
 */
export function resetElapsedPeriodsAfterPhaseCorrection(
  elapsed: MatchClock["periodElapsedSecondsByPeriod"],
  targetPeriodIndex: number,
): MatchClock["periodElapsedSecondsByPeriod"] {
  const next = { ...elapsed };
  for (const [index, period] of MATCH_TIMED_PERIODS.entries()) {
    if (index > targetPeriodIndex) {
      next[MATCH_PERIOD_CLOCK_KEYS[period]] = 0;
    }
  }
  return next;
}

export function assertPhaseCorrectionPeriodsComplete(
  match: Pick<
    SeasonMatchEntity,
    "matchDurationMinutes" | "tieBreakingRules" | "clock"
  >,
  phase: Exclude<SeasonMatchFields["phase"], null | "full_time">,
): void {
  const requiredPeriods: Record<
    Exclude<SeasonMatchFields["phase"], null | "full_time">,
    MatchTimedPeriod[]
  > = {
    first_half: [],
    half_time: ["first_half"],
    second_half: ["first_half"],
    regular_full_time: ["first_half", "second_half"],
    extra_time_first_half: ["first_half", "second_half"],
    extra_time_half_time: [
      "first_half",
      "second_half",
      "extra_time_first_half",
    ],
    extra_time_second_half: [
      "first_half",
      "second_half",
      "extra_time_first_half",
    ],
    extra_time_completed: [
      "first_half",
      "second_half",
      "extra_time_first_half",
      "extra_time_second_half",
    ],
    penalty_shootout: match.tieBreakingRules.extraTime.isAllowed
      ? [
          "first_half",
          "second_half",
          "extra_time_first_half",
          "extra_time_second_half",
        ]
      : ["first_half", "second_half"],
    penalty_shootout_completed: match.tieBreakingRules.extraTime.isAllowed
      ? [
          "first_half",
          "second_half",
          "extra_time_first_half",
          "extra_time_second_half",
        ]
      : ["first_half", "second_half"],
  };
  const labels: Record<MatchTimedPeriod, string> = {
    first_half: "First Half",
    second_half: "Second Half",
    extra_time_first_half: "Extra Time First Half",
    extra_time_second_half: "Extra Time Second Half",
  };
  for (const period of requiredPeriods[phase]) {
    const elapsedSeconds =
      match.clock.periodElapsedSecondsByPeriod[MATCH_PERIOD_CLOCK_KEYS[period]];
    const requiredSeconds = periodLengthMinutes(match, period) * 60;
    if (elapsedSeconds < requiredSeconds) {
      throw new AppError(
        `${labels[period]} must reach its configured duration before the Match phase can be corrected. Required: ${requiredSeconds} seconds; recorded: ${elapsedSeconds} seconds.`,
        409,
        "MATCH_PHASE_PERIOD_INCOMPLETE",
        { period: `${labels[period]} is not complete` },
      );
    }
  }
}
export function assertTimedPeriodMayEnd(
  match: Pick<
    SeasonMatchEntity,
    "phase" | "clock" | "matchDurationMinutes" | "tieBreakingRules"
  >,
  period: MatchTimedPeriod,
  nextPhaseLabel: string,
  now = new Date(),
): void {
  const elapsedSeconds = getPeriodElapsedSeconds(match, period, now);
  const requiredSeconds = periodLengthMinutes(match, period) * 60;

  if (!match.clock.isRunning || !match.clock.clockStartedAt) {
    throw new AppError(
      "Resume the Match clock before changing the phase. A manually paused Match must be running before any phase transition is allowed, even after an audited clock correction.",
      409,
      "MATCH_PHASE_CLOCK_PAUSED",
    );
  }
  if (elapsedSeconds >= requiredSeconds) return;

  const formatDuration = (seconds: number) => {
    const minutes = Math.floor(seconds / 60);
    const remainder = seconds % 60;
    return `${String(minutes).padStart(2, "0")}:${String(remainder).padStart(2, "0")}`;
  };
  const periodLabel: Record<MatchTimedPeriod, string> = {
    first_half: "First Half",
    second_half: "Second Half",
    extra_time_first_half: "Extra Time First Half",
    extra_time_second_half: "Extra Time Second Half",
  };
  const required = formatDuration(requiredSeconds);
  const current = formatDuration(elapsedSeconds);
  throw new AppError(
    `Cannot change to ${nextPhaseLabel} yet. ${periodLabel[period]} must reach at least ${required}; the current elapsed time is ${current}. Let the clock run until ${required}, or correct the stored elapsed time and then resume the clock before changing the phase.`,
    409,
    "MATCH_PHASE_EARLY",
  );
}
function defaultMinuteAndAdded(
  match: Pick<SeasonMatchEntity, "matchDurationMinutes" | "tieBreakingRules">,
  period: MatchTimedPeriod,
  elapsedSeconds: number,
): { minute: number; addedMinutes: number } {
  const base = periodBaseMinutes(match, period);
  const nominalSeconds = periodLengthMinutes(match, period) * 60;
  const boundary = base + nominalSeconds / 60;
  if (elapsedSeconds <= nominalSeconds) {
    return {
      minute: Math.max(base + 1, base + Math.ceil(elapsedSeconds / 60)),
      addedMinutes: 0,
    };
  }
  // Event notation uses the minute currently in progress, rounded up.
  // For example, 15+01:20 is recorded as 15+2'.
  return {
    minute: boundary,
    addedMinutes: Math.max(1, Math.ceil((elapsedSeconds - nominalSeconds) / 60)),
  };
}

/**
 * Resolves event time using the server clock. Completed-match and unresolved
 * abandoned-match corrections are audited and require an explicit period/minute.
 */
export function resolveMatchEventTiming(
  match: SeasonMatchEntity,
  input: MatchEventTimingInput,
  now = new Date(),
  existing?: MatchEventTimingInput,
  allowCompletedCorrection = false,
  allowInterruptedCorrection = false,
): ResolvedMatchEventTiming {
  const isLive = match.status === "live" && Boolean(match.actualStartedAt);
  const isCompletedCorrection =
    allowCompletedCorrection &&
    match.status === "completed" &&
    match.phase === "full_time" &&
    !match.clock.isRunning &&
    !match.clock.clockStartedAt &&
    Boolean(match.actualStartedAt);
  const isInterruptedCorrection =
    allowInterruptedCorrection &&
    match.status === "abandoned" &&
    (match.resolution?.decision === "pending" || match.resolution?.decision === "resume") &&
    Boolean(match.actualStartedAt) &&
    match.phase !== null &&
    !match.clock.isRunning &&
    !match.clock.clockStartedAt;
  const isHistoricalCorrection = isCompletedCorrection || isInterruptedCorrection;

  if (!isLive && !isHistoricalCorrection) {
    throw new AppError(
      "Timed goals and cards can only be changed during a Live match or through an audited completed-match / unresolved abandoned-match correction workflow.",
      409,
      "MATCH_EVENT_MANAGEMENT_NOT_ALLOWED",
    );
  }

  const maxIndex = getLastAvailablePeriodIndex(match);
  const phasePeriod = getTimedPeriodForPhase(match.phase);
  const isShootoutPhase =
    match.phase === "penalty_shootout" ||
    match.phase === "penalty_shootout_completed";
  if (!isHistoricalCorrection && match.phase === "full_time") {
    throw new AppError(
      "Normal timed events cannot be recorded after the Match is completed.",
      409,
      "MATCH_TIMED_EVENTS_CLOSED",
    );
  }
  const requestedPeriod = input.period ?? existing?.period ?? undefined;
  // A shootout has no running timed period. Corrections must explicitly target
  // a period that has already been played; getLastAvailablePeriodIndex rejects ET
  // when it was never started.
  const defaultPeriod =
    isHistoricalCorrection || isShootoutPhase
      ? undefined
      : (phasePeriod ??
        (maxIndex >= 0 ? MATCH_TIMED_PERIODS[maxIndex] : undefined));
  if (!defaultPeriod && !requestedPeriod) {
    throw new AppError(
      "Choose a completed Match period for this event.",
      422,
      "MATCH_EVENT_PERIOD_REQUIRED",
    );
  }
  const period = requestedPeriod ?? defaultPeriod;
  if (!period)
    throw new AppError(
      "Start the match before recording a timed event.",
      409,
      "MATCH_PHASE_NOT_STARTED",
    );

  const index = MATCH_PERIOD_INDEX[period];
  if (index === undefined || index > maxIndex) {
    throw new AppError(
      "An event cannot be assigned to a future Match period.",
      422,
      "MATCH_EVENT_FUTURE_PERIOD",
    );
  }

  const elapsedSeconds = getPeriodElapsedSeconds(match, period, now);
  const defaults = defaultMinuteAndAdded(match, period, elapsedSeconds);
  const minute =
    input.minute ??
    existing?.minute ??
    (isHistoricalCorrection ? null : defaults.minute);
  const eventTimeChanged = Boolean(
    existing &&
    ((input.period !== undefined && input.period !== existing.period) ||
      (input.minute !== undefined && input.minute !== existing.minute)),
  );
  const addedMinutes =
    input.addedMinutes ??
    (eventTimeChanged
      ? 0
      : (existing?.addedMinutes ??
        (input.minute === undefined && !isHistoricalCorrection
          ? defaults.addedMinutes
          : 0)));

  if (minute === null || !Number.isSafeInteger(minute)) {
    throw new AppError(
      "Enter an event minute when correcting a completed or abandoned match.",
      422,
      "MATCH_EVENT_MINUTE_REQUIRED",
    );
  }

  const base = periodBaseMinutes(match, period);
  const boundary = base + periodLengthMinutes(match, period);
  if (minute <= base || minute > boundary) {
    throw new AppError(
      "Enter a valid cumulative match minute within the selected period.",
      422,
      "INVALID_MATCH_EVENT_TIME",
      {
        minute: "Minute is outside the selected period",
      },
    );
  }
  if (
    !Number.isSafeInteger(addedMinutes) ||
    addedMinutes < 0 ||
    (addedMinutes > 0 && minute !== boundary)
  ) {
    throw new AppError(
      "Added minutes are valid only at the nominal end of a period.",
      422,
      "INVALID_MATCH_EVENT_ADDED_TIME",
      {
        addedMinutes: "Use added minutes only at the period boundary",
      },
    );
  }
  const isStoppageEvent = minute === boundary && addedMinutes > 0;
  // Compare the beginning of the selected minute interval with the clock.
  // This allows an event in the minute currently in progress without allowing
  // a later minute to be entered early.
  const eventElapsed = isStoppageEvent
    ? periodLengthMinutes(match, period) * 60 + (addedMinutes - 1) * 60
    : minute === base + 1
      ? 0
      : (minute - base - 1) * 60;
  const laterThanClock = eventElapsed > elapsedSeconds
    || (
      eventElapsed === elapsedSeconds
      && !(minute === base + 1 && addedMinutes === 0 && elapsedSeconds === 0)
    );
  if (laterThanClock) {
    throw new AppError(
      "The event time is later than the stored/current Match clock position.",
      422,
      "MATCH_EVENT_IN_FUTURE",
      {
        minute: "An event cannot be recorded ahead of the match clock",
      },
    );
  }
  return { period, minute, addedMinutes };
}

export function eventElapsedSeconds(
  match: Pick<SeasonMatchEntity, "matchDurationMinutes" | "tieBreakingRules">,
  timing: MatchEventTimingInput,
): number | null {
  if (!timing.period || timing.minute === undefined || timing.minute === null)
    return null;
  const base = periodBaseMinutes(match, timing.period);
  if (timing.addedMinutes && timing.addedMinutes > 0) {
    return (
      periodLengthMinutes(match, timing.period) * 60 + timing.addedMinutes * 60
    );
  }
  return timing.minute === base + 1 ? 0 : (timing.minute - base) * 60;
}

/** Reject clock corrections that would put any recorded goal or card after its own period clock. */
export function assertClockCorrectionDoesNotPrecedeRecordedEvents(
  match: Pick<SeasonMatchEntity, "matchDurationMinutes" | "tieBreakingRules" | "goals" | "cards">,
  nextElapsed: MatchClock["periodElapsedSecondsByPeriod"],
): void {
  const assertEventIsWithinClock = (event: MatchEventTimingInput, label: "goal" | "card") => {
    if (!event.period) return;
    const elapsed = eventElapsedSeconds(match, event);
    if (elapsed !== null && elapsed > nextElapsed[MATCH_PERIOD_CLOCK_KEYS[event.period]]) {
      throw new AppError(
        `Clock correction would place an existing ${label} after the corrected clock. Correct the event explicitly first.`,
        409,
        "MATCH_CLOCK_BEFORE_EXISTING_EVENT",
      );
    }
  };
  for (const goal of match.goals) assertEventIsWithinClock(goal, "goal");
  for (const card of match.cards ?? []) assertEventIsWithinClock(card, "card");
}

export function periodOrder(period: MatchTimedPeriod): number {
  return MATCH_PERIOD_INDEX[period];
}
