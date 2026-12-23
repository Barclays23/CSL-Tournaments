import type { MatchTimedPeriod, SeasonMatch } from "@/types/seasonMatch.types";

export const MATCH_TIMED_PERIODS: readonly MatchTimedPeriod[] = [
  "first_half",
  "second_half",
  "extra_time_first_half",
  "extra_time_second_half",
];

const PERIOD_LABEL: Record<MatchTimedPeriod, string> = {
  first_half: "First Half",
  second_half: "Second Half",
  extra_time_first_half: "Extra Time · First Half",
  extra_time_second_half: "Extra Time · Second Half",
};

const CLOCK_KEY: Record<MatchTimedPeriod, keyof SeasonMatch["clock"]["periodElapsedSecondsByPeriod"]> = {
  first_half: "firstHalf",
  second_half: "secondHalf",
  extra_time_first_half: "extraTimeFirstHalf",
  extra_time_second_half: "extraTimeSecondHalf",
};

export function getPeriodLabel(period: MatchTimedPeriod): string {
  return PERIOD_LABEL[period];
}

export function getPeriodBaseMinutes(match: SeasonMatch, period: MatchTimedPeriod): number {
  const regularHalf = match.matchDurationMinutes / 2;
  const extraHalf = match.tieBreakingRules.extraTime.durationMinutes / 2;
  switch (period) {
    case "first_half": return 0;
    case "second_half": return regularHalf;
    case "extra_time_first_half": return match.matchDurationMinutes;
    case "extra_time_second_half": return match.matchDurationMinutes + extraHalf;
  }
}

export function getPeriodLengthMinutes(match: SeasonMatch, period: MatchTimedPeriod): number {
  return period.startsWith("extra_time_")
    ? match.tieBreakingRules.extraTime.durationMinutes / 2
    : match.matchDurationMinutes / 2;
}

export function getPeriodElapsedSeconds(match: SeasonMatch, period: MatchTimedPeriod, now = Date.now()): number {
  const stored = match.clock.periodElapsedSecondsByPeriod[CLOCK_KEY[period]] ?? 0;
  const runningPeriod: MatchTimedPeriod | null =
    match.phase === "first_half" ? "first_half"
      : match.phase === "second_half" ? "second_half"
        : match.phase === "extra_time_first_half" ? "extra_time_first_half"
          : match.phase === "extra_time_second_half" ? "extra_time_second_half"
            : null;
  if (match.status !== "live" || !match.clock.isRunning || runningPeriod !== period || !match.clock.clockStartedAt) return stored;
  const startedAt = new Date(match.clock.clockStartedAt).getTime();
  if (!Number.isFinite(startedAt)) return stored;
  return stored + Math.max(0, Math.floor((now - startedAt) / 1000));
}

export function getLastPlayedPeriodIndex(match: SeasonMatch): number {
  switch (match.phase) {
    case "first_half":
    case "half_time": return 0;
    case "second_half":
    case "regular_full_time": return 1;
    case "extra_time_first_half":
    case "extra_time_half_time": return 2;
    case "extra_time_second_half":
    case "extra_time_completed": return 3;
    case "penalty_shootout":
    case "penalty_shootout_completed":
    case "full_time":
      return match.clock.periodElapsedSecondsByPeriod.extraTimeFirstHalf > 0
        || match.clock.periodElapsedSecondsByPeriod.extraTimeSecondHalf > 0
        || (match.auditHistory ?? []).some((entry) =>
          ["phase_transition", "phase_correction"].includes(entry.action)
          && ["extra_time_first_half", "extra_time_half_time", "extra_time_second_half", "extra_time_completed"].includes(
            String(entry.newValue.phase ?? ""),
          ))
        ? 3 : 1;
    default: return -1;
  }
}

export function getLastCompletedPeriodIndex(match: SeasonMatch): number {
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
      return getLastPlayedPeriodIndex(match);
    default:
      return -1;
  }
}

/** Latest recorded goal/card time within one period, expressed as elapsed seconds in that period. */
export function getLatestMatchEventElapsedSeconds(
  match: SeasonMatch,
  period: MatchTimedPeriod,
): number {
  const base = getPeriodBaseMinutes(match, period);
  const nominalSeconds = getPeriodLengthMinutes(match, period) * 60;
  return [...match.goals, ...(match.cards ?? [])].reduce((latest, event) => {
    if (event.period !== period || event.minute == null) return latest;
    const addedMinutes = event.addedMinutes ?? 0;
    const eventSeconds = addedMinutes > 0
      ? nominalSeconds + addedMinutes * 60
      : event.minute === base + 1
        ? 0
        : (event.minute - base) * 60;
    return Math.max(latest, eventSeconds);
  }, 0);
}

export function getMinimumClockCorrectionSeconds(
  match: SeasonMatch,
  period: MatchTimedPeriod,
): number {
  const periodIndex = MATCH_TIMED_PERIODS.indexOf(period);
  const completedPeriodMinimum = periodIndex <= getLastCompletedPeriodIndex(match)
    ? Math.ceil(getPeriodLengthMinutes(match, period) * 60)
    : 0;
  const recordedEventMinimum = getLatestMatchEventElapsedSeconds(match, period);
  return Math.max(completedPeriodMinimum, recordedEventMinimum);
}

export function getAvailableEventPeriods(match: SeasonMatch): MatchTimedPeriod[] {
  const lastIndex = getLastPlayedPeriodIndex(match);
  return MATCH_TIMED_PERIODS.filter((_, index) => index <= lastIndex);
}

export function getDefaultEventTiming(match: SeasonMatch, now = Date.now()): {
  period: MatchTimedPeriod | null;
  minute: number;
  addedMinutes: number;
} {
  const runningPeriod: MatchTimedPeriod | null =
    match.phase === "first_half" ? "first_half"
      : match.phase === "second_half" ? "second_half"
        : match.phase === "extra_time_first_half" ? "extra_time_first_half"
          : match.phase === "extra_time_second_half" ? "extra_time_second_half"
            : null;
  const available = getAvailableEventPeriods(match);
  const period = runningPeriod ?? available.at(-1) ?? null;
  if (!period) return { period: null, minute: 1, addedMinutes: 0 };
  const elapsedSeconds = getPeriodElapsedSeconds(match, period, now);
  const nominalSeconds = getPeriodLengthMinutes(match, period) * 60;
  const base = getPeriodBaseMinutes(match, period);
  if (elapsedSeconds > nominalSeconds) {
    return {
      period,
      minute: base + getPeriodLengthMinutes(match, period),
      addedMinutes: Math.max(1, Math.ceil((elapsedSeconds - nominalSeconds) / 60)),
    };
  }
  return {
    period,
    minute: Math.max(base + 1, base + Math.ceil(elapsedSeconds / 60)),
    addedMinutes: 0,
  };
}

export function formatMatchClock(match: SeasonMatch, now = Date.now()): string {
  const phase = match.phase;
  const livePeriod: MatchTimedPeriod | null =
    phase === "first_half" ? "first_half"
      : phase === "second_half" ? "second_half"
        : phase === "extra_time_first_half" ? "extra_time_first_half"
          : phase === "extra_time_second_half" ? "extra_time_second_half"
            : null;
  const phaseBoundaryPeriod: MatchTimedPeriod | null =
    phase === "half_time" ? "first_half"
      : phase === "regular_full_time" ? "second_half"
        : phase === "extra_time_half_time" ? "extra_time_first_half"
          : phase === "extra_time_completed" ? "extra_time_second_half"
            : null;
  const finalPeriod: MatchTimedPeriod | null = livePeriod ?? phaseBoundaryPeriod ?? (
    match.status === "completed" || phase === "full_time" || phase === "penalty_shootout" || phase === "penalty_shootout_completed"
      ? MATCH_TIMED_PERIODS[getLastPlayedPeriodIndex(match)] ?? null
      : null
  );
  if (!finalPeriod) {
    if (phase === "half_time") return "Half Time";
    if (phase === "regular_full_time") return "Full Time · Decision";
    if (phase === "extra_time_half_time") return "Extra Time Half Time";
    if (phase === "extra_time_completed") return "Extra Time · Decision";
    if (phase === "penalty_shootout") return "Penalty Shootout";
    if (phase === "penalty_shootout_completed") return "Shootout Complete";
    if (phase === "full_time") return "Full Time";
    return "Not Started";
  }
  const elapsed = getPeriodElapsedSeconds(match, finalPeriod, now);
  const nominal = getPeriodLengthMinutes(match, finalPeriod) * 60;
  const base = getPeriodBaseMinutes(match, finalPeriod);
  if (elapsed > nominal) {
    const extra = elapsed - nominal;
    const minutes = Math.floor(extra / 60);
    const seconds = extra % 60;
    return `${base + getPeriodLengthMinutes(match, finalPeriod)}+${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  }
  const cumulativeSeconds = base * 60 + elapsed;
  return `${String(Math.floor(cumulativeSeconds / 60)).padStart(2, "0")}:${String(cumulativeSeconds % 60).padStart(2, "0")}`;
}

export function isTimedPlayingMatchPhase(phase: SeasonMatch["phase"]): boolean {
  return phase === "first_half"
    || phase === "second_half"
    || phase === "extra_time_first_half"
    || phase === "extra_time_second_half";
}

export function getMatchPauseDetails(match: SeasonMatch): { reason: string | null; pausedAt: string } | null {
  if (match.status !== "live" || match.clock.isRunning || !isTimedPlayingMatchPhase(match.phase)) return null;
  const history = match.auditHistory ?? [];
  const pauseIndex = history.map((entry) => entry.action).lastIndexOf("pause_clock");
  if (pauseIndex < 0) return null;
  const pause = history[pauseIndex];
  const resumedAfterPause = history.slice(pauseIndex + 1).some(
    (entry) => entry.action === "resume_clock",
  );
  if (resumedAfterPause) return null;
  return { reason: pause.reason?.trim() || null, pausedAt: pause.timestamp };
}

function ordinalMinute(minute: number): string {
  const remainder100 = minute % 100;
  const suffix = remainder100 >= 11 && remainder100 <= 13
    ? "th"
    : minute % 10 === 1 ? "st"
      : minute % 10 === 2 ? "nd"
        : minute % 10 === 3 ? "rd" : "th";
  return `${minute}${suffix}`;
}

/** Returns the public-facing ordinal match minute for a manually stopped live or abandoned period. */
export function getMatchStoppedMinuteLabel(
  match: SeasonMatch,
  now = Date.now(),
): string | null {
  if ((match.status !== "live" && match.status !== "abandoned") || match.clock.isRunning) return null;

  const period: MatchTimedPeriod | null =
    match.phase === "first_half" ? "first_half"
      : match.phase === "second_half" ? "second_half"
        : match.phase === "extra_time_first_half" ? "extra_time_first_half"
          : match.phase === "extra_time_second_half" ? "extra_time_second_half"
            : null;

  if (!period) return null;

  const elapsed = getPeriodElapsedSeconds(match, period, now);
  const nominalSeconds = getPeriodLengthMinutes(match, period) * 60;
  const base = getPeriodBaseMinutes(match, period);
  const periodLength = getPeriodLengthMinutes(match, period);

  if (elapsed > nominalSeconds) {
    const addedMinute = Math.max(
      1,
      Math.floor((elapsed - nominalSeconds) / 60),
    );

    const boundaryMinute = base + periodLength;

    return ordinalMinute(boundaryMinute + addedMinute);
  }

  const minute = base + Math.max(1, Math.floor(elapsed / 60));

  return ordinalMinute(minute);
}

export function getMatchPhaseTransitionDetails(match: SeasonMatch): Array<{ phase: string; timestamp: string }> {
  const labels: Record<string, string> = {
    half_time: "Half Time", regular_full_time: "Regular Full Time",
    extra_time_half_time: "Extra Time Half Time", extra_time_completed: "Extra Time Full Time",
  };
  return (match.auditHistory ?? [])
    .filter((entry) => entry.action === "phase_transition" && labels[String(entry.newValue.phase ?? "")])
    .map((entry) => ({ phase: labels[String(entry.newValue.phase)], timestamp: entry.timestamp }));
}

export function formatMatchEventTime(
  period: MatchTimedPeriod | null | undefined,
  minute: number | null | undefined,
  addedMinutes: number | null | undefined,
): string {
  if (!period || minute == null) return "Time not recorded";
  const time = addedMinutes && addedMinutes > 0 ? `${minute}+${addedMinutes}'` : `${minute}'`;
  if (period === "extra_time_first_half") return `ET 1 · ${time}`;
  if (period === "extra_time_second_half") return `ET 2 · ${time}`;
  return time;
}

export function getMatchPhaseLabel(phase: SeasonMatch["phase"]): string {
  switch (phase) {
    case null: return "Not Started";
    case "first_half": return "First Half";
    case "half_time": return "Half Time";
    case "second_half": return "Second Half";
    case "regular_full_time": return "Regular Full Time";
    case "extra_time_first_half": return "Extra Time · First Half";
    case "extra_time_half_time": return "Extra Time · Half Time";
    case "extra_time_second_half": return "Extra Time · Second Half";
    case "extra_time_completed": return "Extra Time · Finished";
    case "penalty_shootout": return "Penalty Shootout";
    case "penalty_shootout_completed": return "Penalty Shootout Finished";
    case "full_time": return "Full Time";
  }
}


export function getPeriodBoundaryMinute(match: SeasonMatch, period: MatchTimedPeriod): number {
  return getPeriodBaseMinutes(match, period) + getPeriodLengthMinutes(match, period);
}

export function isEventTimeAheadOfClock(
  match: SeasonMatch,
  period: MatchTimedPeriod | null,
  minute: number,
  addedMinutes: number,
  now = Date.now(),
): boolean {
  if (!period || !getAvailableEventPeriods(match).includes(period)) return true;
  if (!Number.isSafeInteger(minute) || !Number.isSafeInteger(addedMinutes) || addedMinutes < 0) return true;
  const base = getPeriodBaseMinutes(match, period);
  const boundary = getPeriodBoundaryMinute(match, period);
  if (minute <= base || minute > boundary || (addedMinutes > 0 && minute !== boundary)) return true;
  // The event belongs to the minute currently in progress, so compare its
  // start rather than the end of the selected minute interval.
  const eventElapsed = addedMinutes > 0
    ? getPeriodLengthMinutes(match, period) * 60 + (addedMinutes - 1) * 60
    : minute === base + 1 ? 0 : (minute - base - 1) * 60;
  const currentElapsedSeconds = getPeriodElapsedSeconds(match, period, now);
  return eventElapsed > currentElapsedSeconds
    || (
      eventElapsed === currentElapsedSeconds
      && !(minute === base + 1 && addedMinutes === 0 && currentElapsedSeconds === 0)
    );
}
