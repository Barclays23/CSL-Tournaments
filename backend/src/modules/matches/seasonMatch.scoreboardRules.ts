import type { SeasonMatchFields } from "./seasonMatch.types.js";

export interface ScoreboardScore { homeScore: number; awayScore: number; }

export function getScoreboardScore(
  match: Pick<SeasonMatchFields, "homeSeasonTeamRef" | "awaySeasonTeamRef" | "goals" | "resolution">,
): ScoreboardScore {
  if (match.resolution?.decision === "void") return { homeScore: 0, awayScore: 0 };
  if (match.resolution?.decision === "official_result" && match.resolution.officialResult) {
    return { homeScore: match.resolution.officialResult.homeScore, awayScore: match.resolution.officialResult.awayScore };
  }
  const homeId = String(match.homeSeasonTeamRef);
  const awayId = String(match.awaySeasonTeamRef);
  return match.goals.reduce((score, goal) => {
    const scoringTeamId = String(goal.scoringSeasonTeamRef);
    if (scoringTeamId === homeId) score.homeScore += 1;
    else if (scoringTeamId === awayId) score.awayScore += 1;
    return score;
  }, { homeScore: 0, awayScore: 0 });
}
