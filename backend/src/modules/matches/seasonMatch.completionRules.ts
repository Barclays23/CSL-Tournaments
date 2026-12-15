import { AppError } from "../../shared/errors/appError.js";
import type { SeasonMatchFields } from "./seasonMatch.types.js";
import type { SeasonPointsRules } from "../seasons/season.types.js";

export type MatchCompletionInput = Pick<
  SeasonMatchFields,
  "status" | "stage" | "homeSeasonTeamRef" | "awaySeasonTeamRef" | "goals" | "penaltyShootout"
> & Partial<Pick<SeasonMatchFields,"phase"|"tieBreakingRules"|"winnerSeasonTeamRef"|"tossDecision"|"resolution">>;

export interface MatchScore {
  homeScore: number;
  awayScore: number;
}

function referenceId(value: unknown): string | null {
  if (value === null || value === undefined || value === "") return null;
  return String(value);
}

function invalidScore(message: string): never {
  throw new AppError(message, 422, "MATCH_SCORE_INVALID", { goals: message });
}

/** Derives the normal-time score from persisted on-field goal events. */
function deriveMatchScoreForGoals(match: MatchCompletionInput): MatchScore {
  const homeId = referenceId(match.homeSeasonTeamRef);
  const awayId = referenceId(match.awaySeasonTeamRef);

  if (!homeId || !awayId || homeId === awayId) {
    throw new AppError(
      "A completed match must have two different participating teams recorded.",
      422,
      "MATCH_RESULT_INCOMPLETE",
      { teams: "Both match participants must be recorded." },
    );
  }

  if (!Array.isArray(match.goals)) {
    throw new AppError(
      "The match score cannot be calculated because its goal records are missing or invalid.",
      422,
      "MATCH_RESULT_INCOMPLETE",
      { goals: "Record the match goal events before completing the fixture." },
    );
  }

  let homeScore = 0;
  let awayScore = 0;

  for (const [index, goal] of match.goals.entries()) {
    if (!goal || typeof goal !== "object") {
      invalidScore("Goal record " + (index + 1) + " is incomplete.");
    }

    const scoringTeamId = referenceId(goal.scoringSeasonTeamRef);
    if (scoringTeamId !== homeId && scoringTeamId !== awayId) {
      invalidScore("Goal record " + (index + 1) + " must credit either team participating in this match.");
    }

    const scorerId = referenceId(goal.scorerPlayerRef);
    const playerTeamId = referenceId(goal.playerSeasonTeamRef);

    if (goal.goalType === "normal") {
      if (!scorerId || playerTeamId !== scoringTeamId) {
        invalidScore(
          "Normal goal record " + (index + 1) + " must identify a scorer belonging to the team credited with the goal.",
        );
      }
    } else if (goal.goalType === "own_goal") {
      if (Boolean(scorerId) !== Boolean(playerTeamId)) {
        invalidScore(
          "Own-goal record " + (index + 1) + " must either identify both the responsible player and their team, or leave both unknown.",
        );
      }

      if (playerTeamId && playerTeamId === scoringTeamId) {
        invalidScore(
          "Own-goal record " + (index + 1) + " must identify a player from the opposing team.",
        );
      }
    } else {
      invalidScore("Goal record " + (index + 1) + " has an unsupported goal type.");
    }

    if (scoringTeamId === homeId) homeScore += 1;
    else awayScore += 1;
  }

  return { homeScore, awayScore };
}

export function deriveMatchScore(match: MatchCompletionInput): MatchScore {
  return deriveMatchScoreForGoals(match);
}

export function deriveOnFieldMatchScore(match: MatchCompletionInput): MatchScore {
  return deriveMatchScoreForGoals(match);
}

export interface OfficialScoreAdjustmentResult extends MatchScore {
  originalHomeScore: number;
  originalAwayScore: number;
  homeAdjustment: number;
  awayAdjustment: number;
}

/** Backend-authoritative score calculation for a newly declared Official Result. */
export function calculateOfficialScoreAdjustment(
  match: MatchCompletionInput,
  homeAdjustment: number,
  awayAdjustment: number,
): OfficialScoreAdjustmentResult {
  if (
    !Number.isSafeInteger(homeAdjustment) || homeAdjustment < 0
    || !Number.isSafeInteger(awayAdjustment) || awayAdjustment < 0
  ) {
    throw new AppError(
      "Official Result score values must be non-negative whole numbers.",
      422,
      "OFFICIAL_SCORE_ADJUSTMENT_INVALID",
      {
        homeAdjustment: "Enter a non-negative whole number.",
        awayAdjustment: "Enter a non-negative whole number.",
      },
    );
  }

  const original = deriveOnFieldMatchScore(match);
  const homeScore = original.homeScore + homeAdjustment;
  const awayScore = original.awayScore + awayAdjustment;
  if (!Number.isSafeInteger(homeScore) || !Number.isSafeInteger(awayScore)) {
    throw new AppError(
      "The final official score exceeds the supported whole-number range.",
      422,
      "OFFICIAL_SCORE_ADJUSTMENT_INVALID",
    );
  }

  return {
    originalHomeScore: original.homeScore,
    originalAwayScore: original.awayScore,
    homeAdjustment,
    awayAdjustment,
    homeScore,
    awayScore,
  };
}

/**
 * Validates shootout score integrity independently of database lookups.
 * When kick details are present, successful kicks must reconcile with the
 * aggregate shootout score. Empty kick lists support score-only legacy records.
 */
export function assertPenaltyShootoutScore(
  match: Pick<MatchCompletionInput, "homeSeasonTeamRef" | "awaySeasonTeamRef">,
  shootout: NonNullable<MatchCompletionInput["penaltyShootout"]>,
): void {
  const homeId = referenceId(match.homeSeasonTeamRef);
  const awayId = referenceId(match.awaySeasonTeamRef);

  if (!homeId || !awayId || homeId === awayId) {
    throw new AppError("The shootout cannot be validated because the match participants are invalid.", 422, "INVALID_SHOOTOUT_TEAMS");
  }

  const validScore = (value: number): boolean => Number.isSafeInteger(value) && value >= 0;
  if (!validScore(shootout.homeTeamScore) || !validScore(shootout.awayTeamScore)) {
    throw new AppError(
      "Penalty shootout scores must be whole numbers greater than or equal to zero.",
      422,
      "SHOOTOUT_SCORE_INVALID",
      { penaltyShootout: "Enter valid non-negative whole-number shootout scores." },
    );
  }

  if (!Array.isArray(shootout.kicks)) {
    throw new AppError("Penalty shootout kick details must be a valid list.", 422, "SHOOTOUT_KICKS_INVALID");
  }

  let homeSuccessfulKicks = 0;
  let awaySuccessfulKicks = 0;

  for (const [index, kick] of shootout.kicks.entries()) {
    if (!Number.isSafeInteger(kick.sequence) || kick.sequence < 1 || (index > 0 && kick.sequence <= shootout.kicks[index - 1]!.sequence)) {
      throw new AppError("Penalty kick sequence values must be unique and strictly chronological.", 422, "SHOOTOUT_SEQUENCE_INVALID");
    }
    const kickingTeamId = referenceId(kick?.seasonTeamRef);
    if (kickingTeamId !== homeId && kickingTeamId !== awayId) {
      throw new AppError(
        "Penalty kick " + (index + 1) + " must belong to one of the teams participating in this match.",
        422,
        "INVALID_SHOOTOUT_TEAM",
      );
    }

    if (!["scored", "missed", "saved"].includes(kick.result)) {
      throw new AppError("Penalty kick " + (index + 1) + " has an invalid result.", 422, "INVALID_SHOOTOUT_KICK");
    }

    if (kick.result === "scored") {
      if (kickingTeamId === homeId) homeSuccessfulKicks += 1;
      else awaySuccessfulKicks += 1;
    }
  }

  if (
    homeSuccessfulKicks !== shootout.homeTeamScore || awaySuccessfulKicks !== shootout.awayTeamScore
  ) {
    throw new AppError(
      "Penalty shootout scores must match the number of recorded successful kicks for each team.",
      422,
      "SHOOTOUT_SCORE_MISMATCH",
      { penaltyShootout: "Recheck the shootout scores against the successful kicks." },
    );
  }

}

export const MINIMUM_PENALTY_SHOOTOUT_KICKS_PER_TEAM = 3;

/**
 * Validates the stricter requirements for the explicit Finish Penalty Shootout
 * action. A tied score is a valid completed shootout; Toss is considered later.
 */
export function assertPenaltyShootoutCanBeCompleted(
  match: Pick<MatchCompletionInput, "homeSeasonTeamRef" | "awaySeasonTeamRef">,
  shootout: NonNullable<MatchCompletionInput["penaltyShootout"]>,
): void {
  assertPenaltyShootoutScore(match, shootout);

  const homeId = referenceId(match.homeSeasonTeamRef);
  const awayId = referenceId(match.awaySeasonTeamRef);
  const homeKickCount = shootout.kicks.filter((kick) => referenceId(kick.seasonTeamRef) === homeId).length;
  const awayKickCount = shootout.kicks.filter((kick) => referenceId(kick.seasonTeamRef) === awayId).length;

  if (
    homeKickCount < MINIMUM_PENALTY_SHOOTOUT_KICKS_PER_TEAM ||
    awayKickCount < MINIMUM_PENALTY_SHOOTOUT_KICKS_PER_TEAM
  ) {
    throw new AppError(
      `A Penalty Shootout can be finished only after each team has taken at least ${MINIMUM_PENALTY_SHOOTOUT_KICKS_PER_TEAM} kicks. Recorded attempts: Home ${homeKickCount}, Away ${awayKickCount}.`,
      422,
      "SHOOTOUT_MINIMUM_KICKS_NOT_MET",
      { penaltyShootout: "Each team must have at least 3 recorded kicks before finishing the shootout." },
    );
  }

  if (shootout.homeTeamScore === shootout.awayTeamScore && homeKickCount !== awayKickCount) {
    throw new AppError(
      `A tied Penalty Shootout can be finished only when both teams have taken the same number of kicks. Recorded attempts: Home ${homeKickCount}, Away ${awayKickCount}.`,
      422,
      "SHOOTOUT_TIED_KICK_COUNTS_MISMATCH",
      { penaltyShootout: "A tied shootout requires an equal number of recorded kicks for both teams." },
    );
  }
}

/**
 * Validates a completed match result and calculates its winner.
 * Normal-time scores come only from recorded goal events; shootout scores
 * remain separate and never affect the normal-time score.
 */
export function calculateCompletedMatchWinner(
  match: MatchCompletionInput,
  _seasonMatchRules: object,
  pointsRules: SeasonPointsRules | null,
): string | null {
  if (match.status !== "completed") return null;

  const homeId = String(match.homeSeasonTeamRef);
  const awayId = String(match.awaySeasonTeamRef);

  if (match.tossDecision) {
    const tossWinner = referenceId(match.tossDecision.winnerSeasonTeamRef);
    if (!tossWinner || (tossWinner !== homeId && tossWinner !== awayId)) {
      throw new AppError("The recorded Toss winner must be one of the participating teams.", 409, "MATCH_TOSS_WINNER_INVALID");
    }
    if (referenceId(match.winnerSeasonTeamRef) !== tossWinner) {
      throw new AppError("The match winner does not match the recorded Toss winner. Correct the Toss decision through an audited workflow before changing this result.", 409, "MATCH_TOSS_WINNER_CONFLICT");
    }
    return tossWinner;
  }

  if (match.resolution?.decision === "official_result") {
    const official = match.resolution.officialResult;
    if (!official || ![official.homeScore, official.awayScore].every((value) => Number.isSafeInteger(value) && value >= 0)) {
      throw new AppError("The saved Official Result score is missing or invalid.", 409, "OFFICIAL_RESULT_SCORE_INVALID");
    }
    const hasBreakdown = [official.originalHomeScore, official.originalAwayScore, official.homeAdjustment, official.awayAdjustment].some((value) => value !== undefined);
    if (hasBreakdown) {
      const breakdownValues = [official.originalHomeScore, official.originalAwayScore, official.homeAdjustment, official.awayAdjustment];
      if (!breakdownValues.every((value) => Number.isSafeInteger(value) && Number(value) >= 0)) {
        throw new AppError("The saved Official Result score details are invalid.", 409, "OFFICIAL_RESULT_SCORE_INVALID");
      }
      const original = deriveOnFieldMatchScore(match);
      if (official.originalHomeScore !== original.homeScore || official.originalAwayScore !== original.awayScore
        || official.homeScore !== original.homeScore + official.homeAdjustment!
        || official.awayScore !== original.awayScore + official.awayAdjustment!) {
        throw new AppError("The declared Official Result does not match its preserved on-field score.", 409, "OFFICIAL_RESULT_SCORE_MISMATCH");
      }
    } else {
      // Previously saved Official Results without a breakdown are checked against
      // the preserved on-field goal events; no synthetic events are counted.
      const savedScore = deriveMatchScore(match);
      if (official.homeScore !== savedScore.homeScore || official.awayScore !== savedScore.awayScore) {
        throw new AppError("The saved Official Result score does not match the preserved match goal events.", 409, "OFFICIAL_RESULT_SCORE_MISMATCH");
      }
    }
    if (match.stage !== "group" && official.homeScore === official.awayScore) {
      throw new AppError("A completed knockout Official Result must have exactly one winner.", 409, "KNOCKOUT_OFFICIAL_RESULT_REQUIRES_WINNER");
    }
    if (official.homeScore === official.awayScore) return null;
    return official.homeScore > official.awayScore ? homeId : awayId;
  }

  const score = deriveMatchScore(match);

  if (match.stage === "group") {
    if (!pointsRules
      || ![pointsRules.win, pointsRules.draw, pointsRules.loss].every(
        (points) => Number.isFinite(points) && points >= 0,
      )) {
      throw new AppError(
        "Group-stage matches cannot be completed until valid win, draw and loss points are configured for the season.",
        409,
        "SEASON_POINTS_RULES_UNAVAILABLE",
      );
    }

    if (match.penaltyShootout || match.tieBreakingRules?.extraTime.isAllowed || match.tieBreakingRules?.penaltyShootout.isAllowed) throw new AppError("Group-stage matches cannot use Extra Time or Penalty Shootout.",422,"GROUP_TIE_BREAKING_RULES");

    // Section 17 makes a tied Group Stage fixture a draw. Tie-breaking stages
    // are never used to manufacture a winner for a group-stage Match.
    if (score.homeScore === score.awayScore) return null;

    return score.homeScore > score.awayScore ? homeId : awayId;
  }

  const extraTimeAllowed=match.tieBreakingRules?.extraTime.isAllowed??false;
  const shootoutAllowed=match.tieBreakingRules?.penaltyShootout.isAllowed??false;
  if (score.homeScore === score.awayScore) {
    const phase = match.phase ?? null;
    const shootout = match.penaltyShootout;
    // The completed Match is persisted with phase "full_time". When correcting
    // that result, an existing completed shootout remains the deciding record.
    if (shootout) {
      if (shootout.status !== "completed") {
        throw new AppError("The penalty shootout has not produced a completed result.", 422, "SHOOTOUT_REQUIRED");
      }
      assertPenaltyShootoutCanBeCompleted(match, shootout);
      if (shootout.homeTeamScore === shootout.awayTeamScore) return null;
      return shootout.homeTeamScore > shootout.awayTeamScore ? homeId : awayId;
    }
    if (phase === "regular_full_time") {
      if (extraTimeAllowed) throw new AppError("This tied knockout match must complete Extra Time before it can be decided.", 422, "EXTRA_TIME_REQUIRED");
      if (shootoutAllowed) throw new AppError("This tied knockout match must complete a penalty shootout before it can be decided.", 422, "SHOOTOUT_REQUIRED");
    }
    if (phase === "extra_time_completed" && shootoutAllowed) throw new AppError("This tied knockout match must complete a penalty shootout before it can be decided.", 422, "SHOOTOUT_REQUIRED");
    // A corrected, already completed match is in phase "full_time". If its
    // configured shootout is missing, the correction must still supply one.
    if (shootoutAllowed) throw new AppError("This tied knockout match must complete a penalty shootout before it can be decided.", 422, "SHOOTOUT_REQUIRED");
    throw new AppError("This knockout match is tied and has no remaining configured deciding method. It must remain unresolved until the Toss decision is available.", 409, "KNOCKOUT_DECISION_REQUIRED");
  }

  if (match.penaltyShootout) {
    throw new AppError(
      "A penalty shootout is only valid when the normal-time match score is tied.",
      422,
      "UNNECESSARY_SHOOTOUT",
      { penaltyShootout: "Remove the shootout or correct the normal-time score." },
    );
  }

  return score.homeScore > score.awayScore ? homeId : awayId;
}
