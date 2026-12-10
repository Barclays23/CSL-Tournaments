import type {
  MatchClock,
  MatchPhase,
  MatchTieBreakingRules,
  SeasonMatchResolution,
  SeasonMatchStage,
  SeasonMatchStatus,
  SeasonGoalType,
  SeasonPenaltyShootout,
} from "./seasonMatch.types.js";

export interface MatchTossRulesInput {
  stage: SeasonMatchStage;
  status: SeasonMatchStatus;
  phase: MatchPhase;
  actualStartedAt: Date | null;
  clock: MatchClock;
  winnerSeasonTeamRef: unknown;
  tieBreakingRules: MatchTieBreakingRules;
  penaltyShootout: SeasonPenaltyShootout | null;
  resolution?: SeasonMatchResolution | null;
  tossDecision?: unknown;
  goals: ReadonlyArray<{ goalType: SeasonGoalType }>;
}

export interface TossDecisionEligibility {
  eligible: boolean;
  reason: string | null;
}

function unavailable(reason: string): TossDecisionEligibility {
  return { eligible: false, reason };
}

export function getTossDecisionEligibility(
  match: MatchTossRulesInput,
  score: { homeScore: number; awayScore: number },
): TossDecisionEligibility {
  if (match.stage === "group") return unavailable("Toss is available only for knockout matches.");
  if (match.winnerSeasonTeamRef || match.tossDecision) {
    return unavailable("This match already has a recorded winner or Toss decision.");
  }
  if (match.status !== "live" && match.status !== "abandoned") {
    return unavailable("Toss is available only for a started Live or unresolved Abandoned knockout match.");
  }
  if (!match.actualStartedAt) return unavailable("The match must have an actual kickoff before Toss can be considered.");
  if (match.status === "abandoned" && match.resolution?.decision !== "pending") {
    return unavailable("This abandoned match has already received a different resolution decision.");
  }
  if (match.status === "live" && match.resolution && !["pending", "resume"].includes(match.resolution.decision)) {
    return unavailable("This match already has a resolution decision that conflicts with Toss.");
  }
  if (match.clock.isRunning || match.clock.clockStartedAt !== null) {
    return unavailable("Stop the match clock completely before recording a Toss decision.");
  }
  if (score.homeScore !== score.awayScore) return unavailable("Toss is only available when the on-field score is tied.");
  if (match.goals.some((goal) => goal.goalType === "committee_decision")) {
    return unavailable("This match contains a legacy committee-decision goal. Use Official Result to preserve the historical score record.");
  }

  const rules = match.tieBreakingRules;
  if (rules.extraTime.isAllowed) {
    if (!["extra_time_completed", "penalty_shootout", "penalty_shootout_completed"].includes(match.phase ?? "")) {
      return unavailable("Complete both Extra Time periods before using Toss.");
    }
  } else if (!["regular_full_time", "penalty_shootout", "penalty_shootout_completed"].includes(match.phase ?? "")) {
    return unavailable("Complete Regular Full Time before using Toss.");
  }

  if (rules.penaltyShootout.isAllowed) {
    if (match.phase !== "penalty_shootout_completed" || match.penaltyShootout?.status !== "completed") {
      return unavailable("Complete the configured Penalty Shootout and record its completed result before using Toss.");
    }
  } else if (
    match.phase === "penalty_shootout"
    || match.phase === "penalty_shootout_completed"
    || match.penaltyShootout?.status === "completed"
  ) {
    return unavailable("A Penalty Shootout is recorded or in progress even though it is not enabled for this fixture. Correct the deciding rules or shootout record first.");
  }

  return { eligible: true, reason: null };
}

export function isTossDecisionEligible(
  match: MatchTossRulesInput,
  score: { homeScore: number; awayScore: number },
): boolean {
  return getTossDecisionEligibility(match, score).eligible;
}
