import { AppError } from "../../shared/errors/appError.js";
import { getRegularFullTimeOutcome } from "./seasonMatch.phaseRules.js";
import type {
  MatchAuditHistoryEntry,
  MatchClock,
  MatchPhase,
  MatchTieBreakingRules,
  SeasonMatchStage,
  SeasonMatchStatus,
} from "./seasonMatch.types.js";

export type MatchInterruptionAction = "postpone" | "abandon";

export interface MatchInterruptionRulesInput {
  status: SeasonMatchStatus;
  stage: SeasonMatchStage;
  actualStartedAt: Date | null;
  phase: MatchPhase;
  clock: MatchClock;
  tieBreakingRules: MatchTieBreakingRules;
  auditHistory?: ReadonlyArray<Pick<MatchAuditHistoryEntry, "action">>;
}

export interface MatchInterruptionEligibility {
  eligible: boolean;
  reason: string | null;
  errorCode: string | null;
}

const TIMED_PLAYING_PHASES = new Set<MatchPhase>([
  "first_half",
  "second_half",
  "extra_time_first_half",
  "extra_time_second_half",
]);

function unavailable(reason: string, errorCode = "MATCH_INTERRUPTION_NOT_ALLOWED"): MatchInterruptionEligibility {
  return { eligible: false, reason, errorCode };
}

function hasUnresolvedInPlayPause(match: MatchInterruptionRulesInput): boolean {
  const lastClockAction = [...(match.auditHistory ?? [])]
    .reverse()
    .find((entry) => entry.action === "pause_clock" || entry.action === "resume_clock");
  return lastClockAction?.action === "pause_clock";
}

export function getMatchInterruptionEligibility(
  match: MatchInterruptionRulesInput,
  action: MatchInterruptionAction,
  score: { homeScore: number; awayScore: number },
): MatchInterruptionEligibility {
  if (action === "postpone" && match.status === "scheduled" && !match.actualStartedAt) {
    return { eligible: true, reason: null, errorCode: null };
  }

  if (action === "postpone" && match.status !== "live") {
    return unavailable("Only a not-started Scheduled match or a genuinely paused Live match can be postponed.", "MATCH_POSTPONE_NOT_ALLOWED");
  }
  if (action === "abandon" && match.status !== "live" && match.status !== "postponed") {
    return unavailable("Only a started Live or Postponed match can be abandoned.", "MATCH_ABANDON_NOT_ALLOWED");
  }
  if (!match.actualStartedAt) {
    return unavailable("The match must have started before it can be abandoned or interrupted in play.", action === "postpone" ? "MATCH_POSTPONE_NOT_ALLOWED" : "MATCH_ABANDON_NOT_ALLOWED");
  }

  if (match.phase === "regular_full_time") {
    const outcome = getRegularFullTimeOutcome(match.stage, match.tieBreakingRules, score.homeScore, score.awayScore);
    if (outcome === "extra_time" || outcome === "penalty_shootout") {
      return unavailable("Complete the configured deciding process before taking an interruption action.", "MATCH_DECIDING_PROCESS_PENDING");
    }
    return unavailable("Regular Full Time can be completed normally. Use the available match-completion action instead.", "MATCH_PHASE_NOT_PLAYING");
  }

  if (!TIMED_PLAYING_PHASES.has(match.phase)) {
    return unavailable("Postpone and Abandon are available only during a timed playing period, not during a break, full-time decision or shootout.", "MATCH_PHASE_NOT_PLAYING");
  }
  if (match.clock.isRunning || match.clock.clockStartedAt) {
    return unavailable("Pause the running match clock before taking an interruption action.", "MATCH_CLOCK_MUST_BE_STOPPED");
  }
  if (!hasUnresolvedInPlayPause(match)) {
    return unavailable("The stopped clock is not a recorded in-play pause. Only a genuine in-play interruption can be postponed or abandoned.", "MATCH_IN_PLAY_PAUSE_REQUIRED");
  }

  return { eligible: true, reason: null, errorCode: null };
}

export function assertMatchInterruptionAllowed(
  match: MatchInterruptionRulesInput,
  action: MatchInterruptionAction,
  score: { homeScore: number; awayScore: number },
): void {
  const eligibility = getMatchInterruptionEligibility(match, action, score);
  if (eligibility.eligible) return;
  throw new AppError(
    eligibility.reason ?? "This interruption action is not available for the current match state.",
    409,
    eligibility.errorCode ?? "MATCH_INTERRUPTION_NOT_ALLOWED",
  );
}
