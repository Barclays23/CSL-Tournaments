import type {
  MatchResolutionDecision,
  SeasonMatchResolutionEligibility,
} from "../types/seasonMatch.types.js";
import type { MockSeasonMatch } from "./seasonSeed.js";

export type MockResolutionAction = Exclude<MatchResolutionDecision, "pending">;

function action(
  decision: MockResolutionAction,
  eligible: boolean,
  reason: string | null = null,
  errorCode: string | null = null,
) {
  return { decision, eligible, reason, errorCode };
}

function canResumeSavedPhase(match: MockSeasonMatch): boolean {
  if (!match.phase) return false;
  if (["first_half", "half_time", "second_half"].includes(match.phase)) return true;
  if (["extra_time_first_half", "extra_time_half_time", "extra_time_second_half"].includes(match.phase)) {
    return match.stage !== "group" && match.tieBreakingRules.extraTime.isAllowed;
  }
  return match.phase === "penalty_shootout"
    && match.stage !== "group"
    && match.tieBreakingRules.penaltyShootout.isAllowed;
}

export function getMockMatchResolutionEligibility(
  match: MockSeasonMatch,
  score: { homeScore: number; awayScore: number },
): SeasonMatchResolutionEligibility {
  const isInterrupted = match.status === "cancelled" || match.status === "abandoned";
  const isPending = isInterrupted && (!match.resolution || match.resolution.decision === "pending");
  const hasLegacyCommitteeGoal = match.goals.some((goal) => goal.goalType === "committee_decision");
  const actions = (["reschedule", "resume", "replay", "official_result", "void"] as const).map((decision) => {
    if (!isPending) return action(decision, false, "This match is not awaiting a resolution. Only a Cancelled or Abandoned match with a pending decision can be resolved.", "MATCH_RESOLUTION_NOT_REQUIRED");
    if (hasLegacyCommitteeGoal && decision !== "official_result") return action(decision, false, "This match contains a legacy committee-decision goal. Use Official Result so the historical score record is retained.", "COMMITTEE_GOAL_REQUIRES_OFFICIAL_RESULT");
    switch (decision) {
      case "reschedule":
        return match.status === "cancelled" && !match.actualStartedAt
          ? action(decision, true)
          : action(decision, false, "Only a Cancelled match that never kicked off can be rescheduled.", "MATCH_RESCHEDULE_NOT_ALLOWED");
      case "resume":
        if (match.status !== "abandoned" || !match.actualStartedAt) return action(decision, false, "Resume is available only for an Abandoned match that has already kicked off.", "MATCH_RESUME_NOT_ALLOWED");
        if (match.clock.isRunning || match.clock.clockStartedAt) return action(decision, false, "Stop the match clock completely before approving a continuation.", "MATCH_CLOCK_MUST_BE_STOPPED");
        return canResumeSavedPhase(match)
          ? action(decision, true)
          : action(decision, false, "The saved match phase cannot be continued. Correct the phase or choose Replay / Official Result.", "MATCH_CONTINUATION_STATE_INVALID");
      case "replay":
        if (match.status !== "abandoned" || !match.actualStartedAt) return action(decision, false, "Replay is available only for an Abandoned match that has already kicked off.", "MATCH_REPLAY_NOT_ALLOWED");
        if (match.clock.isRunning || match.clock.clockStartedAt) return action(decision, false, "Stop the match clock completely before archiving the abandoned attempt.", "MATCH_CLOCK_MUST_BE_STOPPED");
        return action(decision, true);
      case "official_result":
        return action(decision, true);
      case "void":
        if (match.voidReopenHistory?.length) return action(decision, false, "This fixture was already voided and reopened. Choose Reschedule, Resume, Replay or Official Result instead.", "MATCH_VOID_REOPENED_NOT_ALLOWED");
        return match.stage === "group"
          ? action(decision, true)
          : action(decision, false, "Void is available only for group-stage fixtures. Knockout fixtures must remain in the progression system.", "MATCH_VOID_NOT_ALLOWED");
    }
  });

  const homeScoreTied = score.homeScore === score.awayScore;
  let tossReason: string | null = null;
  if (match.stage === "group") tossReason = "Toss is available only for knockout matches.";
  else if (match.winnerSeasonTeamRef || match.tossDecision) tossReason = "This match already has a recorded winner or Toss decision.";
  else if (match.status !== "live" && match.status !== "abandoned") tossReason = "Toss is available only for a started Live or unresolved Abandoned knockout match.";
  else if (!match.actualStartedAt) tossReason = "The match must have an actual kickoff before Toss can be considered.";
  else if (match.status === "abandoned" && match.resolution?.decision !== "pending") tossReason = "This abandoned match has already received a different resolution decision.";
  else if (match.status === "live" && match.resolution && !["pending", "resume"].includes(match.resolution.decision)) tossReason = "This match already has a resolution decision that conflicts with Toss.";
  else if (match.clock.isRunning || match.clock.clockStartedAt) tossReason = "Stop the match clock completely before recording a Toss decision.";
  else if (!homeScoreTied) tossReason = "Toss is only available when the on-field score is tied.";
  else if (hasLegacyCommitteeGoal) tossReason = "This match contains a legacy committee-decision goal. Use Official Result to preserve the historical score record.";
  else if (match.tieBreakingRules.extraTime.isAllowed && !["extra_time_completed", "penalty_shootout", "penalty_shootout_completed"].includes(match.phase ?? "")) tossReason = "Complete both Extra Time periods before using Toss.";
  else if (!match.tieBreakingRules.extraTime.isAllowed && !["regular_full_time", "penalty_shootout", "penalty_shootout_completed"].includes(match.phase ?? "")) tossReason = "Complete Regular Full Time before using Toss.";
  else if (match.tieBreakingRules.penaltyShootout.isAllowed && (match.phase !== "penalty_shootout_completed" || match.penaltyShootout?.status !== "completed")) tossReason = "Complete the configured Penalty Shootout and record its completed result before using Toss.";
  else if (!match.tieBreakingRules.penaltyShootout.isAllowed && (match.phase === "penalty_shootout" || match.phase === "penalty_shootout_completed" || match.penaltyShootout?.status === "completed")) tossReason = "A Penalty Shootout is recorded or in progress even though it is not enabled for this fixture. Correct the deciding rules or shootout record first.";

  return { actions, toss: { eligible: tossReason === null, reason: tossReason } };
}
