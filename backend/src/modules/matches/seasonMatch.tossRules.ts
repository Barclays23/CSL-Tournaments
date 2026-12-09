import type { SeasonMatchFields } from "./seasonMatch.types.js";

type TossEligibilityMatch = Omit<Pick<SeasonMatchFields, "stage" | "status" | "phase" | "actualStartedAt" | "clock" | "winnerSeasonTeamRef" | "tieBreakingRules" | "penaltyShootout" | "resolution" | "tossDecision">, "winnerSeasonTeamRef" | "tossDecision"> & {
  winnerSeasonTeamRef: unknown;
  tossDecision?: unknown;
};

export function isTossDecisionEligible(
  match: TossEligibilityMatch,
  score: { homeScore: number; awayScore: number },
): boolean {
  if (match.stage === "group" || match.winnerSeasonTeamRef || match.tossDecision) return false;
  if (!match.actualStartedAt || match.clock.isRunning || match.clock.clockStartedAt !== null || score.homeScore !== score.awayScore) return false;
  if (match.status !== "live" && match.status !== "abandoned") return false;
  if (match.status === "abandoned" && match.resolution?.decision !== "pending") return false;
  if (match.status === "live" && match.resolution?.decision && !["pending", "resume"].includes(match.resolution.decision)) return false;
  if (match.penaltyShootout?.status === "completed") return false;
  if (match.phase === "regular_full_time") {
    return !match.tieBreakingRules.extraTime.isAllowed && !match.tieBreakingRules.penaltyShootout.isAllowed;
  }
  if (match.phase === "extra_time_completed") {
    return match.tieBreakingRules.extraTime.isAllowed && !match.tieBreakingRules.penaltyShootout.isAllowed;
  }
  return false;
}
