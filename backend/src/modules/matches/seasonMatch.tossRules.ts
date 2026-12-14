import type {
  MatchClock,
  MatchPhase,
  MatchTieBreakingRules,
  SeasonMatchResolution,
  SeasonMatchStage,
  SeasonMatchStatus,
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
  if (match.stage === "group") {
    return unavailable("Toss is available only for knockout matches.");
  }
  if (match.winnerSeasonTeamRef || match.tossDecision) {
    return unavailable("This match already has a recorded winner or Toss decision.");
  }
  if (match.clock.isRunning || match.clock.clockStartedAt !== null) {
    return unavailable("Stop the match clock completely before recording a Toss decision.");
  }

  // A committee may choose Toss as the formal resolution of an interrupted
  // knockout fixture. This is an explicit override of the normal phase/score
  // checks, but it still requires a pending resolution and a stopped clock.
  const isPendingCommitteeResolution =
    (match.status === "cancelled" || match.status === "abandoned")
    && (!match.resolution || match.resolution.decision === "pending");
  if (isPendingCommitteeResolution) {
    return { eligible: true, reason: null };
  }

  if (match.status !== "live") {
    return unavailable("Toss is available for a Live knockout match after its configured deciding phases, or as a pending committee resolution.");
  }
  if (!match.actualStartedAt) {
    return unavailable("The match must have an actual kickoff before Toss can be considered.");
  }
  if (match.resolution && !["pending", "resume"].includes(match.resolution.decision)) {
    return unavailable("This match already has a resolution decision that conflicts with Toss.");
  }
  if (score.homeScore !== score.awayScore) {
    return unavailable("Toss is only available when the knockout match score is tied.");
  }

  const rules = match.tieBreakingRules;
  if (rules.extraTime.isAllowed) {
    if (
      match.phase !== "extra_time_completed"
      && match.phase !== "penalty_shootout"
      && match.phase !== "penalty_shootout_completed"
    ) {
      return unavailable("Complete both Extra Time periods before using Toss.");
    }
  } else if (
    match.phase !== "regular_full_time"
    && match.phase !== "full_time"
    && match.phase !== "penalty_shootout"
    && match.phase !== "penalty_shootout_completed"
  ) {
    return unavailable("Complete Regular Full Time before using Toss.");
  }

  if (rules.penaltyShootout.isAllowed) {
    if (match.phase !== "penalty_shootout_completed" || match.penaltyShootout?.status !== "completed") {
      return unavailable("Complete the configured Penalty Shootout and record its completed result before using Toss.");
    }
    if (match.penaltyShootout.homeTeamScore !== match.penaltyShootout.awayTeamScore) {
      return unavailable("Toss is available only when the completed Penalty Shootout score is also tied.");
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
