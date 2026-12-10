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
    if (goal.goalType === "committee_decision") return score;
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
  const legacyGoals = match.goals.filter(goal => goal.goalType === "committee_decision");
  const legacyHome = legacyGoals.filter(goal => (typeof goal.scoringSeasonTeamRef === "string"
    ? goal.scoringSeasonTeamRef : goal.scoringSeasonTeamRef._id) === homeId).length;
  const legacyAway = legacyGoals.filter(goal => (typeof goal.scoringSeasonTeamRef === "string"
    ? goal.scoringSeasonTeamRef : goal.scoringSeasonTeamRef._id) === awayId).length;
  const official = match.resolution?.decision === "official_result"
    ? match.resolution.officialResult
    : null;
  if (!official && legacyGoals.length === 0) return null;

  const original = getOnFieldScore(match);
  const hasBreakdown = official
    && [official.originalHomeScore, official.originalAwayScore, official.homeAdjustment, official.awayAdjustment]
      .every(value => typeof value === "number" && Number.isSafeInteger(value) && value >= 0);
  const originalHomeScore = hasBreakdown ? official.originalHomeScore! : original.homeScore;
  const originalAwayScore = hasBreakdown ? official.originalAwayScore! : original.awayScore;
  const homeAdjustment = hasBreakdown ? official.homeAdjustment! : legacyHome;
  const awayAdjustment = hasBreakdown ? official.awayAdjustment! : legacyAway;
  const reasons = [...new Set(match.eventAuditHistory
    ?.filter(entry => entry.eventType === "goal" && entry.operation !== "deleted"
      && legacyGoals.some(goal => goal._id === entry.eventId))
    .map(entry => entry.reason?.trim())
    .filter((value): value is string => Boolean(value)) ?? [])];
  return {
    originalHomeScore,
    originalAwayScore,
    homeAdjustment,
    awayAdjustment,
    finalHomeScore: official?.homeScore ?? originalHomeScore + homeAdjustment,
    finalAwayScore: official?.awayScore ?? originalAwayScore + awayAdjustment,
    reason: match.resolution?.decision === "official_result" ? match.resolution.reason : reasons.join(" · ") || "Historical committee-awarded goals",
  };
}
