import type { SeasonMatch, SeasonMatchTeamRef } from "../types/seasonMatch.types";

export interface OnFieldScore {
  homeScore: number;
  awayScore: number;
}

export interface OfficialMatchDecisionSummary {
  onFieldScore: OnFieldScore;
  declaredScore: OnFieldScore;
  outcome: "Home Team Won" | "Away Team Won" | "Draw";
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
    throw new Error("Score additions must be non-negative whole numbers.");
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

export function getOfficialMatchDecisionSummary(
  match: SeasonMatch,
): OfficialMatchDecisionSummary | null {
  const resolution = match.resolution;
  if (!resolution || resolution.decision !== "official_result" || !resolution.officialResult) return null;

  const onFieldScore = getOnFieldScore(match);
  const declaredScore = {
    homeScore: resolution.officialResult.homeScore,
    awayScore: resolution.officialResult.awayScore,
  };
  const outcome = declaredScore.homeScore === declaredScore.awayScore
    ? "Draw"
    : declaredScore.homeScore > declaredScore.awayScore
      ? "Home Team Won"
      : "Away Team Won";

  return { onFieldScore, declaredScore, outcome, reason: resolution.reason };
}
