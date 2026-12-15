import { AppError } from "../../shared/errors/appError.js";
import { getExtraTimeOutcome, getRegularFullTimeOutcome } from "./seasonMatch.phaseRules.js";
import { getTossDecisionEligibility } from "./seasonMatch.tossRules.js";
import type {
  MatchAuditHistoryEntry,
  MatchClock,
  MatchPhase,
  MatchTieBreakingRules,
  SeasonMatchStage,
  SeasonMatchStatus,
  SeasonMatchResolution,
  SeasonPenaltyShootout,
} from "./seasonMatch.types.js";

export type MatchInterruptionAction = "postpone" | "abandon";

export interface MatchInterruptionRulesInput {
  status: SeasonMatchStatus;
  stage: SeasonMatchStage;
  homeSeasonTeamRef: unknown;
  awaySeasonTeamRef: unknown;
  actualStartedAt: Date | null;
  phase: MatchPhase;
  clock: MatchClock;
  tieBreakingRules: MatchTieBreakingRules;
  penaltyShootout?: SeasonPenaltyShootout | null;
  winnerSeasonTeamRef?: unknown;
  tossDecision?: unknown;
  resolution?: SeasonMatchResolution | null;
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

function canUseTossAsNextDecision(
  match: MatchInterruptionRulesInput,
  score: { homeScore: number; awayScore: number },
): boolean {
  return getTossDecisionEligibility({
    stage: match.stage,
    status: match.status,
    homeSeasonTeamRef: match.homeSeasonTeamRef,
    awaySeasonTeamRef: match.awaySeasonTeamRef,
    actualStartedAt: match.actualStartedAt,
    phase: match.phase,
    clock: match.clock,
    tieBreakingRules: match.tieBreakingRules,
    penaltyShootout: match.penaltyShootout ?? null,
    winnerSeasonTeamRef: match.winnerSeasonTeamRef ?? null,
    tossDecision: match.tossDecision,
    resolution: match.resolution ?? null,
  }, score).eligible;
}

/**
 * Break phases have no active clock segment or pause_clock audit entry.
 * Abandon is available there only while a later match phase or final Toss
 * decision is still required.
 */
function canAbandonDuringBreakOrDecidingPhase(
  match: MatchInterruptionRulesInput,
  score: { homeScore: number; awayScore: number },
): boolean {
  const tied = score.homeScore === score.awayScore;

  switch (match.phase) {
    case "half_time":
      return true;
    case "extra_time_half_time":
      return match.stage !== "group" && match.tieBreakingRules.extraTime.isAllowed;
    case "regular_full_time": {
      const outcome = getRegularFullTimeOutcome(
        match.stage,
        match.tieBreakingRules,
        score.homeScore,
        score.awayScore,
      );
      if (outcome === "extra_time" || outcome === "penalty_shootout") return true;
      return outcome === "unresolved" && canUseTossAsNextDecision(match, score);
    }
    case "extra_time_completed": {
      const outcome = getExtraTimeOutcome(
        match.tieBreakingRules,
        score.homeScore,
        score.awayScore,
      );
      if (outcome === "penalty_shootout") return true;
      return outcome === "unresolved" && canUseTossAsNextDecision(match, score);
    }
    case "penalty_shootout":
      return match.stage !== "group"
        && match.tieBreakingRules.penaltyShootout.isAllowed
        && tied
        && match.penaltyShootout?.status !== "completed";
    case "penalty_shootout_completed":
      return canUseTossAsNextDecision(match, score);
    default:
      return false;
  }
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

  if (action === "abandon" && canAbandonDuringBreakOrDecidingPhase(match, score)) {
    if (match.clock.isRunning || match.clock.clockStartedAt) {
      return unavailable("The match clock must be completely stopped before abandoning the match.", "MATCH_CLOCK_MUST_BE_STOPPED");
    }
    return { eligible: true, reason: null, errorCode: null };
  }

  if (match.phase === "regular_full_time") {
    const outcome = getRegularFullTimeOutcome(match.stage, match.tieBreakingRules, score.homeScore, score.awayScore);
    if (outcome === "extra_time" || outcome === "penalty_shootout") {
      return unavailable("Complete the configured deciding process before taking an interruption action.", "MATCH_DECIDING_PROCESS_PENDING");
    }
    return unavailable("Regular Full Time is ready to be completed. No further playing or deciding phase is pending.", "MATCH_PHASE_NOT_PLAYING");
  }

  if (!TIMED_PLAYING_PHASES.has(match.phase)) {
    return unavailable("Postpone and Abandon are available during timed play, or at a break while another configured match phase or deciding step remains.", "MATCH_PHASE_NOT_PLAYING");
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
