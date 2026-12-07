import type { SeasonMatchFields } from "./seasonMatch.types.js";

export function isTossDecisionEligible(
  match: Pick<SeasonMatchFields, "stage" | "status" | "phase" | "actualStartedAt" | "clock" | "winnerSeasonTeamRef" | "tieBreakingRules" | "penaltyShootout" | "resolution" | "tossDecision">,
  score: { homeScore: number; awayScore: number },
): boolean {
  if (match.stage === "group" || match.winnerSeasonTeamRef || match.tossDecision) return false;
  if (!match.actualStartedAt || match.clock.isRunning || score.homeScore !== score.awayScore) return false;
  if (match.status !== "live" && match.status !== "abandoned") return false;
  if (match.status === "abandoned" && match.resolution && match.resolution.decision !== "pending") return false;
  if (match.penaltyShootout?.status === "completed") return false;
  if (match.phase === "regular_full_time") {
    return !match.tieBreakingRules.extraTime.isAllowed && !match.tieBreakingRules.penaltyShootout.isAllowed;
  }
  if (match.phase === "extra_time_completed") {
    return match.tieBreakingRules.extraTime.isAllowed && !match.tieBreakingRules.penaltyShootout.isAllowed;
  }
  return false;
}
