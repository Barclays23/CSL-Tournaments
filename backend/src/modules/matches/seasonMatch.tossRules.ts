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
  homeSeasonTeamRef: unknown;
  awaySeasonTeamRef: unknown;
  winnerSeasonTeamRef: unknown;
  tieRef?: unknown;
  legNumber?: 1 | 2;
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

  const shootoutHasStarted = Boolean(match.penaltyShootout)
    || match.phase === "penalty_shootout"
    || match.phase === "penalty_shootout_completed";
  if (shootoutHasStarted && score.homeScore !== score.awayScore) {
    const scoreLabel = match.tieRef && match.legNumber === 2
      ? "two-leg aggregate"
      : "on-field score";
    return unavailable(
      `The ${scoreLabel} is ${score.homeScore}-${score.awayScore}, not level. Correct the on-field goal events before using Toss after a Penalty Shootout.`,
    );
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
  const phase = match.phase;
  const regularTimeComplete = [
    "regular_full_time",
    "full_time",
    "extra_time_first_half",
    "extra_time_half_time",
    "extra_time_second_half",
    "extra_time_completed",
    "penalty_shootout",
    "penalty_shootout_completed",
  ].includes(phase ?? "");
  const extraTimeComplete = !rules.extraTime.isAllowed || [
    "extra_time_completed",
    "penalty_shootout",
    "penalty_shootout_completed",
  ].includes(phase ?? "");
  const shootoutComplete = !rules.penaltyShootout.isAllowed
    || (phase === "penalty_shootout_completed" && match.penaltyShootout?.status === "completed");

  const pendingStages: string[] = [];
  if (!regularTimeComplete) pendingStages.push("Regular Full Time");
  if (rules.extraTime.isAllowed && !extraTimeComplete) pendingStages.push("both Extra Time periods");
  if (rules.penaltyShootout.isAllowed && !shootoutComplete) pendingStages.push("the Penalty Shootout");
  if (pendingStages.length) {
    return unavailable(`Complete ${pendingStages.join(" and ")} before using Toss.`);
  }

  if (!rules.extraTime.isAllowed && [
    "extra_time_first_half",
    "extra_time_half_time",
    "extra_time_second_half",
    "extra_time_completed",
  ].includes(phase ?? "")) {
    return unavailable("Extra Time is recorded or in progress even though it is not enabled for this fixture. Correct the deciding rules or match phase first.");
  }

  if (rules.penaltyShootout.isAllowed) {
    const kicks = match.penaltyShootout?.kicks ?? [];
    const homeId = String(match.homeSeasonTeamRef);
    const awayId = String(match.awaySeasonTeamRef);
    const homeKickCount = kicks.filter((kick) => String(kick.seasonTeamRef) === homeId).length;
    const awayKickCount = kicks.filter((kick) => String(kick.seasonTeamRef) === awayId).length;
    if (homeKickCount < 3 || awayKickCount < 3) {
      return unavailable(
        `Toss is not available until each team has taken at least 3 kicks in the completed Penalty Shootout (Home: ${homeKickCount}/3, Away: ${awayKickCount}/3).`,
      );
    }
    if (match.penaltyShootout?.homeTeamScore !== match.penaltyShootout?.awayTeamScore) {
      return unavailable("Toss is available only when the completed Penalty Shootout score is also tied.");
    }
    if (homeKickCount !== awayKickCount) {
      return unavailable(
        `Toss is not available because a tied Penalty Shootout must have an equal number of kicks for both teams (Home: ${homeKickCount}, Away: ${awayKickCount}).`,
      );
    }
  } else if (
    phase === "penalty_shootout"
    || phase === "penalty_shootout_completed"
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
