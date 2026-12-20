import { deriveOnFieldMatchScore } from "../matches/seasonMatch.completionRules.js";
import type { SeasonMatchEntity } from "../matches/seasonMatch.types.js";

export type PredictionMatchOutcome = "home_win" | "away_win" | "draw";
export type PredictionScoreSource = "live_match" | "match" | "official_result";

export interface PredictionScoreBreakdown {
  exactScoreCorrect: boolean;
  oneTeamScoreCorrect: "home" | "away" | null;
  matchResultCorrect: boolean;
  goalDifferenceCorrect: boolean;
  exactScorePoints: number;
  oneTeamScorePoints: number;
  matchResultPoints: number;
  goalDifferencePoints: number;
  totalPoints: number;
}

export interface PredictionScoreInput {
  predictedHomeScore: number;
  predictedAwayScore: number;
}

export interface AuthoritativePredictionScore {
  homeScore: number;
  awayScore: number;
  source: PredictionScoreSource;
}

export type PredictionResultMatch = Pick<
  SeasonMatchEntity,
  "status" | "phase" | "stage" | "homeSeasonTeamRef" | "awaySeasonTeamRef" | "goals" | "penaltyShootout"
> & Partial<Pick<SeasonMatchEntity, "resolution">>;

export const PREDICTION_POINTS = Object.freeze({
  exactScore: 5,
  oneTeamScore: 2,
  matchResult: 3,
  goalDifference: 2,
  maximumPerMatch: 10,
});

export function getPredictionMatchOutcome(homeScore: number, awayScore: number): PredictionMatchOutcome {
  if (homeScore > awayScore) return "home_win";
  if (awayScore > homeScore) return "away_win";
  return "draw";
}

/**
 * Score one prediction. Exact score and one-team-score points are mutually
 * exclusive. Result and signed goal-difference points are independent.
 */
export function calculatePredictionScore(
  prediction: PredictionScoreInput,
  actual: { homeScore: number; awayScore: number },
): PredictionScoreBreakdown {
  const homeScoreCorrect = prediction.predictedHomeScore === actual.homeScore;
  const awayScoreCorrect = prediction.predictedAwayScore === actual.awayScore;
  const exactScoreCorrect = homeScoreCorrect && awayScoreCorrect;
  const oneTeamScoreCorrect: "home" | "away" | null = exactScoreCorrect
    ? null
    : homeScoreCorrect
      ? "home"
      : awayScoreCorrect
        ? "away"
        : null;
  const matchResultCorrect = getPredictionMatchOutcome(
    prediction.predictedHomeScore,
    prediction.predictedAwayScore,
  ) === getPredictionMatchOutcome(actual.homeScore, actual.awayScore);
  const goalDifferenceCorrect =
    prediction.predictedHomeScore - prediction.predictedAwayScore === actual.homeScore - actual.awayScore;

  const exactScorePoints = exactScoreCorrect ? PREDICTION_POINTS.exactScore : 0;
  const oneTeamScorePoints = oneTeamScoreCorrect ? PREDICTION_POINTS.oneTeamScore : 0;
  const matchResultPoints = matchResultCorrect ? PREDICTION_POINTS.matchResult : 0;
  const goalDifferencePoints = goalDifferenceCorrect ? PREDICTION_POINTS.goalDifference : 0;
  const totalPoints = exactScorePoints + oneTeamScorePoints + matchResultPoints + goalDifferencePoints;

  return {
    exactScoreCorrect,
    oneTeamScoreCorrect,
    matchResultCorrect,
    goalDifferenceCorrect,
    exactScorePoints,
    oneTeamScorePoints,
    matchResultPoints,
    goalDifferencePoints,
    totalPoints,
  };
}

/**
 * Only a completed, final-phase Match has a prediction result. The existing
 * Match goal-event collection is the authority for regular FT/AET scores;
 * penalty kicks live in a separate field and are never read here. A declared
 * Official Match Decision uses its saved official score instead.
 */
export function selectAuthoritativePredictionScore(
  match: PredictionResultMatch,
): AuthoritativePredictionScore | null {
  if (match.status !== "completed" || match.phase !== "full_time") return null;
  if (match.resolution?.decision === "void") return null;

  if (match.resolution?.decision === "official_result") {
    const official = match.resolution.officialResult;
    if (!official) return null;
    if (
      !Number.isSafeInteger(official.homeScore) || official.homeScore < 0 ||
      !Number.isSafeInteger(official.awayScore) || official.awayScore < 0
    ) return null;
    return {
      homeScore: official.homeScore,
      awayScore: official.awayScore,
      source: "official_result",
    };
  }

  try {
    const score = deriveOnFieldMatchScore(match);
    return { ...score, source: "match" };
  } catch {
    // Incomplete or malformed legacy goal events are not a usable authoritative
    // result. Leave predictions unsettled rather than failing standings reads.
    return null;
  }
}


/**
 * Returns the best score available for prediction calculations. Live scores are
 * provisional and are derived from recorded on-field goal events. A completed
 * match always uses its authoritative Full Time or declared Official Result.
 */
export function selectCurrentPredictionScore(
  match: PredictionResultMatch,
): AuthoritativePredictionScore | null {
  const finalScore = selectAuthoritativePredictionScore(match);
  if (finalScore) return finalScore;
  if (match.status !== "live" || !match.phase) return null;
  if (match.resolution?.decision === "void" || match.resolution?.decision === "official_result") return null;

  try {
    const score = deriveOnFieldMatchScore(match);
    return { ...score, source: "live_match" };
  } catch {
    return null;
  }
}
