import type {
  MatchPhase,
  MatchResolutionDecision,
  MatchTieBreakingRules,
  MatchClock,
  SeasonMatchResolution,
  SeasonMatchStage,
  SeasonMatchStatus,
  SeasonGoalType,
  SeasonPenaltyShootout,
} from "./seasonMatch.types.js";
import { getTossDecisionEligibility } from "./seasonMatch.tossRules.js";

export type MatchResolutionAction = Exclude<MatchResolutionDecision, "pending">;

export interface MatchResolutionActionEligibility {
  decision: MatchResolutionAction;
  eligible: boolean;
  reason: string | null;
  errorCode: string | null;
}

export interface SeasonMatchResolutionEligibility {
  actions: MatchResolutionActionEligibility[];
  toss: { eligible: boolean; reason: string | null };
}

export interface MatchResolutionRulesInput {
  status: SeasonMatchStatus;
  stage: SeasonMatchStage;
  actualStartedAt: Date | null;
  phase: MatchPhase;
  clock: MatchClock;
  tieBreakingRules: MatchTieBreakingRules;
  penaltyShootout: SeasonPenaltyShootout | null;
  goals: ReadonlyArray<{ goalType: SeasonGoalType }>;
  winnerSeasonTeamRef: unknown;
  resolution?: SeasonMatchResolution | null;
  tossDecision?: unknown;
  voidReopenHistory?: ReadonlyArray<unknown>;
}

const ACTIONS: MatchResolutionAction[] = ["reschedule", "resume", "replay", "official_result", "void"];

function action(
  decision: MatchResolutionAction,
  eligible: boolean,
  reason: string | null = null,
  errorCode: string | null = null,
): MatchResolutionActionEligibility {
  return { decision, eligible, reason, errorCode };
}

function canResumeSavedPhase(match: MatchResolutionRulesInput): boolean {
  if (!match.phase) return false;
  if (["first_half", "half_time", "second_half"].includes(match.phase)) return true;
  if (["extra_time_first_half", "extra_time_half_time", "extra_time_second_half"].includes(match.phase)) {
    return match.stage !== "group" && match.tieBreakingRules.extraTime.isAllowed;
  }
  return match.phase === "penalty_shootout"
    && match.stage !== "group"
    && match.tieBreakingRules.penaltyShootout.isAllowed;
}

export function getMatchResolutionEligibility(
  match: MatchResolutionRulesInput,
  score: { homeScore: number; awayScore: number },
): SeasonMatchResolutionEligibility {
  const isInterrupted = match.status === "cancelled" || match.status === "abandoned";
  const isPending = isInterrupted && (!match.resolution || match.resolution.decision === "pending");
  const hasLegacyCommitteeGoal = match.goals.some((goal) => goal.goalType === "committee_decision");

  const actions = ACTIONS.map((decision): MatchResolutionActionEligibility => {
    if (!isPending) {
      return action(decision, false, "This match is not awaiting a resolution. Only a Cancelled or Abandoned match with a pending decision can be resolved.", "MATCH_RESOLUTION_NOT_REQUIRED");
    }
    if (hasLegacyCommitteeGoal && decision !== "official_result") {
      return action(decision, false, "This match contains a legacy committee-decision goal. Use Official Result so the historical score record is retained.", "COMMITTEE_GOAL_REQUIRES_OFFICIAL_RESULT");
    }

    switch (decision) {
      case "reschedule":
        return match.status === "cancelled" && !match.actualStartedAt
          ? action(decision, true)
          : action(decision, false, "Only a Cancelled match that never kicked off can be rescheduled.", "MATCH_RESCHEDULE_NOT_ALLOWED");
      case "resume":
        if (match.status !== "abandoned" || !match.actualStartedAt) {
          return action(decision, false, "Resume is available only for an Abandoned match that has already kicked off.", "MATCH_RESUME_NOT_ALLOWED");
        }
        if (match.clock.isRunning || match.clock.clockStartedAt) {
          return action(decision, false, "Stop the match clock completely before approving a continuation.", "MATCH_CLOCK_MUST_BE_STOPPED");
        }
        return canResumeSavedPhase(match)
          ? action(decision, true)
          : action(decision, false, "The saved match phase cannot be continued. Correct the phase or choose Replay / Official Result.", "MATCH_CONTINUATION_STATE_INVALID");
      case "replay":
        if (match.status !== "abandoned" || !match.actualStartedAt) {
          return action(decision, false, "Replay is available only for an Abandoned match that has already kicked off.", "MATCH_REPLAY_NOT_ALLOWED");
        }
        if (match.clock.isRunning || match.clock.clockStartedAt) {
          return action(decision, false, "Stop the match clock completely before archiving the abandoned attempt.", "MATCH_CLOCK_MUST_BE_STOPPED");
        }
        return action(decision, true);
      case "official_result":
        return action(decision, true);
      case "void":
        if (match.voidReopenHistory?.length) {
          return action(decision, false, "This fixture was already voided and reopened. Choose Reschedule, Resume, Replay or Official Result instead.", "MATCH_VOID_REOPENED_NOT_ALLOWED");
        }
        return match.stage === "group"
          ? action(decision, true)
          : action(decision, false, "Void is available only for group-stage fixtures. Knockout fixtures must remain in the progression system.", "MATCH_VOID_NOT_ALLOWED");
    }
  });

  const toss = getTossDecisionEligibility(match, score);
  return { actions, toss };
}
