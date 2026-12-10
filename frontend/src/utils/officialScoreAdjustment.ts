import type { SeasonMatch, SeasonMatchTeamRef } from "../types/seasonMatch.types";

export interface OnFieldScore {
  homeScore: number;
  awayScore: number;
}

export interface OfficialScoreAdjustmentSummary {
  originalHomeScore: number;
  originalAwayScore: number;
  homeAdjustment: number;
  awayAdjustment: number;
  finalHomeScore: number;
  finalAwayScore: number;
  reason: string;
}

function idOf(ref: SeasonMatchTeamRef): string {
  return typeof ref === "string" ? ref : ref._id;
}

export function getOnFieldScore(match: Pick<SeasonMatch, "goals" | "homeSeasonTeamRef" | "awaySeasonTeamRef">): OnFieldScore {
  const homeId = idOf(match.homeSeasonTeamRef);
  const awayId = idOf(match.awaySeasonTeamRef);
  return match.goals.reduce<OnFieldScore>((score, goal) => {
    const creditedTeamId = typeof goal.scoringSeasonTeamRef === "string"
      ? goal.scoringSeasonTeamRef
      : goal.scoringSeasonTeamRef._id;
    if (creditedTeamId === homeId) score.homeScore += 1;
    else if (creditedTeamId === awayId) score.awayScore += 1;
    return score;
  }, { homeScore: 0, awayScore: 0 });
}

export function calculateOfficialScoreAdjustment(
  original: OnFieldScore,
  homeAdjustment: number,
  awayAdjustment: number,
): OnFieldScore {
  if (
    !Number.isSafeInteger(homeAdjustment) || homeAdjustment < 0
    || !Number.isSafeInteger(awayAdjustment) || awayAdjustment < 0
  ) {
    throw new Error("Official score adjustments must be non-negative whole numbers.");
  }
  const homeScore = original.homeScore + homeAdjustment;
  const awayScore = original.awayScore + awayAdjustment;
  if (!Number.isSafeInteger(homeScore) || !Number.isSafeInteger(awayScore)) {
    throw new Error("The final official score exceeds the supported whole-number range.");
  }
  return { homeScore, awayScore };
}

export function parseNonNegativeInteger(value: string): number | null {
  if (!/^\d+$/.test(value)) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) ? parsed : null;
}

export function getOfficialScoreAdjustmentSummary(
  match: SeasonMatch,
): OfficialScoreAdjustmentSummary | null {
  const homeId = idOf(match.homeSeasonTeamRef);
  const awayId = idOf(match.awaySeasonTeamRef);
  const official = match.resolution?.decision === "official_result"
    ? match.resolution.officialResult
    : null;
  if (!official) return null;

  const hasBreakdown = [official.originalHomeScore, official.originalAwayScore, official.homeAdjustment, official.awayAdjustment]
    .every(value => typeof value === "number" && Number.isSafeInteger(value) && value >= 0);
  if (!hasBreakdown) return null;
  const originalHomeScore = official.originalHomeScore!;
  const originalAwayScore = official.originalAwayScore!;
  const homeAdjustment = official.homeAdjustment!;
  const awayAdjustment = official.awayAdjustment!;
  return {
    originalHomeScore,
    originalAwayScore,
    homeAdjustment,
    awayAdjustment,
    finalHomeScore: official.homeScore,
    finalAwayScore: official.awayScore,
    reason: match.resolution!.reason,
  };
}
