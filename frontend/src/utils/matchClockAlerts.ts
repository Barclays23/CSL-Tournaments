import type { MatchTimedPeriod, SeasonMatch } from "@/types/seasonMatch.types";
import { getPeriodElapsedSeconds, getPeriodLengthMinutes, isTimedPlayingMatchPhase } from "@/utils/matchTiming";

export interface MatchClockThresholdAlert {
  key: string;
  phase: MatchTimedPeriod;
  thresholdSeconds: number;
  elapsedSeconds: number;
  title: string;
  nextAction: string;
}

type ThresholdMatch = Pick<SeasonMatch,
  "_id" | "status" | "phase" | "clock" | "matchDurationMinutes" | "tieBreakingRules"
>;

const CLOCK_KEYS: Record<MatchTimedPeriod, keyof SeasonMatch["clock"]["periodElapsedSecondsByPeriod"]> = {
  first_half: "firstHalf",
  second_half: "secondHalf",
  extra_time_first_half: "extraTimeFirstHalf",
  extra_time_second_half: "extraTimeSecondHalf",
};

const NEXT_ACTION: Record<MatchTimedPeriod, { title: string; action: string }> = {
  first_half: { title: "Half Time", action: "End the First Half and move the match to Half Time." },
  second_half: { title: "Full Time", action: "End regular time and review the result or configured deciding procedure." },
  extra_time_first_half: { title: "Extra Time Half Time", action: "End the first Extra Time period and start its second half." },
  extra_time_second_half: { title: "Extra Time Full Time", action: "End Extra Time and continue to the configured deciding procedure." },
};

export interface ServerClockAnchor {
  elapsedSeconds: number;
  serverNow: string;
}

export function getMatchClockThresholdAlert(
  match: ThresholdMatch,
  now = Date.now(),
  serverClock?: ServerClockAnchor,
): MatchClockThresholdAlert | null {
  if (match.status !== "live" || !match.clock.isRunning || !isTimedPlayingMatchPhase(match.phase)) return null;
  const period = match.phase as MatchTimedPeriod;
  const thresholdSeconds = Math.round(getPeriodLengthMinutes(match, period) * 60);
  const serverTime = serverClock ? Date.parse(serverClock.serverNow) : Number.NaN;
  const elapsedSeconds = serverClock && Number.isFinite(serverTime)
    ? serverClock.elapsedSeconds + Math.max(0, Math.floor((now - serverTime) / 1000))
    : getPeriodElapsedSeconds(match, period, now);
  return {
    key: `${match._id}:${period}`,
    phase: period,
    thresholdSeconds,
    elapsedSeconds,
    ...NEXT_ACTION[period],
  };
}

/** Tracks one notification per match-period and resets after phase/configuration or clock rollback corrections. */
export class MatchClockThresholdTracker {
  private context: string | null = null;
  private previousStoredElapsed: number | null = null;
  private notified = false;

  evaluate(match: ThresholdMatch, now = Date.now(), serverClock?: ServerClockAnchor): MatchClockThresholdAlert | null {
    const phase = match.phase;
    const period = isTimedPlayingMatchPhase(phase) ? phase as MatchTimedPeriod : null;
    const context = `${match._id}:${phase ?? "not-started"}:${match.matchDurationMinutes}:${match.tieBreakingRules.extraTime.durationMinutes}`;
    const storedElapsed = period
      ? match.clock.periodElapsedSecondsByPeriod[CLOCK_KEYS[period]] ?? 0
      : null;

    if (context !== this.context || (
      storedElapsed !== null
      && this.previousStoredElapsed !== null
      && storedElapsed < this.previousStoredElapsed
    )) {
      this.notified = false;
    }
    this.context = context;
    this.previousStoredElapsed = storedElapsed;

    const alert = getMatchClockThresholdAlert(match, now, serverClock);
    if (!alert || alert.elapsedSeconds < alert.thresholdSeconds || this.notified) return null;
    this.notified = true;
    return alert;
  }

  reset(): void {
    this.context = null;
    this.previousStoredElapsed = null;
    this.notified = false;
  }
}

export function getAdminMatchClockThresholdAlert(
  isAdmin: boolean,
  match: ThresholdMatch,
  now = Date.now(),
  serverClock?: ServerClockAnchor,
): MatchClockThresholdAlert | null {
  return isAdmin ? getMatchClockThresholdAlert(match, now, serverClock) : null;
}
