import type { PredictionStandingAggregate, PredictionStanding } from "./prediction.types.js";

/**
 * Competition ranking: participants with the same total points share a rank;
 * the next rank is skipped (1, 1, 3). Secondary columns and name only provide
 * a stable display order and do not break a points tie.
 */
export function applyPredictionCompetitionRanks(
  rows: PredictionStandingAggregate[],
): PredictionStanding[] {
  let previousPoints: number | null = null;
  let previousRank = 0;
  return rows.map((row, index) => {
    const rank = previousPoints === row.totalPoints ? previousRank : index + 1;
    previousPoints = row.totalPoints;
    previousRank = rank;
    return { ...row, rank };
  });
}
